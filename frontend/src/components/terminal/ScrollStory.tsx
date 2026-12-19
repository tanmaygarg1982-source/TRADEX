import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { Activity, BarChart3, BrainCircuit, Radio } from "lucide-react";
import { useUiStore } from "../../stores/uiStore";

gsap.registerPlugin(ScrollTrigger);
const steps = [
  { icon: Radio, name: "Data", text: "Collect market observations and identify their source." },
  { icon: BarChart3, name: "Indicators", text: "Turn price and volume into technical features." },
  { icon: BrainCircuit, name: "AI model", text: "Evaluate an LSTM and direction classifier on held-out sessions." },
  { icon: Activity, name: "Signal", text: "Review probabilities, uncertainty and baseline performance." },
];
export function ScrollStory() {
  const root = useRef<HTMLElement>(null);
  const reduced = useUiStore((s) => s.reducedEffects);
  useEffect(() => {
    if (reduced || window.matchMedia("(prefers-reduced-motion: reduce)").matches || window.innerWidth < 760) return;
    const lenis = new Lenis({ duration: .9, smoothWheel: true });
    let frame = 0;
    const tick = (time: number) => { lenis.raf(time); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    lenis.on("scroll", ScrollTrigger.update);
    const ctx = gsap.context(() => {
      gsap.fromTo(".story-progress", { scaleX: 0 }, { scaleX: 1, ease: "none",
        scrollTrigger: { trigger: root.current, start: "top 75%", end: "bottom 30%", scrub: true } });
      gsap.utils.toArray<HTMLElement>(".story-step").forEach((el) => {
        gsap.fromTo(el, { opacity: .45, y: 14 }, { opacity: 1, y: 0, ease: "none",
          scrollTrigger: { trigger: el, start: "top 90%", end: "top 60%", scrub: true } });
      });
    }, root);
    return () => { cancelAnimationFrame(frame); lenis.destroy(); ctx.revert(); };
  }, [reduced]);
  return <section className="story-section" ref={root}>
    <div className="story-sticky">
    <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" />RESEARCH WORKFLOW</div>
      <h2>From data to insight</h2></div></div>
    <div className="story-progress" />
    <div className="story-grid">{steps.map(({ icon: Icon, name, text }, i) => <article className="terminal-panel story-step" key={name}>
      <span className="step-number">0{i+1}</span><Icon size={26} /><h3>{name}</h3><p>{text}</p>
    </article>)}</div>
    </div>
  </section>;
}

