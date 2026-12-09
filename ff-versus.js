/* Final Form — Versus client: account (Supabase anonymous sign-in + username), the match API, a small Realtime
   listener and the pure scoring rules. No dependencies. The rules part (FFVersus.tally / outcome) also runs under Bun
   for tests. Nothing here reads or writes the solo game's data (runs, streak, practice bests, dailies). */
(function (root) {
  'use strict';
  const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const cleanName = s => { s = String(s == null ? '' : s).trim(); return /^[A-Za-z0-9_]{3,16}$/.test(s) ? s : null; };
  const cleanCode = s => { s = String(s == null ? '' : s).trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); return new RegExp(`^[${CODE_ABC}]{5}$`).test(s) ? s : null; };

  /* ---------- rules: the same damage table as the solo fight (TIERS, CFG from index.html are passed in) ----------
     Each player fights a double of the other. Your rarity tier hits their double (Mythic: instant K.O.), a Common
     costs you its usual HP, and a miss means their double counterattacks you. At 0 HP you're down for the rest. */
  function tally(match, TIERS, CFG) {
    const side = s => ({ hp: CFG.hp, foe: CFG.rivalHP, score: 0, dealt: 0, hits: [] });
    const P = { h: side('h'), g: side('g') };
    for (const R of match.rounds || []) {
      if (R.done == null) break;
      for (const s of ['h', 'g']) {
        const a = R.ans && R.ans[s], me = P[s];
        if (!a || a.hidden) { me.hits.push(null); continue; }
        if (me.hp <= 0) { me.hits.push({ tier: null, why: 'down', dealt: 0, taken: 0, pts: 0 }); continue; }
        const T = a.tier && TIERS[a.tier];
        const dealt = T ? Math.min(me.foe, a.tier === 'S' ? me.foe : T.pts) : 0, taken = T ? T.taken : a.why === 'down' ? 0 : CFG.missDmg, pts = T ? T.pts : 0;
        me.foe -= dealt; me.dealt += dealt; me.hp = Math.max(0, me.hp - taken); me.score += pts;
        me.hits.push({ tier: a.tier || null, name: a.name || null, why: a.why || null, dealt, taken, pts });
      }
    }
    return P;
  }
  // 'h' | 'g' | 'draw' | null (not over). Forfeit loses; else standing beats down; else more damage; else score.
  function outcome(match, TIERS, CFG) {
    if (match.status !== 'done') return null;
    if (match.forfeit) return match.forfeit === 'h' ? 'g' : 'h';
    if (match.expired) return null;
    const P = tally(match, TIERS, CFG), up = s => P[s].hp > 0;
    if (up('h') !== up('g')) return up('h') ? 'h' : 'g';
    if (P.h.dealt !== P.g.dealt) return P.h.dealt > P.g.dealt ? 'h' : 'g';
    if (P.h.score !== P.g.score) return P.h.score > P.g.score ? 'h' : 'g';
    return 'draw';
  }

  /* ---------- account: anonymous Supabase session kept in localStorage (ff_vs_auth), refreshed when near expiry ---------- */
  const AUTH_KEY = 'ff_vs_auth';
  function makeClient(cfg) {
    const url = (cfg.url || '').replace(/\/$/, ''), key = cfg.key || '', api = (cfg.api || '').replace(/\/$/, '');
    const ok = !!(url && key && api);
    let sess = null; try { sess = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { }
    const save = s => { sess = s; try { s ? localStorage.setItem(AUTH_KEY, JSON.stringify(s)) : localStorage.removeItem(AUTH_KEY); } catch (e) { } };
    const fromAuth = j => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at ? j.expires_at * 1000 : Date.now() + (j.expires_in || 3600) * 1000, uid: j.user && j.user.id });
    async function auth(path, body) {
      const r = await fetch(url + '/auth/v1/' + path, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.access_token) { const e = new Error(j.msg || j.error_description || j.message || 'sign-in failed (' + r.status + ')'); e.status = r.status; throw e; }
      return fromAuth(j);
    }
    let refreshing = null;
    async function session(force) {
      if (sess && sess.access_token && !force && sess.expires_at - Date.now() > 60000) return sess;
      if (refreshing) return refreshing;
      refreshing = (async () => {
        try {
          if (sess && sess.refresh_token) { try { return save(await auth('token?grant_type=refresh_token', { refresh_token: sess.refresh_token })), sess; } catch (e) { if (e.status && e.status < 500) save(null); else throw e; } }
          save(await auth('signup', {})); return sess;   // anonymous sign-in: no email, no password
        } finally { refreshing = null; }
      })();
      return refreshing;
    }
    async function call(path, body, retried) {
      const s = await session();
      const r = await fetch(api + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token }, body: body === undefined ? undefined : JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401 && !retried) { await session(true); return call(path, body, true); }
      if (!r.ok) { const e = new Error(j.error || 'request failed (' + r.status + ')'); e.status = r.status; throw e; }
      return j;
    }
    return {
      ok, signedIn: () => !!(sess && sess.access_token), uid: () => sess && sess.uid,
      me: () => call('/vs/me'),
      setName: name => call('/vs/name', { name }),
      create: (kind, set, prompts) => call('/vs/create', { kind, set, prompts }),
      join: code => call('/vs/join', { code }),
      ready: (id, r) => call('/vs/ready', { id, r }),
      answer: (id, r, a) => call('/vs/answer', { id, r, key: a.key || null, tier: a.tier || null, why: a.why || null }),
      state: id => call('/vs/state', { id }),
      leave: id => call('/vs/leave', { id }),
      listen: (topic, onMsg, onStatus) => listen(url, key, topic, onMsg, onStatus),
    };
  }

  /* ---------- Realtime: a minimal Phoenix-protocol listener for one broadcast channel (join, heartbeat, reconnect) ---------- */
  function listen(url, key, topic, onMsg, onStatus) {
    let ws = null, hb = 0, ref = 0, closed = false, tries = 0, retryT = 0;
    const T = 'realtime:' + topic, send = m => { try { ws && ws.readyState === 1 && ws.send(JSON.stringify(m)); } catch (e) { } };
    const status = s => { try { onStatus && onStatus(s); } catch (e) { } };
    function open() {
      if (closed) return;
      ws = new WebSocket(url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(key) + '&vsn=1.0.0');
      ws.onopen = () => { tries = 0; send({ topic: T, event: 'phx_join', payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } }, ref: String(++ref), join_ref: String(ref) });
        clearInterval(hb); hb = setInterval(() => send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }), 25000); };
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.topic !== T) return;
        if (m.event === 'phx_reply' && m.payload && m.payload.status === 'ok') status('live');
        if (m.event === 'broadcast' && m.payload) onMsg(m.payload.event, m.payload.payload); };
      ws.onclose = () => { clearInterval(hb); if (closed) return; status('lost'); retryT = setTimeout(open, Math.min(8000, 500 * 2 ** tries++)); };
      ws.onerror = () => { try { ws.close(); } catch (e) { } };
    }
    open();
    return { close() { closed = true; clearInterval(hb); clearTimeout(retryT); try { ws && ws.close(); } catch (e) { } } };
  }

  root.FFVersus = { CODE_ABC, cleanName, cleanCode, tally, outcome, makeClient };
})(typeof window !== 'undefined' ? window : globalThis);
