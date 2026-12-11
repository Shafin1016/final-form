# Obscuro (formerly Final Form) — project context

Daily anime-trivia fight game. A plain HTML/JS front end with no runtime dependencies, plus a Supabase Edge Function backend.

## Status (2026-12-09)
- `claude/restore-classic` (2026-12-06) brings back the pre-broadcast interface and old roster with the polished clips (Silver Instinct, Rock, Malicious Fate + Everlasting Space sharing Epic, Phantom Rush, Moon Fang, Spiral Orb, Spark Fist, Steam Jet). The streak, countdown, opt-in analytics, first-round guide and staged cutscene loading are kept. The broadcast look stays in git history (PRs #3–#12).
- UI (Dec 2026, `claude/ink-ui`): ink look. Dark charcoal page; the fight is a torn-edged painting; brush-stroke buttons; tiers and ranks as seals; Mythic is gold leaf, Legendary ember orange (`col` in `TIERS`, visual only). SVG filters `#brush #tear #edge #stamp #rough` sit at the top of `<body>`; keep them off anything that animates continuously.
- Answer pools (PR #37): `pools/<id>.json` hold extra valid answers per prompt (`tools/build-pools.mjs`: model list + wiki check; nightly ~25 min), loaded as unreviewed answers (capped at B, outside the rarity pyramid). ~3% of model-built answers are wrong; drop with `node tools/pool-review.mjs --drop id:"Name"`. Plan: `docs/ANSWER_ALGORITHM.md`.
- Versus (Dec 2026, `claude/versus`): live 1v1 against a friend by invite link or code. Accounts are Supabase anonymous sign-in plus a username. The server owns each match (`supabase/functions/ff/versus.ts`, tables `ff_profiles`/`ff_matches`), with a Realtime broadcast plus polling. The rival is the hero's double (`?rival=twin`). Damage counters replace HP: S 200, first hit +10, most damage wins. No miss penalty in any mode; typing, lock-in and suggestions have sound and vibration. Versus saves no runs, streaks or stats. Rules, setup and tests: `docs/VERSUS.md`.
- Working rules: `CLAUDE.md`.
- Answer depth (PR #44, Dec 9 2026): 26 new prompts, each dealt alongside the narrow prompt it broadens (Hard: Bleach swords, Eva, Metal Gear, Metroidvanias, Persona, HK+Silksong, FromSoft bosses, FF jobs, game directors; Easy anime: whole casts of One Piece, Demon Slayer, Dragon Ball, MHA, Naruto, AoT; Easy games: Mario characters/enemies, any Pokémon, Minecraft items, Nintendo series, mascots; Medium: FMA, JoJo, OP crews, space anime, arcade games). Rosters under 10 answers are tagged `off` with a `note`. Huge lists keep the best-known answers in the list and the rest in `pools/`; an answer the list would fuzzy-match to a different answer must be its own list entry. Answer filling is done by Shafin in another chat from a slim exported .xlsx, then imported and checked. Hard anime (8 prompts) is the scarcest slot.
- No open PRs. Every remote branch is merged into `main`.
- Live: https://playobscuro.app (Cloudflare Pages project `final-form`, deploys `main`, no build step; `_headers` sets security headers). The old https://shafin1016.github.io/final-form/ still serves `main`, but `ff-move.js` forwards it to the same page on the new domain, carrying ff_* localStorage in the #fragment (imported only with a github.io referrer, merged). Test: `tests/move_test.py`. Supabase `ALLOWED_ORIGINS` includes both. Repo, backend and storage keys keep the `final-form`/`ff_` names.

## Layout
- `index.html`: the game (home, HUD, round panel, reveal, results). `ff-core.js` holds the shared logic. `ff-config.js` sets the backend URL and AI-check limits (safe to publish).
- `prompts*.js`, `seed.js`: the prompt and answer bank. `prompts-auto.js` is written by the nightly job.
- Prompt mix (Dec 2026): broad "any series" prompts (a gun from any game, any anime villain…) sit beside franchise prompts; from Dec 10 the daily's rounds 1–4 hold two of them and each category daily's at least one (`MIX_FROM` in `tools/sets-lib.mjs`). `build-sets --replan-from D` re-plans all three dailies from day D, keeping earlier days.
- Practice: 40 numbered sets each of Daily / Anime / Games (`FF_SETS.practice`), browsed on the Practice screen; best score per set in localStorage. "I don't know" skips a round (counts as a miss); HP 0 shows the death screen. Common costs 20 HP, a miss 25.
- Mythic freshness (Dec 2026): the Mythic is shown as before (a miss names the current one). Rarity blends the last 28 days (`rpn`/`rans` from `ff_stats`, table `ff_counts_day`, migration `20261209000000_recent_counts.sql`) at up to 70% weight (`RECENT_W`, full at 50 recent plays), so a remembered Mythic stops being rare.
- Autocorrect: `suggest()` in `ff-core.js` also offers answers from part of a name; measure changes with `node tools/suggest-bench.mjs`.
- Three dailies a day: the mixed daily plus an anime-only and a games-only daily (`DAILY_MODES` in `index.html`). Up to Dec 15 2026 all three are 7 prompts (`FF_SETS.sets`, `FF_SETS.cats`). From the joint cutover (`FF_SETS.joint.from`, Dec 16 2026 on `claude/daily-755`, not live until approved) each date is Mixed 7 (E E E M M M H, ~2 double-Hard days a week) + Anime 5 + Games 5 (E E M M H, or a Medium finale), planned together by `tools/joint-plan.mjs` with 17 distinct prompts, ~14-day rest as a cost (scaled by answer depth: deep prompts return sooner, narrow ones later), nothing back within 3 days, never-dealt prompts released 2 a day, scarce slots first. Difficulty tags: `tools/prompt-tags.json` (from `docs/prompt-bank-final.xlsx`; 46 tags were judged on rewordings not yet applied, field `next`). `node tools/build-sets.mjs --report 14` writes `docs/daily-plan-report.md`; an undealable date stops the build. Rounds, results, ranks (`per7`) and challenge links follow the set length; practice stays 7.
- `cut/`: standalone cutscene pages (`?embed=1&id=` in the game), sound pre-rendered to `cut/snd/<id>.mp3`. Impacts use the shared ink sound kit `cut/inkfx.js` (whooshes, weighted hits, taiko, ringing tails, seal and gong), with each page's own atmosphere layered on top. The rival entrance and the Enemy Counter use only the brief set (`softHit`, `land`, `swipe`: soft, layered, over in ~.2 s, Hollow Knight-like). In-game UI sound is minimal: one muted pluck per answer. Re-record with `python3 tools/record-sounds.py [ids]` (server on :8765; high-pass + bass shelf, trims to the current length, soft fades), then bump `CUT_V` in `index.html`. Keep low end above ~50 Hz: no sub-bass booms. Enter or the skip button skips a clip (Enter on the reveal card skips the one coming). Performance (Dec 11 2026): the clip pages share the game's main thread, so clips warm up only in idle time after loading, never while a prompt is live (`coolWarm`), and never `x` (the visible backdrop: its warm-up showed the counter twice); frozen clips park their draw loop; the round timer is a CSS transition. Animate only transform/opacity; `will-change` sits only on the few filtered layers on the typing path (not on every card). `moves.html`, `deaths.html`, the `*-preview.html` pages and standalone `cut/` pages are developer-only: `ff-dev.js` sends players home (unlock a browser once with `#dev=<key>` from the gitignored `.env.dev-unlock`; localhost and in-game iframes stay open), and `_headers` marks them noindex.
- `supabase/functions/ff/`: backend (answer validation with Gemma, shared answer store, rate limits). `_shared/` holds the generated bank.
- `admin/review.html`: reviewer page for answers the AI was unsure about.
- `tools/`: build, check, expansion and nightly scripts. `tests/`: Bun tests plus Python browser tests.
- `docs/AI_VALIDATION.md`: backend setup and operations. Its "not merged" note is out of date; that work is on `main`.

## Commands
- `npm test`: data and cutscene checks, then `bun test tests/`. This is what CI runs (`.github/workflows/test.yml`).
- `npm run test:local`: full local suite (unit, SQL and browser). See below.
- `npm run dev`: local dev server (Bun). `npm run test:browser`: Python browser tests alone (needs `npm run dev` running and `CHROME` set).
- `npm run build:server`: regenerate the derived data after editing prompts. After changing a cutscene's timing, re-render its sound via the page's `__renderAudio` hook.

## Local test setup (dev Mac, already done; don't repeat)
- Installed: Bun 1.4.5 and PostgreSQL 17 (Homebrew, not a background service), plus Python Playwright with its headless Chromium (`~/Library/Caches/ms-playwright/`).
- **`npm run test:local`** runs everything. `bash tools/local-test.sh unit|sql|browser` runs one part.
  - **sql:** uses the test cluster at `~/ff-pgtest` on port 5499 (socket in `/tmp`, user `postgres`, trust auth) and creates it if missing. Starts Postgres only if it isn't running, and stops it afterwards only if the script started it. Sets `LC_ALL=en_US.UTF-8`, without which Postgres won't start on this Mac.
  - **Roles:** `tests/sql.test.sh` creates `anon`, `authenticated` and `service_role` (with BYPASSRLS, as on Supabase) in the local cluster only, and drops its throwaway database afterwards. Production permissions live in the Supabase migration and are untouched.
  - **browser:** finds the newest Playwright Chromium (or `$CHROME`, or Google Chrome), starts `tests/dev-server.ts` on :8790 if it isn't up, and stops it afterwards.
  - Overrides: `FF_PGDATA`, `FF_PGPORT`, `CHROME`.
- CI doesn't use this script. It runs `npm test`'s steps plus `sql.test.sh` against a Postgres 16 service container (`.github/workflows/test.yml`).

## Automation and services
- `.github/workflows/nightly.yml`: every day at 07:23 UTC, re-checks unsure answers, writes new prompts, builds answer pools and redeploys the function when anything changed. `expand.yml` (manual) has a `pools` mode for big pool runs. Needs the `GEMINI_API_KEY`, `FF_ADMIN_TOKEN` and `SUPABASE_ACCESS_TOKEN` secrets.
- Analytics: opt-in PostHog, loaded only after consent.

## Conventions
- One feature branch per piece of work (`claude/<name>`), a PR into `main`, merged with a merge commit after CI passes.
- Requires Node 20+ and Bun.
