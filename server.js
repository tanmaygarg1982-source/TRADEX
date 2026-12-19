import http from "node:http";
import {readFile,writeFile,mkdir,rename} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {instruments,demoDaily,demoIntraday,ranges} from "./market.js";
import {cookieToken,makeToken,sessionCookie,identify,register,login,logout} from "./auth.js";
import {validState} from "./state.js";
import {getCryptoQuotes,getCryptoSeries} from "./live-market.js";

const root=path.dirname(fileURLToPath(import.meta.url));
const dataDir=path.resolve(process.env.TRADEX_DATA_DIR||path.join(root,"data","sessions"));
const apiKey=process.env.TWELVE_DATA_API_KEY||"";
let providerSymbols=Object.fromEntries(instruments.filter(x=>!["Index","Crypto"].includes(x.sector)).map(x=>[x.symbol,x.symbol+":NSE"]));
if(process.env.TWELVE_DATA_SYMBOLS){
  try{providerSymbols={...providerSymbols,...JSON.parse(process.env.TWELVE_DATA_SYMBOLS)};}
  catch{console.error("Invalid TWELVE_DATA_SYMBOLS JSON");process.exit(1);}
}
const known=new Set(instruments.map(x=>x.symbol)), cache=new Map(), writes=new Map();
const staticFiles=new Map([
  ["/",["index.html","text/html; charset=utf-8"]],
  ["/index.html",["index.html","text/html; charset=utf-8"]],
  ["/style.css",["style.css","text/css; charset=utf-8"]],
  ["/script.js",["script.js","text/javascript; charset=utf-8"]],
  ["/workspace.html",["workspace.html","text/html; charset=utf-8"]],
  ["/workspace.css",["workspace.css","text/css; charset=utf-8"]],
  ["/app.js",["app.js","text/javascript; charset=utf-8"]],
  ["/market.js",["market.js","text/javascript; charset=utf-8"]],
  ["/live-market.js",["live-market.js","text/javascript; charset=utf-8"]],
  ["/fonts/Manrope-Variable.ttf",["fonts/Manrope-Variable.ttf","font/ttf"]],
  ["/fonts/IBMPlexMono-Regular.ttf",["fonts/IBMPlexMono-Regular.ttf","font/ttf"]]
]);
const baseHeaders={"X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin","X-Frame-Options":"DENY",
  "Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://api.exchange.coinbase.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"};
