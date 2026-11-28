import { C, CONTROL_ANSWER, FRAG_Z, LANES, dcpSpeedForLoop, seeded, type ControlId } from "./constants";
import { AVOID, generateObstacles, isMoving, tutorialObstacles, updateMoving, type Obstacle } from "./obstacles";
import { isValidRoute, predictX, recordPoint, xAt, zAt, type Route } from "./route";
import { DEMO_CHECKPOINTS, RALLY_BEATS } from "./rally";

export type Phase = "menu" | "playing" | "control" | "paused" | "rewind" | "gameover" | "victory" | "tutdone";
export type { Obstacle } from "./obstacles";
export type DcpMode = "patrol" | "approach" | "chase" | "tired" | "decoy";
export type GameEvent =
  | "jump" | "land" | "slide" | "dash" | "lane" | "key" | "hit" | "gate"
  | "rewind" | "capture" | "victory" | "tick" | "final" | "sprint" | "evade" | "start" | "pass" | "skill" | "tutstep" | "tutdone" | "tuthit" | "memory" | "warn" | "unlock" | "loop" | "outsmart" | "control" | "switch" | "skip" | "gameover"
  | "decoy" | "decoyed" | "echo" | "recover" | "checkpoint" | "lights" | "signal" | "cable" | "incident";

/** Each lesson slows time when its moment arrives until the action is under way; passing it completes it. */
export type TutStep = { z: number; window: number; prompt: string; active: (g: Game) => boolean };
export const TUTORIAL: TutStep[] = [
  { z: 45, window: 16, prompt: "Roadblock ahead! Press A / \u2190 or D / \u2192 to change lanes", active: (g) => g.player.lane !== 1 },
  { z: 95, window: 9, prompt: "Barricades in every lane \u2014 press SPACE / W / \u2191 to JUMP", active: (g) => g.player.y > 0.05 },
  { z: 145, window: 9, prompt: "Banner beams \u2014 press S / \u2193 to SLIDE under", active: (g) => g.player.slide > 0 },
  { z: 200, window: 18, prompt: "The DCP is right behind you \u2014 press SHIFT to DASH", active: (g) => g.player.dash > 0 },
  { z: 250, window: 22, prompt: "Grab the MEMORY FRAGMENT \u2014 move into its lane", active: (g) => g.player.lane === g.keyLane },
  { z: 300, window: 0, prompt: "Avoid the red security gate, then reach the EMERGENCY CONTROL", active: () => true },
];

export type Game = {
  phase: Phase;
  loop: number;
  t: number;
  rewindT: number;
  reason: string;
  player: { lane: number; x: number; z: number; y: number; vy: number; slide: number; dash: number; dashCd: number; jumpBuf: number };
  tutorial: boolean;
  /** Presentation mode: explainers, gentler DCP, skip-ahead. */
  demo: boolean;
  controlT: number;
  controlInput: ControlId[];
  tutStep: number;
  slowmo: boolean;
  bonus: number;
  /** Fragment collected during this loop (or none left to collect). */
  hasKey: boolean;
  keyLane: number;
  keyZ: number;
  /** Persistent across loops: Memory Fragments collected this session. */
  fragments: number;
  seed: number;
  warned: boolean;
  rewindFrom: { z: number; x: number; t: number; dz: number };
  gateLane: number;
  obstacles: Obstacle[];
  dcp: { x: number; z: number; mode: DcpMode; chaseT: number; speed: number; facing: 1 | -1; sprinting: boolean };
  route: Route;
  prevRoute: Route;
  /** Once-per-loop false route. DCP only engages when close enough to see it. */
  decoy: { used: boolean; active: boolean; engaged: boolean; t: number; lane: number; route: Route };
  /** Story echoes are knowledge, so investigations survive rewinds too. */
  investigated: boolean[];
  lastEcho: number;
  demoRewinds: number;
  checkpointZ: number;
  checkpointT: number;
  outsmarted: number;
  storyBeat: number;
  sampleT: number;
  score: number;
  bankedScore: number;
  events: GameEvent[];
  lastTick: number;
  rand: () => number;
};

