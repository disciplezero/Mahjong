/* Sparkle Sort: the rules, with nothing about how they look. Runs in the page and in node.
   Works on two lists the size of the picture: cells[i] is the color square i needs, board[i] the
   color of the gem on it, or -1 when it's empty. The tray is a list of gem colors, kept in groups. */
(function (root) {
  'use strict';
  const slots = n => n <= 20 ? 24 : n <= 26 ? 36 : 48;   // the tray: two, three or four rows of twelve
  const SAME = 78;         // colors closer than this are one color here, so every gem can be told apart
  const APART = 125;       // a background split in two gets shades at least this far apart
  const MOST = .485;       // no color may cover more of the picture than this: past half, some gems of it would have to start at home

  // ---------- colors ----------
  const rgb = h => { const v = parseInt(h.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  const hexOf = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  // a lighter (t above 0) or darker (below) shade; darker ones get richer too, so pale colors don't turn gray
  function toward(h, t) {
    const c = rgb(h);
    if (t >= 0) return hexOf(c.map(v => v + (255 - v) * t));
    const m = Math.max(...c) * (1 + t);
    return hexOf(c.map(v => Math.max(0, m - (m - v * (1 + t)) * (1 - 2.2 * t))));
  }
  function dist(a, b) {
    const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b), rm = (r1 + r2) / 2;
    return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
  }

  // ---------- the picture ----------
  // Colors too alike to tell apart on a small gem are merged. A background that then covers about
  // half the picture or more is split into two clear shades, so that every gem can start misplaced.
  const cache = {};
  function grid(id, n) {
    const key = id + ':' + n;
    if (cache[key]) return cache[key];
    const g = root.GemArt.grid(id, n), N = n * n;
    const pal = g.palette.map((p, k) => ({ hex: p.hex, count: p.count, into: k }));
    const top = k => { while (pal[k].into !== k) k = pal[k].into; return k; };
    for (;;) {
      let best = null, bd = SAME;
      for (let a = 0; a < pal.length; a++) for (let b = a + 1; b < pal.length; b++) {
        if (top(a) !== a || top(b) !== b) continue;
        const d = dist(pal[a].hex, pal[b].hex);
        if (d < bd) { bd = d; best = [a, b]; }
      }
      if (!best) break;
      const [a, b] = pal[best[0]].count >= pal[best[1]].count ? best : [best[1], best[0]];
      pal[b].into = a; pal[a].count += pal[b].count;
    }
    const keep = pal.map((p, k) => k).filter(k => top(k) === k);
    const cells = Uint8Array.from(g.cells, k => keep.indexOf(top(k)));
    const palette = keep.map(k => ({ hex: pal[k].hex, count: pal[k].count }));
    const big = palette.reduce((m, p, k) => p.count > palette[m].count ? k : m, 0);
    if (palette[big].count > N * MOST) split(g, cells, palette, big, n);
    return (cache[key] = { n, cells, palette });
  }

  function split(g, cells, palette, k, n) {
    const mine = [], parts = {};
    for (let i = 0; i < cells.length; i++) if (cells[i] === k) { mine.push(i); (parts[g.cells[i]] = parts[g.cells[i]] || []).push(i); }
    // the picture's own two background shades if they share it fairly evenly, else the outside against the middle
    const own = Object.values(parts).sort((a, b) => b.length - a.length);
    let out;
    if (own[1] && own[0].length <= cells.length * MOST && own[1].length > mine.length * .25) out = own[1];
    else {
      const far = i => Math.hypot(i % n + .5 - n / 2, Math.floor(i / n) + .5 - n / 2);
      out = mine.slice().sort((a, b) => far(b) - far(a)).slice(0, Math.round(mine.length / 2));
      const edge = far(out[out.length - 1]);
      out = mine.filter(i => far(i) >= edge - .01);
    }
    // smallest nudge, one shade lighter and the other darker, that sets them apart from each other and the rest
    const a = palette[k].hex, others = palette.filter((p, j) => j !== k).map(p => p.hex);
    let best = null, least = Infinity;
    for (let s = -.6; s <= .601; s += .05) for (let t = -.6; t <= .601; t += .05) {
      const h1 = toward(a, s), h2 = toward(a, t), cost = s * s + t * t;
      if (cost >= least || dist(h1, h2) < APART || others.some(o => dist(o, h1) < SAME || dist(o, h2) < SAME)) continue;
      least = cost; best = [h1, h2];
    }
    if (!best) throw new Error('no two shades for picture ' + n);
    palette[k].hex = best[0]; palette.push({ hex: best[1], count: out.length });
    palette[k].count -= out.length;
    for (const i of out) cells[i] = palette.length - 1;
  }

  // ---------- dealing ----------
  // Every gem starts on a square of another color. Swapping gems about at random, and favoring swaps
  // that put like beside like, leaves them in loose patches.
  function deal(D, rnd) {
    rnd = rnd || Math.random;
    const { n, cells, palette } = D, N = n * n, pick = m => Math.floor(rnd() * m);
    const order = Array.from(cells, (k, i) => i);
    for (let i = N - 1; i > 0; i--) { const j = pick(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    order.sort((a, b) => cells[a] - cells[b]);
    // squares in color order, each given the gem from one biggest-color's length further on: never its own
    const shift = palette.reduce((m, p) => Math.max(m, p.count), 0), b = new Int16Array(N);
    order.forEach((i, j) => { b[i] = cells[order[(j + shift) % N]]; });
    const like = (i, k, not) => {
      const c = i % n, w = t => t !== not && b[t] === k ? 1 : 0;
      return (c > 0 ? w(i - 1) : 0) + (c < n - 1 ? w(i + 1) : 0) + (i >= n ? w(i - n) : 0) + (i < N - n ? w(i + n) : 0);
    };
    const STEPS = N * DEAL.steps;
    for (let q = 0; q < STEPS; q++) {
      const i = pick(N), j = pick(N), p = b[i], r = b[j];
      if (p === r || cells[i] === r || cells[j] === p) continue;
      const gain = like(i, r, j) + like(j, p, i) - like(i, p, j) - like(j, r, i);
      const heat = DEAL.hot + (DEAL.cool - DEAL.hot) * q / STEPS;
      if (gain >= 0 || rnd() < Math.exp(gain / heat)) { b[i] = r; b[j] = p; }
    }
    return b;
  }
  const DEAL = { steps: 40, hot: .7, cool: .2 }   // swaps per square, and how choosy they are at the start and end;

  // ---------- groups ----------
  // Squares reached from i, nearest first, stepping up, down and sideways over squares that pass.
  function spread(n, i, pass) {
    const seen = new Uint8Array(n * n), list = [i];
    seen[i] = 1;
    for (let q = 0; q < list.length; q++) {
      const j = list[q], c = j % n;
      for (const [ok, t] of [[c > 0, j - 1], [c < n - 1, j + 1], [j >= n, j - n], [j < n * n - n, j + n]]) {
        if (ok && !seen[t] && pass(t)) { seen[t] = 1; list.push(t); }
      }
    }
    return list;
  }
  // The misplaced gems of one color that touch, starting from the one on square i.
  function group(D, b, i) {
    const k = b[i];
    if (k < 0 || k === D.cells[i]) return [];
    return spread(D.n, i, t => b[t] === k && D.cells[t] !== k);
  }
  // The empty squares that one tap on square i can fill: its patch of color, past gems already home in it.
  function room(D, b, i) {
    const k = D.cells[i];
    if (b[i] >= 0) return [];
    return spread(D.n, i, t => D.cells[t] === k && (b[t] < 0 || b[t] === k)).filter(t => b[t] < 0);
  }

  // ---------- a good next move ----------
  // Returns { from: 'tray' or a square, k, to: a square or 'tray', size }, or null when all is sorted.
  // Setting down is preferred when it's worth it; lifting looks for the squares it would free that
  // most gems could then go to.
  function hint(D, b, tray) {
    const N = b.length, seenG = new Uint8Array(N), seenR = new Uint8Array(N), groups = [], rooms = [];
    for (let i = 0; i < N; i++) {
      if (b[i] < 0) { if (!seenR[i]) { const r = room(D, b, i); r.forEach(t => { seenR[t] = 1; }); rooms.push(r); } }
      else if (b[i] !== D.cells[i] && !seenG[i]) { const g = group(D, b, i); g.forEach(t => { seenG[t] = 1; }); groups.push(g); }
    }
    const biggest = {};      // per color, the most gems one pickup can bring
    for (const g of groups) { const k = b[g[0]]; if (!(biggest[k] && biggest[k].size >= g.length)) biggest[k] = { size: g.length, from: g[0] }; }
    const held = {};
    for (const k of tray) held[k] = (held[k] || 0) + 1;
    let put = null;
    for (const r of rooms) {
      const k = D.cells[r[0]];
      for (const [have, from, extra] of [[held[k] || 0, 'tray', .5], [biggest[k] ? biggest[k].size : 0, biggest[k] && biggest[k].from, 0]]) {
        const size = Math.min(have, r.length), v = size + extra;
        if (size && (!put || v > put.v)) put = { from, k, to: r[0], size, v };
      }
    }
    const free = slots(D.n) - tray.length;
    if (free > 0 && !(put && put.size >= 4)) {
      let lift = null;
      for (const g of groups) {
        const size = Math.min(free, g.length), opens = {};
        for (let q = 0; q < size; q++) { const k = D.cells[g[q]]; opens[k] = (opens[k] || 0) + 1; }
        let v = 0;
        for (const k in opens) v += Math.min(opens[k], Math.max(biggest[k] ? biggest[k].size : 0, held[k] || 0));
        if (!lift || v > lift.v) lift = { from: g[0], k: b[g[0]], to: 'tray', size, v };
      }
      if (lift && (!put || (lift.v > put.size * 1.5 && free >= 4))) return lift;
    }
    return put;
  }

  root.SortEngine = { slots, grid, deal, group, room, hint, dist };
})(typeof self !== 'undefined' ? self : this);
