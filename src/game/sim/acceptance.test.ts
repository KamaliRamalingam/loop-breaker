import { describe, expect, it } from "vitest";
import { C, LANES, loopsLeft, seeded } from "./constants";
import { swipeCommand } from "./keyboard";
import { generateObstacles } from "./obstacles";
import { applyInput, createGame, nextLoop, pressControl, startGame, step } from "./sim";

describe("November gameplay acceptance", () => {
  it.each([1, 2, 3])("steers left then twice right from the first second of loop %i", (loop) => {
    const g = createGame(() => 0.123); startGame(g);
    for (let i = 1; i < loop; i++) nextLoop(g);
    step(g, 0.05); step(g, 0.05);
    expect(C.LOOP_TIME - g.t).toBeCloseTo(19.9);
    applyInput(g, "left"); expect(g.player.lane).toBe(0);
    for (let i = 0; i < 6; i++) step(g, 0.05);
    expect(g.player.x).toBeGreaterThan(2); // +z camera projects +x to the left
    applyInput(g, "right"); applyInput(g, "right"); expect(g.player.lane).toBe(2);
    for (let i = 0; i < 6; i++) step(g, 0.05);
    expect(g.player.x).toBeLessThan(-2);
    expect(LANES).toEqual([2.2, 0, -2.2]);
  });
  it("loop 4/10 has six future loops left", () => {
    expect(loopsLeft(4)).toBe(6); expect(loopsLeft(10)).toBe(0);
  });
  it("dash lasts 0.5 seconds, increases speed, and emits its feedback event", () => {
    const g = createGame(() => 0.123); startGame(g); applyInput(g, "dash");
    expect(g.player.dash).toBe(0.5); expect(g.events).toContain("dash");
    for (let i = 0; i < 10; i++) step(g, 0.05);
    expect(g.player.z).toBeCloseTo(17); expect(g.player.dash).toBeCloseTo(0);
  });
  it("Q and E never refund time, and cinematic rewind freezes time until the full reset", () => {
    const g = createGame(() => 0.123); startGame(g);
    for (let i = 0; i < 4; i++) step(g, 0.05);
    const t = g.t; applyInput(g, "decoy"); applyInput(g, "interact");
    expect(g.t).toBe(t);
    g.phase = "rewind"; g.rewindFrom = { t, x: 0, z: 4, dz: 100 };
    for (let i = 0; i < 40; i++) { step(g, 0.05); expect(g.t).toBe(t); }
    for (let i = 0; i < 14; i++) step(g, 0.05);
    expect(g.loop).toBe(2); expect(g.t).toBeLessThan(0.1);
  });
  it("showcase skip and checkpoint recovery cannot partially refund time", () => {
    const g = createGame(() => 0.123); startGame(g, false, true);
    g.demoRewinds = 1; g.checkpointZ = 0; g.checkpointT = 0; g.t = 2;
    g.dcp.x = g.player.x; g.dcp.z = g.player.z; g.dcp.mode = "chase";
    step(g, 0.05); expect(g.events).toContain("recover"); expect(g.t).toBeGreaterThanOrEqual(2);
  });
  it("switch budget is at least 15 seconds and permits three-second gaps", () => {
    expect(C.CONTROL_TIME).toBeGreaterThanOrEqual(15);
    const g = createGame(); startGame(g); g.phase = "control";
    for (const id of ["STAGE LIGHTS", "CABLE", "MAIN POWER"] as const) {
      for (let i = 0; i < 60; i++) step(g, 0.05);
      pressControl(g, id);
    }
    expect(g.phase).toBe("victory"); expect(g.controlInput).toHaveLength(3);
  });
  it("opening centre lane has no obstacle before 55m in any loop", () => {
    for (let loop = 1; loop <= 10; loop++) for (let seed = 0; seed < 30; seed++) {
      const obstacles = generateObstacles(loop, seed % 3, seeded(seed));
      expect(obstacles.some((o) => o.z < 55 && o.lane === 1)).toBe(false);
    }
  });
  it.each([[80, 0, "right"], [-80, 0, "left"], [0, -80, "jump"], [0, 80, "slide"]] as const)("swipe %i,%i invokes %s", (dx, dy, action) => {
    expect(swipeCommand(dx, dy)).toBe(action);
  });
});