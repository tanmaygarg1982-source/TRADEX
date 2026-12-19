import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {mkdtemp,rm} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

test("server isolates workspaces and supports account sessions",async t=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),"tradex-test-"));
  const child=spawn(process.execPath,["server.js"],{
    cwd:path.dirname(path.dirname(fileURLToPath(import.meta.url))),
    env:{...process.env,HOST:"127.0.0.1",PORT:"0",TRADEX_DATA_DIR:temp,TWELVE_DATA_API_KEY:"",TWELVE_DATA_SYMBOLS:"",PUBLIC_ORIGIN:"",COOKIE_SECURE:"0"},
    stdio:["ignore","pipe","pipe"]
  });
  t.after(async()=>{
    if(child.exitCode===null){const ended=once(child,"exit");child.kill();await ended;}
    const resolved=path.resolve(temp);
    assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith("tradex-test-"));
    await rm(resolved,{recursive:true,force:true});
  });
  const address=await new Promise((resolve,reject)=>{
    let output="";
    child.stdout.on("data",chunk=>{
      output+=chunk;
      const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if(match)resolve(match[0]);
    });
    child.once("error",reject);
    child.once("exit",code=>reject(Error("Server exited: "+code)));
  });
  const request=(url,method="GET",body,cookie,origin)=>fetch(address+url,{
    method,headers:{...(body?{"Content-Type":"application/json"}:{}),...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  const cookieOf=r=>r.headers.get("set-cookie")?.split(";")[0];
  assert.equal((await (await request("/api/health")).json()).app,"TRADEX");
  assert.equal((await request("/app.js")).status,200);
  assert.equal((await request("/auth.js")).status,404);
  assert.equal((await request("/api/series?symbol=NIFTY50&source=provider")).status,502);
  const guest=await request("/api/state"), guestCookie=cookieOf(guest);
  assert.ok(guestCookie);
  assert.equal((await guest.json()).state,null);
  const state={watchlist:["NIFTY50"],alerts:[],notes:[],trades:[],imports:{},
    entries:{NIFTY50:[{date:"2026-12-18",open:100,high:110,low:95,close:105,volume:10}]},theme:"light"};
  assert.equal((await request("/api/state","PUT",state,guestCookie,"https://other.example")).status,403);
  assert.equal((await request("/api/state","PUT",state,guestCookie)).status,200);
  assert.deepEqual((await (await request("/api/state","GET",null,guestCookie)).json()).state,state);
  assert.equal((await (await request("/api/state")).json()).state,null);
  const credentials={email:"test@example.com",password:"a-long-test-password"};
  const registered=await request("/api/auth/register","POST",{...credentials,workspace:state},guestCookie);
  assert.equal(registered.status,200);
  const accountCookie=cookieOf(registered);
  assert.equal((await (await request("/api/auth/me","GET",null,accountCookie)).json()).identity.email,credentials.email);
  assert.deepEqual((await (await request("/api/state","GET",null,accountCookie)).json()).state,state);
  assert.equal((await request("/api/auth/logout","POST",{},accountCookie)).status,200);
  assert.equal((await (await request("/api/auth/me","GET",null,accountCookie)).json()).identity,null);
  const logged=await request("/api/auth/login","POST",credentials);
  assert.equal(logged.status,200);
  assert.deepEqual((await (await request("/api/state","GET",null,cookieOf(logged))).json()).state,state);
  assert.equal((await request("/api/auth/login","POST",{...credentials,password:"wrong-password-123"})).status,400);
});
