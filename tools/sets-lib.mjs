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
// the rules a set must meet (set = 7 prompts, round 1..7)
export function problems(set, deepRound) {
  const out = [], games = set.filter(isGame).length;
  if (games < 3 || games > 4) out.push(`${games} game prompts (want 3–4)`);
  for (let i = 2; i < 7; i++) if (isGame(set[i]) === isGame(set[i - 1]) && isGame(set[i]) === isGame(set[i - 2])) out.push(`three ${isGame(set[i]) ? 'game' : 'anime'} prompts in a row at round ${i + 1}`);
  const fams = set.map(family).filter(Boolean); if (new Set(fams).size !== fams.length) out.push('a franchise appears twice');
  if (set.filter(p => shape(p) === 'who').length > 4) out.push('more than 4 "name a character" prompts');
  const deep = [4, 5, 6].filter(i => !set[i].open); if (deep.length !== 1 || (deepRound && deep[0] !== deepRound - 1)) out.push(`rounds 5–7 need exactly one single-franchise prompt${deepRound ? ` (round ${deepRound})` : ''}`);
  set.forEach((p, i) => { if (p.lvl !== i + 1) out.push(`round ${i + 1} has a level ${p.lvl} prompt`); if (p.answers.length < MIN_ANSWERS) out.push(`${p.id} has only ${p.answers.length} answers`); });
  return out; }
