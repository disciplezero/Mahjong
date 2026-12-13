/* TriPeaks: clear three peaks by playing cards one higher or one lower than the pile. */
(function (root) {
  'use strict';
  const CG = root.CG, R = CG.rank, TOP = CG.top;

  // 28 places: row 0 has the three peak tops, row 3 the ten cards along the bottom.
  // xu is the horizontal place in card widths; COVER lists the two cards lying over each one.
  const ROW = [], XU = [], COVER = [];
  for (let k = 0; k < 3; k++) { ROW.push(0); XU.push(3 * k + 1.5); }
  for (let j = 0; j < 6; j++) { const k = j >> 1, l = j & 1; ROW.push(1); XU.push(3 * k + 1 + l); }
  for (let m = 0; m < 9; m++) { ROW.push(2); XU.push(m + 0.5); }
  for (let m = 0; m < 10; m++) { ROW.push(3); XU.push(m); }
  for (let k = 0; k < 3; k++) COVER[k] = [3 + 2 * k, 4 + 2 * k];
  for (let j = 0; j < 6; j++) { const k = j >> 1, l = j & 1; COVER[3 + j] = [9 + 3 * k + l, 10 + 3 * k + l]; }
  for (let m = 0; m < 9; m++) COVER[9 + m] = [18 + m, 19 + m];
  for (let m = 0; m < 10; m++) COVER[18 + m] = [];

  function dealFrom(seed, perm) {
    const p = CG.PERMS[perm || 0];
    const d = CG.shuffle(CG.mulberry32(seed), 52).map(c => p[CG.suit(c)] * 13 + c % 13);
    const piles = { s: d.slice(29), w: [d[28]] };
    for (let k = 0; k < 28; k++) piles['p' + k] = [d[k]];
    return { piles };
  }
  function deal() {
    const bank = root.CGDeals && root.CGDeals.tripeaks;
    const seed = bank ? bank[Math.floor(Math.random() * bank.length)] : (Math.random() * 4294967296) >>> 0;
    return dealFrom(seed, Math.floor(Math.random() * 24));
  }

  const exposed = (s, k) => s.piles['p' + k].length > 0 && COVER[k].every(j => !s.piles['p' + j].length);
  const near = (a, b) => { const d = Math.abs(R(a) - R(b)); return d === 1 || d === 12; };
  function canGrab(s, id, i) { return id[0] === 'p' && i === 0 && exposed(s, +id.slice(1)); }
  function legal(s, m) {
    if (m.k === 'stock') return s.piles.s.length > 0;
    if (m.k || !m.from || m.from[0] !== 'p' || m.to !== 'w' || m.i !== 0) return false;
    const k = +m.from.slice(1);
    return exposed(s, k) && near(s.piles[m.from][0], TOP(s.piles.w));
  }
  function apply(s, m) {
    if (m.k === 'stock') s.piles.w.push(s.piles.s.pop());
    else s.piles.w.push(s.piles[m.from].pop());
  }
  function won(s) { for (let k = 0; k < 28; k++) if (s.piles['p' + k].length) return false; return true; }

  function hints(s) {
    const out = [];
    for (let k = 27; k >= 0; k--) { const m = { from: 'p' + k, i: 0, to: 'w' }; if (legal(s, m)) out.push(m); }
    if (s.piles.s.length) out.push({ k: 'stock' });
    return out;
  }

  // Depth-first search; a position is which cards are left, how much stock is left and the pile's rank.
  function solve(s, limit) {
    let mask = 0;
    for (let k = 0; k < 28; k++) if (s.piles['p' + k].length) mask |= 1 << k;
    const card = []; for (let k = 0; k < 28; k++) card[k] = s.piles['p' + k][0];
    const stock = s.piles.s, seen = new Set(), path = [];
    let nodes = 0, cut = false;
    const free = (msk, k) => { const c = COVER[k]; return !c.length || (!(msk & (1 << c[0])) && !(msk & (1 << c[1]))); };
    function dfs(msk, si, top) {
      if (!msk) return true;
      if (++nodes > limit) { cut = true; return false; }
      const key = msk * 336 + si * 14 + top;
      if (seen.has(key)) return false;
      seen.add(key);
      for (let k = 27; k >= 0; k--) {
        if (!(msk & (1 << k)) || !free(msk, k)) continue;
        const r = R(card[k]), d = Math.abs(r - top);
        if (d !== 1 && d !== 12) continue;
        path.push({ from: 'p' + k, i: 0, to: 'w' });
        if (dfs(msk & ~(1 << k), si, r)) return true;
        path.pop();
        if (cut) return false;
      }
      if (si > 0) {
        path.push({ k: 'stock' });
        if (dfs(msk, si - 1, R(stock[si - 1]))) return true;
        path.pop();
      }
      return false;
    }
    if (dfs(mask, stock.length, R(TOP(s.piles.w)))) return { status: 'solved', path: path.slice() };
    return { status: cut ? 'unknown' : 'none' };
  }

  function measure(W, H) {
    const pad = Math.max(6, Math.min(14, W * 0.02)), gap = Math.max(2, Math.min(10, W * 0.008));
    const cw = Math.floor(Math.min((W - 2 * pad - 9 * gap) / 10, (H - 2 * pad - 4 * gap) / (1.4 * 3.6), 100));
    const ch = Math.round(cw * 1.4), ox = Math.round((W - (10 * cw + 9 * gap)) / 2);
    const vstep = Math.round(ch * 0.5);
    const total = 3 * vstep + ch + gap * 4 + ch;
    const oy = Math.max(pad, Math.round((H - total) * 0.35));
    const piles = {};
    for (let k = 0; k < 28; k++) piles['p' + k] = { x: ox + XU[k] * (cw + gap), y: oy + ROW[k] * vstep, slot: false, drop: false };
    const y2 = oy + 3 * vstep + ch + gap * 4, cx = W / 2;
    piles.s = { x: Math.round(cx - cw - gap * 3), y: y2, slot: true, cls: 'stock empty', drop: false };
    piles.w = { x: Math.round(cx + gap * 3), y: y2, slot: true };
    return { W, H, pad, gap, cw, ch, piles };
  }
  function layout(s, g) {
    const out = {};
    for (let k = 0; k < 28; k++) {
      const c = s.piles['p' + k][0];
      if (c == null) continue;
      const a = g.piles['p' + k];
      out[c] = { x: a.x, y: a.y, z: 100 + k, down: !exposed(s, k), pile: 'p' + k, idx: 0 };
    }
    CG.stack(out, s.piles.s, g.piles.s.x, g.piles.s.y, 's', 300, true);
    CG.stack(out, s.piles.w, g.piles.w.x, g.piles.w.y, 'w', 400, false);
    return out;
  }

  (root.CGRules = root.CGRules || {}).tripeaks = {
    id: 'tripeaks', title: 'TriPeaks', deckSize: 52,
    rules: 'Clear all three peaks. A card can go on the pile below when it is one higher or one lower than the top card, in any suit; aces and kings go on each other. Cards turn over once nothing lies on them. When nothing fits, tap the stock for a new card. Tap a card to pick it up, then tap the pile. You can also drag it.',
    dealNote: () => 'Every deal can be won.',
    stuckText: 'The stock is empty and no card fits on the pile.',
    stockPile: 's',
    stockBlocked: () => 'No cards left in the stock',
    stockHint: () => 'Tap the stock for a new card',
    info: s => s.piles.s.length + ' in stock',
    dealFrom: g => ({ x: g.piles.s.x, y: g.piles.s.y }),
    deal, dealFrom_: dealFrom, measure, layout, canGrab, legal, apply, won, hints,
    anyMove: s => hints(s).length > 0,
    solve: s => solve(s, 300000), _solve: solve
  };
})(typeof window !== 'undefined' ? window : globalThis);