export function createGame(rand: () => number = Math.random): Game {
  const g: Game = {
    phase: "menu", loop: 1, t: 0, rewindT: 0, reason: "",
    player: { lane: 1, x: 0, z: 0, y: 0, vy: 0, slide: 0, dash: 0, dashCd: 0, jumpBuf: 0 },
    tutorial: false, demo: false, controlT: 0, controlInput: [], tutStep: 0, slowmo: false, bonus: 0,
    hasKey: false, keyLane: 1, keyZ: C.KEY_Z, gateLane: 0, obstacles: [], fragments: 0, seed: Math.floor(rand() * 1e9), warned: false, rewindFrom: { z: 0, x: 0, t: 0, dz: 0 },
    dcp: { x: 0, z: 110, mode: "patrol", chaseT: 0, speed: 18, facing: -1, sprinting: false },
    route: [], prevRoute: [],
    decoy: { used: false, active: false, engaged: false, t: 0, lane: 1, route: [] },
    investigated: [false, false, false], lastEcho: -1, demoRewinds: 0, checkpointZ: 0, checkpointT: 0, outsmarted: 0, storyBeat: 0,
    sampleT: 0, score: 0, bankedScore: 0, events: [], lastTick: 21, rand,
  };
  setupLoop(g);
  return g;
}

function placeFragment(g: Game) {
  // Deterministic per session: the same rally replays, so loops can be learned.
  const idx = Math.min(g.fragments, C.FRAGMENTS - 1);
  g.keyLane = Math.floor(seeded(g.seed + 31 * idx)() * 3) % 3;
  g.keyZ = FRAG_Z[idx] ?? C.KEY_Z;
  g.hasKey = g.fragments >= C.FRAGMENTS;
}

function setupLoop(g: Game) {
  const r = g.rand;
  g.t = 0; g.sampleT = 0; g.hasKey = false; g.lastTick = 21; g.warned = false;
  g.player = { lane: 1, x: 0, z: 0, y: 0, vy: 0, slide: 0, dash: 0, dashCd: 0, jumpBuf: 0 };
  g.bonus = 0; g.slowmo = false; g.controlT = 0; g.controlInput = [];
  g.decoy = { used: false, active: false, engaged: false, t: 0, lane: 1, route: [] };
  g.lastEcho = -1; g.checkpointZ = 0; g.checkpointT = 0; g.storyBeat = 0;
  if (g.tutorial) {
    g.keyLane = 2; g.keyZ = C.KEY_Z; g.gateLane = 0; g.tutStep = 0;
    g.obstacles = tutorialObstacles(r);
    g.dcp = { x: 0, z: -400, mode: "tired", chaseT: 0, speed: 22, facing: 1, sprinting: false };
    return;
  }
  placeFragment(g);
  const gr = seeded(g.seed + 7);
  const order = [0, 1, 2].sort(() => gr() - 0.5);
  g.gateLane = order.find((l) => l !== g.keyLane) ?? 0;
  // Loops 1-2 replay the same layout; loop 3+ changes the rally (new obstacle types).
  const layoutLoop = g.loop <= 2 ? 1 : g.loop;
  g.obstacles = generateObstacles(layoutLoop, g.keyLane, seeded(g.seed + layoutLoop * 7919), g.keyZ);
  const speed = dcpSpeedForLoop(g.loop) - (g.demo ? C.DEMO_DCP_SLOW : 0);
  const memory = isValidRoute(g.prevRoute);
  g.dcp = { x: 0, z: memory ? 190 : 110, mode: memory ? "approach" : "patrol", chaseT: 0, speed, facing: -1, sprinting: false };
  void r;
}

export function startGame(g: Game, tutorial = false, demo = false) {
  g.tutorial = tutorial; g.demo = demo && !tutorial;
  g.loop = 1; g.fragments = 0; g.seed = Math.floor(g.rand() * 1e9); g.score = 0; g.bankedScore = 0; g.route = []; g.prevRoute = [];
  g.investigated = [false, false, false]; g.demoRewinds = 0; g.outsmarted = 0;
  setupLoop(g);
  g.phase = "playing";
  g.events.push("start");
}

