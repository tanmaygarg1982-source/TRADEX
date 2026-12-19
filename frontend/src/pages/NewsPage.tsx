import { ExternalLink } from "lucide-react";
import { useResource } from "../lib/useResource";
import { DataState, PageHeading, Panel, SourceBadge } from "../components/terminal/Shared";
interface News { title: string; link: string; published: string; source: string; sentiment: number }
export default function NewsPage() {
  const { data, loading, error, reload } = useResource<{ source: string; items: News[] }>("/news", 300000);
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="NEWS INTELLIGENCE" title="News & sentiment" description="Indian market headlines with a simple headline sentiment score.">
    <button className="chip" onClick={reload}>Refresh</button></PageHeading><DataState loading={loading} error={error} />
    {data && <><SourceBadge source={data.source} /><div className="news-grid">{data.items.map((n, i) => <Panel className="news-card" key={n.title+i}>
      <div className="quote-top"><span className="mono muted">{n.source}</span><span className={"chip " + (n.sentiment > .05 ? "positive" : n.sentiment < -.05 ? "negative" : "")}>
        {n.sentiment > .05 ? "Positive" : n.sentiment < -.05 ? "Negative" : "Neutral"} · {n.sentiment.toFixed(2)}</span></div>
      <h2>{n.title}</h2><p className="muted small-note">{n.published}</p>
      {n.link && <a className="feature-link" href={n.link} target="_blank" rel="noreferrer">Read headline <ExternalLink size={14} /></a>}
    </Panel>)}</div></>}
    <p className="small-note muted">VADER scores headline language. Sentiment does not predict price movement.</p>
  </div>;
}

