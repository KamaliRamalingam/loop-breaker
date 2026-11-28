import { describe, expect, it } from "vitest";
import { rallyMoment, rallySignal, RALLY_BEATS, RALLY_ZONES } from "./rally";
import { createGame, nextLoop, startGame } from "./sim";

describe("rally replay", () => {
  it("has five consecutive zones covering the entrance through the final control", () => {
    expect(RALLY_ZONES).toHaveLength(5);
    expect(RALLY_ZONES[0]?.start).toBeLessThanOrEqual(0);
    expect(RALLY_ZONES[4]?.end).toBeGreaterThanOrEqual(400);
    for (let i = 1; i < RALLY_ZONES.length; i++) expect(RALLY_ZONES[i]?.start).toBe(RALLY_ZONES[i - 1]?.end);
  });
  it("names deterministic story beats in observe-to-incident order", () => {
    expect(RALLY_BEATS.map((b) => b.t)).toEqual([0, 4, 8, 12, 16]);
    expect(rallyMoment(0)).toBe("OBSERVE THE RALLY");
    expect(rallyMoment(8.1)).toBe("THE SIGNAL · SUSPECT MOVES");
    expect(rallyMoment(16)).toBe("INCIDENT IMMINENT");
  });
  it("the stage signal flashes at eight seconds and replays after a rewind", () => {
    const g = createGame(); startGame(g); g.t = 8.01;
    expect(rallySignal(g.t)).toBe(true); expect(rallySignal(7.99)).toBe(false);
    expect(rallySignal(8.11)).toBe(false); expect(rallySignal(8.21)).toBe(true);
    expect(rallySignal(8.81)).toBe(false);
    nextLoop(g); expect(rallySignal(g.t)).toBe(false); g.t = 8.01;
    expect(rallySignal(g.t)).toBe(true);
  });
});