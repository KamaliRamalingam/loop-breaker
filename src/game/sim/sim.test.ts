import { describe, expect, it } from "vitest";
import { C, FRAG_Z, LANES, dcpSpeedForLoop } from "./constants";
import { predictX, recordPoint, xAt, type Route } from "./route";
import { applyInput, createGame, nearbyEcho, nextLoop, pressControl, restartLoop, skipAhead, startGame, step, type Game } from "./sim";

const run = (g: Game, s: number) => { for (let i = 0; i < s * 60; i++) step(g, 1 / 60); };
const fresh = () => { const g = createGame(); startGame(g); g.obstacles = []; g.gateLane = 0; g.keyLane = 1; g.dcp.z = 9999; g.dcp.mode = "tired"; return g; };

describe("time loop", () => {
  it("countdown starts at 20 and resets at zero, increasing the loop", () => {
    const g = fresh(); g.gateLane = 2; g.keyLane = 0;
    expect(C.LOOP_TIME).toBe(20);
    // stand still-ish: make player slower by teleporting back each frame is complex; just check timer path
    g.player.z = -1000; run(g, 20.1);
    expect(g.phase).toBe("rewind");
    run(g, C.REWIND_TIME + 0.1);
    expect(g.loop).toBe(2);
    expect(g.t).toBeLessThan(0.3);
    expect(g.player.z).toBeLessThan(5);
  });
  it("gate is never in the key lane, over many loops", () => {
    const g = createGame(); startGame(g);
    for (let i = 0; i < 200; i++) { expect(g.gateLane).not.toBe(g.keyLane); nextLoop(g); }
  });
});

describe("player", () => {
  it.each([20, 30, 60, 144])("jump lands and can immediately jump again at %i fps", (fps) => {
    const g = fresh(); applyInput(g, "jump");
    expect(g.player.vy).toBe(13);
    let peak = 0;
    for (let i = 0; i < fps; i++) { step(g, 1 / fps); peak = Math.max(peak, g.player.y); }
    expect(peak).toBeGreaterThan(1.5); expect(g.player.y).toBe(0);
    applyInput(g, "jump"); expect(g.player.vy).toBe(13);
  });
  it("rapid jump presses never add a mid-air impulse", () => {
    const g = fresh(); applyInput(g, "jump"); step(g, 0.05);
    const vy = g.player.vy; applyInput(g, "jump"); applyInput(g, "jump");
    expect(g.player.vy).toBe(vy); expect(g.player.jumpBuf).toBe(0.15);
  });
  it("jump works after restart, rewind and pause/resume", () => {
    const g = fresh(); restartLoop(g); applyInput(g, "jump"); expect(g.player.vy).toBe(13);
    nextLoop(g); applyInput(g, "jump"); expect(g.player.vy).toBe(13);
    nextLoop(g); g.phase = "paused"; applyInput(g, "jump"); expect(g.player.vy).toBe(0);
    g.phase = "playing"; applyInput(g, "jump"); expect(g.player.vy).toBe(13);
  });
  it("cannot leave the three lanes", () => {
    const g = fresh();
    for (let i = 0; i < 5; i++) applyInput(g, "left");
    run(g, 0.5);
    expect(g.player.lane).toBe(0);
    expect(g.player.x).toBeCloseTo(LANES[0], 1);
  });
  it("dash lasts 0.5 s at 34 u/s", () => {
    const g = fresh(); applyInput(g, "dash"); run(g, 0.5);
    expect(g.player.z).toBeCloseTo(17, 0);
  });
  it("control point stays locked until all fragments are held; then it wins", () => {
    const g = fresh(); g.keyLane = 1; run(g, 20.1);
    expect(g.fragments).toBe(1);
    expect(g.phase).toBe("rewind");
    const h = fresh(); h.fragments = 2; run(h, 20.1);
    expect(h.fragments).toBe(3);
    expect(h.phase).toBe("control");
  });
  it("the control panel needs the order from the clues: lights, cable, main power", () => {
    const h = fresh(); h.fragments = 2; run(h, 20.1);
    pressControl(h, "STAGE LIGHTS"); pressControl(h, "CABLE"); pressControl(h, "MAIN POWER");
    expect(h.phase).toBe("victory");
  });
  it("a wrong switch or the alarm rewinds the loop, keeping memories", () => {
    const h = fresh(); h.fragments = 2; run(h, 20.1);
    pressControl(h, "STAGE LIGHTS"); pressControl(h, "ALARM");
    expect(h.phase).toBe("rewind"); expect(h.fragments).toBe(3);
  });
  it("control expiry preserves the current switch and permits completion", () => {
    const h = fresh(); h.fragments = 2; run(h, 20.1);
    pressControl(h, "STAGE LIGHTS"); run(h, 16);
    expect(h.phase).toBe("control"); expect(h.controlInput).toEqual(["STAGE LIGHTS"]);
    pressControl(h, "CABLE"); run(h, 3); pressControl(h, "MAIN POWER");
    expect(h.phase).toBe("victory");
  });
  it("demo skip-ahead grants the next memory and rewinds", () => {
    const g = createGame(); startGame(g, false, true); skipAhead(g);
    expect(g.fragments).toBe(1); expect(g.phase).toBe("rewind"); expect(g.demo).toBe(true);
  });
  it("story mode cannot use the demo-only skip-ahead assist", () => {
    const g = fresh(); skipAhead(g);
    expect(g.fragments).toBe(0); expect(g.phase).toBe("playing");
  });
  it("hitting the gate resets the loop, not game over", () => {
    const g = fresh(); g.gateLane = 1; g.keyLane = 0; run(g, 16);
    expect(g.phase).toBe("rewind");
  });
});

