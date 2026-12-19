import { useEffect, useRef } from "react";
import { useUiStore } from "../../stores/uiStore";

export function PointerGlow() {
  const element = useRef<HTMLDivElement>(null);
  const reduced = useUiStore((s) => s.reducedEffects);
  useEffect(() => {
    if (reduced || !window.matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    let frame = 0, x = 0, y = 0;
    const move = (e: PointerEvent) => {
      x = e.clientX; y = e.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        if (element.current) { element.current.style.transform = "translate(" + x + "px," + y + "px)"; element.current.style.opacity = "1"; }
        frame = 0;
      });
    };
    const leave = () => { if (element.current) element.current.style.opacity = "0"; };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(frame);
    };
  }, [reduced]);
  return reduced ? null : <div ref={element} className="pointer-glow" aria-hidden="true" />;
}
