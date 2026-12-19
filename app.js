import {instruments,ranges,counts,demoDaily,demoIntraday,indicators,forecast,ema,parseCsv} from "./market.js";

const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icon=n=>'<svg class="icon" aria-hidden="true"><use href="#i-'+n+'"/></svg>';
const fmt=n=>Number.isFinite(n)?n.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}):"—";
const compact=n=>Number.isFinite(n)?new Intl.NumberFormat("en-IN",{notation:"compact",maximumFractionDigits:1}).format(n):"—";
const signed=n=>(n>=0?"+":"−")+fmt(Math.abs(n));
const percent=n=>(n>=0?"+":"−")+Math.abs(n).toFixed(2)+"%";
const direction=n=>n>=0?"positive":"negative";
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const bySymbol=s=>instruments.find(x=>x.symbol===s);
const defaults=()=>({watchlist:["RELIANCE","TCS","HDFCBANK","INFY","ICICIBANK","ITC","SBIN","BHARTIARTL"],alerts:[],notes:[],trades:[],imports:{},theme:"mint"});
const storageKey="tradex-pro-v1";
function normalize(s){
  const d=defaults(), known=new Set(instruments.map(x=>x.symbol));
  if(!s||typeof s!=="object")return d;
  return {...d,
    watchlist:Array.isArray(s.watchlist)?[...new Set(s.watchlist.filter(x=>known.has(x)))].slice(0,14):d.watchlist,
    alerts:Array.isArray(s.alerts)?s.alerts.filter(x=>x&&known.has(x.symbol)&&Number.isFinite(x.price)&&["above","below"].includes(x.direction)).slice(0,50):[],
    notes:Array.isArray(s.notes)?s.notes.filter(x=>x&&typeof x.title==="string"&&typeof x.body==="string").slice(0,200):[],
    trades:Array.isArray(s.trades)?s.trades.filter(x=>x&&known.has(x.symbol)&&[x.entry,x.exit,x.quantity,x.stop,x.target].every(Number.isFinite)).slice(0,500):[],
    imports:s.imports&&typeof s.imports==="object"?s.imports:{},
    theme:["mint","blue","violet","gold"].includes(s.theme)?s.theme:"mint"};
}
let state;
try{state=normalize(JSON.parse(localStorage.getItem(storageKey)));}catch{state=defaults();}
let route="overview", selected="NIFTY50", range="1M", chartType="candles", averages=true, showVolume=true;
let backend=false, identity=null, providerConfigured=false, providerSymbols=[], sourceMode="demo", journalTab="notes";
let providerData=new Map(), demoCache=new Map(), modelCache=new Map(), currentChart=null, saveTimer, saveQueue=Promise.resolve(), toastTimer;
function demo(symbol){
  if(!demoCache.has(symbol))demoCache.set(symbol,{daily:demoDaily(symbol),intraday:demoIntraday(symbol)});
  return demoCache.get(symbol);
}
function dataFor(symbol){
  if(sourceMode==="provider")return providerData.get(symbol)||null;
  if(sourceMode==="import"){
    const daily=state.imports[symbol];
    return Array.isArray(daily)&&daily.length>=65?{daily,intraday:[],source:"CSV import",asOf:daily.at(-1).date}:null;
  }
  return demo(symbol);
}
function quote(symbol){
  const data=dataFor(symbol);
  if(!data?.daily?.length)return null;
  const last=data.daily.at(-1), prev=data.daily.at(-2)?.close??last.open;
  return {last,prev,change:last.close-prev,pct:(last.close/prev-1)*100};
}
function model(symbol){
  const data=dataFor(symbol)?.daily;
  if(!data||data.length<65)return null;
  const key=symbol+":"+sourceMode+":"+data.at(-1).date+":"+data.at(-1).close+":"+data.length;
  if(!modelCache.has(key))modelCache.set(key,forecast(data));
  return modelCache.get(key);
}
function toast(message,error=false){
  const el=$("#toast");el.textContent=message;el.className="toast visible"+(error?" error":"");
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className="toast",3500);
}
function persist(){
  document.documentElement.dataset.theme=state.theme;
  if(!identity){
    try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{toast("Browser storage is full. Export your workspace.",true);}
  }
  if(backend){
    clearTimeout(saveTimer);
    saveTimer=setTimeout(()=>flushSave().catch(()=>toast("Server save failed. Please retry.",true)),250);
  }
}
function flushSave(){
  clearTimeout(saveTimer);
  if(!backend)return Promise.resolve();
  const body=JSON.stringify(state);
  saveQueue=saveQueue.catch(()=>{}).then(async()=>{
    const res=await fetch("./api/state",{method:"PUT",headers:{"Content-Type":"application/json"},body});
    if(!res.ok)throw Error("Server save failed.");
  });
  return saveQueue;
}
function setRoute(name){
  const allowed=["overview","markets","forecast","journal","learn","settings"];
  route=allowed.includes(name)?name:"overview";
  const labels={overview:"Overview",markets:"Market analysis",forecast:"AI forecast",journal:"Trade journal",learn:"Learning desk",settings:"Settings"};
  $("#crumb").textContent=labels[route];
  document.querySelectorAll("[data-route]").forEach(a=>{
    if(a.dataset.route===route)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
  });
  $("#sidebar").classList.remove("open");$("#menu-toggle").setAttribute("aria-expanded","false");
  render();window.scrollTo({top:0,behavior:"instant"});
}
function navigate(name){if(location.hash.slice(1)===name)setRoute(name);else location.hash=name;}
function sourceLabel(){return sourceMode==="provider"?"Twelve Data":sourceMode==="import"?"CSV import":"Sample data";}
function pageHead(kicker,title,description,actions=""){
  return '<div class="page-head"><div><p class="eyebrow"><span></span>'+esc(kicker)+'</p><h1>'+esc(title)+'</h1><p class="page-description">'+esc(description)+'</p></div><div class="head-actions">'+actions+'</div></div>';
}
const button=(label,action,ico="arrow",cls="secondary")=>'<button type="button" class="btn '+cls+'" data-action="'+action+'">'+icon(ico)+esc(label)+'</button>';
function spark(bars,positive=true,w=110,h=35){
  if(!bars?.length)return "";
  const c=bars.map(x=>x.close), lo=Math.min(...c), hi=Math.max(...c), span=hi-lo||1;
  const pts=c.map((v,i)=>[i*w/Math.max(1,c.length-1),h-3-(v-lo)/span*(h-6)]);
  const d=pts.map(([x,y],i)=>(i?"L":"M")+x.toFixed(1)+" "+y.toFixed(1)).join(" ");
  return '<svg class="sparkline '+(positive?"positive":"negative")+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><path d="'+d+' L'+w+' '+h+' L0 '+h+'Z" fill="currentColor" opacity=".08"/><path d="'+d+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>';
}
function indexCard(item){
  const q=quote(item.symbol), data=dataFor(item.symbol);
  return '<button class="index-tile '+(selected===item.symbol?"selected":"")+'" data-select="'+item.symbol+'" aria-label="Analyze '+esc(item.name)+'">'+
    '<div class="tile-top"><span class="tile-icon">'+icon("pulse")+'</span><span class="tile-kind">INDEX</span></div>'+
    '<div class="tile-name">'+esc(item.name)+'</div><div class="tile-value">'+(q?fmt(q.last.close):"—")+'</div>'+
    '<div class="tile-bottom"><span class="change '+(q?direction(q.pct):"")+'">'+(q?percent(q.pct):"Not loaded")+'</span>'+
    (q?spark(data.daily.slice(-28),q.pct>=0,90,30):"")+'</div></button>';
}
function watchRows(list=state.watchlist){
  if(!list.length)return '<div class="empty">Your watchlist is empty. Add an instrument to get started.</div>';
  return list.map(s=>{
    const item=bySymbol(s),q=quote(s), data=dataFor(s);
    if(!item)return "";
    return '<div class="watch-row"><button class="watch-main" data-select="'+s+'"><span class="asset-avatar">'+esc(s.slice(0,2))+'</span>'+
      '<span class="watch-name"><b>'+esc(s)+'</b><small>'+esc(item.sector)+'</small></span></button>'+
      '<span class="watch-price"><b>'+(q?fmt(q.last.close):"—")+'</b><small class="'+(q?direction(q.pct):"muted")+'">'+(q?percent(q.pct):"Not loaded")+'</small></span>'+
      '<button class="tiny-btn '+(state.watchlist.includes(s)?"starred":"")+'" data-star="'+s+'" aria-label="Toggle '+s+' watchlist">'+icon("star")+'</button></div>';
  }).join("");
}
function watchPanel(){
  return '<section class="panel watch-panel"><div class="panel-head"><div><p class="mini-label">YOUR LIST</p><h2>Watchlist</h2></div>'+
    '<button class="icon-btn" data-action="watchlist" aria-label="Edit watchlist" title="Edit watchlist">'+icon("plus")+'</button></div>'+
    '<div class="watch-list">'+watchRows()+'</div><button class="panel-link" data-action="watchlist">Manage watchlist '+icon("arrow")+'</button></section>';
}
function chartPanel(){
  const item=bySymbol(selected), q=quote(selected);
  return '<section class="panel chart-panel" id="chart-panel"><div class="panel-head chart-head"><div><p class="mini-label">PRICE ACTION</p>'+
    '<h2>'+esc(item.name)+' <span class="symbol-tag">'+esc(item.symbol)+'</span></h2></div>'+
    '<div class="chart-price"><b>'+(q?fmt(q.last.close):"—")+'</b><small class="'+(q?direction(q.pct):"muted")+'">'+(q?percent(q.pct):"Not loaded")+'</small></div></div>'+
    '<div class="chart-toolbar"><div class="segmented" aria-label="Chart timeframe">'+ranges.map(r=>'<button data-range="'+r+'" aria-pressed="'+(range===r)+'" '+(sourceMode==="import"&&r==="1D"?"disabled":"")+'>'+r+'</button>').join("")+'</div>'+
    '<div class="chart-tools"><button class="tool-btn" data-action="chart-type" aria-label="Toggle chart style">'+icon("chart")+(chartType==="candles"?"Candles":"Line")+'</button></div></div>'+
    '<div class="chart-wrap"><div id="plot" class="plot"></div><div id="chart-tip" class="chart-tip" hidden></div></div>'+
    '<div class="chart-footer"><div class="chart-options"><label><input type="checkbox" id="averages" '+(averages?"checked":"")+'> Moving averages</label>'+
    '<label><input type="checkbox" id="volume" '+(showVolume?"checked":"")+'> Volume</label></div><span class="source-text">'+esc(sourceLabel())+'</span></div></section>';
}
function forecastPanel(full=false){
  const f=model(selected), q=quote(selected);
  if(!f||!q)return '<section class="panel padded"><h2>Forecast unavailable</h2><p class="muted">Load at least 65 daily observations for this instrument.</p></section>';
  const bull=f.bull>=50, forecastLine=forecastSvg(f,q.last.close);
  return '<section class="panel forecast-panel padded"><div class="panel-head"><div><p class="mini-label">MACHINE LEARNING</p><h2>Next-session forecast</h2></div><span class="badge violet">'+icon("spark")+' Ridge model</span></div>'+
    '<div class="forecast-content"><div><span class="muted">Target close · '+esc(selected)+'</span><div class="forecast-target">'+fmt(f.target)+'</div>'+
    '<span class="change '+direction(f.returnPct)+'">'+percent(f.returnPct)+'</span></div>'+
    '<div class="prob-ring" style="--share:'+f.bull+'%"><div><b>'+f.bull+'%</b><small>Up probability</small></div></div></div>'+
    '<div class="forecast-range"><span>Low <b>'+fmt(f.low)+'</b></span><span>High <b>'+fmt(f.high)+'</b></span></div>'+
    (full?forecastLine+'<div class="metric-row"><div><small>Walk-forward MAE</small><b>'+fmt(f.mae)+'</b></div><div><small>RMSE</small><b>'+fmt(f.rmse)+'</b></div><div><small>Direction accuracy</small><b>'+f.accuracy+'%</b></div></div>'+
    '<p class="muted">Ridge regression trained on daily returns and momentum. '+f.tests+' historical walk-forward tests. The range uses recent forecast errors and a normal approximation.</p>':
    '<p class="muted">'+(bull?"Positive":"Negative")+' model scenario. Estimates are uncertain.</p><button class="panel-link" data-go="forecast">Explore forecast '+icon("arrow")+'</button>')+
    '<div class="disclaimer">'+icon("shield")+' Educational estimate. Not financial advice.</div></section>';
}
function forecastSvg(f,last){
  const lo=Math.min(f.low,last),hi=Math.max(f.high,last),y=v=>120-(v-lo)/(hi-lo||1)*100;
  return '<svg class="forecast-plot" viewBox="0 0 420 150" role="img" aria-label="Forecast range illustration">'+
    '<path d="M15 '+y(last)+' L405 '+y(f.high)+' L405 '+y(f.low)+'Z" fill="#8476ff" opacity=".19"/>'+
    '<path d="M15 '+y(last)+' L405 '+y(f.target)+'" stroke="#a294ff" stroke-width="2" stroke-dasharray="6 5" fill="none"/>'+
    '<circle cx="15" cy="'+y(last)+'" r="4" fill="#41e1bc"/><text x="15" y="145">Latest close</text><text x="318" y="145">Next session</text></svg>';
}
function movers(){
  const rows=instruments.filter(x=>x.sector!=="Index").map(x=>({item:x,q:quote(x.symbol)})).filter(x=>x.q).sort((a,b)=>b.q.pct-a.q.pct);
  if(!rows.length)return '<section class="panel padded"><h2>Market movers</h2><p class="muted">Load instruments to compare them.</p></section>';
  return '<section class="panel padded"><div class="panel-head"><div><p class="mini-label">MARKET BREADTH</p><h2>Top movers</h2></div></div>'+
    rows.slice(0,5).map(({item,q})=>'<button class="mover-row" data-select="'+item.symbol+'"><span class="asset-avatar">'+esc(item.symbol.slice(0,2))+'</span><b>'+esc(item.symbol)+'</b><span class="mono">'+fmt(q.last.close)+'</span><span class="change '+direction(q.pct)+'">'+percent(q.pct)+'</span></button>').join("")+'</section>';
}
function technical(){
  const data=dataFor(selected)?.daily;
  if(!data)return '<section class="panel padded"><h2>Technical indicators</h2><p class="muted">Load daily data first.</p></section>';
  const x=indicators(data);
  const vals=[["RSI (14)",fmt(x.rsi),x.rsi>70?"Overbought":x.rsi<30?"Oversold":"Neutral"],
    ["MACD",signed(x.macd),x.histogram>=0?"Above signal":"Below signal"],
    ["SMA (20)",fmt(x.sma20),x.last>=x.sma20?"Above average":"Below average"],
    ["SMA (50)",fmt(x.sma50),x.last>=x.sma50?"Above average":"Below average"],
    ["ATR (14)",fmt(x.atr),"Daily range"],
    ["Volume ratio",fmt(x.volumeRatio)+"×","20-day average"]];
  return '<section class="panel padded"><div class="panel-head"><div><p class="mini-label">DAILY INDICATORS</p><h2>Technical signals</h2></div></div>'+
    '<div class="indicator-list">'+vals.map(([a,b,c])=>'<div><span>'+esc(a)+'</span><b class="mono">'+esc(b)+'</b><small>'+esc(c)+'</small></div>').join("")+'</div>'+
    '<div class="level-strip"><span>Pivot <b>'+fmt(x.pivot)+'</b></span><span>R1 <b>'+fmt(x.r1)+'</b></span><span>S1 <b>'+fmt(x.s1)+'</b></span></div></section>';
}
function overview(){
  const actions=button("Refresh","refresh","refresh")+button("Market analysis","go-markets","chart","primary");
  return pageHead("MARKET WORKSPACE","Market overview","A focused view of Indian markets, signals and your research.",actions)+
    '<div class="source-banner"><span class="source-indicator"></span><b>'+esc(sourceLabel())+'</b><span>'+(sourceMode==="demo"?"Synthetic session · 18 Dec 2026":sourceMode==="import"?"Your imported daily history":"Provider data · availability depends on your plan")+'</span><button data-go="settings">Data settings</button></div>'+
    '<div class="index-grid">'+instruments.filter(x=>x.sector==="Index").map(indexCard).join("")+'</div>'+
    '<div class="workspace-grid">'+chartPanel()+watchPanel()+'</div><div class="lower-grid">'+forecastPanel()+movers()+'</div>';
}
function markets(){
  return pageHead("RESEARCH TOOLS","Market analysis","Explore price action and calculated technical indicators.",button("Refresh","refresh","refresh"))+
    '<div class="instrument-bar"><label>Instrument <select id="instrument">'+instruments.map(x=>'<option value="'+x.symbol+'" '+(x.symbol===selected?"selected":"")+'>'+esc(x.symbol+" · "+x.name)+'</option>').join("")+'</select></label>'+
    '<span class="badge">'+esc(sourceLabel())+'</span><button class="btn secondary" data-star="'+selected+'">'+icon("star")+(state.watchlist.includes(selected)?"Remove from watchlist":"Add to watchlist")+'</button></div>'+
    chartPanel()+'<div class="lower-grid">'+technical()+forecastPanel()+'</div>';
}
function forecastView(){
  return pageHead("MODEL LAB","AI forecast","Review a transparent, data-driven next-session estimate.",'')+
    '<div class="instrument-bar"><label>Instrument <select id="instrument">'+instruments.map(x=>'<option value="'+x.symbol+'" '+(x.symbol===selected?"selected":"")+'>'+esc(x.symbol+" · "+x.name)+'</option>').join("")+'</select></label><span class="badge">'+esc(sourceLabel())+'</span></div>'+
    forecastPanel(true)+'<div class="lower-grid">'+technical()+'<section class="panel padded"><h2>How to read this</h2><p class="muted">The model learns from historical daily returns and momentum. Up probability is an approximation based on past prediction errors. Historical accuracy does not guarantee future performance.</p></section></div>';
}
function render(){
  const views={overview,markets,forecast:forecastView,journal:journalView,learn:learnView,settings:settingsView};
  $("#main").innerHTML=(views[route]||overview)();
  if(route==="overview"||route==="markets")drawChart();
  updateAlertDot();
}
const dateLabel=(s,intraday=false)=>{
  if(intraday)return String(s).slice(11,16);
  const d=new Date(String(s).slice(0,10)+"T12:00:00Z");
  return Number.isNaN(d.getTime())?"—":d.toLocaleDateString("en-IN",{day:"numeric",month:"short",timeZone:"UTC"});
};
function drawChart(){
  const plot=$("#plot"), tip=$("#chart-tip"), data=dataFor(selected);
  if(!plot)return;
  if(!data){plot.innerHTML='<div class="empty">No data loaded for this instrument. '+(sourceMode==="provider"?'<button class="btn secondary" data-action="refresh">Load data</button>':'Import a CSV in Settings.')+'</div>';return;}
  const all=data.daily, intraday=range==="1D"&&data.intraday?.length;
  const bars=intraday?data.intraday:all.slice(-counts[range]);
  if(!bars.length){plot.innerHTML='<div class="empty">No chart data available.</div>';return;}
  const width=Math.max(320,Math.min(1400,plot.clientWidth||700)), height=width<520?260:335;
  const left=8,right=width-65,top=15,bottom=height-27-(showVolume?42:0);
  const rawLo=Math.min(...bars.map(b=>b.low)), rawHi=Math.max(...bars.map(b=>b.high)), pad=(rawHi-rawLo||rawHi*.01)*.1;
  const lo=rawLo-pad,hi=rawHi+pad;
  const x=i=>left+(right-left)*(i+.5)/bars.length, y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top);
  const step=(right-left)/bars.length, body=Math.max(1,Math.min(12,step*.62));
  const path=(values,offset=0)=>values.map((v,i)=>(i?"L":"M")+x(i+offset).toFixed(1)+" "+y(v).toFixed(1)).join(" ");
  let markup='<svg class="price-svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Price chart for '+esc(selected)+'">';
  markup+='<defs><linearGradient id="plot-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".25"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>';
  for(let i=0;i<5;i++){
    const v=lo+(hi-lo)*i/4, yy=y(v);
    markup+='<path class="plot-grid" d="M'+left+' '+yy+'H'+right+'"/><text class="plot-axis" x="'+(right+7)+'" y="'+(yy+4)+'">'+fmt(v).split(".")[0]+'</text>';
  }
  if(chartType==="line"){
    const d=path(bars.map(b=>b.close));
    markup+='<path d="'+d+' L'+x(bars.length-1)+' '+bottom+' L'+x(0)+' '+bottom+'Z" fill="url(#plot-fill)"/>'+
      '<path d="'+d+'" class="plot-line"/>';
  }else{
    markup+=bars.map((b,i)=>{
      const c=b.close>=b.open?"var(--up)":"var(--down)", yy=Math.min(y(b.open),y(b.close));
      return '<g fill="'+c+'" stroke="'+c+'"><path d="M'+x(i)+' '+y(b.high)+'V'+y(b.low)+'" stroke-width="1.2"/>'+
        '<rect x="'+(x(i)-body/2)+'" y="'+yy+'" width="'+body+'" height="'+Math.max(1.5,Math.abs(y(b.open)-y(b.close)))+'" rx=".8"/></g>';
    }).join("");
  }
  if(averages&&!intraday){
    for(const [period,color] of [[20,"var(--blue)"],[50,"var(--gold)"]]){
      let sum=0, values=[];
      for(let i=0;i<all.length;i++){sum+=all[i].close;if(i>=period)sum-=all[i-period].close;values.push(i>=period-1?sum/period:null);}
      const sliced=values.slice(-bars.length), offset=sliced.findIndex(v=>v!==null);
      if(offset>=0)markup+='<path d="'+path(sliced.slice(offset),offset)+'" fill="none" stroke="'+color+'" stroke-width="1.7" opacity=".9"/>';
    }
  }
  if(showVolume){
    const max=Math.max(1,...bars.map(b=>b.volume));
    markup+='<path class="plot-grid" d="M'+left+' '+(bottom+6)+'H'+right+'"/>';
    markup+=bars.map((b,i)=>{const h=b.volume/max*31;return '<rect x="'+(x(i)-body/2)+'" y="'+(height-27-h)+'" width="'+body+'" height="'+h+'" fill="'+(b.close>=b.open?"var(--up)":"var(--down)")+'" opacity=".36"/>';}).join("");
  }
  const ticks=width<520?3:5;
  for(let j=0;j<ticks;j++){
    const i=Math.round(j*(bars.length-1)/(ticks-1));
    const xx=x(i), anchor=j===0?"start":j===ticks-1?"end":"middle";
    markup+='<text class="plot-axis" x="'+xx+'" y="'+(height-6)+'" text-anchor="'+anchor+'">'+esc(dateLabel(bars[i].date,!!intraday))+'</text>';
  }
  const last=bars.at(-1).close, ly=y(last);
  markup+='<path d="M'+left+' '+ly+'H'+right+'" stroke="var(--accent)" stroke-dasharray="4 4" opacity=".65"/>'+
    '<rect x="'+(right+2)+'" y="'+(ly-10)+'" width="61" height="20" rx="4" fill="var(--accent)"/>'+
    '<text x="'+(right+6)+'" y="'+(ly+4)+'" class="price-tag">'+fmt(last).split(".")[0]+'</text>'+
    '<g id="chart-cursor" visibility="hidden" pointer-events="none"><path id="cursor-line" d="M0 '+top+'V'+bottom+'" stroke="var(--muted)" stroke-dasharray="3 4"/><circle id="cursor-dot" cx="0" cy="0" r="4" fill="var(--accent)" stroke="var(--bg)" stroke-width="2"/></g></svg>';
  plot.innerHTML=markup;
  plot.tabIndex=0;plot.setAttribute("aria-label","Interactive price chart. Use left and right arrow keys to inspect candles.");
  currentChart={bars,x,y,width,left,right,index:bars.length-1};
  function inspect(i){
    if(!currentChart)return;
    i=Math.max(0,Math.min(bars.length-1,i));currentChart.index=i;
    const b=bars[i], cursor=$("#chart-cursor");if(!cursor)return;
    cursor.setAttribute("visibility","visible");
    $("#cursor-line").setAttribute("transform","translate("+x(i)+" 0)");
    $("#cursor-dot").setAttribute("cx",x(i));$("#cursor-dot").setAttribute("cy",y(b.close));
    tip.hidden=false;tip.textContent=dateLabel(b.date,!!intraday)+"  O "+fmt(b.open)+"  H "+fmt(b.high)+"  L "+fmt(b.low)+"  C "+fmt(b.close);
  }
  plot.onpointermove=e=>{
    const rect=plot.getBoundingClientRect(), xx=(e.clientX-rect.left)/rect.width*width;
    inspect(Math.round((xx-left)/(right-left)*bars.length-.5));
  };
  plot.onpointerleave=()=>{const c=$("#chart-cursor");if(c)c.setAttribute("visibility","hidden");tip.hidden=true;};
  plot.onkeydown=e=>{
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();inspect(currentChart.index+(e.key==="ArrowLeft"?-1:1));}
  };
  plot.onblur=()=>{const c=$("#chart-cursor");if(c)c.setAttribute("visibility","hidden");tip.hidden=true;};
}
let resizeTimer;
const resizeObserver=new ResizeObserver(()=>{
  clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if($("#plot"))drawChart();},100);
});
resizeObserver.observe($("#main"));
function journalView(){
  const pnl=t=>(t.exit-t.entry)*t.quantity*(t.side==="Buy"?1:-1);
  const total=state.trades.reduce((s,t)=>s+pnl(t),0), wins=state.trades.filter(t=>pnl(t)>0).length;
  const notes=state.notes.length?state.notes.map(n=>'<article class="panel note-card"><div class="panel-head"><span class="badge">'+esc(n.tag)+'</span>'+
    '<div class="inline-actions"><button class="text-btn" data-edit-note="'+esc(n.id)+'">Edit</button><button class="tiny-btn" data-delete-note="'+esc(n.id)+'" aria-label="Delete note">'+icon("trash")+'</button></div></div>'+
    '<h2>'+esc(n.title)+'</h2><p class="note-body">'+esc(n.body)+'</p><small class="muted">'+esc(n.date)+'</small></article>').join(""):
    '<div class="panel empty">No notes yet. Add your first research observation.</div>';
  const trades=state.trades.length?'<div class="table-scroll"><table><thead><tr><th>Date</th><th>Symbol</th><th>Side</th><th>Entry</th><th>Exit</th><th>Qty</th><th>P&L</th><th></th></tr></thead><tbody>'+
    state.trades.map(t=>'<tr><td>'+esc(t.date)+'</td><td>'+esc(t.symbol)+'</td><td>'+esc(t.side)+'</td><td>'+fmt(t.entry)+'</td><td>'+fmt(t.exit)+'</td><td>'+fmt(t.quantity)+'</td><td class="'+direction(pnl(t))+'">₹'+signed(pnl(t))+'</td><td><button class="tiny-btn" data-delete-trade="'+esc(t.id)+'" aria-label="Delete trade">'+icon("trash")+'</button></td></tr>').join("")+
    '</tbody></table></div>':'<div class="empty">No trades recorded yet.</div>';
  return pageHead("PERSONAL RESEARCH","Trade journal","Keep notes and review your recorded trades.",button(journalTab==="notes"?"Add note":"Add trade","new-entry","plus","primary"))+
    '<div class="journal-stats"><div class="panel stat"><small>Recorded trades</small><b>'+state.trades.length+'</b></div>'+
    '<div class="panel stat"><small>Net P&L</small><b class="'+direction(total)+'">₹'+signed(total)+'</b></div>'+
    '<div class="panel stat"><small>Win rate</small><b>'+(state.trades.length?Math.round(wins/state.trades.length*100)+"%":"—")+'</b></div></div>'+
    '<div class="segmented journal-tabs"><button data-journal="notes" aria-pressed="'+(journalTab==="notes")+'">Research notes</button><button data-journal="trades" aria-pressed="'+(journalTab==="trades")+'">Trade log</button></div>'+
    (journalTab==="notes"?'<div class="notes-grid">'+notes+'</div>':'<section class="panel">'+trades+'</section>');
}
function learnView(){
  const lessons=[
    ["OHLC","Open is the first price, high and low are the session extremes, and close is the final price."],
    ["Volume","The number of units traded. A move on higher volume can indicate broader participation."],
    ["RSI","A momentum oscillator from 0 to 100. Readings above 70 or below 30 are commonly watched."],
    ["MACD","The difference between 12- and 26-period exponential averages, compared with a signal line."],
    ["Support","An area where buying has previously emerged. It can break and is never guaranteed."],
    ["Resistance","An area where selling has previously emerged. It can be crossed as conditions change."],
    ["ATR","Average true range measures price movement, including gaps. It does not predict direction."],
    ["Forecast uncertainty","A statistical range describes uncertainty from historical errors. Future conditions can differ."]
  ];
  return pageHead("LEARNING DESK","Market fundamentals","Short explanations for the tools in your workspace.")+
    '<div class="learn-grid">'+lessons.map(([n,d],i)=>'<article class="panel padded"><span class="lesson-icon">'+icon(i%2?"layers":"pulse")+'</span><h2>'+esc(n)+'</h2><p class="muted">'+esc(d)+'</p></article>').join("")+'</div>';
}
function settingsView(){
  return pageHead("WORKSPACE SETTINGS","Settings","Manage data sources, appearance and your saved workspace.")+
    '<div class="settings-grid"><section class="panel padded"><div class="panel-head"><div><p class="mini-label">MARKET DATA</p><h2>Data source</h2></div></div>'+
    '<p class="muted">Sample data is synthetic. Provider data requires a running server and a configured Twelve Data key.</p>'+
    '<div class="settings-options">'+["demo","provider","import"].map((v,i)=>'<button class="option '+(sourceMode===v?"active":"")+'" data-source="'+v+'" '+(v==="provider"&&!providerConfigured?"disabled":"")+'>'+
      '<b>'+["Sample data","Twelve Data API","Imported CSV"][i]+'</b><small>'+["Offline synthetic history","Server-side provider connection","Daily history for selected symbols"][i]+'</small></button>').join("")+'</div>'+
    '<form id="csv-form" class="form-stack"><h3>Import daily OHLCV</h3><label>Instrument <select name="symbol">'+instruments.map(x=>'<option '+(x.symbol===selected?"selected":"")+' value="'+x.symbol+'">'+esc(x.symbol)+'</option>').join("")+'</select></label>'+
    '<label>CSV file <input name="file" type="file" accept=".csv,text/csv" required></label><small class="muted">Columns date, open, high, low, close, volume. Include 65–1,000 daily rows.</small><button class="btn primary" type="submit">'+icon("upload")+'Import CSV</button></form></section>'+
    '<section class="panel padded"><p class="mini-label">PREFERENCES</p><h2>Appearance</h2><div class="theme-options">'+
    ["mint","blue","violet","gold"].map(t=>'<button class="theme-choice '+(state.theme===t?"active":"")+'" data-theme="'+t+'" aria-pressed="'+(state.theme===t)+'"><i class="'+t+'"></i>'+t+'</button>').join("")+'</div>'+
    '<hr><h2>Workspace storage</h2><p class="muted">'+(backend?"Server storage is connected for this browser session.":"This static deployment saves your workspace in this browser.")+'</p>'+
    button("Export workspace","export","download")+
    '<p class="muted">Provider keys stay on the server. See the project README for server setup.</p></section></div>'+
    '<section class="panel padded account-panel"><p class="mini-label">ACCOUNT</p><h2>Workspace account</h2>'+
    (backend?(identity?'<p class="muted">Signed in as '+esc(identity.email)+'</p>'+button("Sign out","logout","shield"):
      '<p class="muted">Create an account to access this server workspace across devices.</p><div class="inline-actions">'+button("Create account","register","plus","primary")+button("Sign in","login","shield")+'</div>'):
      '<p class="muted">Accounts require the Node.js server. This static site stores your workspace in this browser.</p>')+'</section>';
}
function openDialog(title,body){
  $("#dialog-title").textContent=title;$("#dialog-body").innerHTML=body;
  if(!$("#dialog").open)$("#dialog").showModal();
}
function closeDialog(){$("#dialog").close();}
function symbolSelect(name,value){
  return '<select name="'+name+'">'+instruments.map(x=>'<option value="'+x.symbol+'" '+(x.symbol===value?"selected":"")+'>'+esc(x.symbol+" · "+x.name)+'</option>').join("")+'</select>';
}
function watchDialog(){
  openDialog("Manage watchlist",'<div class="pick-list">'+instruments.map(x=>
    '<label><input type="checkbox" data-watch-check="'+x.symbol+'" '+(state.watchlist.includes(x.symbol)?"checked":"")+'><span><b>'+esc(x.symbol)+'</b><small>'+esc(x.name)+'</small></span></label>').join("")+
    '</div><button class="btn primary full" data-action="close-dialog">Done</button>');
}
function alertsDialog(){
  const list=state.alerts.map(a=>{
    const q=quote(a.symbol), hit=q&&(a.direction==="above"?q.last.close>=a.price:q.last.close<=a.price);
    return '<div class="alert-row"><span><b>'+esc(a.symbol)+'</b><small>'+esc(a.direction)+' '+fmt(a.price)+' · '+(hit?"Triggered":q?"Watching":"Data unavailable")+'</small></span>'+
      '<button class="tiny-btn" data-delete-alert="'+esc(a.id)+'" aria-label="Delete alert">'+icon("trash")+'</button></div>';
  }).join("");
  openDialog("Price alerts",'<p class="muted">Thresholds are checked against loaded prices while the app is open.</p>'+
    '<form id="alert-form" class="form-stack"><label>Instrument '+symbolSelect("symbol",selected)+'</label>'+
    '<div class="form-row"><label>Direction <select name="direction"><option value="above">Above</option><option value="below">Below</option></select></label>'+
    '<label>Price <input name="price" type="number" min=".01" step=".01" required></label></div>'+
    '<button class="btn primary" type="submit">'+icon("plus")+'Add alert</button></form>'+
    '<div class="dialog-list">'+(list||'<p class="muted">No alerts configured.</p>')+'</div>');
}
function updateAlertDot(){
  const triggered=state.alerts.some(a=>{
    const q=quote(a.symbol);return q&&(a.direction==="above"?q.last.close>=a.price:q.last.close<=a.price);
  });
  $("#alert-dot").hidden=!triggered;
}
function noteDialog(id){
  const n=state.notes.find(x=>x.id===id);
  openDialog(n?"Edit research note":"Add research note",'<form id="note-form" class="form-stack">'+
    '<input type="hidden" name="id" value="'+esc(n?.id||"")+'"><label>Title <input name="title" maxlength="100" required value="'+esc(n?.title||"")+'"></label>'+
    '<label>Tag <select name="tag">'+["Intraday","Swing","Positional","Learning"].map(t=>'<option '+(n?.tag===t?"selected":"")+'>'+t+'</option>').join("")+'</select></label>'+
    '<label>Analysis <textarea name="body" maxlength="5000" rows="5" required>'+esc(n?.body||"")+'</textarea></label>'+
    '<button class="btn primary" type="submit">Save note</button></form>');
}
function tradeDialog(){
  const price=quote(selected)?.last.close||100;
  openDialog("Record a closed trade",'<form id="trade-form" class="form-stack"><div class="form-row"><label>Instrument '+symbolSelect("symbol",selected)+'</label>'+
    '<label>Side <select name="side"><option>Buy</option><option>Sell</option></select></label></div>'+
    '<div class="form-row"><label>Entry <input name="entry" type="number" min=".01" step=".01" value="'+price+'" required></label>'+
    '<label>Exit <input name="exit" type="number" min=".01" step=".01" required></label></div>'+
    '<div class="form-row"><label>Stop loss <input name="stop" type="number" min=".01" step=".01" required></label>'+
    '<label>Target <input name="target" type="number" min=".01" step=".01" required></label></div>'+
    '<div class="form-row"><label>Quantity <input name="quantity" type="number" min="1" step="1" required></label>'+
    '<label>Date <input name="date" type="date" value="'+new Date().toISOString().slice(0,10)+'" required></label></div>'+
    '<button class="btn primary" type="submit">Save trade record</button></form><p class="muted">This records a trade. It does not place orders.</p>');
}
function authDialog(mode){
  const create=mode==="register";
  openDialog(create?"Create workspace account":"Sign in",'<form id="auth-form" class="form-stack">'+
    '<input type="hidden" name="mode" value="'+mode+'"><label>Email <input name="email" type="email" autocomplete="email" maxlength="254" required></label>'+
    '<label>Password <input name="password" type="password" autocomplete="'+(create?"new-password":"current-password")+'" minlength="12" maxlength="128" required></label>'+
    (create?'<small class="muted">Use at least 12 characters. Your current workspace will be copied to the new account.</small>':"")+
    '<button class="btn primary" type="submit">'+(create?"Create account":"Sign in")+'</button></form>');
}
async function authRequest(action,body){
  const res=await fetch("./api/auth/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const result=await res.json();if(!res.ok)throw Error(result.error||"Account request failed.");return result;
}
async function changeIdentity(next){
  identity=next;
  const res=await fetch("./api/state");if(!res.ok)throw Error("Could not load workspace.");
  const saved=await res.json();
  if(saved.state)state=normalize(saved.state);
  else if(!identity){
    try{state=normalize(JSON.parse(localStorage.getItem(storageKey)));}catch{state=defaults();}
  }else state=defaults();
  sourceMode="demo";providerData.clear();modelCache.clear();selected="NIFTY50";range="1M";
  document.documentElement.dataset.theme=state.theme;
  $("#storage-label").textContent=identity?"Account workspace":"Server workspace";
  if(!saved.state)persist();
}
async function loadProvider(symbol,requestedRange=range){
  const res=await fetch("./api/series?source=provider&symbol="+encodeURIComponent(symbol)+"&range="+requestedRange);
  const data=await res.json();
  if(!res.ok)throw Error(data.error||"Provider request failed.");
  providerData.set(symbol,data);
}
async function selectSymbol(symbol,go=true){
  if(!bySymbol(symbol))return;
  selected=symbol;
  $("#search").value="";$("#search-results").hidden=true;
  if(sourceMode==="provider"&&!providerData.has(symbol)){
    try{await loadProvider(symbol);}catch(e){toast(e.message,true);}
  }
  if(go)navigate("markets");else render();
}
function toggleStar(symbol){
  if(!bySymbol(symbol))return;
  if(state.watchlist.includes(symbol)){state.watchlist=state.watchlist.filter(x=>x!==symbol);toast("Removed from watchlist");}
  else{state.watchlist.push(symbol);toast("Added to watchlist");}
  persist();render();
}
function exportState(){
  const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="tradex-workspace.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast("Workspace exported");
}
document.addEventListener("click",async e=>{
  const el=e.target.closest("button, [data-select], a");
  if(!el)return;
  if(el.dataset.go){navigate(el.dataset.go);return;}
  if(el.dataset.select){await selectSymbol(el.dataset.select);return;}
  if(el.dataset.star){toggleStar(el.dataset.star);return;}
  if(el.dataset.range){
    range=el.dataset.range;
    if(sourceMode==="provider"&&range==="1D"&&!providerData.get(selected)?.intraday?.length){
      try{await loadProvider(selected,"1D");}catch(err){range="1M";toast(err.message,true);}
    }
    render();return;
  }
  if(el.dataset.journal){journalTab=el.dataset.journal;render();return;}
  if(el.dataset.theme){state.theme=el.dataset.theme;persist();render();return;}
  if(el.dataset.source){
    const next=el.dataset.source;
    if(next==="provider"&&!providerConfigured)return;
    if(next==="import"&&!Object.keys(state.imports).length){toast("Import a CSV first.",true);return;}
    sourceMode=next;range=next==="import"?"1M":range;
    if(next==="provider"){
      if(!providerSymbols.includes(selected))selected=providerSymbols.find(s=>bySymbol(s))||selected;
      try{await loadProvider(selected);}catch(err){toast(err.message,true);}
    }
    if(next==="import"&&!state.imports[selected])selected=Object.keys(state.imports)[0];
    render();return;
  }
  if(el.dataset.editNote){noteDialog(el.dataset.editNote);return;}
  if(el.dataset.deleteNote||el.dataset.deleteTrade||el.dataset.deleteAlert){
    if(!confirm("Delete this record?"))return;
    if(el.dataset.deleteNote)state.notes=state.notes.filter(x=>x.id!==el.dataset.deleteNote);
    if(el.dataset.deleteTrade)state.trades=state.trades.filter(x=>x.id!==el.dataset.deleteTrade);
    if(el.dataset.deleteAlert)state.alerts=state.alerts.filter(x=>x.id!==el.dataset.deleteAlert);
    persist();if(el.dataset.deleteAlert)alertsDialog();else render();toast("Record deleted");return;
  }
  switch(el.dataset.action){
    case "go-markets":navigate("markets");break;
    case "chart-type":chartType=chartType==="candles"?"line":"candles";render();break;
    case "watchlist":watchDialog();break;
    case "close-dialog":closeDialog();render();break;
    case "new-entry":journalTab==="notes"?noteDialog():tradeDialog();break;
    case "export":exportState();break;
    case "register":case "login":authDialog(el.dataset.action);break;
    case "logout":
      try{await flushSave();await authRequest("logout",{});await changeIdentity(null);render();toast("Signed out");}
      catch(err){toast(err.message,true);}
      break;
    case "refresh":
      if(sourceMode==="provider"){
        el.disabled=true;
        try{await loadProvider(selected);toast("Provider data refreshed");}catch(err){toast(err.message,true);}
        finally{render();}
      }else{render();toast(sourceMode==="demo"?"Sample data refreshed":"Imported data is up to date");}
      break;
  }
});
document.addEventListener("change",async e=>{
  const el=e.target;
  if(el.id==="instrument"){await selectSymbol(el.value,false);return;}
  if(el.id==="averages"){averages=el.checked;drawChart();return;}
  if(el.id==="volume"){showVolume=el.checked;drawChart();return;}
  if(el.dataset.watchCheck){
    const symbol=el.dataset.watchCheck;
    state.watchlist=el.checked?[...new Set([...state.watchlist,symbol])]:state.watchlist.filter(x=>x!==symbol);
    persist();
  }
});
document.addEventListener("submit",async e=>{
  const form=e.target, fd=new FormData(form);
  if(!["note-form","trade-form","alert-form","csv-form","auth-form"].includes(form.id))return;
  e.preventDefault();
  if(form.id==="auth-form"){
    const mode=String(fd.get("mode")), submit=form.querySelector("button[type=submit]");
    submit.disabled=true;
    try{
      await flushSave();
      const result=await authRequest(mode,{email:String(fd.get("email")),password:String(fd.get("password")),
        ...(mode==="register"?{workspace:state}:{})});
      await changeIdentity(result.identity);closeDialog();render();toast(mode==="register"?"Account created":"Signed in");
    }catch(err){toast(err.message,true);submit.disabled=false;}
    return;
  }
  if(form.id==="note-form"){
    const title=String(fd.get("title")).trim(),body=String(fd.get("body")).trim(),id=fd.get("id");
    if(!title||!body){toast("Title and analysis are required.",true);return;}
    if(!id&&state.notes.length>=200){toast("Note limit reached.",true);return;}
    const note={id:id||uid(),title,body,tag:String(fd.get("tag")),date:new Date().toISOString().slice(0,10)};
    state.notes=id?state.notes.map(n=>n.id===id?note:n):[note,...state.notes];
    persist();closeDialog();render();toast("Research note saved");
  }
  if(form.id==="trade-form"){
    const t={id:uid(),symbol:String(fd.get("symbol")),side:String(fd.get("side")),date:String(fd.get("date"))};
    for(const k of ["entry","exit","stop","target","quantity"])t[k]=Number(fd.get(k));
    if(![t.entry,t.exit,t.stop,t.target,t.quantity].every(n=>Number.isFinite(n)&&n>0)||!Number.isInteger(t.quantity)){
      toast("Enter valid positive trade values.",true);return;
    }
    if(t.side==="Buy"?(t.stop>=t.entry||t.target<=t.entry):(t.stop<=t.entry||t.target>=t.entry)){
      toast("Stop and target must match the trade direction.",true);return;
    }
    if(state.trades.length>=500){toast("Trade limit reached.",true);return;}
    state.trades.unshift(t);journalTab="trades";persist();closeDialog();render();toast("Trade record saved");
  }
  if(form.id==="alert-form"){
    const price=Number(fd.get("price"));
    if(!Number.isFinite(price)||price<=0||state.alerts.length>=50){toast("Invalid price or alert limit reached.",true);return;}
    state.alerts.push({id:uid(),symbol:String(fd.get("symbol")),direction:String(fd.get("direction")),price});
    persist();alertsDialog();updateAlertDot();toast("Price alert added");
  }
  if(form.id==="csv-form"){
    try{
      const file=fd.get("file");if(!file?.size)throw Error("Select a CSV file.");
      if(file.size>500000)throw Error("CSV must be smaller than 500 KB.");
      const bars=parseCsv(await file.text()),symbol=String(fd.get("symbol"));
      state.imports[symbol]=bars;selected=symbol;sourceMode="import";range="1M";modelCache.clear();
      persist();render();toast("Imported "+bars.length+" daily observations");
    }catch(err){toast(err.message,true);}
  }
});
$("#dialog-close").addEventListener("click",()=>{closeDialog();render();});
$("#dialog").addEventListener("close",()=>{if(route==="overview"||route==="markets")drawChart();else render();});
$("#alerts-open").addEventListener("click",alertsDialog);
$("#menu-toggle").addEventListener("click",()=>{
  const open=$("#sidebar").classList.toggle("open");$("#menu-toggle").setAttribute("aria-expanded",String(open));
});
const search=$("#search"),results=$("#search-results");
function searchResults(){
  const q=search.value.trim().toLowerCase();
  if(!q){results.hidden=true;return;}
  const found=instruments.filter(x=>(x.symbol+" "+x.name+" "+x.sector).toLowerCase().includes(q)).slice(0,8);
  results.innerHTML=found.length?found.map(x=>'<button data-select="'+x.symbol+'"><span class="asset-avatar">'+esc(x.symbol.slice(0,2))+'</span><span><b>'+esc(x.symbol)+'</b><small>'+esc(x.name)+'</small></span></button>').join(""):'<p class="empty">No matching symbols.</p>';
  results.hidden=false;
}
search.addEventListener("input",searchResults);
search.addEventListener("keydown",e=>{
  if(e.key==="Escape"){results.hidden=true;search.blur();}
  if(e.key==="Enter"&&!results.hidden){const first=results.querySelector("[data-select]");if(first){e.preventDefault();first.click();}}
  if(e.key==="ArrowDown"&&!results.hidden){e.preventDefault();results.querySelector("button")?.focus();}
});
document.addEventListener("click",e=>{if(!e.target.closest(".search-wrap"))results.hidden=true;});
document.addEventListener("keydown",e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();search.focus();searchResults();}
  if(e.key==="Escape"){results.hidden=true;$("#sidebar").classList.remove("open");$("#menu-toggle").setAttribute("aria-expanded","false");}
});
window.addEventListener("hashchange",()=>setRoute(location.hash.slice(1)));
async function boot(){
  document.documentElement.dataset.theme=state.theme;
  setRoute(location.hash.slice(1)||"overview");
  $("#storage-label").textContent="Browser storage";
  if(!location.hostname.endsWith("github.io")){
    try{
      const health=await fetch("./api/health",{signal:AbortSignal.timeout(2500)});
      if(!health.ok||!health.headers.get("content-type")?.includes("application/json"))return;
      const info=await health.json();if(info.app!=="TRADEX")return;
      backend=true;providerConfigured=info.providerConfigured;providerSymbols=info.providerSymbols||[];
      const auth=await fetch("./api/auth/me");if(!auth.ok)throw Error("Account service unavailable");
      identity=(await auth.json()).identity;
      const response=await fetch("./api/state");if(!response.ok)throw Error("Storage unavailable");
      const saved=await response.json();
      if(saved.state){state=normalize(saved.state);document.documentElement.dataset.theme=state.theme;}
      else if(identity){state=defaults();}
      else persist();
      $("#storage-label").textContent=identity?"Account workspace":"Server workspace";render();
    }catch{backend=false;$("#storage-label").textContent="Browser storage";}
  }
}
boot();
