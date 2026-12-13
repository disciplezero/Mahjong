/* Sudoku: makes puzzles with exactly one answer, graded by the ways a person would solve them. */
(function (root) {
  'use strict';
  const ROW = i => (i / 9) | 0, COL = i => i % 9, BOX = i => ((ROW(i) / 3) | 0) * 3 + ((COL(i) / 3) | 0);
  const UNITS = [];
  for (let r = 0; r < 9; r++) { const u = []; for (let c = 0; c < 9; c++) u.push(r * 9 + c); UNITS.push(u); }
  for (let c = 0; c < 9; c++) { const u = []; for (let r = 0; r < 9; r++) u.push(r * 9 + c); UNITS.push(u); }
  for (let b = 0; b < 9; b++) { const u = []; for (let k = 0; k < 9; k++) u.push((((b / 3) | 0) * 3 + ((k / 3) | 0)) * 9 + (b % 3) * 3 + (k % 3)); UNITS.push(u); }
  const PEERS = [];
  for (let i = 0; i < 81; i++) {
    const s = new Set();
    for (const u of UNITS) if (u.indexOf(i) >= 0) for (const j of u) if (j !== i) s.add(j);
    PEERS.push(Array.from(s));
  }
  const ALL = 0x3fe; // bits 1..9
  const BITS = [];
  for (let m = 0; m < 1024; m++) { let n = 0; for (let x = m; x; x &= x - 1) n++; BITS.push(n); }
  const digitsOf = m => { const a = []; for (let d = 1; d <= 9; d++) if (m & (1 << d)) a.push(d); return a; };

  function shuffle(a, rnd) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // Count answers, stopping at `limit`. Fills `out` with the first answer found.
  function solve(grid, limit, rnd, out) {
    const g = Array.from(grid);
    const rm = new Array(9).fill(0), cm = new Array(9).fill(0), bm = new Array(9).fill(0);
    for (let i = 0; i < 81; i++) if (g[i]) {
      const b = 1 << g[i];
      if ((rm[ROW(i)] | cm[COL(i)] | bm[BOX(i)]) & b) return 0;
      rm[ROW(i)] |= b; cm[COL(i)] |= b; bm[BOX(i)] |= b;
    }
    let count = 0;
    (function go() {
      let best = -1, bestM = 0, bestN = 10;
      for (let i = 0; i < 81; i++) if (!g[i]) {
        const m = ALL & ~(rm[ROW(i)] | cm[COL(i)] | bm[BOX(i)]);
        const n = BITS[m];
        if (n < bestN) { best = i; bestM = m; bestN = n; if (n <= 1) break; }
      }
      if (best < 0) { count++; if (out && count === 1) for (let i = 0; i < 81; i++) out[i] = g[i]; return; }
      if (!bestN) return;
      const ds = digitsOf(bestM);
      if (rnd) shuffle(ds, rnd);
      const r = ROW(best), c = COL(best), x = BOX(best);
      for (const d of ds) {
        const b = 1 << d;
        g[best] = d; rm[r] |= b; cm[c] |= b; bm[x] |= b;
        go();
        g[best] = 0; rm[r] &= ~b; cm[c] &= ~b; bm[x] &= ~b;
        if (count >= limit) return;
      }
    })();
    return count;
  }

  // Solve the way a person would. Returns the hardest step needed:
  // 1 hidden single, 2 naked single, 3 pairs and pointing, 4 triples and x-wing, 9 could not finish.
  function grade(grid) {
    const v = Array.from(grid), cand = new Array(81).fill(0);
    for (let i = 0; i < 81; i++) if (!v[i]) { let m = ALL; for (const p of PEERS[i]) if (v[p]) m &= ~(1 << v[p]); cand[i] = m; }
    let left = v.filter(x => !x).length, hardest = 0;
    const place = (i, d) => { v[i] = d; cand[i] = 0; left--; for (const p of PEERS[i]) cand[p] &= ~(1 << d); };
    const unitOf = (u, d) => u.filter(i => !v[i] && (cand[i] & (1 << d)));

    function hiddenSingle() {
      // Boxes first, the way most people look.
      for (let k = 0; k < 27; k++) {
        const u = UNITS[(k + 18) % 27];
        for (let d = 1; d <= 9; d++) {
          if (u.some(i => v[i] === d)) continue;
          const at = unitOf(u, d);
          if (at.length === 1) { place(at[0], d); return true; }
        }
      }
      return false;
    }
    function nakedSingle() {
      for (let i = 0; i < 81; i++) if (!v[i] && BITS[cand[i]] === 1) { place(i, digitsOf(cand[i])[0]); return true; }
      return false;
    }
    function subsets(size) {
      let changed = false;
      for (const u of UNITS) {
        const open = u.filter(i => !v[i]);
        if (open.length <= size) continue;
        // naked: `size` cells sharing `size` digits
        const pick = (start, chosen, mask) => {
          if (chosen.length === size) {
            if (BITS[mask] !== size) return;
            for (const i of open) if (chosen.indexOf(i) < 0 && (cand[i] & mask)) { cand[i] &= ~mask; changed = true; }
            return;
          }
          for (let k = start; k < open.length; k++) {
            const m = mask | cand[open[k]];
            if (BITS[m] > size) continue;
            chosen.push(open[k]); pick(k + 1, chosen, m); chosen.pop();
          }
        };
        pick(0, [], 0);
        // hidden: `size` digits that only fit in the same `size` cells
        const ds = []; for (let d = 1; d <= 9; d++) if (!u.some(i => v[i] === d)) ds.push(d);
        const pickD = (start, chosen, cells) => {
          if (chosen.length === size) {
            if (cells.size !== size) return;
            let keep = 0; for (const d of chosen) keep |= 1 << d;
            for (const i of cells) if (cand[i] & ~keep) { cand[i] &= keep; changed = true; }
            return;
          }
          for (let k = start; k < ds.length; k++) {
            const at = unitOf(u, ds[k]);
            if (at.length < 2 || at.length > size) continue;
            const s = new Set(cells); at.forEach(i => s.add(i));
            if (s.size > size) continue;
            chosen.push(ds[k]); pickD(k + 1, chosen, s); chosen.pop();
          }
        };
        pickD(0, [], new Set());
      }
      return changed;
    }
    function pointing() {
      let changed = false;
      for (let b = 18; b < 27; b++) for (let d = 1; d <= 9; d++) {
        const at = unitOf(UNITS[b], d);
        if (at.length < 2) continue;
        const rs = new Set(at.map(ROW)), cs = new Set(at.map(COL));
        const line = rs.size === 1 ? UNITS[ROW(at[0])] : cs.size === 1 ? UNITS[9 + COL(at[0])] : null;
        if (line) for (const i of line) if (BOX(i) !== b - 18 && !v[i] && (cand[i] & (1 << d))) { cand[i] &= ~(1 << d); changed = true; }
      }
      for (let l = 0; l < 18; l++) for (let d = 1; d <= 9; d++) {
        const at = unitOf(UNITS[l], d);
        if (at.length < 2) continue;
        const bs = new Set(at.map(BOX));
        if (bs.size !== 1) continue;
        for (const i of UNITS[18 + BOX(at[0])]) if (UNITS[l].indexOf(i) < 0 && !v[i] && (cand[i] & (1 << d))) { cand[i] &= ~(1 << d); changed = true; }
      }
      return changed;
    }
    function xwing() {
      let changed = false;
      for (const rows of [true, false]) for (let d = 1; d <= 9; d++) {
        const lines = [];
        for (let l = 0; l < 9; l++) {
          const at = unitOf(UNITS[(rows ? 0 : 9) + l], d);
          if (at.length === 2) lines.push({ l, at: at.map(rows ? COL : ROW) });
        }
        for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
          const A = lines[a], B = lines[b];
          if (A.at[0] !== B.at[0] || A.at[1] !== B.at[1]) continue;
          for (const x of A.at) for (const i of UNITS[(rows ? 9 : 0) + x]) {
            const ln = rows ? ROW(i) : COL(i);
            if (ln !== A.l && ln !== B.l && !v[i] && (cand[i] & (1 << d))) { cand[i] &= ~(1 << d); changed = true; }
          }
        }
      }
      return changed;
    }

    while (left) {
      if (cand.some((m, i) => !v[i] && !m)) return 9;
      if (hiddenSingle()) { hardest = Math.max(hardest, 1); continue; }
      if (nakedSingle()) { hardest = Math.max(hardest, 2); continue; }
      if (pointing() || subsets(2)) { hardest = Math.max(hardest, 3); continue; }
      if (subsets(3) || xwing()) { hardest = Math.max(hardest, 4); continue; }
      return 9;
    }
    return hardest;
  }

  const LEVELS = [
    { key: 'easy', name: 'Easy', blurb: 'Gentle start', clues: 38, maxStep: 1 },
    { key: 'medium', name: 'Medium', blurb: 'A little thinking', clues: 28, maxStep: 2 },
    { key: 'hard', name: 'Hard', blurb: 'Needs pencil marks', clues: 24, maxStep: 3, wantStep: 3 },
    { key: 'expert', name: 'Expert', blurb: 'For the patient', clues: 17, maxStep: 4, wantStep: 4 }
  ];

  // One try: a full grid, then take numbers away in mirrored pairs while the puzzle keeps one answer and stays at this level.
  function attempt(lv, rnd) {
    const sol = new Array(81).fill(0);
    solve(new Array(81).fill(0), 1, rnd, sol);
    const g = sol.slice();
    let clues = 81;
    const order = shuffle(Array.from({ length: 41 }, (_, k) => k), rnd);
    for (const i of order) {
      if (clues <= lv.clues) break;
      const j = 80 - i, pair = i === j ? [i] : [i, j];
      if (clues - pair.length < lv.clues) continue;
      const keep = pair.map(k => g[k]);
      pair.forEach(k => { g[k] = 0; });
      if (solve(g, 2) !== 1 || grade(g) > lv.maxStep) { pair.forEach((k, n) => { g[k] = keep[n]; }); continue; }
      clues -= pair.length;
    }
    return { puzzle: g, solution: sol, clues, step: grade(g) };
  }

  function generate(levelKey, rnd) {
    rnd = rnd || Math.random;
    const lv = LEVELS.find(l => l.key === levelKey) || LEVELS[0];
    const t0 = Date.now();
    let best = null;
    for (let n = 0; n < 2000; n++) {
      const p = attempt(lv, rnd);
      const score = (lv.wantStep ? Math.min(p.step, lv.wantStep) * 100 : 0) - p.clues;
      if (!best || score > best.score) best = Object.assign(p, { score });
      if (lv.wantStep ? p.step >= lv.wantStep : p.clues <= lv.clues + 2) break;
      if (Date.now() - t0 > 2000) break;
    }
    return { level: lv.key, puzzle: best.puzzle.join(''), solution: best.solution.join(''), clues: best.clues, step: best.step };
  }

  const api = { LEVELS, UNITS, PEERS, ROW, COL, BOX, solve, grade, generate };
  root.Sudoku = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
