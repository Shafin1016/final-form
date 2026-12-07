// Shared rules for the daily sets: how a prompt is classified, and what makes a set of 7 balanced.
// Used by tools/build-sets.mjs (writes daily-sets.js) and tests/sets.test.ts (checks it).
export const MIN_ANSWERS = 10;            // same bar as index.html: thinner prompts are never dealt
export const isGame = p => /^video games$/i.test(p.cat);
// franchise family: "Dragon Ball Z" and "Dragon Ball" clash, "Final Fantasy VII" and "Final Fantasy" clash; open prompts have none
export const family = p => p.open || /^any\b/i.test(p.src) ? null
  : p.src.toLowerCase().replace(/pok[eé]mon/g, 'pokemon').replace(/^(the legend of|super|studio)\s+/, '').replace(/\b(ii|iii|iv|v|vi|vii|viii|z|5|ultimate)\b/g, '').replace(/[^a-z ]/g, '').trim().split(/\s+/).slice(0, 2).join(' ');
// question shape: who (characters, creatures), titles (games, shows, films), makers (studios, creators), things (types, places, items)
export function shape(p) { const q = p.q.replace(/^Name (a|an|one of the|one)\s+/i, '').toLowerCase();
  if (/^(video )?game (with|where|set|released|that)\b/.test(q)) return 'titles';
  if (/character|member|villain|boss|protagonist|professor|summon|fighter|starter|\bmob\b|hashira|captain|saiyan|guardian|devil|angel|demigod|thie(f|ves)|student|pok[eé]mon$|tailed beast/.test(q)) return 'who';
  if (/^(anime |video game )?(studio|developer)( or studio)?$/.test(q)) return 'makers';
  if (/\b(type|region|piece|part|arc|item)s?\b/.test(q)) return 'things';
  if (/game|anime|film|series|console/.test(q)) return 'titles';
  return 'who'; }
// From this day on, sets mix broad prompts in early: rounds 1–4 of the daily need two open ("any series") prompts,
// and rounds 1–4 of the anime and games dailies at least one, so nobody is shut out by four niche franchises in a row.
// Earlier days were planned before the rule and are kept as they were.
export const MIX_FROM = 23;               // Dec 10 2026
export const mixOn = d => d >= MIX_FROM;
const openEarly = set => set.slice(0, 4).filter(p => p && p.open).length;
// the rules a set must meet (set = 7 prompts, round 1..7); mix: apply the early-mix rule above
export function problems(set, deepRound, mix = false) {
  const out = [], games = set.filter(isGame).length;
  if (games < 3 || games > 4) out.push(`${games} game prompts (want 3–4)`);
  for (let i = 2; i < 7; i++) if (isGame(set[i]) === isGame(set[i - 1]) && isGame(set[i]) === isGame(set[i - 2])) out.push(`three ${isGame(set[i]) ? 'game' : 'anime'} prompts in a row at round ${i + 1}`);
  const fams = set.map(family).filter(Boolean); if (new Set(fams).size !== fams.length) out.push('a franchise appears twice');
  if (set.filter(p => shape(p) === 'who').length > 4) out.push('more than 4 "name a character" prompts');
  const deep = [4, 5, 6].filter(i => !set[i].open); if (deep.length !== 1 || (deepRound && deep[0] !== deepRound - 1)) out.push(`rounds 5–7 need exactly one single-franchise prompt${deepRound ? ` (round ${deepRound})` : ''}`);
  if (mix && openEarly(set) < 2) out.push('rounds 1–4 need two open prompts');
  set.forEach((p, i) => { if (p.lvl !== i + 1) out.push(`round ${i + 1} has a level ${p.lvl} prompt`); if (p.answers.length < MIN_ANSWERS) out.push(`${p.id} has only ${p.answers.length} answers`); });
  return out; }

// ---- category dailies (anime only, games only) ----
// "Anime + games" prompts belong to both categories
export const CATS = ['anime', 'games'];
export const inCat = (p, cat) => cat === 'anime' ? /^anime( \+ games)?$/i.test(p.cat) : /^(video games|anime \+ games)$/i.test(p.cat);
// A category bank is too small for one prompt per exact level, so a round may take a prompt one level either side,
// as long as the run never gets easier. banned = ids already dealt that day in another daily (never in two at once).
// strict adds the softer rules: at most 4 "name a character" prompts and at least one open prompt in rounds 5–7.
export function catProblems(set, cat, banned = new Set(), strict = true, mix = false) {
  const out = [];
  if (set.length !== 7) out.push(`${set.length} prompts (want 7)`);
  set.forEach((p, i) => {
    if (!inCat(p, cat)) out.push(`${p.id} is not in the ${cat} category`);
    if (Math.abs(p.lvl - (i + 1)) > 1) out.push(`round ${i + 1} has a level ${p.lvl} prompt`);
    if (i && p.lvl < set[i - 1].lvl) out.push(`round ${i + 1} is easier than round ${i}`);
    if (p.answers.length < MIN_ANSWERS) out.push(`${p.id} has only ${p.answers.length} answers`);
    if (banned.has(p.id)) out.push(`${p.id} is already in another daily that day`); });
  if (new Set(set.map(p => p.id)).size !== set.length) out.push('a prompt appears twice');
  const fams = set.map(family).filter(Boolean); if (new Set(fams).size !== fams.length) out.push('a franchise appears twice');
  if (strict) {
    if (set.filter(p => shape(p) === 'who').length > 4) out.push('more than 4 "name a character" prompts');
    if (set.length === 7 && ![4, 5, 6].some(i => set[i].open)) out.push('rounds 5–7 need at least one open prompt');
    if (mix && openEarly(set) < 1) out.push('rounds 1–4 need an open prompt'); }
  return out; }
