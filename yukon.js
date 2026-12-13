/* Yukon: Klondike's cousin with no stock; any face-up card moves with the cards on top of it. */
(function (root) {
  'use strict';
  const CG = root.CG, S = CG.suit, R = CG.rank, RED = CG.red, TOP = CG.top;
  const FOUND_COL = [0, 1, 3, 2];

  function deal() {
    const rnd = CG.mulberry32((Math.random() * 4294967296) >>> 0);
    const d = CG.shuffle(rnd, 52), piles = {}, down = {};
    let k = 0;
    for (let i = 0; i < 7; i++) {
      const n = i === 0 ? 1 : i + 5;
      piles['t' + i] = d.slice(k, k + n); k += n;
      down['t' + i] = i;
    }
    for (let i = 0; i < 4; i++) piles['f' + i] = [];
    return { piles, down };
  }

  const fits = (under, c) => R(under) === R(c) + 1 && RED(under) !== RED(c);
  function canGrab(s, id, i) {
    const a = s.piles[id];
    if (id[0] === 'f') return i === a.length - 1;
    return i >= s.down[id] && i < a.length;
  }
  function fix(s, m) {
    if (m.k || !m.to || m.to[0] !== 'f') return m;
    const c = (s.piles[m.from] || [])[m.i];
    return c == null ? m : { from: m.from, i: m.i, to: 'f' + S(c) };
  }
  function legal(s, m) {
    if (m.k || !m.from || !m.to || m.from === m.to) return false;
    const from = s.piles[m.from], to = s.piles[m.to];
    if (!from || !to || !canGrab(s, m.from, m.i)) return false;
    const c = from[m.i];
    if (m.to[0] === 'f') return m.from[0] === 't' && m.i === from.length - 1 && m.to === 'f' + S(c) && to.length === R(c) - 1;
    if (!to.length) return R(c) === 13;
    return fits(TOP(to), c);
  }
  function apply(s, m) {
    const cards = s.piles[m.from].splice(m.i);
    s.piles[m.to].push(...cards);
    if (m.from[0] === 't') { const a = s.piles[m.from]; if (s.down[m.from] >= a.length) s.down[m.from] = Math.max(0, a.length - 1); }
  }
  function won(s) { for (let i = 0; i < 4; i++) if (s.piles['f' + i].length !== 13) return false; return true; }

  function hints(s) {
    const out = [];
    for (let x = 0; x < 7; x++) {
      const id = 't' + x, a = s.piles[id], d = s.down[id];
      if (!a.length) continue;
      const top = a.length - 1, c0 = a[top];
      const fm = { from: id, i: top, to: 'f' + S(c0) };
      if (legal(s, fm)) out.push({ m: fm, score: 100 - R(c0) + (top === d && top > 0 ? 20 : 0) });
      for (let i = d; i < a.length; i++) {
        const c = a[i], belowUp = i > 0 && i - 1 >= d;
        let emptyDone = false;
        for (let y = 0; y < 7; y++) {
          if (y === x) continue;
          const to = 't' + y, tp = s.piles[to];
          if (!tp.length) { if (emptyDone || i === 0 || R(c) !== 13) continue; emptyDone = true; }
          const m = { from: id, i, to };
          if (!legal(s, m)) continue;
          let score = 10;
          if (i > 0 && !belowUp) score = 60;                 // turns a card over
          else if (belowUp && fits(a[i - 1], c)) score = 0;   // already sitting on a fitting card
          else if (i === 0) score = 12;
          if (!tp.length) score = belowUp ? 8 : 55;
          if (score > 0) out.push({ m, score: score + (i > 0 && i - 1 < d ? d : 0) * 0.5 });
        }
      }
    }
    for (let f = 0; f < 4; f++) {
      const a = s.piles['f' + f]; if (!a.length) continue;
      // Taking a card back down from a foundation: only shown when nothing else is left.
      for (let y = 0; y < 7; y++) { const m = { from: 'f' + f, i: a.length - 1, to: 't' + y }; if (legal(s, m)) out.push({ m, score: 1 }); }
    }
    out.sort((a, b) => b.score - a.score);
    const good = out.filter(x => x.score > 1);
    return (good.length ? good : out).map(x => x.m);
  }
  function anyMove(s) { return hints(s).some(m => m.from[0] === 't'); }

  // When every card is face up and the rest go straight to the foundations, offer to finish.
  function finish(s) {
    for (let i = 0; i < 7; i++) if (s.down['t' + i] > 0) return null;
    const t = CG.clone(s), path = [];
    for (let guard = 0; guard < 60; guard++) {
      if (won(t)) return path;
      let m = null;
      for (let i = 0; i < 7 && !m; i++) {
        const a = t.piles['t' + i]; if (!a.length) continue;
        const mm = { from: 't' + i, i: a.length - 1, to: 'f' + S(TOP(a)) };
        if (legal(t, mm)) m = mm;
      }
      if (!m) return null;
      apply(t, m); path.push(m);
    }
    return null;
  }

  function measure(W, H) {
    const pad = Math.max(6, Math.min(14, W * 0.02)), gap = Math.max(3, Math.min(12, W * 0.013));
    const wide = W > H * 1.25;
    const cols = wide ? 8 : 7;
    const cw = Math.floor(Math.min((W - 2 * pad - (cols - 1) * gap - (wide ? gap * 2 : 0)) / cols, (H - 2 * pad) / (1.4 * (wide ? 4.4 : 4.6)), 104));
    const ch = Math.round(cw * 1.4);
    const piles = {};
    if (wide) {
      const total = 8 * cw + 7 * gap + gap * 2, ox = Math.round((W - total) / 2);
      const step = Math.min(ch + gap, (H - 2 * pad - ch) / 3);
      for (let k = 0; k < 4; k++) piles['f' + FOUND_COL[k]] = { x: ox, y: pad + k * step, slot: true, cls: 'fs' + FOUND_COL[k] };
      for (let i = 0; i < 7; i++) piles['t' + i] = { x: ox + cw + gap * 3 + i * (cw + gap), y: pad, slot: true, fan: true };
    } else {
      const ox = Math.round((W - (7 * cw + 6 * gap)) / 2), colX = i => ox + i * (cw + gap);
      for (let k = 0; k < 4; k++) piles['f' + FOUND_COL[k]] = { x: colX(3 + k), y: pad, slot: true, cls: 'fs' + FOUND_COL[k] };
      const tabY = pad + ch + Math.max(10, gap * 1.6);
      for (let i = 0; i < 7; i++) piles['t' + i] = { x: colX(i), y: tabY, slot: true, fan: true };
    }
    return { W, H, pad, gap, cw, ch, piles };
  }
  function layout(s, g) {
    const out = {};
    for (let i = 0; i < 4; i++) { const a = g.piles['f' + i]; CG.stack(out, s.piles['f' + i], a.x, a.y, 'f' + i, 100); }
    for (let i = 0; i < 7; i++) {
      const a = g.piles['t' + i];
      CG.fan(out, s.piles['t' + i], s.down['t' + i], a.x, a.y, g.H - g.pad - a.y - g.ch, g.ch, 't' + i, 1000 + i * 60, { dd: 0.1, du: 0.27, minDu: 0.15 });
    }
    return out;
  }

  (root.CGRules = root.CGRules || {}).yukon = {
    id: 'yukon', title: 'Yukon', deckSize: 52,
    rules: 'Build each suit up from ace to king on the foundations. In the columns, a card goes on one a rank higher in the other colour. Any face-up card can be moved together with every card on top of it, even if they aren’t in order. Only a king goes in an empty column. Tap a card to pick it up, then tap where it goes. You can also drag it.',
    dealNote: () => 'Most deals can be won.',
    stuckText: 'Nothing left can be moved.',
    deal, measure, layout, canGrab, fix, legal, apply, won, hints, anyMove, finish
  };
})(typeof window !== 'undefined' ? window : globalThis);
