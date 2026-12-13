/* Sparkle Sort: a gem picture with many gems on the wrong color. Lift them off, use the tray to
   hold a few, and set each gem down on a square of its own color until the picture is right. */
(function () {
  'use strict';
  const ART = window.GemArt, PICS = ART.PICTURES;
  const SIZES = [
    { key: 's', name: 'Small', n: 20 },
    { key: 'm', name: 'Medium', n: 26 },
    { key: 'l', name: 'Large', n: 32 }
  ];
  const TRAY = 8;          // slots in the tray
  const MIXED = 0.45;      // share of squares that start with a gem of another color
  const SAME = 66;         // colors closer than this are one color here, so every gem can be told apart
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
  // A place is a number: 0 and up is a square on the picture, -1 and down is a tray slot (-1 is slot 0).
  // G.board[i] is the color of the gem on square i, or -1 when it's empty. G.tray[s] the same for a slot.
  let G = null, D = null, quitting = false;
  let wrong = 0;           // squares whose gem isn't the right color yet (empty ones count)
  let placedAt = null;     // when a gem landed on its own color, for its little pop

  // The picture as squares, with colors that are too alike to tell apart on a small gem merged into one.
  const gridCache = {};
  function sortGrid(id, n) {
    const key = id + ':' + n;
    if (gridCache[key]) return gridCache[key];
    const g = ART.grid(id, n);
    const rgb = h => { const v = parseInt(h.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
    const dist = (a, b) => {
      const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b), rm = (r1 + r2) / 2;
      return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
    };
    const pal = g.palette.map((p, k) => ({ hex: p.hex, count: p.count, into: k }));
    const root = k => { while (pal[k].into !== k) k = pal[k].into; return k; };
    for (;;) {
      let best = null, bd = SAME;
      for (let a = 0; a < pal.length; a++) for (let b = a + 1; b < pal.length; b++) {
        if (root(a) !== a || root(b) !== b) continue;
        const d = dist(pal[a].hex, pal[b].hex);
        if (d < bd) { bd = d; best = [a, b]; }
      }
      if (!best) break;
      const [a, b] = pal[best[0]].count >= pal[best[1]].count ? best : [best[1], best[0]];
      pal[b].into = a; pal[a].count += pal[b].count;
    }
    const keepK = pal.map((p, k) => k).filter(k => root(k) === k), num = {};
    keepK.forEach((k, i) => { num[k] = i; });
    const cells = new Uint8Array(g.cells.length), palette = keepK.map(k => ({ key: g.palette[k].key, hex: pal[k].hex, count: 0 }));
    for (let i = 0; i < cells.length; i++) { cells[i] = num[root(g.cells[i])]; palette[cells[i]].count++; }
    return (gridCache[key] = { n, cells, palette });
  }

  // The finished picture in this game's colors, for the gallery.
  const thumbCache = {};
  function thumb(id, n, px) {
    const key = id + ':' + n + ':' + px;
    if (thumbCache[key]) return thumbCache[key];
    const c = Math.max(2, Math.round(px / n)), d = sortGrid(id, n), cvs = document.createElement('canvas');
    cvs.width = cvs.height = c * n;
    const g = cvs.getContext('2d');
    for (let i = 0; i < d.cells.length; i++) {
      const x = (i % n) * c, y = Math.floor(i / n) * c, hex = d.palette[d.cells[i]].hex;
      if (c >= 7) { g.drawImage(ART.gem(hex, 32), x, y, c, c); continue; }
      g.fillStyle = hex; g.fillRect(x, y, c, c);
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x, y, c - 1, 1); g.fillRect(x, y, 1, c - 1);
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x + c - 1, y, 1, c); g.fillRect(x, y + c - 1, c, 1);
    }
    return (thumbCache[key] = cvs.toDataURL('image/png'));
  }

  const isTray = p => p < 0, slotOf = p => -p - 1, trayPlace = s => -s - 1;
  const gemAt = p => isTray(p) ? G.tray[slotOf(p)] : G.board[p];
  function put(p, g) { if (isTray(p)) G.tray[slotOf(p)] = g; else G.board[p] = g; }

  function deal(id, n) {
    const d = sortGrid(id, n), N = n * n, b = Int16Array.from(d.cells);
    // Pick some squares and shuffle their gems among them, so most land on another color.
    const pick = [];
    for (let i = 0; i < N; i++) if (Math.random() < MIXED) pick.push(i);
    const gems = pick.map(i => b[i]);
    for (let k = gems.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [gems[k], gems[j]] = [gems[j], gems[k]]; }
    for (let pass = 0; pass < 4; pass++) {
      for (let a = 0; a < pick.length; a++) {
        if (gems[a] !== d.cells[pick[a]]) continue;
        for (let tries = 0; tries < 12; tries++) {
          const c = Math.floor(Math.random() * pick.length);
          if (gems[c] !== d.cells[pick[a]] && gems[a] !== d.cells[pick[c]]) { [gems[a], gems[c]] = [gems[c], gems[a]]; break; }
        }
      }
    }
    pick.forEach((i, a) => { b[i] = gems[a]; });
    return b;
  }

  function start(id, n, saved) {
    D = sortGrid(id, n);
    G = { id, n, board: null, tray: new Array(TRAY).fill(-1), sel: null, undo: [], done: false };
    if (saved) {
      G.board = Int16Array.from(saved.b, ch => ch === '.' ? -1 : ch.charCodeAt(0) - 48);
      G.tray = Array.from(saved.t, ch => ch === '.' ? -1 : ch.charCodeAt(0) - 48);
      G.undo = Array.isArray(saved.u) ? saved.u : [];
      G.done = !!saved.done;
    } else G.board = deal(id, n);
    placedAt = new Float64Array(n * n);
    celebrate = null; pulses = []; flashes = []; tween = null;
    count();
    $('#hud-name').textContent = PICS[id].name;
    drawTray(); hud();
    fitView(false);
    save();
  }

  function count() { wrong = 0; for (let i = 0; i < G.board.length; i++) if (G.board[i] !== D.cells[i]) wrong++; }

  function save() {
    if (quitting || !G) return;
    const enc = g => g < 0 ? '.' : String.fromCharCode(48 + g);
    let b = '';
    for (let i = 0; i < G.board.length; i++) b += enc(G.board[i]);
    keep(SAVE_KEY, { id: G.id, n: G.n, b, t: G.tray.map(enc).join(''), u: G.undo.slice(-400), done: G.done });
  }

  const doneList = () => load(DONE_KEY, []);
  function markDone() {
    const k = G.id + ':' + G.n, d = doneList();
    if (d.indexOf(k) < 0) { d.push(k); keep(DONE_KEY, d); }
  }

  // ---------- moves ----------
  function fits(g, i) { return g >= 0 && i >= 0 && G.board[i] < 0 && D.cells[i] === g; }
  function freeSlot() { return G.tray.indexOf(-1); }

  function move(from, to, undoing) {
    const g = gemAt(from);
    put(to, g); put(from, -1);
    if (!isTray(to) && g === D.cells[to]) { wrong--; placedAt[to] = now(); }
    if (!isTray(from) && g === D.cells[from]) wrong++;
    if (!undoing) G.undo.push([from, to]);
    G.sel = null;
    drawTray(); hud(); need();
    if (!undoing) {
      if (wrong === 0) finish();
      else if (stuck()) { toast('No moves left. Tap Undo to take some back.'); nudge($('#btn-undo')); }
    }
    save();
  }

  // Stuck: nowhere to set a gem aside and nothing that fits any empty square.
  function stuck() {
    if (freeSlot() >= 0) return false;
    const want = new Set();
    for (let i = 0; i < G.board.length; i++) if (G.board[i] < 0) want.add(D.cells[i]);
    if (G.tray.some(g => want.has(g))) return false;
    for (let i = 0; i < G.board.length; i++) if (G.board[i] >= 0 && G.board[i] !== D.cells[i] && want.has(G.board[i])) return false;
    return true;
  }

  function undo() {
    if (!G || G.done || !G.undo.length) { if (G && !G.done) toast('Nothing to undo'); return; }
    const [from, to] = G.undo.pop();
    move(to, from, true);
  }

  function select(p) {
    G.sel = G.sel === p ? null : p;
    drawTray(); need();
  }

  // ---------- taps ----------
  let tipsLeft = 2;
  function tapSquare(i) {
    if (!G || G.done) return;
    const g = G.board[i];
    if (g >= 0) {
      if (g === D.cells[i]) { if (G.sel !== null) select(G.sel); return; }  // already home
      select(i);
      return;
    }
    // an empty square
    if (G.sel !== null) {
      const s = gemAt(G.sel);
      if (s === D.cells[i]) move(G.sel, i);
      else {
        flashes.push({ i, t0: now() }); need();
        if (tipsLeft > 0) { tipsLeft--; toast('That square needs a gem of its own color'); }
      }
      return;
    }
    // Nothing picked up: pick up the nearest gem that fits here. Tap the square again to set it down.
    const p = closestFit(D.cells[i], i);
    if (p === null) { toast('No gem for this square is loose yet'); return; }
    select(p);
    if (!isTray(p)) pulses.push({ i: p, t0: now() });
  }
  function closestFit(k, near) {
    const s = G.tray.indexOf(k);
    if (s >= 0) return trayPlace(s);
    const n = G.n, cx = near % n, cy = Math.floor(near / n);
    let best = null, bd = Infinity;
    for (let j = 0; j < G.board.length; j++) {
      if (G.board[j] !== k || D.cells[j] === k) continue;
      const d = Math.hypot(j % n - cx, Math.floor(j / n) - cy);
      if (d < bd) { bd = d; best = j; }
    }
    return best;
  }
  function tapSlot(s) {
    if (!G || G.done) return;
    const p = trayPlace(s);
    if (G.tray[s] >= 0) { select(p); return; }
    if (G.sel !== null && !isTray(G.sel)) move(G.sel, p);
    else if (G.sel !== null) select(G.sel);
  }
  function tapTray() {
    if (!G || G.done || G.sel === null || isTray(G.sel)) return;
    const s = freeSlot();
    if (s < 0) { toast('The tray is full'); nudge(trayEl); return; }
    move(G.sel, trayPlace(s));
  }

  // ---------- top bar and tray ----------
  let gemSrc = {};
  function gemURL(hex) { return gemSrc[hex] || (gemSrc[hex] = ART.gem(hex, 96).toDataURL('image/png')); }
  function drawTray() {
    if (!G) { slotsEl.innerHTML = ''; return; }
    if (slotsEl.children.length !== TRAY) {
      slotsEl.innerHTML = Array.from({ length: TRAY }, (_, s) => `<button type="button" class="slot" data-s="${s}"></button>`).join('');
    }
    [...slotsEl.children].forEach((b, s) => {
      const g = G.tray[s], had = b.dataset.g || '', cur = g >= 0 ? String(g) : '';
      if (had !== cur) {
        b.innerHTML = g >= 0 ? `<img alt="" src="${gemURL(D.palette[g].hex)}">` : '';
        b.dataset.g = cur;
      }
      b.classList.toggle('on', G.sel === trayPlace(s));
      b.setAttribute('aria-label', g >= 0 ? `Gem ${g + 1}` : 'Empty slot');
    });
    const used = G.tray.filter(g => g >= 0).length, lifted = G.sel !== null && !isTray(G.sel);
    trayEl.classList.toggle('want', lifted && used < TRAY);
    trayEl.classList.toggle('full', used === TRAY);
    tip.textContent = lifted ? (used < TRAY ? 'Tap a square of its color, or tap here to set it aside' : 'The tray is full: find a square of its color')
      : G.sel !== null ? 'Tap an empty square of its color'
      : used ? `${used} of ${TRAY} slots used` : 'Tap a gem that sits on the wrong color';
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

  // A good next move: a gem that fits an empty square, or else a misplaced gem to lift.
  function hint() {
    if (!G || G.done) return;
    clearHint();
    const n = G.n, mx = (W / 2 - ox) / cs, my = (H / 2 - oy) / cs;
    const dist = i => Math.hypot(i % n + .5 - mx, Math.floor(i / n) + .5 - my);
    let gem = null, to = -1, bd = Infinity;
    for (let i = 0; i < G.board.length; i++) {
      if (G.board[i] >= 0) continue;
      const k = D.cells[i], s = G.tray.indexOf(k);
      if (s >= 0) { gem = trayPlace(s); to = i; break; }
      const d = dist(i);
      if (d < bd) { const p = closestFit(k, i); if (p !== null) { bd = d; gem = p; to = i; } }
    }
    if (gem === null) {
      if (freeSlot() < 0) { toast('No moves left. Tap Undo to take some back.'); return; }
      for (let i = 0; i < G.board.length; i++) {
        if (G.board[i] < 0 || G.board[i] === D.cells[i]) continue;
        const d = dist(i);
        if (d < bd) { bd = d; gem = i; }
      }
      if (gem === null) return;
      toast('Lift this gem into the tray');
    }
    // show both ends of the move
    const pts = [gem, to].filter(p => p >= 0);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { const c = p % n, r = Math.floor(p / n); x0 = Math.min(x0, c); y0 = Math.min(y0, r); x1 = Math.max(x1, c + 1); y1 = Math.max(y1, r + 1); }
    const span = Math.max(x1 - x0, y1 - y0) + 4;
    const zc = clamp(Math.min(Math.max(cs, 28), Math.min(W, H) / span), fitCs, maxCs);
    goTo(clampView({ cs: zc, ox: W / 2 - (x0 + x1) / 2 * zc, oy: H / 2 - (y0 + y1) / 2 * zc }));
    for (const p of pts) pulses.push({ i: p, t0: now() + 250 });
    if (isTray(gem)) { const b = slotsEl.children[slotOf(gem)]; b.classList.add('hint'); hintTimer = setTimeout(clearHint, 1600); }
  }
  let hintTimer = 0;
  function clearHint() { clearTimeout(hintTimer); slotsEl.querySelectorAll('.hint').forEach(b => b.classList.remove('hint')); }

  // ---------- the view: cs is the size of one square in CSS pixels, ox/oy where the picture starts ----------
  let W = 0, H = 0, dpr = 1, cs = 10, ox = 0, oy = 0, fitCs = 10, maxCs = 60;
  let tween = null, celebrate = null, pulses = [], flashes = [];
  let raf = 0, accent = '#ffcf4a';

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
    if (wasFit || cs < fitCs) fitView(false);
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
  const back = t => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  let look = null, lookFor = null;
  function makeLook() {
    lookFor = D;
    look = D.palette.map(p => ({ tile: ART.mix(p.hex, 'w', .22), hole: ART.mix(p.hex, 'k', .28), gem: ART.gem(p.hex, 128) }));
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
    const gap = cs > 6 ? Math.min(1, cs * .06) : 0;
    const selG = G.sel !== null && !G.done ? gemAt(G.sel) : -1;
    const glow = .55 + .45 * Math.sin(t / 260);
    if (selG >= 0) again = true;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * n + c, k = D.cells[i], g = G.board[i], x = ox + c * cs, y = oy + r * cs;
        if (g === k) {
          const dt = t - placedAt[i];
          if (dt < 260) {
            const s = back(clamp(dt / 260, 0, 1)) * .95 + .05, z = cs * s;
            ctx.fillStyle = look[k].tile; ctx.fillRect(x + gap, y + gap, cs - 2 * gap, cs - 2 * gap);
            ctx.drawImage(look[k].gem, x + (cs - z) / 2, y + (cs - z) / 2, z, z);
            again = true;
          } else ctx.drawImage(look[k].gem, x, y, cs, cs);
          continue;
        }
        // the square's own color shows around a gem that doesn't belong, or fills an empty square
        ctx.fillStyle = look[k].tile;
        ctx.fillRect(x + gap, y + gap, cs - 2 * gap, cs - 2 * gap);
        if (g >= 0) {
          const on = G.sel === i, z = cs * (on ? .9 : .66);
          ctx.drawImage(look[g].gem, x + (cs - z) / 2, y + (cs - z) / 2 - (on ? cs * .06 : 0), z, z);
          if (on) { ctx.strokeStyle = accent; ctx.lineWidth = Math.max(2, cs * .1); ctx.strokeRect(x + 1, y + 1, cs - 2, cs - 2); }
        } else {
          // a hole: darker in the middle
          const h = cs * .26;
          ctx.fillStyle = look[k].hole; ctx.globalAlpha = .5;
          ctx.fillRect(x + h, y + h, cs - 2 * h, cs - 2 * h); ctx.globalAlpha = 1;
          if (selG === k) {
            ctx.strokeStyle = accent; ctx.globalAlpha = glow; ctx.lineWidth = Math.max(2, cs * .12);
            ctx.strokeRect(x + 1.5, y + 1.5, cs - 3, cs - 3); ctx.globalAlpha = 1;
          }
        }
      }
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
    celebrate = { t0: now() + 300, stars };
    need();
    setTimeout(showDone, 1900);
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
      else if (G && G.sel !== null) select(G.sel);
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
    if (b) tapSlot(+b.dataset.s); else tapTray();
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
      <p class="lede">Lots of gems sit on the wrong color. Tap one to pick it up, then tap an empty square of its color, or the tray to hold it for later. The tray has ${TRAY} slots, so plan ahead. Pinch with two fingers to zoom.</p>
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
      <p class="lede">Every gem in ${esc(PICS[G.id].name)} is on its own color, in ${G.undo.length} moves.</p>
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
  // It must hold exactly the picture's gems, or it's from an older version of the game and is dropped.
  function fitsPicture(sv) {
    if (!sv || !PICS[sv.id] || !SIZES.some(s => s.n === sv.n) || typeof sv.b !== 'string' || sv.b.length !== sv.n * sv.n ||
        typeof sv.t !== 'string' || sv.t.length !== TRAY) return false;
    const d = sortGrid(sv.id, sv.n), left = d.palette.map(p => p.count);
    for (const ch of sv.b + sv.t) {
      if (ch === '.') continue;
      const g = ch.charCodeAt(0) - 48;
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

  window.__sort = { get state() { return G; }, get grid() { return D; }, get wrong() { return wrong; }, start, tapSquare, tapSlot, tapTray, undo, hint, stuck, get view() { return { cs, ox, oy, W, H, fitCs }; } };
})();
