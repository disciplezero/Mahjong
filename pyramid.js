/* Pyramid: clear the pyramid by pairing cards that add up to 13. */
(function (root) {
  'use strict';
  const CG = root.CG, R = CG.rank, TOP = CG.top;
  const PASSES = 3;

  const ROW = [], COL = [], COVER = [];
  for (let r = 0, k = 0; r < 7; r++) for (let i = 0; i <= r; i++, k++) { ROW[k] = r; COL[k] = i; COVER[k] = r < 6 ? [k + r + 1, k + r + 2] : []; }

  function dealFrom(seed, perm) {
    const p = CG.PERMS[perm || 0];
    const d = CG.shuffle(CG.mulberry32(seed), 52).map(c => p[CG.suit(c)] * 13 + c % 13);
    const piles = { s: d.slice(28), w: [], x: [] };
    for (let k = 0; k < 28; k++) piles['p' + k] = [d[k]];
    return { piles, r: 0 };
  }
  function deal() {
    const bank = root.CGDeals && root.CGDeals.pyramid;
    const seed = bank ? bank[Math.floor(Math.random() * bank.length)] : (Math.random() * 4294967296) >>> 0;
    return dealFrom(seed, Math.floor(Math.random() * 24));
  }

  const free = (s, k) => s.piles['p' + k].length > 0 && COVER[k].every(j => !s.piles['p' + j].length);
  function avail(s, id) {
    if (!id) return false;
    if (id[0] === 'p') return free(s, +id.slice(1));
    if (id === 'w') return s.piles.w.length > 0;
    return false;
  }
  function canGrab(s, id, i) { return avail(s, id) && i === s.piles[id].length - 1; }
  function legal(s, m) {
    if (m.k === 'stock') return s.piles.s.length > 0 || (s.piles.w.length > 0 && s.r < PASSES - 1);
    if (m.k || !avail(s, m.from) || m.i !== s.piles[m.from].length - 1) return false;
    const a = TOP(s.piles[m.from]);
    if (m.to === 'x') return R(a) === 13;
    if (m.to === m.from || !avail(s, m.to)) return false;
    return R(a) + R(TOP(s.piles[m.to])) === 13;
  }
  function apply(s, m) {
    if (m.k === 'stock') {
      if (s.piles.s.length) s.piles.w.push(s.piles.s.pop());
      else { s.piles.s = s.piles.w.slice().reverse(); s.piles.w = []; s.r++; }
      return;
    }
    s.piles.x.push(s.piles[m.from].pop());
    if (m.to !== 'x') s.piles.x.push(s.piles[m.to].pop());
  }
  function won(s) { for (let k = 0; k < 28; k++) if (s.piles['p' + k].length) return false; return true; }

  function hints(s) {
    const out = [], ids = [];
    for (let k = 27; k >= 0; k--) if (free(s, k)) ids.push('p' + k);
    if (s.piles.w.length) ids.push('w');
    for (const a of ids) if (R(TOP(s.piles[a])) === 13) out.push({ from: a, i: s.piles[a].length - 1, to: 'x' });
    for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
      const a = ids[x], b = ids[y];
      const from = a === 'w' ? b : a, to = a === 'w' ? a : b;      // pick the pyramid card first
      const m = { from, i: s.piles[from].length - 1, to };
      if (legal(s, m)) out.push(m);
    }
    if (legal(s, { k: 'stock' })) out.push({ k: 'stock' });
    return out;
  }

  // Depth-first search. Kings always go at once; that never hurts.
  function solve(s0, limit) {
    const s = CG.clone(s0), seen = new Set(), path = [];
    let nodes = 0, cut = false;
    const key = () => { let m = 0; for (let k = 0; k < 28; k++) if (s.piles['p' + k].length) m |= 1 << k; return m + '|' + s.piles.s.join(',') + '|' + s.piles.w.join(',') + '|' + s.r; };
    function dfs() {
      if (won(s)) return true;
      if (++nodes > limit) { cut = true; return false; }
      const k = key();
      if (seen.has(k)) return false;
      seen.add(k);
      let moves = hints(s);
      const king = moves.find(m => m.to === 'x');
      if (king) moves = [king];
      for (const m of moves) {
        const snap = CG.clone(s);
        apply(s, m); path.push(m);
        if (dfs()) return true;
        path.pop(); s.piles = snap.piles; s.r = snap.r;
        if (cut) return false;
      }
      return false;
    }
    if (dfs()) return { status: 'solved', path: path.slice() };
    return { status: cut ? 'unknown' : 'none' };
  }

  function measure(W, H) {
    const pad = Math.max(6, Math.min(14, W * 0.02)), gap = Math.max(3, Math.min(10, W * 0.012));
    const vr = 0.5, wide = W > H * 1.3;
    let cw;
    if (wide) cw = Math.min((W - 2 * pad - 8 * gap) / 9.6, (H - 2 * pad) / (1.4 * (1 + 6 * vr)), 100);
    else cw = Math.min((W - 2 * pad - 6 * gap) / 7, (H - 2 * pad - 4 * gap) / (1.4 * (2 + 6 * vr + 0.1)), 100);
    cw = Math.floor(cw);
    const ch = Math.round(cw * 1.4), u = cw + gap, vstep = Math.round(ch * vr), cx = W / 2;
    const pyrH = 6 * vstep + ch, total = wide ? pyrH : pyrH + gap * 4 + ch;
    const oy = Math.max(pad, Math.round((H - total) * (wide ? 0.5 : 0.3)));
    const piles = {};
    for (let k = 0; k < 28; k++) {
      const r = ROW[k];
      piles['p' + k] = { x: Math.round(cx - (r + 1) * u / 2 + gap / 2 + COL[k] * u), y: oy + r * vstep, slot: false };
    }
    if (wide) {
      const left = Math.round(cx - 3.5 * u - 1.3 * u), right = Math.round(cx + 3.5 * u + 0.3 * u);
      piles.s = { x: left, y: oy, slot: true, cls: 'stock', html: CG.ICON_STOCK, drop: false };
      piles.w = { x: left, y: oy + ch + gap * 3, slot: true };
      piles.x = { x: right, y: oy + ch + gap * 3, slot: true, cls: 'ghost', html: '<span class="lbl">13</span>' };
    } else {
      const y2 = oy + pyrH + gap * 4;
      piles.s = { x: Math.round(cx - 3.5 * u + gap / 2), y: y2, slot: true, cls: 'stock', html: CG.ICON_STOCK, drop: false };
      piles.w = { x: Math.round(cx - 2.5 * u + gap / 2), y: y2, slot: true };
      piles.x = { x: Math.round(cx + 2.5 * u + gap / 2), y: y2, slot: true, cls: 'ghost', html: '<span class="lbl">13</span>' };
    }
    return { W, H, pad, gap, cw, ch, piles };
  }
  function layout(s, g) {
    const out = {};
    for (let k = 0; k < 28; k++) {
      const c = s.piles['p' + k][0];
      if (c == null) continue;
      const a = g.piles['p' + k];
      out[c] = { x: a.x, y: a.y, z: 100 + k, down: false, pile: 'p' + k, idx: 0 };
    }
    CG.stack(out, s.piles.s, g.piles.s.x, g.piles.s.y, 's', 300, true);
    CG.stack(out, s.piles.w, g.piles.w.x, g.piles.w.y, 'w', 400, false);
    CG.stack(out, s.piles.x, g.piles.x.x, g.piles.x.y, 'x', 500, false);
    return out;
  }

  (root.CGRules = root.CGRules || {}).pyramid = {
    id: 'pyramid', title: 'Pyramid', deckSize: 52,
    rules: 'Clear the pyramid by pairing two cards that add up to 13: a queen is 12, a jack 11 and an ace 1. A king is 13 on its own. A card can be used once nothing lies on it. Tap the stock to turn up a card you can pair too; you can go through the stock three times. Tap a card, then tap its partner. For a king, tap it and then the discard pile marked 13. You can also drag.',
    dealNote: () => 'Every deal can be won.',
    stuckText: 'No two cards add up to 13 and the stock is used up.',
    stockPile: 's',
    stockBlocked: () => 'You have been through the stock three times',
    stockHint: s => s.piles.s.length ? 'Tap the stock to turn up a card' : 'Tap the stock to turn the pile back over',
    info: s => 'Pass ' + Math.min(PASSES, s.r + 1) + ' of ' + PASSES,
    onSelect: (s, sel) => R(TOP(s.piles[sel.pile])) === 13 ? 'Tap the pile marked 13 to clear the king' : '',
    dealFrom: g => ({ x: g.piles.s.x, y: g.piles.s.y }),
    deal, dealFrom_: dealFrom, measure, layout, canGrab, legal, apply, won, hints,
    anyMove: s => hints(s).length > 0,
    solve: s => solve(s, 60000), _solve: solve
  };
})(typeof window !== 'undefined' ? window : globalThis);
