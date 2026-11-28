import { C } from "./constants";

export type RoutePoint = { t: number; x: number; z: number; lane: number; action: string };
export type Route = RoutePoint[];

/** Append a sample, skipping stationary/redundant points. Returns true when kept. */
export function recordPoint(route: Route, p: RoutePoint): boolean {
  const last = route[route.length - 1];
  if (last && p.action === "" && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.z - p.z) < 0.05) return false;
  route.push(p);
  return true;
}

/** Interpolated x of the route at loop time t. */
export function xAt(route: Route, t: number): number { return at(route, t, "x"); }
/** Interpolated z of the route at loop time t (ghost replay). */
export function zAt(route: Route, t: number): number { return at(route, t, "z"); }
function at(route: Route, t: number, k: "x" | "z"): number {
  if (route.length === 0) return 0;
  const first = route[0]!;
  if (t <= first.t) return first[k];
  for (let i = 1; i < route.length; i++) {
    const b = route[i]!;
    if (b.t >= t) {
      const a = route[i - 1]!;
      const f = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      return a[k] + (b[k] - a[k]) * f;
    }
  }
  return route[route.length - 1]![k];
}

/** Where the DCP aims: the remembered x at the predicted meeting time, plus the fixed lead. */
export function predictX(route: Route, meetTime: number): number {
  return xAt(route, meetTime + C.LEAD);
}

export const isValidRoute = (r: Route) => r.length >= 5 && (r[r.length - 1]?.z ?? 0) > 20;
