// Versus: usernames, invites, the round clock, answer checks, forfeits, and the scoring rules both screens share.
// Run: bun test tests/   (in-memory store, fake auth, captured broadcasts — no network)
import { test, expect, describe } from 'bun:test';
import { makeApp } from '../supabase/functions/ff/handler.ts';
import { VS, tick, cleanName, cleanCode } from '../supabase/functions/ff/versus.ts';
import { memoryStore } from './memory-store.ts';
import { BANK } from '../supabase/functions/_shared/bank.js';
import '../ff-versus.js';

const FV = (globalThis as any).FFVersus, C = (globalThis as any).FFCore;
const TIERS: any = { S: { pts: 100, taken: 0 }, A: { pts: 75, taken: 0 }, B: { pts: 50, taken: 0 }, C: { pts: 35, taken: 0 }, D: { pts: 25, taken: 0 }, E: { pts: 20, taken: 20 } };
const CFG = { rounds: 7, hp: 100, rivalHP: 200, missDmg: 25 };
const SEVEN = (BANK as any[]).slice(0, 7).map(b => b.id);
const bankKey = (pid: string) => C.parseAnswers((BANK as any[]).find(b => b.id === pid).a).answers[0].key;

function setup() {
  let t = 1_000_000; const now = () => t;
  const store = memoryStore({ now }), sent: any[] = [];
  const app = makeApp(store, null, { allowedOrigins: ['*'] }, { now, pools: {}, bg: p => { p.catch(() => { }); },
    versus: { verify: async tok => /^u\d$/.test(tok) ? tok : null, broadcast: async (topic, event, payload) => { sent.push({ topic, event, payload }); } } });
  const call = async (tok: string | null, path: string, body?: any) => {
    const r = await app(new Request('http://fn/functions/v1/ff' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }));
    return { status: r.status, json: await r.json() as any };
  };
  const advance = (ms: number) => { t += ms; };
  async function live() {   // two named players in a live match
    await call('u1', '/vs/name', { name: 'Alice' }); await call('u2', '/vs/name', { name: 'Bob' });
    const c = await call('u1', '/vs/create', { kind: 'anime', set: 3, prompts: SEVEN });
    const j = await call('u2', '/vs/join', { code: c.json.match.code });
    return j.json.match.id as string;
  }
  async function startRound(id: string, r: number) { await call('u1', '/vs/ready', { id, r }); return call('u2', '/vs/ready', { id, r }); }
  return { store, call, advance, live, startRound, sent };
}

describe('accounts', () => {
  test('a token is required, and a bad one is refused', async () => {
    const t = setup();
    expect((await t.call(null, '/vs/me')).status).toBe(401);
    expect((await t.call('nope', '/vs/me')).status).toBe(401);
  });
  test('usernames: charset, length, unique ignoring case, renaming keeps your own', async () => {
    const t = setup();
    expect((await t.call('u1', '/vs/me')).json.name).toBe(null);
    for (const bad of ['ab', 'x'.repeat(17), 'no spaces', '<b>hi</b>', 'émile']) expect((await t.call('u1', '/vs/name', { name: bad })).status).toBe(400);
    expect((await t.call('u1', '/vs/name', { name: 'Ink_Blade7' })).json.name).toBe('Ink_Blade7');
    expect((await t.call('u2', '/vs/name', { name: 'ink_blade7' })).status).toBe(409);
    expect((await t.call('u1', '/vs/name', { name: 'INK_BLADE7' })).status).toBe(200);
    expect((await t.call('u1', '/vs/me')).json.name).toBe('INK_BLADE7');
  });
  test('clean helpers agree between server and client', () => {
    for (const s of ['Bob', 'ab', 'A_1', 'x y', '']) expect(FV.cleanName(s)).toBe(cleanName(s));
    for (const s of ['abcde', 'ABCD1', 'ABC2E', 'ABCDEF', 'ABCO2']) expect(FV.cleanCode(s)).toBe(cleanCode(s));
  });
});

