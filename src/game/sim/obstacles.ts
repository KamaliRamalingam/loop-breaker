import { C, LANES, difficultyTier } from "./constants";

export type ObstacleType = "low" | "fence" | "high" | "block" | "checkpoint" | "cart" | "patrol";
export type Obstacle = { z: number; lane: number; type: ObstacleType; x: number; phase: number; laneB: number; passed: boolean };

/** How each type is avoided: jump over, slide under, or a different lane. */
export const AVOID: Record<ObstacleType, "jump" | "slide" | "lane"> = {
  low: "jump", fence: "jump", high: "slide", block: "lane", checkpoint: "lane", cart: "lane", patrol: "lane",
};
export const isMoving = (t: ObstacleType) => t === "cart" || t === "patrol";

const mk = (z: number, lane: number, type: ObstacleType, rand: () => number, laneB = lane): Obstacle =>
  ({ z, lane, type, x: LANES[lane] ?? 0, phase: rand() * Math.PI * 2, laneB, passed: false });

/** Patterns always leave a way through: a free lane or a jump/slide option. */
export function generateObstacles(loop: number, keyLane: number, rand: () => number, keyZ: number = C.KEY_Z): Obstacle[] {
  const tier = difficultyTier(loop);
  const out: Obstacle[] = [];
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length) % a.length] ?? a[0] as T;
  const minGap = [0, 22, 18, 15, 13][tier] ?? 22;
  const nearKey = (z: number) => Math.abs(z - keyZ) < 14;
  const nearGate = (z: number) => Math.abs(z - C.GATE_Z) < 13;

  let z = 32;
  while (z < C.STAGE_Z - 18) {
    // Entrance fences, crowd barricades, media checkpoints, then stage banners.
    const actionTypes: ObstacleType[] = z < 65 ? ["fence", "low"] : z < 155 ? ["low", "fence"] : z < 270 ? ["fence", "high"] : ["high", "low"];
    const blockTypes: ObstacleType[] = tier >= 2 && z >= 155 && z < 270 ? ["checkpoint", "block"] : ["block"];
    if (nearGate(z)) { z += 14; continue; }
    const roll = rand();
    const lanes = [0, 1, 2];
    if (tier >= 3 && roll < 0.14 && !nearKey(z)) {
      out.push(mk(z, 1, "patrol", rand)); // walks across all lanes
      z += minGap + 8;
    } else if (tier >= 2 && roll < 0.3 && !nearKey(z)) {
      const a = pick([0, 1]);
      out.push(mk(z, a, "cart", rand, a + 1)); // rolls between two lanes
      z += minGap + 6;
    } else if (tier >= 2 && roll < 0.5) {
      // all three lanes need an action (or a free lane near the key)
      for (const l of lanes) if (!(nearKey(z) && l === keyLane)) out.push(mk(z, l, pick(actionTypes), rand));
      z += minGap + rand() * 5;
    } else if (tier >= 3 && roll < 0.65 && !nearKey(z) && !nearKey(z + 11)) {
      // zigzag: two rows, the free lane switches sides
      const free1 = pick([0, 2]), free2 = 2 - free1;
      for (const l of lanes) if (l !== free1) out.push(mk(z, l, pick(blockTypes), rand));
      for (const l of lanes) if (l !== free2) out.push(mk(z + 11, l, l === 1 ? pick(actionTypes) : pick(blockTypes), rand));
      z += 11 + minGap;
    } else if (roll < 0.8 || tier === 1) {
      // two lanes taken, one free; early loops mostly singles
      const free = nearKey(z) ? keyLane : pick(lanes);
      const taken = lanes.filter((l) => l !== free);
      const count = tier === 1 && rand() < 0.5 ? 1 : 2;
      for (const l of taken.slice(0, count)) out.push(mk(z, l, rand() < 0.5 ? pick(actionTypes) : pick(blockTypes), rand));
      z += minGap + rand() * 6;
    } else {
      const l = pick(lanes.filter((x) => !(nearKey(z) && x === keyLane)));
      out.push(mk(z, l, pick([...actionTypes, ...blockTypes]), rand));
      z += minGap + rand() * 4;
    }
  }
  return out.filter((o) => !(o.z < 55 && o.lane === 1) && !nearGate(o.z) && !(nearKey(o.z) && (o.lane === keyLane || isMoving(o.type))));
}

export function updateMoving(o: Obstacle, t: number) {
  if (o.type === "cart") {
    const a = LANES[o.lane] ?? 0, b = LANES[o.laneB] ?? 0;
    o.x = (a + b) / 2 + ((b - a) / 2) * Math.sin(t * 1.7 + o.phase);
  } else if (o.type === "patrol") {
    o.x = 2.3 * Math.sin(t * 0.95 + o.phase);
  }
}

/** Tutorial track: one teaching moment per control. */
export function tutorialObstacles(rand: () => number): Obstacle[] {
  return [
    mk(45, 1, "block", rand),
    ...[0, 1, 2].map((l) => mk(95, l, "low", rand)),
    ...[0, 1, 2].map((l) => mk(145, l, "high", rand)),
  ];
}
