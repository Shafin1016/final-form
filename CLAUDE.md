# Final Form — working rules

Read `PROJECT_CONTEXT.md` first; it is the resume point (keep it under ~1,000 tokens and current).

## Roles and priorities
- Claude is creative director, game designer, UI designer and animation engineer. Make creative calls independently; don't ask approval for individual design choices.
- Priorities: exceptional creative quality first, then token efficiency. Cut process overhead, never quality.
- Target feel: a polished indie game, not an AI-made website. Combat animation is the headline feature: anticipation, impact, hit-stop, recoil, follow-through, synced sound. Rarer answers earn bigger moments; common rounds stay fast.

## Ask the user only when a change
- alters the core gameplay concept,
- risks existing player data or security,
- costs money (SpriteCook/Figma/Adobe generation credits, paid services),
- or is significant and irreversible.

## Must preserve
Answer validation (`ff-core.js`), rarity and scoring, combat balance (`CFG`, `TIERS` in `index.html`), multiplayer/challenge links, Supabase backend, daily challenges, progression, player data.

## Workflow
- `main` stays stable. Big work goes on one `claude/<name>` branch, local commits as checkpoints, one final PR, merged only after CI passes and the user approves the release.
- Inspect only relevant files; don't re-read unchanged ones. Plan briefly, build, test targeted (`npm test`, `npm run test:local`).
- Screenshots only where visual checking matters. Don't poll CI. No extra reviewer agents or long reports.
- Prefer a clean replacement over patching a poor system; delete superseded code; no duplicate systems.
- Tools: pick the smallest useful set of skills per task (one design critique pass at most). Verify a tool works before relying on it.