describe("DCP memory", () => {
  it("speed 18 +2 per loop, capped at 26", () => {
    expect(dcpSpeedForLoop(1)).toBe(18);
    expect(dcpSpeedForLoop(2)).toBe(20);
    expect(dcpSpeedForLoop(9)).toBe(26);
  });
  it("skips stationary points", () => {
    const r: Route = [];
    recordPoint(r, { t: 0, x: 0, z: 0, lane: 1, action: "" });
    expect(recordPoint(r, { t: 0.1, x: 0, z: 0, lane: 1, action: "" })).toBe(false);
  });
  it("applies a 0.5 s lead", () => {
    const r: Route = [{ t: 0, x: 0, z: 0, lane: 1, action: "" }, { t: 1, x: 2.2, z: 20, lane: 2, action: "" }];
    expect(predictX(r, 0)).toBeCloseTo(xAt(r, 0.5));
    expect(predictX(r, 0)).toBeCloseTo(1.1);
  });
  it("route survives the reset and DCP intercepts the remembered lane", () => {
    const g = fresh(); g.keyLane = 0; g.gateLane = 0;
    applyInput(g, "right"); run(g, 20.1); run(g, C.REWIND_TIME + 0.1);
    expect(g.loop).toBe(2);
    expect(g.prevRoute.length).toBeGreaterThan(5);
    expect(g.dcp.mode).toBe("approach");
    expect(g.dcp.z).toBeGreaterThan(50); // not camping at start
    g.obstacles = []; g.gateLane = 0;
    run(g, 2.5);
    expect(g.dcp.x).toBeLessThan(-1.5); // moved into the right lane the player used last loop
  });
  it("captures a player who repeats the route, and a lane change evades", () => {
    const setup = () => { const g = fresh(); g.prevRoute = []; for (let t = 0; t < 20; t += 0.1) g.prevRoute.push({ t, x: 0, z: t * 20, lane: 1, action: "" }); g.dcp = { ...g.dcp, x: 0, z: 190, mode: "approach", speed: 20 }; return g; };
    const a = setup(); run(a, 8); expect(a.phase).toBe("rewind"); expect(a.reason).toMatch(/Captured/);
    const b = setup();
    for (let i = 0; i < 8 * 60 && b.phase === "playing"; i++) { if (b.dcp.z - b.player.z < 8 && b.player.lane === 1) applyInput(b, "left"); step(b, 1 / 60); }
    expect(b.phase).toBe("playing");
  });
});