function beginRewind(g: Game, reason: string, ev: GameEvent, force = false) {
  // Showcase gets one full cinematic rewind, then fast checkpoint recovery.
  if (g.demo && !force && g.demoRewinds > 0) return recoverDemo(g, reason);
  if (g.demo) g.demoRewinds++;
  g.phase = "rewind"; g.rewindT = 0; g.reason = reason;
  g.rewindFrom = { z: g.player.z, x: g.player.x, t: g.t, dz: g.dcp.z };
  g.events.push(ev, "rewind");
}

function recoverDemo(g: Game, reason: string) {
  g.reason = `Recovered: ${reason}`;
  g.decoy.active = false;
  if (g.phase === "control") {
    // A recovered showcase must not discard switches already completed.
    g.controlT = Math.min(g.controlT, C.CONTROL_TIME);
  } else {
    const p = g.player;
    g.phase = "playing";
    p.z = Math.max(0, g.checkpointZ - 4); p.y = 0; p.vy = 0; p.slide = 0; p.dash = 0;
    p.x = LANES[p.lane] ?? 0;
    // Exhausted countdown needs a full reset, never a partial time refund.
    if (g.t >= C.LOOP_TIME) return restartLoop(g);
    for (const o of g.obstacles) o.passed = o.z < p.z - 1;
    g.dcp = { ...g.dcp, x: p.x, z: p.z + 35, mode: "tired", sprinting: false, chaseT: 0 };
  }
  g.events.push("recover");
}

export function nextLoop(g: Game) {
  if (isValidRoute(g.route)) g.prevRoute = g.route;
  g.route = [];
  // Story Mode ends after ten loops; the assisted showcase cannot accidentally game-over.
  if (!g.demo && g.loop >= C.MAX_LOOPS) return endRun(g);
  g.bankedScore = g.score + C.LOOP_BONUS * g.loop;
  g.loop += 1;
  setupLoop(g);
  g.phase = "playing";
  g.events.push("loop");
  if (isValidRoute(g.prevRoute)) g.events.push("memory");
}

/** All loops spent: the incident happens and the run ends. */
function endRun(g: Game) {
  g.phase = "gameover";
  g.reason = `You used all ${C.MAX_LOOPS} loops — the incident happened`;
  g.events.push("gameover");
}

/** Restart the current loop from its first moment, keeping memories. A failed final loop cannot be restarted. */
export function restartLoop(g: Game) {
  if (g.tutorial) return startGame(g, true);
  if (!g.demo && g.loop >= C.MAX_LOOPS && g.phase === "rewind") return endRun(g);
  g.route = [];
  setupLoop(g);
  g.phase = "playing";
  g.events.push("start");
}

/** Demo-only assist: one rewind, then jump between demonstrated clues without extra resets. */
export function skipAhead(g: Game) {
  if (!g.demo || g.tutorial || (g.phase !== "playing" && g.phase !== "control") || g.fragments >= C.FRAGMENTS) return;
  g.fragments++;
  if (g.fragments >= C.FRAGMENTS) g.events.push("unlock");
  if (g.demoRewinds === 0) return beginRewind(g, "Shortcut \u2014 memory recovered", "skip", true);
  placeFragment(g);
  g.phase = "playing";
  g.player.z = g.fragments >= C.FRAGMENTS ? C.STAGE_Z - 32 : Math.max(g.player.z, g.keyZ - 24);
  g.player.y = 0; g.player.vy = 0; g.player.slide = 0;
  for (const o of g.obstacles) o.passed = o.z < g.player.z - 1;
  g.dcp = { ...g.dcp, z: g.player.z + 42, mode: "tired", sprinting: false };
  g.events.push("skip", "recover");
}

/** Final challenge: press the controls in the order the memories revealed. */
export function pressControl(g: Game, id: ControlId) {
  if (g.phase !== "control") return;
  const i = g.controlInput.length;
  if (CONTROL_ANSWER[i] !== id) {
    return beginRewind(g, id === "ALARM" ? "The alarm caused a stampede \u2014 the incident happened" : `Wrong switch: ${id} \u2014 remember the order your memories showed`, "hit");
  }
  g.controlInput.push(id); g.events.push("switch");
  if (g.controlInput.length === CONTROL_ANSWER.length) { g.phase = "victory"; g.score += 2000 + g.loop * 100; g.events.push("victory"); }
}

