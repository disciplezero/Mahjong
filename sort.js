/* Sparkle Sort: a gem picture where every gem starts on the wrong color. Pick up a patch of
   touching gems, use the tray to hold some, and set them down on squares of their own color until
   the picture is right. The rules are in sort-engine.js; this is the page. */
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
  const trayEl = $('#tray'), slotsEl = $('#slots'), tip = $('#tray-tip');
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
      if (c >= 7) { g.drawImage(ART.octa(hex, 32), x, y, c, c); continue; }
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x, y, c - 1, 1); g.fillRect(x, y, 1, c - 1);
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x + c - 1, y, 1, c); g.fillRect(x, y + c - 1, c, 1);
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
    celebrate = null; pulses = []; flashes = []; tween = null; flights = []; landing.clear(); mark = null;
    count();
    $('#hud-name').textContent = PICS[id].name;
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
    count(); mark = null;
  }
  function after(fresh) {
    drawTray(fresh); hud(); need();
    if (wrong === 0) finish();
    save();
  }

  // Set down as many of the picked-up gems as the space around square i has room for.
  function setDown(i) {
    const { k } = G.sel, to = ENG.room(D, G.board, i), tray = G.tray.slice();
    if (G.sel.tray) {
      const m = Math.min(to.length, inTray(k)), first = tray.indexOf(k);
      const from = Array.from({ length: m }, (_, q) => slotSpot(first + q));
      tray.splice(first, m);
      to.length = m;
      commit([], to, k, tray);
      fly(from, to, k);
      G.sel = tray.indexOf(k) >= 0 ? { k, tray: true } : null;
    } else {
      const from = G.sel.cells.slice(0, to.length), left = G.sel.cells.slice(from.length);
      to.length = from.length;
      commit(from, to, k, tray);
      fly(from, to, k);
      G.sel = left.length ? { k, cells: ENG.group(D, G.board, left[0]), rest: true } : null;   // what didn't fit stays picked up
    }
    after();
  }
  // Move as many of the picked-up gems as fit into the tray, next to any of the same color.
  function setAside() {
    const { k, cells } = G.sel, m = Math.min(free(), cells.length);
    if (!m) { toast('The tray is full'); nudge(trayEl); return; }
    const from = cells.slice(0, m), tray = G.tray.slice(), last = tray.lastIndexOf(k), at = last < 0 ? tray.length : last + 1;
    tray.splice(at, 0, ...new Array(m).fill(k));
    commit(from, [], k, tray);
    G.sel = null;
    after({ at, m });
    fly(from, from.map((_, q) => slotSpot(at + q)), k);
    if (m < cells.length) toast(`${m} of ${cells.length} fit in the tray`);
  }

  function undo() {
    if (!G || G.done) return;
    if (!G.undo.length) { toast('Nothing to undo'); return; }
    const [at, tray] = G.undo.pop();
    for (let q = at.length - 2; q >= 0; q -= 2) G.board[at[q]] = at[q + 1];
    G.tray = tray; G.sel = null; G.moves--;
    flights = []; landing.clear(); mark = null;
    count(); drawTray(); hud(); need(); save();
  }

  function pick(sel) { G.sel = sel; mark = null; drawTray(); need(); }

  // ---------- taps ----------
  let tipsLeft = 2;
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
      if (sel.k === D.cells[i]) setDown(i);
      else {
        flashes.push({ i, t0: now() }); need();
        if (tipsLeft > 0) { tipsLeft--; toast('That square needs gems of its own color'); }
      }
      return;
    }
    // Nothing picked up: pick up gems that fit here. Tap the square again to set them down.
    const s = bestFit(i);
    if (!s) return;
    pick(s);
    if (s.cells) pulses.push({ i: s.cells[0], t0: now() });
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
    const g = s < G.tray.length ? G.tray[s] : -1, sel = G.sel;
    // With gems just picked up, anywhere on the tray takes them. Ones left over from a move only go on an
    // empty part, so a tap on a gem in the tray still picks that up.
    if (sel && sel.cells && (g < 0 || (free() && !sel.rest))) { setAside(); return; }
    if (g < 0 || (sel && sel.tray && sel.k === g)) { if (sel && sel.tray) pick(null); return; }
    pick({ k: g, tray: true });
  }

  // ---------- top bar and tray ----------
  let gemSrc = {};
  function gemURL(hex) { return gemSrc[hex] || (gemSrc[hex] = ART.octa(hex, 96).toDataURL('image/png')); }
  // fresh: the gems that have just arrived, { at, m }, which drop in one after another
  function drawTray(fresh) {
    if (!G) { slotsEl.innerHTML = ''; return; }
    if (slotsEl.children.length !== G.slots) {
      slotsEl.innerHTML = Array.from({ length: G.slots }, (_, s) => `<button type="button" class="slot" data-s="${s}"></button>`).join('');
    }
    const lifted = !!(G.sel && G.sel.cells), used = G.tray.length, kinds = {};
    [...slotsEl.children].forEach((b, s) => {
      const g = s < used ? G.tray[s] : -1, cur = g >= 0 ? String(g) : '', isNew = fresh && s >= fresh.at && s < fresh.at + fresh.m;
      if ((b.dataset.g || '') !== cur || isNew) {
        b.innerHTML = g >= 0 ? `<img alt="" src="${gemURL(D.palette[g].hex)}">` : '';
        if (isNew) { b.firstChild.className = 'drop'; b.firstChild.style.animationDelay = (calm ? 0 : FLY - 90 + lag(s - fresh.at, fresh.m)) + 'ms'; }
        b.dataset.g = cur;
      }
      b.classList.toggle('on', !!(G.sel && G.sel.tray && g === G.sel.k));
      b.setAttribute('aria-label', g >= 0 ? `Gem, color ${g + 1}` : 'Empty slot');
      if (g >= 0) kinds[g] = 1;
    });
    trayEl.classList.toggle('want', lifted && free() > 0);
    trayEl.classList.toggle('full', !free());
    const m = lifted ? G.sel.cells.length : 0, they = m === 1 ? 'it' : 'them';
    tip.textContent = lifted ? (free() ? `${m} picked up. Tap an empty square of that color, or tap here to hold ${they}` : 'The tray is full: find empty squares of that color')
      : G.sel ? 'Tap an empty square of that color'
      : used ? `${used} of ${G.slots} slots used` : 'Tap any gem that sits on the wrong color';
  }
  function hud() {
    $('#count').textContent = G ? (G.done ? 'Done' : `${wrong} to sort`) : '';
    trayEl.hidden = !G || G.done;
    $('#btn-next').hidden = !G || !G.done;
    $('#btn-undo').disabled = !G || G.done;
    $('#btn-hint').disabled = !G || G.done;
    $('#btn-fit').disabled = !G;
  }
  function nudge(el) {
    if (!el.animate) return;
    el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 260 });
  }

  // Shows a good next move: which gems to pick up, and where they go.
  function hint() {
    if (!G || G.done) return;
    clearHint();
    const h = ENG.hint(D, G.board, G.tray);
    if (!h) return;
    if (G.sel) pick(null);
    const n = G.n, from = h.from === 'tray' ? [] : ENG.group(D, G.board, h.from), to = h.to === 'tray' ? [] : ENG.room(D, G.board, h.to);
    if (h.to === 'tray') toast(from.length > 1 ? 'Lift these gems into the tray' : 'Lift this gem into the tray');
    const pts = [h.from, h.to].filter(p => p !== 'tray');
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { const c = p % n, r = Math.floor(p / n); x0 = Math.min(x0, c); y0 = Math.min(y0, r); x1 = Math.max(x1, c + 1); y1 = Math.max(y1, r + 1); }
    const inView = ox + x0 * cs >= 0 && oy + y0 * cs >= 0 && ox + x1 * cs <= W && oy + y1 * cs <= H;
    if (!inView) {
      const zc = clamp(Math.min(cs, Math.min(W, H) / (Math.max(x1 - x0, y1 - y0) + 4)), fitCs, maxCs);
      goTo(clampView({ cs: zc, ox: W / 2 - (x0 + x1) / 2 * zc, oy: H / 2 - (y0 + y1) / 2 * zc }));
    }
    mark = { from, to, t0: now() };
    for (const p of pts) pulses.push({ i: p, t0: now() + 250 });
    if (h.from === 'tray') [...slotsEl.children].forEach((b, s) => { if (G.tray[s] === h.k) b.classList.add('hint'); });
    hintTimer = setTimeout(clearHint, MARK);
    need();
  }
  let hintTimer = 0;
  function clearHint() { clearTimeout(hintTimer); mark = null; need(); slotsEl.querySelectorAll('.hint').forEach(b => b.classList.remove('hint')); }

  // ---------- the view: cs is the size of one square in CSS pixels, ox/oy where the picture starts ----------
  let W = 0, H = 0, dpr = 1, cs = 10, ox = 0, oy = 0, fitCs = 10, maxCs = 60;
  let tween = null, celebrate = null, pulses = [], flashes = [];
  let raf = 0, accent = '#ffcf4a';

  // ---------- gems on the move ----------
  // Flights are only for show: the board already has the gem. landing says when a square's gem has arrived.
  const FLY = 260, MARK = 2200;
  let flights = [], mark = null;
  const landing = new Map();
  const lag = (q, m) => q * Math.min(16, 220 / m);
  // Where a tray slot is, in canvas pixels.
  function slotSpot(s) {
    const b = slotsEl.children[s], r = cv.getBoundingClientRect();
    if (!b) return { x: W / 2, y: H };
    const q = b.getBoundingClientRect();
    return { x: q.left - r.left + q.width / 2, y: q.top - r.top + q.height / 2 };
  }
  // from and to are squares or spots, one for each gem.
  function fly(from, to, k) {
    if (calm) return;
    const t = now();
    from.forEach((a, q) => {
      const t0 = t + lag(q, from.length), b = to[q];
      flights.push({ k, a, b, t0 });
      if (typeof b === 'number') landing.set(b, t0 + FLY);
    });
    need();
  }

  function sizeCanvas() {
    const r = board.getBoundingClientRect();
    const wasFit = Math.abs(cs - fitCs) < .01;
    const cx = W ? (W / 2 - ox) / cs : 0, cy = H ? (H / 2 - oy) / cs : 0;
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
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
    look = D.palette.map(p => ({ tile: p.hex, hole: ART.mix(p.hex, 'k', .42), rim: ART.mix(p.hex, 'w', .3), gem: ART.octa(p.hex, 128) }));
  }
  function octPath(x, y, r) {
    const h = r * .4142;
    ctx.beginPath(); ctx.moveTo(x - h, y - r); ctx.lineTo(x + h, y - r); ctx.lineTo(x + r, y - h); ctx.lineTo(x + r, y + h);
    ctx.lineTo(x + h, y + r); ctx.lineTo(x - h, y + r); ctx.lineTo(x - r, y + h); ctx.lineTo(x - r, y - h); ctx.closePath();
  }
  // A line around a patch of squares.
  function outline(cells, color, width) {
    const n = G.n, set = new Set(cells), path = () => {
      ctx.beginPath();
      for (const i of cells) {
        const c = i % n, x = ox + c * cs, y = oy + Math.floor(i / n) * cs;
        if (!set.has(i - n)) { ctx.moveTo(x, y); ctx.lineTo(x + cs, y); }
        if (!set.has(i + n)) { ctx.moveTo(x, y + cs); ctx.lineTo(x + cs, y + cs); }
        if (c === 0 || !set.has(i - 1)) { ctx.moveTo(x, y); ctx.lineTo(x, y + cs); }
        if (c === n - 1 || !set.has(i + 1)) { ctx.moveTo(x + cs, y); ctx.lineTo(x + cs, y + cs); }
      }
    };
    ctx.lineCap = 'round';
    path(); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = width + 2.5; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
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
    ctx.fillStyle = '#cfc7b3'; ctx.fillRect(ox, oy, gw, gw);

    const c0 = Math.max(0, Math.floor(-ox / cs)), c1 = Math.min(n - 1, Math.floor((W - ox) / cs));
    const r0 = Math.max(0, Math.floor(-oy / cs)), r1 = Math.min(n - 1, Math.floor((H - oy) / cs));
    const gap = cs > 8 ? Math.min(1, cs * .04) : 0;
    const selK = G.sel && !G.done ? G.sel.k : -1, glow = .5 + .5 * Math.sin(t / 260);
    if (selK >= 0) again = true;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * n + c, k = D.cells[i], x = ox + c * cs, y = oy + r * cs;
        let g = G.board[i];
        if (landing.has(i)) { if (t < landing.get(i)) g = -1; else landing.delete(i); }
        // the square's own color, seen around the gem's cut corners
        ctx.fillStyle = look[k].tile; ctx.fillRect(x, y, cs - gap, cs - gap);
        if (g >= 0) { ctx.drawImage(look[g].gem, x, y, cs, cs); continue; }
        // empty: a dark socket the shape of a gem
        octPath(x + cs / 2, y + cs / 2, cs * .38);
        ctx.fillStyle = look[k].hole; ctx.fill();
        ctx.lineWidth = Math.max(.7, cs * .05); ctx.strokeStyle = look[k].rim; ctx.stroke();
        if (selK === k) {
          octPath(x + cs / 2, y + cs / 2, cs * .38);
          ctx.globalAlpha = .35 + .65 * glow; ctx.strokeStyle = accent; ctx.lineWidth = Math.max(1.5, cs * .12); ctx.stroke(); ctx.globalAlpha = 1;
        }
      }
    }
    if (G.sel && G.sel.cells && !G.done) outline(G.sel.cells, accent, Math.max(2, cs * .13));
    if (mark) {
      if (t - mark.t0 > MARK) mark = null;
      else {
        ctx.globalAlpha = .4 + .6 * glow;
        if (mark.from.length) outline(mark.from, accent, Math.max(2, cs * .13));
        if (mark.to.length) outline(mark.to, '#ffffff', Math.max(2, cs * .13));
        ctx.globalAlpha = 1; again = true;
      }
    }
    if (flights.length) {
      const spot = p => typeof p === 'number' ? { x: ox + (p % n + .5) * cs, y: oy + (Math.floor(p / n) + .5) * cs } : p;
      flights = flights.filter(f => t < f.t0 + FLY);
      for (const f of flights) {
        const e = ease(clamp((t - f.t0) / FLY, 0, 1)), a = spot(f.a), b = spot(f.b);
        ctx.drawImage(look[f.k].gem, a.x + (b.x - a.x) * e - cs / 2, a.y + (b.y - a.y) * e - cs / 2, cs, cs);
      }
      again = true;
    }
    pulses = pulses.filter(p => t - p.t0 < 1400);
    for (const p of pulses) {
      if (t < p.t0) { again = true; continue; }
      const e = (t - p.t0) / 1400, x = ox + (p.i % n + .5) * cs, y = oy + (Math.floor(p.i / n) + .5) * cs;
      ctx.strokeStyle = accent; ctx.globalAlpha = 1 - e; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, cs * (.7 + e * 1.6), 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1; again = true;
    }
    flashes = flashes.filter(f => t - f.t0 < 450);
    for (const f of flashes) {
      ctx.strokeStyle = 'rgba(214,40,40,' + (1 - (t - f.t0) / 450).toFixed(2) + ')'; ctx.lineWidth = Math.max(2, cs * .12);
      ctx.strokeRect(ox + (f.i % n) * cs + 1, oy + Math.floor(f.i / n) * cs + 1, cs - 2, cs - 2);
      again = true;
    }
    if (celebrate) again = drawCelebration(t) || again;
    if (again) need();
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

  function finish() {
    G.done = true; G.sel = null;
    markDone(); save(); hud();
    fitView(true);
    const stars = [];
    for (let k = 0; k < 26; k++) stars.push({ x: Math.random(), y: Math.random(), d: Math.random() * .6 });
    celebrate = { t0: now() + 600, stars };
    need();
    setTimeout(showDone, 2300);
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
  $('#btn-hint').addEventListener('click', hint);
  $('#btn-fit').addEventListener('click', () => fitView(true));
  $('#btn-next').addEventListener('click', () => showGallery(true));
  // The home button quits: the picture is dropped, not kept.
  $('#btn-home').addEventListener('click', () => {
    quitting = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
    location.href = './';
  });

  // ---------- messages ----------
  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
  }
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
  function showGallery(fromGame) {
    const sz = SIZES.find(s => s.key === size), done = doneList();
    const cnt = PICS.filter(p => done.indexOf(p.id + ':' + sz.n) >= 0).length;
    openSheet(`
      <h2>Sparkle Sort</h2>
      <p class="lede">Every gem starts on the wrong color, and the corners of each square show the color it needs. Tap a gem to pick it up with every gem of its color it's touching. Then tap an empty square of that color, or the tray to hold them. As many move as there's room for, and the tray holds ${ENG.slots(sz.n)} at this size. Pinch with two fingers to zoom.</p>
      <div class="seg" role="group" aria-label="Picture size">${SIZES.map(s => `<button type="button" data-size="${s.key}" class="${s.key === size ? 'on' : ''}" aria-pressed="${s.key === size}">${s.name}<small>${s.n} by ${s.n}</small></button>`).join('')}</div>
      <div class="pics">${PICS.map(p => `<button type="button" class="pic" data-pic="${p.id}"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">${done.indexOf(p.id + ':' + sz.n) >= 0 ? TICK : ''}<span>${esc(p.name)}</span></button>`).join('')}</div>
      <p class="stats">${cnt ? `You've sorted ${cnt} of ${PICS.length} pictures at this size.` : `${PICS.length} pictures to sort.`}</p>
      <div class="row">
        ${fromGame ? '<button class="ghost" data-act="close">Back</button>' : ''}
        <button class="ghost" data-theme-open>Change theme</button>
      </div>`, !!fromGame);
    const job = ++galleryJob, imgs = [...sheet.querySelectorAll('.pic img')];
    let k = 0;
    const step = () => {
      if (job !== galleryJob) return;
      const until = now() + 24;
      while (k < imgs.length && now() < until) { imgs[k].src = thumb(k, sz.n, 180); k++; }
      if (k < imgs.length) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function showDone() {
    if (!G || !G.done) return;
    const sz = SIZES.find(s => s.n === G.n), done = doneList();
    const cnt = PICS.filter(p => done.indexOf(p.id + ':' + G.n) >= 0).length;
    openSheet(`
      <img class="done-art" alt="" src="${thumb(G.id, G.n, 360)}">
      <h2>All sorted!</h2>
      <p class="lede">Every gem in ${esc(PICS[G.id].name)} is on its own color, in ${G.moves} moves.</p>
      <p class="stats">You've sorted ${cnt} of ${PICS.length} pictures${sz ? ' at ' + sz.name.toLowerCase() + ' size' : ''}.</p>
      <div class="row">
        <button class="primary" data-act="new">New picture</button>
        <button class="ghost" data-act="close">Admire it</button>
      </div>`, true);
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
    const act = btn.dataset.act;
    if (act === 'new') showGallery(true);
    else if (act === 'close') closeSheet();
  });

  // ---------- keep things tidy ----------
  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls')) e.preventDefault(); }, { passive: false });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  function readAccent() { const a = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); if (a) accent = a; need(); }
  document.addEventListener('themechange', readAccent);
  readAccent();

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

  window.__sort = { get state() { return G; }, get grid() { return D; }, get wrong() { return wrong; }, start, tapSquare, tapTray, undo, hint, get view() { return { cs, ox, oy, W, H, fitCs }; } };
})();
