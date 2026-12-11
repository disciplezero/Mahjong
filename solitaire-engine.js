/* Klondike solitaire engine: deals, rules, solver, hints. No DOM. */
(function (root) {
  'use strict';

  // A card is a number 0..51. Suit = card / 13 (0 spades, 1 hearts, 2 diamonds, 3 clubs), rank = card % 13 + 1.
  const suitOf = c => (c / 13) | 0;
  const rankOf = c => c % 13 + 1;
  const isRed = c => { const s = (c / 13) | 0; return s === 1 || s === 2; };

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // Swapping suits of the same colour, or swapping the two colours, keeps a deal winnable.
  function suitMap(v) {
    const b = v & 1 ? [3, 0] : [0, 3], r = v & 2 ? [2, 1] : [1, 2], m = [];
    if (v & 4) { m[0] = r[0]; m[3] = r[1]; m[1] = b[0]; m[2] = b[1]; }
    else { m[0] = b[0]; m[3] = b[1]; m[1] = r[0]; m[2] = r[1]; }
    return m;
  }

  // State: tab = 7 piles (bottom first), down = face-down count per pile,
  // talon = stock cards in the order they are drawn, p = how many of them sit in the waste (top = talon[p-1]),
  // found = top rank on each suit's foundation.
  function deal(seed, variant) {
    const rnd = mulberry32(seed), d = [];
    for (let i = 0; i < 52; i++) d.push(i);
    for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
    const m = suitMap(variant || 0), deck = d.map(c => m[suitOf(c)] * 13 + c % 13);
    const tab = [[], [], [], [], [], [], []];
    let k = 0;
    for (let row = 0; row < 7; row++) for (let col = row; col < 7; col++) tab[col].push(deck[k++]);
    return { tab, down: tab.map(p => p.length - 1), talon: deck.slice(k), p: 0, found: [0, 0, 0, 0] };
  }

  function clone(s) {
    return { tab: s.tab.map(p => p.slice()), down: s.down.slice(), talon: s.talon.slice(), p: s.p, found: s.found.slice() };
  }

  const canFound = (s, c) => s.found[suitOf(c)] === rankOf(c) - 1;
  function canStack(s, c, j) {
    const pile = s.tab[j];
    if (!pile.length) return rankOf(c) === 13;
    const top = pile[pile.length - 1];
    return rankOf(top) === rankOf(c) + 1 && isRed(top) !== isRed(c);
  }
  const wasteTop = s => s.p > 0 ? s.talon[s.p - 1] : -1;
  const won = s => s.found[0] === 13 && s.found[1] === 13 && s.found[2] === 13 && s.found[3] === 13;

  function flipIfNeeded(s, i) {
    if (s.tab[i].length && s.down[i] >= s.tab[i].length) { s.down[i] = s.tab[i].length - 1; return true; }
    return false;
  }

  // Moves the player makes:
  //  {k:'draw'} {k:'recycle'} {k:'w2f'} {k:'w2t',to} {k:'t2f',from} {k:'t2t',from,i,to} {k:'f2t',suit,to}
  function legal(s, m, n) {
    switch (m.k) {
      case 'draw': return s.p < s.talon.length;
      case 'recycle': return s.p >= s.talon.length && s.talon.length > 0;
      case 'w2f': return s.p > 0 && canFound(s, wasteTop(s));
      case 'w2t': return s.p > 0 && canStack(s, wasteTop(s), m.to);
      case 't2f': { const p = s.tab[m.from]; return p.length > 0 && canFound(s, p[p.length - 1]); }
      case 't2t': {
        const p = s.tab[m.from];
        return m.from !== m.to && m.i >= s.down[m.from] && m.i < p.length && canStack(s, p[m.i], m.to);
      }
      case 'f2t': {
        const r = s.found[m.suit];
        return r > 0 && canStack(s, m.suit * 13 + r - 1, m.to);
      }
    }
    return false;
  }

  // Applies a legal move in place. Returns the cards that moved and whether a card was turned over.
  function apply(s, m, n) {
    let moved = [], flipped = -1;
    switch (m.k) {
      case 'draw': { const q = Math.min(s.p + n, s.talon.length); moved = s.talon.slice(s.p, q); s.p = q; break; }
      case 'recycle': moved = s.talon.slice(); s.p = 0; break;
      case 'w2f': { const c = s.talon.splice(s.p - 1, 1)[0]; s.p--; s.found[suitOf(c)]++; moved = [c]; break; }
      case 'w2t': { const c = s.talon.splice(s.p - 1, 1)[0]; s.p--; s.tab[m.to].push(c); moved = [c]; break; }
      case 't2f': {
        const c = s.tab[m.from].pop(); s.found[suitOf(c)]++; moved = [c];
        if (flipIfNeeded(s, m.from)) flipped = m.from;
        break;
      }
      case 't2t': {
        moved = s.tab[m.from].splice(m.i);
        s.tab[m.to].push(...moved);
        if (flipIfNeeded(s, m.from)) flipped = m.from;
        break;
      }
      case 'f2t': { const c = m.suit * 13 + s.found[m.suit] - 1; s.found[m.suit]--; s.tab[m.to].push(c); moved = [c]; break; }
    }
    return { moved, flipped };
  }

  // Waste positions the player can reach by drawing (and turning the waste over), as waste-top counts.
  function reachable(len, p, n) {
    const out = [];
    if (!len) return out;
    const seen = new Set();
    if (p > 0) { out.push(p); seen.add(p); }
    let q = p;
    for (let g = 0; g < 2 * len + 4; g++) {
      if (q >= len) q = 0;
      q = Math.min(q + n, len);
      if (seen.has(q)) break;
      seen.add(q); out.push(q);
    }
    return out;
  }

  // Player moves (draws, turn-overs) that bring the waste to position q.
  function drawsTo(len, p, q, n) {
    const out = [];
    let cur = p, g = 0;
    while (cur !== q && g++ < 4 * len + 8) {
      if (cur >= len) { out.push({ k: 'recycle' }); cur = 0; }
      else { out.push({ k: 'draw' }); cur = Math.min(cur + n, len); }
    }
    return out;
  }

  // A card can go up for good once both foundations of the other colour hold the rank below it.
  function safeUp(s, c) {
    const r = rankOf(c);
    if (r <= 2) return true;
    const red = isRed(c);
    return red ? (s.found[0] >= r - 1 && s.found[3] >= r - 1) : (s.found[1] >= r - 1 && s.found[2] >= r - 1);
  }

  // ---------- solver ----------
  // Searches for a win. Moves taken from the stock are "macro" moves: draw until the card is on top, then play it.
  // Returns {status:'solved', path} | {status:'none'} | {status:'unknown'}; path holds player moves.
  function solve(start, n, budget) {
    const s = clone(start);
    const seen = new Set();
    let nodes = 0, aborted = false;
    const path = [];   // macro moves

    function key() {
      const cols = [];
      for (let i = 0; i < 7; i++) cols.push(s.down[i] + ':' + s.tab[i].join(','));
      cols.sort();
      return cols.join('|') + '#' + s.p + '#' + s.talon.join(',');
    }

    // macro move kinds: {k:'t2f',from} {k:'t2t',from,i,to} {k:'tal',q,to} (to = -1 foundation)
    function doMove(m) {
      if (m.k === 'tal') {
        const u = { p: s.p, q: m.q };
        const c = s.talon.splice(m.q - 1, 1)[0];
        s.p = m.q - 1;
        if (m.to < 0) s.found[suitOf(c)]++; else s.tab[m.to].push(c);
        u.c = c; return u;
      }
      const u = { down: s.down[m.from] };
      if (m.k === 't2f') { const c = s.tab[m.from].pop(); s.found[suitOf(c)]++; }
      else { const run = s.tab[m.from].splice(m.i); s.tab[m.to].push(...run); u.len = run.length; }
      flipIfNeeded(s, m.from);
      return u;
    }
    function undoMove(m, u) {
      if (m.k === 'tal') {
        if (m.to < 0) s.found[suitOf(u.c)]--; else s.tab[m.to].pop();
        s.talon.splice(m.q - 1, 0, u.c); s.p = u.p; return;
      }
      s.down[m.from] = u.down;
      if (m.k === 't2f') { const r = --s.found[m.suit]; s.tab[m.from].push(m.suit * 13 + r); }
      else { const run = s.tab[m.to].splice(s.tab[m.to].length - u.len); s.tab[m.from].push(...run); }
    }

    function gen() {
      const moves = [];
      let firstEmpty = -1;
      for (let j = 0; j < 7; j++) if (!s.tab[j].length) { firstEmpty = j; break; }
      // Is there a king that would want an empty column?
      let homelessKing = false;
      for (let i = 0; i < 7 && !homelessKing; i++) for (let x = 1; x < s.tab[i].length; x++) if (rankOf(s.tab[i][x]) === 13) { homelessKing = true; break; }
      if (!homelessKing) for (const c of s.talon) if (rankOf(c) === 13) { homelessKing = true; break; }

      for (let i = 0; i < 7; i++) {
        const p = s.tab[i];
        if (!p.length) continue;
        const top = p[p.length - 1];
        if (canFound(s, top)) moves.push({ k: 't2f', from: i, suit: suitOf(top), pr: p.length - 1 === s.down[i] && s.down[i] > 0 ? 100 + s.down[i] : 40 });
        for (let x = s.down[i]; x < p.length; x++) {
          const c = p[x];
          const whole = x === s.down[i];
          if (!whole) {
            // Only split a run when the card it uncovers can then go up.
            const under = p[x - 1];
            if (!(s.found[suitOf(under)] === rankOf(under) - 1)) continue;
          }
          for (let j = 0; j < 7; j++) {
            if (j === i) continue;
            if (!s.tab[j].length) {
              if (j !== firstEmpty || rankOf(c) !== 13) continue;
              if (whole && s.down[i] === 0) continue;   // king already at the bottom
            } else if (!canStack(s, c, j)) continue;
            let pr;
            if (!whole) pr = 45;
            else if (s.down[i] > 0) pr = 80 + s.down[i];
            else { if (!homelessKing) continue; pr = 20; }
            moves.push({ k: 't2t', from: i, i: x, to: j, pr });
          }
        }
      }
      const len = s.talon.length;
      for (const q of reachable(len, s.p, n)) {
        const c = s.talon[q - 1];
        const bonus = q === s.p ? 5 : 0;
        if (canFound(s, c)) moves.push({ k: 'tal', q, to: -1, pr: 60 + bonus });
        for (let j = 0; j < 7; j++) {
          if (!s.tab[j].length) { if (j !== firstEmpty || rankOf(c) !== 13) continue; }
          else if (!canStack(s, c, j)) continue;
          moves.push({ k: 'tal', q, to: j, pr: 50 + bonus });
        }
      }
      moves.sort((a, b) => b.pr - a.pr);
      return moves;
    }

    function autos() {
      const done = [];
      for (let again = true; again;) {
        again = false;
        for (let i = 0; i < 7; i++) {
          const p = s.tab[i];
          if (p.length && canFound(s, p[p.length - 1]) && safeUp(s, p[p.length - 1])) {
            const m = { k: 't2f', from: i, suit: suitOf(p[p.length - 1]) };
            done.push([m, doMove(m)]); path.push(m); again = true;
          }
        }
        if (s.p > 0) {
          const c = s.talon[s.p - 1];
          if (canFound(s, c) && safeUp(s, c)) {
            const m = { k: 'tal', q: s.p, to: -1 };
            done.push([m, doMove(m)]); path.push(m); again = true;
          }
        }
      }
      return done;
    }
    function unwind(done) {
      for (let x = done.length - 1; x >= 0; x--) { undoMove(done[x][0], done[x][1]); path.pop(); }
    }

    function dfs() {
      const done = autos();
      if (won(s)) return true;
      const k = key();
      if (seen.has(k)) { unwind(done); return false; }
      seen.add(k);
      if (++nodes > budget) { aborted = true; unwind(done); return false; }
      for (const m of gen()) {
        const u = doMove(m);
        path.push(m);
        if (dfs()) return true;
        path.pop();
        undoMove(m, u);
        if (aborted) break;
      }
      unwind(done);
      return false;
    }

    const ok = dfs();
    if (ok) return { status: 'solved', path: expand(start, path, n), nodes };
    return { status: aborted ? 'unknown' : 'none', nodes };
  }

  // Turns macro moves into the moves a player makes, checking each one on a copy of the state.
  function expand(start, macro, n) {
    const s = clone(start), out = [];
    for (const m of macro) {
      let steps;
      if (m.k === 'tal') {
        steps = drawsTo(s.talon.length, s.p, m.q, n);
        steps.push(m.to < 0 ? { k: 'w2f' } : { k: 'w2t', to: m.to });
      } else if (m.k === 't2f') steps = [{ k: 't2f', from: m.from }];
      else steps = [{ k: 't2t', from: m.from, i: m.i, to: m.to }];
      for (const st of steps) {
        if (!legal(s, st, n)) throw new Error('solver produced an illegal move');
        apply(s, st, n); out.push(st);
      }
    }
    if (!won(s)) throw new Error('solver path does not win');
    return out;
  }

  // Every move worth showing as a hint, best first (used when the solver runs out of time).
  function hintMoves(s, n) {
    const out = [];
    const wt = wasteTop(s);
    let firstEmpty = -1;
    for (let j = 0; j < 7; j++) if (!s.tab[j].length) { firstEmpty = j; break; }
    for (let i = 0; i < 7; i++) {
      const p = s.tab[i];
      if (!p.length) continue;
      const top = p[p.length - 1];
      if (canFound(s, top)) out.push({ m: { k: 't2f', from: i }, pr: p.length - 1 === s.down[i] && s.down[i] ? 100 : 70 });
      const x = s.down[i], c = p[x];
      for (let j = 0; j < 7; j++) {
        if (j === i) continue;
        if (!s.tab[j].length) { if (j !== firstEmpty || rankOf(c) !== 13 || s.down[i] === 0) continue; }
        else if (!canStack(s, c, j)) continue;
        out.push({ m: { k: 't2t', from: i, i: x, to: j }, pr: s.down[i] ? 90 + s.down[i] : 30 });
      }
    }
    if (wt >= 0) {
      if (canFound(s, wt)) out.push({ m: { k: 'w2f' }, pr: 80 });
      for (let j = 0; j < 7; j++) {
        if (!s.tab[j].length) { if (j !== firstEmpty || rankOf(wt) !== 13) continue; }
        else if (!canStack(s, wt, j)) continue;
        out.push({ m: { k: 'w2t', to: j }, pr: 60 });
      }
    }
    // Is there anything in the stock worth drawing for?
    if (s.talon.length) {
      const probe = clone(s);
      let useful = false;
      for (const q of reachable(s.talon.length, s.p, n)) {
        if (q === s.p) continue;
        const c = s.talon[q - 1];
        if (canFound(probe, c)) { useful = true; break; }
        for (let j = 0; j < 7; j++) {
          if (!s.tab[j].length ? rankOf(c) === 13 : canStack(s, c, j)) { useful = true; break; }
        }
        if (useful) break;
      }
      if (useful) out.push({ m: s.p >= s.talon.length ? { k: 'recycle' } : { k: 'draw' }, pr: 10 });
    }
    out.sort((a, b) => b.pr - a.pr);
    return out.map(o => o.m);
  }

  root.KL = { suitOf, rankOf, isRed, deal, clone, legal, apply, canFound, canStack, wasteTop, won, solve, hintMoves, reachable, mulberry32 };
})(typeof window !== 'undefined' ? window : globalThis);
