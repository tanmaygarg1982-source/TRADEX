// Public, read-only Coinbase Exchange market data. No credentials are sent.
export const cryptoProducts=["BTC-USD","ETH-USD","SOL-USD","XRP-USD"];
const publicCache=new Map();
async function coinbase(path,ttl=20000,fetcher=fetch){
  const old=publicCache.get(path);
  if(old&&Date.now()-old.time<ttl)return old.value;
  const promise=(async()=>{
    const res=await fetcher("https://api.exchange.coinbase.com/products/"+path,{signal:AbortSignal.timeout(12000)});
    if(!res.ok)throw Error("Coinbase feed unavailable ("+res.status+").");
    return res.json();
  })();
  publicCache.set(path,{time:Date.now(),value:promise});
  try{return await promise;}catch(e){publicCache.delete(path);throw e;}
}
export function parseCoinbaseCandles(rows){
  if(!Array.isArray(rows))throw Error("Invalid candle response.");
  const unique=new Map();
  for(const row of rows){
    if(!Array.isArray(row)||row.length<6)continue;
    const [time,low,high,open,close,volume]=row.map(Number);
    if(![time,low,high,open,close,volume].every(Number.isFinite)||time<=0||time>8640000000000||low<=0||volume<0||high<Math.max(open,close)||low>Math.min(open,close))continue;
    const date=new Date(time*1000).toISOString().slice(0,19);
    unique.set(time,{date,open,high,low,close,volume});
  }
  return [...unique.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export async function getCryptoQuote(symbol,fetcher=fetch){
  if(!cryptoProducts.includes(symbol))throw Error("Unknown crypto product.");
  const [tick,stats]=await Promise.all([coinbase(symbol+"/ticker",20000,fetcher),coinbase(symbol+"/stats",20000,fetcher)]);
  const price=Number(tick.price),open=Number(stats.open),high=Number(stats.high),low=Number(stats.low),volume=Number(stats.volume);
  if(![price,open,high,low].every(n=>Number.isFinite(n)&&n>0)||!Number.isFinite(volume))throw Error("Invalid quote.");
  return {symbol,price,open,high,low,volume,changePct:(price/open-1)*100,asOf:tick.time};
}
export async function getCryptoQuotes(fetcher=fetch){
  const results=await Promise.allSettled(cryptoProducts.map(async s=>{
    const q=await getCryptoQuote(s,fetcher);
    try{
      const hourly=parseCoinbaseCandles(await coinbase(s+"/candles?granularity=3600",120000,fetcher)).slice(-24);
      q.closes=hourly.map(b=>b.close);
    }catch{q.closes=[];}
    return q;
  }));
  const quotes=results.filter(r=>r.status==="fulfilled").map(r=>r.value);
  if(!quotes.length)throw Error("Coinbase feed unavailable.");
  return quotes;
}
export async function getCryptoSeries(symbol,range="1M",fetcher=fetch){
  if(!cryptoProducts.includes(symbol))throw Error("Unknown crypto product.");
  const [raw,quote,minutes]=await Promise.all([
    coinbase(symbol+"/candles?granularity=86400",120000,fetcher),
    getCryptoQuote(symbol,fetcher),
    range==="1D"?coinbase(symbol+"/candles?granularity=300",30000,fetcher):Promise.resolve([])
  ]);
  const daily=parseCoinbaseCandles(raw).slice(-300).map(b=>({...b,date:b.date.slice(0,10)}));
  if(daily.length<2)throw Error("Insufficient candle history.");
  const intraday=parseCoinbaseCandles(minutes).slice(-288);
  const last=daily.at(-1);
  if(String(quote.asOf).slice(0,10)===last.date){
    last.close=quote.price;last.high=Math.max(last.high,quote.price);last.low=Math.min(last.low,quote.price);
  }
  return {daily,intraday,quote,source:"Coinbase Exchange",asOf:quote.asOf};
}
