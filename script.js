/* TRADEX Pro · standalone educational market simulation. No brokerage connection. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const escape = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const number = new Intl.NumberFormat("en-IN", {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const fmt = n => number.format(Number(n) || 0);
  const pct = n => (n >= 0 ? "+" : "") + n.toFixed(2) + "%";
  const signed = n => (n >= 0 ? "+" : "") + fmt(n);
  const direction = n => n > 0 ? "positive" : n < 0 ? "negative" : "neutral";
  const volume = n => n >= 1e7 ? (n / 1e7).toFixed(1) + "Cr" : (n / 1e5).toFixed(1) + "L";
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const read = (key, fallback) => {
    try { const raw = localStorage.getItem("tradex-cinematic-" + key); return raw ? JSON.parse(raw) : fallback; }
    catch { return fallback; }
  };
  const save = (key, value) => {
    try { localStorage.setItem("tradex-cinematic-" + key, JSON.stringify(value)); }
    catch { toast("Browser storage is unavailable."); }
  };
  // Prices and volumes are synthetic. The final daily bar is the shared session.
  const definitions = [
    ["NIFTY 50", "Index", 25942.65, 25784.35, 284000000],
    ["SENSEX", "Index", 84720.12, 84216.55, 197000000],
    ["BANK NIFTY", "Index", 59136.40, 59420.25, 174000000],
    ["FINNIFTY", "Index", 26519.80, 26384.15, 98000000],
    ["RELIANCE", "Energy", 1485.30, 1471.10, 38400000],
    ["TCS", "IT", 3267.45, 3290.15, 9200000],
    ["HDFCBANK", "Banking", 1834.60, 1822.35, 26400000],
    ["INFY", "IT", 1589.20, 1576.80, 18700000],
    ["ICICIBANK", "Banking", 1398.75, 1406.30, 21300000],
    ["BHARTIARTL", "Telecom", 1924.15, 1908.90, 11200000],
    ["ITC", "FMCG", 437.80, 434.65, 31200000],
    ["LT", "Infrastructure", 3862.40, 3838.15, 6400000],
    ["TATAMOTORS", "Auto", 692.35, 699.20, 25400000],
    ["SUNPHARMA", "Pharma", 1746.85, 1732.50, 7100000],
    ["TATASTEEL", "Metals", 182.40, 180.75, 43600000]
  ];
  function generator(seed) {
    return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  }
  const random = generator(721984);
  const businessDates = [];
  const day = new Date("2026-12-18T12:00:00Z");
  while (businessDates.length < 1900) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) businessDates.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() - 1);
  }
  businessDates.reverse();
  function makeInstrument(def, index) {
    const [symbol, sector, price, prev, vol] = def;
    const rng = generator(7300 + index * 179);
    const daily = [];
    let close = prev;
    for (let i = businessDates.length - 2; i >= 0; i--) {
      const open = close / (1 + (rng() - .48) * .024);
      const spread = close * (.002 + rng() * .013);
      daily.unshift({date: businessDates[i], open, close, high: Math.max(open, close) + spread * rng(), low: Math.min(open, close) - spread * rng(), volume: Math.round(vol * (.55 + rng() * .85))});
      close = open;
    }
    const open = prev * (1 + (rng() - .5) * .004);
    daily.push({date: businessDates.at(-1), open, high: Math.max(open, price) * 1.0018, low: Math.min(open, price) * .9982, close: price, volume: vol});
    // Derive every intraday interval from the same simulated minute bars.
    const minuteDays = daily.slice(-4).map((d,dayIndex)=>{
      const count=dayIndex===3?370:375, highAt=30+Math.floor(rng()*(count-60)), lowAt=(highAt+91)%count;
      const result=[];let last=d.open;
      for(let j=0;j<count;j++){
        const target=d.open+(d.close-d.open)*(j+1)/count;
        const close=j===count-1?d.close:clamp(target+(rng()-.5)*(d.high-d.low)*.28,d.low,d.high);
        const spread=(d.high-d.low)*rng()*.04;
        const hour=9+Math.floor((15+j)/60), minute=(15+j)%60;
        result.push({date:d.date+" "+String(hour).padStart(2,"0")+":"+String(minute).padStart(2,"0"),
          open:last,close,high:j===highAt?d.high:Math.min(d.high,Math.max(last,close)+spread),
          low:j===lowAt?d.low:Math.max(d.low,Math.min(last,close)-spread),volume:Math.floor(d.volume/count)+(j<d.volume%count?1:0)});
        last=close;
      }
      return result;
    });
    const intraday={};
    for(const minutes of [1,5,15]){
      intraday[minutes+"m"]=minuteDays.flatMap(day=>{
        const bars=[];
        for(let i=0;i<day.length;i+=minutes){
          const chunk=day.slice(i,i+minutes);
          bars.push({date:chunk[0].date,open:chunk[0].open,close:chunk.at(-1).close,
            high:Math.max(...chunk.map(b=>b.high)),low:Math.min(...chunk.map(b=>b.low)),volume:chunk.reduce((s,b)=>s+b.volume,0)});
        }
        return bars;
      }).slice(-90);
    }
    return {symbol, sector, daily, intraday, baseVolume:vol, lastTick: 0};
  }
  const instruments = definitions.map(makeInstrument);
  const bySymbol = new Map(instruments.map(x => [x.symbol, x]));
  const lastBar = x => x.daily.at(-1);
  const change = x => (lastBar(x).close / x.daily.at(-2).close - 1) * 100;
  let selected = instruments[0], frame = "1D", mode = "candle", sortKey = "date", sortAsc = false;
  let watch = read("watch", ["NIFTY 50", "BANK NIFTY", "RELIANCE", "TCS", "HDFCBANK", "INFY"]).filter(s => bySymbol.has(s));
  if (!watch.length) watch = ["NIFTY 50", "RELIANCE"];
  let alerts = read("alerts", []), notes = read("notes", [
    {id: 1, title: "Banking sector observation", tag: "Learning", text: "Compare BANK NIFTY momentum with the broader index before forming a thesis."}
  ]), trades = read("trades", [
    {id: 1, symbol: "RELIANCE", entry: 1460, sl: 1445, target: 1490, exit: 1480, qty: 10},
    {id: 2, symbol: "INFY", entry: 1570, sl: 1550, target: 1610, exit: 1550, qty: 5}
  ]);
  let tag = "Swing", hoverIndex = null, chartBars = [], chartGeometry = null, paused = false;
  let virtualMinute=15*60+24, tickCount=0;
  function aggregate(bars, period) {
    const groups = new Map();
    for (const b of bars) {
      const d = new Date(b.date + "T12:00:00Z");
      const key = period === "week" ? Math.floor((Date.parse(b.date) - Date.UTC(1970, 0, 5)) / 604800000) : b.date.slice(0, 7);
      if (!groups.has(key)) groups.set(key, {...b});
      else { const g = groups.get(key); g.high = Math.max(g.high, b.high); g.low = Math.min(g.low, b.low); g.close = b.close; g.volume += b.volume; g.date = b.date; }
    }
    return [...groups.values()];
  }
  function series(x, f = frame) {
    if (x.intraday[f]) return x.intraday[f];
    if (f === "1W") return aggregate(x.daily, "week").slice(-90);
    if (f === "1M") return aggregate(x.daily, "month").slice(-72);
    return x.daily.slice(f === "1Y" ? -252 : -90);
  }
  function tick() {
    // Four feed updates make one simulated minute. Session boundaries create new bars.
    const advance=(++tickCount%4)===0;
    let newSession=false;
    if(advance){virtualMinute++;if(virtualMinute>=15*60+30){virtualMinute=9*60+15;newSession=true;}}
    for (const x of instruments) {
      const old=lastBar(x).close;
      if(newSession){
        const date=new Date(lastBar(x).date+"T12:00:00Z");
        do{date.setUTCDate(date.getUTCDate()+1);}while(date.getUTCDay()===0||date.getUTCDay()===6);
        const open=old*(1+(random()-.5)*.0015);
        x.daily.push({date:date.toISOString().slice(0,10),open,high:open,low:open,close:open,volume:0});
      }
      const b=lastBar(x);
      const volatility = x.sector === "Index" ? .00013 : .00027;
      b.close = Math.max(.01, b.close * (1 + (random() - .5) * 2 * volatility));
      b.high = Math.max(b.high, b.close); b.low = Math.min(b.low, b.close);
      const added=Math.round(x.baseVolume * (.00007 + random() * .00008));
      b.volume += added;
      x.lastTick = Math.sign(b.close - old);
      for (const [interval,bars] of Object.entries(x.intraday)) {
        const minutes=parseInt(interval,10), start=9*60+15;
        const bucket=start+Math.floor((virtualMinute-start)/minutes)*minutes;
        const stamp=b.date+" "+String(Math.floor(bucket/60)).padStart(2,"0")+":"+String(bucket%60).padStart(2,"0");
        let c=bars.at(-1);
        if(c.date!==stamp){
          const open=newSession?b.open:old;
          c={date:stamp,open,high:Math.max(open,b.close),low:Math.min(open,b.close),close:b.close,volume:added};
          bars.push(c);if(bars.length>90)bars.shift();
        }else{c.close=b.close;c.high=Math.max(c.high,c.close);c.low=Math.min(c.low,c.close);c.volume+=added;}
      }
    }
    checkAlerts();
    renderQuotes();
    renderChart();
    renderTable();
    renderLevels();
    renderIndicators();
    renderForecast();
    renderPulse();
    renderOptions();
    renderPortfolioIfOpen();
  }
  function spark(bars, cls = "spark") {
    const values = bars.map(b => b.close), min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
    const points = values.map((v, i) => (i * 120 / Math.max(1, values.length - 1)).toFixed(1) + "," + (37 - (v - min) / range * 32).toFixed(1)).join(" ");
    const positive = values.at(-1) >= values[0];
    return '<svg class="' + cls + '" viewBox="0 0 120 42" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,42 ' + points + ' 120,42" fill="currentColor" opacity=".08"/><polyline points="' + points + '" fill="none" stroke="currentColor" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>';
  }
  function renderQuotes() {
    const item = x => '<span class="ticker__item"><b>' + escape(x.symbol) + '</b><span>' + fmt(lastBar(x).close) + '</span><span class="' + direction(change(x)) + '">' + pct(change(x)) + '</span></span>';
    const tape = instruments.map(item).join("");
    if (!$("ticker-track").children.length) $("ticker-track").innerHTML = tape + '<div class="ticker__copy" aria-hidden="true">' + tape + '</div>';
    else all(".ticker__item", $("ticker-track")).forEach((el,i)=>{
      const x=instruments[i%instruments.length], c=change(x);
      el.children[1].textContent=fmt(lastBar(x).close);
      el.children[2].textContent=pct(c); el.children[2].className=direction(c);
      if(motion()&&el.children[1].animate)el.children[1].animate([{background:x.lastTick>0?"rgba(0,245,160,.16)":"rgba(255,82,123,.16)"},{background:"transparent"}],{duration:650});
    });
    if(!$("index-grid").children.length)$("index-grid").innerHTML = instruments.slice(0, 4).map(x => {
      const b = lastBar(x), c = change(x), flash = x.lastTick > 0 ? "flash-up" : x.lastTick < 0 ? "flash-down" : "";
      const stats = [["Open", fmt(b.open)], ["High", fmt(b.high)], ["Low", fmt(b.low)], ["Close", fmt(b.close)], ["Prev", fmt(x.daily.at(-2).close)], ["Vol", volume(b.volume)]];
      return '<article class="index-card"><div class="index-card__top"><strong>' + x.symbol + '</strong><small>INDEX</small></div><div class="index-card__price ' + flash + '"><b>' + fmt(b.close) + '</b><span class="change ' + direction(c) + '">' + pct(c) + '</span></div><div class="' + direction(c) + '">' + spark(x.daily.slice(-24)) + '</div><div class="index-card__ohlc">' + stats.map(([k,v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>').join("") + '</div></article>';
    }).join("");
    else all(".index-card", $("index-grid")).forEach((card,i)=>{
      const x=instruments[i], b=lastBar(x), c=change(x);
      const price=card.querySelector(".index-card__price"), changeEl=price.querySelector(".change");
      price.querySelector("b").textContent=fmt(b.close);changeEl.textContent=pct(c);changeEl.className="change "+direction(c);
      const sp=card.querySelector(".spark");sp.parentElement.className=direction(c);sp.outerHTML=spark(x.daily.slice(-24));
      const stats=[b.open,b.high,b.low,b.close,x.daily.at(-2).close,b.volume];
      all(".index-card__ohlc b",card).forEach((el,j)=>el.textContent=j===5?volume(stats[j]):fmt(stats[j]));
      if(motion()&&price.animate)price.animate([{background:x.lastTick>0?"rgba(0,245,160,.19)":"rgba(255,82,123,.18)"},{background:"transparent"}],{duration:650});
    });
    const nifty = instruments[0], nb = lastBar(nifty);
    $("scene-price").textContent = fmt(nb.close);
    $("scene-change").textContent = pct(change(nifty));
    $("scene-signal").textContent = change(nifty) >= 0 ? "Bullish bias" : "Bearish bias";
    renderHero(nifty);
    renderWatch();
  }
  function renderHero(x) {
    const bars = x.daily.slice(-38), vals = bars.map(b => b.close), min = Math.min(...vals), span = Math.max(...vals) - min || 1;
    const pts = vals.map((v,i) => [12 + i * 392 / (vals.length - 1), 150 - (v - min) / span * 125]);
    const path = pts.map(([a,b],i) => (i ? "L" : "M") + a.toFixed(1) + " " + b.toFixed(1)).join(" ");
    const grid = Array.from({length: 7}, (_,i) => '<path d="M' + (i*60+12) + ' 0v180"/>').join("") +
      Array.from({length: 5}, (_,i) => '<path d="M8 ' + (i*36+12) + 'h402"/>').join("");
    const candles = bars.filter((_,i) => i % 2 === 0).map((b,i) => {
      const p = pts[i*2], h = 7 + (i%4)*2;
      return '<path d="M' + p[0] + ' ' + (p[1]-h) + 'v' + (h*2) + '" stroke="#67eac3" opacity=".55"/><rect x="' + (p[0]-2) + '" y="' + (p[1]-3) + '" width="4" height="6" rx="1" fill="#67eac3" opacity=".65"/>';
    }).join("");
    const existing=$("hero-chart").querySelector(".hero-line");
    if(existing){
      existing.setAttribute("d",path);
      $("hero-chart").querySelector(".hero-area").setAttribute("d",path+"L404 182 L12 182Z");
      all(".hero-dot", $("hero-chart")).forEach(dot=>dot.setAttribute("cy",pts.at(-1)[1]));
      return;
    }
    $("hero-chart").innerHTML = '<defs><linearGradient id="hero-fill" x2="0" y2="1"><stop stop-color="#00f5a0" stop-opacity=".3"/><stop offset="1" stop-color="#3d7bff" stop-opacity="0"/></linearGradient><filter id="hero-glow"><feGaussianBlur stdDeviation="3"/></filter></defs><g stroke="#829bc5" stroke-opacity=".15" fill="none">' + grid + '</g><path class="hero-area" d="' + path + 'L404 182 L12 182Z" fill="url(#hero-fill)"/>' + candles + '<path class="hero-line" d="' + path + '" fill="none" stroke="#34eeb4" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/><circle class="hero-dot" cx="404" cy="' + pts.at(-1)[1] + '" r="8" fill="#00f5a0" filter="url(#hero-glow)"/><circle class="hero-dot" cx="404" cy="' + pts.at(-1)[1] + '" r="4" fill="#a0ffe0"/>';
  }
  function renderWatch() {
    const signature=watch.join("|");
    if($("watchlist").dataset.signature===signature){
      all(".watch-row", $("watchlist")).forEach((row,i)=>{
        const x=bySymbol.get(watch[i]), c=change(x), p=row.querySelector(".watch-row__price");
        p.querySelector("b").textContent=fmt(lastBar(x).close);
        p.querySelector("span").textContent=pct(c);p.querySelector("span").className=direction(c);
        const s=row.querySelector(".spark");s.parentElement.className=direction(c);s.outerHTML=spark(x.daily.slice(-15));
      });
      return;
    }
    $("watchlist").dataset.signature=signature;
    $("watchlist").innerHTML = watch.map(s => {
      const x = bySymbol.get(s), c = change(x), b = lastBar(x);
      return '<div class="watch-row"><button class="watch-row__select" data-select="' + escape(s) + '"><b>' + escape(s) + '</b><small>' + escape(x.sector) + '</small></button><span class="' + direction(c) + '">' + spark(x.daily.slice(-15)) + '</span><div class="watch-row__price"><b>' + fmt(b.close) + '</b><span class="' + direction(c) + '">' + pct(c) + '</span></div><div class="watch-row__actions"><button data-alert="' + escape(s) + '" aria-label="Set alert for ' + escape(s) + '">' + icon("bell") + '</button><button data-unwatch="' + escape(s) + '" class="is-active" aria-label="Remove ' + escape(s) + ' from watchlist">' + icon("star") + '</button></div></div>';
    }).join("") || '<p class="muted">Add symbols to your watchlist.</p>';
  }
  const mean = a => a.reduce((s,v) => s+v,0) / (a.length || 1);
  function average(values, period) {
    let sum = 0;
    return values.map((v,i) => { sum += v; if (i >= period) sum -= values[i-period]; return i < period-1 ? null : sum/period; });
  }
  function ema(values, period) {
    const k = 2/(period+1);
    return values.reduce((a,v,i) => { a.push(i ? v*k+a[i-1]*(1-k) : v); return a; }, []);
  }
  function metrics(bars) {
    const closes = bars.map(b => b.close), n = closes.length;
    let gain = 0, loss = 0;
    for (let i=1;i<n;i++) {
      const d = closes[i]-closes[i-1];
      if (i<=14) { gain += Math.max(0,d)/14; loss += Math.max(0,-d)/14; }
      else { gain = (gain*13+Math.max(0,d))/14; loss = (loss*13+Math.max(0,-d))/14; }
    }
    const rsi = loss ? 100-100/(1+gain/loss) : 100;
    const e12 = ema(closes,12), e26 = ema(closes,26), macds = e12.map((v,i)=>v-e26[i]), signal = ema(macds,9);
    const recent = bars.slice(-14), hi = Math.max(...recent.map(b=>b.high)), lo = Math.min(...recent.map(b=>b.low));
    const stochastic = hi===lo ? 50 : (closes.at(-1)-lo)/(hi-lo)*100;
    let tr=0, plus=0, minus=0, adx=0;
    for (let i=1;i<n;i++) {
      const b=bars[i], p=bars[i-1], up=b.high-p.high, down=p.low-b.low;
      const t=Math.max(b.high-b.low,Math.abs(b.high-p.close),Math.abs(b.low-p.close));
      const dp=up>down&&up>0?up:0, dm=down>up&&down>0?down:0;
      if (i<=14) { tr+=t; plus+=dp; minus+=dm; }
      else { tr=tr-tr/14+t; plus=plus-plus/14+dp; minus=minus-minus/14+dm; }
      if (i>=14) { const dx=plus+minus ? Math.abs(plus-minus)/(plus+minus)*100 : 0; adx= i===14?dx:(adx*13+dx)/14; }
    }
    const ma20=mean(closes.slice(-20)), ma50=mean(closes.slice(-50));
    const sd=Math.sqrt(mean(closes.slice(-20).map(v=>(v-ma20)**2)));
    const volRatio=bars.at(-1).volume/(mean(bars.slice(-20).map(b=>b.volume))||1);
    return {rsi,macd:macds.at(-1),signal:signal.at(-1),stochastic,adx,atr:tr/14,ma20,ma50,sd,volRatio};
  }
  function pathLine(values, x, y) {
    let started=false;
    return values.map((v,i) => {
      if (v===null || !Number.isFinite(v)) return "";
      const p=(started?"L":"M")+x(i).toFixed(2)+" "+y(v).toFixed(2); started=true; return p;
    }).join(" ");
  }
  function renderChart() {
    const bars=series(selected), close=lastBar(selected).close, c=change(selected);
    chartBars=bars;
    $("chart-price").textContent=fmt(close);
    $("chart-change").textContent=pct(c);
    $("chart-change").className=direction(c);
    $("chart-caption").textContent=({"1m":"1-minute","5m":"5-minute","15m":"15-minute","1D":"Daily","1W":"Weekly","1M":"Monthly","1Y":"One-year daily"})[frame]+" candles · sample";
    const W=900,H=390,L=12,R=78,T=18,B=268,V=344, plot=W-L-R;
    const min=Math.min(...bars.map(b=>b.low)), max=Math.max(...bars.map(b=>b.high));
    const pad=(max-min)*.07||1, low=min-pad, high=max+pad, step=plot/bars.length;
    const x=i=>L+(i+.5)*step, y=v=>B-(v-low)/(high-low)*(B-T);
    chartGeometry={L,plot,step,x,y,T,B,V};
    let out='<defs><linearGradient id="chart-area" x2="0" y2="1"><stop stop-color="#00f5a0" stop-opacity=".28"/><stop offset="1" stop-color="#3d7bff" stop-opacity="0"/></linearGradient></defs>';
    for(let i=0;i<=5;i++){
      const yy=T+(B-T)*i/5, val=high-(high-low)*i/5;
      out+='<path d="M'+L+' '+yy+'H'+(W-R+4)+'" stroke="currentColor" opacity=".13"/><text x="'+(W-R+10)+'" y="'+(yy+4)+'" fill="currentColor" font-size="11">'+fmt(val)+'</text>';
    }
    for(let i=0;i<7;i++){
      const j=Math.min(bars.length-1,Math.floor(i*(bars.length-1)/6)), xx=x(j);
      const label=frame.endsWith("m")?bars[j].date.slice(11,16):bars[j].date.slice(5,10);
      out+='<path d="M'+xx+' '+T+'V'+V+'" stroke="currentColor" opacity=".08"/><text x="'+xx+'" y="371" fill="currentColor" font-size="11" text-anchor="middle">'+escape(label)+'</text>';
    }
    out+='<path d="M'+L+' 280H'+(W-R)+'" stroke="currentColor" opacity=".16"/><text x="14" y="293" fill="currentColor" opacity=".7" font-size="10">VOLUME</text>';
    const maxVol=Math.max(...bars.map(b=>b.volume))||1;
    bars.forEach((b,i)=>{
      const col=b.close>=b.open?"#00c98e":"#ff527b", xx=x(i), w=Math.max(1.5,step*.66), vh=b.volume/maxVol*43;
      out+='<rect x="'+(xx-w/2)+'" y="'+(V-vh)+'" width="'+w+'" height="'+vh+'" fill="'+col+'" opacity=".48"/>';
      if(mode==="candle"){
        const top=y(Math.max(b.open,b.close)), height=Math.max(1,Math.abs(y(b.open)-y(b.close)));
        out+='<path d="M'+xx+' '+y(b.high)+'V'+y(b.low)+'" stroke="'+col+'" stroke-width="1.1"/><rect x="'+(xx-w/2)+'" y="'+top+'" width="'+w+'" height="'+height+'" rx=".7" fill="'+col+'"/>';
      }
    });
    const closes=bars.map(b=>b.close);
    if(mode!=="candle"){
      const path=pathLine(closes,x,y);
      if(mode==="area")out+='<path d="'+path+'L'+x(bars.length-1)+' '+B+' L'+x(0)+' '+B+'Z" fill="url(#chart-area)"/>';
      out+='<path d="'+path+'" fill="none" stroke="#28e8b0" stroke-width="2.4" stroke-linejoin="round"/>';
    }
    const ma20=average(closes,20), ma50=average(closes,50);
    if($("bands").checked){
      const upper=ma20.map((v,i)=>v===null?null:v+2*Math.sqrt(mean(closes.slice(i-19,i+1).map(z=>(z-v)**2))));
      const lower=ma20.map((v,i)=>v===null?null:v-2*Math.sqrt(mean(closes.slice(i-19,i+1).map(z=>(z-v)**2))));
      out+='<path d="'+pathLine(upper,x,y)+'" stroke="#829cff" stroke-width="1.4" fill="none" stroke-dasharray="4 3"/><path d="'+pathLine(lower,x,y)+'" stroke="#829cff" stroke-width="1.4" fill="none" stroke-dasharray="4 3"/>';
    }
    if($("ma20").checked)out+='<path d="'+pathLine(ma20,x,y)+'" stroke="#ffc857" stroke-width="1.8" fill="none"/>';
    if($("ma50").checked)out+='<path d="'+pathLine(ma50,x,y)+'" stroke="#a88bff" stroke-width="1.8" fill="none"/>';
    if($("levels").checked){
      const recent=bars.slice(-20), levels=[Math.min(...recent.map(b=>b.low)),Math.max(...recent.map(b=>b.high))];
      levels.forEach((v,i)=>{out+='<path d="M'+L+' '+y(v)+'H'+(W-R)+'" stroke="'+(i?"#ff527b":"#00f5a0")+'" stroke-dasharray="6 4"/>';});
    }
    const yy=y(close);
    out+='<path d="M'+L+' '+yy+'H'+(W-R)+'" stroke="#00c98e" stroke-dasharray="4 4" opacity=".7"/><rect x="'+(W-R+2)+'" y="'+(yy-11)+'" width="75" height="22" rx="4" fill="#00c98e"/><text x="'+(W-R+39)+'" y="'+(yy+4)+'" text-anchor="middle" font-size="10" fill="#042319">'+fmt(close)+'</text><circle cx="'+x(bars.length-1)+'" cy="'+yy+'" r="3.5" fill="#00f5a0"/><g id="crosshair"></g>';
    $("main-chart").innerHTML=out;
    if(hoverIndex!==null)showCrosshair(hoverIndex);
  }
  function showCrosshair(i) {
    if(!chartGeometry||!chartBars.length)return;
    hoverIndex=clamp(i,0,chartBars.length-1);
    const b=chartBars[hoverIndex], g=chartGeometry, xx=g.x(hoverIndex), yy=g.y(b.close);
    $("crosshair").innerHTML='<path d="M'+xx+' '+g.T+'V'+g.V+' M'+g.L+' '+yy+'H822" stroke="currentColor" stroke-dasharray="3 3" opacity=".7"/><circle cx="'+xx+'" cy="'+yy+'" r="4" fill="#fff" stroke="#00c98e"/>';
    $("chart-tooltip").textContent=b.date+"  O "+fmt(b.open)+"  H "+fmt(b.high)+"  L "+fmt(b.low)+"  C "+fmt(b.close);
    $("chart-tooltip").hidden=false;
  }
  function clearCrosshair() {
    hoverIndex=null;
    if($("crosshair"))$("crosshair").innerHTML="";
    $("chart-tooltip").hidden=true;
  }
  const columns=[["date","Date"],["open","Open"],["high","High"],["low","Low"],["close","Close"],["delta","Change"],["percent","Change %"],["volume","Volume"],["range","Range"]];
  function renderTable() {
    const daily=selected.daily, rows=daily.slice(-15).map((b,i)=>{
      const prev=daily[daily.length-16+i].close;
      return {...b,delta:b.close-prev,percent:(b.close/prev-1)*100,range:(b.close-b.low)/(b.high-b.low||1)};
    });
    rows.sort((a,b)=>(typeof a[sortKey]==="string"?a[sortKey].localeCompare(b[sortKey]):a[sortKey]-b[sortKey])*(sortAsc?1:-1));
    const head="<tr>"+columns.map(([k,label])=>'<th scope="col" aria-sort="'+(sortKey===k?(sortAsc?"ascending":"descending"):"none")+'"><button data-sort="'+k+'">'+label+(sortKey===k?(sortAsc?" ↑":" ↓"):"")+'</button></th>').join("")+"</tr>";
    if($("ohlc-head").dataset.sort!==sortKey+sortAsc){$("ohlc-head").innerHTML=head;$("ohlc-head").dataset.sort=sortKey+sortAsc;}
    $("ohlc-body").innerHTML=rows.map(b=>'<tr><td>'+b.date+'</td><td>'+fmt(b.open)+'</td><td>'+fmt(b.high)+'</td><td>'+fmt(b.low)+'</td><td>'+fmt(b.close)+'</td><td class="'+direction(b.delta)+'">'+signed(b.delta)+'</td><td class="'+direction(b.percent)+'">'+pct(b.percent)+'</td><td>'+volume(b.volume)+'</td><td><svg width="72" height="12" viewBox="0 0 72 12" aria-label="Close position in range"><rect x="2" y="4" width="68" height="4" rx="2" fill="#516380"/><circle cx="'+(2+66*b.range)+'" cy="6" r="4" fill="#00c98e"/></svg></td></tr>').join("");
    const first=selected.daily.at(-16).close, net=(lastBar(selected).close/first-1)*100;
    $("ohlc-foot").innerHTML='<tr><td colspan="9">Highest high '+fmt(Math.max(...rows.map(b=>b.high)))+' · Lowest low '+fmt(Math.min(...rows.map(b=>b.low)))+' · Avg volume '+volume(mean(rows.map(b=>b.volume)))+' · Net '+pct(net)+'</td></tr>';
  }
  function renderLevels() {
    const b=lastBar(selected), year=selected.daily.slice(-252), m=metrics(selected.daily.slice(-100));
    const high=Math.max(...year.map(v=>v.high)), low=Math.min(...year.map(v=>v.low)), pivot=(b.high+b.low+b.close)/3;
    const r1=2*pivot-b.low, s1=2*pivot-b.high, r2=pivot+(b.high-b.low), s2=pivot-(b.high-b.low);
    const r3=b.high+2*(pivot-b.low), s3=b.low-2*(b.high-pivot);
    const range=(label,l,h)=>'<div class="level-row"><b>'+label+'</b><span>'+fmt(l)+' – '+fmt(h)+'</span></div><svg class="level-range" viewBox="0 0 100 12" preserveAspectRatio="none" aria-label="Current price within range"><rect x="0" y="3" width="100" height="6" rx="3" fill="#3d7bff"/><rect x="0" y="3" width="'+clamp((b.close-l)/(h-l||1)*100,0,100)+'" height="6" rx="3" fill="#00c98e"/><circle cx="'+clamp((b.close-l)/(h-l||1)*100,2,98)+'" cy="6" r="4" fill="#fff" stroke="#00c98e"/></svg>';
    $("levels-grid").innerHTML='<div class="panel"><div class="eyebrow">PRICE CONTEXT</div><h3>Key levels</h3>'+range("Day range",b.low,b.high)+range("52-week range",low,high)+'<div class="level-row"><span>ATR 14</span><b>'+fmt(m.atr)+'</b></div><div class="level-row"><span>Opening gap</span><b class="'+direction(b.open-selected.daily.at(-2).close)+'">'+pct((b.open/selected.daily.at(-2).close-1)*100)+'</b></div><div class="level-row"><span>Volatility</span><b>'+(m.atr/b.close>.018?"High":m.atr/b.close>.008?"Moderate":"Low")+'</b></div></div>'+
      '<div class="panel"><div class="eyebrow">PIVOT LADDER</div><h3>Support & resistance</h3>'+[["R3",r3],["R2",r2],["R1",r1],["Pivot",pivot],["Current",b.close],["S1",s1],["S2",s2],["S3",s3]].sort((a,b)=>b[1]-a[1]).map(([label,v])=>'<div class="level-row '+(label==="Current"?"is-current":"")+'"><span>'+label+'</span><b>'+fmt(v)+'</b></div>').join("")+'</div>';
  }
  function gauge(value, color) {
    const angle=Math.PI*(1-clamp(value,0,100)/100), x=60+43*Math.cos(angle), y=51-43*Math.sin(angle);
    return '<svg class="gauge" viewBox="0 0 120 63" aria-hidden="true"><path d="M17 51 A43 43 0 0 1 103 51" fill="none" stroke="#34445d" stroke-width="7" stroke-linecap="round"/><path d="M17 51 A43 43 0 0 1 103 51" fill="none" stroke="'+color+'" stroke-width="7" stroke-linecap="round" pathLength="100" stroke-dasharray="'+clamp(value,0,100)+' 100"/><circle cx="'+x+'" cy="'+y+'" r="4" fill="#fff"/></svg>';
  }
  function renderIndicators() {
    const bars=selected.daily.slice(-100), b=bars.at(-1), m=metrics(bars);
    $("technical-symbol").textContent=selected.symbol+" · 1D";
    const signals=[
      ["RSI",m.rsi.toFixed(1),m.rsi,m.rsi>70?"Sell":m.rsi<30?"Buy":"Neutral","Momentum within a 0–100 range."],
      ["MACD",fmt(m.macd),m.macd>m.signal?75:25,m.macd>m.signal?"Buy":"Sell","MACD compared with its signal line."],
      ["Stochastic",m.stochastic.toFixed(1),m.stochastic,m.stochastic>80?"Sell":m.stochastic<20?"Buy":"Neutral","Close relative to the recent range."],
      ["ADX",m.adx.toFixed(1),m.adx,"Neutral",m.adx>25?"Trend strength is elevated.":"Trend strength is limited."],
      ["Moving averages",fmt(m.ma20),m.ma20>m.ma50?75:25,m.ma20>m.ma50?"Buy":"Sell","20-session average vs 50-session average."],
      ["Bollinger",fmt(m.sd*2),clamp(50+(b.close-m.ma20)/(m.sd||1)*22,0,100),b.close>m.ma20+2*m.sd?"Sell":b.close<m.ma20-2*m.sd?"Buy":"Neutral","Distance from the 20-session mean."],
      ["Volume",m.volRatio.toFixed(2)+"×",clamp(m.volRatio*50,0,100),"Neutral","Volume relative to the 20-session average."]
    ];
    $("indicators").innerHTML=signals.map(([name,val,score,signal,desc])=>{
      const col=signal==="Buy"?"#00c98e":signal==="Sell"?"#ff527b":"#829cff";
      return '<article class="indicator"><div class="indicator__top"><b>'+name+'</b><span class="signal '+(signal==="Buy"?"positive":signal==="Sell"?"negative":"neutral")+'">'+signal+'</span></div>'+gauge(score,col)+'<b class="mono">'+val+'</b><p>'+desc+'</p></article>';
    }).join("");
    const buy=signals.filter(x=>x[3]==="Buy").length,sell=signals.filter(x=>x[3]==="Sell").length, score=clamp(50+(buy-sell)*12,4,96);
    $("summary-meter").innerHTML='<div class="level-row"><b>Technical summary</b><span>'+((score>62)?"Bullish":(score<38)?"Bearish":"Balanced")+'</span></div><svg viewBox="0 0 400 34" role="img" aria-label="Technical balance meter"><defs><linearGradient id="meter-gradient"><stop stop-color="#ff527b"/><stop offset=".5" stop-color="#ffc857"/><stop offset="1" stop-color="#00c98e"/></linearGradient></defs><rect x="3" y="5" width="394" height="8" rx="4" fill="url(#meter-gradient)"/><path d="M'+(3+394*score/100)+' 2v15" stroke="currentColor" stroke-width="3"/><text x="3" y="31" fill="currentColor" font-size="10">Strong sell</text><text x="200" y="31" text-anchor="middle" fill="currentColor" font-size="10">Neutral</text><text x="397" y="31" text-anchor="end" fill="currentColor" font-size="10">Strong buy</text></svg>';
  }
  function renderForecast() {
    const bars=selected.daily.slice(-60), vals=bars.map(b=>b.close), last=vals.at(-1);
    const returns=vals.slice(1).map((v,i)=>v/vals[i]-1), drift=mean(returns.slice(-20));
    const sigma=Math.sqrt(mean(returns.map(v=>(v-mean(returns))**2)))||.001;
    const target=last*(1+drift), lo=target-last*sigma, hi=target+last*sigma;
    const low=Math.min(...vals,lo)*.999, high=Math.max(...vals,hi)*1.001, y=v=>180-(v-low)/(high-low)*154;
    const x=i=>12+i*8.15, hist=pathLine(vals,x,y), px=x(59), end=618;
    $("forecast-chart").innerHTML='<defs><linearGradient id="forecast-fill" x2="0" y2="1"><stop stop-color="#8b5cf6" stop-opacity=".45"/><stop offset="1" stop-color="#8b5cf6" stop-opacity=".08"/></linearGradient></defs>'+
      [30,70,110,150,190].map(v=>'<path d="M10 '+v+'H630" stroke="currentColor" opacity=".12"/>').join("")+
      '<path d="'+hist+'" fill="none" stroke="#49ddaf" stroke-width="2.5"/><path d="M'+px+' '+y(last)+'L'+end+' '+y(hi)+'L'+end+' '+y(lo)+'Z" fill="url(#forecast-fill)"/><path d="M'+px+' '+y(last)+'L'+end+' '+y(target)+'" stroke="#ad8dff" stroke-width="2.5" stroke-dasharray="6 5" fill="none"/><text x="12" y="205" fill="currentColor" font-size="11">Historical sample</text><text x="628" y="205" text-anchor="end" fill="currentColor" font-size="11">Next session</text>';
    const errors=vals.slice(1).map((v,i)=>v-vals[i]), mae=mean(errors.map(Math.abs)), rmse=Math.sqrt(mean(errors.map(v=>v*v)));
    const bull=clamp(100*returns.slice(-20).filter(v=>v>0).length/20,5,95);
    const confidence=clamp(50+Math.abs(drift)/(sigma||1)*100,50,90);
    $("forecast-balance").innerHTML='<svg viewBox="0 0 64 64" role="img" aria-label="'+bull+' percent bullish sample frequency"><circle cx="32" cy="32" r="24" fill="none" stroke="#ff527b" stroke-width="7"/><circle cx="32" cy="32" r="24" fill="none" stroke="#00c98e" stroke-width="7" pathLength="100" stroke-dasharray="'+bull+' 100" transform="rotate(-90 32 32)"/><text x="32" y="36" fill="currentColor" font-size="11" text-anchor="middle">'+bull+'%</text></svg><div><b>Bullish '+bull+'% · Bearish '+(100-bull)+'%</b><small>Recent return frequency · illustrative</small><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-label="Scenario confidence '+confidence.toFixed(0)+' percent"><rect width="100" height="6" rx="3" fill="#34445d"/><rect width="'+confidence+'" height="6" rx="3" fill="#8b5cf6"/></svg><small>Scenario confidence '+confidence.toFixed(0)+' / 100</small></div>';
    $("forecast-metrics").innerHTML=[["Low",fmt(lo)],["Target",fmt(target)],["High",fmt(hi)],["Baseline MAE",fmt(mae)],["Baseline RMSE",fmt(rmse)]].map(([k,v])=>'<div class="metric"><small>'+k+'</small><b>'+v+'</b></div>').join("");
    const factors=[["FII / DII flow",67],["Global cues",58],["India VIX",43],["Crude oil",47],["Sentiment",62],["Momentum",clamp(50+drift*3000,5,95)]];
    $("factors").innerHTML='<div class="eyebrow">ILLUSTRATIVE FACTORS</div>'+factors.map(([k,v])=>'<div class="factor-row"><span>'+k+'</span><div class="factor-bar"><svg viewBox="0 0 100 5" preserveAspectRatio="none"><rect width="'+v+'" height="5" rx="2" fill="#8b5cf6"/></svg></div><b>'+Math.round(v)+'</b></div>').join("");
  }
  const sectors=[["Banking",.8],["IT",-.6],["Energy",1.1],["Auto",-.4],["FMCG",.5],["Pharma",.9],["Metals",1.3],["Telecom",.7],["Infrastructure",.6],["Financials",.4]];
  function renderPulse() {
    const up=instruments.slice(4).filter(x=>change(x)>0).length, total=instruments.length-4, breadth=up/total*100;
    $("market-pulse").innerHTML=[["India VIX","12.84"],["Breadth",up+" / "+(total-up)],["Fear & Greed","62 / 100"],["FII net flow","₹ 1,284 Cr"],["DII net flow","₹ 846 Cr"],["Advancing",breadth.toFixed(0)+"%"]].map(([k,v])=>'<div class="pulse-card"><small>'+k+'</small><b>'+v+'</b></div>').join("");
    $("breadth-visual").innerHTML='<div class="level-row"><span>Advancing / declining</span><b>'+up+' / '+(total-up)+'</b></div><svg class="breadth-bar" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="Market breadth"><rect width="100" height="6" rx="3" fill="#ff527b"/><rect width="'+breadth+'" height="6" rx="3" fill="#00c98e"/></svg><div class="level-row"><span>Fear & greed</span><b>62 / 100</b></div>'+gauge(62,"#ffc857");
    $("heatmap").innerHTML=sectors.map(([s,v])=>'<div class="heat-tile heat-tile--'+(Math.abs(v)>.9?3:Math.abs(v)>.5?2:1)+' '+direction(v)+'">'+s+'<br>'+pct(v)+'</div>').join("");
    const sorted=instruments.slice(4).sort((a,b)=>change(b)-change(a));
    $("movers").innerHTML=[...sorted.slice(0,3),...sorted.slice(-3).reverse()].map(x=>'<div class="mover"><button class="text-btn" data-select="'+escape(x.symbol)+'">'+escape(x.symbol)+'</button><b class="'+direction(change(x))+'">'+pct(change(x))+'</b></div>').join("");
  }
  function renderOptions() {
    const p=lastBar(instruments[0]).close, base=Math.round(p/50)*50;
    $("option-chain").innerHTML=Array.from({length:9},(_,i)=>{
      const strike=base+(i-4)*50, call=Math.max(0,p-strike)+Math.max(18,130-Math.abs(p-strike)*.32), put=Math.max(0,strike-p)+Math.max(18,130-Math.abs(p-strike)*.32);
      const coi=18+((i*23+41)%76), poi=18+((i*37+16)%76);
      const bar=(v,c)=>'<svg width="80" height="10" viewBox="0 0 100 10" aria-hidden="true"><rect width="100" height="10" rx="3" fill="#34445d"/><rect width="'+v+'" height="10" rx="3" fill="'+c+'"/></svg>';
      return '<tr><td>'+bar(coi,"#00c98e")+'</td><td>'+fmt(call)+'</td><td><b>'+fmt(strike)+'</b></td><td>'+fmt(put)+'</td><td>'+bar(poi,"#ff527b")+'</td></tr>';
    }).join("");
  }
  const patterns=[
    ["Doji","Open and close are nearly equal. Watch the next candle for confirmation.",[[45,15,79,46,47,0]]],
    ["Hammer","A small body near the top and a long lower wick can follow selling pressure.",[[46,23,94,32,53,1]]],
    ["Shooting star","A long upper wick after an advance may signal rejection of higher prices.",[[46,8,69,40,59,0]]],
    ["Bullish engulfing","A larger bullish body surrounds the previous bearish body.",[[32,24,75,38,60,0],[64,19,82,29,70,1]]],
    ["Bearish engulfing","A larger bearish body surrounds the previous bullish body.",[[32,25,72,39,59,1],[64,16,82,29,70,0]]],
    ["Morning star","A three-candle formation that may appear near the end of a decline.",[[25,13,61,23,52,0],[51,57,81,65,70,0],[77,40,88,46,80,1]]]
  ];
  function renderPatterns() {
    $("patterns").innerHTML=patterns.map(([name,desc,items])=>{
      const shapes=items.map(([x,hi,lo,o,c,up])=>{
        const col=up?"#00c98e":"#ff527b";
        return '<path d="M'+x+' '+hi+'V'+lo+'" stroke="'+col+'" stroke-width="2"/><rect x="'+(x-7)+'" y="'+Math.min(o,c)+'" width="14" height="'+Math.max(2,Math.abs(o-c))+'" rx="2" fill="'+col+'"/>';
      }).join("");
      return '<article class="pattern"><svg viewBox="0 0 100 100" role="img" aria-label="'+name+' candle illustration"><path d="M5 25H95M5 50H95M5 75H95" stroke="currentColor" opacity=".12"/><g class="pattern-candles">'+shapes+'</g></svg><h3>'+name+'</h3><p>'+desc+'</p></article>';
    }).join("");
    $("calendar").innerHTML=[["Mon · 21 Dec","India manufacturing PMI","Activity"],["Tue · 22 Dec","US GDP release","Global"],["Wed · 23 Dec","India liquidity review","Policy"],["Fri · 25 Dec","Exchange holiday","Calendar"]].map(([d,n,t])=>'<div class="calendar-item"><div><b>'+n+'</b><small>'+d+'</small></div><span class="badge">'+t+'</span></div>').join("");
    $("news").innerHTML=[["Positive","Banking shares lead a sample sector rotation."],["Neutral","IT investors await quarterly demand commentary."],["Cautious","Energy prices add uncertainty to the inflation outlook."]].map(([s,n])=>'<div class="news-item"><div><small>Illustrative briefing</small><b>'+n+'</b></div><span class="badge">'+s+'</span></div>').join("");
  }
  const storyData=[
    ["Market data","Start with consistent price and volume observations.","#00c98e"],
    ["Indicators","Compare trend, momentum and volatility across the same history.","#3d7bff"],
    ["AI model","Review a statistical scenario and its uncertainty range.","#8b5cf6"],
    ["Signal & risk","Define a stop, target and position size before recording a thesis.","#ffc857"]
  ];
  let storyStep=0;
  function renderStory(i) {
    if(i<0||i>=storyData.length)return;
    storyStep=i;
    const [title,caption,col]=storyData[i];
    $("story-title").textContent=title; $("story-caption").textContent=caption;
    all(".story-step").forEach((el,j)=>el.classList.toggle("is-active",j===i));
    const vals=[[175,151,163,119,132,90,98,55,70,35],[170,150,140,135,115,105,100,83,72,60],[169,150,130,133,111,102,85,64,48,25],[170,150,165,122,135,105,90,85,65,50]][i];
    const p=vals.map((v,j)=>(j?"L":"M")+(20+j*38)+" "+v).join("");
    $("story-graphic").innerHTML='<defs><linearGradient id="story-fill" x2="0" y2="1"><stop stop-color="'+col+'" stop-opacity=".3"/><stop offset="1" stop-color="'+col+'" stop-opacity="0"/></linearGradient></defs>'+
      [40,80,120,160,200].map(y=>'<path d="M12 '+y+'H368" stroke="currentColor" opacity=".13"/>').join("")+
      '<path d="'+p+'L362 210H20Z" fill="url(#story-fill)"/><path d="'+p+'" stroke="'+col+'" fill="none" stroke-width="3" stroke-linejoin="round"/><circle cx="362" cy="'+vals.at(-1)+'" r="6" fill="'+col+'"/>'+
      (i===1?'<path d="M20 187L362 100" stroke="#ffc857" stroke-dasharray="6 4"/>':i===2?'<path d="M248 100L365 12V90Z" fill="#8b5cf6" opacity=".18"/>':i===3?'<path d="M12 130H368M12 65H368" stroke="#ffc857" stroke-dasharray="5 4"/>':"");
    if(motion()&&$("story-graphic").animate)$("story-graphic").animate([{opacity:.5,transform:"perspective(500px) rotateY(-9deg)"},{opacity:1,transform:"none"}],{duration:450});
  }
  function renderNotes() {
    $("notes").innerHTML=notes.length?notes.map(n=>'<article class="note-card"><div class="note-card__head"><h4>'+escape(n.title)+'</h4><button data-delete-note="'+n.id+'" aria-label="Delete note">Delete</button></div><span class="badge">'+escape(n.tag)+'</span><p>'+escape(n.text)+'</p></article>').join(""):'<p class="muted">Your saved analyses will appear here.</p>';
  }
  function renderTrades() {
    const pnl=t=>(t.exit-t.entry)*t.qty, total=trades.reduce((s,t)=>s+pnl(t),0);
    const wins=trades.filter(t=>pnl(t)>0).length, rate=trades.length?100*wins/trades.length:0;
    $("trade-summary").innerHTML=[["Net P&L","₹ "+signed(total)],["Win rate",rate.toFixed(0)+"%"],["Trades",trades.length]].map(([k,v])=>'<div class="metric"><small>'+k+'</small><b>'+v+'</b></div>').join("")+
      '<svg width="58" height="58" viewBox="0 0 42 42" role="img" aria-label="Win rate '+rate.toFixed(0)+' percent"><circle cx="21" cy="21" r="15" fill="none" stroke="#34445d" stroke-width="5"/><circle cx="21" cy="21" r="15" fill="none" stroke="#00c98e" stroke-width="5" pathLength="100" stroke-dasharray="'+rate+' 100" transform="rotate(-90 21 21)"/></svg>';
    $("trade-body").innerHTML=trades.map(t=>'<tr><td>'+escape(t.symbol)+'</td><td>'+fmt(t.entry)+'</td><td>'+fmt(t.sl)+'</td><td>'+fmt(t.target)+'</td><td>'+fmt(t.exit)+'</td><td class="'+direction(pnl(t))+'">₹ '+signed(pnl(t))+'</td><td>'+((t.target-t.entry)/(t.entry-t.sl)).toFixed(2)+' : 1</td><td><button class="text-btn" data-delete-trade="'+t.id+'">Delete</button></td></tr>').join("")||'<tr><td colspan="8">No recorded trades.</td></tr>';
  }
  function openDialog(title,html) {
    $("dialog-title").textContent=title; $("dialog-content").innerHTML=html;
    if(!$("dialog").open)$("dialog").showModal();
  }
  function closeDialog() { if($("dialog").open)$("dialog").close(); }
  function toast(message) {
    const el=document.createElement("div"); el.className="toast"; el.textContent=message;
    $("toasts").append(el); setTimeout(()=>el.remove(),4200);
  }
  function choose(symbol,scroll=true) {
    const x=bySymbol.get(symbol); if(!x)return;
    selected=x; $("symbol-select").value=symbol; clearCrosshair(); renderSelected();
    if(scroll){closeDialog();$("workspace").scrollIntoView({behavior:motion()?"smooth":"auto"});}
  }
  function renderSelected() { renderChart(); renderTable(); renderLevels(); renderIndicators(); renderForecast(); }
  const motion=()=>!window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function symbolOptions() { return instruments.map(x=>'<option value="'+escape(x.symbol)+'">'+escape(x.symbol)+'</option>').join(""); }
  function themeDialog() {
    const accent=document.documentElement.dataset.accent, theme=document.documentElement.dataset.theme;
    openDialog("Appearance",'<p class="muted">Choose an accent and display mode.</p><div class="theme-options">'+["emerald","blue","violet","gold"].map(v=>'<button data-accent="'+v+'" class="'+(v===accent?"is-active":"")+'">'+v[0].toUpperCase()+v.slice(1)+'</button>').join("")+'</div><div class="theme-options">'+["dark","light"].map(v=>'<button data-theme="'+v+'" class="'+(v===theme?"is-active":"")+'">'+v[0].toUpperCase()+v.slice(1)+' mode</button>').join("")+'</div>');
  }
  function searchDialog() {
    openDialog("Command search",'<label class="field">Search instruments or sections<input id="command-input" type="search" placeholder="NIFTY, journal, learning..." autocomplete="off"></label><div id="command-results" class="dialog-list"></div>');
    const input=$("command-input"); input.addEventListener("input",()=>searchResults(input.value)); searchResults(""); input.focus();
  }
  function searchResults(query) {
    const q=query.trim().toLowerCase();
    const entries=[...instruments.map(x=>[x.symbol,"symbol",x.symbol]),...[
      ["Overview","overview"],["Chart workspace","workspace"],["Market intelligence","intelligence"],["Research process","method"],
      ["Trade journal","journal"],["Candlestick atlas","learn"],["Research toolkit","tools"]
    ].map(([n,id])=>[n,"section",id])].filter(([n])=>n.toLowerCase().includes(q));
    $("command-results").innerHTML=entries.map(([n,type,id])=>'<button data-command="'+type+'" data-value="'+escape(id)+'">'+escape(n)+' <span class="muted">· '+type+'</span></button>').join("")||'<p class="muted">No matching results.</p>';
  }
  function watchDialog() {
    openDialog("Manage watchlist",'<p class="muted">Select instruments to include in your watchlist.</p><div class="dialog-list">'+instruments.map(x=>'<label class="field"><span><input type="checkbox" data-watch="'+escape(x.symbol)+'" '+(watch.includes(x.symbol)?"checked":"")+'> '+escape(x.symbol)+' · '+escape(x.sector)+'</span></label>').join("")+'</div><button class="button button--primary" id="watch-done">Done</button>');
  }
  function alertDialog(symbol) {
    const chosen=symbol||selected.symbol;
    openDialog("Price alerts",'<form id="alert-form"><label class="field">Instrument<select class="select" id="alert-symbol">'+symbolOptions()+'</select></label><label class="field">Condition<select class="select" id="alert-condition"><option value="above">At or above</option><option value="below">At or below</option></select></label><label class="field">Threshold<input id="alert-price" type="number" step=".01" min=".01" required></label><button class="button button--primary" type="submit">Create alert</button></form><h4>Saved alerts</h4><div id="alert-list" class="dialog-list"></div>');
    $("alert-symbol").value=chosen; $("alert-price").value=lastBar(bySymbol.get(chosen)).close.toFixed(2); renderAlertList();
  }
  function renderAlertList() {
    if(!$("alert-list"))return;
    $("alert-list").innerHTML=alerts.map(a=>'<div class="level-row"><span>'+escape(a.symbol)+' '+escape(a.condition)+' '+fmt(a.price)+(a.fired?" · Triggered":"")+'</span><button class="text-btn" data-delete-alert="'+a.id+'">Remove</button></div>').join("")||'<p class="muted">No alerts set.</p>';
  }
  function checkAlerts() {
    let changed=false;
    for(const a of alerts) {
      const x=bySymbol.get(a.symbol); if(!x||a.fired)continue;
      const price=lastBar(x).close;
      if(a.condition==="above"?price>=a.price:price<=a.price) {
        a.fired=true; changed=true; toast(a.symbol+" reached "+fmt(price)+". Price alert triggered.");
      }
    }
    if(changed){save("alerts",alerts);renderAlertList();}
  }
  function tradeDialog() {
    openDialog("Record a sample trade",'<form id="trade-form"><label class="field">Instrument<select class="select" id="trade-symbol">'+symbolOptions()+'</select></label>'+
      [["entry","Entry"],["sl","Stop loss"],["target","Target"],["exit","Exit"],["qty","Quantity"]].map(([k,l])=>'<label class="field">'+l+'<input id="trade-'+k+'" type="number" min="'+(k==="qty"?"1":".01")+'" step="'+(k==="qty"?"1":".01")+'" required></label>').join("")+
      '<p class="muted">Long positions only. This log does not place orders.</p><button class="button button--primary" type="submit">Save trade</button></form>');
    $("trade-symbol").value=selected.symbol; fillTrade();
  }
  function fillTrade() {
    const p=lastBar(bySymbol.get($("trade-symbol").value)).close;
    for(const [k,v] of Object.entries({entry:p,sl:p*.99,target:p*1.02,exit:p,qty:1}))$("trade-"+k).value=k==="qty"?v:v.toFixed(2);
  }
  function toolkit(tool) {
    if(["relative","sizing","correlation","drawdown","distribution"].includes(tool)){premiumTool(tool);return;}
    if(tool==="options"||tool==="heatmap"){ $("intelligence").scrollIntoView({behavior:motion()?"smooth":"auto"}); return; }
    if(tool==="alerts"){alertDialog();return;}
    if(tool==="screener"){
      openDialog("Stock screener",'<label class="field">Sector<select id="screen-sector" class="select"><option value="All">All sectors</option>'+[...new Set(instruments.slice(4).map(x=>x.sector))].map(s=>'<option>'+escape(s)+'</option>').join("")+'</select></label><label class="field">Direction<select id="screen-direction" class="select"><option value="All">All</option><option value="up">Gainers</option><option value="down">Losers</option></select></label><div id="screen-results" class="dialog-list"></div>');
      screenResults();return;
    }
    if(tool==="backtest"){
      const bars=selected.daily.slice(-252), closes=bars.map(b=>b.close), a=average(closes,20), b=average(closes,50);
      let cash=100000, shares=0, entries=0, peak=cash, drawdown=0;
      for(let i=50;i<closes.length;i++){
        if(a[i-1]>b[i-1]&&!shares){shares=cash/closes[i];cash=0;entries++;}
        else if(a[i-1]<=b[i-1]&&shares){cash=shares*closes[i];shares=0;}
        const equity=cash+shares*closes[i];peak=Math.max(peak,equity);drawdown=Math.max(drawdown,(peak-equity)/peak*100);
      }
      const end=cash+shares*closes.at(-1);
      openDialog("Moving-average backtest",'<p class="muted">'+escape(selected.symbol)+' · 252 sessions · prior-session signals, next close execution. No fees or slippage.</p><div class="metric-grid">'+[["Final equity","₹ "+fmt(end)],["Return",pct((end/100000-1)*100)],["Max drawdown",pct(-drawdown)],["Entries",entries]].map(([k,v])=>'<div class="metric"><small>'+k+'</small><b>'+v+'</b></div>').join("")+'</div><p class="notice">Historical simulation does not predict future returns.</p>');return;
    }
    if(tool==="portfolio"){
      const holdings=[["RELIANCE",12],["HDFCBANK",8],["INFY",10],["TCS",4]];
      const values=holdings.map(([s,q])=>({s,q,value:lastBar(bySymbol.get(s)).close*q,day:(lastBar(bySymbol.get(s)).close-bySymbol.get(s).daily.at(-2).close)*q}));
      const total=values.reduce((s,v)=>s+v.value,0), day=values.reduce((s,v)=>s+v.day,0);
      openDialog("Sample portfolio",'<div class="metric-grid"><div class="metric"><small>Market value</small><b>₹ '+fmt(total)+'</b></div><div class="metric"><small>Day P&L</small><b class="'+direction(day)+'">₹ '+signed(day)+'</b></div></div>'+
        '<h4>Allocation</h4><svg viewBox="0 0 100 12" role="img" aria-label="Portfolio allocation">'+values.map((v,i)=>{
          const start=values.slice(0,i).reduce((s,z)=>s+z.value/total*100,0);
          return '<rect x="'+start+'" width="'+v.value/total*100+'" height="12" fill="'+["#00c98e","#3d7bff","#8b5cf6","#ffc857"][i]+'"/>';
        }).join("")+'</svg>'+values.map(v=>'<div class="level-row"><span>'+v.s+' × '+v.q+'</span><b>'+fmt(v.value/total*100)+'%</b></div>').join(""));return;
    }
  }
  function renderPortfolioIfOpen() {
    if($("dialog").open&&$("dialog-title").textContent==="Sample portfolio")toolkit("portfolio");
  }
  function returnsOf(x,n=60) {
    const c=x.daily.slice(-n-1).map(b=>b.close);
    return c.slice(1).map((v,i)=>v/c[i]-1);
  }
  function correlation(a,b) {
    const am=mean(a),bm=mean(b);
    const covariance=mean(a.map((v,i)=>(v-am)*(b[i]-bm)));
    const variance=Math.sqrt(mean(a.map(v=>(v-am)**2))*mean(b.map(v=>(v-bm)**2)));
    return variance?clamp(covariance/variance,-1,1):0;
  }
  function miniPlot(lines,colors,label) {
    const values=lines.flat(),lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
    const x=i=>12+i*376/Math.max(1,lines[0].length-1), y=v=>150-(v-lo)/span*132;
    return '<svg class="mini-plot" viewBox="0 0 400 170" role="img" aria-label="'+label+'">'+
      [20,60,100,140].map(v=>'<path d="M12 '+v+'H388" stroke="currentColor" opacity=".13"/>').join("")+
      lines.map((v,i)=>'<path d="'+pathLine(v,x,y)+'" fill="none" stroke="'+colors[i]+'" stroke-width="2.5" stroke-linejoin="round"/>').join("")+'</svg>';
  }
  function premiumTool(tool) {
    const closes=selected.daily.slice(-60).map(b=>b.close);
    if(tool==="relative"){
      const benchmark=instruments[0].daily.slice(-60).map(b=>b.close);
      const norm=a=>a.map(v=>(v/a[0]-1)*100), a=norm(closes),b=norm(benchmark);
      openDialog("Relative strength",'<p class="muted">60-session return comparison · '+escape(selected.symbol)+' vs NIFTY 50</p>'+
        miniPlot([a,b],["#00c98e","#8b5cf6"],"Normalized return comparison")+
        '<div class="level-row"><span class="positive">'+escape(selected.symbol)+'</span><b>'+pct(a.at(-1))+'</b></div><div class="level-row"><span>NIFTY 50</span><b>'+pct(b.at(-1))+'</b></div>');return;
    }
    if(tool==="sizing"){
      openDialog("Risk position sizing",'<p class="muted">Educational long-position estimate, capped by available capital.</p><div id="sizing-form">'+
        [["capital","Capital (₹)",100000],["risk","Risk budget (%)",1],["entry","Entry price (₹)",lastBar(selected).close.toFixed(2)],["stop","Stop price (₹)",(lastBar(selected).close*.99).toFixed(2)]].map(([k,l,v])=>'<label class="field">'+l+'<input id="size-'+k+'" type="number" min=".01" step=".01" value="'+v+'"></label>').join("")+
        '<div class="metric-grid" id="size-result"></div></div>');
      sizeResult();return;
    }
    if(tool==="correlation"){
      const group=[...new Set([selected,instruments[0],instruments[2],instruments[4],instruments[5]])];
      const ret=group.map(x=>returnsOf(x));
      const head='<tr><th>Symbol</th>'+group.map(x=>'<th>'+escape(x.symbol)+'</th>').join("")+'</tr>';
      const rows=group.map((x,i)=>'<tr><td>'+escape(x.symbol)+'</td>'+group.map((_,j)=>{
        const c=correlation(ret[i],ret[j]);return '<td class="'+(c>=0?"positive":"negative")+'">'+c.toFixed(2)+'</td>';
      }).join("")+'</tr>').join("");
      openDialog("Correlation matrix",'<p class="muted">Pearson correlation of 60 daily returns. Values range from −1 to +1.</p><div class="table-wrap"><table><thead>'+head+'</thead><tbody>'+rows+'</tbody></table></div>');return;
    }
    if(tool==="drawdown"){
      let peak=0;const dd=selected.daily.slice(-252).map(b=>{peak=Math.max(peak,b.close);return (b.close/peak-1)*100;});
      openDialog("Drawdown monitor",'<p class="muted">'+escape(selected.symbol)+' · 252-session decline from the running peak.</p>'+
        miniPlot([dd],["#ff527b"],"Drawdown history")+'<div class="metric-grid">'+[["Current",pct(dd.at(-1))],["Worst",pct(Math.min(...dd))]].map(([k,v])=>'<div class="metric"><small>'+k+'</small><b>'+v+'</b></div>').join("")+'</div>');return;
    }
    const returns=returnsOf(selected,252).map(v=>v*100),lo=Math.min(...returns),hi=Math.max(...returns),step=(hi-lo||1)/16, bins=Array(16).fill(0);
    returns.forEach(v=>bins[clamp(Math.floor((v-lo)/step),0,15)]++);
    const max=Math.max(...bins);
    const bars=bins.map((n,i)=>'<rect x="'+(12+i*23.5)+'" y="'+(145-n/max*120)+'" width="19" height="'+(n/max*120)+'" rx="3" fill="'+(lo+i*step<0?"#ff527b":"#00c98e")+'"/>').join("");
    openDialog("Return distribution",'<p class="muted">'+escape(selected.symbol)+' · 252 daily returns grouped into 16 bins.</p><svg class="mini-plot" viewBox="0 0 400 170" role="img" aria-label="Return histogram">'+bars+'<text x="12" y="165" fill="currentColor" font-size="11">'+pct(lo)+'</text><text x="388" y="165" text-anchor="end" fill="currentColor" font-size="11">'+pct(hi)+'</text></svg>');
  }
  function sizeResult() {
    if(!$("size-result"))return;
    const val=k=>Number($("size-"+k).value), capital=val("capital"),risk=val("risk"),entry=val("entry"),stop=val("stop");
    if(!(capital>0&&risk>0&&risk<=100&&entry>stop&&stop>0)){
      $("size-result").innerHTML='<p class="notice">Enter positive values and a stop below entry.</p>';return;
    }
    const qty=Math.floor(Math.min(capital/(entry-stop)*risk/100,capital/entry));
    $("size-result").innerHTML=[["Quantity",String(qty)],["Position value","₹ "+fmt(qty*entry)],["Risk at stop","₹ "+fmt(qty*(entry-stop))]].map(([k,v])=>'<div class="metric"><small>'+k+'</small><b>'+v+'</b></div>').join("");
  }
  function screenResults() {
    const sector=$("screen-sector").value, dir=$("screen-direction").value;
    $("screen-results").innerHTML=instruments.slice(4).filter(x=>(sector==="All"||x.sector===sector)&&(dir==="All"||(dir==="up"?change(x)>0:change(x)<0))).map(x=>'<button data-command="symbol" data-value="'+escape(x.symbol)+'">'+escape(x.symbol)+' · <span class="'+direction(change(x))+'">'+pct(change(x))+'</span></button>').join("")||'<p class="muted">No matching stocks.</p>';
  }
  // Event delegation keeps controls usable as market values refresh.
  $("symbol-select").innerHTML=symbolOptions();
  $("symbol-select").value=selected.symbol;
  $("symbol-select").addEventListener("change",e=>choose(e.target.value,false));
  $("chart-mode").addEventListener("click",e=>{
    const b=e.target.closest("[data-mode]");if(!b)return;
    mode=b.dataset.mode;all("[data-mode]").forEach(x=>x.classList.toggle("is-active",x===b));renderChart();
  });
  $("timeframes").addEventListener("click",e=>{
    const b=e.target.closest("[data-frame]");if(!b)return;
    frame=b.dataset.frame;all("[data-frame]").forEach(x=>x.classList.toggle("is-active",x===b));clearCrosshair();renderChart();
  });
  for(const id of ["ma20","ma50","bands","levels"])$(id).addEventListener("change",renderChart);
  $("chart-stage").addEventListener("pointermove",e=>{
    if(!chartGeometry)return;
    const rect=$("main-chart").getBoundingClientRect(), px=(e.clientX-rect.left)/rect.width*900;
    showCrosshair(Math.floor((px-chartGeometry.L)/chartGeometry.step));
  });
  $("chart-stage").addEventListener("pointerleave",clearCrosshair);
  $("chart-stage").addEventListener("keydown",e=>{
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();showCrosshair((hoverIndex??chartBars.length-1)+(e.key==="ArrowLeft"?-1:1));
    }else if(e.key==="Escape")clearCrosshair();
  });
  $("ticker-pause").addEventListener("click",()=>{
    paused=!paused;document.querySelector(".ticker").classList.toggle("is-paused",paused);
    $("ticker-pause").setAttribute("aria-pressed",String(paused));
    $("ticker-pause").setAttribute("aria-label",paused?"Resume ticker":"Pause ticker");
    $("ticker-pause").innerHTML=paused?"▶":icon("pause");
  });
  $("search-open").addEventListener("click",searchDialog);
  $("theme-open").addEventListener("click",themeDialog);
  $("alerts-open").addEventListener("click",()=>alertDialog());
  $("watch-edit").addEventListener("click",watchDialog);$("watch-add").addEventListener("click",watchDialog);
  $("trade-add").addEventListener("click",tradeDialog);
  $("dialog-close").addEventListener("click",closeDialog);
  $("dialog").addEventListener("click",e=>{if(e.target===$("dialog"))closeDialog();});
  $("menu-open").addEventListener("click",()=>{
    const open=$("nav-links").classList.toggle("is-open");$("menu-open").setAttribute("aria-expanded",String(open));
  });
  $("nav-links").addEventListener("click",e=>{
    if(e.target.closest("a")){$("nav-links").classList.remove("is-open");$("menu-open").setAttribute("aria-expanded","false");}
  });
  $("note-tags").addEventListener("click",e=>{
    const b=e.target.closest("[data-tag]");if(!b)return;
    tag=b.dataset.tag;all("[data-tag]").forEach(x=>x.classList.toggle("is-active",x===b));
  });
  $("note-form").addEventListener("submit",e=>{
    e.preventDefault();const title=$("note-title").value.trim(), text=$("note-text").value.trim();
    if(!title||!text)return;
    notes.unshift({id:Date.now(),title,text,tag});save("notes",notes);renderNotes();e.target.reset();toast("Analysis saved on this device.");
  });
  $("export-csv").addEventListener("click",()=>{
    const d=selected.daily, rows=d.slice(-15).map((b,i)=>{
      const prev=d[d.length-16+i].close;
      return [b.date,b.open.toFixed(2),b.high.toFixed(2),b.low.toFixed(2),b.close.toFixed(2),(b.close-prev).toFixed(2),((b.close/prev-1)*100).toFixed(2),b.volume];
    });
    const blob=new Blob([["Date","Open","High","Low","Close","Change","ChangePercent","Volume"].join(",")+"\n"+rows.map(r=>r.join(",")).join("\n")],{type:"text/csv"});
    const url=URL.createObjectURL(blob), a=document.createElement("a");a.href=url;a.download=selected.symbol.replaceAll(" ","-")+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  $("carousel-prev").addEventListener("click",()=>$("tool-carousel").scrollBy({left:-$("tool-carousel").clientWidth*.7,behavior:motion()?"smooth":"auto"}));
  $("carousel-next").addEventListener("click",()=>$("tool-carousel").scrollBy({left:$("tool-carousel").clientWidth*.7,behavior:motion()?"smooth":"auto"}));
  document.addEventListener("click",e=>{
    const b=e.target.closest("button");if(!b)return;
    const d=b.dataset;
    if(d.select!==undefined)choose(d.select);
    if(d.command==="symbol")choose(d.value);
    if(d.command==="section"){closeDialog();$(d.value)?.scrollIntoView({behavior:motion()?"smooth":"auto"});}
    if(d.sort!==undefined){sortAsc=sortKey===d.sort?!sortAsc:true;sortKey=d.sort;renderTable();}
    if(d.tool!==undefined)toolkit(d.tool);
    if(d.alert!==undefined)alertDialog(d.alert);
    if(d.deleteNote!==undefined){notes=notes.filter(n=>String(n.id)!==d.deleteNote);save("notes",notes);renderNotes();toast("Note removed.");}
    if(d.deleteTrade!==undefined){trades=trades.filter(n=>String(n.id)!==d.deleteTrade);save("trades",trades);renderTrades();toast("Trade removed.");}
    if(d.deleteAlert!==undefined){alerts=alerts.filter(n=>String(n.id)!==d.deleteAlert);save("alerts",alerts);renderAlertList();}
    if(d.accent!==undefined||d.theme!==undefined){
      if(d.accent!==undefined)document.documentElement.dataset.accent=d.accent;
      if(d.theme!==undefined)document.documentElement.dataset.theme=d.theme;
      save("appearance",{accent:document.documentElement.dataset.accent,theme:document.documentElement.dataset.theme});themeDialog();
    }
    if(b.id==="watch-done"){closeDialog();renderWatch();toast("Watchlist updated.");}
    if(d.unwatch!==undefined){watch=watch.filter(s=>s!==d.unwatch);save("watch",watch);renderWatch();toast("Removed from watchlist.");}
  });
  document.addEventListener("change",e=>{
    const el=e.target;
    if(el.dataset.watch!==undefined){
      watch=el.checked?[...new Set([...watch,el.dataset.watch])]:watch.filter(s=>s!==el.dataset.watch);save("watch",watch);
    }
    if(el.id==="screen-sector"||el.id==="screen-direction")screenResults();
    if(el.id==="trade-symbol")fillTrade();
    if(el.id==="alert-symbol")$("alert-price").value=lastBar(bySymbol.get(el.value)).close.toFixed(2);
  });
  document.addEventListener("input",e=>{if(e.target.id.startsWith("size-"))sizeResult();});
  document.addEventListener("submit",e=>{
    if(e.target.id==="alert-form"){
      e.preventDefault();const price=Number($("alert-price").value);if(!Number.isFinite(price)||price<=0)return;
      alerts.push({id:Date.now(),symbol:$("alert-symbol").value,condition:$("alert-condition").value,price,fired:false});
      save("alerts",alerts);renderAlertList();toast("Price alert created.");checkAlerts();
    }
    if(e.target.id==="trade-form"){
      e.preventDefault();const t={id:Date.now(),symbol:$("trade-symbol").value};
      for(const k of ["entry","sl","target","exit","qty"])t[k]=Number($("trade-"+k).value);
      if(!Object.values(t).slice(2).every(Number.isFinite)||t.sl>=t.entry||t.target<=t.entry){toast("For a long trade, stop must be below entry and target above entry.");return;}
      trades.unshift(t);save("trades",trades);renderTrades();closeDialog();toast("Trade recorded.");
    }
  });
  document.addEventListener("keydown",e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();searchDialog();}
  });
  // India cash-market clock. Exchange holidays are illustrative and may vary.
  function marketClock() {
    const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
    const val=k=>parts.find(p=>p.type===k)?.value;
    const minute=Number(val("hour"))*60+Number(val("minute")), weekend=["Sat","Sun"].includes(val("weekday"));
    const state=weekend?"Weekend":minute<540?"Pre-open soon":minute<555?"Pre-open":minute<930?"Market open":"Post-close";
    $("market-status").querySelector("span").textContent=state+" · "+val("hour")+":"+val("minute")+" IST";
    $("ticker-clock").textContent=state+" · "+val("hour")+":"+val("minute")+" IST";
    $("ticker-clock").classList.toggle("is-open",state==="Market open");
    $("market-status").classList.toggle("is-open",state==="Market open");
  }
  let scrollQueued=false;
  function scrollUpdate() {
    const max=document.documentElement.scrollHeight-innerHeight, ratio=max>0?scrollY/max:0;
    if(!window.CSS?.supports("animation-timeline: scroll()"))$("progress-bar").style.transform="scaleX("+clamp(ratio,0,1)+")";
    $("nav").classList.toggle("is-compact",scrollY>70);
    if(motion())scene.style.setProperty("--parallax",clamp(scrollY*.08,0,30)+"px");
    const ids=["overview","workspace","intelligence","journal","learn"], threshold=innerHeight*.38;
    let active=ids[0];for(const id of ids)if($(id).getBoundingClientRect().top<=threshold)active=id;
    all(".nav__links a, .dots a").forEach(a=>a.classList.toggle("is-active",a.getAttribute("href")==="#"+active));
    let step=0;all(".story-step").forEach((el,i)=>{if(el.getBoundingClientRect().top<=threshold)step=i;});
    if(step!==storyStep&&$("method").getBoundingClientRect().top<innerHeight)renderStory(step);
    scrollQueued=false;
  }
  window.addEventListener("scroll",()=>{
    if(!scrollQueued){scrollQueued=true;requestAnimationFrame(scrollUpdate);}
  },{passive:true});
  window.addEventListener("resize",scrollUpdate,{passive:true});
  const visual=$("hero-visual"), scene=visual.querySelector(".scene"), glow=document.querySelector(".cursor-glow");
  if(motion()&&window.matchMedia("(pointer:fine)").matches){
    visual.addEventListener("pointermove",e=>{
      const r=visual.getBoundingClientRect(), x=(e.clientX-r.left)/r.width-.5, y=(e.clientY-r.top)/r.height-.5;
      scene.style.setProperty("--tilt-x",(-y*9)+"deg");scene.style.setProperty("--tilt-y",(x*12)+"deg");
    });
    visual.addEventListener("pointerleave",()=>{scene.style.setProperty("--tilt-x","0deg");scene.style.setProperty("--tilt-y","0deg");});
    document.addEventListener("pointermove",e=>{glow.style.transform="translate3d("+(e.clientX-180)+"px,"+(e.clientY-180)+"px,0)";},{passive:true});
    all(".hero__actions .button").forEach(b=>{
      b.addEventListener("pointermove",e=>{
        const r=b.getBoundingClientRect(),x=(e.clientX-r.left-r.width/2)*.08,y=(e.clientY-r.top-r.height/2)*.12;
        b.style.transform="translate3d("+x+"px,"+y+"px,0)";
      });
      b.addEventListener("pointerleave",()=>{b.style.transform="";});
    });
    document.querySelector(".index-grid").addEventListener("pointermove",e=>{
      const card=e.target.closest(".index-card");if(!card)return;
      const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
      card.style.transform="perspective(600px) rotateX("+(-y*5)+"deg) rotateY("+(x*5)+"deg) translateY(-3px)";
    });
    document.querySelector(".index-grid").addEventListener("pointerout",e=>{
      const card=e.target.closest(".index-card");if(card&&!card.contains(e.relatedTarget))card.style.transform="";
    });
  }
  const appearance=read("appearance",{accent:"emerald",theme:"dark"});
  if(["emerald","blue","violet","gold"].includes(appearance.accent))document.documentElement.dataset.accent=appearance.accent;
  if(["dark","light"].includes(appearance.theme))document.documentElement.dataset.theme=appearance.theme;
  all(".section-head").forEach(el=>el.classList.add("reveal"));
  if(motion()&&"IntersectionObserver" in window){
    const counter=$("instrument-count"), observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return;
      observer.disconnect();const start=performance.now();
      const count=now=>{const p=clamp((now-start)/700,0,1);counter.textContent=String(Math.round(instruments.length*(1-(1-p)**3)));if(p<1)requestAnimationFrame(count);};
      requestAnimationFrame(count);
    });observer.observe(counter);
  }
  renderQuotes();renderSelected();renderPulse();renderOptions();renderPatterns();renderStory(0);renderNotes();renderTrades();marketClock();scrollUpdate();
  if(location.protocol==="https:"||location.protocol==="http:"){
    fetch("./workspace.html",{method:"HEAD"}).then(r=>{if(r.ok)$("legacy-link").hidden=false;}).catch(()=>{});
  }
  setInterval(marketClock,30000);
  // One shared session tick updates every instrument and all dependent views.
  setInterval(()=>{if(!document.hidden)tick();},1600);
})();
