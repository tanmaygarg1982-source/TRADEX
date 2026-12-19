import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// Exercise the standalone model without needing a browser or a network feed.
function model() {
  const source=readFileSync(new URL("../script.js",import.meta.url),"utf8");
  const prefix=source.slice(0,source.indexOf("  // Event delegation"));
  const headless=prefix.replace("    checkAlerts();\n    renderQuotes();","    return;\n    checkAlerts();\n    renderQuotes();");
  const context={localStorage:{getItem:()=>null},console};
  vm.runInNewContext(headless+"\n globalThis.model={instruments,tick,series,change,metrics,correlation};})();",context);
  return context.model;
}
function valid(b) {
  assert.ok(b.low>0&&b.low<=Math.min(b.open,b.close));
  assert.ok(b.high>=Math.max(b.open,b.close)&&b.volume>=0);
}
test("all simulated intervals share the current price and valid OHLC",()=>{
  const m=model();
  for(let i=0;i<60;i++){
    for(const x of m.instruments){
      const day=x.daily.at(-1);valid(day);
      for(const interval of ["1m","5m","15m"]){
        const bar=m.series(x,interval).at(-1);valid(bar);assert.equal(bar.close,day.close);
      }
      assert.ok(Number.isFinite(m.change(x)));
    }
    m.tick();
  }
});
test("historical aggregation and indicators remain finite",()=>{
  const m=model();
  for(const x of m.instruments){
    for(const frame of ["1D","1W","1M","1Y"]){
      const bars=m.series(x,frame);assert.ok(bars.length>=60);bars.forEach(valid);
      assert.equal(bars.at(-1).close,x.daily.at(-1).close);
    }
    for(const value of Object.values(m.metrics(x.daily.slice(-100))))assert.ok(Number.isFinite(value));
  }
  assert.equal(m.correlation([1,2,3],[1,2,3]),1);
});
test("standalone markup has unique IDs and styled classes",()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const css=readFileSync(new URL("../style.css",import.meta.url),"utf8");
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length,"duplicate IDs");
  const classes=new Set([...html.matchAll(/\bclass="([^"]+)"/g)].flatMap(m=>m[1].split(/\s+/)));
  const missing=[...classes].filter(c=>!new RegExp("\\."+c+"(?![\\w-])").test(css));
  assert.deepEqual(missing,[],"classes without CSS rules");
  const script=readFileSync(new URL("../script.js",import.meta.url),"utf8");
  const available=new Set([...ids,...[...script.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])]);
  const requested=[...script.matchAll(/\$\("([\w-]+)"\)/g)].map(m=>m[1]);
  assert.deepEqual([...new Set(requested.filter(id=>!available.has(id)))],[],"missing DOM IDs");
});
test("standalone HTML tags are balanced",()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const voids=new Set(["area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"]);
  const stack=[];
  for(const m of html.matchAll(/<(\/?)([a-z][\w-]*)\b[^>]*>/gi)){
    const [,close,name]=m,tag=name.toLowerCase();
    if(close)assert.equal(stack.pop(),tag,"mismatched closing "+tag);
    else if(!voids.has(tag)&&!m[0].endsWith("/>"))stack.push(tag);
  }
  assert.deepEqual(stack,[]);
});
