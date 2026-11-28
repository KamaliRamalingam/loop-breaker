/** Scenery timing is derived from the simulation clock, never wall-clock time. */
export const RALLY_ZONES = [
  { name: "RALLY ENTRANCE", start: -20, end: 65 },
  { name: "CROWD CHECKPOINT", start: 65, end: 155 },
  { name: "MEDIA & SECURITY", start: 155, end: 270 },
  { name: "STAGE APPROACH", start: 270, end: 365 },
  { name: "EMERGENCY CONTROL", start: 365, end: 425 },
] as const;
export const RALLY_SIGNAL_TIME = 8;
export const SUSPECT_Z = 170;
export const CABLE_START_Z = 250;
export const rallySignal = (time: number) => time >= RALLY_SIGNAL_TIME && time < RALLY_SIGNAL_TIME + 0.8 && Math.floor((time - RALLY_SIGNAL_TIME) * 10) % 2 === 0;

/** The same story beats occur at the same simulation times after every reset. */
export const RALLY_BEATS = [
  { t: 0, name: "OBSERVE THE RALLY", event: "start" },
  { t: 4, name: "WATCH THE STAGE LIGHTS", event: "lights" },
  { t: RALLY_SIGNAL_TIME, name: "THE SIGNAL · SUSPECT MOVES", event: "signal" },
  { t: 12, name: "FOLLOW THE GLOWING CABLE", event: "cable" },
  { t: 16, name: "INCIDENT IMMINENT", event: "incident" },
] as const;
export const rallyMoment = (time: number) => [...RALLY_BEATS].reverse().find((beat) => time >= beat.t)?.name ?? RALLY_BEATS[0].name;
export const DEMO_CHECKPOINTS = [0, 65, 155, 270, 365] as const;