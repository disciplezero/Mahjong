/* Sparkle Sort: a gem picture where every gem starts on the wrong color. Pick up a patch of
   touching gems, use the tray to hold some, and set them down on squares of their own color until
   the picture is right. The rules are in sort-engine.js; this is the page. Nothing in this game is
   explained or counted in words: it shows no text on any screen, only names for screen readers. */
(function () {
  'use strict';
  const ART = window.GemArt, ENG = window.SortEngine, PICS = ART.PICTURES;
  const SIZES = [
    { key: 's', name: 'Small', n: 20 },
    { key: 'm', name: 'Medium', n: 26 },
    { key: 'l', name: 'Large', n: 32 }
  ];
  const $ = s => document.querySelector(s);
  const board = $('#board'), cv = $('#cv'), ctx = cv.getContext('2d'), overlay = $('#overlay'), sheet = $('#sheet');
  const trayEl = $('#tray'), slotsEl = $('#slots');
  const SAVE_KEY = 'sort.game.v1', DONE_KEY = 'sort.done.v1', SIZE_KEY = 'sort.size.v1';

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => performance.now();

  // ---------- the game ----------
  // G.board[i] is the color of the gem on square i, or -1 when it's empty. G.tray is a list of the
  // colors in the tray, like beside like. G.sel is what's picked up: { k, cells } from the picture
  // (nearest the tap first) or { k, tray: true }. G.undo holds what each move changed.
  let G = null, D = null, quitting = false;
  let wrong = 0;           // squares whose gem isn't the right color yet (empty ones count)
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The finished picture in this game's colors, for the gallery.
  const thumbCache = {};
  function thumb(id, n, px) {
    const key = id + ':' + n + ':' + px;
    if (thumbCache[key]) return thumbCache[key];
    const c = Math.max(2, Math.round(px / n)), d = ENG.grid(id, n), cvs = document.createElement('canvas');
    cvs.width = cvs.height = c * n;
    const g = cvs.getContext('2d');
    for (let i = 0; i < d.cells.length; i++) {
      const x = (i % n) * c, y = Math.floor(i / n) * c, hex = d.palette[d.cells[i]].hex;
      g.fillStyle = hex; g.fillRect(x, y, c, c);
      g.drawImage(ART.octa(hex, 32), x, y, c, c);
    }
    return (thumbCache[key] = cvs.toDataURL('image/png'));
  }

  function start(id, n, saved) {
    D = ENG.grid(id, n);
    G = { id, n, slots: ENG.slots(n), board: null, tray: [], sel: null, undo: [], moves: 0, done: false };
    if (saved) {
      G.board = Int16Array.from(saved.b, dec);
      G.tray = Array.from(saved.t, dec);
      G.undo = saved.u.map(([at, t]) => [at, Array.from(t, dec)]);
      G.moves = saved.m;
      G.done = !!saved.done;
    } else G.board = ENG.deal(D);
    celebrate = null; tween = null; stopFlights(); shook = -1e9;
    count();
    board.setAttribute('aria-label', PICS[id].name);
    slotsEl.innerHTML = '';
    drawTray(); hud();
    fitView(false);
    save();
  }

  function count() { wrong = 0; for (let i = 0; i < G.board.length; i++) if (G.board[i] !== D.cells[i]) wrong++; }

  function save() {
    if (quitting || !G) return;
    keep(SAVE_KEY, {
      v: 2, id: G.id, n: G.n, b: Array.from(G.board, enc).join(''), t: G.tray.map(enc).join(''),
      u: G.undo.slice(-300).map(([at, t]) => [at, t.map(enc).join('')]), m: G.moves, done: G.done
    });
  }
  const enc = g => g < 0 ? '.' : String.fromCharCode(48 + g), dec = ch => ch === '.' ? -1 : ch.charCodeAt(0) - 48;

  const doneList = () => load(DONE_KEY, []);
  function markDone() {
    const k = G.id + ':' + G.n, d = doneList();
    if (d.indexOf(k) < 0) { d.push(k); keep(DONE_KEY, d); }
  }

  // ---------- moves ----------
  const free = () => G.slots - G.tray.length, inTray = k => G.tray.filter(g => g === k).length;

  // Every move goes through here. `gone` squares give up their gem, `filled` squares get one of color
  // k, and the tray becomes `tray`. One move, however many gems, is one Undo.
  function commit(gone, filled, k, tray) {
    const at = [];
    for (const i of gone) { at.push(i, G.board[i]); G.board[i] = -1; }
    for (const i of filled) { at.push(i, -1); G.board[i] = k; }
    G.undo.push([at, G.tray]); G.moves++;
    G.tray = tray;
    count();
  }
  // Redraw after a move that takes `ms` to play out. The last one waits for its gems to land.
  function after(ms) {
    drawTray(); need();
    if (wrong === 0) finish(ms); else hud();
    save();
  }

  // Set down as many of the picked-up gems as the space around square i has room for.
  function setDown(i) {
    const { k } = G.sel, to = ENG.room(D, G.board, i), tray = G.tray.slice();
    let ms;
    if (G.sel.tray) {
      const have = inTray(k), m = Math.min(to.length, have), end = tray.indexOf(k) + have;
      to.length = m;
      tray.splice(end - m, m);
      commit([], to, k, tray);
      ms = travel({ k, to, slots: slotRun(end - 1, m, -1), was: G.undo[G.undo.length - 1][1] });
      G.sel = m < have ? { k, tray: true } : null;
    } else {
      const from = G.sel.cells.slice(0, to.length), left = G.sel.cells.slice(from.length);
      to.length = from.length;
      commit(from, to, k, tray);
      ms = travel({ k, from, to });
      G.sel = left.length ? { k, cells: ENG.group(D, G.board, left[0]), rest: true } : null;   // what didn't fit stays picked up
    }
    after(ms);
  }
  // Move as many of the picked-up gems as fit into the tray, next to any of the same color.
  function setAside() {
    const { k, cells } = G.sel, m = Math.min(free(), cells.length);
    if (!m) { shake(true); return; }
    const from = cells.slice(0, m), tray = G.tray.slice(), last = tray.lastIndexOf(k), at = last < 0 ? tray.length : last + 1;
    tray.splice(at, 0, ...new Array(m).fill(k));
    commit(from, [], k, tray);
    G.sel = null;
    after(travel({ k, from, slots: slotRun(at, m, 1) }));
  }

  function undo() {
    if (!G || G.done || !G.undo.length) return;
    // The same gems go back the way they came, a little quicker.
    const [at, tray] = G.undo.pop(), gone = [], filled = [], was = G.tray;
    for (let q = 0; q < at.length; q += 2) (at[q + 1] < 0 ? filled : gone).push(at[q]);
    const k = gone.length ? at[1] : G.board[filled[0]], m = Math.max(gone.length, filled.length);
    for (let q = at.length - 2; q >= 0; q -= 2) G.board[at[q]] = at[q + 1];
    G.tray = tray; G.sel = null; G.moves--;
    count();
    if (gone.length && filled.length) travel({ k, from: filled, to: gone, quick: true });
    else if (gone.length) travel({ k, to: gone, slots: slotRun(was.lastIndexOf(k), m, -1), was, quick: true });
    else travel({ k, from: filled, slots: slotRun(tray.lastIndexOf(k) - m + 1, m, 1), quick: true });
    drawTray(); hud(); need(); save();
  }

  function pick(sel) { G.sel = sel; drawTray(); need(); }

  // ---------- taps ----------
  function tapSquare(i) {
    if (!G || G.done) return;
    const g = G.board[i], sel = G.sel;
    if (g >= 0) {
      // a gem that's home puts things back down; a picked-up one does too; any other is picked up with its patch
      if (g === D.cells[i] || (sel && sel.cells && sel.cells.indexOf(i) >= 0)) pick(null);
      else pick({ k: g, cells: ENG.group(D, G.board, i) });
      return;
    }
    // an empty square
    if (sel) {
      if (sel.k === D.cells[i]) setDown(i); else shake();
      return;
    }
    // Nothing picked up: pick up gems that fit here. Tap the square again to set them down.
    const s = bestFit(i);
    if (s) pick(s);
  }
  // Gems for the space at square i: the tray's first, else the patch that fills the most, else the nearest.
  function bestFit(i) {
    const k = D.cells[i], n = G.n;
    if (inTray(k)) return { k, tray: true };
    const want = ENG.room(D, G.board, i).length, seen = new Set();
    let best = null, bs = 0, bd = Infinity;
    for (let j = 0; j < G.board.length; j++) {
      if (G.board[j] !== k || D.cells[j] === k || seen.has(j)) continue;
      const cells = ENG.group(D, G.board, j), near = t => Math.hypot(t % n - i % n, Math.floor(t / n) - Math.floor(i / n));
      let at = j;
      for (const t of cells) { seen.add(t); if (near(t) < near(at)) at = t; }
      const size = Math.min(cells.length, want), d = near(at);
      if (size > bs || (size === bs && d < bd)) { bs = size; bd = d; best = at; }
    }
    return best === null ? null : { k, cells: ENG.group(D, G.board, best) };
  }
  function tapTray(s) {
    if (!G || G.done) return;
    const c = s < shown.length ? shown[s] : -1, g = c >= 0 && inTray(c) ? c : -1, sel = G.sel;   // what's seen there now
    // With gems just picked up, anywhere on the tray takes them. Ones left over from a move only go on an
    // empty part, so a tap on a gem in the tray still picks that up.
    if (sel && sel.cells && (g < 0 || (free() && !sel.rest))) { setAside(); return; }
    if (g < 0 || (sel && sel.tray && sel.k === g)) { if (sel && sel.tray) pick(null); return; }
    pick({ k: g, tray: true });
  }

  // ---------- top bar and tray ----------
  let gemSrc = {};
  function gemURL(hex) { return gemSrc[hex] || (gemSrc[hex] = ART.octa(hex, 96).toDataURL('image/png')); }
  // What each slot shows. While gems leave for the picture the others keep their places, and close up
  // once the last has gone; gems on their way in each show as they land.
  let shown = [], packing = null, arriving = new Map();
  function drawTray() {
    if (!G) { slotsEl.innerHTML = ''; return; }
    if (slotsEl.children.length !== G.slots) {
      slotsEl.innerHTML = Array.from({ length: G.slots }, (_, s) => `<button type="button" class="slot" data-s="${s}"></button>`).join('');
    }
    shown = packing ? packing.slots : G.tray;
    [...slotsEl.children].forEach((b, s) => {
      const g = s < shown.length ? shown[s] : -1, wait = arriving.get(s) || 0, cur = g >= 0 ? g + (wait ? '+' : '') : '';
      if ((b.dataset.g || '') !== cur) {
        b.innerHTML = g >= 0 ? `<img alt="" class="${pale(D.palette[g].hex) ? 'pale' : ''}" src="${gemURL(D.palette[g].hex)}">` : '';
        if (wait) { b.firstChild.classList.add('due'); b.firstChild.style.animationDelay = Math.round(wait) + 'ms'; }
        b.dataset.g = cur;
      }
      b.classList.toggle('on', !!(G.sel && G.sel.tray && g === G.sel.k));
      b.setAttribute('aria-label', g >= 0 ? `Gem, color ${g + 1}` : 'Empty slot');
    });
  }
  function hud() {
    trayEl.hidden = !G || G.done;
    $('#btn-next').hidden = !G || !G.done;
    $('#btn-undo').disabled = !G || G.done || !G.undo.length;
    $('#btn-fit').disabled = !G;
  }
  // Picked-up gems that can't go where you tapped shake their heads.
  let shook = -1e9;
  function shake(tray) {
    shook = now(); need();
    for (const el of tray ? [trayEl] : slotsEl.querySelectorAll('.on')) {
      if (el.animate) el.animate([0, -4, 4, -3, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: SHAKE });
    }
  }

  // ---------- the view: cs is the size of one square in CSS pixels, ox/oy where the picture starts ----------
  let W = 0, H = 0, dpr = 1, cs = 10, ox = 0, oy = 0, fitCs = 10, maxCs = 60;
  let tween = null, celebrate = null;
  let raf = 0, skyX = 0, skyY = 0;   // skyX/skyY: where the board is on the page

  // ---------- gems on the move ----------
  // Gems travel one after another, nearest first, in a stream. It's only for show: the board and tray
  // already hold the result, so taps never have to wait. Until its turn a gem is seen where it was
  // (leaving), and its new square stays empty until it lands (landing). Flights are drawn on a sheet
  // over the whole page, so they can cross from the picture to the tray.
  const SHAKE = 320;
  let flights = [], air = false;
  const leaving = new Map(), landing = new Map(), sky = $('#sky'), sctx = sky.getContext('2d');
  // Time between gems and time in the air. Big groups go quicker, so none takes much over two seconds.
  function pace(m, quick) {
    const gap = Math.min(quick ? 50 : 85, (quick ? 1000 : 1900) / m);
    return { gap, air: clamp(gap * 2.4, 120, 200) };
  }
  // m slots from s, going up or down: where each is on the page.
  function slotRun(s, m, dir) {
    return Array.from({ length: m }, (_, q) => {
      const at = s + q * dir, b = slotsEl.children[at], r = b ? b.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight, width: cs, height: cs };
      return { s: at, x: r.left + r.width / 2, y: r.top + r.height / 2, z: r.width };
    });
  }
  // Send gems of color k on their way: from squares, or from tray slots; to squares, or to tray slots.
  // `was` is the tray before gems left it. Returns how long it takes.
  function travel({ k, from, to, slots, was, quick }) {
    settleTray();
    if (calm) return 0;
    const m = (from || to).length, p = pace(m, quick), t = now(), total = p.gap * (m - 1) + p.air;
    // squares this move touches are done with any flight still on its way there
    const touched = new Set([...(from || []), ...(to || [])]);
    flights = flights.filter(f => !touched.has(f.b));
    for (const i of touched) { leaving.delete(i); landing.delete(i); }
    for (let q = 0; q < m; q++) {
      const t0 = t + q * p.gap, a = from ? from[q] : slots[q], b = to ? to[q] : slots[q];
      flights.push({ k, a, b, t0, air: p.air });
      if (from) leaving.set(a, { t0, k });
      if (to) landing.set(b, t0 + p.air); else arriving.set(b.s, t0 - t + p.air);
    }
    if (!from) {
      const kept = was.slice();
      for (const a of slots) kept[a.s] = -1;
      packing = { slots: kept, timer: setTimeout(() => { packing = null; drawTray(); }, p.gap * (m - 1) + 60) };
    }
    need();
    return total;
  }
  // The tray is about to change again: show it as it is, without what was still on its way there.
  function settleTray() {
    if (!packing && !arriving.size) return;
    if (packing) clearTimeout(packing.timer);
    packing = null;
    if (arriving.size) { arriving.clear(); flights = flights.filter(f => typeof f.b === 'number'); }
  }
  function stopFlights() { settleTray(); flights = []; leaving.clear(); landing.clear(); }

  function sizeCanvas() {
    const r = board.getBoundingClientRect();
    const wasFit = Math.abs(cs - fitCs) < .01;
    const cx = W ? (W / 2 - ox) / cs : 0, cy = H ? (H / 2 - oy) / cs : 0;
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    sky.width = Math.round(innerWidth * dpr); sky.height = Math.round(innerHeight * dpr); skyX = r.left; skyY = r.top;
    if (!G) { need(); return; }
    fitCs = Math.max(2, (Math.min(W, H) - 36) / G.n);
    maxCs = Math.max(fitCs * 1.5, 58);
    if (wasFit || cs < fitCs || G.done) fitView(false);
    else { const v = clampView({ cs, ox: W / 2 - cx * cs, oy: H / 2 - cy * cs }); ox = v.ox; oy = v.oy; }
    need();
  }
  function clampView(v) {
    const gw = G.n * v.cs, pad = Math.min(60, W * .15), padY = Math.min(60, H * .15);
    v.ox = gw <= W ? (W - gw) / 2 : clamp(v.ox, W - gw - pad, pad);
    v.oy = gw <= H ? (H - gw) / 2 : clamp(v.oy, H - gw - padY, padY);
    return v;
  }
  function fitView(animate) {
    if (!G) return;
    fitCs = Math.max(2, (Math.min(W, H) - 36) / G.n);
    maxCs = Math.max(fitCs * 1.5, 58);
    const v = clampView({ cs: fitCs, ox: 0, oy: 0 });
    if (animate) goTo(v); else { tween = null; cs = v.cs; ox = v.ox; oy = v.oy; need(); }
  }
  function goTo(v) { tween = { a: { cs, ox, oy }, b: v, t0: now(), dur: 340 }; need(); }
  function zoomAt(mx, my, newCs) {
    const wx = (mx - ox) / cs, wy = (my - oy) / cs;
    cs = clamp(newCs, fitCs, maxCs);
    ox = mx - wx * cs; oy = my - wy * cs;
    const v = clampView({ cs, ox, oy }); ox = v.ox; oy = v.oy;
    need();
  }

  // ---------- drawing ----------
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  let look = null, lookFor = null;
  function makeLook() {
    lookFor = D;
    look = D.palette.map(p => ({ tile: p.hex, hole: ART.mix(p.hex, 'k', .42), gem: ART.octa(p.hex, 128), lit: litGem(p.hex) }));
  }
  // Nearly white: a gem that can't get any brighter.
  const pale = hex => { const v = parseInt(hex.slice(1), 16); return (v >> 16 & 255) * .299 + (v >> 8 & 255) * .587 + (v & 255) * .114 > 205; };
  // The same gem catching the light, or a shade deeper when it's pale already, for the ones picked up.
  function litGem(hex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.drawImage(ART.octa(hex, 128), 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = pale(hex) ? 'rgba(20,20,50,.34)' : 'rgba(255,255,255,.44)'; g.fillRect(0, 0, 128, 128);
    return c;
  }
  function octPath(x, y, r) {
    const h = r * .4142;
    ctx.beginPath(); ctx.moveTo(x - h, y - r); ctx.lineTo(x + h, y - r); ctx.lineTo(x + r, y - h); ctx.lineTo(x + r, y + h);
    ctx.lineTo(x + h, y + r); ctx.lineTo(x - h, y + r); ctx.lineTo(x - r, y + h); ctx.lineTo(x - r, y - h); ctx.closePath();
  }
  function need() { if (!raf) raf = requestAnimationFrame(draw); }

  function draw() {
    raf = 0;
    const t = now();
    let again = false;
    if (tween) {
      const p = clamp((t - tween.t0) / tween.dur, 0, 1), e = ease(p), a = tween.a, b = tween.b;
      cs = a.cs + (b.cs - a.cs) * e; ox = a.ox + (b.ox - a.ox) * e; oy = a.oy + (b.oy - a.oy) * e;
      if (p >= 1) tween = null; else again = true;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!G) return;
    if (lookFor !== D) makeLook();
    const n = G.n, gw = n * cs;
    const m = Math.max(4, Math.min(14, cs * .5));
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#f4efe3';
    ART.roundRect(ctx, ox - m, oy - m, gw + 2 * m, gw + 2 * m, Math.min(14, m * 1.4)); ctx.fill();
    ctx.restore();

    const c0 = Math.max(0, Math.floor(-ox / cs)), c1 = Math.min(n - 1, Math.floor((W - ox) / cs));
    const r0 = Math.max(0, Math.floor(-oy / cs)), r1 = Math.min(n - 1, Math.floor((H - oy) / cs));
    const held = new Set(G.sel && G.sel.cells && !G.done ? G.sel.cells : []), sway = t - shook < SHAKE ? Math.sin((t - shook) / SHAKE * Math.PI * 5) * cs * .16 : 0;
    if (held.size) again = !calm || sway !== 0;
    // Square edges land on whole screen pixels, so no lines show between them.
    const edge = v => Math.round(v * dpr) / dpr;
    for (let r = r0; r <= r1; r++) {
      const y = oy + r * cs, y0 = edge(y), y1 = edge(y + cs);
      for (let c = c0; c <= c1; c++) {
        const i = r * n + c, k = D.cells[i], x = ox + c * cs, x0 = edge(x);
        let g = G.board[i];
        if (landing.has(i)) { if (t < landing.get(i)) g = -1; else landing.delete(i); }
        if (leaving.has(i)) { if (t < leaving.get(i).t0) g = leaving.get(i).k; else leaving.delete(i); }
        // the square's own color, seen around the gem's cut corners
        ctx.fillStyle = look[k].tile; ctx.fillRect(x0, y0, edge(x + cs) - x0, y1 - y0);
        if (g >= 0 && !held.has(i)) { ctx.drawImage(look[g].gem, x, y, cs, cs); continue; }
        // empty, or its gem is in hand: a dark socket the shape of a gem
        octPath(x + cs / 2, y + cs / 2, cs * .38);
        ctx.fillStyle = look[k].hole; ctx.fill();
      }
    }
    // Picked-up gems float over their squares and glimmer, a wave running through the patch.
    for (const i of held) {
      const c = i % n, r = Math.floor(i / n);
      if (c < c0 || c > c1 || r < r0 || r > r1 || landing.has(i)) continue;
      const wave = calm ? 1 : .5 + .5 * Math.sin(t / 210 - (c + r) * .55), g = look[G.board[i]];
      const x = ox + c * cs + sway, y = oy + r * cs - cs * (.1 + .12 * wave);
      ctx.drawImage(g.gem, x, y, cs, cs);
      ctx.globalAlpha = .4 + .6 * wave; ctx.drawImage(g.lit, x, y, cs, cs); ctx.globalAlpha = 1;
    }
    if (flights.length || air) { drawFlights(t); again = true; }
    if (celebrate) again = drawCelebration(t) || again;
    if (again) need();
  }

  function drawFlights(t) {
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.clearRect(0, 0, innerWidth, innerHeight);
    flights = flights.filter(f => t < f.t0 + f.air);
    air = flights.length > 0;
    const n = G.n, spot = p => typeof p === 'number' ? { x: skyX + ox + (p % n + .5) * cs, y: skyY + oy + (Math.floor(p / n) + .5) * cs, z: cs } : p;
    for (const f of flights) {
      if (t < f.t0 && typeof f.a === 'number') continue;   // still on its square
      const e = ease(clamp((t - f.t0) / f.air, 0, 1)), a = spot(f.a), b = spot(f.b), z = a.z + (b.z - a.z) * e;
      sctx.drawImage(look[f.k].gem, a.x + (b.x - a.x) * e - z / 2, a.y + (b.y - a.y) * e - z / 2, z, z);
    }
  }

  function drawCelebration(t) {
    const e = (t - celebrate.t0) / 2600;
    if (e >= 1) { celebrate = null; return false; }
    if (e < 0) return true;
    const n = G.n, gw = n * cs;
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, gw, gw); ctx.clip();
    const s = -0.4 + e * 1.8, g = ctx.createLinearGradient(ox + s * gw - gw * .3, oy, ox + s * gw + gw * .3, oy + gw * .6);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(ox, oy, gw, gw);
    for (const tw of celebrate.stars) {
      const a = Math.sin(clamp((e - tw.d) / .35, 0, 1) * Math.PI);
      if (a <= 0) continue;
      const x = ox + tw.x * gw, y = oy + tw.y * gw, r = Math.max(5, cs * .9) * (.6 + a * .6);
      ctx.globalAlpha = a; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
    }
    ctx.restore();
    return true;
  }

  function cellAt(x, y) {
    const c = Math.floor((x - ox) / cs), r = Math.floor((y - oy) / cs);
    if (c < 0 || r < 0 || c >= G.n || r >= G.n) return -1;
    return r * G.n + c;
  }

  function finish(ms) {
    const g = G;
    G.done = true; G.sel = null;
    markDone(); save();
    setTimeout(() => {
      if (G !== g) return;
      hud(); fitView(true);
      const stars = [];
      for (let k = 0; k < 26; k++) stars.push({ x: Math.random(), y: Math.random(), d: Math.random() * .6 });
      celebrate = { t0: now() + 350, stars };
      need();
    }, ms + 60);
  }

  // ---------- touch, mouse and pinch: one finger moves the picture or taps, two fingers zoom ----------
  const pts = new Map();
  let mode = null, last = null, downAt = 0, moved = false, pinch = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  cv.addEventListener('pointerdown', e => {
    if (!G) return;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const p = pos(e);
    pts.set(e.pointerId, p);
    tween = null;
    if (pts.size === 1) { downAt = now(); moved = false; last = p; mode = 'pan'; }
    else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pinch = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), cs, wx: (mx - ox) / cs, wy: (my - oy) / cs };
      mode = 'pinch'; moved = true;
    }
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const p = pos(e);
    pts.set(e.pointerId, p);
    if (mode === 'pan') {
      if (Math.abs(p.x - last.x) + Math.abs(p.y - last.y) > 0) {
        if (Math.hypot(p.x - last.x, p.y - last.y) > 3 || moved) {
          moved = true;
          const v = clampView({ cs, ox: ox + p.x - last.x, oy: oy + p.y - last.y }); ox = v.ox; oy = v.oy;
          last = p; need();
        }
      }
    } else if (mode === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      cs = clamp(pinch.cs * d / pinch.d, fitCs, maxCs);
      const v = clampView({ cs, ox: mx - pinch.wx * cs, oy: my - pinch.wy * cs }); ox = v.ox; oy = v.oy;
      need();
    }
  });
  function up(e) {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (pts.size === 1) { mode = 'pan'; last = [...pts.values()][0]; return; }
    if (pts.size > 0) return;
    if (!moved && now() - downAt < 500 && e.type === 'pointerup') {
      const i = cellAt(p.x, p.y);
      if (i >= 0) tapSquare(i);
      else if (G && G.sel) pick(null);
    }
    mode = null; pinch = null;
  }
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => {
    if (!G) return;
    e.preventDefault(); tween = null;
    const p = pos(e);
    if (e.ctrlKey || e.metaKey) zoomAt(p.x, p.y, cs * Math.exp(-e.deltaY * .01));
    else { const v = clampView({ cs, ox: ox - e.deltaX, oy: oy - e.deltaY }); ox = v.ox; oy = v.oy; need(); }
  }, { passive: false });

  // ---------- buttons ----------
  trayEl.addEventListener('click', e => {
    const b = e.target.closest('.slot');
    tapTray(b ? +b.dataset.s : Infinity);
  });
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-fit').addEventListener('click', () => fitView(true));
  $('#btn-next').addEventListener('click', () => showGallery(true));
  // The home button quits: the picture is dropped, not kept.
  $('#btn-home').addEventListener('click', () => {
    quitting = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
    location.href = './';
  });

  // ---------- choosing a picture ----------
  function openSheet(html, dismissable) {
    sheet.innerHTML = html;
    overlay.hidden = false;
    overlay.dataset.dismiss = dismissable ? '1' : '';
    requestAnimationFrame(() => overlay.classList.add('show'));
    sheet.scrollTop = 0;
  }
  function closeSheet() { overlay.classList.remove('show'); overlay.hidden = true; sheet.textContent = ''; galleryJob++; }

  let size = SIZES.some(s => s.key === load(SIZE_KEY, 's')) ? load(SIZE_KEY, 's') : 's';
  let galleryJob = 0;
  const TICK = '<span class="tick"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>';
  // A little block of gems, more of them for a bigger picture.
  const sizeIcon = m => {
    let h = '';
    const w = 24 / m, r = w * .43, q = r * .4142;
    for (let k = 0; k < m * m; k++) {
      const x = (k % m + .5) * w, y = (Math.floor(k / m) + .5) * w;
      h += `M${x - q} ${y - r}h${2 * q}L${x + r} ${y - q}v${2 * q}L${x + q} ${y + r}h${-2 * q}L${x - r} ${y + q}v${-2 * q}Z`;
    }
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${h}"/></svg>`;
  };
  function showGallery(fromGame) {
    const sz = SIZES.find(s => s.key === size), done = doneList();
    openSheet(`
      <div class="top">
        <div class="seg" role="group" aria-label="Picture size">${SIZES.map((s, k) => `<button type="button" data-size="${s.key}" class="${s.key === size ? 'on' : ''}" aria-pressed="${s.key === size}" aria-label="${s.name}, ${s.n} by ${s.n}">${sizeIcon(k + 2)}</button>`).join('')}</div>
        ${fromGame ? '<button type="button" class="shut" data-act="close" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' : ''}
      </div>
      <div class="pics">${PICS.map(p => { const ok = done.indexOf(p.id + ':' + sz.n) >= 0; return `<button type="button" class="pic" data-pic="${p.id}" aria-label="${esc(p.name)}${ok ? ', sorted' : ''}"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">${ok ? TICK : ''}</button>`; }).join('')}</div>`, !!fromGame);
    const job = ++galleryJob, imgs = [...sheet.querySelectorAll('.pic img')];
    let k = 0;
    const step = () => {
      if (job !== galleryJob) return;
      const until = now() + 24;
      while (k < imgs.length && now() < until) { imgs[k].src = thumb(k, sz.n, 288); k++; }
      if (k < imgs.length) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  overlay.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) { if (overlay.dataset.dismiss && e.target === overlay) closeSheet(); return; }
    if (btn.dataset.size) {
      size = btn.dataset.size; keep(SIZE_KEY, size);
      showGallery(overlay.dataset.dismiss === '1');
      return;
    }
    if (btn.dataset.pic) {
      const sz = SIZES.find(s => s.key === size);
      closeSheet();
      start(+btn.dataset.pic, sz.n);
      return;
    }
    if (btn.dataset.act === 'close') closeSheet();
  });

  // ---------- keep things tidy ----------
  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls')) e.preventDefault(); }, { passive: false });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  let rt = 0;
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(sizeCanvas, 40); }).observe(board);
  window.addEventListener('orientationchange', () => setTimeout(sizeCanvas, 250));
  sizeCanvas();

  // ---------- start ----------
  // A saved picture is only here when the page reloaded mid-game (the menu clears it), so pick it back up.
  // One from the older rules, or that doesn't hold exactly the picture's gems, is dropped.
  function fitsPicture(sv) {
    if (!sv || sv.v !== 2 || !PICS[sv.id] || !SIZES.some(s => s.n === sv.n) || typeof sv.b !== 'string' || sv.b.length !== sv.n * sv.n ||
        typeof sv.t !== 'string' || sv.t.length > ENG.slots(sv.n) || !Array.isArray(sv.u) || !(sv.m >= 0)) return false;
    const left = ENG.grid(sv.id, sv.n).palette.map(p => p.count);
    for (const ch of sv.b + sv.t) {
      if (ch === '.') continue;
      const g = dec(ch);
      if (!(g >= 0 && g < left.length) || --left[g] < 0) return false;
    }
    return left.every(v => v === 0);
  }
  const saved = load(SAVE_KEY, null);
  if (fitsPicture(saved)) {
    start(saved.id, saved.n, saved);
  } else {
    hud();
    showGallery(false);
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) { /* not allowed here */ }
  }

  window.__sort = { get state() { return G; }, get busy() { return flights.length; }, get shown() { return shown; }, get grid() { return D; }, get wrong() { return wrong; }, start, tapSquare, tapTray, undo, get view() { return { cs, ox, oy, W, H, fitCs }; } };
})();
