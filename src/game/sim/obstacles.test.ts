import { describe, expect, it } from "vitest";
import { C, LANES } from "./constants";
import { AVOID, generateObstacles } from "./obstacles";
import { applyInput, createGame, startGame, step, type Game } from "./sim";

const run = (g: Game, s: number) => { for (let i = 0; i < s * 60 && g.phase === "playing"; i++) step(g, 1 / 60); };
const fresh = () => { const g = createGame(); startGame(g); g.obstacles = []; g.gateLane = 0; g.keyLane = 1; g.dcp.z = -9999; g.dcp.mode = "tired"; return g; };

describe("obstacle patterns", () => {
  it("every row leaves a way through and the key lane stays open near the key", () => {
    for (let loop = 1; loop <= 8; loop++) for (let n = 0; n < 40; n++) {
      const keyLane = n % 3;
      const obs = generateObstacles(loop, keyLane, Math.random);
      const rows = new Map<number, typeof obs>();
      for (const o of obs) rows.set(o.z, [...(rows.get(o.z) ?? []), o]);
      for (const [z, row] of rows) {
        const lanesBlocked = row.filter((o) => AVOID[o.type] === "lane").map((o) => o.lane);
        expect(new Set(lanesBlocked).size).toBeLessThan(3);
        expect(Math.abs(z - C.GATE_Z)).toBeGreaterThanOrEqual(13);
        if (Math.abs(z - C.KEY_Z) < 14) expect(row.some((o) => o.lane === keyLane && o.type !== "patrol" && o.type !== "cart")).toBe(false);
      }
    }
  });
  it("gets denser and adds moving hazards in later loops", () => {
    const avg = (loop: number) => { let s = 0; for (let i = 0; i < 30; i++) s += generateObstacles(loop, 1, Math.random).length; return s / 30; };
    expect(avg(5)).toBeGreaterThan(avg(1));
    const types = new Set(Array.from({ length: 30 }, () => generateObstacles(5, 1, Math.random)).flat().map((o) => o.type));
    for (const t of ["low", "fence", "high", "block", "checkpoint", "cart", "patrol"]) expect(types.has(t as never)).toBe(true);
    const easy = new Set(Array.from({ length: 30 }, () => generateObstacles(1, 1, Math.random)).flat().map((o) => o.type));
    expect(easy.has("patrol")).toBe(false);
    expect(easy.has("cart")).toBe(false);
  });
});

describe("collisions", () => {
  const withObs = (type: "low" | "high" | "block") => { const g = fresh(); g.obstacles = [{ z: 30, lane: 1, type, x: LANES[1], phase: 0, laneB: 1, passed: false }]; return g; };
  it("jumping clears a low barricade and scores a skill bonus once", () => {
    const g = withObs("low"); run(g, 1.2); applyInput(g, "jump"); run(g, 1);
    expect(g.phase).toBe("playing"); expect(g.bonus).toBe(C.SKILL_BONUS);
  });
  it("running into a low barricade resets the loop", () => { const g = withObs("low"); run(g, 2); expect(g.phase).toBe("rewind"); });
  it("sliding under a beam is safe; standing is a hit", () => {
    const a = withObs("high"); run(a, 1.3); applyInput(a, "slide"); run(a, 1); expect(a.phase).toBe("playing");
    const b = withObs("high"); run(b, 2); expect(b.phase).toBe("rewind");
  });
  it("a roadblock can only be avoided by changing lanes", () => {
    const a = withObs("block"); run(a, 1.2); applyInput(a, "jump"); run(a, 1); expect(a.phase).toBe("rewind");
    const b = withObs("block"); applyInput(b, "left"); run(b, 2); expect(b.phase).toBe("playing");
  });
  it("jump pressed just before landing is buffered", () => {
    const g = fresh(); applyInput(g, "jump"); run(g, 0.6); applyInput(g, "jump"); run(g, 0.15);
    expect(g.player.vy).toBeGreaterThan(0);
  });
  it("key is collected once and only in its lane", () => {
    const g = fresh(); g.keyLane = 2; g.gateLane = 0; run(g, 13); expect(g.hasKey).toBe(false);
    const h = fresh(); h.keyLane = 1; h.gateLane = 0; run(h, 13); expect(h.hasKey).toBe(true);
  });
});

describe("tutorial", () => {
  it("slows time at each lesson, never times out, and finishes at the stage", () => {
    const g = createGame(); startGame(g, true);
    let sawSlow = false;
    for (let i = 0; i < 60 * 60 && g.phase === "playing"; i++) {
      step(g, 1 / 60);
      if (g.slowmo) { sawSlow = true;
        const s = g.tutStep;
        if (s === 0) applyInput(g, "left"); if (s === 1) applyInput(g, "jump"); if (s === 2) applyInput(g, "slide"); if (s === 3) applyInput(g, "dash");
        if (s === 4) { applyInput(g, "right"); applyInput(g, "right"); }
      }
    }
    expect(sawSlow).toBe(true);
    expect(g.phase).toBe("tutdone");
  });
});
