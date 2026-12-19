const workerKnown=new Set(instruments.map(x=>x.symbol));
const workerHeaders={
  "X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"strict-origin-when-cross-origin",
  "Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://api.exchange.coinbase.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
};
const workerJson=(status,data,cookie)=>new Response(JSON.stringify(data),{status,headers:{
  ...workerHeaders,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...(cookie?{"Set-Cookie":cookie}:{})
}});
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
const bytes=s=>Uint8Array.from(s.match(/../g)||[],v=>parseInt(v,16));
const randomHex=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
async function passwordHash(password,salt){
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:bytes(salt),iterations:100000},key,256));
}
function equalHash(a,b){
  if(a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
const cookieValue=req=>(req.headers.get("Cookie")||"").match(/(?:^|;\s*)tradex_session=([a-f0-9]{64})(?:;|$)/)?.[1]||null;
const cookieHeader=token=>"tradex_session="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000";
const query=(db,sql,...args)=>db.prepare(sql).bind(...args);
async function currentSession(db,req){
  const token=cookieValue(req);
  if(!token)return null;
  return await query(db,"SELECT s.*, a.email FROM sessions s LEFT JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires>?",await digest(token),Date.now()).first();
}
async function sessionInsert(db,accountId=null,state=null){
  const token=randomHex(), statement=query(db,"INSERT INTO sessions (token_hash,account_id,expires,state) VALUES (?,?,?,?)",
    await digest(token),accountId,Date.now()+2592000000,state);
  return {token,statement};
}
async function workerLimit(db,req){
  const key=await digest("auth:"+String(req.headers.get("CF-Connecting-IP")||"unknown")), now=Date.now();
  const row=await query(db,"INSERT INTO auth_limits (key_hash,count,expires) VALUES (?,1,?) ON CONFLICT(key_hash) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count",
    key,now+900000,now,now).first();
  return row.count<=12;
}
function workerSymbols(env){
  let symbols=Object.fromEntries(instruments.filter(x=>!["Index","Crypto"].includes(x.sector)).map(x=>[x.symbol,x.symbol+":NSE"]));
  try{if(env.TWELVE_DATA_SYMBOLS)symbols={...symbols,...JSON.parse(env.TWELVE_DATA_SYMBOLS)};}catch{}
  return symbols;
}
const workerProviderCache=new Map();
async function workerProvider(env,symbol,range){
  const mapping=workerSymbols(env);
  if(!env.TWELVE_DATA_API_KEY||typeof mapping[symbol]!=="string")throw Error("Provider is not configured for this instrument.");
  const cacheKey=symbol+":"+range,old=workerProviderCache.get(cacheKey);
  if(old&&Date.now()-old.time<300000)return old.data;
  async function series(interval,size){
    const url=new URL("https://api.twelvedata.com/time_series");
    for(const [k,v] of Object.entries({symbol:mapping[symbol],interval,outputsize:String(size),apikey:env.TWELVE_DATA_API_KEY}))url.searchParams.set(k,v);
    const response=await fetch(url,{signal:AbortSignal.timeout(12000)}), data=await response.json();
    if(!response.ok||!Array.isArray(data.values))throw Error("Provider request failed. Check your key, plan and symbol mapping.");
    return data.values.map(v=>({date:v.datetime.replace(" ","T"),open:+v.open,high:+v.high,low:+v.low,close:+v.close,volume:+v.volume||0}))
      .filter(b=>[b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close))
      .sort((a,b)=>a.date.localeCompare(b.date));
  }
  const daily=await series("1day",300);
  if(daily.length<2)throw Error("Provider returned insufficient daily history.");
  const intraday=range==="1D"?await series("5min",75):[];
  const data={daily,intraday,source:"Twelve Data",asOf:daily.at(-1).date};
  workerProviderCache.set(cacheKey,{time:Date.now(),data});return data;
}
async function workerBody(req){
  if(Number(req.headers.get("Content-Length")||0)>1500000)throw Error("Request too large.");
  const text=await req.text();if(text.length>1500000)throw Error("Request too large.");
  return JSON.parse(text);
}
async function workerFetch(req,env){
  const url=new URL(req.url),p=url.pathname,db=env.DB;
  if(p==="/api/crypto/quotes"&&req.method==="GET"){
    try{return workerJson(200,{quotes:await getCryptoQuotes()});}catch{return workerJson(502,{error:"Coinbase feed unavailable."});}
  }
  if(p==="/api/crypto/series"&&req.method==="GET"){
    const range=url.searchParams.get("range")||"1M";
    if(!ranges.includes(range))return workerJson(400,{error:"Invalid range."});
    try{return workerJson(200,await getCryptoSeries(url.searchParams.get("symbol"),range));}
    catch{return workerJson(502,{error:"Coinbase feed unavailable."});}
  }
  if(p==="/api/health"&&req.method==="GET")return workerJson(200,{app:"TRADEX",providerConfigured:!!env.TWELVE_DATA_API_KEY,providerSymbols:Object.keys(workerSymbols(env)),storage:"server"});
  if(p==="/api/series"&&req.method==="GET"){
    const symbol=url.searchParams.get("symbol"),range=url.searchParams.get("range")||"1M",source=url.searchParams.get("source")||"demo";
    if(!workerKnown.has(symbol)||!ranges.includes(range))return workerJson(400,{error:"Invalid instrument or range"});
    if(source==="demo")return workerJson(200,{daily:demoDaily(symbol),intraday:range==="1D"?demoIntraday(symbol):[],source:"Sample data",asOf:"2026-12-18"});
    if(source!=="provider")return workerJson(400,{error:"Invalid data source"});
    try{return workerJson(200,await workerProvider(env,symbol,range));}
    catch(e){return workerJson(502,{error:e.message.startsWith("Provider")?e.message:"Market provider unavailable."});}
  }
  if(p.startsWith("/api/")){
    if(!db)return workerJson(503,{error:"Workspace storage unavailable."});
    if(["POST","PUT"].includes(req.method)){
      if(req.headers.get("Origin")!==url.origin||!req.headers.get("Content-Type")?.startsWith("application/json"))
        return workerJson(403,{error:"Same-origin JSON required"});
    }
    if(p==="/api/auth/me"&&req.method==="GET"){
      const session=await currentSession(db,req);
      return workerJson(200,{identity:session?.account_id?{id:session.account_id,email:session.email}:null});
    }
    if(["/api/auth/register","/api/auth/login","/api/auth/logout"].includes(p)&&req.method==="POST"){
      if(p==="/api/auth/logout"){
        const token=cookieValue(req);
        if(token)await query(db,"DELETE FROM sessions WHERE token_hash=?",await digest(token)).run();
        const session=await sessionInsert(db);await session.statement.run();
        return workerJson(200,{identity:null},cookieHeader(session.token));
      }
      if(!await workerLimit(db,req))return workerJson(429,{error:"Too many attempts. Try again in 15 minutes."});
      const body=await workerBody(req),email=String(body.email||"").trim().toLowerCase(),password=body.password;
      if(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||typeof password!=="string"||password.length<12||password.length>128)
        return workerJson(400,{error:"Enter a valid email and a password of 12–128 characters."});
      if(p==="/api/auth/register"){
        const existing=await query(db,"SELECT id FROM accounts WHERE email=?",email).first();
        if(existing)return workerJson(400,{error:"An account with that email already exists."});
        const id=crypto.randomUUID(),salt=randomHex(),hash=await passwordHash(password,salt);
        const state=body.workspace?JSON.stringify(validState(body.workspace)):null;
        const session=await sessionInsert(db,id);
        const statements=[query(db,"INSERT INTO accounts (id,email,salt,password_hash) VALUES (?,?,?,?)",id,email,salt,hash),session.statement];
        if(state)statements.push(query(db,"INSERT INTO workspaces (account_id,state) VALUES (?,?)",id,state));
        await db.batch(statements);
        return workerJson(200,{identity:{id,email}},cookieHeader(session.token));
      }
      const account=await query(db,"SELECT * FROM accounts WHERE email=?",email).first();
      const candidate=await passwordHash(password,account?.salt||"00".repeat(32));
      if(!account||!equalHash(candidate,account.password_hash))return workerJson(400,{error:"Invalid email or password."});
      const session=await sessionInsert(db,account.id);await session.statement.run();
      return workerJson(200,{identity:{id:account.id,email}},cookieHeader(session.token));
    }
    if(p==="/api/state"&&["GET","PUT"].includes(req.method)){
      let session=await currentSession(db,req),cookie;
      if(!session){
        const fresh=await sessionInsert(db);await fresh.statement.run();
        cookie=cookieHeader(fresh.token);session={token_hash:await digest(fresh.token)};
      }
      if(req.method==="GET"){
        const record=session.account_id?await query(db,"SELECT state FROM workspaces WHERE account_id=?",session.account_id).first():session;
        return workerJson(200,{state:record?.state?JSON.parse(record.state):null},cookie);
      }
      const state=JSON.stringify(validState(await workerBody(req)));
      if(session.account_id)await query(db,"INSERT INTO workspaces (account_id,state) VALUES (?,?) ON CONFLICT(account_id) DO UPDATE SET state=excluded.state",session.account_id,state).run();
      else await query(db,"UPDATE sessions SET state=? WHERE token_hash=?",state,session.token_hash).run();
      return workerJson(200,{ok:true},cookie);
    }
    return workerJson(404,{error:"Endpoint not found"});
  }
  const asset=ASSETS[p==="/" ? "/index.html":p];
  if(!asset||!["GET","HEAD"].includes(req.method))return workerJson(404,{error:"Not found"});
  const body=asset.base64?Uint8Array.from(atob(asset.base64),c=>c.charCodeAt(0)):asset.body;
  return new Response(req.method==="HEAD"?null:body,{headers:{...workerHeaders,"Content-Type":asset.type,"Cache-Control":asset.base64?"public, max-age=86400":"no-cache"}});
}
export default {async fetch(req,env){
  try{return await workerFetch(req,env);}catch{return workerJson(400,{error:"Request could not be completed."});}
}};