export type Objective = { title: string; detail: string };
export function objective(g: Game): Objective {
  if (g.tutorial) return { title: "TUTORIAL", detail: TUTORIAL[g.tutStep]?.prompt ?? "" };
  if (g.phase === "control") return { title: "EMERGENCY CONTROL", detail: "Use your memories: press the 3 switches in the right order" };
  const last = g.loop >= C.MAX_LOOPS;
  if (g.fragments >= C.FRAGMENTS) return { title: last ? "LAST LOOP \u00b7 STOP THE INCIDENT" : "FINAL LOOP", detail: "Reach the EMERGENCY CONTROL and stop the incident!" };
  if (g.loop === 1) return { title: "LOOP 1 \u00b7 DISCOVER", detail: `Explore the rally \u2014 grab Memory Fragment ${g.fragments + 1}` };
  if (g.loop === 2) return { title: "LOOP 2 \u00b7 REMEMBER", detail: `Collect memory ${g.fragments + 1}/${C.FRAGMENTS} \u2014 your ghost shows last loop` };
  if (last) return { title: `LOOP ${g.loop} \u00b7 LAST CHANCE`, detail: `No loops left after this \u2014 memory ${g.fragments + 1}/${C.FRAGMENTS}` };
  return { title: `LOOP ${g.loop} \u00b7 ADAPT`, detail: `Avoid DCP interception \u2014 memory ${g.fragments + 1}/${C.FRAGMENTS}` };
}

export type Input = "left" | "right" | "jump" | "slide" | "dash" | "decoy" | "interact";

export function nearbyEcho(g: Game): number {
  if (g.phase !== "playing" || g.tutorial) return -1;
  let best = -1, distance: number = C.ECHO_WINDOW;
  for (let i = 0; i < FRAG_Z.length; i++) {
    const d = Math.abs(g.player.z - (FRAG_Z[i] ?? C.KEY_Z));
    if (d < distance) { best = i; distance = d; }
  }
  return best;
}

function collectFragment(g: Game) {
  g.hasKey = true; g.events.push("key");
  if (!g.tutorial) {
    g.fragments++; g.bonus += C.KEY_BONUS;
    if (g.fragments >= C.FRAGMENTS) g.events.push("unlock");
  }
}

function activateEcho(g: Game) {
  const index = nearbyEcho(g);
  if (index < 0) return;
  g.lastEcho = index;
  if (!g.investigated[index]) {
    g.investigated[index] = true; g.bonus += C.ECHO_BONUS;
  }
  g.events.push("echo");
  // Interacting with the current echo is an alternative to touching its pickup.
  if (index === g.fragments && !g.hasKey) collectFragment(g);
}

function activateDecoy(g: Game) {
  const p = g.player, decoy = g.decoy;
  if (decoy.used) return;
  decoy.used = true; decoy.active = true; decoy.t = C.DECOY_TIME; decoy.lane = p.lane;
  decoy.route = [];
  const x = LANES[p.lane] ?? 0;
  for (let i = 0; i <= 32; i++) {
    const t = i * 0.1;
    decoy.route.push({ t: g.t + t, x, z: p.z + C.RUN * t, lane: p.lane, action: "decoy" });
  }
  decoy.engaged = g.dcp.mode !== "tired" && Math.hypot(g.dcp.x - p.x, g.dcp.z - p.z) <= C.DECOY_RANGE;
  if (decoy.engaged) { g.dcp.mode = "decoy"; g.dcp.chaseT = 0; }
  g.events.push("decoy");
  recordPoint(g.route, { t: g.t, x: p.x, z: p.z, lane: p.lane, action: "decoy" });
}

export function applyInput(g: Game, input: Input) {
  if (g.phase !== "playing") return;
  if (input === "interact") return activateEcho(g);
  if (input === "decoy") return activateDecoy(g);
  const p = g.player;
  let action = "";
  if (input === "left" && p.lane > 0) { p.lane--; action = "lane"; }
  else if (input === "right" && p.lane < 2) { p.lane++; action = "lane"; }
  else if (input === "jump" && p.y <= 0.001 && p.vy <= 0) { p.vy = C.JUMP_V; p.slide = 0; action = "jump"; }
  else if (input === "jump") { p.jumpBuf = C.JUMP_BUFFER; } // pressed just before landing
  else if (input === "slide" && p.slide <= 0) { p.slide = C.SLIDE_TIME; if (p.y > 0) p.vy = Math.min(p.vy, -18); action = "slide"; }
  else if (input === "dash" && p.dashCd <= 0) { p.dash = C.DASH_TIME; p.dashCd = C.DASH_COOLDOWN; action = "dash"; }
  if (action) {
    g.events.push(action as GameEvent);
    recordPoint(g.route, { t: g.t, x: p.x, z: p.z, lane: p.lane, action });
  }
}

