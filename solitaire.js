/* Solitaire (Klondike): the game screen. */
(function () {
  'use strict';
  const KL = window.KL, ART = window.KLArt, DEALS = window.KLDeals;
  const $ = s => document.querySelector(s);
  const board = $('#board'), overlay = $('#overlay'), sheet = $('#sheet'), finishBtn = $('#finish');
  const SAVE_KEY = 'solitaire.game.v1', SET_KEY = 'solitaire.settings.v1', STATS_KEY = 'solitaire.stats.v1', RECENT_KEY = 'solitaire.recent.v1';
  const RATIO = 1.4;
  const FOUND_COL = [0, 1, 3, 2];          // spades, hearts, clubs, diamonds left to right
  const HIST_MAX = 300;

  // ---------- art ----------
  // Card faces follow the chosen theme; the back comes from themes.css.
  const cardPal = () => (window.Themes && window.Themes.cardPalette()) || null;
  const artStyle = document.createElement('style'); document.head.appendChild(artStyle);
  function injectArt() {
    const P = cardPal();
    let css = `:root{--back:${ART.url(ART.backSVG())}}\n`;
    for (let c = 0; c < 52; c++) css += `.c${c} .fc{background-image:${ART.url(ART.faceSVG(c, P))}}\n`;
    for (let s = 0; s < 4; s++) css += `.slot.f${s}{background-image:${ART.url(ART.slotSuitSVG(s, P && P.slot))}}\n`;
    artStyle.textContent = css;
  }
  injectArt();
  document.addEventListener('themechange', injectArt);

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };

  let settings = load(SET_KEY, { n: 3 });
  let stats = load(STATS_KEY, { 1: { played: 0, won: 0 }, 3: { played: 0, won: 0 } });
  let G = null;          // { s, n, seed, v, moves, time, hist:[{s,moves}], won }
  let plan = null;       // a known winning line from the current position
  let geo = null, busy = false, hintTimer = 0;
  let sel = null;        // the selected card (with any cards on top of it), waiting for a tap to place it
  let quitting = false;
  const cardEls = [], zTimers = [];
  const lastPos = [];

  // ---------- table ----------
  const slots = {};
  function makeSlot(cls, html) { const d = document.createElement('div'); d.className = 'slot ' + cls; if (html) d.innerHTML = html; board.appendChild(d); return d; }
  for (let s = 0; s < 4; s++) { slots['f' + s] = makeSlot('found f' + s); slots['f' + s].dataset.f = s; }
  slots.stock = makeSlot('stock', '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>');
  slots.waste = makeSlot('waste'); slots.waste.style.visibility = 'hidden';
  for (let i = 0; i < 7; i++) { slots['t' + i] = makeSlot('tab'); slots['t' + i].dataset.t = i; }
  for (let c = 0; c < 52; c++) {
    const el = document.createElement('div');
    el.className = 'card down c' + c; el.dataset.c = c;
    el.innerHTML = '<div class="in"><div class="fc"></div><div class="bk"></div></div>';
    board.appendChild(el); cardEls.push(el);
  }

  // Portrait: foundations, waste and stock across the top. Wide screens: foundations down the left,
  // stock and waste down the right, so the columns get the full height.
  function measure() {
    const W = board.clientWidth, H = board.clientHeight;
    if (!W || !H) return null;
    const pad = Math.max(6, Math.min(14, W * 0.02));
    const gap = Math.max(3, Math.min(12, W * 0.013));
    const g = { W, H, pad, gap };
    if (W > H * 1.25) {
      const side = gap * 2.2;
      let cw = Math.min((W - 2 * pad - 8 * gap - 2 * side) / 9, (H - 2 * pad) / (4.3 * RATIO), 112);
      cw = Math.floor(cw);
      const ch = Math.round(cw * RATIO);
      const total = 9 * cw + 8 * gap + 2 * side;
      const ox = Math.round((W - total) / 2);
      const step = Math.min(ch + gap, (H - 2 * pad - ch) / 3);
      Object.assign(g, { wide: true, cw, ch,
        found: s => ({ x: ox, y: pad + s * step }),
        tabX: i => ox + cw + gap + side + i * (cw + gap),
        tabY: pad,
        stock: { x: ox + 8 * (cw + gap) + 2 * side, y: pad },
        waste: { x: ox + 8 * (cw + gap) + 2 * side, y: pad + ch + gap * 2.5 },
        fan: { x: 0, y: Math.round(ch * 0.27) } });
    } else {
      let cw = Math.min((W - 2 * pad - 6 * gap) / 7, (H - 2 * pad) / (4.3 * RATIO), 112);
      cw = Math.floor(cw);
      const ch = Math.round(cw * RATIO);
      const ox = Math.round((W - (7 * cw + 6 * gap)) / 2);
      const colX = i => ox + i * (cw + gap);
      Object.assign(g, { wide: false, cw, ch,
        found: s => ({ x: colX(s), y: pad }),
        tabX: colX,
        tabY: pad + ch + Math.max(10, gap * 1.6),
        stock: { x: colX(6), y: pad },
        waste: { x: colX(5), y: pad },
        fan: { x: -Math.round(Math.min(cw * 0.36, (gap + cw) * 0.45)), y: 0 } });
    }
    return g;
  }

  // Where every card sits: {x, y, z, down}
  function layoutCards(s) {
    const g = geo, out = new Array(52);
    // foundations
    for (let suit = 0; suit < 4; suit++) {
      const f = g.found(FOUND_COL[suit]);
      for (let r = 0; r < s.found[suit]; r++) out[suit * 13 + r] = { x: f.x, y: f.y, z: 100 + r, down: false, where: 'f' };
    }
    // stock: talon[p..], next card to draw on top
    const len = s.talon.length, sx = g.stock.x;
    for (let i = s.p; i < len; i++) {
      const fromTop = i - s.p;               // 0 = the next card to draw
      const lift = len - s.p >= 3 && fromTop < 2 ? (2 - fromTop) * 1.2 : 0;
      out[s.talon[i]] = { x: sx, y: g.stock.y - lift, z: 200 + (len - i), down: true, where: 's' };
    }
    // waste: talon[0..p-1]; the last few are fanned in draw three
    const show = G.n === 3 ? 3 : 1, k = Math.min(show, s.p) - 1;   // cards fanned out before the top one
    for (let i = 0; i < s.p; i++) {
      const fromTop = s.p - 1 - i;
      const step = fromTop < show ? k - fromTop : 0;                 // 0 = the first card of the fan
      out[s.talon[i]] = { x: g.waste.x + (k - step) * g.fan.x, y: g.waste.y + step * g.fan.y, z: 300 + i, down: false, where: 'w' };
    }
    // tableau
    const avail = g.H - g.pad - g.tabY - g.ch;
    for (let i = 0; i < 7; i++) {
      const pile = s.tab[i], nd = s.down[i], nu = pile.length - nd;
      let dd = g.ch * 0.12, du = g.ch * 0.29;
      const need = () => nd * dd + Math.max(0, nu - 1) * du;
      if (need() > avail && nu > 1) du = Math.max(g.ch * 0.17, (avail - nd * dd) / (nu - 1));
      if (need() > avail) { const k = avail / need(); dd *= k; du *= k; }
      let y = g.tabY;
      for (let x = 0; x < pile.length; x++) {
        out[pile[x]] = { x: g.tabX(i), y, z: 1000 + i * 60 + x, down: x < nd, where: 't', pile: i, idx: x };
        y += x < nd ? dd : du;
      }
    }
    return out;
  }

  let pos = null;
  function render(opts) {
    geo = measure();
    if (!geo || !G) return;
    const g = geo;
    board.style.setProperty('--cw', g.cw + 'px');
    board.style.setProperty('--ch', g.ch + 'px');
    board.style.setProperty('--cr', Math.max(4, g.cw * 0.09).toFixed(1) + 'px');
    for (let s = 0; s < 4; s++) { const f = g.found(FOUND_COL[s]); place(slots['f' + s], f.x, f.y); }
    place(slots.stock, g.stock.x, g.stock.y);
    place(slots.waste, g.waste.x, g.waste.y);
    for (let i = 0; i < 7; i++) place(slots['t' + i], g.tabX(i), g.tabY);
    slots.stock.classList.toggle('empty', !G.s.talon.length);
    pos = layoutCards(G.s);
    const instant = opts && opts.instant;
    for (let c = 0; c < 52; c++) {
      const el = cardEls[c], p = pos[c];
      el.classList.toggle('down', p.down);
      const moved = !lastPos[c] || lastPos[c].x !== p.x || lastPos[c].y !== p.y;
      if (instant) el.style.transition = 'none';
      el.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
      clearTimeout(zTimers[c]);
      const jumped = moved && !instant && lastPos[c] && (lastPos[c].where !== p.where || lastPos[c].pile !== p.pile);
      if (jumped) {
        el.style.zIndex = 5000 + p.z;
        zTimers[c] = setTimeout(() => { el.style.zIndex = p.z; }, 260);
      } else el.style.zIndex = p.z;
      lastPos[c] = p;
    }
    if (instant) { void board.offsetWidth; for (const el of cardEls) el.style.transition = ''; }
    hud();
  }
  function place(el, x, y) { el.style.left = x + 'px'; el.style.top = y + 'px'; }

  function fmtTime(t) { const m = Math.floor(t / 60), s = t % 60; return `${m}:${s < 10 ? '0' : ''}${s}`; }
  function hud() {
    $('#hud-name').textContent = `Solitaire · Draw ${G.n === 1 ? 'one' : 'three'}`;
    $('#hud-moves').textContent = G.moves === 1 ? '1 move' : `${G.moves} moves`;
    $('#hud-time').textContent = fmtTime(G.time);
    $('#btn-undo').disabled = !G.hist.length || busy;
  }

  // ---------- game flow ----------
  function save() {
    if (quitting) return;
    keep(SAVE_KEY, { s: G.s, n: G.n, seed: G.seed, v: G.v, moves: G.moves, time: G.time, hist: G.hist.slice(-HIST_MAX), won: G.won });
  }

  function pickDeal(n) {
    const bank = DEALS[n];
    const recent = load(RECENT_KEY, []);
    let seed, v, tries = 0;
    do {
      seed = bank[Math.floor(Math.random() * bank.length)];
      v = Math.floor(Math.random() * 8);
    } while (recent.includes(n + ':' + seed + ':' + v) && ++tries < 50);
    recent.push(n + ':' + seed + ':' + v);
    keep(RECENT_KEY, recent.slice(-400));
    return { seed, v };
  }

  function newGame(n) {
    if (G && !G.won && G.moves > 0) { stats[G.n].played++; keep(STATS_KEY, stats); }
    settings.n = n; keep(SET_KEY, settings);
    const { seed, v } = pickDeal(n);
    G = { s: KL.deal(seed, v), n, seed, v, moves: 0, time: 0, hist: [], won: false };
    plan = null; clearHint(); setSel(null); finishBtn.hidden = true;
    save();
    dealAnimation();
  }

  function dealAnimation() {
    // Gather every card on the stock, then deal them out.
    busy = true;
    geo = measure();
    if (!geo) { busy = false; render(); return; }
    const sx = geo.stock.x, sy = geo.stock.y;
    for (let c = 0; c < 52; c++) {
      const el = cardEls[c];
      el.style.transition = 'none';
      el.classList.add('down');
      el.style.transform = `translate3d(${sx}px,${sy}px,0)`;
      el.style.zIndex = 200 + c;
      lastPos[c] = null;
    }
    void board.offsetWidth;
    const final = layoutCards(G.s);
    // Order cards are dealt: row by row across the piles, then the stock settles.
    const order = [];
    for (let row = 0; row < 7; row++) for (let col = row; col < 7; col++) order.push(G.s.tab[col][row]);
    const delay = 34;
    order.forEach((c, k) => {
      setTimeout(() => {
        const el = cardEls[c], p = final[c];
        el.style.transition = '';
        el.style.zIndex = p.z;
        el.style.transform = `translate3d(${p.x}px,${p.y}px,0)`;
        el.classList.toggle('down', p.down);
        lastPos[c] = p;
      }, k * delay);
    });
    setTimeout(() => {
      for (const el of cardEls) el.style.transition = '';
      busy = false; render(); afterMove();
    }, order.length * delay + 320);
    hud();
  }

  function resume(saved) {
    if (!saved || !saved.s || !Array.isArray(saved.s.tab) || saved.s.tab.length !== 7) return false;
    let count = saved.s.talon.length;
    for (const p of saved.s.tab) count += p.length;
    for (const f of saved.s.found) count += f;
    if (count !== 52) return false;
    G = { s: saved.s, n: saved.n === 1 ? 1 : 3, seed: saved.seed, v: saved.v, moves: saved.moves || 0, time: saved.time || 0, hist: saved.hist || [], won: !!saved.won };
    if (G.won) return false;
    render({ instant: true });
    afterMove();
    return true;
  }

  function sameMove(a, b) {
    if (!a || !b || a.k !== b.k) return false;
    return a.from === b.from && a.to === b.to && a.i === b.i && a.suit === b.suit;
  }

  function doMove(m, quiet) {
    if (!KL.legal(G.s, m, G.n)) return false;
    G.hist.push({ s: KL.clone(G.s), moves: G.moves });
    if (G.hist.length > HIST_MAX) G.hist.shift();
    KL.apply(G.s, m, G.n);
    G.moves++;
    if (plan && sameMove(plan[0], m)) plan.shift(); else plan = null;
    clearHint(); setSel(null);
    save();
    render();
    if (!quiet) afterMove();
    return true;
  }

  function undo() {
    if (busy || !G.hist.length) return;
    closeSheet(); clearHint(); setSel(null);
    const h = G.hist.pop();
    G.s = h.s; G.moves = h.moves;
    plan = null; finishBtn.hidden = true;
    save(); render(); afterMove();
  }

  function allUp() { for (let i = 0; i < 7; i++) if (G.s.down[i] > 0) return false; return true; }

  function afterMove() {
    if (KL.won(G.s)) { finishBtn.hidden = true; win(); return; }
    // Offer to finish once every card is face up and a winning line is known.
    if (allUp()) {
      if (!plan) { const r = KL.solve(G.s, G.n, 20000); if (r.status === 'solved') plan = r.path; }
      finishBtn.hidden = !plan;
    } else finishBtn.hidden = true;
    if (!KL.hintMoves(G.s, G.n).length && finishBtn.hidden) setTimeout(() => { if (!KL.hintMoves(G.s, G.n).length && overlay.hidden) showStuck(); }, 450);
  }

  function autoFinish() {
    if (busy || !plan) return;
    finishBtn.hidden = true;
    busy = true; clearHint(); setSel(null);
    const steps = plan.slice();
    const tick = () => {
      if (!steps.length) { busy = false; afterMove(); return; }
      const m = steps.shift();
      if (!KL.legal(G.s, m, G.n)) { busy = false; plan = null; afterMove(); return; }
      G.hist.push({ s: KL.clone(G.s), moves: G.moves });
      KL.apply(G.s, m, G.n); G.moves++;
      save(); render();
      setTimeout(tick, m.k === 'draw' || m.k === 'recycle' ? 70 : 95);
    };
    tick();
  }

  function win() {
    if (G.won) return;
    G.won = true; save();
    stats[G.n].played++; stats[G.n].won++; keep(STATS_KEY, stats);
    localStorage.removeItem(SAVE_KEY);
    // The four kings hop in turn.
    [0, 1, 3, 2].forEach((s, k) => setTimeout(() => {
      const el = cardEls[s * 13 + 12]; el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop');
    }, 200 + k * 140));
    setTimeout(showWin, 1000);
  }

  // ---------- taps and drags ----------
  function nudge(el) {
    el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
    setTimeout(() => el.classList.remove('nope'), 380);
  }

  // ---------- tap to select, tap to place ----------
  function setSel(c) {
    board.querySelectorAll('.card.sel').forEach(e => e.classList.remove('sel'));
    sel = null;
    if (c == null) return;
    const cards = grabbable(c);
    if (!cards) return;
    sel = c;
    cards.forEach(x => cardEls[x].classList.add('sel'));
  }

  // The move that puts the selected card on a pile: { t: column } or { f: suit }.
  function selMove(c, dest) {
    const p = pos[c];
    if (dest.t != null) {
      const j = dest.t;
      if (p.where === 'w') return { k: 'w2t', to: j };
      if (p.where === 'f') return { k: 'f2t', suit: KL.suitOf(c), to: j };
      if (p.where === 't' && p.pile !== j) return { k: 't2t', from: p.pile, i: p.idx, to: j };
      return null;
    }
    if (KL.suitOf(c) !== dest.f) return null;
    if (p.where === 'w') return { k: 'w2f' };
    if (p.where === 't' && p.idx === G.s.tab[p.pile].length - 1) return { k: 't2f', from: p.pile };
    return null;
  }

  function placeSel(dest, tapped) {
    const c = sel;
    const m = selMove(c, dest);
    if (m && KL.legal(G.s, m, G.n)) { doMove(m); return; }
    // Not a legal place: a tap on another card that can be picked up selects it instead.
    if (tapped != null && grabbable(tapped)) { setSel(tapped); return; }
    nudge(cardEls[c]); setSel(null);
  }

  function tapCard(c) {
    const p = pos[c];
    if (p.where === 's') { setSel(null); tapStock(); return; }
    if (sel != null) {
      if (c === sel) { setSel(null); return; }
      const group = grabbable(sel) || [];
      if (group.includes(c)) { setSel(c); return; }
      if (p.where === 't') { placeSel({ t: p.pile }, c); return; }
      if (p.where === 'f') { placeSel({ f: KL.suitOf(c) }, c); return; }
      if (p.where === 'w' && c === KL.wasteTop(G.s)) { setSel(c); return; }
      nudge(cardEls[c]); setSel(null); return;
    }
    if (p.down) { nudge(cardEls[c]); return; }
    if (p.where === 'w' && c !== KL.wasteTop(G.s)) { nudge(cardEls[KL.wasteTop(G.s)]); return; }
    if (grabbable(c)) setSel(c); else nudge(cardEls[c]);
  }

  // A tap on an empty column or an empty foundation place.
  function tapSlot(el) {
    if (sel == null) return;
    if (el.dataset.t != null) placeSel({ t: +el.dataset.t });
    else if (el.dataset.f != null) placeSel({ f: +el.dataset.f });
  }

  function tapStock() {
    if (G.s.p < G.s.talon.length) doMove({ k: 'draw' });
    else if (G.s.talon.length) doMove({ k: 'recycle' });
  }

  // Which cards are picked up when a card is pressed.
  function grabbable(c) {
    const p = pos[c];
    if (p.down) return null;
    if (p.where === 'w') return c === KL.wasteTop(G.s) ? [c] : null;
    if (p.where === 'f') return KL.rankOf(c) === G.s.found[KL.suitOf(c)] ? [c] : null;
    if (p.where === 't') return G.s.tab[p.pile].slice(p.idx);
    return null;
  }

  let press = null;
  board.addEventListener('pointerdown', e => {
    if (busy || press) return;
    if (e.target.closest('#finish')) return;
    const el = e.target.closest('.card');
    if (!el) {
      const slot = e.target.closest('.slot');
      if (slot && slot.classList.contains('stock')) { e.preventDefault(); clearHint(); setSel(null); tapStock(); }
      else if (slot) { e.preventDefault(); clearHint(); tapSlot(slot); }
      else setSel(null);
      return;
    }
    e.preventDefault();
    clearHint();
    const c = +el.dataset.c;
    press = { c, id: e.pointerId, x0: e.clientX, y0: e.clientY, drag: false, cards: grabbable(c) };
    try { board.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  board.addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.id || !press.cards) return;
    const dx = e.clientX - press.x0, dy = e.clientY - press.y0;
    if (!press.drag) {
      if (Math.hypot(dx, dy) < 8) return;
      press.drag = true;
      setSel(null);
      press.cards.forEach((c, k) => { const el = cardEls[c]; el.classList.add('drag'); el.style.zIndex = 9000 + k; });
    }
    press.dx = dx; press.dy = dy;
    for (const c of press.cards) {
      const p = pos[c];
      cardEls[c].style.transform = `translate3d(${(p.x + dx).toFixed(1)}px,${(p.y + dy).toFixed(1)}px,0)`;
    }
  });
  function endPress(e, cancelled) {
    if (!press || e.pointerId !== press.id) return;
    const pr = press; press = null;
    if (!pr.drag) {
      if (!cancelled) tapCard(pr.c);
      return;
    }
    for (const c of pr.cards) cardEls[c].classList.remove('drag');
    const m = cancelled ? null : dropMove(pr.cards[0], pr.dx, pr.dy);
    if (!m || !doMove(m)) render();
  }
  board.addEventListener('pointerup', e => endPress(e, false));
  board.addEventListener('pointercancel', e => endPress(e, true));

  function overlap(ax, ay, bx, by, bw, bh) {
    const w = Math.min(ax + geo.cw, bx + bw) - Math.max(ax, bx);
    const h = Math.min(ay + geo.ch, by + bh) - Math.max(ay, by);
    return w > 0 && h > 0 ? w * h : 0;
  }

  function dropMove(c, dx, dy) {
    const p = pos[c], ax = p.x + dx, ay = p.y + dy;
    const cand = [];
    for (let j = 0; j < 7; j++) {
      if (p.where === 't' && j === p.pile) continue;
      const pile = G.s.tab[j];
      const ty = pile.length ? pos[pile[pile.length - 1]].y : geo.tabY;
      const bottom = Math.max(ty + geo.ch, geo.H);
      const area = overlap(ax, ay, geo.tabX(j), geo.tabY, geo.cw, bottom - geo.tabY) * (ay + geo.ch * 0.5 > ty - geo.ch * 0.2 ? 1.2 : 1);
      if (area <= 0) continue;
      let m;
      if (p.where === 'w') m = { k: 'w2t', to: j };
      else if (p.where === 'f') m = { k: 'f2t', suit: KL.suitOf(c), to: j };
      else m = { k: 't2t', from: p.pile, i: p.idx, to: j };
      cand.push({ m, area });
    }
    if (p.where !== 'f' && (p.where === 'w' || p.idx === G.s.tab[p.pile].length - 1)) {
      for (let s = 0; s < 4; s++) {
        const fs = geo.found(FOUND_COL[s]), area = overlap(ax, ay, fs.x, fs.y, geo.cw, geo.ch);
        if (area <= 0) continue;
        cand.push({ m: p.where === 'w' ? { k: 'w2f' } : { k: 't2f', from: p.pile }, area: area * 1.1 });
      }
    }
    cand.sort((a, b) => b.area - a.area);
    for (const x of cand) if (KL.legal(G.s, x.m, G.n)) return x.m;
    return null;
  }

  // ---------- hints ----------
  function clearHint() {
    clearTimeout(hintTimer);
    board.querySelectorAll('.hint,.hintbk').forEach(e => e.classList.remove('hint', 'hintbk'));
  }

  function showHintFor(m) {
    clearHint();
    const mark = [];
    const s = G.s;
    const topOf = j => s.tab[j].length ? s.tab[j][s.tab[j].length - 1] : -1;
    const markDest = j => { const t = topOf(j); if (t >= 0) mark.push(cardEls[t]); else mark.push(slots['t' + j]); };
    switch (m.k) {
      case 'draw': if (s.p < s.talon.length) { const el = cardEls[s.talon[s.p]]; el.classList.add('hintbk'); } break;
      case 'recycle': mark.push(slots.stock); break;
      case 'w2f': mark.push(cardEls[KL.wasteTop(s)]); { const c = KL.wasteTop(s); mark.push(slots['f' + KL.suitOf(c)]); } break;
      case 'w2t': mark.push(cardEls[KL.wasteTop(s)]); markDest(m.to); break;
      case 't2f': { const c = topOf(m.from); mark.push(cardEls[c]); const r = s.found[KL.suitOf(c)]; mark.push(r ? cardEls[KL.suitOf(c) * 13 + r - 1] : slots['f' + KL.suitOf(c)]); break; }
      case 't2t': for (let x = m.i; x < s.tab[m.from].length; x++) mark.push(cardEls[s.tab[m.from][x]]); markDest(m.to); break;
      case 'f2t': mark.push(cardEls[m.suit * 13 + s.found[m.suit] - 1]); markDest(m.to); break;
    }
    mark.forEach(e => e.classList.add('hint'));
    hintTimer = setTimeout(clearHint, 2600);
    if (m.k === 'draw') toast('Tap the stock to draw');
    else if (m.k === 'recycle') toast('Turn the waste back over');
  }

  function hint() {
    if (busy || G.won) return;
    closeSheet(); setSel(null);
    if (plan && plan.length && KL.legal(G.s, plan[0], G.n)) { showHintFor(plan[0]); return; }
    busy = true;
    $('#btn-hint').disabled = true;
    setTimeout(() => {
      const r = KL.solve(G.s, G.n, 30000);
      busy = false; $('#btn-hint').disabled = false;
      if (r.status === 'solved') { plan = r.path; showHintFor(plan[0]); return; }
      const moves = KL.hintMoves(G.s, G.n);
      if (r.status === 'none') { showLost(); return; }
      if (moves.length) showHintFor(moves[0]);
      else showStuck();
    }, 30);
  }

  let toastTimer = 0;
  function toast(msg) {
    if (!msg) return;
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // ---------- sheets ----------
  function openSheet(html, dismissable) {
    sheet.innerHTML = html;
    overlay.hidden = false;
    overlay.dataset.dismiss = dismissable ? '1' : '';
    requestAnimationFrame(() => overlay.classList.add('show'));
    const first = sheet.querySelector('button.primary') || sheet.querySelector('button');
    if (first) try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closeSheet() { overlay.classList.remove('show'); overlay.hidden = true; sheet.textContent = ''; }

  let pickN = 3;
  function statsLine(n) {
    const st = stats[n];
    return st.played ? `Draw ${n === 1 ? 'one' : 'three'}: won ${st.won} of ${st.played} games.` : 'Every deal can be won.';
  }
  function showNew(canCancel) {
    pickN = settings.n;
    openSheet(`
      <h2>New game</h2>
      <p class="lede">Build each suit up from ace to king. In the columns, stack cards down in alternating colours; only a king goes in an empty column. Tap a card to pick it up, then tap where it goes. You can also drag it.</p>
      <div class="seg" role="radiogroup" aria-label="Cards per draw">
        <button data-n="1" role="radio"><b>Draw one</b><small>Easier</small></button>
        <button data-n="3" role="radio"><b>Draw three</b><small>Classic</small></button>
      </div>
      <p class="stats" id="stats-line"></p>
      <div class="row">
        <button class="primary" data-act="deal">Deal</button>
        ${canCancel ? '<button class="ghost" data-act="close">Keep playing</button>' : ''}
        <button class="ghost" data-theme-open>Change theme</button>
      </div>`, canCancel);
    markSeg();
  }
  function markSeg() {
    sheet.querySelectorAll('.seg button').forEach(b => { const on = +b.dataset.n === pickN; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    const sl = sheet.querySelector('#stats-line'); if (sl) sl.textContent = statsLine(pickN);
  }

  function showWin() {
    const fan = [12, 25, 38, 51].map(c => `<span style="background-image:${ART.url(ART.faceSVG(c, cardPal()))}"></span>`).join('');
    openSheet(`
      <div class="fan" aria-hidden="true">${fan}</div>
      <h2>You won!</h2>
      <p class="lede">Draw ${G.n === 1 ? 'one' : 'three'} in ${G.moves} moves and ${fmtTime(G.time)}. ${statsLine(G.n)}</p>
      <div class="row">
        <button class="primary" data-act="again">Deal again</button>
        <button data-act="new">Change draw</button>
      </div>`, false);
  }

  function showStuck() {
    if (!overlay.hidden || G.won) return;
    openSheet(`
      <h2>No more moves</h2>
      <p class="lede">Nothing left in the stock or the columns can be played. Undo a few moves to try another way, or deal again. This deal can still be won.</p>
      <div class="row">
        ${G.hist.length ? '<button class="primary" data-act="undo">Undo</button>' : ''}
        <button data-act="new">New game</button>
        <button class="ghost" data-act="close">Keep looking</button>
      </div>`, true);
  }

  function showLost() {
    openSheet(`
      <h2>No winning line from here</h2>
      <p class="lede">I can't find a way to win from this position. Undo a few moves to try another way, or deal again.</p>
      <div class="row">
        ${G.hist.length ? '<button class="primary" data-act="undo">Undo</button>' : ''}
        <button data-act="new">New game</button>
        <button class="ghost" data-act="close">Keep playing</button>
      </div>`, true);
  }

  overlay.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) { if (overlay.dataset.dismiss && e.target === overlay) closeSheet(); return; }
    if (btn.dataset.n) { pickN = +btn.dataset.n; markSeg(); return; }
    const act = btn.dataset.act;
    if (act === 'deal') { closeSheet(); newGame(pickN); }
    else if (act === 'close') closeSheet();
    else if (act === 'undo') { closeSheet(); undo(); }
    else if (act === 'new') showNew(!G.won);
    else if (act === 'again') { closeSheet(); newGame(G.n); }
  });

  $('#btn-new').addEventListener('click', () => { if (!busy) showNew(!G.won); });
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-hint').addEventListener('click', hint);
  // The home button quits: the game is dropped, not kept, and counts as played.
  $('#btn-home').addEventListener('click', () => {
    if (G && !G.won && G.moves > 0) { stats[G.n].played++; keep(STATS_KEY, stats); }
    quitting = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
    location.href = './';
  });
  finishBtn.addEventListener('click', autoFinish);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !overlay.hidden && overlay.dataset.dismiss) closeSheet();
    else if (overlay.hidden && (e.key === 'z' || e.key === 'u')) undo();
    else if (overlay.hidden && e.key === 'h') hint();
    else if (overlay.hidden && e.key === ' ') tapStock();
  });

  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls')) e.preventDefault(); }, { passive: false });

  // Clock: counts while a game is open and on screen.
  setInterval(() => {
    if (!G || G.won || !G.moves || document.hidden || !overlay.hidden) return;
    G.time++; $('#hud-time').textContent = fmtTime(G.time);
    if (G.time % 5 === 0) save();
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && G) save(); });

  let rt = 0;
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => render({ instant: true }), 60); }).observe(board);
  window.addEventListener('orientationchange', () => setTimeout(() => render({ instant: true }), 250));

  // ---------- start ----------
  if (!resume(load(SAVE_KEY, null))) {
    G = { s: KL.deal(DEALS[settings.n][0], 0), n: settings.n, seed: 0, v: 0, moves: 0, time: 0, hist: [], won: false };
    render({ instant: true });
    showNew(false);
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) { /* not allowed here */ }
  }

  window.__kl = { get state() { return G; }, get plan() { return plan; }, doMove, undo, hint, tapCard, tapStock, newGame, autoFinish, render, get pos() { return pos; }, dropMove, showNew, get busy() { return busy; } };
})();
