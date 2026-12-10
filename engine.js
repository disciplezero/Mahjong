/* Mahjong solitaire engine: layouts, free-tile rules, solvable deals, hints. No DOM. */
(function (root) {
  'use strict';

  // Positions are [x, y, z] in half-tile units. A tile covers 2x2 units.
  function rect(out, x0, x1, y0, y1, z) {
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) out.push([x, y, z]);
  }
  function build(fn) { const o = []; fn(o); return o; }

  const LAYOUTS = [
    {
      id: 'pyramid', name: 'Pyramid', level: 'Easy', friendly: [12, 24],
      pos: build(o => {
        rect(o, 0, 14, 0, 8, 0); rect(o, 2, 12, 2, 6, 1); rect(o, 4, 10, 4, 4, 2); rect(o, 6, 8, 4, 4, 3);
      })
    },
    {
      id: 'fortress', name: 'Fortress', level: 'Medium', friendly: [8, 16],
      pos: build(o => {
        rect(o, 0, 14, 0, 12, 0);
        rect(o, 0, 2, 0, 2, 1); rect(o, 12, 14, 0, 2, 1); rect(o, 0, 2, 10, 12, 1); rect(o, 12, 14, 10, 12, 1);
        rect(o, 4, 10, 4, 8, 1);
        o.push([1, 1, 2], [13, 1, 2], [1, 11, 2], [13, 11, 2]);
        rect(o, 5, 9, 5, 7, 2); rect(o, 6, 8, 6, 6, 3);
      })
    },
    {
      id: 'tower', name: 'Tower', level: 'Hard',
      pos: build(o => {
        rect(o, 0, 14, 0, 16, 0); rect(o, 2, 12, 2, 14, 1); rect(o, 4, 10, 4, 12, 2);
        rect(o, 6, 8, 6, 10, 3); rect(o, 6, 8, 7, 9, 4);
      })
    },
    {
      id: 'turtle', name: 'Turtle', level: 'Classic',
      pos: build(o => {
        rect(o, 2, 24, 0, 0, 0); rect(o, 6, 20, 2, 2, 0); rect(o, 4, 22, 4, 4, 0);
        rect(o, 2, 24, 6, 8, 0); rect(o, 4, 22, 10, 10, 0); rect(o, 6, 20, 12, 12, 0);
        rect(o, 2, 24, 14, 14, 0);
        o.push([0, 7, 0], [26, 7, 0], [28, 7, 0]);
        rect(o, 8, 18, 2, 12, 1); rect(o, 10, 16, 4, 10, 2); rect(o, 12, 14, 6, 8, 3);
        o.push([13, 7, 4]);
      })
    }
  ];

  // 36 kinds, 4 tiles each. Flowers (F) and seasons (X) have four different faces that match each other.
  const KINDS = [];
  for (const s of ['p', 's', 'm']) for (let n = 1; n <= 9; n++) KINDS.push(s + n);
  KINDS.push('wE', 'wS', 'wW', 'wN', 'jR', 'jG', 'jW', 'F', 'X');

  function geometry(layout) {
    if (layout._geo) return layout._geo;
    const pos = layout.pos, n = pos.length;
    const above = [], left = [], right = [];
    for (let i = 0; i < n; i++) {
      above.push([]); left.push([]); right.push([]);
      const [xi, yi, zi] = pos[i];
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const [xj, yj, zj] = pos[j];
        const ox = Math.abs(xi - xj) < 2, oy = Math.abs(yi - yj) < 2;
        if (zj > zi && ox && oy) above[i].push(j);
        if (zj === zi && oy) {
          if (xj === xi - 2) left[i].push(j);
          if (xj === xi + 2) right[i].push(j);
        }
      }
    }
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, maxZ = 0;
    for (const [x, y, z] of pos) {
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + 2); maxY = Math.max(maxY, y + 2); maxZ = Math.max(maxZ, z);
    }
    layout._geo = { n, pos, above, left, right, minX, minY, maxX, maxY, maxZ };
    return layout._geo;
  }

  function isFree(geo, present, i) {
    if (!present[i]) return false;
    for (const j of geo.above[i]) if (present[j]) return false;
    let l = false, r = false;
    for (const j of geo.left[i]) if (present[j]) { l = true; break; }
    if (!l) return true;
    for (const j of geo.right[i]) if (present[j]) { r = true; break; }
    return !r;
  }

  function freeList(geo, present) {
    const out = [];
    for (let i = 0; i < geo.n; i++) if (isFree(geo, present, i)) out.push(i);
    return out;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // Simulate removing the present tiles two free ones at a time. Any order that empties the board
  // proves the deal can be solved once matching faces are given to each removed pair.
  function removalOrder(geo, present0, rng) {
    const present = present0.slice();
    let left = present.reduce((a, b) => a + (b ? 1 : 0), 0);
    const pairs = [];
    while (left > 0) {
      const free = freeList(geo, present);
      if (free.length < 2) return null;
      // Favour higher tiles a little: it keeps tall stacks from ending up as a lone column.
      const weights = free.map(i => 1 + geo.pos[i][2] * 0.8);
      const pick = (exclude) => {
        let total = 0;
        for (let k = 0; k < free.length; k++) if (free[k] !== exclude) total += weights[k];
        let r = rng() * total;
        for (let k = 0; k < free.length; k++) {
          if (free[k] === exclude) continue;
          r -= weights[k];
          if (r <= 0) return free[k];
        }
        for (let k = free.length - 1; k >= 0; k--) if (free[k] !== exclude) return free[k];
        return -1;
      };
      const a = pick(-1), b = pick(a);
      present[a] = false; present[b] = false; left -= 2;
      pairs.push([a, b]);
    }
    return pairs;
  }

  function findOrder(geo, present, rng, tries) {
    for (let t = 0; t < (tries || 400); t++) {
      const o = removalOrder(geo, present, rng);
      if (o) return o;
    }
    return null;
  }

  // Returns tiles: array of {kind, face}, one per layout position.
  function makeDeal(layout, rng) {
    rng = rng || Math.random;
    const geo = geometry(layout);
    const present = new Array(geo.n).fill(true);
    const order = findOrder(geo, present, rng, 2000);
    if (!order) throw new Error('could not build a deal');
    const nPairs = order.length;
    const kinds = shuffle(KINDS.slice(), rng);
    const pairKinds = [];
    let k = 0;
    while (pairKinds.length < nPairs) {
      const kind = kinds[k % kinds.length]; k++;
      pairKinds.push(kind);
      if (pairKinds.length < nPairs) pairKinds.push(kind);
    }
    shuffle(pairKinds, rng);
    const groupFaces = { F: shuffle(['F1', 'F2', 'F3', 'F4'], rng), X: shuffle(['X1', 'X2', 'X3', 'X4'], rng) };
    const tiles = new Array(geo.n);
    order.forEach(([a, b], idx) => {
      const kind = pairKinds[idx];
      let fa = kind, fb = kind;
      if (groupFaces[kind]) {
        const g = groupFaces[kind];
        if (g.length < 2) groupFaces[kind] = g.concat(shuffle(['1', '2', '3', '4'].map(n => kind + n), rng));
        fa = groupFaces[kind].shift(); fb = groupFaces[kind].shift();
      }
      tiles[a] = { kind, face: fa };
      tiles[b] = { kind, face: fb };
    });
    return tiles;
  }

  // How often random play clears this deal: a rough measure of how forgiving it is.
  function forgiveness(layout, tiles, rng, plays) {
    const geo = geometry(layout);
    let wins = 0;
    for (let k = 0; k < plays; k++) {
      const present = new Array(geo.n).fill(true);
      let left = geo.n;
      while (left) {
        const m = findMatches(layout, tiles, present);
        if (!m.length) break;
        const [a, b] = m[Math.floor(rng() * m.length)];
        present[a] = false; present[b] = false; left -= 2;
      }
      if (!left) wins++;
    }
    return wins / plays;
  }

  // Easier levels pick the most forgiving of a few deals, so a wrong pair is less likely to trap you.
  function makeFriendlyDeal(layout, rng, candidates, plays) {
    rng = rng || Math.random;
    let best = null, bestScore = -1;
    for (let c = 0; c < candidates; c++) {
      const t = makeDeal(layout, rng);
      const s = forgiveness(layout, t, rng, plays);
      if (s > bestScore) { best = t; bestScore = s; }
      if (s === 1) break;
    }
    return best;
  }

  // Deal the tiles that are still on the board into new places so the rest can be cleared.
  function reshuffle(layout, tiles, present, rng) {
    rng = rng || Math.random;
    const geo = geometry(layout);
    const order = findOrder(geo, present, rng, 2000);
    if (!order) return null;
    const byKind = {};
    for (let i = 0; i < geo.n; i++) if (present[i]) (byKind[tiles[i].kind] = byKind[tiles[i].kind] || []).push(tiles[i]);
    const pairs = [];
    for (const kind in byKind) {
      const list = shuffle(byKind[kind], rng);
      if (list.length % 2) return null;
      for (let i = 0; i < list.length; i += 2) pairs.push([list[i], list[i + 1]]);
    }
    if (pairs.length !== order.length) return null;
    shuffle(pairs, rng);
    const next = tiles.slice();
    order.forEach(([a, b], idx) => { next[a] = pairs[idx][0]; next[b] = pairs[idx][1]; });
    return next;
  }

  function findMatches(layout, tiles, present) {
    const geo = geometry(layout);
    const free = freeList(geo, present);
    const byKind = {};
    for (const i of free) (byKind[tiles[i].kind] = byKind[tiles[i].kind] || []).push(i);
    const pairs = [];
    for (const kind in byKind) {
      const l = byKind[kind];
      for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) pairs.push([l[a], l[b]]);
    }
    return pairs;
  }

  // Order hint pairs so the most useful comes first: pairs that open up the most tiles,
  // then pairs that use all of a kind's free tiles.
  function rankHints(layout, tiles, present, pairs) {
    const geo = geometry(layout);
    const before = freeList(geo, present).length;
    return pairs.map(p => {
      const next = present.slice(); next[p[0]] = false; next[p[1]] = false;
      const opened = freeList(geo, next).length - (before - 2);
      const z = geo.pos[p[0]][2] + geo.pos[p[1]][2];
      return { p, score: opened * 3 + z };
    }).sort((a, b) => b.score - a.score).map(o => o.p);
  }

  // Look for a way to clear the board from here. Returns
  // { status: 'solved', path } | { status: 'stuck' } (no way exists) | { status: 'unknown' } (ran out of time).
  function solve(layout, tiles, present0, budget) {
    budget = budget || 40000;
    const geo = geometry(layout), n = geo.n;
    const present = present0.slice();
    const remain = {};
    let left = 0;
    for (let i = 0; i < n; i++) if (present[i]) { left++; remain[tiles[i].kind] = (remain[tiles[i].kind] || 0) + 1; }
    const seen = new Set(), path = [];
    let nodes = 0;
    const BUDGET = {};
    const key = () => {
      let s = '';
      for (let i = 0; i < n; i += 15) {
        let v = 0;
        for (let j = 0; j < 15 && i + j < n; j++) if (present[i + j]) v |= 1 << j;
        s += String.fromCharCode(v);
      }
      return s;
    };
    const opened = (a, b) => {
      let c = 0;
      present[a] = false; present[b] = false;
      for (const i of geo.above[a].concat(geo.left[a], geo.right[a], geo.above[b], geo.left[b], geo.right[b])) if (present[i] && isFree(geo, present, i)) c++;
      present[a] = true; present[b] = true;
      return c;
    };
    function moves() {
      const byKind = {};
      for (let i = 0; i < n; i++) if (isFree(geo, present, i)) (byKind[tiles[i].kind] = byKind[tiles[i].kind] || []).push(i);
      const out = [];
      for (const kind in byKind) {
        const l = byKind[kind];
        if (l.length < 2) continue;
        if (l.length === remain[kind]) return [[l[0], l[1]]]; // all of this kind are free: always safe
        for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) out.push([l[a], l[b]]);
      }
      return out.map(p => ({ p, s: opened(p[0], p[1]) * 4 + geo.pos[p[0]][2] + geo.pos[p[1]][2] }))
        .sort((x, y) => y.s - x.s).map(o => o.p);
    }
    function dfs() {
      if (left === 0) return true;
      if (++nodes > budget) throw BUDGET;
      const k = key();
      if (seen.has(k)) return false;
      for (const [a, b] of moves()) {
        const kind = tiles[a].kind;
        present[a] = false; present[b] = false; left -= 2; remain[kind] -= 2; path.push([a, b]);
        if (dfs()) return true;
        present[a] = true; present[b] = true; left += 2; remain[kind] += 2; path.pop();
      }
      seen.add(k);
      return false;
    }
    try {
      return dfs() ? { status: 'solved', path } : { status: 'stuck' };
    } catch (e) {
      if (e === BUDGET) return { status: 'unknown' };
      throw e;
    }
  }

  const api = { solve, forgiveness, makeFriendlyDeal, LAYOUTS, KINDS, geometry, isFree, freeList, removalOrder, findOrder, makeDeal, reshuffle, findMatches, rankHints, mulberry32, shuffle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MJ = api;
})(typeof self !== 'undefined' ? self : this);
