# Answer algorithm: instant checks and automatic ranking for unlisted answers

Goal: when a player types an answer that isn't on a prompt's list, the game decides at once whether it counts, gives it a rarity tier, and stores it so the next player gets it instantly. The "Checking…" pause goes away.

## What the game does today

| Step | Today | Time |
|---|---|---|
| Listed answer (exact, alias, typo, short form) | Matched in the browser (`FFCore.match`) | instant |
| Answer another player already got accepted | Preloaded from the shared store and matched in the browser | instant |
| Close miss | "Did you mean …?" suggestion | instant |
| Anything else | Timer pauses, "Checking …" spinner, backend asks Gemma 4 (`/validate`) | about 0.3–2.5 s; gives up at 4.5 s |
| Accepted new answer | Saved for everyone; tier comes from its share of players but is **capped at B** until a person or the nightly job approves it | — |
| Nightly job | Re-judges unsure or accepted answers with Gemma 4 31B and a wiki search; approves or rejects | once a day |
| Ranking (`FFCore.rankTiers`) | Answers are sorted by share of players and sliced into a pyramid: E 30%, D 25%, C 20%, B 14%, about 8% A, one S (the rarest) | — |

So the game already **stores** new answers and **ranks** them by popularity. What's missing:
1. **The wait.** Every unlisted guess still costs a model call while the player watches a spinner.
2. **A real rank for a brand-new answer.** Today it gets a flat cap (B), because it has no play data. There's no estimate of how obscure it is.
3. **Coverage.** The lists are about 30–60 answers per prompt, so many correct-but-unlisted answers fall through to the slow path.

## The algorithm

Five parts. The first three remove the wait; the last two rank and store.

### 1. A wide answer pool per prompt (makes "unknown" rare)
- Offline, for each prompt, generate every valid answer, not just the best-known 30–60. For example, "Name a mob from Minecraft" means every mob; "any anime villain" means a few thousand names. Use `expand-bank.mjs`, the nightly job and the Wikipedia/Fandom checks that already exist, and keep only wiki-confirmed entries.
- Save each entry as `{ key, name, aliases, prior }`. `prior` is the popularity estimate from step 4.
- Ship each day's pool with its daily: only 7 prompts, so a few hundred KB compressed. Load it in the background while the player is on the home page.
- A pool hit is instant and scores like a listed answer. This should cover most of what reaches the model today.

### 2. Check while the player types (hides the call for what's left)
- When the typed text stops matching anything locally for about 350 ms, quietly send it to `/validate` before the player presses Enter. Cache the answer per prompt and text.
- By the time they press Enter, the result is usually already back. A long answer gives the most time.
- Limit it: only text of 3 or more characters, at most one request in flight, and the existing `aiPerRound` budget still applies. Typing more cancels the pending request.

### 3. No spinner when a check is still running
- If the answer still isn't back when Enter is pressed, start the attack's **wind-up** (the anticipation part of the animation) instead of showing "Checking …". The timer stays paused, as it is today.
- The result decides how the wind-up ends: a hit plays the move, a miss becomes a whiff and the rival's counter.
- A wind-up lasts up to about a second, which hides the usual model time. Past 2.5 s the game shows a short "the judges are deciding" line, and at 4.5 s it gives up with no miss counted, as today.

### 4. Ranking a new answer (the core formula)
Rarity stays what it is today: how few players gave that answer. A new answer has no count yet, so estimate its share with a **prior** and let real plays take over.

```
estimated share  sh = (c + a × p0) / (n + a)

c  = players who gave this answer for this prompt
n  = players who answered this prompt
p0 = prior share: how often we expect players to name it (0..1)
a  = prior strength, e.g. 20 (worth 20 plays; real data dominates after ~100 plays)
```

How to get `p0`, highest weight first:
1. **Fame signal:** Wikipedia and Fandom page views for the answer's page, ranked against the prompt's other answers. Popular gives a high p0; obscure gives a low p0.
2. **Model estimate:** when Gemma accepts an answer, it also rates "how many fans would name this first", 1 to 5. Map that to the share range the tiers use: 1 is about 0.5% (Legendary range), 5 is about 15% (Common range).
3. **Fallback:** the median share of the prompt's answers in tiers C and B.
4. **Popularity sort (characters):** series popularity first (series page views), then the character's role (main > major > supporting > minor), then how much they appear (episodes or games). The pool build already records `meta: { fame, kind, series, role, appears }` for every entry. Non-character prompts (consoles, studios, games) need their own criteria. Before trusting it, check how well it predicts the tiers we already know.

Then put `sh` into the existing `rankTiers` table: the new answer takes the tier of the band its estimated share falls into. Nothing else about tiers changes.

