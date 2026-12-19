import {instruments} from "./market.js";
export function validState(s){
  const known=new Set(instruments.map(x=>x.symbol));
  if(!s||typeof s!=="object"||Array.isArray(s))throw Error("Invalid state");
  const array=(k,max)=>{if(!Array.isArray(s[k])||s[k].length>max)throw Error("Invalid "+k);return s[k];};
  const text=(v,n)=>typeof v==="string"&&v.length<=n;
  const positive=v=>Number.isFinite(v)&&v>0&&v<1e10;
  const watchlist=[...new Set(array("watchlist",instruments.length))].filter(x=>known.has(x));
  const alerts=array("alerts",50).filter(a=>a&&text(a.id,80)&&known.has(a.symbol)&&positive(a.price)&&["above","below"].includes(a.direction));
  const notes=array("notes",200).filter(n=>n&&text(n.id,80)&&text(n.title,100)&&text(n.body,5000)&&text(n.date,40)&&text(n.tag,30));
  const trades=array("trades",500).filter(t=>t&&text(t.id,80)&&known.has(t.symbol)&&["Buy","Sell"].includes(t.side)&&
    [t.entry,t.exit,t.quantity,t.stop,t.target].every(positive)&&text(t.date,20));
  const imports={};
  for(const [symbol,bars] of Object.entries(s.imports||{})){
    if(!known.has(symbol)||!Array.isArray(bars)||bars.length<65||bars.length>1000)continue;
    if(bars.every(b=>b&&text(b.date,10)&&[b.open,b.high,b.low,b.close].every(positive)&&Number.isFinite(b.volume)&&b.volume>=0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)))imports[symbol]=bars;
  }
  const entries={};
  for(const [symbol,rows] of Object.entries(s.entries||{})){
    if(!known.has(symbol)||!Array.isArray(rows)||rows.length>1000)continue;
    entries[symbol]=rows.filter(b=>b&&typeof b.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(b.date)&&
      [b.open,b.high,b.low,b.close].every(positive)&&Number.isFinite(b.volume)&&b.volume>=0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close));
  }
  return {watchlist,alerts,notes,trades,imports,entries,theme:["mint","blue","violet","gold","light","graphite","ocean","plum","sand"].includes(s.theme)?s.theme:"mint"};
}
