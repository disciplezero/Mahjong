/* Spider: two decks, one, two or four suits. Rules and layout. */
(function (root) {
  'use strict';
  const CG = root.CG, R = CG.rank, TOP = CG.top;

  // Card ids 0..103. Which suit a card shows depends on how many suits are in play.
  function face(c, mode) {
    const r = c % 13, deck = (c / 13) | 0;
    const suit = mode === 1 ? 0 : mode === 2 ? (deck % 2 ? 1 : 0) : deck % 4;
    return suit * 13 + r;
  }
  const suitOf = (s, c) => (face(c, s.m) / 13) | 0;

  function deal(mode) {
    const rnd = CG.mulberry32((Math.random() * 4294967296) >>> 0);
    const d = CG.shuffle(rnd, 104), piles = { s: [] }, down = {};
    for (let i = 0; i < 10; i++) piles['t' + i] = [];
    for (let i = 0; i < 8; i++) piles['f' + i] = [];
    for (let k = 0; k < 54; k++) piles['t' + (k % 10)].push(d[k]);
    piles.s = d.slice(54);
    for (let i = 0; i < 10; i++) down['t' + i] = piles['t' + i].length - 1;
    return { piles, down, m: mode };
  }

  const linked = (s, a, b) => R(a) === R(b) + 1 && suitOf(s, a) === suitOf(s, b);
  function runStart(s, id) {
    const a = s.piles[id], d = s.down[id];
    let k = a.length - 1;
    while (k > d && linked(s, a[k - 1], a[k])) k--;
    return k;
  }
  function canGrab(s, id, i) {
    if (id[0] !== 't') return false;
    const a = s.piles[id];
    return i >= s.down[id] && i < a.length && i >= runStart(s, id);
  }
  const emptyCol = s => { for (let i = 0; i < 10; i++) if (!s.piles['t' + i].length) return true; return false; };

  function legal(s, m) {
    if (m.k === 'stock') return s.piles.s.length > 0 && !emptyCol(s);
    if (m.k || !m.from || !m.to || m.from === m.to || m.from[0] !== 't' || m.to[0] !== 't') return false;
    const from = s.piles[m.from], to = s.piles[m.to];
    if (!from || !to || !canGrab(s, m.from, m.i)) return false;
    return !to.length || R(TOP(to)) === R(from[m.i]) + 1;
  }

  function flip(s, id) {
    const a = s.piles[id];
    if (s.down[id] >= a.length) s.down[id] = Math.max(0, a.length - 1);
  }
  // A full run from king down to ace in one suit leaves the table.
  function collect(s) {
    for (let i = 0; i < 10; i++) {
      const id = 't' + i, a = s.piles[id];
      if (a.length < 13) continue;
      const b = a.length - 13;
      if (b < s.down[id] || R(a[b]) !== 13) continue;
      let ok = true;
      for (let k = b; k < a.length - 1; k++) if (!linked(s, a[k], a[k + 1])) { ok = false; break; }
      if (!ok) continue;
      let f = 0; while (f < 8 && s.piles['f' + f].length) f++;
      if (f === 8) continue;
      s.piles['f' + f] = a.splice(b).reverse();
      flip(s, id);
    }
  }
  function apply(s, m) {
    if (m.k === 'stock') {
      for (let i = 0; i < 10; i++) s.piles['t' + i].push(s.piles.s.pop());
    } else {
      const cards = s.piles[m.from].splice(m.i);
      s.piles[m.to].push(...cards);
      flip(s, m.from);
    }
    collect(s);
  }
  function won(s) { for (let i = 0; i < 8; i++) if (!s.piles['f' + i].length) return false; return true; }

  function hints(s) {
    const out = [];
    for (let x = 0; x < 10; x++) {
      const id = 't' + x, a = s.piles[id];
      if (!a.length) continue;
      const k0 = runStart(s, id), d = s.down[id];
      for (let i = k0; i < a.length; i++) {
        const c = a[i], below = i > 0 ? a[i - 1] : -1, belowUp = i > 0 && i - 1 >= d;
        let emptyDone = false;
        for (let y = 0; y < 10; y++) {
          if (y === x) continue;
          const to = 't' + y, tp = s.piles[to];
          let score;
          if (!tp.length) {
            if (i === 0 || emptyDone) continue;
            emptyDone = true;
            score = belowUp ? (R(below) === R(c) + 1 ? 0 : 6) : 30;
          } else {
            if (R(TOP(tp)) !== R(c) + 1) continue;
            const same = suitOf(s, TOP(tp)) === suitOf(s, c);
            score = same ? 60 : 20;
            if (belowUp && R(below) === R(c) + 1) score = same && suitOf(s, below) !== suitOf(s, c) ? 40 : 0;
            else if (i > 0 && !belowUp) score += 30;
            else if (i === 0) score += 15;
            score += (a.length - i) * 0.5;
          }
          if (score > 0) out.push({ m: { from: id, i, to }, score });
        }
      }
    }
    out.sort((a, b) => b.score - a.score);
    const res = out.map(x => x.m);
    if (legal(s, { k: 'stock' })) res.push({ k: 'stock' });
    return res;
  }

  function measure(W, H) {
    const pad = Math.max(5, Math.min(14, W * 0.016)), gap = Math.max(2, Math.min(10, W * 0.009));
    const cw = Math.floor(Math.min((W - 2 * pad - 9 * gap) / 10, (H - 2 * pad - 2 * gap) / (1.4 * 4), 96));
    const ch = Math.round(cw * 1.4), ox = Math.round((W - (10 * cw + 9 * gap)) / 2);
    const colX = i => ox + i * (cw + gap), tabY = pad + ch + Math.max(8, gap * 2);
    const step = Math.max(6, Math.round(cw * 0.26));
    const piles = {};
    for (let i = 0; i < 8; i++) piles['f' + i] = { x: colX(0) + i * step, y: pad, slot: i === 0, cls: 'fs0', drop: false };
    piles.s = { x: colX(9), y: pad, slot: true, cls: 'stock empty', drop: false, step };
    for (let i = 0; i < 10; i++) piles['t' + i] = { x: colX(i), y: tabY, slot: true, fan: true };
    return { W, H, pad, gap, cw, ch, tabY, piles, step };
  }
  function layout(s, g) {
    const out = {};
    for (let i = 0; i < 8; i++) { const a = g.piles['f' + i]; CG.stack(out, s.piles['f' + i], a.x, a.y, 'f' + i, 100 + i * 20); }
    const st = s.piles.s, n = st.length, groups = Math.ceil(n / 10), sx = g.piles.s.x;
    for (let i = 0; i < n; i++) {
      const gi = (i / 10) | 0;
      out[st[i]] = { x: sx - (groups - 1 - gi) * g.step, y: g.pad, z: 300 + i, down: true, pile: 's', idx: i };
    }
    for (let i = 0; i < 10; i++) {
      const a = g.piles['t' + i];
      CG.fan(out, s.piles['t' + i], s.down['t' + i], a.x, a.y, g.H - g.pad - a.y - g.ch, g.ch, 't' + i, 1000 + i * 120, { dd: 0.1, du: 0.26, minDu: 0.13 });
    }
    return out;
  }

  (root.CGRules = root.CGRules || {}).spider = {
    id: 'spider', title: 'Spider', deckSize: 104,
    modes: [{ v: 1, name: 'One suit', small: 'Easiest' }, { v: 2, name: 'Two suits', small: 'Medium' }, { v: 4, name: 'Four suits', small: 'Hardest' }],
    modesLabel: 'Suits', defaultMode: 1,
    rules: 'Two decks are dealt into ten columns. Stack cards down by rank in any suit; a run in one suit can be moved together. A full run from king down to ace in one suit leaves the table. Clear all eight runs to win. Tap the stock to deal one more card onto every column; every column needs a card first. Tap a card to pick it up, then tap where it goes. You can also drag it.',
    dealNote: m => m === 1 ? 'Nearly every one-suit deal can be won.' : m === 2 ? 'Most two-suit deals can be won with care.' : 'Four suits is a real challenge; many deals can’t be won.',
    stuckText: 'Nothing left can be moved and the stock is empty.',
    stockPile: 's',
    stockBlocked: s => !s.piles.s.length ? 'No cards left to deal' : 'Put a card in every empty column before dealing',
    stockHint: () => 'Tap the stock to deal a new row',
    info: s => { const n = s.piles.s.length / 10; return n ? (n === 1 ? '1 deal left' : n + ' deals left') : ''; },
    dealFrom: g => ({ x: g.piles.s.x, y: g.pad }),
    face, deal, measure, layout, canGrab, legal, apply, won, hints,
    anyMove: s => hints(s).length > 0
  };
})(typeof window !== 'undefined' ? window : globalThis);
