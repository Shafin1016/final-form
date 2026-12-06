# Final Form — project context

Daily anime-trivia fight game: plain HTML/JS front end (no runtime deps) plus a Supabase Edge Function backend. Live: https://shafin1016.github.io/final-form/ (GitHub Pages from `main`).

## Status (2026-12-05)
- `main` @ `67fa61a` is stable. All work below is on `claude/redesign-prototype`, unmerged and not in the live game.
- **Redesign prototype** (`proto/`): iteration 2 awaits the user's creative approval. Run `npm run dev`, open `/proto/index.html` (`?lab`, `?lab&move=S&t=3.9`, `?results`). Brief: FINAL_FORM_CREATIVE_TECHNICAL_BRIEF.md (outside the repo).
- **Authored cutscene sample** (`proto/cutscene/`, notes in its `NOTE.md`): awaits review; if it passes, Jab is next with the same method.
- **Old-roster polish**: `abilities-review.html` compares `cut-before/` (never edit) with isolated revisions in `cut-revised/`. Awaiting approval: Silver Instinct, Spark Fist, Steam Jet, Moon Fang (formerly Black Crescent, now blue-white), Spiral Orb, Phantom Rush, and Rock (rebuilt to script v2, about 11 s). Next: Malicious Fate. Open item: the rival's walk in Phantom Rush slides. Re-render a clip's sound via `__renderAudio` when its timing changes.
- **Phase 2, once approved**: one branch from `main`. Replace `cut/` and the old stage/reveal UI in `index.html` with `proto/`'s engine, moves and UI. Keep the backend, analytics, challenge links and storage.

## Redesign direction ("ink on paper")
- Monochrome sumi ink on warm paper; **colour is earned**. Common is pure ink, each tier adds its colour (Uncommon indigo, Rare jade, Epic violet, Legendary gold), and Mythic flips to a negative with a vermilion sun.
- A ronin against an Oni on a shrine dais; rematches are numbered. Fonts: Dela Gothic One (display/HUD) and Zen Kaku Gothic New (UI).
- Fighting-game HUD, hit-stop, impact frames, synthesized Web Audio synced per frame, and reduced motion honoured. Common/Uncommon run about 1 s, Mythic about 5 s.

## Layout
- `index.html` is the game; `ff-core.js` holds the shared logic; `ff-config.js` holds the backend URL and limits (safe to publish).
- `prompts*.js` and `seed.js` are the bank; `prompts-auto.js` is written nightly.
- `cut/` holds the current cutscenes (`cut/engine.js`). `supabase/functions/ff/` is the backend. `admin/review.html` reviews unsure answers. `tools/` holds scripts, `tests/` holds tests.

## Commands
- `npm test` is what CI runs. `npm run test:local` runs the full suite (unit, SQL, browser; `bash tools/local-test.sh <part>`; Postgres cluster `~/ff-pgtest` on port 5499).
- `npm run dev` starts the dev server. Run `npm run build:server` / `build:cuts` after editing prompts or cutscenes.
- The nightly workflow (07:23 UTC) re-checks answers, writes prompts and redeploys; it needs the `GEMINI_API_KEY`, `FF_ADMIN_TOKEN` and `SUPABASE_ACCESS_TOKEN` secrets. Analytics are opt-in PostHog.
