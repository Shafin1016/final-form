/* Final Form — Versus client: account (Supabase anonymous sign-in + username), the match API, a small Realtime
   listener and the pure scoring rules. No dependencies. The rules part (FFVersus.tally / outcome) also runs under Bun
   for tests. Nothing here reads or writes the solo game's data (runs, streak, practice bests, dailies). */
(function (root) {
  'use strict';
  const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const cleanName = s => { s = String(s == null ? '' : s).trim(); return /^[A-Za-z0-9_]{3,16}$/.test(s) ? s : null; };
  const cleanCode = s => { s = String(s == null ? '' : s).trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); return new RegExp(`^[${CODE_ABC}]{5}$`).test(s) ? s : null; };

  /* ---------- rules: damage, not health ----------
     Each player hits a double of the other. A hit deals the answer's tier points (TIERS from index.html, passed in),
     except a Mythic, which deals S_DMG. The earlier of the round's hits (server time, sent as round.first) adds
     FIRST_BONUS. Nobody loses health: damage taken is just what the other player dealt. Most damage dealt wins. */
  const S_DMG = 200, FIRST_BONUS = 10;
  const dmgOf = (tier, TIERS) => !tier || !TIERS[tier] ? 0 : tier === 'S' ? S_DMG : TIERS[tier].pts;
  function tally(match, TIERS) {
    const P = { h: { dealt: 0, taken: 0, hits: [] }, g: { dealt: 0, taken: 0, hits: [] } };
    for (const R of match.rounds || []) {
      if (R.done == null) break;
      for (const s of ['h', 'g']) {
        const a = R.ans && R.ans[s];
        if (!a || a.hidden) { P[s].hits.push(null); continue; }
        const base = dmgOf(a.tier, TIERS), bonus = base && R.first === s ? FIRST_BONUS : 0;
        P[s].dealt += base + bonus;
        P[s].hits.push({ tier: base ? a.tier : null, name: a.name || null, why: a.why || null, base, bonus, dealt: base + bonus });
      }
    }
    P.h.taken = P.g.dealt; P.g.taken = P.h.dealt;
    return P;
  }
  // 'h' | 'g' | 'draw' | null (not over or never started). A forfeit loses; otherwise more damage dealt wins.
  function outcome(match, TIERS) {
    if (match.status !== 'done') return null;
    if (match.forfeit) return match.forfeit === 'h' ? 'g' : 'h';
    if (match.expired) return null;
    const P = tally(match, TIERS);
    return P.h.dealt === P.g.dealt ? 'draw' : P.h.dealt > P.g.dealt ? 'h' : 'g';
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

  root.FFVersus = { CODE_ABC, cleanName, cleanCode, S_DMG, FIRST_BONUS, dmgOf, tally, outcome, makeClient };
})(typeof window !== 'undefined' ? window : globalThis);