Guards:
- **Never Mythic.** S stays the prompt's rarest listed answer, as today.
- **Capped at B until trusted.** An answer is trusted once **3 different players** have given it, or once the nightly job or a person approves it. This replaces the flat cap: the formula sets the rank, and the cap only stops a made-up or one-off answer from scoring Legendary.
- **Rank recomputed** whenever counts refresh, so a new answer moves toward its true tier as people play it.

### 5. Storing the new answer
- Normalise it with `FFCore.norm`. Match it against the list, the pool and the shared store with the same typo and short-form rules. If it's a new spelling of a known answer, store it as an **alias**, not a new answer.
- Otherwise ask the model for the canonical name, so "geralt" and "Geralt of Rivia" become one record. Store it as:
  `{ prompt, key, name, aliases[], status: provisional | trusted | rejected, count, distinct_players, first_seen, p0, source: pool | model | review }`
- It's visible to every player on their next load, which the shared store already does. The nightly job promotes it to `trusted` or removes it, and `pull-approved.mjs` can fold trusted answers into the built-in list.

## Measures (watch these to know it works)

| Measure | Target | Why |
|---|---|---|
| Local hit rate: share of correct guesses answered with no network call | > 95% | The main success measure: no wait |
| Waits shown: guesses where the player sees any delay over 1 s | < 1 in 200 | What the player feels |
| Check time p50 / p95 | < 400 ms / < 1.5 s | Must fit inside the wind-up |
| False accepts: wrong answers that counted (sample of 50 accepted answers checked each week) | < 2% | Keeps the game fair |
| False rejects: "I think this is an answer" claims later approved | falling over time | Coverage gaps to fix |
| Tier churn: new answers whose tier moves more than one band after 100 plays | < 20% | How good the prior is |
| Model calls per day | falling as pools grow | Cost and rate limits |

## Safety rules (unchanged in spirit)
- Rate limits per player, per IP and overall stay. Each player counts once per answer per prompt, so one person can't farm `distinct_players`.
- Rejected answers are remembered (7 days today) so the same junk isn't re-checked.
- The model never sets a tier on its own. It only supplies `p0`, and real plays override it.
- Must preserve: `ff-core.js` matching, `rankTiers` slices, `CFG` and `TIERS` balance. The new parts sit around them.

## Build order
1. **Pools for the dailies** (step 1): biggest win, needs only offline work and a load-time fetch. Measure the local hit rate before and after.
2. **Wind-up instead of spinner** (step 3): front end only; removes the awkward pause even before the pools are complete.
3. **Check while typing** (step 2): front end plus caching in `/validate`.
4. **Prior-based rank and the 3-player trust rule** (step 4): `ff-core.js` (`rankTiers` input), `dynTier` in `index.html`, one new column in the store, a model prompt change in `ai.ts`.
5. **Canonical names and aliases on store** (step 5): backend `handler.ts` and `store.ts`.

Each step ships alone. Steps 1–3 remove the wait; steps 4–5 make new answers rank fairly.

## Growing the lists (answer pipeline)
- **Answer sheet** (`npm run sheet:export`, then `npm run sheet:import -- FILE.xlsx`). Export picks the dealable prompts with short lists in the scarcest daily slots and writes a small .xlsx (copied to the Desktop). Fill it by hand or in a chat. Import does the rest in one run:
  - creates and tags new prompts, and retires the prompts they replace;
  - adds answers through `tools/bank-write.mjs` and checks each name against the prompt's wiki (tag `wiki`, else the series' Fandom wiki, else Wikipedia);
  - rebuilds the server data and re-plans the dailies from a week ahead when a prompt becomes dealable or is retired;
  - writes a report next to the file listing every answer it put in the pool or skipped.
- **`tools/bank-write.mjs`** is the one writer for answers:
  - a name the list would fuzzily read as a different answer becomes its own exact entry;
  - an answer or alias that would change how a recorded player answer (`tests/fixtures/panel_expected.json`) or a pool answer is read is skipped;
  - a new answer never adds a second Mythic;
  - unconfirmed answers go to the pool.
- **Nightly**:
  - `build-pools --auto` also builds pools for dealable prompts with fewer than 60 listed answers, scarcest slot first.
  - Once a week `tools/review-issue.mjs` opens a GitHub issue that lists new pool answers, shortest lists first, at most 25 per prompt. Tick the wrong ones and close the issue as completed (only the repo owner's close counts; "not planned" discards it).
  - The next night drops the ticked answers, moves the rest into the lists (`answer-sheet.mjs --promote`, up to 250 per list), re-plans from a week ahead, tests and publishes.
