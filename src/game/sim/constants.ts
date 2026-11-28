// World scale: 1 unit ~ 1 metre. Player runs +z, stage at z = 400.
// Chase camera looks along +z: positive x projects to screen-left.
export const LANES = [2.2, 0, -2.2] as const;
export const C = {
  STAGE_Z: 400,
  RUN: 20,
  DASH: 34,
  DASH_TIME: 0.5,
  DASH_COOLDOWN: 2,
  LOOP_TIME: 20,
  /** Hard run limit: the story ends when this many loops are used up. */
  MAX_LOOPS: 10,
  KEY_Z: 250,
  GATE_Z: 300,
  DCP_BASE: 18,
  DCP_STEP: 2,
  DCP_MAX: 26,
  SPRINT_R: 8,
  CAPTURE_R: 1.5,
  LEAD: 0.5,
  SAMPLE: 0.1,
  GRAVITY: -38,
  JUMP_V: 13,
  SLIDE_TIME: 0.7,
  LANE_DAMP: 16,
  DCP_LAT: 6,
  CHASE_TIME: 3,
  TIRED_SPEED: 10,
  REWIND_TIME: 2.6,
  REWIND_FREEZE: 0.35,
  FRAGMENTS: 3,
  LOW_H: 0.9,
  HIGH_BOTTOM: 1.2,
  JUMP_BUFFER: 0.15,
  PASS_BONUS: 25,
  SKILL_BONUS: 50,
  LOOP_BONUS: 150,
  KEY_BONUS: 500,
  TUT_SLOW: 0.25,
  CONTROL_TIME: 15,
  DEMO_DCP_SLOW: 4,
  /** Showcase runs in slow motion: the same 20 game-seconds allow more real reaction time. */
  DEMO_TIME_SCALE: 0.8,
  DECOY_TIME: 3.2,
  DECOY_RANGE: 65,
  DECOY_BONUS: 250,
  ECHO_WINDOW: 10,
  ECHO_BONUS: 150,
} as const;

export const dcpSpeedForLoop = (loop: number) =>
  Math.min(C.DCP_BASE + C.DCP_STEP * (loop - 1), C.DCP_MAX);

export const loopsLeft = (loop: number) => Math.max(0, C.MAX_LOOPS - loop);

/** 1 easy … 4 extreme; drives obstacle patterns. */
export const difficultyTier = (loop: number) => (loop <= 1 ? 1 : loop <= 3 ? 2 : loop <= 5 ? 3 : 4);
export const DIFFICULTY_NAMES = ["", "EASY", "MEDIUM", "HARD", "EXTREME"] as const;

/** Memory Fragment positions by index: deterministic so loops can be learned. */
export const FRAG_Z = [170, 250, 335] as const;
export const FRAG_INFO = [
  { name: "THE SIGNAL", clue: "A man in a black cap waits for the STAGE LIGHTS to flash — that is his signal.", step: "1st: STAGE LIGHTS", color: "#3dd6ff" },
  { name: "THE CABLE", clue: "DCP guards the route you took last time. A CABLE runs from the lights to the control.", step: "2nd: CABLE", color: "#ff4fd8" },
  { name: "THE SWITCH", clue: "Finish with MAIN POWER. Never touch the ALARM — it starts a stampede.", step: "3rd: MAIN POWER", color: "#7cff6b" },
] as const;
/** Emergency control panel: the clues name the correct order; the rest are decoys. */
export const CONTROLS = ["ALARM", "STAGE LIGHTS", "SPEAKERS", "CABLE", "MAIN POWER"] as const;
export type ControlId = (typeof CONTROLS)[number];
export const CONTROL_ANSWER: readonly ControlId[] = ["STAGE LIGHTS", "CABLE", "MAIN POWER"];

/** Deterministic PRNG so a session replays the same rally. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