describe('invites', () => {
  test('create needs a name and a real 7-prompt set; join takes the code in any case', async () => {
    const t = setup();
    expect((await t.call('u1', '/vs/create', { kind: 'anime', prompts: SEVEN })).status).toBe(400);
    await t.call('u1', '/vs/name', { name: 'Alice' }); await t.call('u2', '/vs/name', { name: 'Bob' });
    expect((await t.call('u1', '/vs/create', { kind: 'chess', prompts: SEVEN })).status).toBe(400);
    expect((await t.call('u1', '/vs/create', { kind: 'anime', prompts: SEVEN.slice(0, 6) })).status).toBe(400);
    expect((await t.call('u1', '/vs/create', { kind: 'anime', prompts: [...SEVEN.slice(0, 6), 'nope'] })).status).toBe(400);
    const c = await t.call('u1', '/vs/create', { kind: 'anime', set: 3, prompts: SEVEN });
    expect(c.json.match.status).toBe('lobby'); expect(c.json.match.code).toMatch(/^[A-Z2-9]{5}$/); expect(c.json.match.me).toBe('h');
    const j = await t.call('u2', '/vs/join', { code: c.json.match.code.toLowerCase() });
    expect(j.json.match.status).toBe('live'); expect(j.json.match.me).toBe('g'); expect(j.json.match.names).toEqual({ h: 'Alice', g: 'Bob' });
    expect(t.sent.at(-1).topic).toBe('ffvs-' + c.json.match.id);
    await t.call('u3', '/vs/name', { name: 'Cleo' });
    expect((await t.call('u3', '/vs/join', { code: c.json.match.code })).status).toBe(409);   // already has two players
    expect((await t.call('u3', '/vs/state', { id: c.json.match.id })).status).toBe(403);
  });
  test('an unused invite expires', async () => {
    const t = setup(); await t.call('u1', '/vs/name', { name: 'Alice' });
    const c = await t.call('u1', '/vs/create', { kind: 'games', prompts: SEVEN });
    t.advance(VS.lobbyMs + 1);
    const s = await t.call('u1', '/vs/state', { id: c.json.match.id });
    expect(s.json.match.status).toBe('done'); expect(s.json.match.expired).toBe(true);
  });
});

describe('rounds', () => {
  test('a round starts only when both are ready; answers before that are ignored', async () => {
    const t = setup(), id = await t.live();
    const one = await t.call('u1', '/vs/ready', { id, r: 0 });
    expect(one.json.match.rounds[0].start).toBe(null);
    await t.call('u1', '/vs/answer', { id, r: 0, key: bankKey(SEVEN[0]), tier: 'C' });
    const two = await t.call('u2', '/vs/ready', { id, r: 0 });
    expect(two.json.match.rounds[0].start).not.toBe(null); expect(two.json.match.rounds[0].ans).toEqual({});
  });
  test("the opponent's answer stays hidden until the round ends, then both advance", async () => {
    const t = setup(), id = await t.live(); await t.startRound(id, 0);
    const a = await t.call('u1', '/vs/answer', { id, r: 0, key: bankKey(SEVEN[0]), tier: 'B' });
    expect(a.json.match.rounds[0].ans.h.tier).toBe('B');
    const peek = await t.call('u2', '/vs/state', { id });
    expect(peek.json.match.rounds[0].ans.h).toEqual({ hidden: true });
    expect(t.sent.at(-1).payload.rounds[0].ans.h).toEqual({ hidden: true });       // broadcasts never leak it either
    const b = await t.call('u2', '/vs/answer', { id, r: 0, why: 'skip' });
    expect(b.json.match.r).toBe(1); expect(b.json.match.rounds[0].ans.h.tier).toBe('B'); expect(b.json.match.rounds[0].ans.g.why).toBe('skip');
    expect((await t.call('u2', '/vs/answer', { id, r: 0, why: 'time' })).json.match.r).toBe(1);   // late duplicate ignored
  });
  test('tier claims are checked: an answer that is not on the list lands as no attack', async () => {
    const t = setup(), id = await t.live(); await t.startRound(id, 0);
    await t.call('u1', '/vs/answer', { id, r: 0, key: 'notarealanswer', tier: 'S' });
    const m = (await t.call('u2', '/vs/answer', { id, r: 0, key: bankKey(SEVEN[0]), tier: 'X' })).json.match;
    expect(m.rounds[0].ans.h).toEqual({ tier: null, name: null, why: 'unverified' });
    expect(m.rounds[0].ans.g.tier).toBe(null);
  });
  test('a shared (AI-checked) answer is capped below Mythic and Legendary', async () => {
    const t = setup(), id = await t.live(); await t.startRound(id, 0);
    await t.store.addAnswer(SEVEN[0], 'zzzextra', 'Zzz Extra', ['zzzextra'], 'ai', 'm', 0.9);
    const m = (await t.call('u1', '/vs/answer', { id, r: 0, key: 'zzzextra', tier: 'S' })).json.match;
    expect(m.rounds[0].ans.h.tier).toBe(C.UNREVIEWED_CAP);
  });
  test('the deadline is applied lazily: a player who never answers gets a time miss', async () => {
    const t = setup(), id = await t.live(); await t.startRound(id, 0);
    await t.call('u1', '/vs/answer', { id, r: 0, key: bankKey(SEVEN[0]), tier: 'D' });
    t.advance(VS.roundMs + VS.graceMs + 1);
    const m = (await t.call('u1', '/vs/state', { id })).json.match;
    expect(m.r).toBe(1); expect(m.rounds[0].ans.g.why).toBe('time');
  });
  test('a full match ends after seven rounds', async () => {
    const t = setup(), id = await t.live(); let m: any;
    for (let r = 0; r < 7; r++) { await t.startRound(id, r); await t.call('u1', '/vs/answer', { id, r, key: bankKey(SEVEN[r]), tier: 'C' }); m = (await t.call('u2', '/vs/answer', { id, r, why: 'skip' })).json.match; }
    expect(m.status).toBe('done'); expect(FV.outcome(m, TIERS, CFG)).toBe('h');
  });
  test('concurrent answers both count (optimistic lock retries)', async () => {
    const t = setup(), id = await t.live(); await t.startRound(id, 0);
    await Promise.all([t.call('u1', '/vs/answer', { id, r: 0, why: 'skip' }), t.call('u2', '/vs/answer', { id, r: 0, why: 'time' })]);
    const m = (await t.call('u1', '/vs/state', { id })).json.match;
    expect(m.r).toBe(1); expect(m.rounds[0].ans.h.why).toBe('skip'); expect(m.rounds[0].ans.g.why).toBe('time');
  });
});

