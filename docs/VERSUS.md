# Versus

A live 1v1 match against a friend. Both players get the same seven prompts (a random practice set of the kind the host picks: Daily, Anime or Video game) and answer each one at the same moment. Each player fights a **double** of the other: the hero with inverted colours and a crimson scarf (`?rival=twin` in every `cut/*.html`).

## Rules
- Answer checking, rarity tiers and the damage table are the solo game's (`ff-core.js`, `TIERS`, `CFG`). Your tier hits your opponent's double (200 HP, Mythic = instant K.O.). A Common costs you 20 HP, and a miss, skip or timeout means the double counterattacks you for 25.
- A double that's K.O.'d stays down. Later hits still score points.
- At 0 HP you're down: you sit out the remaining rounds.
- Who wins: a forfeit loses. Otherwise a player still standing beats one who's down, then more damage dealt wins, then points. Otherwise it's a draw (`FFVersus.outcome`).
- Disconnects: once one player is ready for a round, the other has 40 s (cutscene time plus a 30 s grace) to be ready too. After that they forfeit. Leaving a live match also forfeits it.
- Versus saves nothing to runs, streaks, daily results, practice bests or the shared rarity stats. The only local record is `ff_vs_hist` (the last 50 matches), alongside `ff_vs_auth` (the session).

## How it works
- **Accounts:** Supabase anonymous sign-in plus a username, stored in `ff_profiles`: 3–16 letters, numbers or `_`, unique ignoring case. There's no email or password, and the account lives in that browser.
- **Server:** `supabase/functions/ff/versus.ts` owns each match (`ff_matches`): players, round, deadlines and both answers. Routes are `/vs/me|name|create|join|ready|answer|state|leave`. Every route needs the player's access token, which `index.ts` checks with Supabase Auth. It applies deadlines lazily on each call, because edge functions have no timers. Writes use an optimistic version check.
- **Answer check, and what is trusted:** the client sends the answer key and the tier it computed. The server only accepts a key that's on the prompt's list, so a made-up answer lands as no attack. Shared (AI-checked or pool) answers are capped at the unreviewed tier and are never Mythic. For a **listed** answer, the claimed tier is trusted: tiers come from live shares blended with the client-only seed (`seed.js`), which the server doesn't have. A player using devtools could therefore claim Mythic for a listed Common. The damage is limited to that one friendly match, which counts toward nothing. Closing the gap means giving the server the seed and the same `blend()` so it can compute the tier itself.
- **Live sync:** after every change the server broadcasts the public match state on the Realtime channel `ffvs-<match id>`. A round's answers stay hidden until both are in. The client in `ff-versus.js` is a small Phoenix websocket listener with no supabase-js. While a client is waiting, it also polls `/vs/state`: every 15 s when Realtime is connected, every 2.5 s when it isn't. The polling is also what triggers deadlines and forfeits.
- **Free tier:** a typical match makes about 40–60 function calls (an invite left open adds about 4 a minute) and about 40 Realtime messages. Against the free plan's 500k function invocations and 2M Realtime messages a month (shared with the rest of the game), that's thousands of matches.

## Setup (once, in Supabase)
1. Authentication → Sign In / Providers → turn on **Anonymous sign-ins**. In Realtime → Settings, keep public channels allowed: the game joins `ffvs-<id>` as a public broadcast channel. Optional: add CAPTCHA (Turnstile) against sign-up abuse. The client doesn't send a captcha token yet.
2. Apply the migration: `supabase db push` (`supabase/migrations/20261208000000_versus.sql`).
3. Deploy the function (`supabase functions deploy ff`). It reads `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEYS`, both injected by Supabase. Until steps 1 and 2 are done, `/vs/*` answers with an error and every other route works as before.

`ff-config.js` has `sb: { url, key }`, the project URL and the publishable key. Both are public by design.

## Testing
- `bun test tests/versus.test.ts`: accounts, invites, the round clock, answer checks, forfeits and scoring.
- `tests/versus_test.py`: two browsers against `tests/dev-server.ts`, which fakes Auth and Realtime. Covers the whole match, and checks that no run is saved and no solo data changes. It runs in `npm run test:local`.
- Dev server switches: `VS_LOG=1` logs `/vs/*` calls, `VS_NO_RT=1` drops broadcasts (polling only), and `VS_GRACE_MS` shortens the forfeit grace.
