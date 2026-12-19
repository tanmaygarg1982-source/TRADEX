import {randomBytes,randomUUID,scrypt as scryptCallback,timingSafeEqual,createHash} from "node:crypto";
import {promisify} from "node:util";
import {readFile,writeFile,mkdir,unlink} from "node:fs/promises";
import path from "node:path";
const scrypt=promisify(scryptCallback);
const hash=s=>createHash("sha256").update(s).digest("hex");
const token=()=>randomBytes(32).toString("hex");
const lifetime=30*24*60*60;
const attempts=new Map();
async function readJson(file){
  try{return JSON.parse(await readFile(file,"utf8"));}catch(e){if(e.code==="ENOENT")return null;throw e;}
}
async function saveNew(file,value){
  await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file,JSON.stringify(value),{flag:"wx",mode:0o600});
}
export function cookieToken(req){
  return (req.headers.cookie||"").match(/(?:^|;\s*)tradex_session=([a-f0-9]{64})(?:;|$)/)?.[1]||null;
}
export function makeToken(){return token();}
export function sessionCookie(value,authenticated=false){
  return "tradex_session="+value+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+(authenticated?lifetime:31536000)+(process.env.COOKIE_SECURE==="1"?"; Secure":"");
}
export async function identify(root,value){
  if(!value||!/^[a-f0-9]{64}$/.test(value))return null;
  const record=await readJson(path.join(root,"auth-sessions",hash(value)+".json"));
  return record&&record.expires>Date.now()?record:null;
}
function rateLimit(key){
  const now=Date.now(), row=attempts.get(key);
  if(!row||row.until<now){attempts.set(key,{count:1,until:now+900000});return;}
  if(++row.count>8)throw Error("Too many attempts. Try again in 15 minutes.");
  if(attempts.size>10000)for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);
}
function credentials(body){
  const email=String(body?.email||"").trim().toLowerCase(),password=body?.password;
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof password!=="string"||password.length<12||password.length>128)
    throw Error("Enter a valid email and a password of 12–128 characters.");
  return {email,password};
}
async function newSession(root,account){
  const value=token();
  await saveNew(path.join(root,"auth-sessions",hash(value)+".json"),{accountId:account.id,email:account.email,expires:Date.now()+lifetime*1000});
  return value;
}
export async function register(root,body,ip,initialState){
  rateLimit(ip);
  const {email,password}=credentials(body),salt=randomBytes(16).toString("hex");
  const key=await scrypt(password,salt,64),account={id:randomUUID(),email,salt,passwordHash:key.toString("hex")};
  const file=path.join(root,"accounts",hash(email)+".json");
  try{await saveNew(file,account);}catch(e){if(e.code==="EEXIST")throw Error("An account with that email already exists.");throw e;}
  if(initialState)await saveNew(path.join(root,"workspaces",account.id+".json"),initialState);
  return {identity:{id:account.id,email},token:await newSession(root,account)};
}
export async function login(root,body,ip){
  rateLimit(ip);
  const {email,password}=credentials(body),account=await readJson(path.join(root,"accounts",hash(email)+".json"));
  const candidate=await scrypt(password,account?.salt||"00000000000000000000000000000000",64);
  const stored=account?Buffer.from(account.passwordHash,"hex"):Buffer.alloc(64);
  if(!account||stored.length!==candidate.length||!timingSafeEqual(stored,candidate))throw Error("Invalid email or password.");
  attempts.delete(ip);
  return {identity:{id:account.id,email:account.email},token:await newSession(root,account)};
}
export async function logout(root,value){
  if(value&&/^[a-f0-9]{64}$/.test(value)){
    try{await unlink(path.join(root,"auth-sessions",hash(value)+".json"));}catch(e){if(e.code!=="ENOENT")throw e;}
  }
  return token();
}
