/* Golf: clear seven columns onto one pile, one rank up or down at a time. */
(function (root) {
  'use strict';
  const CG = root.CG, R = CG.rank, TOP = CG.top;

  function dealFrom(seed, perm) {
    const p = CG.PERMS[perm || 0];
    const d = CG.shuffle(CG.mulberry32(seed), 52).map(c => p[CG.suit(c)] * 13 + c % 13);
    const piles = { s: d.slice(36), w: [d[35]] };
    for (let i = 0; i < 7; i++) piles['t' + i] = d.slice(i * 5, i * 5 + 5);
    return { piles };
  }
  function deal() {
    const bank = root.CGDeals && root.CGDeals.golf;
    const seed = bank ? bank[Math.floor(Math.random() * bank.length)] : (Math.random() * 4294967296) >>> 0;
    return dealFrom(seed, Math.floor(Math.random() * 24));
  }

  const near = (a, b) => Math.abs(R(a) - R(b)) === 1;
  function canGrab(s, id, i) { return id[0] === 't' && i === s.piles[id].length - 1; }
  function legal(s, m) {
    if (m.k === 'stock') return s.piles.s.length > 0;
    if (m.k || !m.from || m.from[0] !== 't' || m.to !== 'w') return false;
    const a = s.piles[m.from];
    return !!a && a.length > 0 && m.i === a.length - 1 && near(a[m.i], TOP(s.piles.w));
  }
  function apply(s, m) {
    if (m.k === 'stock') s.piles.w.push(s.piles.s.pop());
    else s.piles.w.push(s.piles[m.from].pop());
  }
  function won(s) { for (let i = 0; i < 7; i++) if (s.piles['t' + i].length) return false; return true; }
  function hints(s) {
    const out = [];
    for (let i = 0; i < 7; i++) { const a = s.piles['t' + i]; const m = { from: 't' + i, i: a.length - 1, to: 'w' }; if (a.length && legal(s, m)) out.push(m); }
    if (s.piles.s.length) out.push({ k: 'stock' });
    return out;
  }

  function solve(s, limit) {
    const cols = [], h = [];
    for (let i = 0; i < 7; i++) { cols.push(s.piles['t' + i]); h.push(cols[i].length); }
    const stock = s.piles.s, seen = new Set(), path = [];
    let nodes = 0, cut = false;
    function dfs(si, top) {
      let left = 0, code = 0;
      for (let i = 0; i < 7; i++) { left += h[i]; code = code * 6 + h[i]; }
      if (!left) return true;
      if (++nodes > limit) { cut = true; return false; }
      const key = (code * 17 + si) * 14 + top;
      if (seen.has(key)) return false;
      seen.add(key);
      for (let i = 0; i < 7; i++) {
        if (!h[i]) continue;
        const r = R(cols[i][h[i] - 1]);
        if (Math.abs(r - top) !== 1) continue;
        h[i]--; path.push({ from: 't' + i, i: h[i], to: 'w' });
        if (dfs(si, r)) return true;
        path.pop(); h[i]++;
        if (cut) return false;
      }
      if (si > 0) {
        path.push({ k: 'stock' });
        if (dfs(si - 1, R(stock[si - 1]))) return true;
        path.pop();
      }
      return false;
    }
    if (dfs(stock.length, R(TOP(s.piles.w)))) return { status: 'solved', path: path.slice() };
    return { status: cut ? 'unknown' : 'none' };
  }

  function measure(W, H) {
    const pad = Math.max(6, Math.min(14, W * 0.02)), gap = Math.max(3, Math.min(12, W * 0.014));
    const du = 0.3;
    const cw = Math.floor(Math.min((W - 2 * pad - 6 * gap) / 7, (H - 2 * pad - 4 * gap) / (1.4 * (2 + 4 * du + 0.1)), 104));
    const ch = Math.round(cw * 1.4), ox = Math.round((W - (7 * cw + 6 * gap)) / 2), colX = i => ox + i * (cw + gap);
    const total = ch * (2 + 4 * du) + gap * 4;
    const oy = Math.max(pad, Math.round((H - total) * 0.3));
    const piles = {};
    for (let i = 0; i < 7; i++) piles['t' + i] = { x: colX(i), y: oy, slot: false, drop: false };
    const y2 = oy + ch * (1 + 4 * du) + gap * 4;
    piles.s = { x: Math.round(W / 2 - cw - gap * 3), y: y2, slot: true, cls: 'stock empty', drop: false };
    piles.w = { x: Math.round(W / 2 + gap * 3), y: y2, slot: true };
    return { W, H, pad, gap, cw, ch, du, piles };
  }
  function layout(s, g) {
    const out = {};
    for (let i = 0; i < 7; i++) { const a = g.piles['t' + i]; CG.fan(out, s.piles['t' + i], 0, a.x, a.y, 1e6, g.ch, 't' + i, 100 + i * 10, { du: g.du }); }
    CG.stack(out, s.piles.s, g.piles.s.x, g.piles.s.y, 's', 300, true);
    CG.stack(out, s.piles.w, g.piles.w.x, g.piles.w.y, 'w', 400, false);
    return out;
  }

  (root.CGRules = root.CGRules || {}).golf = {
    id: 'golf', title: 'Golf', deckSize: 52,
    rules: 'Clear all seven columns. The bottom card of a column can go on the pile when it is one higher or one lower than the top card, in any suit. Aces and kings don’t join up. When nothing fits, tap the stock for a new card. Tap a card to pick it up, then tap the pile. You can also drag it.',
    dealNote: () => 'Every deal can be won.',
    stuckText: 'The stock is empty and no card fits on the pile.',
    stockPile: 's',
    stockBlocked: () => 'No cards left in the stock',
    stockHint: () => 'Tap the stock for a new card',
    info: s => s.piles.s.length + ' in stock',
    dealFrom: g => ({ x: g.piles.s.x, y: g.piles.s.y }),
    deal, dealFrom_: dealFrom, measure, layout, canGrab, legal, apply, won, hints,
    anyMove: s => hints(s).length > 0,
    solve: s => solve(s, 400000), _solve: solve
  };
})(typeof window !== 'undefined' ? window : globalThis);
