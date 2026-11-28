# LOOP BREAKER — test report for the exported zip (28 Nov 2026, ~10:10 CET)

Exported from Lovable project Spark And Play Builder
(lovable.dev/projects/862c4151-22f3-4b1b-9193-34f3e61ff130)
File tested: spark-and-play-builder.zip, as sent by Kamali.

## What was done here (no Lovable credits used)
- Unzipped to workspace/maanaadu-one-loop/loop-breaker-export/
- `bun install` — 578 packages installed. (npm install failed with
  "Cannot read properties of null (reading 'edgesOut')" — a npm/bun.lock
  issue, not a code issue. Bun works.)
- `bun run test` — **88 tests passed, 0 failed** (6 files)
- `bun run build` — **build passed**

## Key finding — this zip is NEWER than the live published site
The live site spark-and-play-builder.lovable.app was tested 28 Nov 08:45-09:04
and showed:
- "CONTROL LOCKED" HUD, lane steering never moving the player
- LOOPS LEFT off by one (LOOP 4/10 showed 7 left)
- Timer rising 17.6s -> 17.9s / 18.3s
- Switch sequence resetting on expiry

None of those are in this zip:
- There is **no "CONTROL LOCKED" text anywhere** in src/. The control is
  only the final Emergency Control, unlocked by 3/3 Memory Fragments.
- `loopsLeft(loop) = 10 - loop` in src/game/sim/constants.ts — LOOP 4/10 = 6 left.
- Timer: only setupLoop() resets g.t to 0. Q/E decoy/interact do not touch
  g.t. Rewind freezes g.t until the full reset. Control phase caps
  controlT at CONTROL_TIME, never resets the switch progress.
- Switch: CONTROL_TIME = 15s, pressControl() only rewinds on a wrong
  switch / ALARM. Expiry preserves controlInput — tested with 3-second
  gaps between switches, ends in victory.
- Dash: DASH_TIME 0.5s at 34 u/s, with "dash" event, sound and speed lines.
- Steering: LANES = [2.2, 0, -2.2], left = lane-1 (screen-left, +x for the
  +z chase camera), right = lane+1. applyInput() is shared by keyboard,
  on-screen buttons, touch swipes and the dev hook, so they cannot disagree.
  Acceptance test: steers left then twice right from the first second of
  loops 1, 2 and 3, x > +2 then x < -2.
- Touch: on-screen buttons ← ⤒ ⤓ » → are shown whenever phase is
  "playing", plus swipe left/right = lane, up = jump, down = slide,
  double-tap = dash.
- Opening safety: no obstacle in the centre lane before z=55 in any loop
  (tested loops 1-10, 30 seeds each).
- Fragment beacon: HUD arrow + "MEMORY n/3 · LEFT/CENTRE/RIGHT · Xm"
  points to the next fragment's lane.

All of the above are covered by src/game/sim/acceptance.test.ts (13 tests)
and src/game/sim/sim.test.ts (41 tests) — all passing.

## What this means
Lovable's "Fixed lane steering direction" step (seen in the screenshot
before the credit pause) is already in this zip. The live published site
is an older build — it was published before that fix, and was never
re-published after it.

**No code changes were made in this check.** The 6 bugs from the fix
prompt are already fixed in the sim code in this zip. What is still
needed is to publish / deploy this code, so the live link gets the fix.

## What was NOT verified here
- A full playthrough in a real browser of this exact build (the app is a
  TanStack Start / Nitro server app — `vite preview` needs its server
  entry, it does not serve as a plain static folder). The sim logic,
  keyboard mapping, and build were verified; a browser playthrough of
  the deployed build is still the last step.
- The runner GLB model: src/assets/models/runner.glb.asset.json is only
  a reference to Lovable-hosted storage (/__l5e/assets-v1/...). The .glb
  file itself is NOT in the zip. If imported elsewhere, the game falls
  back to the procedural Humanoid runner.
- Console output in a browser (no dev console was opened in this check).

## To get the fix live
1. Push this code to GitHub (or re-import it into Lovable in a workspace
   with credits).
2. Publish / deploy that build — that updates the live link.
3. Play-test the live link in Story Mode: A at 19.9s must move left,
   D must move right, collect a fragment in a side lane, win at the
   Emergency Control.

## Files
- This report: loop-breaker-export/FIX-TEST-REPORT.md (this file)
- Fixed/tested code: loop-breaker-export/ (node_modules/ and .output/
  excluded from the re-zipped copy)
- Original fix prompt: workspace/maanaadu-one-loop/loop-breaker-fix-prompt.md
