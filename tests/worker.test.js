import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import path from "node:path";
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("hosted Worker serves assets and persists isolated accounts",async t=>{
  execFileSync(process.execPath,["scripts/build-worker.mjs"],{cwd:root});
  const {default:worker}=await import("../dist/server/index.js");
  const sqlite=new DatabaseSync(":memory:");
  t.after(()=>sqlite.close());
  sqlite.exec(await readFile(path.join(root,"drizzle/0000_initial.sql"),"utf8"));
  const db={
    prepare(sql){
      const make=args=>({
        bind(...next){return make(next);},
        async first(){return sqlite.prepare(sql).get(...args)||null;},
        async run(){return sqlite.prepare(sql).run(...args);}
      });
      return make([]);
    },
    async batch(statements){
      sqlite.exec("BEGIN");
      try{for(const s of statements)await s.run();sqlite.exec("COMMIT");}
      catch(e){sqlite.exec("ROLLBACK");throw e;}
    }
  };
  const origin="https://tradex.example";
  const request=(route,method="GET",body,cookie,requestOrigin=origin)=>worker.fetch(new Request(origin+route,{
    method,headers:{...(body?{"Content-Type":"application/json",Origin:requestOrigin}:{}),...(cookie?{Cookie:cookie}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  }),{DB:db});
  const cookieOf=r=>r.headers.get("set-cookie")?.split(";")[0];
  assert.equal((await request("/")).status,200);
  assert.equal((await request("/app.js")).status,200);
  assert.equal((await request("/api/health")).status,200);
  const guest=await request("/api/state"), guestCookie=cookieOf(guest);
  assert.ok(guestCookie);
  const state={watchlist:["NIFTY50"],alerts:[],notes:[],trades:[],imports:{},
    entries:{NIFTY50:[{date:"2026-12-18",open:100,high:110,low:95,close:105,volume:10}]},theme:"light"};
  assert.equal((await request("/api/state","PUT",state,guestCookie,"https://other.example")).status,403);
  assert.equal((await request("/api/state","PUT",state,guestCookie)).status,200);
  assert.deepEqual((await (await request("/api/state","GET",null,guestCookie)).json()).state,state);
  const credentials={email:"worker@example.com",password:"long-worker-password",workspace:state};
  const registered=await request("/api/auth/register","POST",credentials,guestCookie);
  assert.equal(registered.status,200);
  const accountCookie=cookieOf(registered);
  assert.equal((await (await request("/api/auth/me","GET",null,accountCookie)).json()).identity.email,credentials.email);
  assert.deepEqual((await (await request("/api/state","GET",null,accountCookie)).json()).state,state);
  assert.equal((await request("/api/auth/logout","POST",{},accountCookie)).status,200);
  assert.equal((await (await request("/api/auth/me","GET",null,accountCookie)).json()).identity,null);
  assert.equal((await request("/api/auth/login","POST",credentials)).status,200);
  assert.equal((await request("/api/auth/login","POST",{...credentials,password:"wrong-password-123"})).status,400);
});
