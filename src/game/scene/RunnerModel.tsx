import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { SkeletonUtils } from "three-stdlib";
import runnerModel from "@/assets/models/runner.glb.asset.json";

/** Clip names come from the GLB (Quaternius Ultimate Animated Character Pack). */
export type RunnerClip = "Run" | "Jump" | "Roll" | "RecieveHit" | "Victory" | "Idle" | "Defeat";
/** Written by Scene's stepper each frame; the model only reads it. */
export type RunnerAnim = { clip: RunnerClip; speed: number; /** seconds the one-shot should last */ dur?: number | undefined };

const ONE_SHOT: RunnerClip[] = ["Jump", "Roll", "RecieveHit", "Defeat"];
const HEIGHT = 2.0;

export function RunnerModel({ anim, ghost, ghostColor = "#7cf3ff" }: { anim: MutableRefObject<RunnerAnim>; ghost?: boolean; ghostColor?: string }) {
  const { scene, animations } = useGLTF(runnerModel.url);
  const group = useRef<THREE.Group>(null);
  const model = useMemo(() => {
    const c = SkeletonUtils.clone(scene) as THREE.Group;
    const ghostMat = new THREE.MeshBasicMaterial({ color: ghostColor, transparent: true, opacity: 0.38, depthWrite: false, toneMapped: false });
    c.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      if (ghost) m.material = ghostMat;
      else { m.castShadow = true; m.receiveShadow = true; }
    });
    // Normalize once: target height, feet on the ground, centred.
    const box = new THREE.Box3().setFromObject(c);
    const s = HEIGHT / Math.max(0.01, box.max.y - box.min.y);
    c.scale.setScalar(s);
    const b2 = new THREE.Box3().setFromObject(c);
    c.position.set(-(b2.min.x + b2.max.x) / 2, -b2.min.y, -(b2.min.z + b2.max.z) / 2);
    return c;
  }, [scene, ghost, ghostColor]);
  const { actions } = useAnimations(animations, group);
  const cur = useRef<RunnerClip | "">("");

  useEffect(() => () => { Object.values(actions).forEach((a) => a?.stop()); }, [actions]);

  useFrame(() => {
    const a = anim.current;
    const next = actions[a.clip];
    if (!next) return;
    if (a.clip !== cur.current) {
      const prev = cur.current ? actions[cur.current] : null;
      next.reset();
      if (ONE_SHOT.includes(a.clip) || a.clip === "Victory") { next.setLoop(a.clip === "Victory" ? THREE.LoopRepeat : THREE.LoopOnce, 1); next.clampWhenFinished = true; }
      else next.setLoop(THREE.LoopRepeat, Infinity);
      next.fadeIn(0.12).play();
      prev?.fadeOut(0.12);
      cur.current = a.clip;
    }
    const clipDur = next.getClip().duration;
    next.timeScale = a.dur ? clipDur / a.dur : a.speed;
  });

  return <group ref={group}><primitive object={model} /></group>;
}
useGLTF.preload(runnerModel.url);

/** Falls back to the procedural runner if the model fails to load. */
export class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
