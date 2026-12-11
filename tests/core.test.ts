// The shared matcher must judge answers exactly as the game did before the AI work (frozen from main),
// and the browser and server copies must be identical.
import { test, expect, describe } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dir, '..');
const ctx: any = { window: {} }; vm.createContext(ctx);
// prompts-auto.js holds the nightly job's AI-written prompts; the server bank includes them too
for (const f of ['ff-core.js', 'prompts.js', 'prompts2.js', 'prompts3.js', 'prompts-auto.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
const C = ctx.window.FFCore, PROMPTS = ctx.window.FF_PROMPTS.map((p: any) => ({ ...p, ...C.parseAnswers(p.a) }));
C.setKnown(PROMPTS);

test('5,000+ panel answers match exactly as before', () => {
  const exp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/panel_expected.json'), 'utf8'));
  const diffs: string[] = [];
  for (const [k, want] of Object.entries(exp)) { const [id, raw] = k.split('\t'), p = PROMPTS.find((x: any) => x.id === id); const m = C.match(p, raw); const got = m.ans ? m.ans.key : m.ambiguous ? 'AMB' : 'NONE'; if (got !== want) diffs.push(`${id} "${raw}": ${want} -> ${got}`); }
  expect(diffs).toEqual([]);
});
test('server copy of the core and bank is up to date', () => {
  expect(fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared/ff-core.js'), 'utf8')).toBe(fs.readFileSync(path.join(ROOT, 'ff-core.js'), 'utf8'));
  const bank = fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared/bank.js'), 'utf8');
  expect(JSON.parse(bank.slice(bank.indexOf('['), bank.lastIndexOf(']') + 1)).length).toBe(PROMPTS.length);
});
test('extra answers: matched only after the bank, unreviewed ones are capped', () => {
  const p = { ...PROMPTS.find((x: any) => x.id === 'consoles') }; p.answers = p.answers.slice();
  C.addExtra(p, [{ key: 'bandaiplaydia', name: 'Bandai Playdia', aliases: ['playdia'], tier: null, status: 'ai' },
                 { key: 'supernintendo', name: 'Super Nintendo', aliases: ['sfc'], tier: null, status: 'ai' },
                 { key: 'pioneerlaseractive', name: 'Pioneer LaserActive', aliases: [], tier: 'S', status: 'approved' }]);
  const a = C.match(p, 'playdia'); expect(a.ans.name).toBe('Bandai Playdia'); expect(a.extra).toBe(true); expect(C.capTier(a.ans, 'S')).toBe('B');
  const b = C.match(p, 'sfc'); expect(b.ans.key).toBe('supernintendo'); expect(b.ans.ai).toBe(true); expect(C.capTier(b.ans, 'S')).toBe('B');
  expect(C.match(p, 'Super Nintendo').ans.ai).toBeUndefined();               // the bank answer itself is untouched
  const c = C.match(p, 'pioneer laseractive'); expect(C.capTier(c.ans, 'S')).toBe('S');  // reviewed: no cap
  expect(C.capTier(a.ans, 'D')).toBe('D');                                   // cap only lowers
  expect(C.match(p, 'Playstaton 2').ans.name).toBe('PlayStation 2');
  // once a game has awarded an unreviewed answer A, A is its cap for everyone (still never Mythic, still only lowers)
  C.addExtra(p, [{ key: 'bandaiplaydia', name: 'Bandai Playdia', aliases: [], tier: null, status: 'ai', awarded: 'A' }]);
  expect(C.capTier(a.ans, 'S')).toBe('A'); expect(C.capTier(a.ans, 'C')).toBe('C');
  C.addExtra(p, [{ key: 'zzz', name: 'Zzz', aliases: [], tier: null, status: 'ai', awarded: 'B' }]);
  expect(C.capTier(C.match(p, 'zzz').ans, 'A')).toBe('B');
});

test('sequel numbers must agree for loose matches (from a real play report)', () => {
  const m = (id: string, raw: string) => { const r = C.match(PROMPTS.find((x: any) => x.id === id), raw); return r.ans ? r.ans.name : r.ambiguous ? 'AMB' : null; };
  expect(m('fire-emblem', 'fire emblem 2')).toBe('Fire Emblem Gaiden');      // was Fire Emblem (GBA) via "fire emblem 7"
  expect(m('fire-emblem', 'fe13')).toBe('Fire Emblem Awakening');
  expect(m('fire-emblem', 'fire emblem 18')).toBe(null);
  expect(m('ps1-games', 'mega man x5')).toBe(null);                          // was Mega Man X4
  expect(m('persona-games', 'persona 7')).toBe(null);
  expect(m('fighting-games', 'tekken 5')).toBe('Tekken');                     // a listed series still takes its sequels
});

describe('"Did you mean …?" suggestions', () => {
  const P = (id: string) => { const p = PROMPTS.find((x: any) => x.id === id); return { ...p, answers: p.answers.slice(), _sug: null }; };
  const sug = (id: string, raw: string) => { const p = P(id); return C.match(p, raw).ans ? 'MATCHED' : (C.suggest(p, raw) || { name: null }).name; };
  test('misremembered names get the right suggestion', () => {
    expect(sug('op-strawhats', 'Frankie')).toBe('Franky');
    expect(sug('op-strawhats', 'Ussop')).toBe('Usopp');
    expect(sug('op-strawhats', 'Sanjii Vinsmoke')).toBe('Sanji');
  });
  test('short names: sound-alike spellings (Levi, Eren, Nami, Brook)', () => {
    for (const x of ['leve', 'levey', 'Leevi']) expect(sug('aot-survey', x)).toBe('Levi Ackerman');
    expect(sug('aot-survey', 'Eran')).toBe('Eren Yeager');
    expect(sug('op-strawhats', 'Nammy')).toBe('Nami');
    expect(sug('op-strawhats', 'Bruk')).toBe('Brook');
    expect(sug('op-strawhats', 'Jinbay')).toBe('Jinbe');
  });
  test('short sound-alikes need the same opening letters', () => {
    expect(sug('elden-demigods', 'melina')).toBe(null);     // not Malenia
    expect(sug('white-hair', 'yhwach')).toBe(null);          // not Yuki
    expect(sug('swords', 'zeke')).toBe(null);                // not Zack
  });
  test('short guesses, sequel numbers and far-off guesses get nothing', () => {
    expect(sug('swords', 'jack')).toBe(null);                           // too short to guess at
    expect(sug('female-leads', 'resident evil zero')).toBe(null);       // never "Resident Evil 3"
    expect(sug('female-leads', 'mother 3')).toBe(null);
    expect(sug('white-hair', 'makima')).toBe(null);
    expect(sug('consoles', 'my microwave')).toBe(null);
  });
  test('two equally close answers -> no suggestion (it never picks for the player)', () => {
    const p = { answers: [] as any[], keys: new Map() }; Object.assign(p, C.parseAnswers('B Marion\nB Marian'));
    expect(C.suggest(p, 'Mariun')).toBe(null);
  });
  test('works for answers validated by other players too', () => {
    const p = P('consoles'); C.addExtra(p, [{ key: 'vtechsocrates', name: 'VTech Socrates', aliases: [], status: 'approved' }]);
    expect(C.match(p, 'Vtek Sokrates').ans).toBeUndefined();
    expect((C.suggest(p, 'Vtek Sokrates') || {}).name).toBe('VTech Socrates');
  });
  test('part of a name: a distinctive word offers its answer, a shared one the most popular holder', () => {
    const p: any = { q: 'Name a ninja', answers: [], keys: new Map() }; Object.assign(p, C.parseAnswers('E Kakashi Hatake\nD Itachi Uchiha\nC Sasuke Uchiha\nB Shisui Uchiha\nB Might Guy (Konoha)\nE Naruto Uzumaki\nD Rock Lee\nC Neji Hyuga\nC Hinata Hyuga\nB Tenten\nA Yamato\nS Kabuto Yakushi'));
    const s = (r: string) => (C.suggest(p, r) || {}).name || null;
    expect(s('hatake')).toBe('Kakashi Hatake'); expect(s('hatak')).toBe('Kakashi Hatake'); expect(s('uchiha')).toBe('Itachi Uchiha');
    expect(s('itachi uchia')).toBe('Itachi Uchiha'); expect(s('ninja')).toBe(null); expect(s('konoha')).toBe(null);   // question words and bracketed tags never count
    expect(s('uchiah')).toBe(null);                                                                                   // a misspelt shared word picks nobody
  });
  // the partial-name guesses above turn a few real wrong guesses into a suggestion the player can still decline
  test('rarely suggests anything for the 752 wrong panel guesses (< 3.5%), and is fast', () => {
    const exp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/panel_expected.json'), 'utf8'));
    let n = 0, s = 0; for (const [k, v] of Object.entries(exp)) { if (v !== 'NONE') continue; n++; const [id, raw] = k.split('\t'); if (C.suggest(PROMPTS.find((x: any) => x.id === id), raw)) s++; }
    expect(n).toBeGreaterThan(700); expect(s / n).toBeLessThan(0.035);
    const big = PROMPTS.reduce((a: any, b: any) => a.answers.length > b.answers.length ? a : b), t = performance.now();
    for (let i = 0; i < 100; i++) C.suggest(big, 'zzqx studio ' + i); expect((performance.now() - t) / 100).toBeLessThan(20);
  });
  test('the matcher itself is unchanged (suggestions never auto-accept)', () => {
    expect(C.match(P('op-strawhats'), 'Frankie').none).toBe(true);
  });
});

test('every prompt has exactly one Mythic: its rarest answer, whatever its share', () => {
  const list = (shares: number[]) => shares.map((sh, i) => ({ key: 'k' + i, sh, hand: 'C' }));
  const S = (t: any) => [...t.map.entries()].filter(([, v]: any) => v === 'S').map(([k]: any) => k);
  expect(S(C.rankTiers(list([.24, .2, .1, .08, .05, .04, .03, .02, .007])))).toEqual(['k8']);
  expect(S(C.rankTiers(list(Array.from({ length: 70 }, (_, i) => i === 69 ? .004 : i === 68 ? .006 : .9 / 68))))).toEqual(['k69']);
  for (const p of PROMPTS) for (const sh of [null, .01]) expect(S(C.rankTiers(p.answers.map((a: any) => ({ key: a.key, sh, hand: a.tier })))).length).toBe(1);
});

test('home tiers: a diamond fitted to the hand-written order; popularity moves one step at most; one Mythic', () => {
  const hands = 'EEDDDCCCCBBBBAAS'.split(''), mk = (sh: (i: number) => number | null) => hands.map((hand, i) => ({ key: 'k' + i, hand, sh: sh(i) }));
  // no stats yet: the homes, cut from the hand-written order into a diamond (few Common, widest Uncommon, one Mythic)
  const home = hands.map((_, i) => C.rankTiers(mk(() => null)).map.get('k' + i));
  expect(home.join('')).toBe('EDDDDDCCCCBBBAAS');
  const step = (t: any) => home.map((h, i) => Math.abs('EDCBAS'.indexOf(t.map.get('k' + i)) - 'EDCBAS'.indexOf(h)));
  // popularity fully reversed (the Legendaries and the Mythic are the most given): nobody moves more than one step
  const rev = C.rankTiers(mk(i => (i + 1) / 200));
  expect(Math.max(...step(rev))).toBeLessThanOrEqual(1);
  expect(rev.map.get('k0')).toBe('D');                                         // an unloved Common rises one step
  expect(rev.map.get('k15')).toBe('A');                                        // the popular Mythic drops to Legendary only
  expect([...rev.map.values()].filter(t => t === 'S').length).toBe(1);
  expect(rev.map.get('k13')).toBe('S');                                        // the least given Legendary takes its place
  // a long tail of never-given answers doesn't creep up a tier
  const tail = C.rankTiers(mk(i => i < 4 ? 0.2 : 0));
  expect(home.slice(4).every((h, j) => tail.map.get('k' + (j + 4)) === h)).toBe(true);
  // real prompts: always exactly one Mythic, and Common is the smallest band
  for (const p of PROMPTS.filter((x: any) => x.answers.length >= 30)) { const t = [...C.rankTiers(p.answers.map((a: any) => ({ key: a.key, sh: null, hand: a.tier }))).map.values()];
    const c = (x: string) => t.filter(v => v === x).length; expect(c('S')).toBe(1); expect(c('E')).toBeLessThan(c('D')); }
});

test('minimum answers: every level keeps enough dealt prompts, and scheduled AI prompts clear the bar', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), MIN = Number((html.match(/const MIN_ANSWERS = (\d+)/) || [])[1]);
  expect(MIN).toBeGreaterThanOrEqual(10);
  for (let l = 1; l <= 7; l++) expect(PROMPTS.filter((p: any) => p.lvl === l && p.day == null && p.answers.length >= MIN).length).toBeGreaterThanOrEqual(5);
  for (const p of PROMPTS.filter((p: any) => p.day != null)) expect(p.answers.length).toBeGreaterThanOrEqual(MIN);
  expect(Number((fs.readFileSync(path.join(ROOT, 'tools/nightly.mjs'), 'utf8').match(/env\('MIN_ANSWERS', '(\d+)'\)/) || [])[1])).toBeGreaterThanOrEqual(MIN);
});

test("another real thing's name is never a typo of a listed answer (cross-bank probe)", () => {
  const m = (id: string, raw: string) => { const p = PROMPTS.find((x: any) => x.id === id), r = C.match(p, raw); return r.ans ? r.ans.name : r.ambiguous ? 'AMB' : null; };
  const sure = (id: string, raw: string) => { const s = C.suggestInfo(PROMPTS.find((x: any) => x.id === id), raw); return s && s.sure ? s.ans.name : null; };
  expect(m('game-villains', 'Mario')).toBeNull();                  // was Wario
  expect(m('game-guns', 'Batman')).toBeNull();                     // was Fat Man
  expect(m('fighting-games', 'Justice')).toBeNull();               // was Injustice
  expect(m('female-leads', 'Final Fantasy VIII')).toBeNull();      // was Final Fantasy XIII
  expect(sure('scars', 'Sora (Kingdom Hearts)')).toBeNull();       // was auto-counted as Saïx
  expect(sure('ff-summons', 'Dragon Fist')).toBeNull();            // a word shuffle plus a slip: offered, not counted
  // unchanged: real slips, franchise entries, names without their tag, Japanese name order
  expect(m('game-villains', 'Bowzer')).toBe('Bowser');
  expect(m('mecha-anime', 'Gundam Thunderbolt')).toBe('Mobile Suit Gundam');
  expect(m('scars', 'Kakashi Hatake')).toBe('Kakashi Hatake (Naruto)');
  expect(sure('op-strawhats', 'Zoro Roronoa')).toBe('Roronoa Zoro');
});
