import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { audio } from "../audio/audio";
import { C, FRAG_INFO, LANES } from "../sim/constants";
import { xAt, zAt } from "../sim/route";
import { danger, step, type Game, type GameEvent } from "../sim/sim";
import { Humanoid, animateRun, type HumanoidRig } from "./Humanoid";
import { Obstacles } from "./Obstacles";
import { ModelBoundary, RunnerModel, type RunnerAnim } from "./RunnerModel";
import { useRallyPalette } from "./palette";

type Props = { game: Game; loopId: number; onEvents: (e: GameEvent[]) => void; onFrame: () => void };

const FW = 400;

export function Scene({ game, loopId, onEvents, onFrame }: Props) {
  const player = useRef<HumanoidRig>(null);
  const playerRoot = useRef<THREE.Group>(null);
  const playerBody = useRef<THREE.Group>(null);
  const anim = useRef<RunnerAnim>({ clip: "Idle", speed: 1 });
  const ghostAnim = useRef<RunnerAnim>({ clip: "Run", speed: 1.25 });
  const decoyAnim = useRef<RunnerAnim>({ clip: "Run", speed: 1.25 });
  const hitT = useRef(0);
  const dcp = useRef<HumanoidRig>(null);
  const keyRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.Group>(null);
  const palette = useRallyPalette();
  const ghostRef = useRef<THREE.Group>(null);
  const decoyRef = useRef<THREE.Group>(null);
  const ctrlRef = useRef<THREE.Group>(null);
  const ctrlMat = useRef<THREE.MeshStandardMaterial>(null);
  const ctrlLight = useRef<THREE.PointLight>(null);
  const sparkRef = useRef<THREE.Points>(null);
  const fwRef = useRef<THREE.Points>(null);
  const linesRef = useRef<THREE.Group>(null);
  const warnLight = useRef<THREE.PointLight>(null);
  const spot = useRef<THREE.DirectionalLight>(null);
  const shake = useRef(0);
  const keyBurst = useRef(0);
  const runPhase = useRef(0), dcpPhase = useRef(0), stepAcc = useRef(0);
  const { camera, scene } = useThree();

  const fw = useMemo(() => ({ pos: new Float32Array(FW * 3), vel: new Float32Array(FW * 3), col: new Float32Array(FW * 3), life: 0, next: 0 }), []);
  const sparks = useMemo(() => { const a = new Float32Array(60 * 3); for (let i = 0; i < 60; i++) { a[i * 3] = (Math.random() - 0.5) * 1.6; a[i * 3 + 1] = Math.random() * 2; a[i * 3 + 2] = (Math.random() - 0.5) * 1.6; } return a; }, []);
  const decoyTrail = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: "#ff4fd8", transparent: true, opacity: 0.9, toneMapped: false }));
    line.visible = false;
    return line;
  }, []);
  useEffect(() => { if (spot.current) scene.add(spot.current.target); }, [scene]);

  const burst = (x: number, y: number, z: number, off: number, n: number) => {
    const c = new THREE.Color().setHSL(Math.random(), 1, 0.6);
    for (let i = off; i < off + n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1), sp = 6 + Math.random() * 4;
      fw.pos.set([x, y, z], i * 3);
      fw.vel.set([Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp], i * 3);
      fw.col.set([c.r, c.g, c.b], i * 3);
    }
  };

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = game;
    step(g, dt);
    // events
    if (g.events.length) {
      const evs = g.events.splice(0);
      for (const e of evs) {
        audio.sfx(e);
        if (e === "hit" || e === "gate" || e === "capture" || e === "tuthit") { shake.current = 0.6; hitT.current = 0.9; }
        if (e === "dash") shake.current = Math.max(shake.current, 0.15);
        if (e === "key") { keyBurst.current = 1; shake.current = Math.max(shake.current, 0.2); }
        if (e === "land") shake.current = Math.max(shake.current, 0.08);
        if (e === "victory") { fw.life = 6; fw.next = 0; }
      }
      onEvents(evs);
    }
    const p = g.player, d = g.dcp;
    const dz = danger(g);
    audio.danger = g.phase === "playing" ? dz : 0;
    audio.intensity = g.phase === "playing" ? Math.min(1, (g.t / C.LOOP_TIME) * 0.6 + (g.loop - 1) * 0.1 + (C.LOOP_TIME - g.t < 5 ? 0.3 : 0)) : g.phase === "victory" ? 0.5 : 0.1;
    audio.victoryMode = g.phase === "victory";
    audio.finalCountdown = g.phase === "playing" && !g.tutorial && C.LOOP_TIME - g.t < 5;
    if (g.tutorial) audio.intensity = 0.3;
    if (g.phase === "playing" && dz > 0.75) shake.current = Math.max(shake.current, 0.06 * dz);

    // player pose: the root group follows the sim; the rigged model plays clips chosen here.
    const root = playerRoot.current, body = playerBody.current;
    hitT.current = Math.max(0, hitT.current - dt);
    if (root && body) {
      root.position.set(p.x, p.y, p.z);
      const tx = LANES[p.lane] ?? 0;
      const moving = g.phase === "playing";
      // Bank into lane changes, lean forward with speed.
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, (p.x - tx) * 0.12, 0.3);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, moving ? (p.dash > 0 ? 0.28 : 0.1) : 0, 0.2);
      body.position.y = 0;
      if (moving) runPhase.current += dt * (p.dash > 0 ? 22 : 15);
      if (moving && p.y === 0 && p.slide <= 0) { stepAcc.current += dt; if (stepAcc.current > 0.21) { stepAcc.current = 0; audio.sfx("step"); } }
      const a = anim.current;
      a.dur = undefined; a.speed = 1;
      if (g.phase === "victory") a.clip = "Victory";
      else if (g.phase === "control") a.clip = "Idle";
      else if (hitT.current > 0 || g.phase === "rewind") { a.clip = "RecieveHit"; a.dur = 0.9; }
      else if (p.slide > 0) { a.clip = "Roll"; a.dur = C.SLIDE_TIME; }
      else if (p.y > 0) { a.clip = "Jump"; a.dur = (2 * C.JUMP_V) / -C.GRAVITY; }
      else if (moving) { a.clip = "Run"; a.speed = p.dash > 0 ? 1.7 : 1.25; }
      else a.clip = "Idle";
      // Fallback procedural rig (only mounted if the model fails).
      const pr = player.current;
      if (pr?.root) { pr.root.rotation.x = p.slide > 0 ? -1.1 : 0; animateRun(pr, runPhase.current, moving ? 0.9 : 0.1); }
    }
    // DCP pose
    const dr = dcp.current;
    if (dr?.root) {
      dr.root.position.set(d.x, 0, d.z);
      dr.root.rotation.y = THREE.MathUtils.lerp(dr.root.rotation.y, d.facing === 1 ? 0 : Math.PI, 0.15);
      const speed = g.phase !== "playing" ? 0 : d.sprinting ? 1 : d.mode === "tired" ? 0.5 : 0.6;
      dcpPhase.current += dt * (6 + speed * 12);
      animateRun(dr, dcpPhase.current, 0.2 + speed * 0.8);
      if (d.sprinting && d.mode !== "chase" && dr.rArm) dr.rArm.rotation.x = -1.6; // reaching to grab
      if (d.mode === "tired" && dr.body) dr.body.rotation.x = 0.4; else if (dr.body) dr.body.rotation.x = d.sprinting ? 0.3 : 0;
      if (g.phase === "gameover" && dr.lArm && dr.rArm) { dr.lArm.rotation.x = -1.5; dr.rArm.rotation.x = -1.5; }
    }
    if (warnLight.current) { warnLight.current.position.set(d.x, 3, d.z); warnLight.current.intensity = 8 + dz * 50 * (0.6 + 0.4 * Math.sin(state.clock.elapsedTime * 14)); }

    // memory fragment: one shape per index
    if (keyRef.current) {
      keyRef.current.visible = !g.hasKey && g.phase !== "rewind";
      const idx = g.tutorial ? 0 : Math.min(g.fragments, 2);
      keyRef.current.children.forEach((c, i) => { c.visible = i === idx || i === 3; });
      keyRef.current.position.set(LANES[g.keyLane] ?? 0, 1.2 + Math.sin(state.clock.elapsedTime * 3) * 0.15, g.keyZ);
      keyRef.current.rotation.y += dt * 2.5; keyRef.current.rotation.x = Math.sin(state.clock.elapsedTime) * 0.4;
    }
    if (beaconRef.current) {
      beaconRef.current.visible = !g.hasKey && g.phase === "playing";
      beaconRef.current.position.set(LANES[g.keyLane] ?? 0, 0, g.keyZ);
    }
    // ghost of the previous loop's route
    if (ghostRef.current) {
      const show = !g.tutorial && g.prevRoute.length > 4 && g.phase === "playing";
      ghostRef.current.visible = show;
      if (show) ghostRef.current.position.set(xAt(g.prevRoute, g.t), 0, zAt(g.prevRoute, g.t));
    }
    // Memory Decoy: magenta runner and the exact false route DCP investigates.
    const decoyVisible = g.decoy.active && g.phase === "playing";
    decoyTrail.visible = decoyVisible;
    if (decoyRef.current) {
      decoyRef.current.visible = decoyVisible;
      if (decoyVisible) decoyRef.current.position.set(xAt(g.decoy.route, g.t), 0, zAt(g.decoy.route, g.t));
    }
    if (decoyVisible) {
      const attr = decoyTrail.geometry.attributes["position"];
      if (attr instanceof THREE.BufferAttribute) {
        for (let i = 0; i < attr.count; i++) {
          const point = g.decoy.route[i] ?? g.decoy.route[g.decoy.route.length - 1];
          attr.setXYZ(i, point?.x ?? 0, 0.09, point?.z ?? 0);
        }
        attr.needsUpdate = true;
      }
    }
    // emergency control point: revealed from loop 3, green when unlocked
    if (ctrlRef.current) {
      const unlocked = g.fragments >= C.FRAGMENTS;
      ctrlRef.current.visible = !g.tutorial && (g.loop >= 3 || unlocked) || g.tutorial;
      const col = unlocked || g.tutorial ? "#39ff7a" : "#ff2a2a";
      ctrlMat.current?.emissive.set(col); ctrlMat.current?.color.set(col);
      if (ctrlLight.current) { ctrlLight.current.color.set(col); ctrlLight.current.intensity = 30 + Math.sin(state.clock.elapsedTime * 6) * 12; }
    }
    keyBurst.current = Math.max(0, keyBurst.current - dt * 1.5);
    if (sparkRef.current) { sparkRef.current.visible = !g.hasKey || keyBurst.current > 0; sparkRef.current.scale.setScalar(1 + (1 - keyBurst.current) * (g.hasKey ? 4 : 0)); sparkRef.current.position.set(LANES[g.keyLane] ?? 0, 0.3, g.keyZ); sparkRef.current.rotation.y -= dt; }

    // speed lines
    if (linesRef.current) { linesRef.current.visible = p.dash > 0; linesRef.current.position.set(p.x, 1.2, p.z); linesRef.current.children.forEach((l, i) => { l.position.z = ((state.clock.elapsedTime * 60 + i * 3.7) % 14) - 4; }); }

    // fireworks
    if (fw.life > 0 && fwRef.current) {
      fw.life -= dt; fw.next -= dt;
      if (fw.next <= 0) { fw.next = 0.45; const slot = Math.floor(Math.random() * 5) * 80; burst((Math.random() - 0.5) * 16, 10 + Math.random() * 6, C.STAGE_Z + 4 + Math.random() * 6, slot, 80); audio.sfx("firework"); }
      for (let i = 0; i < FW; i++) { const y = i * 3 + 1; fw.vel[y] = (fw.vel[y] ?? 0) - 6 * dt; for (let k = 0; k < 3; k++) { const index = i * 3 + k; fw.pos[index] = (fw.pos[index] ?? 0) + (fw.vel[index] ?? 0) * dt; } }
      const geo = fwRef.current.geometry; const positions = geo.attributes["position"], colors = geo.attributes["color"];
      if (positions) positions.needsUpdate = true; if (colors) colors.needsUpdate = true;
      fwRef.current.visible = true;
    } else if (fwRef.current) fwRef.current.visible = g.phase === "victory";

    // camera
    shake.current = Math.max(0, shake.current - dt * 1.5);
    const s = shake.current;
    if (g.phase === "menu") {
      const t = state.clock.elapsedTime * 0.15;
      camera.position.set(Math.sin(t) * 3, 6, 10 + Math.cos(t) * 4);
      camera.lookAt(0, 1.5, 45);
    } else {
      const victory = g.phase === "victory";
      const back = victory ? -9 : p.dash > 0 ? 8.5 : 7.5;
      const desired = new THREE.Vector3(p.x * 0.65, victory ? 4 : 4.6 + Math.min(p.y, 1.6) * 0.22, p.z - back);
      camera.position.lerp(desired, 1 - Math.exp(-8 * dt));
      if (g.phase === "rewind") camera.position.z = p.z - back - Math.sin((g.rewindT / C.REWIND_TIME) * Math.PI) * 4;
      camera.position.x += (Math.random() - 0.5) * Math.min(s, 0.18); camera.position.y += (Math.random() - 0.5) * Math.min(s, 0.18);
      camera.lookAt(p.x * 0.7, 1.7 + Math.min(p.y, 1.6) * 0.12, p.z + (victory ? 0 : 13));
      const cam = camera as THREE.PerspectiveCamera;
      const fov = p.dash > 0 ? 74 : 64; if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * 0.15; cam.updateProjectionMatrix(); }
    }
    if (spot.current) { spot.current.position.set(p.x + 6, 14, p.z - 4); spot.current.target.position.set(p.x, 0, p.z + 6); }
    onFrame();
  });

  const obstacles = useMemo(() => [...game.obstacles], [game, loopId]); // eslint-disable-line react-hooks/exhaustive-deps
  const trail = useMemo(() => {
    const pts = game.prevRoute.map((r) => new THREE.Vector3(r.x, 0.06, r.z));
    const geo = new THREE.BufferGeometry().setFromPoints(pts.length > 1 ? pts : [new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: "#7cf3ff", transparent: true, opacity: 0.85, toneMapped: false }));
    line.visible = !game.tutorial && pts.length > 4;
    return line;
  }, [game, loopId]); // eslint-disable-line react-hooks/exhaustive-deps
  const gateX = useMemo(() => LANES[game.gateLane] ?? 0, [game, loopId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <directionalLight ref={spot} castShadow intensity={2.2} color="#fff1dd" shadow-mapSize={[1024, 1024]} shadow-camera-left={-12} shadow-camera-right={12} shadow-camera-top={20} shadow-camera-bottom={-12} />
      <pointLight ref={warnLight} color="#ff2030" distance={14} intensity={8} />
      <group ref={playerRoot}>
        <group ref={playerBody}>
          <ModelBoundary fallback={<Humanoid ref={player} shirt="#f4f4f0" pants="#2b3a55" skin="#a0653f" hair="#1a1410" />}>
            <Suspense fallback={<Humanoid ref={player} shirt="#f4f4f0" pants="#2b3a55" skin="#a0653f" hair="#1a1410" />}>
              <RunnerModel anim={anim} />
            </Suspense>
          </ModelBoundary>
          {/* soft contact shadow + hero rim light so the runner reads against the crowd */}
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]}><circleGeometry args={[0.55, 24]} /><meshBasicMaterial color="#000000" transparent opacity={0.35} depthWrite={false} /></mesh>
          <pointLight position={[0, 2.8, -1.8]} color="#ffe0b0" intensity={14} distance={6} />
        </group>
      </group>
      <Humanoid ref={dcp} shirt="#b59a5f" pants="#8f7745" skin="#8a5534" hair="#141010" police />

      <Obstacles obstacles={obstacles} loopId={loopId} />

      {/* security gate */}
      <group key={`gate-${loopId}`} position={[gateX, 0, C.GATE_Z]}>
        {[-1, 1].map((x) => <mesh key={x} position={[x, 1.6, 0]} castShadow><boxGeometry args={[0.25, 3.2, 0.4]} /><meshStandardMaterial color="#cfd8dc" metalness={0.8} roughness={0.3} /></mesh>)}
        <mesh position={[0, 3.2, 0]}><boxGeometry args={[2.3, 0.35, 0.45]} /><meshStandardMaterial color="#d32f2f" emissive="#ff1a1a" emissiveIntensity={1.4} /></mesh>
        {[0.5, 1.1, 1.7, 2.3].map((y) => <mesh key={y} position={[0, y, 0]}><boxGeometry args={[1.8, 0.12, 0.12]} /><meshStandardMaterial color={y % 1.2 < 0.6 ? "#ff3b3b" : "#ffffff"} emissive="#ff0000" emissiveIntensity={0.5} /></mesh>)}
        <pointLight position={[0, 3.5, -1]} color="#ff2a2a" intensity={25} distance={10} />
      </group>

      {/* memory fragments: distinct shape and colour each */}
      <group ref={keyRef}>
        <mesh><octahedronGeometry args={[0.55]} /><meshStandardMaterial color={FRAG_INFO[0].color} emissive={FRAG_INFO[0].color} emissiveIntensity={1.6} metalness={0.3} roughness={0.1} transparent opacity={0.9} /></mesh>
        <mesh><icosahedronGeometry args={[0.5]} /><meshStandardMaterial color={FRAG_INFO[1].color} emissive={FRAG_INFO[1].color} emissiveIntensity={1.6} flatShading transparent opacity={0.9} /></mesh>
        <mesh><torusKnotGeometry args={[0.32, 0.1, 64, 8]} /><meshStandardMaterial color={FRAG_INFO[2].color} emissive={FRAG_INFO[2].color} emissiveIntensity={1.6} /></mesh>
        <pointLight color="#bff6ff" intensity={15} distance={8} />
      </group>
      {/* ghost replay of last loop */}
      <group ref={beaconRef} visible={false}>
        <mesh position={[0, 4, 0]} rotation-z={Math.PI}><coneGeometry args={[0.65, 1.1, 4]} /><meshBasicMaterial color={palette.gold} toneMapped={false} /></mesh>
        <mesh position={[0, 2, 0]}><cylinderGeometry args={[0.16, 0.65, 4, 12, 1, true]} /><meshBasicMaterial color={palette.gold} transparent opacity={0.22} depthWrite={false} toneMapped={false} /></mesh>
      </group>
      <primitive object={trail} />
      <group ref={ghostRef} visible={false}>
        <ModelBoundary fallback={<mesh position={[0, 0.9, 0]}><capsuleGeometry args={[0.32, 1.0, 4, 10]} /><meshBasicMaterial color="#7cf3ff" transparent opacity={0.35} depthWrite={false} toneMapped={false} /></mesh>}>
          <Suspense fallback={null}><RunnerModel anim={ghostAnim} ghost /></Suspense>
        </ModelBoundary>
      </group>
      {/* once-per-loop false route */}
      <primitive object={decoyTrail} />
      <group ref={decoyRef} visible={false}>
        <ModelBoundary fallback={<mesh position={[0, 0.9, 0]}><capsuleGeometry args={[0.32, 1.0, 4, 10]} /><meshBasicMaterial color="#ff4fd8" transparent opacity={0.4} depthWrite={false} toneMapped={false} /></mesh>}>
          <Suspense fallback={null}><RunnerModel anim={decoyAnim} ghost ghostColor="#ff4fd8" /></Suspense>
        </ModelBoundary>
        <pointLight position={[0, 1.4, 0]} color="#ff4fd8" intensity={12} distance={6} />
      </group>
      {/* emergency control point at the stage */}
      <group ref={ctrlRef} position={[0, 0, C.STAGE_Z + 0.5]} visible={false}>
        <mesh position={[0, 0.7, 0]} castShadow><boxGeometry args={[1.6, 1.4, 0.8]} /><meshStandardMaterial color="#2a2f3a" metalness={0.7} roughness={0.35} /></mesh>
        <mesh position={[0, 1.5, 0]}><boxGeometry args={[1.2, 0.35, 0.5]} /><meshStandardMaterial ref={ctrlMat} color="#ff2a2a" emissive="#ff2a2a" emissiveIntensity={2} /></mesh>
        <mesh position={[0, 6, 0]}><cylinderGeometry args={[0.25, 0.6, 9, 12, 1, true]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.12} depthWrite={false} toneMapped={false} /></mesh>
        <pointLight ref={ctrlLight} position={[0, 2.5, -1]} intensity={30} distance={14} />
      </group>
      <points ref={sparkRef}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[sparks, 3]} /></bufferGeometry>
        <pointsMaterial color="#fff2a8" size={0.12} toneMapped={false} />
      </points>

      <group ref={linesRef} visible={false}>
        {Array.from({ length: 14 }, (_, i) => <mesh key={i} position={[Math.cos(i * 2.3) * 2.4, Math.sin(i * 2.3) * 1.4, 0]}><boxGeometry args={[0.03, 0.03, 2.5]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.6} toneMapped={false} /></mesh>)}
      </group>

      <points ref={fwRef} visible={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[fw.pos, 3]} />
          <bufferAttribute attach="attributes-color" args={[fw.col, 3]} />
        </bufferGeometry>
        <pointsMaterial size={0.35} vertexColors toneMapped={false} />
      </points>
    </>
  );
}
