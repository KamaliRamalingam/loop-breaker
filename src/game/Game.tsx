import { Button } from "@/components/ui/button";
import { Canvas } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useCallback, useEffect, useRef, useState } from "react";
import { audio } from "./audio/audio";
import { C, CONTROLS, CONTROL_ANSWER, DIFFICULTY_NAMES, FRAG_INFO, loopsLeft, dcpSpeedForLoop, difficultyTier } from "./sim/constants";
import { TUTORIAL, applyInput, createGame, danger, dcpDistance, nearbyEcho, objective, pressControl, restartLoop, skipAhead, startGame, step, type GameEvent, type Input, type Phase } from "./sim/sim";
import { rallyMoment } from "./sim/rally";
import { Scene } from "./scene/Scene";
import { World } from "./scene/World";
import { keyboardCode, keyboardCommand, KeyPresses } from "./sim/keyboard";

type Hud = { phase: Phase; loop: number; time: number; score: number; hasKey: boolean; danger: number; dist: number; dcpSpeed: number; reason: string; memory: boolean; dashReady: boolean; lane: number; keyLane: number; keyDistance: number; dashing: boolean; tutorial: boolean; prompt: string; slowmo: boolean; tier: number; fragments: number; objTitle: string; objDetail: string; dcpMode: string; demo: boolean; controlLeft: number; controlDone: number; decoyUsed: boolean; decoyActive: boolean; echo: number; moment: string; demoRewinds: number; outsmarted: number };
const TUT_KEY = "maanaadu-tutorial-done";
const BEST = "maanaadu-best";
const PROGRESS = "maanaadu-best-progress";

function webglOk() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") ?? c.getContext("webgl")); } catch { return false; }
}

