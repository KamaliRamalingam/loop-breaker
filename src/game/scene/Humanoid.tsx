import { forwardRef, useImperativeHandle, useRef } from "react";
import type * as THREE from "three";

export type HumanoidRig = {
  root: THREE.Group | null; body: THREE.Group | null;
  lArm: THREE.Group | null; rArm: THREE.Group | null; lLeg: THREE.Group | null; rLeg: THREE.Group | null;
};
type Props = { shirt: string; pants: string; skin: string; hair: string; police?: boolean };

/** Original procedural character; limbs pivot at shoulders/hips for run cycles. */
export const Humanoid = forwardRef<HumanoidRig, Props>(function Humanoid({ shirt, pants, skin, hair, police }, ref) {
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null);
  const lArm = useRef<THREE.Group>(null), rArm = useRef<THREE.Group>(null), lLeg = useRef<THREE.Group>(null), rLeg = useRef<THREE.Group>(null);
  useImperativeHandle(ref, () => ({ get root() { return root.current; }, get body() { return body.current; }, get lArm() { return lArm.current; }, get rArm() { return rArm.current; }, get lLeg() { return lLeg.current; }, get rLeg() { return rLeg.current; } }));
  const limb = (color: string, len: number, w: number) => (
    <mesh position={[0, -len / 2, 0]} castShadow><capsuleGeometry args={[w, len - w * 2, 4, 8]} /><meshStandardMaterial color={color} roughness={0.7} /></mesh>
  );
  return (
    <group ref={root}>
      <group ref={body} position={[0, 0.95, 0]}>
        <mesh position={[0, 0.35, 0]} castShadow><boxGeometry args={[0.55, 0.7, 0.32]} /><meshStandardMaterial color={shirt} roughness={0.6} /></mesh>
        {police && <mesh position={[0, 0.03, 0]}><boxGeometry args={[0.58, 0.08, 0.35]} /><meshStandardMaterial color="#3b2412" /></mesh>}
        {police && <mesh position={[0.15, 0.5, 0.17]}><boxGeometry args={[0.1, 0.1, 0.02]} /><meshStandardMaterial color="#ffd54a" metalness={0.8} roughness={0.2} emissive="#7a5a00" /></mesh>}
        {!police && <mesh position={[0, 0.6, 0.1]} rotation={[0.3, 0, 0]}><boxGeometry args={[0.5, 0.06, 0.2]} /><meshStandardMaterial color="#e8b23a" /></mesh>}
        <mesh position={[0, 0.88, 0]} castShadow><sphereGeometry args={[0.2, 16, 12]} /><meshStandardMaterial color={skin} roughness={0.6} /></mesh>
        <mesh position={[0, 0.98, -0.02]}><sphereGeometry args={[0.205, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={hair} /></mesh>
        {!police && <mesh position={[0, 0.8, 0.17]}><boxGeometry args={[0.24, 0.12, 0.08]} /><meshStandardMaterial color={hair} /></mesh>}
        {police && (
          <group position={[0, 1.07, 0]}>
            <mesh><cylinderGeometry args={[0.23, 0.22, 0.14, 16]} /><meshStandardMaterial color="#8a6a3a" /></mesh>
            <mesh position={[0, -0.05, 0.16]} rotation={[0.3, 0, 0]}><boxGeometry args={[0.3, 0.03, 0.15]} /><meshStandardMaterial color="#1c1c1c" /></mesh>
            <mesh position={[0, -0.06, 0]}><cylinderGeometry args={[0.235, 0.235, 0.04, 16]} /><meshStandardMaterial color="#c0262d" /></mesh>
          </group>
        )}
        {police && <mesh position={[0, 0.79, 0.18]}><boxGeometry args={[0.2, 0.05, 0.04]} /><meshStandardMaterial color="#111" /></mesh>}
        <group ref={lArm} position={[-0.36, 0.65, 0]}>{limb(shirt, 0.65, 0.09)}</group>
        <group ref={rArm} position={[0.36, 0.65, 0]}>{limb(shirt, 0.65, 0.09)}</group>
      </group>
      <group ref={lLeg} position={[-0.14, 0.97, 0]}>{limb(pants, 0.95, 0.11)}</group>
      <group ref={rLeg} position={[0.14, 0.97, 0]}>{limb(pants, 0.95, 0.11)}</group>
    </group>
  );
});

export function animateRun(r: HumanoidRig, phase: number, amp: number) {
  const s = Math.sin(phase) * amp;
  if (r.lLeg) r.lLeg.rotation.x = s; if (r.rLeg) r.rLeg.rotation.x = -s;
  if (r.lArm) r.lArm.rotation.x = -s * 1.1; if (r.rArm) r.rArm.rotation.x = s * 1.1;
}
