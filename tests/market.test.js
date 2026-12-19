import test from "node:test";
import assert from "node:assert/strict";
import {instruments,demoDaily,demoIntraday,indicators,forecast,parseCsv} from "../market.js";

test("sample series are deterministic and have consistent OHLCV",()=>{
  for(const {symbol,price} of instruments){
    const daily=demoDaily(symbol), intraday=demoIntraday(symbol);
    assert.equal(daily.length,300);
    assert.equal(intraday.length,75);
    assert.deepEqual(daily,demoDaily(symbol));
    for(const bar of [...daily,...intraday]){
      assert.ok(bar.low>0&&bar.low<=Math.min(bar.open,bar.close));
      assert.ok(bar.high>=Math.max(bar.open,bar.close)&&bar.volume>=0);
    }
    assert.equal(daily.at(-1).close,price);
    assert.equal(daily.at(-1).open,intraday[0].open);
    assert.equal(daily.at(-1).high,Math.max(...intraday.map(b=>b.high)));
    assert.equal(daily.at(-1).low,Math.min(...intraday.map(b=>b.low)));
  }
});

test("indicators and walk-forward forecasts are finite",()=>{
  for(const {symbol} of instruments){
    const bars=demoDaily(symbol), metrics=indicators(bars), f=forecast(bars);
    assert.ok(Object.values(metrics).every(Number.isFinite));
    assert.ok(Object.values(f).every(Number.isFinite));
    assert.ok(metrics.rsi>=0&&metrics.rsi<=100);
    assert.ok(f.low<=f.target&&f.target<=f.high&&f.bull>=0&&f.bull<=100);
    assert.ok(f.tests>0&&f.accuracy>=0&&f.accuracy<=100);
  }
  assert.equal(forecast([]),null);
});

test("CSV validation rejects invalid and duplicate rows",()=>{
  const header="date,open,high,low,close,volume";
  const rows=Array.from({length:65},(_,i)=>{
    const date=new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10);
    return [date,100,105,95,102,1000].join(",");
  });
  assert.equal(parseCsv([header,...rows].join("\n")).length,65);
  assert.throws(()=>parseCsv([header,...rows.slice(1)].join("\n")));
  assert.throws(()=>parseCsv([header,rows[0],...rows.slice(0,-1)].join("\n")),/Duplicate/);
  assert.throws(()=>parseCsv([header,rows[0].replace(",105,",",90,"),...rows.slice(1)].join("\n")),/Invalid/);
});
