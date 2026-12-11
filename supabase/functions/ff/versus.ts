// Versus: a live 1v1 match between two signed-in players (Supabase anonymous auth + a username).
// The server owns the match: who is in it, which round is live, each round's deadline and both answers.
// Clients call these routes and listen on a Realtime broadcast channel (`ffvs-<id>`) that only says "the match
// changed, here is its public state" — a forged broadcast can't change anything, the next route call corrects it.
// Edge functions have no timers, so deadlines and the disconnect grace are applied lazily by tick() on every call.
//
//   GET  /vs/me                      -> { name | null }
//   POST /vs/name   { name }         -> { name }            409 taken, 400 bad name
//   POST /vs/create { kind, prompts }-> { match }           host opens an invite (needs a username)
//   POST /vs/join   { code }         -> { match }           guest joins; the match goes live
//   POST /vs/ready  { id, r }        -> { match }           both ready -> round r starts (30 s clock + grace)
//   POST /vs/answer { id, r, key, tier, why } -> { match }  the tier is checked against the answer list here
//   POST /vs/state  { id }           -> { match }           catch-up / fallback when a broadcast was missed
//   POST /vs/leave  { id }           -> { match }           leaving a live match forfeits it
// Versus never writes runs, stats, counts or answers: it cannot move rarity, streaks or anyone's progress.
import type { Store, Match } from './store.ts';

const C = (globalThis as any).FFCore;
export const VS = {
  rounds: 7,
  roundMs: 30000,          // the player's clock
  graceMs: 20000,          // + answer checks pause the clock, and the network: the server waits this much longer
  readyGraceMs: 40000,     // after one player is ready, the other has this long (cutscenes + 30 s disconnect grace)
  lobbyMs: 30 * 60000,     // an unused invite expires
  kinds: ['daily', 'anime', 'games'],
};
export const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O, 1/I: easy to read out
export const cleanName = (raw: unknown): string | null => { const s = String(raw ?? '').trim(); return /^[A-Za-z0-9_]{3,16}$/.test(s) ? s : null; };
export const cleanCode = (raw: unknown): string | null => { const s = String(raw ?? '').trim().toUpperCase(); return new RegExp(`^[${CODE_ABC}]{5}$`).test(s) ? s : null; };
const TIER_RE = /^[SABCDE]$/, WHY = ['time', 'strikes', 'skip', 'down'];

type Side = 'h' | 'g';
type Ans = { tier: string | null; name: string | null; why: string | null; at: number };
type Round = { start: number | null; deadline: number | null; ready: Partial<Record<Side, number>>; ans: Partial<Record<Side, Ans>>; done: number | null };

export type VersusDeps = {
  verify: (token: string) => Promise<string | null>;                       // Supabase access token -> user id
  broadcast: (topic: string, event: string, payload: unknown) => Promise<void>;
};
type Ctx = {
  store: Store; now: () => number; prompts: Map<string, any>;
  view: (pid: string, fresh: boolean) => Promise<any>;                     // the prompt's answers incl. shared extras
  bg: (p: Promise<unknown>) => void; deps: VersusDeps | null;
};

const newRound = (): Round => ({ start: null, deadline: null, ready: {}, ans: {}, done: null });
const other = (s: Side): Side => s === 'h' ? 'g' : 'h';