export function step(g: Game, rawDt: number) {
  let dt = Math.min(rawDt, 0.05);
  if (g.phase === "rewind") {
    g.rewindT += dt;
    // Freeze, then visibly run the world backwards to the starting moment.
    const k = Math.max(0, (g.rewindT - C.REWIND_FREEZE) / (C.REWIND_TIME - C.REWIND_FREEZE - 0.3));
    const e = Math.min(1, k * k * (3 - 2 * k));
    const f = g.rewindFrom;
    g.player.z = f.z * (1 - e); g.player.x = f.x * (1 - e); g.player.y = 0; g.player.slide = 0; g.player.dash = 0;
    // Rewind space, not the countdown: it resets to 20 only in setupLoop.
    g.dcp.z = f.dz + ((g.prevRoute.length || g.route.length ? 190 : 110) - f.dz) * e;
    if (g.rewindT >= C.REWIND_TIME) nextLoop(g);
    return;
  }
  if (g.phase === "control") {
    // Time pressure is a cue, not a progress-erasing penalty.
    g.controlT = Math.min(C.CONTROL_TIME, g.controlT + dt);
    return;
  }
  if (g.phase !== "playing") return;
  if (g.demo) dt *= C.DEMO_TIME_SCALE;
  const p = g.player;
  if (g.tutorial) { tutorialUpdate(g); if (g.slowmo) dt *= C.TUT_SLOW; }
  else g.t += dt;

  // Deterministic story timeline: the same observations are available every loop.
  if (!g.tutorial) {
    for (let i = g.storyBeat + 1; i < RALLY_BEATS.length; i++) {
      const beat = RALLY_BEATS[i];
      if (beat && g.t >= beat.t) { g.storyBeat = i; g.events.push(beat.event); }
    }
  }

  // Player
  const speed = p.dash > 0 ? C.DASH : C.RUN;
  const prevZ = p.z;
  p.z += speed * dt;
  p.dash = Math.max(0, p.dash - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.slide = Math.max(0, p.slide - dt);
  p.jumpBuf = Math.max(0, p.jumpBuf - dt);
  const tx = LANES[p.lane] ?? 0;
  p.x += (tx - p.x) * (1 - Math.exp(-C.LANE_DAMP * dt));
  if (p.y > 0 || p.vy > 0) {
    p.vy += C.GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0; p.vy = 0; g.events.push("land");
      if (p.jumpBuf > 0) { p.jumpBuf = 0; p.vy = C.JUMP_V; p.y = 0.001; g.events.push("jump"); }
    }
  }
  g.score = g.bankedScore + Math.floor(p.z) + g.bonus;

  if (g.demo) {
    for (const checkpoint of DEMO_CHECKPOINTS) {
      if (checkpoint > g.checkpointZ && p.z >= checkpoint) {
        g.checkpointZ = checkpoint; g.checkpointT = g.t; g.events.push("checkpoint");
      }
    }
  }
  if (g.decoy.active) {
    g.decoy.t -= dt;
    if (g.decoy.t <= 0) {
      g.decoy.active = false;
      if (g.dcp.mode === "decoy") { g.dcp.mode = isValidRoute(g.prevRoute) ? "approach" : "chase"; g.dcp.chaseT = 0; }
    }
  }

  // Route sampling
  g.sampleT += dt;
  if (g.sampleT >= C.SAMPLE) {
    g.sampleT -= C.SAMPLE;
    recordPoint(g.route, { t: g.t, x: p.x, z: p.z, lane: p.lane, action: "" });
  }

  // Countdown ticks
  const remaining = C.LOOP_TIME - g.t;
  const sec = Math.ceil(remaining);
  if (!g.tutorial && sec < g.lastTick) { g.lastTick = sec; g.events.push(sec <= 5 ? "final" : "tick"); }

  // Key
  const crossed = (z: number, half = 0.45) => prevZ < z + half && p.z >= z - half;
  if (!g.hasKey && crossed(g.keyZ, 0.8) && Math.abs(p.x - (LANES[g.keyLane] ?? 0)) < 1.1 && p.y < 2.6) collectFragment(g);
  // Obstacles
  for (const o of g.obstacles) {
    if (isMoving(o.type)) updateMoving(o, g.t + (g.tutorial ? p.z / 20 : 0));
    if (o.passed || !crossed(o.z)) continue;
    const inLane = Math.abs(p.x - o.x) < (isMoving(o.type) ? 1.0 : 0.9);
    const how = AVOID[o.type];
    const hit = inLane && (how === "jump" ? p.y < C.LOW_H : how === "slide" ? p.slide <= 0 : true);
    if (hit) {
      const why = how === "jump" ? "Tripped over a barricade" : how === "slide" ? "Hit an overhead banner" : o.type === "patrol" ? "Ran into a police patrol" : o.type === "cart" ? "Hit a rolling speaker cart" : o.type === "checkpoint" ? "Stopped at a checkpoint" : "Crashed into a roadblock";
      return obstacleHit(g, why);
    }
    o.passed = true;
    if (inLane) { g.bonus += C.SKILL_BONUS; g.events.push("skill"); }
    else if (Math.abs(p.x - o.x) < 2.6) { g.bonus += C.PASS_BONUS; g.events.push("pass"); }
  }
  // Gate
  if (crossed(C.GATE_Z, 0.6) && Math.abs(p.x - (LANES[g.gateLane] ?? 0)) < 1.0) {
    return g.tutorial ? obstacleHit(g, "Stopped at the security gate") : beginRewind(g, "Stopped at the security gate", "gate");
  }

  stepDcp(g, dt);
  if (g.phase !== "playing") return;

  // Stage
  if (p.z >= C.STAGE_Z - 0.5) {
    if (g.tutorial) {
      if (g.hasKey) { g.phase = "tutdone"; g.events.push("tutdone"); }
      else { p.z = 230; g.events.push("tuthit"); }
      return;
    }
    if (g.fragments >= C.FRAGMENTS) { g.phase = "control"; g.controlT = 0; g.controlInput = []; g.events.push("control"); }
    else beginRewind(g, `Emergency control is locked \u2014 you need ${C.FRAGMENTS - g.fragments} more memor${C.FRAGMENTS - g.fragments === 1 ? "y" : "ies"}`, "gate");
    return;
  }
  if (!g.tutorial && remaining <= 0) beginRewind(g, "Time ran out — the loop resets", "tick");
}

