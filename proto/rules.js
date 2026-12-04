/* Final Form — game rules for the prototype.
   Mirrors index.html (CFG/TIERS/FOES at ~538-589, tierTable/dynTier at ~699-710) so Phase 2 can lift this file
   straight in. Numbers are production values; only presentation fields (ink, move names) are new. */
(function (root) {
  const CFG = { rounds: 7, time: 30, strikes: 3, hp: 100, rivalHP: 200, missDmg: 20, counterDmg: 20 };
  const TIERS = {
    S: { name: 'Mythic', ink: '#e5382b', pts: 100, taken: 0, move: 'Final Form' },
    A: { name: 'Legendary', ink: '#d6a01e', pts: 75, taken: 0, move: 'Heaven Split' },
    B: { name: 'Epic', ink: '#7b48d8', pts: 50, taken: 0, move: 'Serpent Stroke' },
    C: { name: 'Rare', ink: '#0e9a80', pts: 35, taken: 0, move: 'Ink Rush' },
    D: { name: 'Uncommon', ink: '#3456c8', pts: 25, taken: 10, counter: true, move: 'Crescent Kick' },
    E: { name: 'Common', ink: '#77736b', pts: 20, taken: 15, counter: true, move: 'Jab' },
  };
  const ORDER = ['S', 'A', 'B', 'C', 'D', 'E'];
  const FOES = [{ id: 'oni', name: 'Oni Brute' }, { id: 'warden', name: 'Iron Warden' }, { id: 'hollow', name: 'The Hollow' }];
  const foe = n => FOES[n % FOES.length];

  // production rarity path, offline: no live shares, so rankTiers slices each prompt's list by quota
  const TT = new Map();
  function tierTable(p) {
    let c = TT.get(p.id); if (c && c.n === p.answers.length) return c;
    c = { n: p.answers.length, ...root.FFCore.rankTiers(p.answers.filter(a => !a.ai).map(a => ({ key: a.key, sh: null, hand: a.tier || 'C' }))) };
    TT.set(p.id, c); return c;
  }
  const dynTier = (p, ans) => root.FFCore.capTier(ans, tierTable(p).map.get(ans.key) || ans.tier || root.FFCore.UNREVIEWED_CAP);

  // one round's outcome, exactly as production resolve() applies it
  function outcome(tier, rivalHP) {
    if (!tier) return { pts: 0, dealt: 0, taken: CFG.missDmg, counter: false };
    const T = TIERS[tier], dealt = tier === 'S' ? rivalHP : T.pts;
    const counter = !!T.counter && rivalHP - dealt > 0;   // weak hits are answered only if the rival survives
    return { pts: T.pts, dealt, taken: counter ? T.taken : 0, counter };
  }

  // rank bands (production RANKS min values)
  const RANKS = [{ name: 'Bronze', min: 0 }, { name: 'Silver', min: 140 }, { name: 'Gold', min: 240 }, { name: 'Platinum', min: 340 }];
  const rankOf = s => RANKS.reduce((r, k) => s >= k.min ? k : r, RANKS[0]);

  root.FFRules = { CFG, TIERS, ORDER, FOES, foe, tierTable, dynTier, outcome, RANKS, rankOf };
})(typeof window !== 'undefined' ? window : globalThis);
