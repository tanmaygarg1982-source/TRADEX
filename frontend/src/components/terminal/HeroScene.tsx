import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import * as THREE from "three";
import { useUiStore } from "../../stores/uiStore";

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
function Scene() {
  const group = useRef<THREE.Group>(null);
  const globe = useRef<THREE.Mesh>(null);
  const values = [1.2, .9, 1.6, 1.35, 2.05, 1.8, 2.45, 2.1, 2.9];
  useFrame(({ clock, pointer }) => {
    if (group.current) {
      group.current.rotation.y += ((pointer.x * .28 - .35) - group.current.rotation.y) * .035;
      group.current.rotation.x += ((pointer.y * .12 + .1) - group.current.rotation.x) * .035;
      group.current.position.y = Math.sin(clock.elapsedTime * .75) * .08;
    }
    if (globe.current) globe.current.rotation.y = clock.elapsedTime * .12;
  });
  return <group ref={group}>
    <ambientLight intensity={1.7} /><pointLight position={[3, 5, 5]} intensity={35} color="#68b6ff" />
    <pointLight position={[-4, 1, 3]} intensity={20} color="#00f5a0" />
    <mesh rotation={[-Math.PI/2, 0, 0]} position={[0, -1.65, 0]}>
      <planeGeometry args={[9, 6, 18, 12]} /><meshBasicMaterial color="#31658a" wireframe transparent opacity={.22} />
    </mesh>
    {values.map((h, i) => {
      const up = i % 4 !== 2, color = up ? "#00f5a0" : "#ff3d6e";
      const x = -3.1 + i * .65, base = -1.3 + i*.12;
      return <group key={i} position={[x, base, .7-i*.13]}>
        <mesh position={[0, h/2, 0]}><boxGeometry args={[.34, h, .34]} />
          <meshPhysicalMaterial color={color} emissive={color} emissiveIntensity={.16} transparent opacity={.82} roughness={.18} metalness={.18} /></mesh>
        <mesh position={[0, h/2, 0]}><cylinderGeometry args={[.025, .025, h+.55, 8]} /><meshBasicMaterial color={color} /></mesh>
        <mesh position={[0, -.1, 0]} rotation={[-Math.PI/2, 0, 0]}><ringGeometry args={[.19, .22, 24]} /><meshBasicMaterial color={color} transparent opacity={.55} /></mesh>
      </group>;
    })}
    <Float speed={1} rotationIntensity={0} floatIntensity={.25}>
    <mesh ref={globe} position={[1.45, 1.65, -1.3]}><sphereGeometry args={[1.12, 24, 16]} />
      <meshBasicMaterial color="#629cff" wireframe transparent opacity={.48} /></mesh>
    <mesh position={[1.45, 1.65, -1.3]} rotation={[1.1, .2, .4]}><torusGeometry args={[1.32, .012, 8, 80]} />
      <meshBasicMaterial color="#00f5a0" transparent opacity={.65} /></mesh>
    </Float>
    {Array.from({ length: 32 }, (_, i) => <mesh key={i} position={[Math.sin(i*31.7)*3.8, Math.cos(i*17.3)*2.4, -1.5-(i%4)*.3]}>
      <sphereGeometry args={[i%3 === 0 ? .025 : .012, 5, 4]} /><meshBasicMaterial color="#69baff" />
    </mesh>)}
  </group>;
}
export function SceneFallback() {
  return <div className="scene-fallback" aria-label="Illustrative market chart">
    <svg viewBox="0 0 500 260" role="img" aria-label="Rising candlesticks">
      {Array.from({ length: 12 }, (_, i) => <g key={i} transform={"translate(" + (25+i*39) + " " + (190-i*12) + ")"} fill={i%4 === 2 ? "#ff3d6e" : "#00f5a0"}>
        <rect x="-1" y="-30" width="2" height="66" /><rect x="-9" y="-19" width="18" height="40" rx="3" opacity=".8" />
      </g>)}
    </svg>
  </div>;
}
export default function HeroScene() {
  const holder = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [mobile] = useState(() => window.innerWidth < 760);
  const reduced = useUiStore((s) => s.reducedEffects);
  const [supported] = useState(() => {
    try { return !window.matchMedia("(prefers-reduced-motion: reduce)").matches && !!document.createElement("canvas").getContext("webgl2"); }
    catch { return false; }
  });
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (holder.current) observer.observe(holder.current);
    return () => observer.disconnect();
  }, []);
  return <div className="hero-scene" ref={holder} aria-hidden="true">
    {supported && !reduced ? <SceneBoundary fallback={<SceneFallback />}>
      <Canvas camera={{ position: [0, 1.4, 8.5], fov: 43 }} dpr={mobile ? 1 : [1, 1.35]} frameloop={visible ? "always" : "never"} fallback={<SceneFallback />}>
        <Scene />
      </Canvas>
    </SceneBoundary> : <SceneFallback />}
    <span className="scene-label"><i /> MARKET VISUALIZATION</span>
  </div>;
}

