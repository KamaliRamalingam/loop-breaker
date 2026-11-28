import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { C, seeded } from "../sim/constants";
import { CABLE_START_Z, RALLY_ZONES, rallySignal, SUSPECT_Z } from "../sim/rally";
import type { Game } from "../sim/sim";
import { Humanoid, animateRun, type HumanoidRig } from "./Humanoid";
import { useRallyPalette, type RallyPalette } from "./palette";
import { bannerTexture } from "./textures";

type Props = { game: Game; p: RallyPalette };
function Box({ pos, size, color, glow = false }: { pos: [number, number, number]; size: [number, number, number]; color: string; glow?: boolean }) {
  return <mesh position={pos} castShadow receiveShadow><boxGeometry args={size} /><meshStandardMaterial color={color} roughness={0.75} emissive={color} emissiveIntensity={glow ? 0.7 : 0} /></mesh>;
}
function Sign({ text, pos, width = 8, p, color }: { text: string; pos: [number, number, number]; width?: number; p: RallyPalette; color?: string }) {
  const texture = useMemo(() => bannerTexture(text, color ?? p.teal, p.white), [text, color, p]);
  useEffect(() => () => texture.dispose(), [texture]);
  return <mesh position={pos} rotation-y={Math.PI}><planeGeometry args={[width, width / 4]} /><meshBasicMaterial map={texture} side={THREE.DoubleSide} toneMapped={false} /></mesh>;
}
function Truss({ x, z, height = 8, p }: { x: number; z: number; height?: number; p: RallyPalette }) {
  return <group position={[x, 0, z]}>
    {[-0.25, 0.25].map((dx) => <Box key={dx} pos={[dx, height / 2, 0]} size={[0.1, height, 0.15]} color={p.metal} />)}
    {Array.from({ length: Math.ceil(height) }, (_, i) => <mesh key={i} position={[0, i + 0.5, 0]} rotation-z={i % 2 ? -0.5 : 0.5}><boxGeometry args={[0.08, 1.12, 0.1]} /><meshStandardMaterial color={p.metal} metalness={0.7} /></mesh>)}
  </group>;
}
function Barrier({ x, z, p }: { x: number; z: number; p: RallyPalette }) {
  return <group position={[x, 0, z]}>
    {[0.2, 1.1].map((y) => <Box key={y} pos={[0, y, 0]} size={[0.1, 0.1, 4.8]} color={p.metal} />)}
    {[-2, -1, 0, 1, 2].map((offset) => <Box key={offset} pos={[0, 0.65, offset]} size={[0.09, 1.3, 0.09]} color={p.metal} />)}
    <Box pos={[0, 0.6, 0]} size={[0.12, 0.7, 2.5]} color={z < 155 ? p.red : p.teal} />
    <Box pos={[0, 0.05, 0]} size={[0.8, 0.1, 0.6]} color={p.dark} />
  </group>;
}
function Crowd({ game, p }: Props) {
  const bodies = useRef<THREE.InstancedMesh>(null), heads = useRef<THREE.InstancedMesh>(null), arms = useRef<THREE.InstancedMesh>(null), legs = useRef<THREE.InstancedMesh>(null);
  const count = 440;
  const data = useMemo(() => {
    const rand = seeded(8214);
    return Array.from({ length: count }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (5.5 + rand() * 8), z: -12 + rand() * 420, phase: rand() * 6.3, scale: 0.8 + rand() * 0.3 }));
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const colors = [p.red, p.white, p.teal, p.gold, p.blue, p.pink];
    data.forEach((_, i) => { bodies.current?.setColorAt(i, new THREE.Color(colors[i % colors.length] ?? p.white)); heads.current?.setColorAt(i, new THREE.Color(p.skin)); });
    if (bodies.current?.instanceColor) bodies.current.instanceColor.needsUpdate = true;
    if (heads.current?.instanceColor) heads.current.instanceColor.needsUpdate = true;
  }, [data, p]);
  useFrame(() => {
    const t = game.tutorial ? game.player.z / C.RUN : game.t;
    data.forEach((d, i) => {
      const sway = Math.sin(t * 2.3 + d.phase), hop = Math.max(0, Math.sin(t * 3 + d.phase)) * 0.08;
      dummy.scale.setScalar(d.scale); dummy.rotation.set(0, 0, sway * 0.04); dummy.position.set(d.x, 1.05 + hop, d.z); dummy.updateMatrix(); bodies.current?.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 1.72 + hop; dummy.updateMatrix(); heads.current?.setMatrixAt(i, dummy.matrix);
      for (let j = 0; j < 2; j++) {
        dummy.position.set(d.x + (j ? 0.3 : -0.3), 1.37 + hop, d.z); dummy.rotation.z = (j ? 1 : -1) * (0.8 + sway * 0.65); dummy.updateMatrix(); arms.current?.setMatrixAt(i * 2 + j, dummy.matrix);
        dummy.position.set(d.x + (j ? 0.12 : -0.12), 0.38 + hop, d.z); dummy.rotation.z = 0; dummy.updateMatrix(); legs.current?.setMatrixAt(i * 2 + j, dummy.matrix);
      }
    });
    for (const ref of [bodies, heads, arms, legs]) if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
  });
  return <>
    <instancedMesh ref={bodies} args={[undefined, undefined, count]}><capsuleGeometry args={[0.23, 0.45, 3, 6]} /><meshStandardMaterial roughness={0.9} /></instancedMesh>
    <instancedMesh ref={heads} args={[undefined, undefined, count]}><sphereGeometry args={[0.2, 8, 6]} /><meshStandardMaterial /></instancedMesh>
    <instancedMesh ref={arms} args={[undefined, undefined, count * 2]}><capsuleGeometry args={[0.07, 0.48, 3, 6]} /><meshStandardMaterial color={p.skin} /></instancedMesh>
    <instancedMesh ref={legs} args={[undefined, undefined, count * 2]}><capsuleGeometry args={[0.09, 0.55, 3, 6]} /><meshStandardMaterial color={p.dark} /></instancedMesh>
  </>;
}
function Flags({ game, p }: Props) {
  const flags = useRef<THREE.Group>(null);
  const locations = useMemo(() => Array.from({ length: 30 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * 5, z: i * 13.5 })), []);
  useFrame(() => { flags.current?.children.forEach((f, i) => { f.rotation.y = Math.sin(game.t * 2.4 + i) * 0.3; f.rotation.z = Math.sin(game.t * 3 + i) * 0.05; }); });
  return <>
    {locations.map((l, i) => <Box key={i} pos={[l.x, 2.5, l.z]} size={[0.06, 5, 0.06]} color={p.metal} />)}
    <group ref={flags}>{locations.map((l, i) => <group key={i} position={[l.x, 4.5, l.z]}>
      <Box pos={[0.55, 0, 0]} size={[1.1, 0.7, 0.025]} color={i % 2 ? p.teal : p.red} />
      <mesh position={[0.55, 0, -0.02]} rotation-y={Math.PI}><circleGeometry args={[0.16, 5]} /><meshBasicMaterial color={p.white} side={THREE.DoubleSide} /></mesh>
    </group>)}</group>
  </>;
}
function Vendor({ x, z, p }: { x: number; z: number; p: RallyPalette }) {
  return <group position={[x, 0, z]}>
    <Box pos={[0, 0.75, 0]} size={[2.6, 1.5, 1.7]} color={p.teal} />
    <Box pos={[0, 2.5, 0]} size={[3.2, 0.2, 2.4]} color={p.red} />
    {[-1.2, 1.2].map((dx) => <Box key={dx} pos={[dx, 1.5, 0]} size={[0.06, 3, 0.06]} color={p.metal} />)}
    <Sign text="TEA & WATER" pos={[0, 2, -0.9]} width={2.5} p={p} />
    {[-0.8, 0, 0.8].map((dx) => <mesh key={dx} position={[dx, 1.6, 0]}><cylinderGeometry args={[0.18, 0.18, 0.3, 8]} /><meshStandardMaterial color={p.gold} /></mesh>)}
  </group>;
}
function Patrol({ x, z, game, p }: Props & { x: number; z: number }) {
  const rig = useRef<HumanoidRig>(null);
  useFrame(() => { const r = rig.current; if (r?.root) { r.root.position.z = Math.sin(game.t * 0.65 + z) * 3; r.root.rotation.y = Math.cos(game.t * 0.65 + z) > 0 ? 0 : Math.PI; animateRun(r, game.t * 6, 0.35); } });
  return <group position={[x, 0, z]}><Humanoid ref={rig} police shirt={p.earth} pants={p.earth} skin={p.skin} hair={p.dark} /></group>;
}
function CameraRig({ x, z, p }: { x: number; z: number; p: RallyPalette }) {
  return <group position={[x, 0, z]} rotation-y={x > 0 ? -0.5 : 0.5}>
    <Humanoid shirt={p.blue} pants={p.dark} skin={p.skin} hair={p.dark} />
    <group position={[0.7, 0, 0]}>
      {[-0.28, 0, 0.28].map((dx, i) => <mesh key={i} position={[dx, 0.8, i === 1 ? 0.25 : -0.15]} rotation-z={dx * 0.5}><boxGeometry args={[0.05, 1.6, 0.05]} /><meshStandardMaterial color={p.metal} /></mesh>)}
      <Box pos={[0, 1.65, 0]} size={[0.55, 0.35, 0.7]} color={p.dark} />
      <mesh position={[0, 1.65, -0.43]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.16, 0.16, 0.18, 12]} /><meshStandardMaterial color={p.blue} metalness={0.6} /></mesh>
    </group>
  </group>;
}
function Speaker({ x, z, p }: { x: number; z: number; p: RallyPalette }) {
  return <group position={[x, 0, z]}>
    <Box pos={[0, 2.2, 0]} size={[1.7, 4.4, 1.3]} color={p.dark} />
    {[0.75, 2.1, 3.45].map((y) => <mesh key={y} position={[0, y, -0.66]} rotation-y={Math.PI}><circleGeometry args={[0.56, 16]} /><meshStandardMaterial color={p.metal} /></mesh>)}
  </group>;
}
function Stage({ game, p }: Props) {
  const lamps = useRef<THREE.Group>(null), light = useRef<THREE.PointLight>(null), beams = useRef<THREE.Group>(null);
  useFrame(() => {
    const flashing = rallySignal(game.t), incident = game.t >= 16;
    if (light.current) { light.current.intensity = flashing ? 250 : incident ? 130 : 85; light.current.color.set(flashing ? p.white : incident ? p.red : p.gold); }
    lamps.current?.children.forEach((child) => { const mat = (child as THREE.Mesh).material; if (mat instanceof THREE.MeshStandardMaterial) { mat.emissiveIntensity = flashing ? 5 : incident ? 2.5 : 1; mat.color.set(flashing ? p.white : incident ? p.red : p.gold); } });
    beams.current?.children.forEach((child, i) => { child.rotation.z = Math.sin(game.t * 0.6 + i) * 0.5; });
  });
  return <group position={[0, 0, C.STAGE_Z]}>
    <Box pos={[0, 0.65, 8]} size={[24, 1.3, 15]} color={p.dark} />
    <Box pos={[0, 7, 15]} size={[23, 12, 0.5]} color={p.red} />
    <Sign text="LOOP BREAKER" pos={[0, 10, 14.7]} width={18} p={p} color={p.red} />
    <Sign text="PEOPLE'S RALLY" pos={[0, 6.5, 14.6]} width={13} p={p} />
    {[-11, 11].map((x) => <Truss key={x} x={x} z={4} height={14} p={p} />)}
    <Box pos={[0, 14, 4]} size={[23, 0.4, 0.4]} color={p.metal} />
    {[-9, 9].map((x) => <Speaker key={x} x={x} z={1} p={p} />)}
    <Box pos={[0, 2, 11]} size={[1.4, 1.4, 0.8]} color={p.teal} />
    <group ref={lamps}>{[-8, -4, 0, 4, 8].map((x) => <Box key={x} pos={[x, 13.5, 4]} size={[0.7, 0.5, 0.7]} color={p.gold} glow />)}</group>
    <group ref={beams}>{[-8, -4, 4, 8].map((x) => <group key={x} position={[x, 13.2, 4]}><mesh position={[0, -6, 0]}><coneGeometry args={[2, 12, 12, 1, true]} /><meshBasicMaterial color={p.white} transparent opacity={0.06} depthWrite={false} side={THREE.DoubleSide} /></mesh></group>)}</group>
    <pointLight ref={light} position={[0, 8, 0]} color={p.gold} intensity={85} distance={90} />
  </group>;
}
function Cable({ game, p }: Props) {
  const material = useRef<THREE.MeshStandardMaterial>(null);
  const geometry = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.6, 0.12, CABLE_START_Z), new THREE.Vector3(4.4, 0.12, 275), new THREE.Vector3(4.7, 0.12, 310), new THREE.Vector3(4.4, 0.12, 360), new THREE.Vector3(4.5, 0.15, 390), new THREE.Vector3(1.2, 0.2, 401),
  ]), 50, 0.09, 6, false), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => { if (material.current) material.current.emissiveIntensity = game.t >= 12 ? 1.8 : 0.4; });
  return <mesh geometry={geometry}><meshStandardMaterial ref={material} color={p.pink} emissive={p.pink} emissiveIntensity={0.4} /></mesh>;
}
function RallyStructures({ game, p }: Props) {
  const suspect = useRef<THREE.Group>(null);
  useFrame(() => { if (suspect.current) { suspect.current.rotation.y = game.t >= 8 ? 0.7 : Math.PI; suspect.current.position.x = 5.7 + (game.t >= 8 ? Math.min(1, (game.t - 8) * 0.5) : 0); } });
  return <>
    {/* Entrance plaza: open arch, campaign rosettes, check-in booths. */}
    {[-5, 5].map((x) => <group key={x}><Box pos={[x, 3.6, 12]} size={[1.4, 7.2, 1.2]} color={p.red} /><Truss x={x} z={12.7} height={8} p={p} /></group>)}
    <Box pos={[0, 7.8, 12]} size={[11.5, 1.9, 1.3]} color={p.teal} />
    <Sign text="PEOPLE'S RALLY" pos={[0, 7.8, 11.3]} width={10} p={p} />
    {[-8, 8].map((x) => <group key={x}><Box pos={[x, 1.1, 36]} size={[3, 2.2, 4]} color={p.white} /><Box pos={[x, 2.4, 36]} size={[3.6, 0.35, 4.6]} color={p.red} /><Sign text="WELCOME" pos={[x, 1.7, 33.9]} width={2.6} p={p} /></group>)}
    {/* Crowd checkpoint: staggered vendor side-streets and canvas shelter. */}
    {[78, 108, 140].map((z, i) => <Vendor key={z} x={i % 2 ? -7.5 : 7.5} z={z} p={p} />)}
    <Sign text="CROWD CHECKPOINT" pos={[0, 7, 72]} width={9} p={p} color={p.red} />
    {[-6, 6].map((x) => <Truss key={x} x={x} z={72} p={p} />)}
    <Box pos={[0, 7.6, 72]} size={[12.5, 0.12, 6]} color={p.white} />
    {/* Media compound, cameras, generator and parked security van. */}
    <Sign text="MEDIA & SECURITY" pos={[0, 7, 160]} width={9} p={p} />
    {[-6, 6].map((x) => <Truss key={x} x={x} z={160} p={p} />)}
    {[183, 216, 250].map((z, i) => <CameraRig key={z} x={i % 2 ? -6 : 6} z={z} p={p} />)}
    <group position={[-8, 0, 220]}><Box pos={[0, 1.25, 0]} size={[3.3, 2.2, 6]} color={p.white} /><Box pos={[0, 1.7, -3.1]} size={[2.8, 0.7, 0.1]} color={p.blue} /><Box pos={[0, 2.5, -1]} size={[1.5, 0.2, 0.5]} color={p.red} glow /><Sign text="SECURITY" pos={[0, 1.1, -3.12]} width={2.7} p={p} />{[-1.6, 1.6].flatMap((x) => [-2, 2].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.45, z]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.45, 0.45, 0.22, 12]} /><meshStandardMaterial color={p.dark} /></mesh>))}</group>
    <Box pos={[6.5, 0.7, 250]} size={[2.2, 1.4, 2.2]} color={p.dark} /><Sign text="LIGHTS / CABLE" pos={[6.5, 1.7, 248.8]} width={3} p={p} color={p.pink} />
    <group ref={suspect} position={[5.7, 0, SUSPECT_Z]}><Humanoid shirt={p.dark} pants={p.dark} skin={p.skin} hair={p.dark} /><Box pos={[0, 2, 0.08]} size={[0.5, 0.12, 0.5]} color={p.dark} /></group>
    {/* Stage approach: tall speaker arrays, gantries and overhead service cables. */}
    <Sign text="STAGE ACCESS" pos={[0, 8, 278]} width={9} p={p} color={p.red} />
    {[278, 326, 363].map((z) => <group key={z}>{[-5.5, 5.5].map((x) => <Truss key={x} x={x} z={z} height={10} p={p} />)}<Box pos={[0, 10, z]} size={[11.5, 0.22, 0.22]} color={p.metal} />{[-4, 4].map((x) => <Box key={x} pos={[x, 9.5, z]} size={[0.6, 0.5, 0.7]} color={p.gold} glow />)}</group>)}
    {[-6, 6].flatMap((x) => [290, 345].map((z) => <Speaker key={`${x}-${z}`} x={x} z={z} p={p} />))}
    <Box pos={[4.8, 5.7, 337]} size={[0.07, 0.07, 100]} color={p.dark} />
    {/* Final service courtyard: electrical cabinets are beside the actual interactive control. */}
    <Sign text="EMERGENCY CONTROL" pos={[0, 5.5, 395]} width={7} p={p} />
    {[-5, 5].map((x) => <group key={x}><Box pos={[x, 1.2, 391]} size={[1.5, 2.4, 0.8]} color={p.metal} /><Sign text={x < 0 ? "MAIN POWER" : "ALARM"} pos={[x, 1.8, 390.55]} width={1.4} p={p} /><Box pos={[x, 1, 390.55]} size={[0.6, 0.3, 0.03]} color={x < 0 ? p.teal : p.red} glow /></group>)}
    <Cable game={game} p={p} />
    {[24, 89, 147, 206, 260, 330, 385].map((z, i) => <Patrol key={z} x={i % 2 ? -5.3 : 5.3} z={z} game={game} p={p} />)}
  </>;
}
export function World({ game }: { game: Game }) {
  const p = useRallyPalette();
  const floors = [p["entrance-floor"], p["crowd-floor"], p["media-floor"], p["stage-floor"], p["control-floor"]];
  return <>
    <color attach="background" args={[p.sky]} /><fog attach="fog" args={[p.fog, 180, 510]} />
    <hemisphereLight args={[p.white, p.earth, 2]} /><ambientLight intensity={0.35} color={p.white} />
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.03, 200]} receiveShadow><planeGeometry args={[130, 510]} /><meshStandardMaterial color={p.earth} roughness={1} /></mesh>
    {RALLY_ZONES.map((zone, i) => <group key={zone.name} name={zone.name}>
      <Box pos={[0, -0.08, (zone.start + zone.end) / 2]} size={[8.2, 0.15, zone.end - zone.start]} color={floors[i] ?? p.metal} />
      {Array.from({ length: Math.floor((zone.end - zone.start) / 5) }, (_, j) => <Box key={j} pos={[0, 0.004, zone.start + j * 5]} size={[8.1, 0.006, 0.035]} color={p.metal} />)}
      {[-1, 1].map((side) => <Box key={side} pos={[side * (i === 1 ? 8 : 6.5), -0.02, (zone.start + zone.end) / 2]} size={[4, 0.04, zone.end - zone.start]} color={i % 2 ? p.earth : p.metal} />)}
      {[-2.2, 0, 2.2].map((x) => <group key={x} position={[x, 0.014, zone.start + 8]}><mesh rotation={[-Math.PI / 2, 0, Math.PI]}><coneGeometry args={[0.35, 0.9, 3]} /><meshStandardMaterial color={p.gold} /></mesh></group>)}
    </group>)}
    {Array.from({ length: 62 }, (_, i) => <Barrier key={i} x={i % 2 ? -4.4 : 4.4} z={-10 + Math.floor(i / 2) * 13.5} p={p} />)}
    <Crowd game={game} p={p} /><Flags game={game} p={p} /><RallyStructures game={game} p={p} /><Stage game={game} p={p} />
    {/* Low-cost dust specks stay above sight lines and replay with the clock. */}
    <Dust game={game} p={p} />
  </>;
}
function Dust({ game, p }: Props) {
  const ref = useRef<THREE.Points>(null);
  const pos = useMemo(() => { const rand = seeded(432); return new Float32Array(Array.from({ length: 100 * 3 }, (_, i) => i % 3 === 0 ? (rand() - 0.5) * 20 : i % 3 === 1 ? 5 + rand() * 6 : rand() * 410)); }, []);
  useFrame(() => { if (ref.current) ref.current.position.y = Math.sin(game.t * 0.4) * 0.4; });
  return <points ref={ref}><bufferGeometry><bufferAttribute attach="attributes-position" args={[pos, 3]} /></bufferGeometry><pointsMaterial color={p.white} size={0.045} transparent opacity={0.3} depthWrite={false} /></points>;
}