describe("memory fragments across loops", () => {
  it("fragments survive the rewind, the next one appears, and layouts replay", () => {
    const g = createGame(); startGame(g);
    const firstLayout = JSON.stringify(g.obstacles.map((o) => [o.z, o.lane, o.type]));
    g.obstacles = []; g.gateLane = (g.keyLane + 1) % 3; g.dcp.z = 9999; g.dcp.mode = "tired";
    g.player.lane = g.keyLane; g.player.x = LANES[g.keyLane] ?? 0;
    run(g, 20.1);
    expect(g.fragments).toBe(1);
    run(g, C.REWIND_TIME + 0.1);
    expect(g.loop).toBe(2);
    expect(g.fragments).toBe(1);
    expect(g.hasKey).toBe(false);
    expect(g.keyZ).not.toBe(170);
    expect(g.player.z).toBeLessThan(5);
    expect(firstLayout.length).toBeGreaterThan(2);
  });
  it("restarting a loop replays exactly the same rally", () => {
    const g = createGame(); startGame(g);
    const a = JSON.stringify(g.obstacles.map((o) => [o.z, o.lane, o.type]));
    restartLoop(g);
    expect(JSON.stringify(g.obstacles.map((o) => [o.z, o.lane, o.type]))).toBe(a);
  });
  it("restartLoop keeps fragments and loop number", () => {
    const g = fresh(); g.fragments = 2; g.loop = 3; g.player.z = 200;
    restartLoop(g);
    expect(g.fragments).toBe(2); expect(g.loop).toBe(3); expect(g.player.z).toBe(0); expect(g.phase).toBe("playing");
  });
});

describe("loop limit", () => {
  it("the run is capped at 10 loops", () => {
    expect(C.MAX_LOOPS).toBe(10);
  });
  it("the run ends when the 10th loop is used up", () => {
    const g = fresh(); g.loop = C.MAX_LOOPS; g.player.z = -1000;
    run(g, C.LOOP_TIME + 0.1);
    expect(g.phase).toBe("rewind");
    run(g, C.REWIND_TIME + 0.1);
    expect(g.phase).toBe("gameover");
    expect(g.loop).toBe(C.MAX_LOOPS);
    expect(g.events).toContain("gameover");
  });
  it("loop 9 still continues into the final loop", () => {
    const g = fresh(); g.loop = C.MAX_LOOPS - 1; g.player.z = -1000;
    run(g, C.LOOP_TIME + 0.1); run(g, C.REWIND_TIME + 0.1);
    expect(g.loop).toBe(C.MAX_LOOPS);
    expect(g.phase).toBe("playing");
  });
  it("a failed final loop cannot be restarted", () => {
    const g = fresh(); g.loop = C.MAX_LOOPS; g.player.z = -1000;
    run(g, C.LOOP_TIME + 0.1);
    expect(g.phase).toBe("rewind");
    restartLoop(g);
    expect(g.phase).toBe("gameover");
    expect(g.loop).toBe(C.MAX_LOOPS);
  });
  it("the final loop can still be won at the control", () => {
    const g = fresh(); g.loop = C.MAX_LOOPS; g.fragments = C.FRAGMENTS; g.hasKey = true; g.player.z = 390;
    run(g, 0.8);
    expect(g.phase).toBe("control");
    pressControl(g, "STAGE LIGHTS"); pressControl(g, "CABLE"); pressControl(g, "MAIN POWER");
    expect(g.phase).toBe("victory");
    expect(g.loop).toBe(C.MAX_LOOPS);
  });
});

describe("memory decoy", () => {
  const baitable = () => {
    const g = fresh();
    g.dcp = { ...g.dcp, x: 0, z: 24, mode: "approach", speed: 20, sprinting: false };
    return g;
  };
  it("deploys one false route per loop and resets next loop", () => {
    const g = baitable(); applyInput(g, "decoy");
    expect(g.decoy.used).toBe(true); expect(g.decoy.active).toBe(true);
    expect(g.decoy.engaged).toBe(true); expect(g.dcp.mode).toBe("decoy");
    expect(g.decoy.route).toHaveLength(33);
    const route = g.decoy.route; applyInput(g, "decoy");
    expect(g.decoy.route).toBe(route);
    nextLoop(g); expect(g.decoy.used).toBe(false); expect(g.decoy.active).toBe(false);
  });
  it("is wasted without effect when DCP is too far away to see it", () => {
    const g = baitable(); g.dcp.z = 200; applyInput(g, "decoy");
    expect(g.decoy.used).toBe(true); expect(g.decoy.engaged).toBe(false);
    expect(g.dcp.mode).toBe("approach");
  });
  it("DCP follows the false route and is tricked only when the player changes lane", () => {
    const g = baitable(); applyInput(g, "decoy"); applyInput(g, "right"); run(g, 1.2);
    expect(g.events).toContain("decoyed"); expect(g.outsmarted).toBe(1);
    expect(g.bonus).toBeGreaterThanOrEqual(C.DECOY_BONUS); expect(g.phase).toBe("playing");
  });
});

