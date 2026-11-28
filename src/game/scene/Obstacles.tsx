import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type * as THREE from "three";
import { isMoving, type Obstacle } from "../sim/obstacles";
import { Humanoid, animateRun, type HumanoidRig } from "./Humanoid";

function Barricade() {
  return (<>
    <mesh position={[0, 0.45, 0]} castShadow><boxGeometry args={[1.9, 0.5, 0.3]} /><meshStandardMaterial color="#ffcc00" roughness={0.5} /></mesh>
    {[-0.6, 0, 0.6].map((x) => <mesh key={x} position={[x, 0.45, 0.16]}><boxGeometry args={[0.25, 0.5, 0.02]} /><meshStandardMaterial color="#111" /></mesh>)}
    {[-0.8, 0.8].map((x) => <mesh key={x} position={[x, 0.2, 0]}><boxGeometry args={[0.12, 0.4, 0.5]} /><meshStandardMaterial color="#333" /></mesh>)}
    <mesh position={[0.8, 0.8, 0]}><sphereGeometry args={[0.08, 8, 6]} /><meshBasicMaterial color="#ff8800" toneMapped={false} /></mesh>
  </>);
}
function Fence() {
  return (<>
    <mesh position={[0, 0.72, 0]} castShadow><boxGeometry args={[1.9, 0.07, 0.07]} /><meshStandardMaterial color="#b0bec5" metalness={0.8} roughness={0.3} /></mesh>
    <mesh position={[0, 0.12, 0]}><boxGeometry args={[1.9, 0.06, 0.06]} /><meshStandardMaterial color="#b0bec5" metalness={0.8} /></mesh>
    {Array.from({ length: 9 }, (_, i) => <mesh key={i} position={[-0.9 + i * 0.225, 0.42, 0]}><boxGeometry args={[0.03, 0.6, 0.03]} /><meshStandardMaterial color="#cfd8dc" metalness={0.8} /></mesh>)}
    {[-0.9, 0.9].map((x) => <mesh key={x} position={[x, 0.03, 0]}><boxGeometry args={[0.1, 0.06, 0.7]} /><meshStandardMaterial color="#78909c" /></mesh>)}
    <mesh position={[0, 0.45, 0.04]}><planeGeometry args={[1.2, 0.25]} /><meshBasicMaterial color="#1e88e5" toneMapped={false} /></mesh>
  </>);
}
function Beam() {
  return (<>
    {[-0.95, 0.95].map((x) => <mesh key={x} position={[x, 1.1, 0]} castShadow><cylinderGeometry args={[0.07, 0.07, 2.2, 8]} /><meshStandardMaterial color="#ddd" metalness={0.6} /></mesh>)}
    <mesh position={[0, 1.75, 0]} castShadow><boxGeometry args={[2, 0.9, 0.1]} /><meshStandardMaterial color="#e91e63" emissive="#e91e63" emissiveIntensity={0.35} /></mesh>
    <mesh position={[0, 1.75, -0.06]}><planeGeometry args={[1.6, 0.25]} /><meshBasicMaterial color="#fff59d" toneMapped={false} side={2} /></mesh>
  </>);
}
function Roadblock() {
  return (<>
    <mesh position={[0, 0.55, 0]} castShadow><boxGeometry args={[1.9, 1.1, 0.6]} /><meshStandardMaterial color="#e0e0e0" roughness={0.9} /></mesh>
    {[-0.6, 0, 0.6].map((x) => <mesh key={x} position={[x, 0.55, -0.31]} rotation-z={0.6}><boxGeometry args={[0.22, 1.3, 0.02]} /><meshStandardMaterial color="#e53935" /></mesh>)}
    <mesh position={[0, 1.4, 0]}><coneGeometry args={[0.22, 0.6, 12]} /><meshStandardMaterial color="#ff6d00" emissive="#ff3d00" emissiveIntensity={0.5} /></mesh>
  </>);
}
function Checkpoint() {
  return (<>
    <mesh position={[0.7, 1.1, 0]} castShadow><boxGeometry args={[0.6, 2.2, 0.8]} /><meshStandardMaterial color="#1565c0" /></mesh>
    <mesh position={[0.7, 1.5, -0.41]}><planeGeometry args={[0.45, 0.4]} /><meshBasicMaterial color="#bbdefb" toneMapped={false} side={2} /></mesh>
    <mesh position={[-0.2, 1.0, 0]}><boxGeometry args={[1.6, 0.12, 0.12]} /><meshStandardMaterial color="#ffffff" emissive="#ff1744" emissiveIntensity={0.6} /></mesh>
    <mesh position={[-0.6, 0.5, 0]}><boxGeometry args={[0.9, 1.0, 0.3]} /><meshStandardMaterial color="#455a64" /></mesh>
    <mesh position={[0.7, 2.35, 0]}><sphereGeometry args={[0.12, 8, 6]} /><meshBasicMaterial color="#ff1744" toneMapped={false} /></mesh>
  </>);
}
function Cart() {
  return (<>
    <mesh position={[0, 0.9, 0]} castShadow><boxGeometry args={[1.4, 1.5, 0.9]} /><meshStandardMaterial color="#212121" roughness={0.4} /></mesh>
    {[0.55, 1.2].map((y) => <mesh key={y} position={[0, y, -0.46]}><circleGeometry args={[0.28, 16]} /><meshStandardMaterial color="#616161" side={2} /></mesh>)}
    <mesh position={[0, 1.75, 0]}><boxGeometry args={[1.5, 0.12, 1]} /><meshBasicMaterial color="#00e5ff" toneMapped={false} /></mesh>
    {[-0.55, 0.55].map((x) => <mesh key={x} position={[x, 0.12, 0]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.12, 0.12, 0.12, 10]} /><meshStandardMaterial color="#111" /></mesh>)}
  </>);
}

export function Obstacles({ obstacles, loopId }: { obstacles: Obstacle[]; loopId: number }) {
  const groups = useRef<(THREE.Group | null)[]>([]);
  const rigs = useRef<(HumanoidRig | null)[]>([]);
  const list = useMemo(() => obstacles, [obstacles, loopId]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame(({ clock }) => {
    list.forEach((o, i) => {
      if (!isMoving(o.type)) return;
      const g = groups.current[i]; if (g) g.position.x = o.x;
      const r = rigs.current[i]; if (r) animateRun(r, clock.elapsedTime * 7, 0.6);
    });
  });
  return (<>
    {list.map((o, i) => (
      <group key={`${loopId}-${i}`} ref={(el) => { groups.current[i] = el; }} position={[o.x, 0, o.z]}>
        {o.type === "low" && <Barricade />}
        {o.type === "fence" && <Fence />}
        {o.type === "high" && <Beam />}
        {o.type === "block" && <Roadblock />}
        {o.type === "checkpoint" && <Checkpoint />}
        {o.type === "cart" && <Cart />}
        {o.type === "patrol" && (
          <group rotation-y={Math.PI / 2} scale={1.05}>
            <Humanoid ref={(el) => { rigs.current[i] = el; }} shirt="#1a237e" pants="#283593" skin="#8a5534" hair="#111" police />
            <mesh position={[0, 1.2, 0.45]}><boxGeometry args={[0.7, 1.0, 0.06]} /><meshStandardMaterial color="#90caf9" transparent opacity={0.6} /></mesh>
          </group>
        )}
      </group>
    ))}
  </>);
}
