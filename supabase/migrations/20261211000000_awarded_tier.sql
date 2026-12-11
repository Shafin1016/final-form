-- Final Form: the tier an AI-checked answer was first awarded in a real game.
-- An answer no person has reviewed is capped at B; the game lifts every fourth capped one to A. The first run that
-- scores an unreviewed answer saves the tier it got here (A or B), and from then on that is the answer's cap for every
-- player (live popularity can still lower it, never raise it). Set once, by the server, only on status 'ai' rows.
-- A reviewer's tier (the tier column) still wins once the answer is approved. Additive; safe to run more than once.
alter table ff_answers add column if not exists awarded_tier char(1) check (awarded_tier in ('A','B'));
