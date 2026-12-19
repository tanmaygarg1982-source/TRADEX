import {instruments,cryptoInstruments,isCrypto,ranges,counts,demoDaily,demoIntraday,indicators,forecast,ema,parseCsv,rsiSeries} from "./market.js";
import {getCryptoQuotes,getCryptoSeries} from "./live-market.js";

const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icon=n=>'<svg class="icon" aria-hidden="true"><use href="#i-'+n+'"/></svg>';
const fmt=n=>Number.isFinite(n)?n.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}):"—";
const axisPrice=n=>Number.isFinite(n)?n.toLocaleString("en-US",{maximumFractionDigits:n<100?3:0}):"—";
const compact=n=>Number.isFinite(n)?new Intl.NumberFormat("en-IN",{notation:"compact",maximumFractionDigits:1}).format(n):"—";
const signed=n=>(n>=0?"+":"−")+fmt(Math.abs(n));
const percent=n=>(n>=0?"+":"−")+Math.abs(n).toFixed(2)+"%";
const direction=n=>n>=0?"positive":"negative";
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const bySymbol=s=>instruments.find(x=>x.symbol===s);
const defaults=()=>({watchlist:["RELIANCE","TCS","HDFCBANK","INFY","ICICIBANK","ITC","SBIN","BHARTIARTL"],alerts:[],notes:[],trades:[],imports:{},entries:{},theme:"mint"});
const storageKey="tradex-pro-v1";
function normalize(s){
  const d=defaults(), known=new Set(instruments.map(x=>x.symbol));
  if(!s||typeof s!=="object")return d;
  return {...d,
    watchlist:Array.isArray(s.watchlist)?[...new Set(s.watchlist.filter(x=>known.has(x)))].slice(0,instruments.length):[...new Set(d.watchlist)],
    alerts:Array.isArray(s.alerts)?s.alerts.filter(x=>x&&known.has(x.symbol)&&Number.isFinite(x.price)&&["above","below"].includes(x.direction)).slice(0,50):[],
    notes:Array.isArray(s.notes)?s.notes.filter(x=>x&&typeof x.title==="string"&&typeof x.body==="string").slice(0,200):[],
    trades:Array.isArray(s.trades)?s.trades.filter(x=>x&&known.has(x.symbol)&&[x.entry,x.exit,x.quantity,x.stop,x.target].every(Number.isFinite)).slice(0,500):[],
    imports:s.imports&&typeof s.imports==="object"?s.imports:{},
    entries:s.entries&&typeof s.entries==="object"?s.entries:{},
    theme:["mint","blue","violet","gold","light","graphite","ocean","plum","sand"].includes(s.theme)?s.theme:"mint"};
}
let state;
try{state=normalize(JSON.parse(localStorage.getItem(storageKey)));}catch{state=defaults();}
let route="overview", selected="BTC-USD", range="1M", chartType="candles", averages=true, showVolume=true, showRsi=false,showBands=false,showLevels=false;
let backend=false, identity=null, providerConfigured=false, providerSymbols=[], sourceMode="demo", journalTab="notes";
let providerData=new Map(), demoCache=new Map(), modelCache=new Map(), currentChart=null, saveTimer, saveQueue=Promise.resolve(), toastTimer;
let cryptoData=new Map(),cryptoQuotes=new Map(),cryptoStatus="connecting",liveBusy=false,entryEdit=null,entrySymbol="NIFTY50",entryPage=0,lessonSelected=0,resetRisk=false;
let equityBusy=false,lastEquityRefresh=0;
function demo(symbol){
  if(!demoCache.has(symbol))demoCache.set(symbol,{daily:demoDaily(symbol),intraday:demoIntraday(symbol)});
  return demoCache.get(symbol);
}
function dataFor(symbol){
  if(sourceMode==="manual")return state.entries[symbol]?.length?{daily:state.entries[symbol],intraday:[],source:"Daily entries",asOf:state.entries[symbol].at(-1).date}:null;
  if(sourceMode==="import"&&state.imports[symbol]?.length>=65){
    const daily=state.imports[symbol];return {daily,intraday:[],source:"CSV import",asOf:daily.at(-1).date};
  }
  if(isCrypto(symbol))return cryptoData.get(symbol)||null;
  if(sourceMode==="provider")return providerData.get(symbol)||null;
  if(sourceMode==="import"){
    const daily=state.imports[symbol];
    return Array.isArray(daily)&&daily.length>=65?{daily,intraday:[],source:"CSV import",asOf:daily.at(-1).date}:null;
  }
  return demo(symbol);
}
function quote(symbol){
  if(isCrypto(symbol)&&sourceMode!=="manual"&&!(sourceMode==="import"&&state.imports[symbol]?.length>=65)){
    const q=cryptoQuotes.get(symbol);
    if(q)return {last:{close:q.price},prev:q.open,change:q.price-q.open,pct:q.changePct};
  }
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
  const allowed=["overview","markets","lab","forecast","data","journal","learn","account","settings"];
  route=allowed.includes(name)?name:"overview";
  const labels={overview:"Overview",markets:"Market analysis",lab:"Analysis lab",forecast:"AI forecast",data:"Daily data",journal:"Trade journal",learn:"Learning desk",account:"Account",settings:"Settings"};
  $("#crumb").textContent=labels[route];
  document.querySelectorAll("[data-route]").forEach(a=>{
    if(a.dataset.route===route)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
  });
  $("#sidebar").classList.remove("open");$("#menu-toggle").setAttribute("aria-expanded","false");
  render();window.scrollTo({top:0,behavior:"instant"});
}
function navigate(name){if(location.hash.slice(1)===name)setRoute(name);else location.hash=name;}
function sourceLabel(symbol=selected){
  if(sourceMode==="manual")return "Daily entries";
  if(sourceMode==="import"&&state.imports[symbol]?.length>=65)return "CSV import";
  if(isCrypto(symbol))return cryptoStatus==="live"?"Coinbase live":cryptoStatus==="stale"?"Coinbase · stale":"Coinbase unavailable";
  return sourceMode==="provider"?(providerData.has(symbol)?"Twelve Data":"Provider · not loaded"):sourceMode==="import"?"CSV import":"Sample data";
}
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
      '<span class="watch-name"><b>'+esc(s)+'</b><small>'+esc(item.sector)+' · '+esc(sourceLabel(s))+'</small></span></button>'+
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
    '<div class="chart-toolbar"><div class="segmented" aria-label="Chart timeframe">'+ranges.map(r=>'<button data-range="'+r+'" aria-pressed="'+(range===r)+'" '+(["import","manual"].includes(sourceMode)&&r==="1D"?"disabled":"")+'>'+r+'</button>').join("")+'</div>'+
    '<div class="chart-tools"><button class="tool-btn" data-action="chart-type" aria-label="Toggle chart style">'+icon("chart")+(chartType==="candles"?"Candles":"Line")+'</button></div></div>'+
    '<div class="chart-wrap"><div id="plot" class="plot"></div><div id="chart-tip" class="chart-tip" hidden></div></div>'+
    '<div class="chart-footer"><div class="chart-options"><label><input type="checkbox" id="averages" '+(averages?"checked":"")+'> Moving averages</label>'+
    '<label><input type="checkbox" id="volume" '+(showVolume?"checked":"")+'> Volume</label>'+
    '<label><input type="checkbox" id="rsi" '+(showRsi?"checked":"")+'> RSI</label>'+
    '<label><input type="checkbox" id="bands" '+(showBands?"checked":"")+'> Bands</label>'+
    '<label><input type="checkbox" id="levels" '+(showLevels?"checked":"")+'> Levels</label></div><span class="source-text">'+esc(sourceLabel())+' · '+(isCrypto(selected)?"USD":"INR")+'</span></div></section>';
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
  const rows=instruments.filter(x=>!["Index","Crypto"].includes(x.sector)).map(x=>({item:x,q:quote(x.symbol)})).filter(x=>x.q).sort((a,b)=>b.q.pct-a.q.pct);
  if(!rows.length)return '<section class="panel padded"><h2>Equity movers</h2><p class="muted">Load equity instruments to compare them.</p></section>';
  return '<section class="panel padded"><div class="panel-head"><div><p class="mini-label">EQUITY BREADTH</p><h2>Top movers</h2></div></div>'+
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
function liveCards(){
  return '<div class="section-heading"><div><p class="mini-label">DIGITAL ASSETS · USD</p><h2>Live market board</h2></div>'+
    '<span class="feed-pill '+(cryptoStatus==="live"?"is-live":"")+'"><i></i>'+esc(cryptoStatus==="live"?"Coinbase · 30s refresh":cryptoStatus==="connecting"?"Connecting":cryptoStatus==="stale"?"Feed delayed":"Feed unavailable")+'</span></div>'+
    '<div class="live-grid">'+cryptoInstruments.map(item=>{
      const q=cryptoQuotes.get(item.symbol),pos=q?direction(q.changePct):"muted";
      const share=q&&q.high>q.low?Math.max(0,Math.min(100,(q.price-q.low)/(q.high-q.low)*100)):0;
      return '<button class="live-card '+(selected===item.symbol?"is-selected":"")+'" data-select="'+item.symbol+'" data-live="true">'+
        '<span class="live-card-top"><span class="asset-avatar">'+esc(item.symbol.slice(0,2))+'</span><span><b>'+esc(item.name)+'</b><small>'+esc(item.symbol)+'</small></span></span>'+
        '<span class="live-price">'+(q?"$"+fmt(q.price):"—")+'</span><span class="live-card-bottom"><span class="change '+pos+'">'+(q?percent(q.changePct):"Unavailable")+'</span><small>24h</small></span>'+
        (q?.closes?.length>1?'<span class="card-spark">'+spark(q.closes.map(close=>({close})),q.changePct>=0,160,28)+'</span>':
          '<span class="range-meter" aria-hidden="true"><i style="left:'+share+'%"></i></span>')+'</button>';
    }).join("")+'</div>';
}
function renderTape(){
  const track=$("#tape-track"),items=cryptoInstruments.map(x=>cryptoQuotes.get(x.symbol)).filter(Boolean);
  if(!items.length){track.classList.remove("moving");track.textContent=cryptoStatus==="connecting"?"Connecting to market feed…":"Market feed unavailable";return;}
  const part=items.map(q=>'<span class="tape-item"><b>'+esc(q.symbol)+'</b><span>$'+fmt(q.price)+'</span><em class="'+direction(q.changePct)+'">'+percent(q.changePct)+'</em></span>').join("");
  track.innerHTML=part+'<span class="tape-copy" aria-hidden="true">'+part+'</span>';
  track.classList.add("moving");
}
async function jsonGet(url){
  const r=await fetch(url,{signal:AbortSignal.timeout(15000)}),data=await r.json();
  if(!r.ok)throw Error(data.error||"Market feed unavailable.");
  return data;
}
async function loadCrypto(symbol,requestedRange=range){
  let data;
  try{data=await getCryptoSeries(symbol,requestedRange);}catch(e){
    if(!backend)throw e;
    data=await jsonGet("./api/crypto/series?symbol="+encodeURIComponent(symbol)+"&range="+requestedRange);
  }
  cryptoData.set(symbol,data);if(data.quote)cryptoQuotes.set(symbol,{...cryptoQuotes.get(symbol),...data.quote});
  return data;
}
async function refreshLive(){
  if(liveBusy||document.hidden)return;
  liveBusy=true;
  try{
    let quotes;
    try{quotes=await getCryptoQuotes();}catch(e){
      if(!backend)throw e;
      quotes=(await jsonGet("./api/crypto/quotes")).quotes;
    }
    cryptoQuotes=new Map(quotes.map(q=>[q.symbol,q]));cryptoStatus="live";
    if(isCrypto(selected)&&sourceMode!=="manual"&&!(sourceMode==="import"&&state.imports[selected]?.length>=65)){
      try{await loadCrypto(selected,range);}catch{cryptoData.delete(selected);cryptoStatus="stale";}
    }
  }catch{cryptoStatus=cryptoQuotes.size?"stale":"unavailable";}
  finally{
    refreshEquities();
    liveBusy=false;renderTape();
    if(["overview","markets","forecast","lab"].includes(route)&&!$("#dialog").open&&!$("#main").contains(document.activeElement))render();
  }
}
function startLive(){
  refreshLive();
  setInterval(refreshLive,30000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshLive();});
}
async function refreshEquities(){
  if(!backend||sourceMode!=="provider"||equityBusy||Date.now()-lastEquityRefresh<300000)return;
  const symbols=[...new Set([selected,...state.watchlist,...instruments.filter(x=>x.sector==="Index").map(x=>x.symbol)])]
    .filter(s=>!isCrypto(s)&&providerSymbols.includes(s));
  if(!symbols.length)return;
  equityBusy=true;lastEquityRefresh=Date.now();
  try{
    for(let i=0;i<symbols.length;i++){
      if(sourceMode!=="provider"||document.hidden){lastEquityRefresh=0;break;}
      const symbol=symbols[i];
      try{await loadProvider(symbol,symbol===selected?range:"1M");}catch{}
      if(["overview","markets","forecast"].includes(route)&&!$("#dialog").open&&!$("#main").contains(document.activeElement))render();
      if(i<symbols.length-1)await new Promise(resolve=>setTimeout(resolve,8000));
    }
  }finally{equityBusy=false;}
}
function heroGraph(){
  const bars=cryptoData.get("BTC-USD")?.daily?.slice(-30);
  if(!bars?.length)return "";
  const values=bars.map(b=>b.close),lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
  const points=values.map((v,i)=>[i*420/Math.max(1,values.length-1),140-(v-lo)/span*120]);
  const line=points.map(([x,y],i)=>(i?"L":"M")+x.toFixed(1)+" "+y.toFixed(1)).join(" ");
  const color=values.at(-1)>=values[0]?"var(--up)":"var(--down)";
  return '<figure class="hero-graph"><figcaption>BTC-USD · 30D</figcaption><svg viewBox="0 0 420 150" preserveAspectRatio="none" role="img" aria-label="Bitcoin closing prices over 30 days">'+
    '<defs><linearGradient id="hero-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+color+'" stop-opacity=".28"/><stop offset="1" stop-color="'+color+'" stop-opacity="0"/></linearGradient></defs>'+
    '<path d="'+line+' L420 150 L0 150Z" fill="url(#hero-fade)"/><path class="hero-line" d="'+line+'" fill="none" stroke="'+color+'" stroke-width="2.5"/></svg></figure>';
}
function overview(){
  const actions=button("Refresh","refresh","refresh")+button("Market analysis","go-markets","chart","primary");
  return '<section class="intelligence-hero"><div class="hero-copy"><p class="eyebrow"><span></span> MARKET INTELLIGENCE</p>'+
    '<h1>Market overview</h1><p>Price action, technical signals and research in one workspace.</p>'+
    '<div class="hero-actions">'+actions+'</div></div>'+
    heroGraph()+'</section>'+
    liveCards()+'<div class="section-heading"><div><p class="mini-label">PRICE ACTION</p><h2>Chart workspace</h2></div><span class="badge">'+esc(sourceLabel())+'</span></div>'+
    '<div class="workspace-grid">'+chartPanel()+watchPanel()+'</div><div class="lower-grid">'+forecastPanel()+movers()+'</div>'+
    '<div class="section-heading"><div><p class="mini-label">INDIAN EQUITY INDICES</p><h2>Index board</h2></div><button class="text-btn" data-go="settings">Data settings</button></div>'+
    '<p class="source-note">'+(sourceMode==="demo"?"Synthetic sample data · configure a provider for market quotes.":esc(sourceLabel("NIFTY50")))+'</p>'+
    '<div class="index-grid">'+instruments.filter(x=>x.sector==="Index").map(indexCard).join("")+'</div>';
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
  const riskForm=$("#risk-form"),riskValues=riskForm&&!resetRisk?Object.fromEntries(new FormData(riskForm)):null;
  resetRisk=false;
  const views={overview,markets,lab:labView,forecast:forecastView,data:dataView,journal:journalView,learn:learnView,account:accountView,settings:settingsView};
  $("#main").innerHTML=(views[route]||overview)();
  if(route==="lab"){
    if(riskValues)for(const [key,value] of Object.entries(riskValues)){const field=$("#risk-form").elements.namedItem(key);if(field)field.value=value;}
    updateRisk();
  }
  if(route==="overview"||route==="markets")drawChart();
  updateAlertDot();
  setupReveals();
}
let revealObserver;
function setupReveals(){
  revealObserver?.disconnect();
  if(!("IntersectionObserver" in window)||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  revealObserver=new IntersectionObserver(entries=>{
    for(const e of entries)if(e.isIntersecting){e.target.classList.add("revealed");revealObserver.unobserve(e.target);}
  },{threshold:.08});
  document.querySelectorAll("#main .panel,#main .live-card").forEach(el=>{
    if(el.getBoundingClientRect().top>window.innerHeight){el.classList.add("reveal-ready");revealObserver.observe(el);}
  });
}
let scrollFrame=0;
function updateScrollProgress(){
  if(scrollFrame)return;
  scrollFrame=requestAnimationFrame(()=>{
    const el=document.documentElement,max=el.scrollHeight-el.clientHeight;
    const bar=$(".scroll-progress"),available=window.innerWidth-bar.getBoundingClientRect().left;
    bar.style.width=(max>0?Math.max(0,Math.min(1,window.scrollY/max))*available:0)+"px";
    scrollFrame=0;
  });
}
window.addEventListener("scroll",updateScrollProgress,{passive:true});
window.addEventListener("resize",updateScrollProgress,{passive:true});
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
  const count=isCrypto(selected)&&sourceMode!=="manual"?({ "1W":7,"1M":30,"3M":90,"1Y":365 }[range]||counts[range]):counts[range];
  const bars=intraday?data.intraday:all.slice(-count);
  if(!bars.length){plot.innerHTML='<div class="empty">No chart data available.</div>';return;}
  const width=Math.max(280,Math.min(1400,plot.clientWidth||700)), priceHeight=width<520?260:335,height=priceHeight+(showRsi?72:0);
  const left=8,right=width-65,top=15,bottom=priceHeight-27-(showVolume?42:0);
  const base=intraday?bars:all,bandSeries=showBands?base.map((b,i)=>{
    if(i<19)return null;
    const c=base.slice(i-19,i+1).map(x=>x.close),m=c.reduce((s,v)=>s+v,0)/20;
    const sd=Math.sqrt(c.reduce((s,v)=>s+(v-m)**2,0)/20);
    return [m+2*sd,m-2*sd];
  }).slice(-bars.length):[];
  const recent=bars.slice(-20),support=Math.min(...recent.map(b=>b.low)),resistance=Math.max(...recent.map(b=>b.high));
  const rawLo=Math.min(...bars.map(b=>b.low),...bandSeries.filter(Boolean).map(b=>b[1]));
  const rawHi=Math.max(...bars.map(b=>b.high),...bandSeries.filter(Boolean).map(b=>b[0])),pad=(rawHi-rawLo||rawHi*.01)*.1;
  const lo=rawLo-pad,hi=rawHi+pad;
  const x=i=>left+(right-left)*(i+.5)/bars.length, y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top);
  const step=(right-left)/bars.length, body=Math.max(1,Math.min(12,step*.62));
  const path=(values,offset=0)=>values.map((v,i)=>(i?"L":"M")+x(i+offset).toFixed(1)+" "+y(v).toFixed(1)).join(" ");
  let markup='<svg class="price-svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Price chart for '+esc(selected)+'">';
  markup+='<defs><linearGradient id="plot-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".25"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>';
  for(let i=0;i<5;i++){
    const v=lo+(hi-lo)*i/4, yy=y(v);
    markup+='<path class="plot-grid" d="M'+left+' '+yy+'H'+right+'"/><text class="plot-axis" x="'+(right+7)+'" y="'+(yy+4)+'">'+axisPrice(v)+'</text>';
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
  if(showBands){
    const offset=bandSeries.findIndex(Boolean);
    if(offset>=0)for(const side of [0,1]){
      const d=path(bandSeries.slice(offset).map(b=>b[side]),offset);
      markup+='<path d="'+d+'" fill="none" stroke="var(--violet)" stroke-width="1.4" stroke-dasharray="4 3" opacity=".85"/>';
    }
  }
  if(showLevels){
    for(const [value,label] of [[support,"S"],[resistance,"R"]]){
      markup+='<path d="M'+left+' '+y(value)+'H'+right+'" stroke="var(--gold)" stroke-dasharray="5 4" opacity=".8"/>'+
        '<text class="plot-axis" x="'+(left+4)+'" y="'+(y(value)-3)+'">'+label+'</text>';
    }
  }
  if(showVolume){
    const max=Math.max(1,...bars.map(b=>b.volume));
    markup+='<path class="plot-grid" d="M'+left+' '+(bottom+6)+'H'+right+'"/>';
    markup+=bars.map((b,i)=>{const h=b.volume/max*31;return '<rect x="'+(x(i)-body/2)+'" y="'+(priceHeight-27-h)+'" width="'+body+'" height="'+h+'" fill="'+(b.close>=b.open?"var(--up)":"var(--down)")+'" opacity=".36"/>';}).join("");
  }
  if(showRsi){
    const base=intraday?bars:all,values=rsiSeries(base).slice(-bars.length),start=priceHeight-16,end=height-24;
    const ry=v=>end-(end-start)*v/100;
    markup+='<rect x="'+left+'" y="'+ry(70)+'" width="'+(right-left)+'" height="'+(ry(30)-ry(70))+'" fill="var(--violet)" opacity=".08"/>';
    for(const level of [30,70])markup+='<path d="M'+left+' '+ry(level)+'H'+right+'" stroke="var(--muted)" stroke-dasharray="3 4" opacity=".35"/><text class="plot-axis" x="'+(right+7)+'" y="'+(ry(level)+4)+'">'+level+'</text>';
    const d=values.map((v,i)=>v===null?"":(i===0||values[i-1]===null?"M":"L")+x(i).toFixed(1)+" "+ry(v).toFixed(1)).join(" ");
    markup+='<path d="'+d+'" stroke="var(--violet)" stroke-width="1.8" fill="none"/><text class="plot-axis" x="'+left+'" y="'+(start+10)+'">RSI 14</text>';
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
    '<text x="'+(right+6)+'" y="'+(ly+4)+'" class="price-tag">'+axisPrice(last)+'</text>'+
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
  const totals={INR:0,USD:0};
  for(const t of state.trades)totals[isCrypto(t.symbol)?"USD":"INR"]+=pnl(t);
  const totalText=state.trades.length?Object.entries(totals).filter(([c])=>state.trades.some(t=>(isCrypto(t.symbol)?"USD":"INR")===c))
    .map(([c,v])=>(c==="USD"?"$":"₹")+signed(v)).join(" / "):"₹"+signed(0);
  const wins=state.trades.filter(t=>pnl(t)>0).length;
  const notes=state.notes.length?state.notes.map(n=>'<article class="panel note-card"><div class="panel-head"><span class="badge">'+esc(n.tag)+'</span>'+
    '<div class="inline-actions"><button class="text-btn" data-edit-note="'+esc(n.id)+'">Edit</button><button class="tiny-btn" data-delete-note="'+esc(n.id)+'" aria-label="Delete note">'+icon("trash")+'</button></div></div>'+
    '<h2>'+esc(n.title)+'</h2><p class="note-body">'+esc(n.body)+'</p><small class="muted">'+esc(n.date)+'</small></article>').join(""):
    '<div class="panel empty">No notes yet. Add your first research observation.</div>';
  const trades=state.trades.length?'<div class="table-scroll"><table><thead><tr><th>Date</th><th>Symbol</th><th>Side</th><th>Entry</th><th>Exit</th><th>Qty</th><th>P&L</th><th></th></tr></thead><tbody>'+
    state.trades.map(t=>'<tr><td>'+esc(t.date)+'</td><td>'+esc(t.symbol)+'</td><td>'+esc(t.side)+'</td><td>'+fmt(t.entry)+'</td><td>'+fmt(t.exit)+'</td><td>'+esc(t.quantity)+'</td><td class="'+direction(pnl(t))+'">'+(isCrypto(t.symbol)?"$":"₹")+signed(pnl(t))+'</td><td><button class="tiny-btn" data-delete-trade="'+esc(t.id)+'" aria-label="Delete trade">'+icon("trash")+'</button></td></tr>').join("")+
    '</tbody></table></div>':'<div class="empty">No trades recorded yet.</div>';
  return pageHead("PERSONAL RESEARCH","Trade journal","Keep notes and review your recorded trades.",button(journalTab==="notes"?"Add note":"Add trade","new-entry","plus","primary"))+
    '<div class="journal-stats"><div class="panel stat"><small>Recorded trades</small><b>'+state.trades.length+'</b></div>'+
    '<div class="panel stat"><small>Net P&L by currency</small><b>'+esc(totalText)+'</b></div>'+
    '<div class="panel stat"><small>Win rate</small><b>'+(state.trades.length?Math.round(wins/state.trades.length*100)+"%":"—")+'</b></div></div>'+
    '<div class="segmented journal-tabs"><button data-journal="notes" aria-pressed="'+(journalTab==="notes")+'">Research notes</button><button data-journal="trades" aria-pressed="'+(journalTab==="trades")+'">Trade log</button></div>'+
    (journalTab==="notes"?'<div class="notes-grid">'+notes+'</div>':'<section class="panel">'+trades+'</section>');
}
const patterns=[
  {name:"Doji",type:"Indecision",bars:[[8,11,3,8]],text:"Open and close are nearly equal. The long wicks show movement in both directions. Context matters."},
  {name:"Hammer",type:"Potential reversal",bars:[[8,10,2,9]],text:"A small body near the high and a long lower wick can appear after a decline. Look for confirmation in later candles."},
  {name:"Shooting star",type:"Potential reversal",bars:[[4,12,2,5]],text:"A small body near the low and a long upper wick can appear after an advance. The shape alone is inconclusive."},
  {name:"Bullish engulfing",type:"Two-candle pattern",bars:[[9,10,5,6],[5,12,4,11]],text:"The second rising body engulfs the first falling body. Its relevance depends on the preceding trend."},
  {name:"Bearish engulfing",type:"Two-candle pattern",bars:[[5,10,4,9],[10,11,3,4]],text:"The second falling body engulfs the first rising body. Volume and subsequent price action provide context."},
  {name:"Morning star",type:"Three-candle pattern",bars:[[11,12,6,7],[6,8,4,6.5],[7,12,6,11]],text:"A falling candle, a small body and a rising candle form a possible reversal sequence after a decline."}
];
function candleDiagram(bars){
  return '<svg class="candle-diagram" viewBox="0 0 180 100" aria-hidden="true">'+
    [25,50,75].map(y=>'<path d="M8 '+y+'H172" class="plot-grid"/>').join("")+
    bars.map(([o,h,l,c],i)=>{
      const x=90+(i-(bars.length-1)/2)*40,y=v=>91-v*6.3,col=c>=o?"var(--up)":"var(--down)";
      return '<g stroke="'+col+'" fill="'+col+'"><path d="M'+x+' '+y(h)+'V'+y(l)+'" stroke-width="2"/>'+
        '<rect x="'+(x-9)+'" y="'+Math.min(y(o),y(c))+'" width="18" height="'+Math.max(2,Math.abs(y(o)-y(c)))+'" rx="2"/></g>';
    }).join("")+'</svg>';
}
function learnView(){
  const p=patterns[lessonSelected];
  return pageHead("LEARNING DESK","Candlestick atlas","Study candle structure and common patterns with illustrated examples.")+
    '<section class="panel padded atlas-detail"><div>'+candleDiagram(p.bars)+'</div><div><p class="mini-label">'+esc(p.type)+'</p><h2>'+esc(p.name)+'</h2><p class="muted">'+esc(p.text)+'</p></div></section>'+
    '<div class="section-heading"><div><p class="mini-label">PATTERN LIBRARY</p><h2>Explore patterns</h2></div></div>'+
    '<div class="learn-grid">'+patterns.map((v,i)=>'<button class="panel pattern-card '+(i===lessonSelected?"selected":"")+'" data-pattern="'+i+'" aria-pressed="'+(i===lessonSelected)+'">'+
      candleDiagram(v.bars)+'<b>'+esc(v.name)+'</b><small>'+esc(v.type)+'</small></button>').join("")+'</div>'+
    '<div class="section-heading"><div><p class="mini-label">REFERENCE</p><h2>Market fundamentals</h2></div></div>'+
    '<div class="learn-grid">'+[
      ["OHLC","Open and close define the body. High and low define the wick extremes."],
      ["Volume","The number of units traded in a period. Compare it with recent activity."],
      ["RSI","A momentum oscillator from 0 to 100. Thresholds require context."],
      ["MACD","The difference between two exponential averages, compared with a signal line."],
      ["Support & resistance","Areas of past buying or selling pressure can break as conditions change."],
      ["ATR","Average true range measures volatility, including gaps. It does not predict direction."]
    ].map(([n,d])=>'<article class="panel padded"><h2>'+esc(n)+'</h2><p class="muted">'+esc(d)+'</p></article>').join("")+'</div>';
}
const todayIndia=()=>{
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const get=t=>parts.find(p=>p.type===t).value;
  return get("year")+"-"+get("month")+"-"+get("day");
};
function dataView(){
  const rows=state.entries[entrySymbol]||[],edit=rows.find(r=>r.date===entryEdit);
  const pages=Math.max(1,Math.ceil(rows.length/30));entryPage=Math.min(entryPage,pages-1);
  const field=(name,label,value)=>'<label>'+label+' <input name="'+name+'" type="number" min="'+(name==="volume"?"0":"0.00000001")+'" step="any" value="'+esc(value??"")+'" required></label>';
  return pageHead("RESEARCH DATA","Daily data entry","Record your own daily OHLCV observations and analyze the resulting series.")+
    '<div class="settings-grid"><section class="panel padded"><div class="panel-head"><h2>'+(edit?"Edit observation":"New observation")+'</h2></div>'+
    '<form id="entry-form" class="form-stack"><label>Instrument <select id="entry-symbol" name="symbol">'+instruments.map(x=>'<option value="'+x.symbol+'" '+(x.symbol===entrySymbol?"selected":"")+'>'+esc(x.symbol+" · "+x.name)+'</option>').join("")+'</select></label>'+
    '<label>Session date <input name="date" type="date" value="'+esc(edit?.date||todayIndia())+'" required></label>'+
    '<div class="form-row">'+field("open","Open",edit?.open)+field("high","High",edit?.high)+'</div>'+
    '<div class="form-row">'+field("low","Low",edit?.low)+field("close","Close",edit?.close)+'</div>'+
    field("volume","Volume",edit?.volume??0)+'<button class="btn primary" type="submit">'+(edit?"Save changes":"Save observation")+'</button>'+
    (edit?'<button class="btn secondary" type="button" data-action="cancel-entry">Cancel edit</button>':"")+'</form></section>'+
    '<section class="panel padded"><p class="mini-label">DATASET</p><h2>'+esc(entrySymbol)+'</h2><div class="entry-count">'+rows.length+' observations</div>'+
    '<p class="muted">Daily entries are stored with your workspace. Forecasts require at least 65 observations.</p>'+
    '<div class="inline-actions"><button class="btn secondary" data-action="analyze-entries" '+(!rows.length?"disabled":"")+'>Analyze entries</button>'+
    '<button class="btn secondary" data-action="export-entries" '+(!rows.length?"disabled":"")+'>Export CSV</button></div></section></div>'+
    '<section class="panel padded entry-table"><div class="panel-head"><h2>Saved observations</h2></div>'+
    (rows.length?'<div class="table-scroll"><table><thead><tr><th>Date</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th><th>Actions</th></tr></thead><tbody>'+
      [...rows].reverse().slice(entryPage*30,(entryPage+1)*30).map(r=>'<tr><td>'+esc(r.date)+'</td>'+["open","high","low","close","volume"].map(k=>'<td>'+fmt(r[k])+'</td>').join("")+
      '<td><button class="text-btn" data-edit-entry="'+esc(r.date)+'">Edit</button> <button class="text-btn" data-delete-entry="'+esc(r.date)+'">Delete</button></td></tr>').join("")+'</tbody></table></div>':
      '<p class="muted">No observations saved for this instrument.</p>')+
    (pages>1?'<div class="pagination"><button class="btn secondary" data-entry-page="'+(entryPage-1)+'" '+(entryPage===0?"disabled":"")+'>Previous</button>'+
      '<span>Page '+(entryPage+1)+' of '+pages+'</span><button class="btn secondary" data-entry-page="'+(entryPage+1)+'" '+(entryPage===pages-1?"disabled":"")+'>Next</button></div>':"")+'</section>';
}
function accountView(){
  const observations=Object.values(state.entries).reduce((n,rows)=>n+(Array.isArray(rows)?rows.length:0),0);
  return pageHead("WORKSPACE IDENTITY","Account","Manage access to your research workspace.")+
    '<section class="panel padded account-summary"><span class="profile-avatar">'+esc(identity?.email?.slice(0,2).toUpperCase()||"GW")+'</span>'+
    '<div><p class="mini-label">WORKSPACE PROFILE</p><h2>'+esc(identity?.email||"Guest workspace")+'</h2>'+
    '<p class="muted">'+(identity?"Signed in · server workspace":backend?"Guest · server session":"Guest · browser storage")+'</p></div></section>'+
    '<div class="journal-stats">'+[["Watchlist",state.watchlist.length],["Daily observations",observations],["Research notes",state.notes.length]].map(([k,v])=>
      '<div class="panel stat"><small>'+k+'</small><b>'+v+'</b></div>').join("")+'</div>'+accountPanel()+
    '<section class="panel padded account-panel"><p class="mini-label">WORKSPACE</p><h2>Storage and export</h2><p class="muted">'+
    (backend?"Your workspace is stored on the server. Signing in makes it available across devices.":"This static version stores your workspace in this browser.")+
    '</p>'+button("Export workspace","export","download")+'</section>';
}
function accountPanel(){
  return '<section class="panel padded account-panel"><p class="mini-label">ACCOUNT</p><h2>Workspace account</h2>'+
    (backend?(identity?'<p class="muted">Signed in as '+esc(identity.email)+'</p>'+button("Sign out","logout","shield"):
      '<p class="muted">Create an account to access this server workspace across devices.</p><div class="inline-actions">'+button("Create account","register","plus","primary")+button("Sign in","login","shield")+'</div>'):
      '<p class="muted">Accounts require the hosted or Node.js server. This static site stores your workspace in this browser.</p>')+'</section>';
}
function labView(){
  const q=quote(selected),price=q?.last.close||0;
  return pageHead("RESEARCH TOOLS","Analysis lab","Review technical signals and model hypothetical risk scenarios.")+
    '<div class="instrument-bar"><label>Instrument <select id="instrument">'+instruments.map(x=>'<option value="'+x.symbol+'" '+(x.symbol===selected?"selected":"")+'>'+esc(x.symbol+" · "+x.name)+'</option>').join("")+'</select></label><span class="badge">'+esc(sourceLabel())+'</span></div>'+
    '<div class="lower-grid">'+technical()+'<section class="panel padded"><p class="mini-label">SCENARIO CALCULATOR</p><h2>Risk and reward</h2>'+
    '<form id="risk-form" class="form-stack"><label>Position side <select name="side"><option>Long</option><option>Short</option></select></label>'+
    '<div class="form-row"><label>Entry <input name="entry" type="number" min="0.00000001" step="any" value="'+price+'" required></label>'+
    '<label>Quantity <input name="quantity" type="number" min="0.00000001" step="any" value="1" required></label></div>'+
    '<div class="form-row"><label>Stop <input name="stop" type="number" min="0.00000001" step="any" value="'+(price*.98).toFixed(2)+'" required></label>'+
    '<label>Target <input name="target" type="number" min="0.00000001" step="any" value="'+(price*1.04).toFixed(2)+'" required></label></div>'+
    '<label>Account value <input name="balance" type="number" min="0.01" step="any" value="100000" required></label></form>'+
    '<div id="risk-result" class="risk-result"></div><p class="muted">Hypothetical calculation. Fees, slippage and gaps are excluded.</p></section></div>'+
    '<div class="lower-grid">'+forecastPanel(true)+movers()+'</div>';
}
function updateRisk(){
  const form=$("#risk-form"),out=$("#risk-result");if(!form||!out)return;
  const f=new FormData(form),e=+f.get("entry"),s=+f.get("stop"),t=+f.get("target"),q=+f.get("quantity"),b=+f.get("balance"),long=f.get("side")==="Long";
  if(![e,s,t,q,b].every(n=>Number.isFinite(n)&&n>0)||(long?!(s<e&&t>e):!(s>e&&t<e))){out.innerHTML='<p class="muted">Enter valid values with the stop and target on the appropriate sides.</p>';return;}
  const risk=Math.abs(e-s)*q,reward=Math.abs(t-e)*q,currency=isCrypto(selected)?"$":"₹";
  out.innerHTML=[["Risk",currency+fmt(risk)],["Reward",currency+fmt(reward)],["Reward / risk",fmt(reward/risk)+"×"],["Account risk",fmt(risk/b*100)+"%"]]
    .map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join("");
}
function settingsView(){
  return pageHead("WORKSPACE SETTINGS","Settings","Manage data sources, appearance and your saved workspace.")+
    '<div class="settings-grid"><section class="panel padded"><div class="panel-head"><div><p class="mini-label">MARKET DATA</p><h2>Data source</h2></div></div>'+
    '<p class="muted">Sample data is synthetic. Provider data requires a running server and a configured Twelve Data key.</p>'+
    '<div class="settings-options">'+["demo","provider","import"].map((v,i)=>'<button class="option '+(sourceMode===v?"active":"")+'" data-source="'+v+'" '+(v==="provider"&&!providerConfigured?"disabled":"")+'>'+
      '<b>'+["Sample data","Twelve Data API","Imported CSV"][i]+'</b><small>'+["Offline synthetic history","Server-side provider connection","Daily history for selected symbols"][i]+'</small></button>').join("")+'</div>'+
    '<form id="csv-form" class="form-stack"><h3>Import daily OHLCV</h3><label>Instrument <select name="symbol">'+instruments.map(x=>'<option '+(x.symbol===selected?"selected":"")+' value="'+x.symbol+'">'+esc(x.symbol)+'</option>').join("")+'</select></label>'+
    '<label>CSV file <input name="file" type="file" accept=".csv,text/csv" required></label><small class="muted">Columns date, open, high, low, close, volume. Include 65–1,000 daily rows.</small><button class="btn primary" type="submit">'+icon("upload")+'Import CSV</button></form></section>'+
    '<section class="panel padded"><p class="mini-label">PREFERENCES</p><h2>Appearance</h2><p class="muted">Choose a workspace palette.</p><div class="theme-options">'+
    ["mint","blue","violet","gold","light","graphite","ocean","plum","sand"].map(t=>'<button class="theme-choice '+(state.theme===t?"active":"")+'" data-theme="'+t+'" aria-pressed="'+(state.theme===t)+'"><i class="'+t+'"></i>'+t+'</button>').join("")+'</div>'+
    '<hr><h2>Workspace storage</h2><p class="muted">'+(backend?"Server storage is connected for this browser session.":"This static deployment saves your workspace in this browser.")+'</p>'+
    button("Export workspace","export","download")+
    '<p class="muted">Provider keys stay on the server. See the project README for server setup.</p></section></div>'+
    '<section class="panel padded account-panel"><p class="mini-label">ACCOUNT</p><h2>Workspace account</h2><button class="btn secondary" data-go="account">Open account</button></section>';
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
    '<div class="form-row"><label>Entry <input name="entry" type="number" min="0.00000001" step="any" value="'+price+'" required></label>'+
    '<label>Exit <input name="exit" type="number" min="0.00000001" step="any" required></label></div>'+
    '<div class="form-row"><label>Stop loss <input name="stop" type="number" min="0.00000001" step="any" required></label>'+
    '<label>Target <input name="target" type="number" min="0.00000001" step="any" required></label></div>'+
    '<div class="form-row"><label>Quantity <input name="quantity" type="number" min="0.00000001" step="any" required></label>'+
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
  sourceMode="demo";providerData.clear();modelCache.clear();selected="BTC-USD";range="1M";
  document.documentElement.dataset.theme=state.theme;
  $("#storage-label").textContent=identity?"Account workspace":"Server workspace";
  if(!saved.state)persist();
  refreshLive();
}
async function loadProvider(symbol,requestedRange=range){
  const res=await fetch("./api/series?source=provider&symbol="+encodeURIComponent(symbol)+"&range="+requestedRange);
  const data=await res.json();
  if(!res.ok)throw Error(data.error||"Provider request failed.");
  providerData.set(symbol,data);
}
async function selectSymbol(symbol,go=true){
  if(!bySymbol(symbol))return;
  if(selected!==symbol)resetRisk=true;
  selected=symbol;
  if(sourceMode==="manual"&&!state.entries[symbol]?.length)sourceMode="demo";
  $("#search").value="";$("#search-results").hidden=true;
  if(isCrypto(symbol)&&sourceMode!=="manual"&&!(sourceMode==="import"&&state.imports[symbol]?.length>=65)){
    try{await loadCrypto(symbol);}catch(e){toast(e.message,true);}
  }else if(sourceMode==="provider"&&!providerData.has(symbol)){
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
function exportEntries(){
  const rows=state.entries[entrySymbol]||[],keys=["date","open","high","low","close","volume"];
  const csv=[keys.join(","),...rows.map(r=>keys.map(k=>r[k]).join(","))].join("\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");
  a.href=url;a.download=entrySymbol+"-daily.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener("click",async e=>{
  const el=e.target.closest("button, [data-select], a");
  if(!el)return;
  if(el.dataset.go){navigate(el.dataset.go);return;}
  if(el.dataset.select){
    if(el.dataset.live)sourceMode=providerConfigured?"provider":"demo";
    await selectSymbol(el.dataset.select);return;
  }
  if(el.dataset.star){toggleStar(el.dataset.star);return;}
  if(el.dataset.range){
    range=el.dataset.range;
    if(isCrypto(selected)&&sourceMode!=="manual"&&!(sourceMode==="import"&&state.imports[selected]?.length>=65)){
      try{await loadCrypto(selected,range);}catch(err){range="1M";toast(err.message,true);}
    }else if(sourceMode==="provider"&&range==="1D"&&!providerData.get(selected)?.intraday?.length){
      try{await loadProvider(selected,"1D");}catch(err){range="1M";toast(err.message,true);}
    }
    render();return;
  }
  if(el.dataset.journal){journalTab=el.dataset.journal;render();return;}
  if(el.dataset.pattern!==undefined){lessonSelected=Number(el.dataset.pattern);render();return;}
  if(el.dataset.entryPage!==undefined){entryPage=Number(el.dataset.entryPage);render();return;}
  if(el.dataset.editEntry){entryEdit=el.dataset.editEntry;render();$("#entry-form").scrollIntoView({block:"start",behavior:"smooth"});return;}
  if(el.dataset.deleteEntry){
    if(!confirm("Delete this daily observation?"))return;
    state.entries[entrySymbol]=(state.entries[entrySymbol]||[]).filter(r=>r.date!==el.dataset.deleteEntry);
    if(entryEdit===el.dataset.deleteEntry)entryEdit=null;
    persist();render();toast("Observation deleted");return;
  }
  if(el.dataset.theme){state.theme=el.dataset.theme;persist();render();return;}
  if(el.dataset.source){
    const next=el.dataset.source;
    if(next==="provider"&&!providerConfigured)return;
    if(next==="import"&&!Object.keys(state.imports).length){toast("Import a CSV first.",true);return;}
    sourceMode=next;range=next==="import"?"1M":range;
    if(isCrypto(selected)&&next!=="manual")selected="NIFTY50";
    if(next==="provider"){
      lastEquityRefresh=0;
      if(!providerSymbols.includes(selected))selected=providerSymbols.find(s=>bySymbol(s))||selected;
      try{await loadProvider(selected);}catch(err){toast(err.message,true);}
      refreshEquities();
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
    case "export-entries":exportEntries();break;
    case "cancel-entry":entryEdit=null;render();break;
    case "analyze-entries":
      selected=entrySymbol;sourceMode="manual";range="1M";modelCache.clear();navigate("markets");break;
    case "register":case "login":authDialog(el.dataset.action);break;
    case "logout":
      try{await flushSave();await authRequest("logout",{});await changeIdentity(null);render();toast("Signed out");}
      catch(err){toast(err.message,true);}
      break;
    case "refresh":
      if(isCrypto(selected)&&sourceMode!=="manual"&&!(sourceMode==="import"&&state.imports[selected]?.length>=65)){
        el.disabled=true;await refreshLive();render();toast(cryptoStatus==="live"?"Live market feed refreshed":"Live feed unavailable",cryptoStatus!=="live");
      }else if(sourceMode==="provider"){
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
  if(el.id==="entry-symbol"){entrySymbol=el.value;entryEdit=null;entryPage=0;render();return;}
  if(el.id==="averages"){averages=el.checked;drawChart();return;}
  if(el.id==="volume"){showVolume=el.checked;drawChart();return;}
  if(el.id==="rsi"){showRsi=el.checked;drawChart();return;}
  if(el.id==="bands"){showBands=el.checked;drawChart();return;}
  if(el.id==="levels"){showLevels=el.checked;drawChart();return;}
  if(el.dataset.watchCheck){
    const symbol=el.dataset.watchCheck;
    state.watchlist=el.checked?[...new Set([...state.watchlist,symbol])]:state.watchlist.filter(x=>x!==symbol);
    persist();
  }
});
document.addEventListener("submit",async e=>{
  const form=e.target, fd=new FormData(form);
  if(form.id==="risk-form"){e.preventDefault();updateRisk();return;}
  if(form.id==="entry-form"){
    e.preventDefault();
    const row={date:String(fd.get("date"))};
    for(const key of ["open","high","low","close","volume"])row[key]=Number(fd.get(key));
    const validDate=/^\d{4}-\d{2}-\d{2}$/.test(row.date)&&!Number.isNaN(Date.parse(row.date))&&new Date(row.date+"T00:00:00Z").toISOString().slice(0,10)===row.date;
    if(!validDate||![row.open,row.high,row.low,row.close].every(n=>Number.isFinite(n)&&n>0)||!Number.isFinite(row.volume)||row.volume<0||row.high<Math.max(row.open,row.close)||row.low>Math.min(row.open,row.close)){
      toast("Check the date and OHLCV values. High and low must contain open and close.",true);return;
    }
    const rows=state.entries[entrySymbol]||[];
    if(rows.some(r=>r.date===row.date&&r.date!==entryEdit)){toast("An observation already exists for this date. Edit it from the table.",true);return;}
    if(rows.length>=1000&&!entryEdit){toast("This dataset has reached 1,000 observations.",true);return;}
    state.entries[entrySymbol]=[...rows.filter(r=>r.date!==entryEdit),row].sort((a,b)=>a.date.localeCompare(b.date));
    entryEdit=null;modelCache.clear();persist();render();toast("Daily observation saved");return;
  }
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
    if(![t.entry,t.exit,t.stop,t.target,t.quantity].every(n=>Number.isFinite(n)&&n>0)||(!isCrypto(t.symbol)&&!Number.isInteger(t.quantity))){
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
document.addEventListener("input",e=>{if(e.target.closest("#risk-form"))updateRisk();});
document.addEventListener("change",e=>{if(e.target.closest("#risk-form"))updateRisk();});
$("#tape-pause").addEventListener("click",()=>{
  const paused=$("#tape-pause").getAttribute("aria-pressed")!=="true";
  $("#tape-pause").setAttribute("aria-pressed",String(paused));
  $("#tape-pause").setAttribute("aria-label",paused?"Resume market ticker":"Pause market ticker");
  $("#tape-pause").textContent=paused?"▶":"Ⅱ";$("#tape-track").classList.toggle("paused",paused);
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
      if(providerConfigured)sourceMode="provider";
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
boot().finally(startLive);