function json(res,status,body,extra={}){
  res.writeHead(status,{...baseHeaders,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...extra});
  res.end(JSON.stringify(body));
}
function session(req){
  return cookieToken(req)||makeToken();
}
function sameOriginJson(req){
  if(!req.headers["content-type"]?.startsWith("application/json"))return false;
  if(!req.headers.origin)return true;
  try{
    const origin=new URL(req.headers.origin);
    return process.env.PUBLIC_ORIGIN?origin.origin===process.env.PUBLIC_ORIGIN:origin.host===req.headers.host;
  }catch{return false;}
}
async function bodyJson(req){
  let size=0, chunks=[];
  for await(const chunk of req){
    size+=chunk.length;
    if(size>2_000_000)throw Error("Request too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function provider(symbol,range){
  if(!apiKey||!providerSymbols[symbol]||typeof providerSymbols[symbol]!=="string")throw Error("Provider is not configured for this instrument.");
  const key=symbol+":"+range, existing=cache.get(key);
  if(existing&&Date.now()-existing.time<300000)return existing.data;
  async function request(interval,size){
    const url=new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol",providerSymbols[symbol]);
    url.searchParams.set("interval",interval);
    url.searchParams.set("outputsize",String(size));
    url.searchParams.set("apikey",apiKey);
    const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
    const data=await response.json();
    if(!response.ok||!Array.isArray(data.values))throw Error("Provider request failed. Check your key, plan and symbol mapping.");
    return data.values.map(v=>({date:v.datetime.replace(" ","T"),open:+v.open,high:+v.high,low:+v.low,close:+v.close,volume:+v.volume||0}))
      .filter(b=>[b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close))
      .sort((a,b)=>a.date.localeCompare(b.date));
  }
  const daily=await request("1day",300);
  if(daily.length<2)throw Error("Provider returned insufficient daily history.");
  const intraday=range==="1D"?await request("5min",75):[];
  const data={daily,intraday,source:"Twelve Data",asOf:daily.at(-1).date};
  cache.set(key,{time:Date.now(),data});
  return data;
}
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,"http://localhost"), p=url.pathname;
    if(p==="/api/crypto/quotes"&&req.method==="GET"){
      try{return json(res,200,{quotes:await getCryptoQuotes()});}catch{return json(res,502,{error:"Coinbase feed unavailable."});}
    }
    if(p==="/api/crypto/series"&&req.method==="GET"){
      const range=url.searchParams.get("range")||"1M";
      if(!ranges.includes(range))return json(res,400,{error:"Invalid range."});
      try{return json(res,200,await getCryptoSeries(url.searchParams.get("symbol"),range));}
      catch{return json(res,502,{error:"Coinbase feed unavailable."});}
    }
    if(p==="/api/health"&&req.method==="GET")return json(res,200,{app:"TRADEX",providerConfigured:!!apiKey,providerSymbols:Object.keys(providerSymbols),storage:"server"});
    if(p==="/api/auth/me"&&req.method==="GET"){
      const identity=await identify(dataDir,cookieToken(req));
      return json(res,200,{identity:identity?{id:identity.accountId,email:identity.email}:null});
    }
    if(["/api/auth/register","/api/auth/login","/api/auth/logout"].includes(p)&&req.method==="POST"){
      if(!sameOriginJson(req))return json(res,403,{error:"Same-origin JSON required"});
      try{
        const body=await bodyJson(req), ip=req.socket.remoteAddress||"unknown";
        if(p==="/api/auth/logout"){
          const value=await logout(dataDir,cookieToken(req));
          return json(res,200,{identity:null},{"Set-Cookie":sessionCookie(value)});
        }
        const result=p==="/api/auth/register"
          ?await register(dataDir,body,ip,body.workspace?validState(body.workspace):null)
          :await login(dataDir,body,ip);
        return json(res,200,{identity:result.identity},{"Set-Cookie":sessionCookie(result.token,true)});
      }catch(e){
        const allowed=["Too many attempts.","Enter a valid email","An account with that email","Invalid email or password"];
        const message=allowed.some(s=>e.message.startsWith(s))?e.message:"Account request failed.";
        return json(res,400,{error:message});
      }
    }
    if(p==="/api/series"&&req.method==="GET"){
      const symbol=url.searchParams.get("symbol"), range=url.searchParams.get("range")||"1M", source=url.searchParams.get("source")||"demo";
      if(!known.has(symbol)||!ranges.includes(range))return json(res,400,{error:"Invalid instrument or range"});
      if(source==="demo")return json(res,200,{daily:demoDaily(symbol),intraday:range==="1D"?demoIntraday(symbol):[],source:"Sample data",asOf:"2026-12-18"});
      if(source!=="provider")return json(res,400,{error:"Invalid data source"});
      try{return json(res,200,await provider(symbol,range));}catch(e){return json(res,502,{error:e.message.startsWith("Provider")?e.message:"Market provider unavailable."});}
    }
    if(p==="/api/state"&&(req.method==="GET"||req.method==="PUT")){
      if(req.method==="PUT"&&!sameOriginJson(req))return json(res,403,{error:"Same-origin JSON required"});
      const id=session(req), identity=await identify(dataDir,id);
      const file=identity?path.join(dataDir,"workspaces",identity.accountId+".json"):path.join(dataDir,id+".json");
      const headers={"Set-Cookie":sessionCookie(id,!!identity)};
      if(req.method==="GET"){
        try{return json(res,200,{state:JSON.parse(await readFile(file,"utf8"))},headers);}
        catch(e){if(e.code==="ENOENT")return json(res,200,{state:null},headers);throw e;}
      }
      const state=validState(await bodyJson(req));
      await mkdir(path.dirname(file),{recursive:true});
      const prior=writes.get(id)||Promise.resolve();
      const task=prior.catch(()=>{}).then(async()=>{
        const temp=file+"."+randomUUID()+".tmp";
        await writeFile(temp,JSON.stringify(state),"utf8");await rename(temp,file);
      });
      writes.set(id,task);
      try{await task;}finally{if(writes.get(id)===task)writes.delete(id);}
      return json(res,200,{ok:true},headers);
    }
    if(p.startsWith("/api/"))return json(res,404,{error:"Endpoint not found"});
    if(req.method!=="GET"&&req.method!=="HEAD")return json(res,405,{error:"Method not allowed"});
    const file=staticFiles.get(p);
    if(!file)return json(res,404,{error:"Not found"});
    const bytes=await readFile(path.join(root,file[0]));
    res.writeHead(200,{...baseHeaders,"Content-Type":file[1],"Cache-Control":"no-cache"});
    res.end(req.method==="HEAD"?undefined:bytes);
  }catch(e){if(!res.headersSent)json(res,400,{error:"Request could not be completed."});else res.end();}
});
const port=Number(process.env.PORT||3000);
server.listen(port,process.env.HOST||"127.0.0.1",()=>console.log("TRADEX listening on http://"+(process.env.HOST||"127.0.0.1")+":"+server.address().port));
