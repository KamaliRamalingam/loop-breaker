<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Game (LOOP BREAKER)
- Rules live in src/game/sim (plain TS, no React/three) with vitest tests; scene only draws sim state — keeps physics/AI testable without a GPU.
- One stepper: src/game/scene/Scene.tsx useFrame calls step() then consumes g.events for audio/FX — fixed order, no duplicate loops.
- World scale and tuning are named constants in src/game/sim/constants.ts — change feel there, update tests.
- Dev hook: window.__game { g, sim(seconds), input(name) } in dev builds for scripted browser checks.
- Audio is procedural Web Audio via the single `audio` engine (one AudioContext, created on Start).
- The / route is ssr:false because the whole page is a WebGL canvas.
- Keyboard mapping and held-key suppression live in the browser-safe sim/keyboard module; window capture listeners prefer standard arrow key values, ignore focused controls and clear held keys at lifecycle boundaries — input must not depend on canvas focus or repeat events.
- Obstacle patterns live in src/game/sim/obstacles.ts; every row must leave a lane or a jump/slide option (tested).
- Tutorial is a sim mode (startGame(g, true)): fixed track, slow-motion at each lesson, no timer; completion stored in localStorage "maanaadu-tutorial-done".
- Time-loop core: Memory Fragments (g.fragments) persist across loops; all C.FRAGMENTS unlock the emergency control at the stage (victory). Capture/hits/timeout rewind, and the run only ends when C.MAX_LOOPS is used up (sim/gameover).
- Layouts are deterministic per session (seeded(g.seed…)); loops 1-2 share a layout, loop 3+ changes it — players must be able to learn the rally.
- Ghost of g.prevRoute (xAt/zAt) is drawn in Scene; DCP intercepts the same route — keep the two in sync.
- Final challenge is sim phase "control": stage reached with all fragments → press CONTROL_ANSWER order (clues in FRAG_INFO.step); expiry preserves the current switch, wrong/alarm rewinds. Keep clues and answer in sync.
- Lane indices are screen-relative for the +z chase camera: left is positive world x, right is negative world x; all input sources share applyInput so controls and pickups agree.
- Keep the loop clock separate from cinematic rewind positions and assisted checkpoint recovery; only setupLoop resets elapsed time, so the HUD countdown cannot climb mid-loop.
- Demo mode (startGame(g,false,true), g.demo): first-time mechanic explainers, slower DCP, skipAhead() grants next memory — stays interactive, never a video.
- Runner is a rigged CC0 GLB (src/assets/models/runner.glb.asset.json, credits in CREDITS.md) via RunnerModel; Scene's stepper picks the clip into an anim ref, the model only plays it. Ghost reuses the model with a cyan material; procedural Humanoid is the load-failure fallback.
- Rally scenery uses five contiguous zones in sim/rally; World draws seeded scenery and derives motion/signals from game time without stepping the sim — rewinds replay the same events and decorative objects never add collisions.
- Three.js scene colors resolve semantic OKLCH CSS tokens through scene/palette into sRGB — keep rally colors themeable without unsupported color parsing.
