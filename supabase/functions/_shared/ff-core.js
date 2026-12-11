/* Final Form — answer matching core.
   One file, used unchanged by the browser game (window.FFCore) and the backend (globalThis.FFCore),
   so a typed answer is judged exactly the same way on both sides. */
(function (root) {
  const TIER_ORDER = 'SABCDE';
  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/♀/g, ' f').replace(/♂/g, ' m').replace(/&/g, ' and ').replace(/^\s*the\s+/, '').replace(/[^a-z0-9]/g, '');

  // "TIER Display name | alias | alias" lines -> { answers, keys }
  function parseAnswers(text, tiers) {
    const answers = [], keys = new Map();
    for (const line of String(text || '').trim().split('\n')) {
      const t = line.trim(), tier = t[0], parts = t.slice(1).split('|').map(x => x.trim()).filter(Boolean);
      if (!(tiers ? tiers[tier] : TIER_ORDER.includes(tier)) || !parts.length) continue;
      const ans = { tier, name: parts[0], key: norm(parts[0]), alts: parts }; answers.push(ans);
      for (const al of parts) { const k = norm(al); if (k && !keys.has(k)) keys.set(k, ans); }
    }
    return { answers, keys };
  }

  // add answers that came from the shared validated-answer store (AI-checked or reviewed) to a parsed prompt
  // extra: [{ key, name, aliases:[...], tier|null, status:'ai'|'approved' }]
  // the tier an unreviewed answer was first awarded in a real game (A or B): from then on it is that answer's cap
  const AWARD = e => e.status === 'ai' && (e.awarded === 'A' || e.awarded === 'B');
  function addExtra(p, extra) {
    p.extraKeys = p.extraKeys || new Map();
    for (const e of extra || []) {
      if (!e || !e.key || !e.name) continue;
      let ans = p.answers.find(a => a.key === e.key), target;
      if (!ans) { ans = target = { tier: e.tier || null, name: String(e.name).slice(0, 80), key: e.key, alts: [String(e.name).slice(0, 80)], ai: e.status !== 'approved', extra: true, status: e.status, ...(AWARD(e) ? { cap: e.awarded } : {}) }; p.answers.push(ans); p._sug = null; }
      else if (ans.extra) { ans.status = e.status; ans.ai = e.status !== 'approved'; if (e.tier) ans.tier = e.tier; if (AWARD(e)) ans.cap = e.awarded; target = ans; }
      // a new spelling of a hand-written answer: counts as that answer, but stays rarity-capped until a person approves the spelling
      else target = e.status === 'approved' ? ans : Object.assign({}, ans, { ai: true, via: 'alias' });
      for (const al of [e.key, ...(e.aliases || [])]) { const k = norm(al); if (k && !p.keys.has(k) && !p.extraKeys.has(k)) p.extraKeys.set(k, target); }
    }
    return p;
  }

  function osa(a, b, max) { const la = a.length, lb = b.length; if (Math.abs(la - lb) > max) return max + 1; let prev2 = null, prev = Array.from({ length: lb + 1 }, (_, j) => j);
    for (let i = 1; i <= la; i++) { const cur = [i]; let best = i; for (let j = 1; j <= lb; j++) { const c = a[i - 1] === b[j - 1] ? 0 : 1; let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c); if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1); cur.push(v); if (v < best) best = v; } if (best > max) return max + 1; prev2 = prev; prev = cur; } return prev[lb]; }

  // exact alias -> small typo -> known answer inside a longer phrase -> unique short form
  // sequel numbers must agree for any match that isn't exact: "Persona 4" is not "Persona 3", "Mega Man X5" is not "X4"
  const digits = s => (s.match(/\d+/g) || []).map(Number).sort((a, b) => a - b).join(',');
  // name keys that also appear with a number attached as a different answer ("persona" -> "persona2" is Innocent Sin)
  const numCache = new WeakMap();
  function numbered(keys) { let s = numCache.get(keys); if (s) return s; s = new Set(); const bases = new Map();
    for (const [key, ans] of keys) { const b = key.replace(/\d+$/, ''); if (b !== key && b) (bases.get(b) || bases.set(b, new Set()).get(b)).add(ans.key); }
    for (const [key, ans] of keys) { const o = bases.get(key); if (o && [...o].some(x => x !== ans.key)) s.add(key + '|' + ans.key); }
    numCache.set(keys, s); return s; }
  // Known-name guard: the main name of every answer in the whole bank. A guess that IS another real thing's name is
  // never a slip of a listed answer: "Mario" is not a typo of Wario, "Batman" not of Fat Man, "Justice" not of Injustice.
  // So the typo step and the "sure" spelling fix skip it; the game offers "Did you mean …?" or checks it as typed.
  // (The longer-phrase steps keep accepting franchise entries on purpose: "Gundam Thunderbolt" for Mobile Suit Gundam.)
  // Built once from the hand-written bank (setKnown) by the game, the server and the tools alike.
  const untag = s => String(s || '').replace(/\([^)]*\)/g, ' ');
  let KNOWN = null;
  function setKnown(prompts) { const s = new Set();
    for (const p of prompts || []) for (const a of p.answers || []) if (!a.extra) for (const v of [a.name, untag(a.name)]) { const k = norm(v); if (k) s.add(k); }
    KNOWN = s; return s; }
  // the guess names this very answer, just without its franchise tag ("Kenpachi Zaraki" for "Kenpachi Zaraki (Bleach)")
  const sameThing = (ans, k) => (ans.alts || [ans.name]).some(al => norm(untag(al)) === k);
  const otherName = (k, ans) => !!(KNOWN && KNOWN.has(k) && !sameThing(ans, k));
  function matchKeys(keys, raw) { const k = norm(raw); if (!k) return { none: true };
    if (keys.has(k)) return { ans: keys.get(k) };
    // (a listed series with no number, like "Tekken", still accepts "Tekken 5"; but when the bank lists numbered
    // entries of that name as different answers, like "Persona 2" or "Persona Q2", an unlisted number is not that answer)
    const dk = digits(k), sameNum = key => { const d = digits(key); return !d || !dk || d === dk ? !(dk && !d && numbered(keys).has(key + '|' + keys.get(key).key)) : false; };
    let best = 9, hits = new Set(); for (const [key, ans] of keys) { if (key.length < 5 || !sameNum(key) || otherName(k, ans)) continue; const tol = key.length <= 7 ? 1 : 2, d = osa(k, key, tol); if (d <= tol) { if (d < best) { best = d; hits = new Set([ans]); } else if (d === best) hits.add(ans); } }
    if (hits.size === 1) return { ans: [...hits][0], fuzzy: true }; if (hits.size > 1) return { ambiguous: true };
    const toks = (raw || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter(Boolean), spans = new Set();
    for (let i = 0; i < toks.length; i++) { let acc = ''; for (let j = i; j < toks.length; j++) { acc += toks[j]; spans.add(acc); } }
    let bl = 0, cands = new Set(); for (const [key, ans] of keys) { if (key.length < 4 || key.length < k.length * 0.25 || !spans.has(key) || !sameNum(key)) continue; if (key.length > bl) { bl = key.length; cands = new Set([ans]); } else if (key.length === bl) cands.add(ans); }
    if (cands.size === 1) return { ans: [...cands][0], fuzzy: true }; if (cands.size > 1) return { ambiguous: true };
    if (k.length >= 6) { const pre = new Set(); for (const [key, ans] of keys) if (key.startsWith(k) && k.length >= key.length * 0.5 && sameNum(key)) pre.add(ans); if (pre.size === 1) return { ans: [...pre][0], fuzzy: true }; if (pre.size > 1) return { ambiguous: true }; }
    return { none: true }; }

  // hand-written bank first; shared validated answers only if the bank has nothing
  function match(p, raw) { const m = matchKeys(p.keys, raw); if (!m.none || !p.extraKeys || !p.extraKeys.size) return m;
    const e = matchKeys(p.extraKeys, raw); if (e.ans) e.extra = true; return e; }

  // "Did you mean …?" — a looser, order-insensitive comparison used only AFTER match() found nothing.
  // Never auto-accepts: the player sees the suggestion and confirms it. Returns one answer or null (null when unsure
  // or when two different answers are equally close, so it never picks between them for the player).
  const toks = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter(t => t && t !== 'the');
  const NUMW = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
  // sequel numbers must agree: "Resident Evil Zero" is never "Resident Evil 3"
  const nums = ts => ts.map(t => NUMW[t] || (/^\d+$/.test(t) ? String(+t) : (t.match(/\d+/g) || []).join(','))).filter(Boolean).sort().join('|');
  // rough sound-alike key: first letter + consonants ("levey" / "leve" / "levi" -> "lv", "frankie" / "franky" -> "frnk")
  const skel = t => { const w = t.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/[cq]/g, 'k').replace(/z/g, 's').replace(/x/g, 'ks');
    const c = w.replace(/(.)\1+/g, '$1'); return c[0] + c.slice(1).replace(/[aeiouyhw]/g, ''); };
  function sugIndex(p) {
    if (p._sug && p._sug.n === p.answers.length) return p._sug;
    const items = [], freq = new Map();
    for (const ans of p.answers) { const seen = new Set();
      for (const alt of ans.alts || [ans.name]) { const ts = toks(alt); if (!ts.length) continue; items.push({ ans, key: ts.join(''), sorted: ts.slice().sort().join(''), ts, num: nums(ts), sk: ts.length === 1 && !/\d/.test(ts[0]) ? skel(ts[0]) : null }); for (const t of ts) seen.add(t); }
      for (const t of seen) freq.set(t, (freq.get(t) || 0) + 1); }
    for (const [key, ans] of (p.extraKeys || [])) items.push({ ans, key, sorted: key, ts: [key], num: nums([key]) });
    return (p._sug = { n: p.answers.length, items, freq });
  }
  // suggestInfo -> { ans, sure } or null. sure: a plain misspelling of one answer, clear of every other answer
  // (whole guess within about one slip per five letters, at least 6 letters, and no other answer nearly as close),
  // which the game counts straight away, like a listed spelling; anything looser is only offered as "Did you mean …?"
  function suggestInfo(p, raw) {
    const it = toks(raw), k = it.join(''), sk = it.slice().sort().join('');
    if (k.length < 3) return null;
    const short = k.length < 5, ks = it.length === 1 && !/\d/.test(k) ? skel(k) : null;
    const ix = sugIndex(p), nk = nums(it); let best = null, bs = Infinity, tie = false;
    let second = Infinity, typo = false;
    const take = (ans, sc, whole) => { if (best && ans.key !== best.key && sc < bs - 1e-9) second = bs; else if (best && ans.key !== best.key) second = Math.min(second, sc);
      if (sc < bs - 1e-9) { best = ans; bs = sc; tie = false; typo = !!whole; } else if (sc < bs + 1e-9 && best && ans.key !== best.key) tie = true; else if (sc < bs + 1e-9 && whole) typo = true; };
    for (const x of ix.items) {
      if (x.key.length < 3 || x.num !== nk) continue;
      // short names ("Levi", "Eren", "Goku"): only a sound-alike with the same first letter and a similar length
      if (ks && x.sk && ks.length >= 2 && ks === x.sk && k.slice(0, 2) === x.key.slice(0, 2) && Math.abs(k.length - x.key.length) <= 2 && x.key.length <= 8) take(x.ans, 0.15 + Math.abs(k.length - x.key.length) * 0.01);
      if (short) continue;
      for (const [a, b] of [[k, x.key], [sk, x.sorted]]) {          // as typed, and with words in any order
        const L = Math.max(a.length, b.length), tol = Math.min(4, Math.floor(L * 0.3));   // roughly 1 slip per 3–4 letters
        const d = a === b ? 0 : osa(a, b, tol); if (d <= tol) take(x.ans, d / L + (a === sk && a !== k ? 0.02 : 0), a === k || d === 0);
      }
      // one remembered word with a slip ("Socrattes"), only if that word belongs to a single answer
      if (it.length === 1 && k.length >= x.key.length * 0.45) for (const t of x.ts) if (t.length >= 5 && ix.freq.get(t) === 1) { const d = osa(k, t, 1); if (d <= 1) take(x.ans, 0.3 + d * 0.05); }
    }
    // sure only for a slip in the name as typed or the exact words in another order ("Uzumaki Naruto"), not a shuffle
    // plus a slip, which can join two different names ("Dragon Fist" / "Mist Dragon"), and never
    // when the guess is another real thing's name
    if (best && !tie) return { ans: best, sure: typo && k.length >= 6 && bs <= 0.2 && second - bs >= 0.12 && !otherName(norm(raw), best) };
    const w = wordGuess(p, it); return w ? { ans: w, sure: false } : null;
  }
  function suggest(p, raw) { const r = suggestInfo(p, raw); return r ? r.ans : null; }
  // Last chance, for a part of a name or a mangled multi-word answer: every typed word must match a word of the same
  // answer (exactly, as the start of it, or with a slip), and at least one matched word must be distinctive: not a
  // word of the question itself and not shared by many answers. A franchise tag in brackets, "Link (Zelda)", never counts,
  // so typing a series name in an any-series prompt does not hand over one of its characters. When several answers fit equally well, the most
  // popular one is offered ("Uchiha" -> Sasuke Uchiha); the player still confirms, or declines and checks as typed.
  const STOP = new Set(['the', 'of', 'and', 'a', 'an', 'no', 'to', 'in', 'on', 'vs', 'x', 'de', 'la', 'le', 'from', 'name', 'any']);
  const tolw = u => u.length >= 10 ? 2 : u.length >= 5 ? 1 : 0;
  function wordGuess(p, typed) {
    const it = typed.filter(t => !STOP.has(t)); if (!it.length || it.join('').length < 4 || it.some(t => t.length < 3)) return null;
    const ix = sugIndex(p), qw = new Set(toks(p.q)), many = Math.max(2, Math.ceil(p.answers.length * 0.2));
    if (!ix.words) ix.words = p.answers.map(ans => { const w = new Set(); for (const alt of ans.alts || [ans.name]) for (const t of toks(alt.replace(/\([^)]*\)/g, ' '))) if (t.length >= 3 && !STOP.has(t)) w.add(t); return [...w]; });
    const nk = nums(it), one = it.length === 1; let best = null, bs = Infinity, tie = false;
    p.answers.forEach((ans, i) => { const W = ix.words[i]; if (!W || !W.length) return; let sum = 0, distinct = false;
      for (const t of it) { let bd = 9, bu = null;
        for (const u of W) { const tl = Math.min(tolw(u), tolw(t)), d = t === u ? 0 : t.length >= 5 && u.startsWith(t) && t.length >= u.length * 0.6 ? 0.5 : osa(t, u, tl); if (d <= Math.max(tl, 0.5) && d < bd) { bd = d; bu = u; } }
        if (!bu || (one && bd >= 1 && (bu.length < 7 || ix.freq.get(bu) !== 1)) || (one && t.length < 5 && !(bd === 0 && ix.freq.get(bu) === 1 && (ans.alts || []).some(al => toks(al)[0] === bu)))) return; sum += bd; if (bu.length >= 4 && !qw.has(bu) && !qw.has(bu.replace(/s$/, '')) && !qw.has(bu + 's') && (ix.freq.get(bu) || 0) <= many) distinct = true; }
      if (!distinct || (nk && nums(W) && nk !== nums(W.filter(w => /\d|^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/.test(w))))) return;
      const sc = 0.4 + sum * 0.05 + (W.length - it.length) * 0.01; if (sc < bs - 1e-9) { best = ans; bs = sc; tie = false; } else if (sc < bs + 1e-9 && sum % 1 !== 0 || sc < bs + 1e-9 && sum >= 1) tie = true; });
    return tie ? null : best;   // a tie between misspellings never picks; a tie on an exact word goes to the most popular
  }

  // rarity safeguard: an answer nobody has reviewed yet can never score above this tier,
  // so a freshly AI-validated answer doesn't land at Mythic just because no one has given it before
  const UNREVIEWED_CAP = 'B';
  // Rarity: every answer has a HOME tier. The answers are lined up by their hand-written tier (the bank's order breaks
  // ties) and cut into a diamond: a few obvious Commons, the widest band at Uncommon, then Rare, Epic, Legendary and
  // exactly one Mythic (the rarest). Popularity can move an answer ONE step from home, never more: a Legendary everyone
  // gives drops to Epic, an Epic nobody gives rises to Legendary. How far it wants to move comes from its popularity rank:
  // the k-th most given answer "should" have the k-th most common home tier of the prompt.
  // The Mythic stays put until so many players give it that its rank falls to Epic or below; then it drops to Legendary
  // and the least-given home-Legendary answer takes its place.
  // list: [{ key, sh: share of players 0..1 (null before a prompt has enough plays), hand: hand-written tier }]
  const ORD = 'EDCBAS';   // most common -> rarest
  const DIAMOND = [['E', 0.08], ['D', 0.30], ['C', 0.24], ['B', 0.22], ['A', 0.16]];   // shares of the non-Mythic answers
  function mythicSlots(n) { return n < 2 ? 0 : 1; }
  function rankTiers(list) {
    const n = list.length, map = new Map(), live = list.some(r => r.sh != null);
    const rows = list.map((r, i) => ({ ...r, i })), line = rows.slice().sort((x, y) => ORD.indexOf(ORD.includes(x.hand) ? x.hand : 'C') - ORD.indexOf(ORD.includes(y.hand) ? y.hand : 'C') || x.i - y.i);
    const m = n - mythicSlots(n); let i = 0;
    DIAMOND.forEach(([t, q], j) => { const take = j === DIAMOND.length - 1 ? m - i : Math.min(m - i, Math.max(t === 'E' && m ? 1 : 0, Math.round(m * q))); for (let k = 0; k < take; k++) line[i + k].home = t; i += take; });
    for (; i < n; i++) line[i].home = 'S';
    const M = rows.find(r => r.home === 'S') || null;
    const byHome = rows.map(r => ORD.indexOf(r.home)).sort((x, y) => x - y);   // the prompt's home shape, common first
    const sorted = rows.slice().sort((x, y) => ((y.sh == null ? -1 : y.sh) - (x.sh == null ? -1 : x.sh)) || ORD.indexOf(x.home) - ORD.indexOf(y.home) || x.i - y.i);
    // answers given equally often (most often: never yet) are one block: they only move when the block's whole span of
    // tiers sits away from their home, so a long tail of unplayed answers doesn't all creep up a tier
    for (let a = 0; a < n;) { let b = a; while (b + 1 < n && sorted[b + 1].sh === sorted[a].sh) b++;
      for (let k = a; k <= b; k++) { const r = sorted[k], h = ORD.indexOf(r.home);
        r.want = live ? Math.max(byHome[a], Math.min(byHome[b], h)) : h;
        r.tier = ORD[Math.max(h - 1, Math.min(h + 1, r.want))]; if (r.tier === 'S' && r !== M) r.tier = 'A'; }
      a = b + 1; }
    if (M) { M.tier = 'S';
      if (live && M.want <= ORD.indexOf('B')) {   // the Mythic got popular: ranked at Epic or below
        const next = sorted.filter(r => r.home === 'A').pop();      // the least given home Legendary takes its place
        if (next) { M.tier = 'A'; next.tier = 'S'; } } }
    // never call something Legendary when a real share of players gives it (still one step at most: a former Mythic stays A)
    for (const r of sorted) { if (r.sh != null && r.tier === 'A' && r.sh >= 0.02 && r.home !== 'S') r.tier = 'B'; map.set(r.key, r.tier); }
    return { map, sorted };
  }
  function capTier(ans, tier) { if (!ans || !ans.ai) return tier; const cap = ans.cap === 'A' ? 'A' : UNREVIEWED_CAP; return TIER_ORDER.indexOf(tier) < TIER_ORDER.indexOf(cap) ? cap : tier; }

  root.FFCore = { setKnown, rankTiers, mythicSlots, norm, parseAnswers, addExtra, osa, matchKeys, match, suggest, suggestInfo, capTier, UNREVIEWED_CAP, TIER_ORDER };
})(typeof window !== 'undefined' ? window : globalThis);