// lazy clock: apply any deadline that has passed. Returns true if the match changed.
export function tick(m: Match, now: number): boolean {
  const st = m.state; let changed = false;
  if (m.status === 'lobby' && now - st.created > VS.lobbyMs) { m.status = 'done'; st.ended = now; st.expired = true; return true; }
  while (m.status === 'live') {
    const R: Round = st.rounds[st.r];
    if (R.start != null && R.deadline != null && now > R.deadline) {
      for (const s of ['h', 'g'] as Side[]) if (!R.ans[s]) R.ans[s] = { tier: null, name: null, why: 'time', at: R.deadline };
      finishRound(m, R.deadline); changed = true; continue;
    }
    if (R.start == null) {
      for (const s of ['h', 'g'] as Side[]) if (R.ready[s] != null && R.ready[other(s)] == null && now > R.ready[s]! + VS.readyGraceMs) {
        m.status = 'done'; st.forfeit = other(s); st.ended = now; return true;
      }
    }
    break;
  }
  return changed;
}
function finishRound(m: Match, at: number) {
  const st = m.state, R: Round = st.rounds[st.r]; R.done = at;
  if (st.r >= VS.rounds - 1) { m.status = 'done'; st.ended = at; return; }
  st.r++; st.rounds.push(newRound());
}
// who landed the round's earlier hit (the first-answer bonus); a tie or no hit at all gives nobody the bonus
export function firstHit(R: Round): Side | null {
  const t = (s: Side) => R.ans[s] && R.ans[s]!.tier ? R.ans[s]!.at : Infinity, h = t('h'), g = t('g');
  return h < g ? 'h' : g < h ? 'g' : null;
}
// the state a player sees: the opponent's answer stays hidden until the round is over
export function pub(m: Match, uid: string | null, now: number) {
  const st = m.state, me: Side | null = uid === m.host ? 'h' : uid && uid === m.guest ? 'g' : null;
  const rounds = st.rounds.map((R: Round) => {
    const ans: any = {}; for (const s of ['h', 'g'] as Side[]) { const a = R.ans[s]; if (!a) continue; ans[s] = R.done != null || s === me ? { tier: a.tier, name: a.name, why: a.why } : { hidden: true }; }
    return { start: R.start, deadline: R.deadline, ready: { h: R.ready.h != null, g: R.ready.g != null }, readyAt: R.ready, ans, done: R.done, first: R.done != null ? firstHit(R) : null };
  });
  return { id: m.id, code: m.code, status: m.status, v: m.v, me, kind: st.kind, set: st.set ?? null, prompts: st.prompts, names: st.names, r: st.r, rounds, forfeit: st.forfeit || null, expired: !!st.expired, ended: st.ended || null, now };
}

