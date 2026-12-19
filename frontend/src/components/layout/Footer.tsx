import { Link } from "react-router-dom";
import { Brand } from "./Navbar";

export function Footer() {
  return <footer className="site-footer"><div className="footer-inner">
    <Brand /><p>Data may be delayed. For educational purposes only. Not financial advice.</p>
    <nav aria-label="Footer"><Link to="/about">About</Link> <Link to="/contact">Contact</Link> <Link to="/privacy">Privacy</Link> <Link to="/terms">Terms</Link> <Link to="/disclaimer">Disclaimer</Link></nav>
    <span className="footer-meta">TRADEX RESEARCH / {new Date().getFullYear()}</span>
  </div></footer>;
}

