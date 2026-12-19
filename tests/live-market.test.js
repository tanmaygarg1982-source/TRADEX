import test from "node:test";
import assert from "node:assert/strict";
import {parseCoinbaseCandles,getCryptoQuote,getCryptoSeries} from "../live-market.js";
import {validState} from "../state.js";

test("public candles are sorted, deduplicated and validated",()=>{
  const rows=[[1704067200,90,110,100,105,20],[1704153600,95,115,105,110,30],
    [1704067200,90,110,100,105,20],[1704240000,200,100,100,110,4]];
  const parsed=parseCoinbaseCandles(rows);
  assert.equal(parsed.length,2);
  assert.equal(parsed[0].date,"2024-01-01T00:00:00");
  assert.equal(parsed[1].close,110);
});
test("live series combines provider candles and quote without synthetic values",async()=>{
  const fetcher=async url=>{
    const body=url.endsWith("/ticker")?{price:"105",time:"2024-01-02T12:00:00Z"}:
      url.endsWith("/stats")?{open:"100",high:"110",low:"90",volume:"42"}:
      [[1704153600,95,110,100,104,12],[1704067200,90,108,98,100,20]];
    return {ok:true,json:async()=>body};
  };
  const quote=await getCryptoQuote("BTC-USD",fetcher);
  assert.equal(quote.price,105);assert.equal(quote.changePct,5.000000000000004);
  const series=await getCryptoSeries("BTC-USD","1D",fetcher);
  assert.equal(series.daily.at(-1).close,105);
  assert.equal(series.intraday.length,2);
  await assert.rejects(()=>getCryptoQuote("INVALID",fetcher));
});
test("daily observations and new themes survive validation",()=>{
  const row={date:"2026-12-18",open:100,high:110,low:95,close:105,volume:10};
  const s=validState({watchlist:["BTC-USD"],alerts:[],notes:[],trades:[],imports:{},entries:{"BTC-USD":[row]},theme:"light"});
  assert.deepEqual(s.entries["BTC-USD"],[row]);assert.equal(s.theme,"light");
});