describe('disconnects', () => {
  test('30 s grace: a player who never comes back to ready loses by forfeit', async () => {
    const t = setup(), id = await t.live();
    await t.call('u1', '/vs/ready', { id, r: 0 });
    t.advance(VS.readyGraceMs - 1000); expect((await t.call('u1', '/vs/state', { id })).json.match.status).toBe('live');
    t.advance(2000); const m = (await t.call('u1', '/vs/state', { id })).json.match;
    expect(m.status).toBe('done'); expect(m.forfeit).toBe('g'); expect(FV.outcome(m, TIERS, CFG)).toBe('h');
  });
  test('leaving a live match forfeits it', async () => {
    const t = setup(), id = await t.live();
    const m = (await t.call('u2', '/vs/leave', { id })).json.match;
    expect(m.forfeit).toBe('g'); expect(FV.outcome(m, TIERS, CFG)).toBe('h');
  });
});

describe('scoring rules (FFVersus.tally / outcome)', () => {
  const R = (h: any, g: any) => ({ done: 1, ans: { h, g } });
  const M = (rounds: any[], extra: any = {}) => ({ status: 'done', rounds, ...extra });
  test('tiers hit the double with the solo damage table; Common costs HP; a miss is a counterattack', () => {
    const P = FV.tally(M([R({ tier: 'A' }, { tier: 'E' }), R({ tier: null, why: 'time' }, { tier: 'C' })]), TIERS, CFG);
    expect(P.h).toMatchObject({ dealt: 75, foe: 125, hp: 75, score: 75 });
    expect(P.g).toMatchObject({ dealt: 55, foe: 145, hp: 80, score: 55 });
  });
  test('Mythic is an instant K.O.; damage never goes past the double', () => {
    const P = FV.tally(M([R({ tier: 'B' }, { tier: 'D' }), R({ tier: 'S' }, { tier: 'D' }), R({ tier: 'A' }, { tier: 'D' })]), TIERS, CFG);
    expect(P.h.dealt).toBe(200); expect(P.h.foe).toBe(0); expect(P.h.score).toBe(225);
  });
  test('standing beats knocked out; then damage; then points; else a draw', () => {
    const miss = { tier: null, why: 'time' };
    const ko = FV.tally(M([R(miss, { tier: 'D' }), R(miss, { tier: 'D' }), R(miss, { tier: 'D' }), R(miss, { tier: 'D' }), R({ tier: 'S' }, { tier: 'D' })]), TIERS, CFG);
    expect(ko.h.hp).toBe(0); expect(ko.h.hits[4]).toMatchObject({ why: 'down', dealt: 0 });   // down: the late Mythic counts for nothing
    expect(FV.outcome(M([R(miss, { tier: 'D' }), R(miss, { tier: 'D' }), R(miss, { tier: 'D' }), R(miss, { tier: 'D' })]), TIERS, CFG)).toBe('g');
    expect(FV.outcome(M([R({ tier: 'B' }, { tier: 'C' })]), TIERS, CFG)).toBe('h');
    expect(FV.outcome(M([R({ tier: 'C' }, { tier: 'C' })]), TIERS, CFG)).toBe('draw');
    expect(FV.outcome({ status: 'live', rounds: [] }, TIERS, CFG)).toBe(null);
    expect(FV.outcome(M([], { forfeit: 'h' }), TIERS, CFG)).toBe('g');
  });
  test("the client's rules match the real TIERS/CFG in index.html", async () => {
    const html = await Bun.file(new URL('../index.html', import.meta.url)).text();
    const cfg = /const CFG = (\{[^}]+\});/.exec(html)![1];
    expect(cfg).toContain('hp: 100'); expect(cfg).toContain('rivalHP: 200'); expect(cfg).toContain('missDmg: 25');
    for (const [k, v] of Object.entries(TIERS)) expect(html).toMatch(new RegExp(`${k}: \\{ name: '[^']+', col: '[^']+', pts: ${(v as any).pts}, taken: ${(v as any).taken},`));
  });
});
