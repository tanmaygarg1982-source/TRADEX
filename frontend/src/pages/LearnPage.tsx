import { useState } from "react";
import { PageHeading, Panel } from "../components/terminal/Shared";
import { detectPattern } from "../lib/patterns";

const lessons = [
  ["OHLC", "Open and close mark the first and last prices in a period. High and low mark its extremes. The candle body spans open to close and the wicks show the extremes."],
  ["Candlestick patterns", "A doji has a small body relative to its range. A hammer has a long lower wick. An engulfing body covers the previous body. Context matters and patterns can fail."],
  ["Support and resistance", "Support is an area where buying has historically appeared. Resistance is an area where selling has appeared. Both can break."],
  ["RSI", "The relative strength index compares recent gains and losses on a scale from 0 to 100. Readings above 70 or below 30 describe momentum extremes."],
  ["MACD", "MACD subtracts the slow exponential moving average from the fast one. Its signal line smooths MACD, and their difference is the histogram."],
  ["Risk management", "Position size can be estimated by dividing a chosen risk budget by the distance between entry and stop. Gaps and costs can increase realized losses."],
];
const samples = [
  { name: "Doji", o: 103, c: 103.2, h: 110, l: 97 },
  { name: "Hammer", o: 107, c: 109, h: 110, l: 94 },
  { name: "Bullish engulfing", o: 99, c: 110, h: 112, l: 97 },
  { name: "Neutral", o: 101, c: 106, h: 109, l: 98 },
];
function detect(i: number) {
  return detectPattern(samples[i], i === 2 ? { o: 107, c: 102, h: 109, l: 100 } : undefined);
}
function CandleArt({ index }: { index: number }) {
  const { o, c, h, l } = samples[index];
  const y = (v: number) => 150-(v-92)*7;
  return <svg viewBox="0 0 180 165" role="img" aria-label={samples[index].name + " candle"} className="lesson-candle">
    {[30,60,90,120,150].map((v) => <line key={v} x1="15" x2="165" y1={v} y2={v} stroke="#30435d" strokeDasharray="3 4" />)}
    {index === 2 && <g opacity=".65" fill="#ff5278" stroke="#ff5278"><line x1="50" x2="50" y1="85" y2="120" /><rect x="40" y="95" width="20" height="17" /></g>}
    <g className="candle-art-body" fill="#00c88b" stroke="#00c88b"><line x1="100" x2="100" y1={y(h)} y2={y(l)} strokeWidth="2" />
      <rect x="85" y={y(Math.max(o,c))} width="30" height={Math.max(2, Math.abs(y(o)-y(c)))} rx="3" /></g>
  </svg>;
}
export default function LearnPage() {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [pattern, setPattern] = useState(0);
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="TRADEX ACADEMY" title="Learn market analysis" description="Short lessons, illustrated patterns and an interactive knowledge check." />
    <div className="learn-layout"><Panel title="Lessons"><div className="lesson-list">{lessons.map(([name], i) =>
      <button key={name} className={index === i ? "selected" : ""} onClick={() => setIndex(i)}><span>0{i+1}</span>{name}</button>)}</div></Panel>
      <Panel title={lessons[index][0]} subtitle={"Lesson 0"+(index+1)}><p>{lessons[index][1]}</p>
        <div className="lesson-candle-row">{samples.slice(0,3).map((s, i) => <div key={s.name}><CandleArt index={i} /><small>{s.name}</small></div>)}</div>
      </Panel></div>
    <Panel title="Candlestick pattern detector" subtitle="Illustrative OHLC"><div className="two-column"><div>
      <label>Choose a sample<select value={pattern} onChange={(e) => setPattern(+e.target.value)}>{samples.map((s, i) => <option value={i} key={s.name}>{s.name}</option>)}</select></label>
      <p className="notice">Detected pattern · {detect(pattern)}</p><p className="muted small-note">Rules use candle body and wick proportions. Engulfing also uses the preceding sample candle.</p>
    </div><div><CandleArt index={pattern} /></div></div></Panel>
    <Panel title="Knowledge check"><p>Which indicator measures relative gains and losses on a 0–100 scale?</p>
      <div className="inline-actions">{["MACD", "RSI", "ATR"].map((a) => <button className={"chip " + (answer === a ? "selected" : "")} key={a} onClick={() => setAnswer(a)}>{a}</button>)}</div>
      {answer && <p className="notice" role="status">{answer === "RSI" ? "Correct. RSI measures relative momentum." : "Try again. RSI is bounded between 0 and 100."}</p>}</Panel>
  </div>;
}