export function makeVersus(c: Ctx) {
  const { store, now } = c;
  const bad = (http: number, error: string) => ({ http, error });

  async function verifyKey(pid: string, key: string, tier: string): Promise<{ tier: string; name: string } | null> {
    const p = c.prompts.get(pid); if (!p || !TIER_RE.test(tier) || typeof key !== 'string' || !key) return null;
    const bank = p.answers.find((a: any) => a.key === key);
    if (bank) return { tier, name: bank.name };   // a listed answer: its tier is rank-based on live stats, which the client holds
    // an answer added later (AI-checked or pool): never above the unreviewed cap, and never Mythic. Fresh read once if missing:
    // the player's own /validate may have added it a moment ago.
    for (const fresh of [false, true]) {
      const v = await c.view(pid, fresh), e = v && v.answers.find((a: any) => a.key === key && !v.rejected.has(a.key));
      if (e) { const t = C.capTier({ ai: true, cap: e.cap }, tier === 'S' ? 'A' : tier); return { tier: e.status === 'approved' && tier !== 'S' ? tier : t, name: e.name }; }
    }
    return null;
  }

  // read-modify-write with the optimistic version check; fn returns an error object to stop, or nothing to save
  async function mutate(id: string, uid: string, fn: (m: Match, side: Side) => any, joining = false): Promise<any> {
    for (let i = 0; i < 5; i++) {
      const m = await store.getMatch(String(id || '')); if (!m) return bad(404, 'no such match');
      const side: Side | null = m.host === uid ? 'h' : m.guest === uid ? 'g' : null; if (!side && !joining) return bad(403, 'not your match');
      const v0 = m.v, t0 = JSON.stringify([m.status, m.guest, m.state]);
      tick(m, now());
      const err = await fn(m, side); if (err && err.http) return err;
      if (JSON.stringify([m.status, m.guest, m.state]) === t0) return { match: pub(m, uid, now()) };   // nothing changed
      if (await store.saveMatch(m, v0)) { m.v = v0 + 1; announce(m); return { match: pub(m, uid, now()) }; }
    }
    return bad(409, 'busy, try again');
  }
  function announce(m: Match) { if (c.deps) c.bg(c.deps.broadcast('ffvs-' + m.id, 'state', pub(m, null, now()))); }

  return async function route(path: string, req: Request, body: any, url: URL): Promise<any> {
    if (!c.deps) return bad(503, 'versus is not set up on this server');
    const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    const uid = tok ? await c.deps.verify(tok) : null;
    if (!uid) return bad(401, 'sign in first');
    if (!(await store.rateHit('vs:' + uid, 120, 60))) return bad(429, 'slow down');

    if (path === '/vs/me') { const p = await store.profile(uid); return { name: p ? p.name : null }; }
    if (path === '/vs/name' && req.method === 'POST') {
      const name = cleanName(body.name); if (!name) return bad(400, 'Usernames are 3–16 letters, numbers or _');
      return (await store.setProfile(uid, name)) === 'taken' ? bad(409, 'That username is taken') : { name };
    }
    if (req.method !== 'POST') return bad(404, 'not found');
    if (path === '/vs/create') {
      const prof = await store.profile(uid); if (!prof) return bad(400, 'pick a username first');
      const kind = String(body.kind || ''); if (!VS.kinds.includes(kind)) return bad(400, 'bad set');
      const prompts = Array.isArray(body.prompts) ? body.prompts.map(String) : [];
      if (prompts.length !== VS.rounds || new Set(prompts).size !== VS.rounds || !prompts.every((id: string) => c.prompts.has(id))) return bad(400, 'bad prompts');
      const set = Number.isInteger(body.set) && body.set > 0 && body.set < 1000 ? body.set : null;
      for (let i = 0; i < 6; i++) {
        const code = Array.from(crypto.getRandomValues(new Uint8Array(5)), b => CODE_ABC[b % CODE_ABC.length]).join('');
        const m: Match = { id: crypto.randomUUID(), code, host: uid, guest: null, status: 'lobby', v: 0,
          state: { kind, set, prompts, names: { h: prof.name, g: null }, r: 0, rounds: [newRound()], forfeit: null, created: now(), ended: null } };
        if (await store.createMatch(m)) return { match: pub(m, uid, now()) };
      }
      return bad(503, 'try again');
    }
    if (path === '/vs/join') {
      const code = cleanCode(body.code); if (!code) return bad(400, 'Codes are 5 letters');
      const prof = await store.profile(uid); if (!prof) return bad(400, 'pick a username first');
      const found = await store.findMatch(code); if (!found) return bad(404, 'No open match with that code');
      return mutate(found.id, uid, (m) => {
        if (m.host === uid || m.guest === uid) return;                                   // already in: just the state
        if (m.status !== 'lobby' || m.guest) return bad(409, 'That match already has two players');
        m.guest = uid; m.state.names.g = prof.name; m.status = 'live';
      }, true);
    }
    const id = String(body.id || '');
    if (path === '/vs/state') return mutate(id, uid, () => undefined);
    if (path === '/vs/leave') return mutate(id, uid, (m, side) => {
      if (m.status === 'done') return; m.status = 'done'; m.state.ended = now(); if (m.guest) m.state.forfeit = side; else m.state.expired = true; });
    if (path === '/vs/ready') return mutate(id, uid, (m, side) => {
      const R: Round = m.state.rounds[m.state.r]; if (m.status !== 'live' || body.r !== m.state.r || R.start != null || R.ready[side] != null) return;
      R.ready[side] = now();
      if (R.ready[other(side)] != null) { R.start = now(); R.deadline = R.start + VS.roundMs + VS.graceMs; }
    });
    if (path === '/vs/answer') {
      const tier = body.tier == null ? null : String(body.tier), why = body.why == null ? null : String(body.why);
      if (tier == null && !WHY.includes(why || '')) return bad(400, 'bad answer');
      const pre = await store.getMatch(id);
      const ok = pre && tier ? await verifyKey(pre.state.prompts[pre.state.r], String(body.key || ''), tier) : null;
      return mutate(id, uid, (m, side) => {
        const R: Round = m.state.rounds[m.state.r]; if (m.status !== 'live' || body.r !== m.state.r || R.ans[side]) return;
        if (R.start == null) return;                     // answers only count once both are in the round
        // an answer that isn't on the list (or a claimed tier for another prompt) lands as no attack
        R.ans[side] = tier && ok && pre!.state.r === m.state.r ? { tier: ok.tier, name: ok.name, why: null, at: now() } : { tier: null, name: null, why: tier ? 'unverified' : why, at: now() };
        if (R.ans.h && R.ans.g) finishRound(m, now());
      });
    }
    return bad(404, 'not found');
  };
}
