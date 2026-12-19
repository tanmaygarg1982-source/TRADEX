export const instruments = [
  ["NIFTY50","NIFTY 50","Index",22480,22204.7,284000000],
  ["SENSEX","SENSEX","Index",74180.25,73642.1,126000000],
  ["BANKNIFTY","Bank Nifty","Index",48216.4,47952.3,87000000],
  ["FINNIFTY","Fin Nifty","Index",21840.6,21761.2,43000000],
  ["RELIANCE","Reliance Industries","Energy",2948.5,2912.2,18000000],
  ["TCS","Tata Consultancy Services","IT",4186.3,4238.1,4260000],
  ["HDFCBANK","HDFC Bank","Banking",1698.75,1672.4,12000000],
  ["INFY","Infosys","IT",1842.6,1824.1,8620000],
  ["ICICIBANK","ICICI Bank","Banking",1246.8,1224.5,15000000],
  ["ITC","ITC Limited","FMCG",468.25,471.8,21000000],
  ["SBIN","State Bank of India","Banking",812.4,798.6,17000000],
  ["BHARTIARTL","Bharti Airtel","Telecom",1568.2,1554.3,6420000],
  ["LT","Larsen & Toubro","Infra",3682.5,3640.1,3850000],
  ["TATAMOTORS","Tata Motors","Auto",972.3,985.6,9340000],
  ["BTC-USD","Bitcoin","Crypto",46941,46120,14000],
  ["ETH-USD","Ethereum","Crypto",1565,1530,170000],
  ["SOL-USD","Solana","Crypto",143,139,1200000],
  ["XRP-USD","XRP","Crypto",2.42,2.36,18000000]
].map(([symbol,name,sector,price,previous,volume])=>({symbol,name,sector,price,previous,volume}));
export const cryptoInstruments=instruments.filter(x=>x.sector==="Crypto");
export const isCrypto=symbol=>cryptoInstruments.some(x=>x.symbol===symbol);
export const ranges = ["1D","1W","1M","3M","1Y"];
export const counts = {"1D":75,"1W":5,"1M":22,"3M":63,"1Y":252};
const round = n=>Math.round(n*100)/100;
function generator(text){
  let s=2166136261;
  for(const c of text) s=Math.imul(s^c.charCodeAt(0),16777619)>>>0;
  return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
}
function weekdays(end,n){
  const d=new Date(end+"T12:00:00Z"), out=[];
  while(out.length<n){
    if(d.getUTCDay()!==0&&d.getUTCDay()!==6)out.push(d.toISOString().slice(0,10));
    d.setUTCDate(d.getUTCDate()-1);
  }
  return out.reverse();
}
export function demoDaily(symbol){
  const item=instruments.find(x=>x.symbol===symbol);
  if(!item)throw Error("Unknown instrument");
  const random=generator(symbol), dates=weekdays("2026-12-18",300);
  const closes=Array(300);
  closes[299]=item.price;closes[298]=item.previous;
  for(let i=297;i>=0;i--){
    const drift=.00045+Math.sin(i/19)*.0007;
    const ret=drift+(random()+random()+random()-1.5)*.019;
    closes[i]=closes[i+1]/Math.exp(ret);
  }
  const bars=closes.map((c,i)=>{
    const prev=i?closes[i-1]:c*.998;
    const o=prev*(1+(random()-.5)*.008);
    const h=Math.max(o,c)*(1+.001+random()*.009);
    const l=Math.min(o,c)*(1-.001-random()*.009);
    return {date:dates[i],open:round(o),high:round(h),low:round(l),close:round(c),volume:Math.round(item.volume*(.65+random()*.7))};
  });
  const session=demoIntraday(symbol);
  Object.assign(bars.at(-1),{open:session[0].open,high:Math.max(...session.map(b=>b.high)),
    low:Math.min(...session.map(b=>b.low)),volume:session.reduce((s,b)=>s+b.volume,0)});
  return bars;
}
export function demoIntraday(symbol){
  const item=instruments.find(x=>x.symbol===symbol), random=generator(symbol+"intraday");
  if(!item)throw Error("Unknown instrument");
  const first=item.previous*1.001, result=[];
  let last=first;
  for(let i=0;i<75;i++){
    const t=(i+1)/75, trend=first+(item.price-first)*t;
    const close=i===74?item.price:trend+Math.sin(t*Math.PI)*item.price*(random()-.5)*.006;
    const open=last, spread=item.price*(.0003+random()*.0008);
    const minutes=555+i*5;
    const date="2026-12-18T"+String(Math.floor(minutes/60)).padStart(2,"0")+":"+String(minutes%60).padStart(2,"0")+":00";
    result.push({date,open:round(open),high:round(Math.max(open,close)+spread),low:round(Math.min(open,close)-spread),close:round(close),volume:Math.round(item.volume/75*(.5+random()))});
    last=close;
  }
  return result;
}
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
const deviation=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)));};
export function ema(values,period){
  if(!values.length)return [];
  const k=2/(period+1), out=[values[0]];
  for(let i=1;i<values.length;i++)out.push(values[i]*k+out[i-1]*(1-k));
  return out;
}
export function rsiSeries(bars,period=14){
  const out=Array(bars.length).fill(null);
  if(bars.length<=period)return out;
  let gain=0,loss=0;
  for(let i=1;i<=period;i++){const d=bars[i].close-bars[i-1].close;gain+=Math.max(0,d)/period;loss+=Math.max(0,-d)/period;}
  const value=()=>loss===0?(gain===0?50:100):100-100/(1+gain/loss);
  out[period]=value();
  for(let i=period+1;i<bars.length;i++){
    const d=bars[i].close-bars[i-1].close;
    gain=(gain*(period-1)+Math.max(0,d))/period;loss=(loss*(period-1)+Math.max(0,-d))/period;out[i]=value();
  }
  return out;
}
export function indicators(bars){
  const c=bars.map(x=>x.close), n=c.length, last=c[n-1]||0;
  const sma=p=>mean(c.slice(-p));
  const delta=c.slice(1).map((x,i)=>x-c[i]);
  let gain=mean(delta.slice(0,14).map(x=>Math.max(x,0))), loss=mean(delta.slice(0,14).map(x=>Math.max(-x,0)));
  for(const d of delta.slice(14)){gain=(gain*13+Math.max(d,0))/14;loss=(loss*13+Math.max(-d,0))/14;}
  const rsi=loss===0?(gain===0?50:100):100-100/(1+gain/loss);
  const fast=ema(c,12), slow=ema(c,26), macd=fast.map((v,i)=>v-slow[i]), signal=ema(macd,9);
  const tr=bars.map((b,i)=>Math.max(b.high-b.low,Math.abs(b.high-(bars[i-1]?.close??b.open)),Math.abs(b.low-(bars[i-1]?.close??b.open))));
  const atr=mean(tr.slice(-14)), recent=bars.slice(-14);
  const low=Math.min(...recent.map(x=>x.low)), high=Math.max(...recent.map(x=>x.high));
  const stochastic=high===low?50:100*(last-low)/(high-low);
  const mid=sma(20), sd=deviation(c.slice(-20)), volumeRatio=(bars[n-1]?.volume||0)/(mean(bars.slice(-20).map(x=>x.volume))||1);
  const day=bars[n-1]||{high:0,low:0,close:0}, pivot=(day.high+day.low+day.close)/3;
  return {rsi,macd:macd[n-1]||0,signal:signal[n-1]||0,histogram:(macd[n-1]||0)-(signal[n-1]||0),
    sma20:mid,sma50:sma(50),atr,stochastic,upper:mid+2*sd,lower:mid-2*sd,volumeRatio,
    pivot,r1:2*pivot-day.low,s1:2*pivot-day.high,high:day.high,low:day.low,last};
}
function solve(matrix,vector){
  const a=matrix.map((row,i)=>[...row,vector[i]]), n=vector.length;
  for(let i=0;i<n;i++){
    let pivot=i;
    for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[pivot][i]))pivot=j;
    [a[i],a[pivot]]=[a[pivot],a[i]];
    const v=a[i][i]||1e-9;
    for(let k=i;k<=n;k++)a[i][k]/=v;
    for(let j=0;j<n;j++)if(j!==i){const f=a[j][i];for(let k=i;k<=n;k++)a[j][k]-=f*a[i][k];}
  }
  return a.map(row=>row[n]);
}
function features(closes,i){
  const ret=k=>(closes[i]/closes[i-k]-1)*100;
  const returns=[];
  for(let j=i-9;j<=i;j++)returns.push((closes[j]/closes[j-1]-1)*100);
  return [1,ret(1),ret(3)/3,ret(5)/5,ret(10)/10,deviation(returns)];
}
function fit(closes,end){
  const size=6, xx=Array.from({length:size},()=>Array(size).fill(0)), xy=Array(size).fill(0);
  for(let i=10;i<end;i++){
    const x=features(closes,i), y=(closes[i+1]/closes[i]-1)*100;
    for(let j=0;j<size;j++){xy[j]+=x[j]*y;for(let k=0;k<size;k++)xx[j][k]+=x[j]*x[k];}
  }
  for(let j=1;j<size;j++)xx[j][j]+=12;
  return solve(xx,xy);
}
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
function normalCdf(x){
  const t=1/(1+.2316419*Math.abs(x));
  const p=1-Math.exp(-x*x/2)/Math.sqrt(2*Math.PI)*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
  return x>=0?p:1-p;
}
export function forecast(bars){
  if(bars.length<65)return null;
  const closes=bars.map(b=>b.close), n=closes.length, residuals=[];
  let correct=0;
  const start=Math.max(45,n-30);
  for(let i=start;i<n-1;i++){
    const pred=dot(fit(closes,i-1),features(closes,i)), actual=(closes[i+1]/closes[i]-1)*100;
    residuals.push((actual-pred)*closes[i]/100);
    if(Math.sign(pred)===Math.sign(actual))correct++;
  }
  const weights=fit(closes,n-1), raw=dot(weights,features(closes,n-1));
  const sigma=Math.max(deviation(residuals),closes[n-1]*.001), last=closes[n-1];
  const target=last*(1+raw/100), probability=normalCdf((target-last)/sigma);
  return {target,low:Math.max(0,target-1.28*sigma),high:target+1.28*sigma,bull:Math.round(probability*100),
    mae:mean(residuals.map(Math.abs)),rmse:Math.sqrt(mean(residuals.map(x=>x*x))),
    accuracy:Math.round(100*correct/(residuals.length||1)),tests:residuals.length,returnPct:raw};
}
export function parseCsv(text){
  const lines=text.trim().replace(/^\uFEFF/,"").split(/\r?\n/).filter(Boolean);
  const split=s=>s.split(",").map(v=>v.trim().replace(/^"|"$/g,""));
  const header=split(lines.shift()||"").map(x=>x.toLowerCase());
  const keys=["date","open","high","low","close","volume"];
  if(!keys.every(k=>header.includes(k)))throw Error("CSV needs date, open, high, low, close, volume columns.");
  if(lines.length<65||lines.length>1000)throw Error("Provide 65–1,000 daily rows.");
  const rows=lines.map(line=>{
    const cells=split(line), obj=Object.fromEntries(keys.map(k=>[k,k==="date"?cells[header.indexOf(k)]:Number(cells[header.indexOf(k)])]));
    if(!/^\d{4}-\d{2}-\d{2}$/.test(obj.date)||!Number.isFinite(Date.parse(obj.date))||
      ![obj.open,obj.high,obj.low,obj.close].every(v=>Number.isFinite(v)&&v>0)||
      obj.high<Math.max(obj.open,obj.close)||obj.low>Math.min(obj.open,obj.close)||
      !Number.isFinite(obj.volume)||obj.volume<0)throw Error("Invalid date or OHLCV values in CSV.");
    return obj;
  }).sort((a,b)=>a.date.localeCompare(b.date));
  if(new Set(rows.map(x=>x.date)).size!==rows.length)throw Error("Duplicate dates in CSV.");
  return rows;
}