export default function Game() {
  const [initialGame] = useState(() => createGame());
  const gameRef = useRef(initialGame);
  const [loopId, setLoopId] = useState(1);
  const [hud, setHud] = useState<Hud>(() => snap());
  const [best, setBest] = useState(0);
  const [flash, setFlash] = useState<"" | "red" | "white" | "gold">("");
  const [toast, setToast] = useState("");
  const [settings, setSettings] = useState(audio.settings);
  const [ready, setReady] = useState(false);
  const [gl, setGl] = useState(true);
  const [screen, setScreen] = useState<"" | "howto">("");
  const [confirmExit, setConfirmExit] = useState(false);
  const [bestProgress, setBestProgress] = useState(0);
  const [lastFrag, setLastFrag] = useState(-1);
  const [coach, setCoach] = useState<{ title: string; text: string } | null>(null);
  const [showcaseIntro, setShowcaseIntro] = useState(false);
  const coachSeen = useRef(new Set<string>());
  const coachTimer = useRef<number | undefined>(undefined);
  /** Demo mode: explain each mechanic the first time it appears. */
  const explain = (id: string, title: string, text: string) => {
    if (!gameRef.current.demo || coachSeen.current.has(id)) return;
    coachSeen.current.add(id); setCoach({ title, text });
    window.clearTimeout(coachTimer.current); coachTimer.current = window.setTimeout(() => setCoach(null), 5200);
  };
  const lastHud = useRef(0);
  const keyPresses = useRef(new KeyPresses());

  function snap(): Hud {
    const g = gameRef.current;
    return { phase: g.phase, loop: g.loop, time: Math.max(0, C.LOOP_TIME - g.t), score: g.score, hasKey: g.hasKey, danger: danger(g), dist: dcpDistance(g), dcpSpeed: dcpSpeedForLoop(g.loop), reason: g.reason, memory: g.prevRoute.length > 0, dashReady: g.player.dashCd <= 0, lane: g.player.lane, keyLane: g.keyLane, keyDistance: Math.max(0, g.keyZ - g.player.z), dashing: g.player.dash > 0, tutorial: g.tutorial, prompt: TUTORIAL[g.tutStep]?.prompt ?? "", slowmo: g.slowmo, tier: difficultyTier(g.loop), fragments: g.fragments, ...(() => { const o = objective(g); return { objTitle: o.title, objDetail: o.detail }; })(), dcpMode: g.dcp.mode, demo: g.demo, controlLeft: Math.max(0, C.CONTROL_TIME - g.controlT), controlDone: g.controlInput.length, decoyUsed: g.decoy.used, decoyActive: g.decoy.active, echo: nearbyEcho(g), moment: rallyMoment(g.t), demoRewinds: g.demoRewinds, outsmarted: g.outsmarted };
  }

  useEffect(() => {
    setGl(webglOk());
    setSettings(audio.load());
    setBest(Number(localStorage.getItem(BEST) ?? 0) || 0);
    setBestProgress(Number(localStorage.getItem(PROGRESS) ?? 0) || 0);
    if (import.meta.env.DEV) {
      (window as unknown as { __game: unknown }).__game = {
        get g() { return gameRef.current; },
        sim: (s: number) => { for (let i = 0; i < s * 60; i++) step(gameRef.current, 1 / 60); },
        input: (i: Input) => applyInput(gameRef.current, i),
      };
    }
  }, []);

  const toastTimer = useRef<number | undefined>(undefined);
  const showToast = (t: string) => { setToast(t); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(""), 1600); };

  const onEvents = useCallback((evs: GameEvent[]) => {
    const g = gameRef.current;
    for (const e of evs) {
      if (e === "key") {
        setFlash("gold");
        if (g.tutorial) showToast("MEMORY FRAGMENT!");
        else { const i = g.fragments - 1; setLastFrag(i); window.setTimeout(() => setLastFrag(-1), 3200); showToast(`MEMORY ${g.fragments}/${C.FRAGMENTS}`); if (!g.demo) setBestProgress((b) => { const nb = Math.max(b, g.fragments); try { localStorage.setItem(PROGRESS, String(nb)); } catch { /* ignore */ } return nb; }); }
      }
      if (e === "echo") { setLastFrag(g.lastEcho); window.setTimeout(() => setLastFrag(-1), 3200); showToast("MEMORY ECHO — CLUE REVEALED"); }
      if (e === "decoy") { setFlash("white"); showToast(g.decoy.engaged ? "DECOY DEPLOYED — CHANGE LANE!" : "DECOY DEPLOYED — DCP IS TOO FAR"); explain("decoy", "MEMORY DECOY", "The magenta ghost keeps your old lane. Switch lanes now: DCP must physically reach the false route, and this works only once per loop."); }
      if (e === "decoyed") { setFlash("gold"); showToast("YOU TRICKED DCP! +250"); explain("decoyed", "MEMORY USED AGAINST HIM", "He followed your false route while you escaped on another. Your knowledge beat his prediction."); }
      if (e === "recover") { setFlash("white"); showToast("SHOWCASE CHECKPOINT — QUICK RECOVERY"); }
      if (e === "signal") showToast("THE SIGNAL — WATCH THE MAN IN BLACK");
      if (e === "cable") showToast("THE CABLE LEADS TO EMERGENCY CONTROL");
      if (e === "incident") showToast("INCIDENT IMMINENT — INTERVENE NOW");
      if (e === "unlock") { window.setTimeout(() => showToast("EMERGENCY CONTROL UNLOCKED!"), 1700); explain("unlock", "ALL MEMORIES FOUND", "Now reach the Emergency Control at the stage and use the clues to stop the incident."); }
      if (e === "memory") { showToast("DCP REMEMBERS YOUR LAST ROUTE!"); explain("ghost", "YOUR GHOST + HIS MEMORY", "The cyan ghost replays your last loop exactly. DCP walks to where the ghost goes, so take a different lane to beat him."); }
      if (e === "outsmart") { showToast(g.loop > 1 ? "NEW ROUTE DETECTED — YOU ESCAPED!" : "YOU SLIPPED PAST HIM!"); if (g.loop > 1) explain("outsmart", "YOU OUTSMARTED HIM", "DCP only knows what you did last time. Changing your route is how you win."); }
      if (e === "control") { setFlash("gold"); explain("control", "FINAL CHALLENGE", "Press the switches in the order your 3 memories revealed. A wrong switch resets the loop."); }
      if (e === "skip") setFlash("white");
      if (e === "warn") showToast("HE IS WAITING ON YOUR OLD ROUTE!");
      if (e === "rewind") { setFlash("white"); explain("rewind", "TIME RESETS", "Everything goes back to the first second, but the memories you found stay with you."); }
      if (e === "start" && g.demo) explain("start", "TRAPPED IN 20 SECONDS", "Dodge the obstacles and run into the glowing memory fragment. When the clock hits zero, time rewinds.");
      if (e === "loop") { keyPresses.current.clear(); setLoopId((n) => n + 1); } // world rebuilt exactly when the sim starts the next loop (pause-safe)
      if (e === "hit" || e === "gate") setFlash("red");
      if (e === "capture") { setFlash("red"); audio.playing = false; }
      if (e === "gameover") { setFlash("red"); audio.playing = false; showToast("OUT OF LOOPS"); }
      if (e === "evade") showToast("EVADED!");
      if (e === "sprint" && g.loop > 1 && !g.tutorial) showToast("HE ANTICIPATED YOUR MOVE!");
      if (e === "start") setLoopId((n) => n + 1);
      if (e === "tuthit") { setFlash("red"); showToast("TRY AGAIN"); }
      if (e === "tutstep") showToast("NICE!");
      if (e === "skill") showToast("+50 CLEAN!");
      if (e === "tutdone") { try { localStorage.setItem(TUT_KEY, "1"); } catch { /* ignore */ } audio.playing = false; }
    }
    if (!g.demo && (g.phase === "gameover" || g.phase === "victory")) {
      setBest((b) => { const nb = Math.max(b, g.score); localStorage.setItem(BEST, String(nb)); return nb; });
    }
    setHud(snap());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onFrame = useCallback(() => {
    if (!ready) { setReady(true); }
    const now = performance.now();
    if (now - lastHud.current > 100) { lastHud.current = now; setHud(snap()); }
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!flash) return; const t = window.setTimeout(() => setFlash(""), 350); return () => window.clearTimeout(t); }, [flash]);

  // Focused buttons/sliders would swallow Space and arrow keys: always hand focus back to the game.
  const focusGame = () => { keyPresses.current.clear(); const el = document.activeElement; if (el instanceof HTMLElement) el.blur(); };
  const launch = useCallback((tutorial: boolean, demo = false) => {
    audio.init(); audio.resume(); audio.playing = true;
    focusGame(); setScreen(""); setConfirmExit(false); setShowcaseIntro(false);
    coachSeen.current.clear(); setCoach(null);
    startGame(gameRef.current, tutorial, demo); setHud(snap());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const start = useCallback(() => {
    launch(false);
  }, [launch]);
  const play = useCallback(() => launch(false, gameRef.current.demo), [launch]);
  const demo = useCallback(() => {
    launch(false, true);
    gameRef.current.phase = "paused";
    audio.playing = false;
    setShowcaseIntro(true); setHud(snap());
  }, [launch]); // eslint-disable-line react-hooks/exhaustive-deps
  const beginShowcase = useCallback(() => {
    gameRef.current.phase = "playing";
    setShowcaseIntro(false); audio.resume(); audio.playing = true; focusGame(); setHud(snap());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tutorial = useCallback(() => launch(true), [launch]);
  const skipTutorial = useCallback(() => { try { localStorage.setItem(TUT_KEY, "1"); } catch { /* ignore */ } launch(false); }, [launch]);
  const pausedFrom = useRef<Phase>("playing");
  const pause = useCallback(() => {
    const g = gameRef.current;
    keyPresses.current.clear();
    if (g.phase === "playing" || g.phase === "rewind" || g.phase === "control") { pausedFrom.current = g.phase; g.phase = "paused"; audio.playing = false; audio.suspend(); }
    setHud(snap());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const resume = useCallback(() => {
    const g = gameRef.current;
    if (g.phase === "paused") { g.phase = pausedFrom.current; audio.resume(); audio.playing = true; focusGame(); }
    setShowcaseIntro(false); setConfirmExit(false); setHud(snap());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const togglePause = useCallback(() => { if (gameRef.current.phase === "paused") resume(); else pause(); }, [pause, resume]);
  const restart = useCallback(() => {
    const g = gameRef.current;
    audio.resume(); audio.playing = true; focusGame(); setConfirmExit(false);
    if (g.phase === "gameover" || g.phase === "victory" || g.phase === "tutdone" || g.phase === "menu") return launch(false);
    restartLoop(g); setHud(snap());
  }, [launch]); // eslint-disable-line react-hooks/exhaustive-deps
  const askExit = useCallback(() => { pause(); setConfirmExit(true); }, [pause]);
  const exitToMenu = useCallback(() => {
    const g = gameRef.current;
    audio.playing = false; audio.resume();
    gameRef.current = createGame(); void g;
    setConfirmExit(false); setScreen(""); setLoopId((n) => n + 1); setHud(snap());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleMute = useCallback(() => { audio.settings = { ...audio.settings, muted: !audio.settings.muted }; audio.save(); setSettings(audio.settings); }, []);

  // Capture before focused UI can swallow arrows; only active gameplay accepts movement.
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || !!t.closest("input, textarea, select"));
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || typing(document.activeElement) || e.ctrlKey || e.metaKey || e.altKey) return;
      const code = keyboardCode(e);
      const g = gameRef.current;
      const command = keyboardCommand(code);
      const active = g.phase === "playing" || g.phase === "rewind" || g.phase === "paused" || g.phase === "control";
      if (!active || confirmExit || screen) return;
      if (command || (g.phase === "control" && /^Digit[1-5]$/.test(code))) e.preventDefault();
      if (!keyPresses.current.press(code, e.repeat)) return;
      if (command === "mute") { toggleMute(); return; }
      if (command === "restart") { restart(); return; }
      if (command === "pause") { togglePause(); return; }
      if (g.phase === "control" && /^Digit[1-5]$/.test(code)) { const id = CONTROLS[Number(code.slice(5)) - 1]; if (id) pressControl(g, id); return; }
      if (command && g.phase === "playing") applyInput(g, command);
    };
    const onUp = (e: KeyboardEvent) => { keyPresses.current.release(keyboardCode(e)); };
    const clear = () => keyPresses.current.clear();
    const onVis = () => { clear(); if (document.hidden && gameRef.current.phase === "playing") togglePause(); };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", onVis);
    return () => { clear(); window.removeEventListener("keydown", onKey, true); window.removeEventListener("keyup", onUp, true); window.removeEventListener("blur", clear); document.removeEventListener("visibilitychange", onVis); };
  }, [togglePause, toggleMute, restart, confirmExit, screen]);

  // touch
  const touch = useRef({ x: 0, y: 0, t: 0, lastTap: 0 });
  const onTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; if (t) touch.current = { ...touch.current, x: t.clientX, y: t.clientY, t: performance.now() }; };
  const stop = { onTouchStart: (e: React.TouchEvent) => e.stopPropagation(), onTouchEnd: (e: React.TouchEvent) => e.stopPropagation(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = e.changedTouches[0]; if (!t) return;
    const dx = t.clientX - touch.current.x, dy = t.clientY - touch.current.y;
    const g = gameRef.current;
    if (g.phase !== "playing") return;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 30) applyInput(g, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy < 0 ? "jump" : "slide");
    else { const now = performance.now(); if (now - touch.current.lastTap < 300) applyInput(g, "dash"); touch.current.lastTap = now; }
  };

  const updateSettings = (s: Partial<typeof settings>) => { audio.settings = { ...audio.settings, ...s }; audio.save(); setSettings(audio.settings); };

  if (!gl) return <div className="flex min-h-screen items-center justify-center bg-background p-6 text-center text-foreground"><div><h1 className="font-display text-3xl text-gold">LOOP BREAKER</h1><p className="mt-4">Your browser couldn't start 3D graphics (WebGL). Try enabling hardware acceleration or another browser.</p></div></div>;

  const h = hud;
  const g0 = gameRef.current;
  const inRun = h.phase === "playing" || h.phase === "rewind";
  const showHud = inRun || h.phase === "paused" || h.phase === "control";
  const final = h.time <= 5 && h.phase === "playing" && !h.tutorial;
  const progress = Math.min(1, g0.player.z / C.STAGE_Z);
  const unlocked = h.fragments >= C.FRAGMENTS;
  const showcaseStage = h.phase === "victory" ? 7 : h.phase === "control" ? 6 : h.fragments >= C.FRAGMENTS ? 5 : h.loop > 1 && h.fragments >= 2 ? 4 : h.loop > 1 || h.demoRewinds > 0 ? 3 : 2;
  const status = h.phase === "rewind" ? "REWINDING" : h.phase === "paused" ? "PAUSED" : h.dashing ? "DASHING" : h.danger > 0.6 ? "IN DANGER" : g0.player.slide > 0 ? "SLIDING" : g0.player.y > 0 ? "JUMPING" : "RUNNING";
  const tapBtn = (label: string, inp: Input, aria: string) => <Button {...stop} variant="gameControl" size="touch" tabIndex={-1} aria-label={aria} title={aria} onClick={() => { applyInput(gameRef.current, inp); focusGame(); setHud(snap()); }}>{label}</Button>;

  return (
    <div className="fixed inset-0 touch-none select-none overflow-hidden bg-background" data-scene-ready={ready ? "true" : undefined} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 64, near: 0.1, far: 600, position: [0, 5, -8] }} gl={{ antialias: true, powerPreference: "high-performance" }}>
        <World game={gameRef.current} />
        <Scene game={gameRef.current} loopId={loopId} onEvents={onEvents} onFrame={onFrame} />
        <EffectComposer>
          <Bloom intensity={0.9} luminanceThreshold={0.75} mipmapBlur />
          <Vignette darkness={0.45} offset={0.3} />
        </EffectComposer>
      </Canvas>

      {/* effects */}
      <div className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${flash ? "opacity-70" : "opacity-0"} ${flash === "red" ? "bg-danger" : flash === "gold" ? "bg-gold/60" : "bg-white"}`} />
      {h.phase === "rewind" && (
        <div className="rewind-fx pointer-events-none absolute inset-0 flex items-center justify-center" data-testid="loop-reset">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="text-sm font-bold tracking-[0.4em] text-white/80">{h.reason}</div>
            <div className="glitch-text font-display text-6xl text-white md:text-8xl">⟲ LOOP RESET</div>
            <div className="font-display text-2xl text-gold md:text-4xl">{h.demo ? "SHOWCASE · MEMORY RETAINED" : h.loop >= C.MAX_LOOPS ? `LOOP ${h.loop} · NO LOOPS LEFT` : `LOOP ${h.loop} → LOOP ${h.loop + 1}`}</div>
            <MemoryBoard n={h.fragments} />
            <div className="text-xs tracking-widest text-white/70">THE WORLD RESETS · YOUR MEMORIES REMAIN</div>
          </div>
        </div>
      )}
      {inRun && h.danger > 0.4 && <div className="pointer-events-none absolute inset-0 danger-edge" style={{ opacity: h.danger }} />}

      {/* HUD */}
      {showHud && (
        <div className="pointer-events-none absolute inset-x-0 top-0 p-3 md:p-5">
          <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
            <div className="space-y-1">
              <div className="font-display text-sm text-gold md:text-lg">LOOP BREAKER</div>
              {h.demo && <div className="hud-chip" data-testid="showcase-stage">SHOWCASE <b className="text-cyan-300">{showcaseStage}/7</b></div>}
              <div className="hud-chip" data-testid="loop">LOOP <b className={!h.demo && h.loop >= C.MAX_LOOPS ? "text-danger" : "text-white"}>{h.tutorial ? "PRACTICE" : h.demo ? `${h.loop}` : `${h.loop}/${C.MAX_LOOPS}`}</b></div>
              {!h.tutorial && !h.demo && <div className="hud-chip" data-testid="loops-left">LOOPS LEFT <b className={h.loop >= C.MAX_LOOPS ? "text-danger" : "text-white"}>{Math.max(0, loopsLeft(h.loop))}</b></div>}
              {!h.tutorial && <div className="hud-chip" data-testid="fragments">MEMORIES <b className="text-primary-foreground">{h.fragments}/{C.FRAGMENTS}</b> <Frags n={h.fragments} /></div>}
              <div className="hud-chip" data-testid="lane">LANE <b className="text-primary-foreground">{["LEFT", "CENTRE", "RIGHT"][h.lane]}</b></div>
              <div className="hud-chip" data-testid="status">STATUS <b className={h.danger > 0.6 ? "text-danger" : "text-white"}>{status}</b></div>
              {!h.tutorial && <div className="hud-chip hidden md:block">RALLY <b className={h.tier >= 3 ? "text-danger" : "text-white"}>{DIFFICULTY_NAMES[h.tier]}</b></div>}
            </div>
            <div className="text-center">
              <div className={`font-display text-6xl leading-none tabular-nums md:text-8xl ${final ? "text-danger timer-pulse" : "text-white"}`} data-testid="timer">{h.tutorial ? "∞" : h.time.toFixed(1)}</div>
              <div className="mx-auto mt-2 h-1.5 w-40 overflow-hidden rounded-full bg-white/20 md:w-64"><div className={`h-full ${unlocked ? "bg-emerald-400" : "bg-gold"}`} style={{ width: `${progress * 100}%` }} /></div>
              <div className={`mx-auto mt-2 max-w-xs rounded-lg bg-black/55 px-3 py-1.5 ${h.phase === "control" ? "hidden" : ""}`} data-testid="objective">
                <div className={`text-[10px] font-bold tracking-[0.3em] ${unlocked ? "text-emerald-300" : "text-gold"}`}>{h.objTitle}</div>
                {!h.tutorial && <div className="text-xs text-white md:text-sm">{h.objDetail}</div>}
              </div>
              {!h.tutorial && h.phase !== "control" && <div className="mx-auto mt-1 w-fit rounded-full bg-black/55 px-3 py-1 text-[10px] font-bold tracking-[0.16em] text-cyan-300" data-testid="rally-moment">{h.moment}</div>}
            </div>
            <div className="space-y-1 pt-12 text-right">
              <div className="hud-chip ml-auto">SCORE <b className="text-white tabular-nums">{h.score}</b></div>
              <div className="hud-chip ml-auto hidden md:block">BEST <b className="text-white tabular-nums">{Math.max(best, h.score)}</b></div>
              <div className="hud-chip ml-auto text-primary-foreground">{unlocked ? "⚡ REACH THE STAGE" : "STOP THE INCIDENT"}</div>
            </div>
          </div>
        </div>
      )}

      {h.phase === "playing" && !h.tutorial && !h.hasKey && <div className="pointer-events-none absolute inset-x-0 top-[36%] flex justify-center" data-testid="fragment-direction">
        <div className="memory-beacon">{h.keyLane < h.lane ? "←" : h.keyLane > h.lane ? "→" : "↑"} MEMORY {h.fragments + 1}/{C.FRAGMENTS} · {["LEFT", "CENTRE", "RIGHT"][h.keyLane]} · {h.keyDistance.toFixed(0)}m</div>
      </div>}

      {/* persistent control panel, top-right */}
      {(showHud || h.phase === "victory" || h.phase === "gameover" || h.phase === "tutdone") && (
        <div className="absolute top-3 right-3 z-20 flex gap-2 md:top-5 md:right-5" {...stop}>
          {showHud && <button tabIndex={-1} className="ctrl-btn" aria-label={h.phase === "paused" ? "Resume" : "Pause"} onClick={() => { togglePause(); focusGame(); }}>{h.phase === "paused" ? "▶" : "❚❚"}</button>}
          <button tabIndex={-1} className={`ctrl-btn ${settings.muted ? "border-danger! text-danger" : ""}`} aria-label={settings.muted ? "Sound off" : "Sound on"} aria-pressed={settings.muted} onClick={() => { toggleMute(); focusGame(); }}>{settings.muted ? "🔇" : "🔊"}</button>
          <button tabIndex={-1} className="ctrl-btn" aria-label="Exit game" onClick={() => { askExit(); focusGame(); }}>✕</button>
        </div>
      )}

      {inRun && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 md:p-5">
          <div className="mx-auto max-w-md">
            <div className="mb-1 flex justify-between rounded-md bg-black/50 px-2 py-0.5 text-xs font-bold tracking-wider flex-wrap gap-x-3" data-testid="dcp-threat">
              <span className={h.danger > 0.6 ? "text-danger" : "text-white/80"}>{h.danger > 0.6 ? "⚠ DCP CLOSE — DODGE NOW!" : "DCP DHANUSHKODI"} · {h.dist.toFixed(0)}m</span>
              <span className="text-white/70">{h.dcpMode === "approach" ? "INTERCEPTING YOUR LAST ROUTE" : h.dcpMode === "decoy" ? "INVESTIGATING YOUR DECOY" : h.dcpMode === "chase" ? "CHASING" : h.dcpMode === "tired" ? "EVADED" : "PATROLLING"} · {h.dcpSpeed} m/s</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full border border-white/30 bg-black/40"><div className="h-full bg-linear-to-r from-gold to-danger transition-[width]" style={{ width: `${h.danger * 100}%` }} /></div>
            <div className="mt-2 text-center text-[11px] text-white/60">{h.memory && !h.tutorial ? <span className="text-cyan-300">Cyan ghost = last loop · Magenta = decoy. </span> : null}{h.dashReady ? "DASH READY" : "dash recharging…"} · <span className={h.decoyUsed ? "text-white/40" : "text-pink-300"}>{h.decoyActive ? "DECOY ACTIVE" : h.decoyUsed ? "DECOY USED" : "Q DECOY READY"}</span></div>
          </div>
        </div>
      )}
      {lastFrag >= 0 && FRAG_INFO[lastFrag] && (
        <div className="pointer-events-none absolute inset-x-0 top-[44%] flex justify-center px-4">
          <div className="toast-pop max-w-md rounded-2xl border-2 bg-black/75 px-5 py-3 text-center text-white" style={{ borderColor: FRAG_INFO[lastFrag].color, animationDuration: "3.2s" }} data-testid="fragment-message">
            <div className="text-xs font-bold tracking-[0.3em]" style={{ color: FRAG_INFO[lastFrag].color }}>MEMORY FRAGMENT {lastFrag + 1} · {FRAG_INFO[lastFrag].name}</div>
            <div className="mt-1 text-sm md:text-base">{FRAG_INFO[lastFrag].clue}</div>
          </div>
        </div>
      )}
      {h.tutorial && inRun && h.prompt && (
        <div className="pointer-events-none absolute inset-x-0 top-[38%] flex justify-center px-4">
          <div className={`rounded-2xl border-2 px-5 py-3 text-center font-bold text-white shadow-2xl backdrop-blur-sm md:text-xl ${h.slowmo ? "border-gold bg-black/70 timer-pulse" : "border-white/20 bg-black/50"}`} data-testid="tutorial-prompt">
            {h.slowmo && <div className="text-xs tracking-[0.3em] text-gold">SLOW MOTION — DO IT NOW</div>}
            {h.prompt}
          </div>
        </div>
      )}
      {coach && (
        <div className="pointer-events-none absolute inset-x-0 top-[56%] flex justify-center px-4" data-testid="coach">
          <div className="toast-pop max-w-md rounded-2xl border-2 border-cyan-300 bg-black/80 px-5 py-3 text-center text-white shadow-2xl" style={{ animationDuration: "5.2s" }}>
            <div className="text-xs font-bold tracking-[0.3em] text-cyan-300">DEMO · {coach.title}</div>
            <div className="mt-1 text-sm md:text-base">{coach.text}</div>
          </div>
        </div>
      )}
      {h.phase === "playing" && !h.tutorial && (
        <div className="absolute right-3 bottom-48 flex flex-col items-end gap-2 md:bottom-48 md:right-5" {...stop}>
          {h.echo >= 0 && <button tabIndex={-1} aria-label="Investigate memory echo" className="btn-ghost border-cyan-300! text-cyan-300!" onClick={() => { applyInput(gameRef.current, "interact"); focusGame(); }}>E · {g0.investigated[h.echo] ? "REPLAY ECHO" : "INVESTIGATE"}</button>}
          <button tabIndex={-1} aria-label="Memory Decoy" disabled={h.decoyUsed} className={`btn-ghost ${h.decoyUsed ? "opacity-40" : "border-pink-300! text-pink-300!"}`} onClick={() => { applyInput(gameRef.current, "decoy"); focusGame(); }}>Q · {h.decoyActive ? "DECOY ACTIVE" : h.decoyUsed ? "DECOY USED" : "MEMORY DECOY"}</button>
        </div>
      )}
      {h.demo && h.phase === "playing" && h.fragments < C.FRAGMENTS && <button {...stop} tabIndex={-1} className="btn-ghost absolute right-3 bottom-36 md:right-5" onClick={() => { skipAhead(gameRef.current); focusGame(); }}>⏭ Skip ahead (demo)</button>}
      {h.phase === "control" && (
        <Overlay soft>
          <div className="text-xs font-bold tracking-[0.4em] text-emerald-300">EMERGENCY CONTROL · {h.controlLeft > 0 ? `${h.controlLeft.toFixed(1)}s` : "CONTINUE FROM YOUR NEXT SWITCH"}</div>
          <h2 className="font-display text-4xl text-gold md:text-5xl">STOP THE INCIDENT</h2>
          <p className="max-w-md text-sm text-white/85">Press the switches in the order your memories showed you. One wrong move and time resets.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="control-panel">
            {CONTROLS.map((c, i) => {
              const done = CONTROL_ANSWER.slice(0, h.controlDone).includes(c);
              return <button key={c} className={`rounded-xl border-2 px-3 py-4 font-bold ${done ? "border-emerald-400 bg-emerald-500 text-background" : "border-white/40 bg-black/60 text-white hover:border-gold"}`} disabled={done} onClick={() => { pressControl(gameRef.current, c); focusGame(); setHud(snap()); }}><span className="block text-xs text-white/60">{i + 1}</span>{c}</button>;
            })}
          </div>
          <MemoryBoard n={h.fragments} />
        </Overlay>
      )}
      {h.tutorial && inRun && <button {...stop} className="btn-ghost absolute right-3 bottom-48 md:right-5" onClick={skipTutorial}>Skip tutorial ⏭</button>}
      {toast && <div className="pointer-events-none absolute inset-x-0 top-[30%] text-center font-display text-3xl text-gold drop-shadow-lg md:text-5xl toast-pop">{toast}</div>}
      {h.phase === "playing" && (
        <div className="absolute inset-x-0 bottom-24 flex justify-center gap-2" {...stop}>
          {tapBtn("←", "left", "Move left")}{tapBtn("⤒", "jump", "Jump")}{tapBtn("⤓", "slide", "Slide")}{tapBtn("»", "dash", "Dash")}{tapBtn("→", "right", "Move right")}
        </div>
      )}

      {/* overlays */}
      {h.phase === "menu" && screen === "" && (
        <Overlay>
          <div className="text-xs tracking-[0.4em] text-white/70">A TIME-LOOP RALLY THRILLER</div>
          <h1 className="font-display text-5xl leading-none text-gold md:text-7xl">LOOP<span className="block text-3xl text-white md:text-5xl">BREAKER</span></h1>
          <div className="max-w-lg rounded-xl border border-gold/40 bg-black/45 px-5 py-3 text-sm text-white/90 md:text-base">
            <p>You are trapped in the same <b className="text-white">20 seconds</b> of a political rally. Something terrible is about to happen — and every time the clock hits zero, time rewinds.</p>
            <p className="mt-1 text-white/70">You remember. So does <b className="text-danger">DCP Dhanushkodi</b>. Investigate echoes with <b className="text-cyan-300">E</b> and bait his memory with a <b className="text-pink-300">Q Memory Decoy</b>.</p>
            <p className="mt-2 text-xs font-bold tracking-[0.3em] text-gold">OBSERVE → REMEMBER → OUTSMART → PREVENT</p>
            <p className="mt-1 text-xs font-bold tracking-[0.2em] text-white/70">STORY MODE: {C.MAX_LOOPS} LOOPS — THEN IT'S OVER</p>
          </div>
          {bestProgress > 0 && <div className="text-xs text-white/60">Best progress: {bestProgress}/{C.FRAGMENTS} memories</div>}
          <button className="btn-primary" onClick={start}>START GAME</button>
          <button className="btn-ghost" onClick={demo}>🎬 Hackathon Demo (2–3 min, guided)</button>
          <button className="btn-ghost" onClick={() => setScreen("howto")}>❓ How to Play</button>
          <SoundRow s={settings} update={updateSettings} />
        </Overlay>
      )}
      {h.phase === "menu" && screen === "howto" && (
        <Overlay>
          <h2 className="font-display text-4xl text-gold md:text-5xl">HOW TO PLAY</h2>
          <ol className="max-w-lg list-decimal space-y-1 rounded-xl border border-white/15 bg-black/50 py-3 pr-5 pl-10 text-left text-sm text-white/90 md:text-base" data-testid="howto">
            <li>You are trapped in a <b className="text-white">20-second time loop</b>.</li>
            <li>Collect glowing <b className="text-cyan-300">Memory Fragments</b> to retain knowledge.</li>
            <li>The world resets, but <b className="text-white">your memories remain</b>.</li>
            <li>You get <b className="text-gold">{C.MAX_LOOPS} loops</b> in all — after the last one, the incident happens.</li>
            <li><b className="text-danger">DCP Dhanushkodi</b> remembers your previous route (shown as a cyan ghost).</li>
            <li>Change your route to avoid his interception.</li>
            <li>Press <b className="text-pink-300">Q</b> once per loop to send a magenta Memory Decoy along your current lane, then switch lanes.</li>
            <li>Press <b className="text-cyan-300">E</b> near a glowing story site to investigate its Memory Echo and reveal its clue.</li>
            <li>Collect all <b className="text-white">{C.FRAGMENTS} memories</b> to unlock the final objective.</li>
            <li>Reach the <b className="text-emerald-300">Emergency Control</b> at the stage to prevent the incident.</li>
          </ol>
          <Controls />
          <div className="flex flex-wrap justify-center gap-3"><button className="btn-primary" onClick={tutorial}>PRACTICE RUN</button><button className="btn-ghost" onClick={play}>Skip to the loop</button><button className="btn-ghost" onClick={() => setScreen("")}>← Back</button></div>
        </Overlay>
      )}
      {h.phase === "paused" && showcaseIntro && !confirmExit && (
        <Overlay>
          <div className="text-xs font-bold tracking-[0.4em] text-cyan-300">HACKATHON SHOWCASE · THE PERFECT RUN</div>
          <h2 className="font-display text-5xl text-gold">TRAPPED IN 20 SECONDS</h2>
          <p className="max-w-xl text-base text-white/90">A dangerous incident is about to happen at the rally. Time will reset, but your memories remain. <b className="text-danger">DCP Dhanushkodi remembers your route too.</b></p>
          <div className="grid max-w-xl grid-cols-3 gap-2 text-xs text-white/80">
            <div className="rounded-xl border border-white/20 bg-black/50 p-3"><b className="block text-gold">1 · OBSERVE</b>Run, jump, slide and find the first clue.</div>
            <div className="rounded-xl border border-white/20 bg-black/50 p-3"><b className="block text-cyan-300">2 · REMEMBER</b>After one rewind, your cyan ghost returns.</div>
            <div className="rounded-xl border border-white/20 bg-black/50 p-3"><b className="block text-pink-300">3 · OUTSMART</b>Use Q to bait DCP, then change lane.</div>
          </div>
          <p className="text-xs text-white/60">Guided slow motion · checkpoints after the first rewind · optional skip-ahead · no game over</p>
          <button className="btn-primary" onClick={beginShowcase}>BEGIN FIRST ATTEMPT</button>
        </Overlay>
      )}
      {h.phase === "paused" && !showcaseIntro && !confirmExit && (
        <Overlay>
          <h2 className="font-display text-5xl text-white">PAUSED</h2>
          <p className="text-white/70">{h.demo ? `Showcase ${showcaseStage}/7` : `Loop ${h.loop}/${C.MAX_LOOPS}`} · Memories {h.fragments}/{C.FRAGMENTS}</p>
          {!h.demo && h.loop >= C.MAX_LOOPS && <p className="text-sm font-bold tracking-wider text-danger">LAST LOOP — if this one fails, the story ends.</p>}
          <div className="flex flex-wrap justify-center gap-3"><button className="btn-primary" onClick={resume}>RESUME</button><button className="btn-ghost" onClick={restart}>⟲ Restart Loop</button><button className="btn-ghost" onClick={() => setConfirmExit(true)}>Exit to Main Menu</button></div>
          <Controls />
          <SoundRow s={settings} update={updateSettings} full />
        </Overlay>
      )}
      {confirmExit && (
        <Overlay>
          <h2 className="font-display text-4xl text-white">EXIT TO MAIN MENU?</h2>
          <p className="max-w-sm text-white/75">This run ends. Your best score, best progress and sound settings are saved.</p>
          <div className="flex gap-3"><button className="btn-primary" onClick={exitToMenu}>YES, EXIT</button><button className="btn-ghost" onClick={() => { if (gameRef.current.phase === "paused") resume(); else setConfirmExit(false); }}>Keep playing</button></div>
        </Overlay>
      )}
      {h.phase === "gameover" && !confirmExit && (
        <Overlay>
          <h2 className="font-display text-6xl text-danger" data-testid="gameover">GAME OVER</h2>
          <p className="text-lg text-white">{h.reason}</p>
          <div className="flex gap-6 text-lg text-white"><span>Score <b className="text-gold">{h.score}</b></span><span>Loops <b className="text-gold">{h.loop}/{C.MAX_LOOPS}</b></span><span>Memories <b className="text-gold">{h.fragments}/{C.FRAGMENTS}</b></span></div>
          <div className="flex flex-wrap justify-center gap-3"><button className="btn-primary" onClick={play}>RESTART</button><button className="btn-ghost" onClick={exitToMenu}>Main Menu</button></div>
        </Overlay>
      )}
      {h.phase === "tutdone" && !confirmExit && (
        <Overlay>
          <h2 className="font-display text-5xl text-gold">YOU'RE READY!</h2>
          <p className="max-w-md text-white/85">That was practice. Now the clock is real: <b className="text-white">20 seconds</b> per loop. Gather {C.FRAGMENTS} memories across loops, outsmart the DCP, and stop the incident.</p>
          <div className="flex flex-wrap justify-center gap-3"><button className="btn-primary" onClick={play}>START THE LOOP</button><button className="btn-ghost" onClick={tutorial}>Replay practice</button></div>
        </Overlay>
      )}
      {h.phase === "victory" && !confirmExit && (
        <Overlay soft>
          <div className="text-sm font-bold tracking-[0.4em] text-emerald-300">EMERGENCY CONTROL ACTIVATED</div>
          <h2 className="font-display text-5xl text-gold md:text-7xl" data-testid="victory">INCIDENT PREVENTED!</h2>
          <p className="max-w-md text-white/85">The loop is broken. Every failed attempt taught you something — and this time, the rally ends safely.</p>
          <div className="flex flex-wrap justify-center gap-4 text-base text-white md:gap-6 md:text-lg"><span>Score <b className="text-gold">{h.score}</b></span><span>Loops <b className="text-gold">{h.loop}</b></span><span>Memories <b className="text-gold">{h.fragments}/{C.FRAGMENTS}</b></span><span>DCP outsmarted <b className="text-gold">{h.outsmarted > 0 ? `YES · ${h.outsmarted}×` : "NO"}</b></span></div>
          {h.demo && <div className="text-xs font-bold tracking-[0.25em] text-cyan-300">SHOWCASE COMPLETE · OBSERVE → REMEMBER → OUTSMART → PREVENT</div>}
          <div className="flex gap-3"><button className="btn-primary" onClick={play}>PLAY AGAIN</button><button className="btn-ghost" onClick={exitToMenu}>Main Menu</button></div>
        </Overlay>
      )}
    </div>
  );
}

function MemoryBoard({ n }: { n: number }) {
  return (
    <div className="w-full max-w-xl rounded-xl border border-white/20 bg-black/70 p-3 text-left" data-testid="memory-board">
      <div className="mb-2 text-center text-xs font-bold tracking-[0.3em] text-gold">MEMORY BOARD · {n}/{C.FRAGMENTS}</div>
      <div className="grid gap-2 sm:grid-cols-3">
        {FRAG_INFO.map((f, i) => (
          <div key={f.name} className="rounded-lg border-2 p-2 text-xs" style={{ borderColor: i < n ? f.color : "rgba(255,255,255,0.15)" }}>
            <div className="font-bold" style={{ color: i < n ? f.color : "rgba(255,255,255,0.4)" }}>{i + 1}. {i < n ? f.name : "???"}</div>
            <div className="mt-1 text-white/85">{i < n ? f.clue : "Not found yet. Keep looping."}</div>
            {i < n && <div className="mt-1 font-bold text-white">→ {f.step}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Frags({ n }: { n: number }) {
  return <span className="ml-1 inline-flex gap-1 align-middle">{FRAG_INFO.map((f, i) => <span key={f.name} className="inline-block h-3 w-3 rotate-45 border" style={{ borderColor: f.color, background: i < n ? f.color : "transparent", boxShadow: i < n ? `0 0 8px ${f.color}` : undefined }} />)}</span>;
}

function Overlay({ children, soft }: { children: React.ReactNode; soft?: boolean }) {
  return <div className={`absolute inset-0 flex items-center justify-center overflow-y-auto p-4 ${soft ? "bg-black/25" : "bg-linear-to-b from-black/40 via-black/55 to-black/75"}`}><div className="flex max-w-2xl flex-col items-center gap-5 text-center">{children}</div></div>;
}

function Controls() {
  const rows = [["A / ←", "Left"], ["D / →", "Right"], ["W / ↑ / Space", "Jump"], ["S / ↓", "Slide"], ["Shift", "Dash"], ["Q", "Memory Decoy"], ["E", "Investigate echo"], ["P / Esc", "Pause"], ["M", "Mute"], ["R", "Restart loop"]];
  // obstacle legend: what to do with each hazard
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-xl border border-white/15 bg-black/40 px-5 py-3 text-left text-xs text-white/80 md:grid-cols-4">
      {rows.map(([k, v]) => <div key={k}><b className="text-gold">{k}</b> {v}</div>)}
      <div className="col-span-2 text-white/60 md:col-span-4">Mobile: swipe left/right to move, up to jump, down to slide, double-tap to dash; use the on-screen Decoy and Investigate buttons.</div>
      <div className="col-span-2 mt-1 border-t border-white/10 pt-1 text-white/70 md:col-span-4"><b className="text-gold">Jump</b> barricades &amp; fences · <b className="text-gold">Slide</b> under pink banners · <b className="text-gold">Change lane</b> for roadblocks, checkpoints, carts, patrols &amp; the red gate</div>
    </div>
  );
}

function SoundRow({ s, update, full }: { s: { muted: boolean; music: number; sfx: number }; update: (p: Partial<{ muted: boolean; music: number; sfx: number }>) => void; full?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 text-sm text-white">
      <button className="btn-ghost" onClick={() => update({ muted: !s.muted })}>{s.muted ? "🔇 Sound off" : "🔊 Sound on"}</button>
      {full !== false && (
        <>
          <label className="flex items-center gap-2">Music<input type="range" min={0} max={1} step={0.05} value={s.music} onChange={(e) => update({ music: Number(e.target.value) })} className="accent-gold" /></label>
          <label className="flex items-center gap-2">Effects<input type="range" min={0} max={1} step={0.05} value={s.sfx} onChange={(e) => update({ sfx: Number(e.target.value) })} className="accent-gold" /></label>
        </>
      )}
    </div>
  );
}
