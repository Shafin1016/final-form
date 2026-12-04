# Final Form — project context

Daily anime-trivia fight game. A plain HTML/JS front end with no runtime dependencies, plus a Supabase Edge Function backend.

## Status (2026-12-04)
- `main` @ `67fa61a` is the latest stable version (PRs #3–#16 merged; #16 added `CLAUDE.md` working rules). Live: https://shafin1016.github.io/final-form/ (GitHub Pages from `main`).
- **Redesign, Phase 1 (prototype)** is on `claude/redesign-prototype`, not merged, and waiting for the user's creative approval. Open `npm run dev`, then http://localhost:8790/proto/index.html (`?lab` opens the animation lab; `?lab&move=S&t=3.9&foe=warden` freezes one frame).
- Phase 2, once approved: one branch from `main`. Replace `cut/` (15 iframe cutscenes) and the old stage/reveal UI in `index.html` with `proto/`'s engine, moves and UI. Keep the backend, analytics, challenge links and storage code.

## Redesign direction ("ink on paper")
- The world is monochrome sumi ink on warm paper, and **colour is earned**. Common is pure ink, each tier brings in its own colour (Uncommon indigo, Rare jade, Epic violet, Legendary gold), and Mythic flips the world to a negative with a vermilion sun.
- The hero is an ink silhouette with a red scarf, its only constant colour. Rivals: Oni Brute (club), Iron Warden (shield and spear), The Hollow (cloak and mask). Fonts: Shippori Mincho B1 for display, Zen Kaku Gothic New for UI.
- Combat: a code-drawn rig with poses held on 15s like animation cels, hit-stop, trauma shake, impact-frame inversion, the Mythic screen split, seeded particles and ink stains. All sound is synthesized in Web Audio and fires on the frame it belongs to. Timings: Common/Uncommon about 1 s, Mythic about 5 s; rare attacks replay faster once seen; reduced motion is honoured.
- `proto/` files: `rules.js` (production CFG/TIERS/rarity, copied unchanged), `engine.js` (renderer, camera, rig, effects, timeline, freeze), `moves.js` (one choreography per tier, plus rival attack, K.O. and entrances), `audio.js`, `game.js` (flow and lab), `index.html` (layout and CSS). The prototype reuses `ff-core.js` and the prompt files, with no backend.

## Layout
- `index.html`: the game (home, HUD, round panel, reveal, results). `ff-core.js` holds the shared logic. `ff-config.js` sets the backend URL and AI-check limits (safe to publish).
- `prompts*.js`, `seed.js`: the prompt and answer bank. `prompts-auto.js` is written by the nightly job.
- `cut/`: cutscenes on one shared engine (`cut/engine.js`). `moves.html` and the `*-preview.html` pages are previews.
- `supabase/functions/ff/`: backend (answer validation with Gemma, shared answer store, rate limits). `_shared/` holds the generated bank.
- `admin/review.html`: reviewer page for answers the AI was unsure about.
- `tools/`: build, check, expansion and nightly scripts. `tests/`: Bun tests plus Python browser tests.
- `docs/AI_VALIDATION.md`: backend setup and operations. Its "not merged" note is out of date; that work is on `main`.

## Commands
- `npm test`: data and cutscene checks, then `bun test tests/`. This is what CI runs (`.github/workflows/test.yml`).
- `npm run test:local`: full local suite (unit, SQL and browser). See below.
- `npm run dev`: local dev server (Bun). `npm run test:browser`: Python browser tests alone (needs `npm run dev` running and `CHROME` set).
- `npm run build:server` / `build:cuts`: regenerate the derived data after editing prompts or cutscenes.

## Local test setup (dev Mac, already installed)
- Bun 1.4.5, PostgreSQL 17 (Homebrew) and Python Playwright with Chromium. `bash tools/local-test.sh unit|sql|browser` runs one part.
- The SQL part uses the cluster at `~/ff-pgtest` on port 5499 and sets `LC_ALL=en_US.UTF-8`. Each part starts and stops only what it needs. Overrides: `FF_PGDATA`, `FF_PGPORT`, `CHROME`.
- CI doesn't use this script: it runs `npm test` and `sql.test.sh` on Postgres 16.

## Automation and services
- `.github/workflows/nightly.yml`: every day at 07:23 UTC, re-checks unsure answers, writes new prompts and redeploys the function. Needs the `GEMINI_API_KEY`, `FF_ADMIN_TOKEN` and `SUPABASE_ACCESS_TOKEN` secrets.
- Analytics: opt-in PostHog, loaded only after consent.

## Conventions
- One feature branch per piece of work (`claude/<name>`), a PR into `main`, merged with a merge commit after CI passes.
- Requires Node 20+ and Bun.
