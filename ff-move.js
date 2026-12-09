/* Obscuro — the move from shafin1016.github.io/final-form to playobscuro.app.
   Saved progress lives in each site's own localStorage, so a player's streaks, runs and Versus login would stay behind.
   On the old address this script packs every ff_* key into the link's #fragment (never sent to any server) and
   forwards to the same page on the new address, keeping ?query (challenge and Versus links). The new address takes the
   data only when the visit really came from the old address (document.referrer), merges it and reloads clean.
   Loaded first, before the game reads anything. */
(() => {
  const FROM = 'https://shafin1016.github.io', FROM_PATH = /^\/final-form(\/|$)/, TO = 'https://playobscuro.app', TAG = '#ffmove=';
  const ls = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const hide = () => { document.documentElement.style.visibility = 'hidden'; };

  async function pack(obj) {
    const json = JSON.stringify(obj);
    if (window.CompressionStream) {
      const buf = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
      let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      return 'z' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    return 'j' + encodeURIComponent(json);
  }
  async function unpack(s) {
    if (s[0] === 'j') return JSON.parse(decodeURIComponent(s.slice(1)));
    const b = atob(s.slice(1).replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }
  const parse = (v, d) => { try { return v == null ? d : JSON.parse(v); } catch (e) { return d; } };

  // Old data wins for identity (the new site makes a fresh player id on first load); history is merged, never dropped.
  function merge(k, old, cur) {
    if (cur == null) return old;
    if (k === 'ff_player' || k === 'ff_vs_auth' || k === 'ff_name') return old;
    if (k === 'ff_runs' || k === 'ff_vs_hist' || k === 'ff_claims') {
      const a = parse(old, []), b = parse(cur, []); if (!Array.isArray(a) || !Array.isArray(b)) return cur;
      const id = x => (x && (x.id || x.ts)) || JSON.stringify(x), seen = new Set(b.map(id));
      const all = b.concat(a.filter(x => !seen.has(id(x)))).sort((x, y) => ((x && x.ts) || 0) - ((y && y.ts) || 0));
      return JSON.stringify(all.slice(-(k === 'ff_runs' ? 300 : k === 'ff_vs_hist' ? 50 : 500)));
    }
    if (k === 'ff_streak') { const a = parse(old, {}), b = parse(cur, {}); return ((a.last || 0) > (b.last || 0) || ((a.last || 0) === (b.last || 0) && (a.n || 0) > (b.n || 0))) ? old : cur; }
    if (k === 'ff_prac_best') {
      const a = parse(old, {}), b = parse(cur, {});
      for (const s in a) if (!b[s] || (a[s] && a[s].score > b[s].score)) b[s] = a[s];
      return JSON.stringify(b);
    }
    return cur;
  }

  if (location.origin === FROM && FROM_PATH.test(location.pathname)) {
    hide();
    const data = {};
    try { for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith('ff_')) data[k] = ls.getItem(k); } } catch (e) { }
    const dest = TO + location.pathname.replace(FROM_PATH, '/') + location.search;
    const go = h => location.replace(dest + h);
    if (!Object.keys(data).length) return go(location.hash);
    pack({ v: 1, d: data, h: location.hash }).then(p => go(TAG + p), () => go(location.hash));
    return;
  }

  if (location.hash.startsWith(TAG)) {
    const clean = location.pathname + location.search;
    if (!document.referrer.startsWith(FROM + '/') || !ls) { history.replaceState(null, '', clean); return; }
    hide();
    unpack(location.hash.slice(TAG.length)).then(o => {
      if (!o || o.v !== 1 || typeof o.d !== 'object') return '';
      for (const k in o.d) {
        if (!k.startsWith('ff_') || typeof o.d[k] !== 'string') continue;
        const v = merge(k, o.d[k], ls.getItem(k)); if (v != null) ls.setItem(k, v);
      }
      return typeof o.h === 'string' && !o.h.startsWith(TAG) ? o.h : '';
    }).catch(() => '').then(h => { history.replaceState(null, '', clean + h); location.reload(); });
  }
})();
