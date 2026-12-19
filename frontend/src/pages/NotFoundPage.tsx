import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <section className="not-found page-wrap">
      <div className="eyebrow">ROUTE NOT FOUND</div>
      <div className="not-found__code" aria-hidden="true">404</div>
      <h1>This page is outside the terminal.</h1>
      <p>The address may have changed. Return to the overview to continue.</p>
      <Link className="button button--primary" to="/"><ArrowLeft size={17} /> Back to overview</Link>
    </section>
  );
}