function obstacleHit(g: Game, why: string) {
  if (!g.tutorial) return beginRewind(g, why, "hit");
  // Tutorial: no loss, just step back and try again.
  g.player.z = Math.max(0, g.player.z - 18); g.player.y = 0; g.player.vy = 0;
  for (const o of g.obstacles) if (o.z > g.player.z) o.passed = false;
  g.reason = why; g.events.push("tuthit");
}

function tutorialUpdate(g: Game) {
  const p = g.player;
  const s = TUTORIAL[g.tutStep];
  if (!s) { g.slowmo = false; return; }
  if (p.z > s.z + 1) { g.tutStep++; g.slowmo = false; g.events.push("tutstep"); return; }
  g.slowmo = s.z - p.z < s.window && !s.active(g);
  // Dash lesson: the DCP sprints in from behind.
  if (g.tutStep === 3 && p.z > 175 && g.dcp.mode === "tired" && g.dcp.z < p.z - 50) {
    g.dcp = { x: p.x, z: p.z - 7, mode: "chase", chaseT: 0.5, speed: 24, facing: 1, sprinting: true };
  }
}

function stepDcp(g: Game, dt: number) {
  const d = g.dcp, p = g.player;
  const dz = d.z - p.z;
  let targetX = d.x;
  let lat = C.DCP_LAT + (g.loop - 1) * 0.5;
  const wasSprinting = d.sprinting;

  if (d.mode === "decoy" && g.decoy.active) {
    // Investigate the false route itself; no teleporting and no automatic player escape.
    targetX = xAt(g.decoy.route, g.t);
    const targetZ = zAt(g.decoy.route, g.t);
    const toward = targetZ - d.z;
    d.facing = toward >= 0 ? 1 : -1;
    d.sprinting = true;
    d.z += Math.sign(toward) * Math.min(Math.abs(toward), d.speed * 0.75 * dt);
    if (Math.hypot(targetX - d.x, targetZ - d.z) < 2.2) {
      g.decoy.active = false;
      if (Math.abs(p.x - targetX) > 1.2) {
        g.bonus += C.DECOY_BONUS; g.outsmarted++; g.events.push("decoyed");
      } else g.events.push("warn");
      d.mode = "chase"; d.chaseT = 0;
    }
  } else if (d.mode === "patrol") {
    // Loop 1: walks toward the player, sweeping lanes, sprints when close.
    d.facing = -1;
    targetX = Math.sin(g.t * 0.9) * 2.2;
    d.sprinting = dz < C.SPRINT_R && dz > -1;
    if (d.sprinting) { targetX = p.x; lat = 5; }
    d.z -= (d.sprinting ? d.speed * 0.5 : 3) * dt;
  } else if (d.mode === "approach") {
    // Memory: aim at where the player was going to be when we meet, 0.5 s ahead.
    d.facing = -1;
    const closing = C.RUN + d.speed * 0.5;
    const meet = g.t + Math.max(0, dz) / closing;
    targetX = predictX(g.prevRoute, meet);
    // Recover when the player clearly took a new route.
    if (dz < 18 && dz > C.SPRINT_R && Math.abs(p.x - targetX) > 1.5) targetX = targetX * 0.4 + p.x * 0.6;
    d.sprinting = dz < C.SPRINT_R;
    if (d.sprinting) lat = 4 + (g.loop - 1) * 0.3; // committed lunge: dodgeable
    if (!g.warned && dz < 30 && dz > C.SPRINT_R && Math.abs(p.x - targetX) < 0.8) { g.warned = true; g.events.push("warn"); }
    d.z -= d.speed * 0.5 * dt;
  } else if (d.mode === "chase") {
    d.facing = 1;
    d.chaseT += dt;
    targetX = d.chaseT > 0.4 ? p.x : d.x;
    d.sprinting = d.chaseT > 0.4;
    // Turnaround stall after being passed, then a full sprint from behind.
    if (d.sprinting) d.z += d.speed * dt;
    if (d.chaseT > C.CHASE_TIME) { d.mode = "tired"; g.events.push("evade"); }
  } else {
    d.facing = 1; d.sprinting = false;
    targetX = d.x;
    d.z += C.TIRED_SPEED * dt;
  }
  const dx = targetX - d.x;
  d.x += Math.sign(dx) * Math.min(Math.abs(dx), lat * dt);
  d.x = Math.max(-2.4, Math.min(2.4, d.x));

  if ((d.mode === "patrol" || d.mode === "approach") && p.z > d.z + 0.6) {
    // Slipping past an ambush on the remembered route is the core "outsmart" moment.
    if (d.mode === "approach") { g.outsmarted++; g.events.push("outsmart"); }
    d.mode = "chase"; d.chaseT = 0;
  }
  if (!wasSprinting && d.sprinting) g.events.push("sprint");

  // Capture: horizontal distance, a high jump vaults him.
  const ddx = d.x - p.x, ddz = d.z - p.z;
  if (d.mode !== "tired" && Math.hypot(ddx, ddz) < C.CAPTURE_R && p.y < 1.3) {
    if (g.tutorial) { d.mode = "tired"; d.z = p.z - 12; g.events.push("tuthit"); return; }
    // Caught: the loop resets, memories are kept.
    beginRewind(g, "Captured by DCP Dhanushkodi", "capture");
  }
}

export const dcpDistance = (g: Game) => Math.hypot(g.dcp.x - g.player.x, g.dcp.z - g.player.z);
/** 0..1 danger for HUD/audio. */
export const danger = (g: Game) => (g.dcp.mode === "tired" ? 0 : Math.max(0, Math.min(1, 1 - (dcpDistance(g) - 1.5) / 25)));
