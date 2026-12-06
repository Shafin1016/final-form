# Final Form — project context

Daily anime-trivia fight game. A plain HTML/JS front end with no runtime dependencies, plus a Supabase Edge Function backend.

## Status (2026-12-06)
- `claude/ink-redesign`: the approved ink prototype (`proto/`) integrated into the game. A single canvas engine replaces the `cut/` iframe cutscenes and the old stage UI. Backend, scoring, balance, challenges and storage are unchanged. A PR is open and waits for the user's release approval before merging.
- Follow-ups: K.O. finisher polish, hero two-value redesign, idle life, Mythic palette, separating Epic from Legendary, counter variety, OG tags, favicon, privacy page.
- Working rules: `CLAUDE.md`.
- Live: https://shafin1016.github.io/final-form/ (GitHub Pages from `main`).

## Layout
- `index.html`: the game (home, HUD, round panel, reveal, results, share card). `ff-core.js` holds the shared logic.
- `game/`: the ink engine. `engine.js` is the canvas timeline (hit-stop, tweens, framing, `freezeAt` for stills). `arena.js` and `fighters.js` draw the scene. `moves.js` holds one move per tier plus `foe`, `ko` and `enter`. `audio.js` is the Web Audio synth. Test hooks: `?fast`, `?set=`, `window.__ff` (`play`, `move`, `E`). `ff-config.js` sets the backend URL and AI-check limits (safe to publish).
- `prompts*.js`, `seed.js`: the prompt and answer bank. `prompts-auto.js` is written by the nightly job.
- `supabase/functions/ff/`: backend (answer validation with Gemma, shared answer store, rate limits). `_shared/` holds the generated bank.
- `admin/review.html`: reviewer page for answers the AI was unsure about.
- `tools/`: build, check, expansion and nightly scripts. `tests/`: Bun tests plus Python browser tests.
- `docs/AI_VALIDATION.md`: backend setup and operations. Its "not merged" note is out of date; that work is on `main`.

## Commands
- `npm test`: data checks, then `bun test tests/`. This is what CI runs (`.github/workflows/test.yml`).
- `npm run test:local`: full local suite (unit, SQL and browser). See below.
- `npm run dev`: local dev server (Bun). `npm run test:browser`: Python browser tests alone (needs `npm run dev` running and `CHROME` set).
- `npm run build:server`: regenerate the derived data after editing prompts.

## Local test setup (dev Mac, already done; don't repeat)
- Installed: Bun 1.4.5 and PostgreSQL 17 (Homebrew, not a background service), plus Python Playwright with its headless Chromium (`~/Library/Caches/ms-playwright/`).
- **`npm run test:local`** runs everything. `bash tools/local-test.sh unit|sql|browser` runs one part.
  - **sql:** uses the test cluster at `~/ff-pgtest` on port 5499 (socket in `/tmp`, user `postgres`, trust auth) and creates it if missing. Starts Postgres only if it isn't running, and stops it afterwards only if the script started it. Sets `LC_ALL=en_US.UTF-8`, without which Postgres won't start on this Mac.
  - **Roles:** `tests/sql.test.sh` creates `anon`, `authenticated` and `service_role` (with BYPASSRLS, as on Supabase) in the local cluster only, and drops its throwaway database afterwards. Production permissions live in the Supabase migration and are untouched.
  - **browser:** finds the newest Playwright Chromium (or `$CHROME`, or Google Chrome), starts `tests/dev-server.ts` on :8790 if it isn't up, and stops it afterwards.
  - Overrides: `FF_PGDATA`, `FF_PGPORT`, `CHROME`.
- CI doesn't use this script. It runs `npm test`'s steps plus `sql.test.sh` against a Postgres 16 service container (`.github/workflows/test.yml`).

## Automation and services
- `.github/workflows/nightly.yml`: every day at 07:23 UTC, re-checks unsure answers, writes new prompts and redeploys the function. Needs the `GEMINI_API_KEY`, `FF_ADMIN_TOKEN` and `SUPABASE_ACCESS_TOKEN` secrets.
- Analytics: opt-in PostHog, loaded only after consent.

## Conventions
- One feature branch per piece of work (`claude/<name>`), a PR into `main`, merged with a merge commit after CI passes.
- Requires Node 20+ and Bun.