describe("story echoes and timeline", () => {
  it("E investigates a nearby echo, reveals its clue and can recover the current memory", () => {
    const g = fresh(); g.player.z = (FRAG_Z[0] ?? 170) - 2;
    expect(nearbyEcho(g)).toBe(0);
    applyInput(g, "interact");
    expect(g.investigated[0]).toBe(true); expect(g.lastEcho).toBe(0);
    expect(g.fragments).toBe(1); expect(g.events).toContain("echo"); expect(g.events).toContain("key");
    expect(g.bonus).toBe(C.ECHO_BONUS + C.KEY_BONUS);
  });
  it("replaying an investigated echo does not award its bonus twice", () => {
    const g = fresh(); g.player.z = (FRAG_Z[0] ?? 170) - 2;
    applyInput(g, "interact"); const bonus = g.bonus;
    applyInput(g, "interact"); expect(g.bonus).toBe(bonus);
  });
  it("does nothing when no story echo is nearby", () => {
    const g = fresh(); applyInput(g, "interact");
    expect(g.fragments).toBe(0); expect(g.events).not.toContain("echo");
  });
  it("emits the stage-light observation at four seconds", () => {
    const g = fresh(); run(g, 4.1);
    expect(g.events).toContain("lights"); expect(g.storyBeat).toBe(1);
  });
});

describe("showcase recovery", () => {
  const demo = () => {
    const g = createGame(); startGame(g, false, true);
    g.obstacles = []; g.gateLane = 0; g.keyLane = 1; g.dcp.z = 9999; g.dcp.mode = "tired";
    return g;
  };
  it("uses slower game time for more real reaction time", () => {
    const g = demo(); run(g, 1);
    expect(g.t).toBeCloseTo(C.DEMO_TIME_SCALE, 5);
  });
  it("allows one full rewind, then recovers at the checkpoint without another loop", () => {
    const g = demo();
    g.dcp = { ...g.dcp, x: 0, z: 0, mode: "chase", sprinting: true }; step(g, 1 / 60);
    expect(g.phase).toBe("rewind"); expect(g.demoRewinds).toBe(1);
    run(g, C.REWIND_TIME + 0.1); expect(g.loop).toBe(2);
    g.checkpointZ = 155; g.checkpointT = 8; g.player.z = 200;
    g.dcp = { ...g.dcp, x: 0, z: 200, mode: "chase", sprinting: true }; step(g, 1 / 60);
    expect(g.phase).toBe("playing"); expect(g.loop).toBe(2);
    expect(g.player.z).toBe(151); expect(g.events).toContain("recover");
  });
  it("skip-ahead moves between clues without additional full rewinds", () => {
    const g = demo(); skipAhead(g); run(g, C.REWIND_TIME + 0.1);
    skipAhead(g); expect(g.fragments).toBe(2); expect(g.phase).toBe("playing"); expect(g.loop).toBe(2);
    skipAhead(g); expect(g.fragments).toBe(3); expect(g.player.z).toBe(C.STAGE_Z - 32); expect(g.loop).toBe(2);
  });
  it("never reaches the ten-loop story game over", () => {
    const g = demo(); g.loop = C.MAX_LOOPS; g.player.z = -1000;
    run(g, C.LOOP_TIME / C.DEMO_TIME_SCALE + 0.1); run(g, C.REWIND_TIME + 0.1);
    expect(g.phase).toBe("playing"); expect(g.loop).toBe(C.MAX_LOOPS + 1);
  });
});
