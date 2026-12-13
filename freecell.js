/* FreeCell: rules, layout and a small solver for hints. */
(function (root) {
  'use strict';
  const CG = root.CG, S = CG.suit, R = CG.rank, RED = CG.red, TOP = CG.top;
  const FOUND_COL = [0, 1, 3, 2];        // spades, hearts, clubs, diamonds left to right

  function deal() {
    const rnd = CG.mulberry32((Math.random() * 4294967296) >>> 0);
    const d = CG.shuffle(rnd, 52), piles = {};
    for (let i = 0; i < 8; i++) piles['t' + i] = [];
    for (let i = 0; i < 4; i++) { piles['c' + i] = []; piles['f' + i] = []; }
    d.forEach((c, k) => piles['t' + (k % 8)].push(c));
    return { piles };
  }

  const fits = (under, c) => R(under) === R(c) + 1 && RED(under) !== RED(c);
  function isRun(a, i) { for (let k = i; k < a.length - 1; k++) if (!fits(a[k], a[k + 1])) return false; return true; }
  function cap(s, toEmpty) {
    let cells = 0, cols = 0;
    for (let i = 0; i < 4; i++) if (!s.piles['c' + i].length) cells++;
    for (let i = 0; i < 8; i++) if (!s.piles['t' + i].length) cols++;
    if (toEmpty) cols--;
    return (cells + 1) * Math.pow(2, Math.max(0, cols));
  }

  function canGrab(s, id, i) {
    const p = s.piles[id];
    if (id[0] === 'c') return i === p.length - 1;
    if (id[0] === 't') return isRun(p, i) && p.length - i <= cap(s, false);
    return false;
  }
  function fix(s, m) {
    if (m.k || !m.to) return m;
    const c = (s.piles[m.from] || [])[m.i];
    if (m.to[0] === 'f' && c != null) return { from: m.from, i: m.i, to: 'f' + S(c) };
    if (m.to[0] === 'c' && s.piles[m.to] && s.piles[m.to].length && m.from[0] !== 'c') {
      for (let k = 0; k < 4; k++) if (!s.piles['c' + k].length) return { from: m.from, i: m.i, to: 'c' + k };
    }
    return m;
  }
  function legal(s, m) {
    if (m.k) return false;
    const from = s.piles[m.from], to = s.piles[m.to];
    if (!from || !to || m.from === m.to || m.i < 0 || m.i >= from.length) return false;
    const n = from.length - m.i, c = from[m.i];
    if (m.from[0] === 'f') return false;
    if (m.from[0] === 'c' && n !== 1) return false;
    if (m.from[0] === 't' && !isRun(from, m.i)) return false;
    if (m.to[0] === 'f') return n === 1 && m.to === 'f' + S(c) && to.length === R(c) - 1;
    if (m.to[0] === 'c') return n === 1 && !to.length;
    if (!to.length) return n <= cap(s, true);
    return n <= cap(s, false) && fits(TOP(to), c);
  }
  function apply(s, m) { const cards = s.piles[m.from].splice(m.i); s.piles[m.to].push(...cards); }
  function won(s) { for (let i = 0; i < 4; i++) if (s.piles['f' + i].length !== 13) return false; return true; }

  // Every move worth making, best first.
  function hints(s) {
    const out = [];
    const add = (m, score) => { if (legal(s, m)) out.push({ m, score }); };
    const srcs = [];
    for (let i = 0; i < 4; i++) if (s.piles['c' + i].length) srcs.push(['c' + i, 0]);
    for (let i = 0; i < 8; i++) {
      const p = s.piles['t' + i];
      if (!p.length) continue;
      let k = p.length - 1;
      while (k > 0 && fits(p[k - 1], p[k])) k--;
      for (let x = k; x < p.length; x++) srcs.push(['t' + i, x]);
    }
    for (const [id, i] of srcs) {
      const p = s.piles[id], c = p[i], top = i === p.length - 1;
      if (top) add({ from: id, i, to: 'f' + S(c) }, 100 - R(c));
      let emptyDone = false;
      for (let j = 0; j < 8; j++) {
        const to = 't' + j;
        if (to === id) continue;
        const tp = s.piles[to];
        if (!tp.length) {
          if (emptyDone || (id[0] === 't' && i === 0)) continue;
          emptyDone = true;
          add({ from: id, i, to }, id[0] === 'c' ? 25 : 18);
        } else {
          // Moving a card that already sits on a fitting card only shuffles things around.
          const settled = id[0] === 't' && i > 0 && fits(p[i - 1], c);
          add({ from: id, i, to }, settled ? 4 : (id[0] === 'c' ? 60 : 50 + (i === 0 ? 10 : 0)));
        }
      }
      if (top && id[0] === 't') {
        for (let k = 0; k < 4; k++) if (!s.piles['c' + k].length) { add({ from: id, i, to: 'c' + k }, 8); break; }
      }
    }
    out.sort((a, b) => b.score - a.score);
    return out.filter(x => x.score > 4).map(x => x.m);
  }
  const anyMove = s => hints(s).length > 0;

  // Once the rest can go straight up, offer to finish.
  function finish(s) {
    const t = CG.clone(s), path = [];
    for (let guard = 0; guard < 60; guard++) {
      if (won(t)) return path;
      let m = null;
      for (const id of ['c0', 'c1', 'c2', 'c3', 't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']) {
        const p = t.piles[id]; if (!p.length) continue;
        const c = TOP(p), mm = { from: id, i: p.length - 1, to: 'f' + S(c) };
        if (legal(t, mm)) { m = mm; break; }
      }
      if (!m) return null;
      apply(t, m); path.push(m);
    }
    return null;
  }

  // Best-first search over positions, for hints. Safe cards go up to the foundations on their own inside the search.
  function solve(s0, limit) {
    const IDS = ['c0', 'c1', 'c2', 'c3', 't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7'];
    const cp = p => { const o = {}; for (const k in p) o[k] = p[k].slice(); return o; };
    const key = p => {
      const cols = []; for (let i = 0; i < 8; i++) cols.push(p['t' + i].join(','));
      const cells = []; for (let i = 0; i < 4; i++) cells.push(TOP(p['c' + i]));
      return cols.sort().join('|') + '#' + cells.sort((a, b) => a - b).join(',') + '#' + p.f0.length + p.f1.length + p.f2.length + p.f3.length;
    };
    function autoSafe(p, ms) {
      const st = { piles: p };
      for (let again = true; again;) {
        again = false;
        for (const id of IDS) {
          const a = p[id]; if (!a.length) continue;
          const c = TOP(a), r = R(c), red = RED(c);
          if (p['f' + S(c)].length !== r - 1) continue;
          const o1 = red ? p.f0.length : p.f1.length, o2 = red ? p.f3.length : p.f2.length;
          if (r <= 2 || (o1 >= r - 1 && o2 >= r - 1)) { const m = { from: id, i: a.length - 1, to: 'f' + S(c) }; apply(st, m); ms.push(m); again = true; }
        }
      }
    }
    function h(p) {
      let found = 0, blocked = 0, cells = 0, empty = 0;
      for (let i = 0; i < 4; i++) { found += p['f' + i].length; if (p['c' + i].length) cells++; }
      for (let i = 0; i < 8; i++) {
        const a = p['t' + i];
        if (!a.length) { empty++; continue; }
        let lo = 99;
        for (let k = 0; k < a.length; k++) { const r = R(a[k]); if (r > lo) blocked++; else lo = r; }
      }
      return (52 - found) * 3 + blocked * 2 + cells - empty * 2;
    }
    function gen(p) {
      const st = { piles: p }, out = [];
      for (const id of IDS) {
        const a = p[id]; if (!a.length) continue;
        let k = a.length - 1;
        if (id[0] === 't') while (k > 0 && fits(a[k - 1], a[k])) k--;
        for (let i = k; i < a.length; i++) {
          const top = i === a.length - 1, c = a[i];
          if (top) { const m = { from: id, i, to: 'f' + S(c) }; if (legal(st, m)) out.push(m); }
          let emptyDone = false;
          for (let j = 0; j < 8; j++) {
            const to = 't' + j; if (to === id) continue;
            if (!p[to].length) { if (emptyDone || (id[0] === 't' && i === 0)) continue; emptyDone = true; }
            const m = { from: id, i, to }; if (legal(st, m)) out.push(m);
          }
          if (top && id[0] === 't') for (let q = 0; q < 4; q++) if (!p['c' + q].length) { out.push({ from: id, i, to: 'c' + q }); break; }
        }
      }
      return out;
    }
    const heap = [];
    const push = n => { heap.push(n); let i = heap.length - 1; while (i) { const j = (i - 1) >> 1; if (heap[j].f <= n.f) break; heap[i] = heap[j]; i = j; } heap[i] = n; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l].f < (m === i ? last.f : heap[m].f)) m = l; if (r < heap.length && heap[r].f < (m === i ? last.f : heap[m].f)) m = r; if (m === i) break; heap[i] = heap[m]; i = m; } heap[i] = last; } return top; };
    const p0 = cp(s0.piles), ms0 = []; autoSafe(p0, ms0);
    const seen = new Set([key(p0)]);
    push({ p: p0, g: 0, f: h(p0), parent: null, ms: ms0 });
    let expanded = 0;
    while (heap.length && expanded < limit) {
      const n = pop(); expanded++;
      if (won({ piles: n.p })) {
        const chain = []; for (let x = n; x; x = x.parent) chain.push(x.ms);
        return { status: 'solved', path: [].concat(...chain.reverse()) };
      }
      for (const m of gen(n.p)) {
        const p = cp(n.p), ms = [m]; apply({ piles: p }, m); autoSafe(p, ms);
        const k = key(p); if (seen.has(k)) continue; seen.add(k);
        push({ p, g: n.g + 1, f: (n.g + 1) * 0.4 + h(p), parent: n, ms });
      }
    }
    return { status: 'unknown' };
  }

  function measure(W, H) {
    const pad = Math.max(6, Math.min(14, W * 0.02)), gap = Math.max(3, Math.min(10, W * 0.012));
    const cw = Math.floor(Math.min((W - 2 * pad - 7 * gap) / 8, (H - 2 * pad - 2 * gap) / (1.4 * 3.6), 104));
    const ch = Math.round(cw * 1.4), ox = Math.round((W - (8 * cw + 7 * gap)) / 2);
    const colX = i => ox + i * (cw + gap), tabY = pad + ch + Math.max(10, gap * 2);
    const piles = {};
    for (let i = 0; i < 4; i++) piles['c' + i] = { x: colX(i), y: pad, slot: true, cls: 'ghost' };
    for (let k = 0; k < 4; k++) { const s = FOUND_COL[k]; piles['f' + s] = { x: colX(4 + k), y: pad, slot: true, cls: 'fs' + s }; }
    for (let i = 0; i < 8; i++) piles['t' + i] = { x: colX(i), y: tabY, slot: true, fan: true };
    return { W, H, pad, gap, cw, ch, tabY, piles };
  }
  function layout(s, g) {
    const out = {};
    for (let i = 0; i < 4; i++) { const a = g.piles['c' + i]; CG.stack(out, s.piles['c' + i], a.x, a.y, 'c' + i, 100 + i); }
    for (let i = 0; i < 4; i++) { const a = g.piles['f' + i]; CG.stack(out, s.piles['f' + i], a.x, a.y, 'f' + i, 200); }
    for (let i = 0; i < 8; i++) {
      const a = g.piles['t' + i];
      CG.fan(out, s.piles['t' + i], 0, a.x, a.y, g.H - g.pad - a.y - g.ch, g.ch, 't' + i, 1000 + i * 60);
    }
    return out;
  }

  (root.CGRules = root.CGRules || {}).freecell = {
    id: 'freecell', title: 'FreeCell', deckSize: 52,
    rules: 'Every card is dealt face up. Build each suit up from ace to king on the foundations at the top right. In the columns, stack cards down in alternating colours. The four cells at the top left each hold one card while you work. You can move a run of cards when there are enough free cells and empty columns to shuffle it across. Tap a card to pick it up, then tap where it goes. You can also drag it.',
    dealNote: () => 'Almost every deal can be won.',
    stuckText: 'Nothing left can be moved.',
    deal, measure, layout, canGrab, fix, legal, apply, won, hints, anyMove, finish,
    solve: s => solve(s, 6000), _solve: solve
  };
})(typeof window !== 'undefined' ? window : globalThis);
