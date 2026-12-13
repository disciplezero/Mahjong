/* Mines: dig every safe square without touching a mine. Numbers say how many mines touch a square. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const board = $('#board'), cv = $('#cv'), ctx = cv.getContext('2d'), overlay = $('#overlay'), sheet = $('#sheet');
  const SAVE_KEY = 'mines.game.v1', STATS_KEY = 'mines.stats.v1', SIZE_KEY = 'mines.size.v1';
  // Each size is long and narrow so it fits a phone held upright; on a wide screen it turns on its side.
  const SIZES = [
    { key: 'easy', name: 'Easy', a: 9, b: 9, m: 10 },
    { key: 'medium', name: 'Medium', a: 12, b: 16, m: 32 },
    { key: 'hard', name: 'Hard', a: 16, b: 30, m: 99 }
  ];
  const HOLD_MS = 380;

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => performance.now();
  const sizeOf = key => SIZES.find(s => s.key === key) || SIZES[0];
  const fmt = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // ---------- the game ----------
  // G: { key, C, R, M, mines (Uint8Array, empty until the first dig), open, flag, nums, laid, over: '', 'won' or 'lost', boom, acc, flagMode }
  let G = null, quitting = false, runningSince = 0, ticker = 0;
  let stats = load(STATS_KEY, {});
  const stat = key => stats[key] || (stats[key] = { played: 0, won: 0, best: 0 });

  function newGame(key) {
    const sz = sizeOf(key);
    const wide = board.clientWidth > board.clientHeight * 1.15;
    const C = wide ? sz.b : sz.a, R = wide ? sz.a : sz.b, n = C * R;
    G = { key: sz.key, C, R, M: sz.m, mines: new Uint8Array(n), open: new Uint8Array(n), flag: new Uint8Array(n), nums: new Uint8Array(n),
      laid: false, over: '', boom: -1, acc: 0, flagMode: false };
    runningSince = 0;
    fx = []; celebrate = null;
    setMode(false);
    hud(); startView(); save();
  }

  const neighbours = i => {
    const C = G.C, R = G.R, c = i % C, r = (i - c) / C, out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < R && cc >= 0 && cc < C) out.push(rr * C + cc);
    }
    return out;
  };

  // The mines go down on the first dig, never on that square or the ones touching it.
  function layMines(first) {
    const n = G.C * G.R, keepClear = new Set([first].concat(neighbours(first)));
    let spots = [];
    for (let i = 0; i < n; i++) if (!keepClear.has(i)) spots.push(i);
    if (spots.length < G.M) { spots = []; for (let i = 0; i < n; i++) if (i !== first) spots.push(i); }
    for (let k = 0; k < G.M; k++) {
      const j = k + Math.floor(Math.random() * (spots.length - k));
      [spots[k], spots[j]] = [spots[j], spots[k]];
      G.mines[spots[k]] = 1;
    }
    countAll();
    G.laid = true;
    stat(G.key).played++; keep(STATS_KEY, stats);
    startClock();
  }
  function countAll() {
    for (let i = 0; i < G.mines.length; i++) G.nums[i] = neighbours(i).reduce((a, j) => a + G.mines[j], 0);
  }

  const safeLeft = () => { let k = 0; for (let i = 0; i < G.open.length; i++) if (!G.open[i] && !G.mines[i]) k++; return k; };
  const flagsUsed = () => G.flag.reduce((a, v) => a + v, 0);

  // Open one square; an empty one opens everything around it too.
  function open(i, t0) {
    if (G.open[i] || G.flag[i]) return 0;
    if (G.mines[i]) { lose(i); return -1; }
    const stack = [i], start = t0 || now(), c0 = i % G.C, r0 = Math.floor(i / G.C);
    let k = 0;
    G.open[i] = 1;
    while (stack.length) {
      const j = stack.pop();
      k++;
      openedAt[j] = start + Math.hypot(j % G.C - c0, Math.floor(j / G.C) - r0) * 28;
      if (G.nums[j] === 0) for (const q of neighbours(j)) if (!G.open[q] && !G.flag[q] && !G.mines[q]) { G.open[q] = 1; stack.push(q); }
    }
    return k;
  }

  function dig(i) {
    if (G.over) return;
    if (G.flag[i]) { toast('Long-press it, or use Flag, to take the flag off'); bump(i); return; }
    if (G.open[i]) { chord(i); return; }
    if (!G.laid) layMines(i);
    if (open(i) < 0) return;
    after();
  }

  // Tapping an opened number with all its flags placed opens the rest around it.
  function chord(i) {
    const k = G.nums[i];
    if (!k) return;
    const around = neighbours(i), flags = around.filter(j => G.flag[j]).length, shut = around.filter(j => !G.open[j] && !G.flag[j]);
    if (!shut.length) return;
    if (flags !== k) { around.forEach(j => { if (!G.open[j] && !G.flag[j]) bump(j); }); return; }
    const t = now();
    for (const j of shut) if (open(j, t) < 0) return;
    after();
  }

  function toggleFlag(i) {
    if (G.over || G.open[i]) return false;
    G.flag[i] = G.flag[i] ? 0 : 1;
    flaggedAt[i] = now();
    hud(); save(); need();
    return true;
  }

  function after() {
    if (!safeLeft()) win();
    hud(); save(); need();
  }

  function win() {
    stopClock();
    G.over = 'won';
    for (let i = 0; i < G.mines.length; i++) if (G.mines[i]) G.flag[i] = 1;
    const s = stat(G.key);
    s.won++;
    G.record = !s.best || G.acc < s.best;
    if (G.record) s.best = G.acc;
    keep(STATS_KEY, stats);
    const stars = [];
    for (let k = 0; k < 30; k++) stars.push({ x: Math.random(), y: Math.random(), d: Math.random() * .6 });
    celebrate = { t0: now() + 250, stars };
    fitView(true);
    setTimeout(showWon, 1700);
  }
  function lose(i) {
    stopClock();
    G.over = 'lost'; G.boom = i; G.open[i] = 1;
    boomAt = now();
    try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) { /* ignore */ }
    setTimeout(showLost, 1300);
  }

  // ---------- the clock ----------
  function startClock() {
    if (runningSince || G.over || !G.laid) return;
    runningSince = now();
    clearInterval(ticker);
    ticker = setInterval(clockText, 250);
  }
  function stopClock() {
    if (runningSince) { G.acc += now() - runningSince; runningSince = 0; }
    clearInterval(ticker); ticker = 0;
    clockText();
  }
  const elapsed = () => G ? G.acc + (runningSince ? now() - runningSince : 0) : 0;
  function clockText() { $('#clock b').textContent = fmt(elapsed()); }

  // ---------- saving: only so a reload mid-game picks up where it was (the menu clears it) ----------
  function save() {
    if (quitting || !G) return;
    const bits = a => { let s = ''; for (let i = 0; i < a.length; i++) s += a[i] ? '1' : '0'; return s; };
    keep(SAVE_KEY, { key: G.key, C: G.C, R: G.R, M: G.M, laid: G.laid, mines: bits(G.mines), open: bits(G.open), flag: bits(G.flag),
      over: G.over, boom: G.boom, acc: elapsed(), flagMode: G.flagMode });
  }
  function restore(s) {
    const n = s.C * s.R, sz = SIZES.find(z => z.key === s.key);
    if (!sz || s.C * s.R !== sz.a * sz.b || [s.mines, s.open, s.flag].some(b => typeof b !== 'string' || b.length !== n)) return false;
    const un = b => Uint8Array.from(b, ch => ch === '1' ? 1 : 0);
    G = { key: s.key, C: s.C, R: s.R, M: s.M, mines: un(s.mines), open: un(s.open), flag: un(s.flag), nums: new Uint8Array(n),
      laid: !!s.laid, over: s.over || '', boom: s.boom | 0, acc: +s.acc || 0, flagMode: !!s.flagMode };
    countAll();
    setMode(G.flagMode);
    hud(); startView();
    if (G.laid && !G.over) startClock();
    return true;
  }

  // ---------- top bar and buttons ----------
  function hud() {
    $('#left b').textContent = G ? String(G.M - flagsUsed()) : '0';
    $('#left').setAttribute('aria-label', G ? `${G.M - flagsUsed()} mines not flagged` : '');
    clockText();
    $('#modes').hidden = !!(G && G.over);
    $('#btn-again').hidden = !(G && G.over);
    $('#btn-fit').disabled = !G;
  }
  function setMode(flag) {
    if (G) G.flagMode = flag;
    $('#btn-dig').classList.toggle('on', !flag); $('#btn-dig').setAttribute('aria-pressed', String(!flag));
    $('#btn-flag').classList.toggle('on', flag); $('#btn-flag').setAttribute('aria-pressed', String(flag));
  }

  // ---------- the view: cs is the size of one square in CSS pixels, ox/oy where the field starts ----------
  let W = 0, H = 0, dpr = 1, cs = 30, ox = 0, oy = 0, fitCs = 30, maxCs = 60;
  let tween = null, raf = 0, fx = [], celebrate = null, boomAt = 0;
  let openedAt = new Float64Array(0), flaggedAt = new Float64Array(0);
  let col = { tile: '#2f7d52', accent: '#ffcf4a' };

  const PAD = 14;
  function limits() {
    fitCs = Math.max(6, Math.min((W - PAD * 2) / G.C, (H - PAD * 2) / G.R));
    maxCs = Math.max(fitCs * 1.6, 64);
  }
  function clampView(v) {
    const gw = G.C * v.cs, gh = G.R * v.cs;
    v.ox = gw + PAD * 2 <= W ? (W - gw) / 2 : clamp(v.ox, W - gw - PAD, PAD);
    v.oy = gh + PAD * 2 <= H ? (H - gh) / 2 : clamp(v.oy, H - gh - PAD, PAD);
    return v;
  }
  // A new field opens with squares big enough for a finger; a big field starts in its middle and scrolls.
  function startView() {
    const n = G.C * G.R;
    openedAt = new Float64Array(n); flaggedAt = new Float64Array(n);
    if (!W) return;
    limits();
    const z = clamp(Math.max(fitCs, 32), fitCs, maxCs);
    tween = null;
    const v = clampView({ cs: z, ox: W / 2 - G.C * z / 2, oy: H / 2 - G.R * z / 2 });
    cs = v.cs; ox = v.ox; oy = v.oy; need();
  }
  function fitView(animate) {
    if (!G) return;
    limits();
    const v = clampView({ cs: fitCs, ox: 0, oy: 0 });
    if (animate) { tween = { a: { cs, ox, oy }, b: v, t0: now(), dur: 340 }; need(); }
    else { tween = null; cs = v.cs; ox = v.ox; oy = v.oy; need(); }
  }
  function zoomAt(mx, my, newCs) {
    const wx = (mx - ox) / cs, wy = (my - oy) / cs;
    cs = clamp(newCs, fitCs, maxCs);
    const v = clampView({ cs, ox: mx - wx * cs, oy: my - wy * cs }); ox = v.ox; oy = v.oy;
    need();
  }
  function sizeCanvas() {
    const r = board.getBoundingClientRect();
    const cx = W && G ? (W / 2 - ox) / cs : 0, cy = H && G ? (H / 2 - oy) / cs : 0;
    const wasFit = G && Math.abs(cs - fitCs) < .01;
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    if (!G) { need(); return; }
    limits();
    if (wasFit || cs < fitCs) fitView(false);
    else { const v = clampView({ cs: Math.min(cs, maxCs), ox: W / 2 - cx * cs, oy: H / 2 - cy * cs }); cs = v.cs; ox = v.ox; oy = v.oy; }
    need();
  }

  // ---------- drawing ----------
  const NUM = ['', '#2a62c9', '#2e8540', '#d03a2f', '#2b2f8f', '#8a2b1d', '#1f8a86', '#2a2a2a', '#7a7a7a'];
  const PAPER = '#ede6d3', PAPER_LINE = 'rgba(80,64,30,.14)', FRAME = '#f4efe3';
  function hexRGB(c) {
    c = String(c).trim();
    if (c[0] === '#') {
      if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
      return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    }
    const m = c.match(/\d+(\.\d+)?/g);
    return m ? m.slice(0, 3).map(Number) : [47, 125, 82];
  }
  function mix(c, to, t) {
    const a = hexRGB(c), b = to === 'w' ? [255, 255, 255] : [0, 0, 0];
    return 'rgb(' + a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(',') + ')';
  }
  let shades = null;
  function readColors() {
    const cs0 = getComputedStyle(document.documentElement);
    col.tile = cs0.getPropertyValue('--tile-side').trim() || '#2f7d52';
    col.accent = cs0.getPropertyValue('--accent').trim() || '#ffcf4a';
    shades = { base: col.tile, hi: mix(col.tile, 'w', .32), lo: mix(col.tile, 'k', .32), press: mix(col.tile, 'w', .5) };
    need();
  }
  function need() { if (!raf) raf = requestAnimationFrame(draw); }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function drawCovered(x, y, s, pressed) {
    const g = Math.max(.5, s * .04), b = Math.max(1.5, s * .1);
    x += g; y += g; s -= 2 * g;
    if (pressed) { ctx.fillStyle = shades.press; ctx.fillRect(x, y, s, s); return; }
    ctx.fillStyle = shades.hi; ctx.fillRect(x, y, s, s);
    ctx.fillStyle = shades.lo; ctx.fillRect(x + b, y + b, s - b, s - b);
    ctx.fillStyle = shades.base; ctx.fillRect(x + b, y + b, s - 2 * b, s - 2 * b);
  }
  function drawFlag(x, y, s, scale) {
    const cx = x + s / 2, cy = y + s / 2, k = s * scale;
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(k, k);
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(.02, .33, .22, .06, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2a2420'; ctx.lineWidth = .07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-.1, .32); ctx.lineTo(-.1, -.33); ctx.stroke();
    ctx.fillStyle = '#e5483b'; ctx.beginPath(); ctx.moveTo(-.07, -.34); ctx.lineTo(.3, -.17); ctx.lineTo(-.07, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(-.07, -.34); ctx.lineTo(.3, -.17); ctx.lineTo(.05, -.2); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawMine(x, y, s) {
    const cx = x + s / 2, cy = y + s / 2, r = s * .24;
    ctx.save();
    ctx.strokeStyle = '#1c1c1c'; ctx.lineWidth = Math.max(1, s * .07); ctx.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 4;
      ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * r * 1.45, cy - Math.sin(a) * r * 1.45); ctx.lineTo(cx + Math.cos(a) * r * 1.45, cy + Math.sin(a) * r * 1.45); ctx.stroke();
    }
    ctx.fillStyle = '#1c1c1c'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(cx - r * .35, cy - r * .35, r * .28, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawCross(x, y, s) {
    ctx.save();
    ctx.strokeStyle = '#d0261c'; ctx.lineWidth = Math.max(2, s * .1); ctx.lineCap = 'round';
    const a = s * .2;
    ctx.beginPath(); ctx.moveTo(x + a, y + a); ctx.lineTo(x + s - a, y + s - a); ctx.moveTo(x + s - a, y + a); ctx.lineTo(x + a, y + s - a); ctx.stroke();
    ctx.restore();
  }

  function draw() {
    raf = 0;
    const t = now();
    let again = false;
    if (tween) {
      const p = clamp((t - tween.t0) / tween.dur, 0, 1), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2, a = tween.a, b = tween.b;
      cs = a.cs + (b.cs - a.cs) * e; ox = a.ox + (b.ox - a.ox) * e; oy = a.oy + (b.oy - a.oy) * e;
      if (p >= 1) tween = null; else again = true;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!G || !shades) return;
    const C = G.C, R = G.R, gw = C * cs, gh = R * cs;
    // a light frame for the field to sit in
    const m = Math.max(4, Math.min(10, cs * .35));
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 5;
    ctx.fillStyle = FRAME; roundRect(ctx, ox - m, oy - m, gw + 2 * m, gh + 2 * m, Math.min(12, m * 1.4)); ctx.fill();
    ctx.restore();
    ctx.fillStyle = PAPER; ctx.fillRect(ox, oy, gw, gh);

    const c0 = Math.max(0, Math.floor(-ox / cs)), c1 = Math.min(C - 1, Math.floor((W - ox) / cs));
    const r0 = Math.max(0, Math.floor(-oy / cs)), r1 = Math.min(R - 1, Math.floor((H - oy) / cs));
    ctx.font = `800 ${Math.round(cs * .56)}px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lost = G.over === 'lost', press = held && held.on ? held.i : -1;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * C + c, x = ox + c * cs, y = oy + r * cs;
        const shown = G.open[i] && t >= openedAt[i];
        if (G.open[i] && !shown) again = true;
        if (!shown) {
          if (lost && G.mines[i] && !G.flag[i]) {
            ctx.fillStyle = PAPER_LINE; ctx.fillRect(x, y, cs, .6); ctx.fillRect(x, y, .6, cs);
            drawMine(x, y, cs);
            continue;
          }
          drawCovered(x, y, cs, i === press && !G.flag[i]);
          if (G.flag[i]) {
            const dt = t - flaggedAt[i], s = dt < 220 ? .4 + .6 * Math.sin(clamp(dt / 220, 0, 1) * Math.PI / 2) * 1.08 : 1;
            if (dt < 220) again = true;
            drawFlag(x, y, cs, .86 * s);
            if (lost && !G.mines[i]) drawCross(x, y, cs);
          }
          continue;
        }
        // opened
        ctx.fillStyle = PAPER_LINE; ctx.fillRect(x, y, cs, .6); ctx.fillRect(x, y, .6, cs);
        const dt = t - openedAt[i];
        if (dt < 160) { ctx.globalAlpha = 1 - dt / 160; drawCovered(x, y, cs, true); ctx.globalAlpha = 1; again = true; }
        if (i === G.boom) {
          ctx.fillStyle = '#e0453a'; ctx.fillRect(x, y, cs, cs);
          const e = clamp((t - boomAt) / 500, 0, 1);
          if (e < 1) { again = true; ctx.fillStyle = `rgba(255,220,120,${(1 - e).toFixed(2)})`; ctx.beginPath(); ctx.arc(x + cs / 2, y + cs / 2, cs * (.4 + e * 1.4), 0, Math.PI * 2); ctx.fill(); }
          drawMine(x, y, cs);
        } else if (G.nums[i]) {
          ctx.fillStyle = NUM[G.nums[i]];
          ctx.fillText(String(G.nums[i]), x + cs / 2, y + cs / 2 + cs * .04);
        }
      }
    }
    // a quick ring on squares that need a look (a flagged square tapped, or a number missing flags)
    fx = fx.filter(f => t - f.t0 < 500);
    for (const f of fx) {
      const e = (t - f.t0) / 500, x = ox + (f.i % C) * cs, y = oy + Math.floor(f.i / C) * cs;
      ctx.strokeStyle = col.accent; ctx.globalAlpha = 1 - e; ctx.lineWidth = Math.max(2, cs * .1);
      ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
      ctx.globalAlpha = 1; again = true;
    }
    // the ring that fills while a finger holds a square down to flag it
    if (held && held.on && !held.done && G && !G.over && !G.open[held.i]) {
      const e = clamp((t - held.t0 - 120) / (HOLD_MS - 120), 0, 1);
      if (e > 0) {
        const x = ox + (held.i % C + .5) * cs, y = oy + (Math.floor(held.i / C) + .5) * cs;
        ctx.strokeStyle = col.accent; ctx.lineWidth = Math.max(3, cs * .12); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(x, y, cs * .72, -Math.PI / 2, -Math.PI / 2 + e * Math.PI * 2); ctx.stroke();
      }
      again = true;
    }
    if (celebrate) again = drawCelebration(t) || again;
    if (again) need();
  }
  function drawCelebration(t) {
    const e = (t - celebrate.t0) / 2400;
    if (e >= 1) { celebrate = null; return false; }
    if (e < 0) return true;
    const gw = G.C * cs, gh = G.R * cs;
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, gw, gh); ctx.clip();
    const s = -0.4 + e * 1.8, g = ctx.createLinearGradient(ox + s * gw - gw * .3, oy, ox + s * gw + gw * .3, oy + gh * .6);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(ox, oy, gw, gh);
    for (const tw of celebrate.stars) {
      const a = Math.sin(clamp((e - tw.d) / .35, 0, 1) * Math.PI);
      if (a <= 0) continue;
      const x = ox + tw.x * gw, y = oy + tw.y * gh, r = Math.max(6, cs * .7) * (.6 + a * .6);
      ctx.globalAlpha = a; ctx.fillStyle = col.accent;
      ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
    }
    ctx.restore();
    return true;
  }
  function bump(i) { fx.push({ i, t0: now() }); need(); }

  // ---------- touch, mouse and pinch: a tap digs (or flags in Flag mode), a long press flags, a drag moves, two fingers zoom ----------
  const pts = new Map();
  let mode = null, last = null, downAt = 0, moved = false, pinch = null, held = null, holdTimer = 0;
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function cellAt(x, y) {
    const c = Math.floor((x - ox) / cs), r = Math.floor((y - oy) / cs);
    if (c < 0 || r < 0 || c >= G.C || r >= G.R) return -1;
    return r * G.C + c;
  }
  function endHold() { clearTimeout(holdTimer); holdTimer = 0; if (held) { held.on = false; need(); } }

  cv.addEventListener('pointerdown', e => {
    if (!G || !overlay.hidden) return;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const p = pos(e);
    pts.set(e.pointerId, p);
    tween = null;
    if (pts.size === 1) {
      downAt = now(); moved = false; last = p; mode = 'tap';
      const i = cellAt(p.x, p.y);
      held = { i, t0: now(), on: i >= 0 && e.button === 0, done: false };
      if (held.on && !G.over && !G.open[i]) {
        holdTimer = setTimeout(() => {
          if (!held || !held.on || moved || pts.size !== 1) return;
          held.done = true;
          if (toggleFlag(held.i)) { try { if (navigator.vibrate) navigator.vibrate(15); } catch (err) { /* ignore */ } }
          held.on = false; need();
        }, HOLD_MS);
      }
      need();
    } else if (pts.size === 2) {
      endHold();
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
    if (mode === 'tap' || mode === 'pan') {
      if (!moved && Math.hypot(p.x - last.x, p.y - last.y) < 9) return;
      if (!moved) { moved = true; mode = 'pan'; endHold(); }
      const v = clampView({ cs, ox: ox + p.x - last.x, oy: oy + p.y - last.y }); ox = v.ox; oy = v.oy;
      last = p; need();
    } else if (mode === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      cs = clamp(pinch.cs * d / pinch.d, fitCs, maxCs);
      const v = clampView({ cs, ox: mx - pinch.wx * cs, oy: my - pinch.wy * cs }); ox = v.ox; oy = v.oy;
      need();
    }
  });
  function up(e, cancelled) {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (pts.size === 1) { mode = 'pan'; moved = true; last = [...pts.values()][0]; return; }  // one finger left after a pinch only moves
    if (pts.size > 0) return;
    const wasHeld = held && held.done;
    endHold();
    if (!cancelled && mode === 'tap' && !moved && !wasHeld && G && !G.over && e.button === 0) {
      const i = cellAt(p.x, p.y);
      if (i >= 0) {
        if (G.open[i]) chord(i);
        else if (G.flagMode) toggleFlag(i);
        else dig(i);
      }
    }
    held = null; mode = null; pinch = null; need();
  }
  cv.addEventListener('pointerup', e => up(e, false));
  cv.addEventListener('pointercancel', e => up(e, true));
  // A right click flags, for playing with a mouse.
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (!G || G.over) return;
    const p = pos(e), i = cellAt(p.x, p.y);
    if (i >= 0 && !(held && held.done)) toggleFlag(i);
  });
  cv.addEventListener('wheel', e => {
    if (!G) return;
    e.preventDefault(); tween = null;
    const p = pos(e);
    if (e.ctrlKey || e.metaKey) zoomAt(p.x, p.y, cs * Math.exp(-e.deltaY * .01));
    else { const v = clampView({ cs, ox: ox - e.deltaX, oy: oy - e.deltaY }); ox = v.ox; oy = v.oy; need(); }
  }, { passive: false });

  // ---------- buttons ----------
  $('#btn-dig').addEventListener('click', () => { setMode(false); save(); });
  $('#btn-flag').addEventListener('click', () => { setMode(true); save(); });
  $('#btn-fit').addEventListener('click', () => fitView(true));
  $('#btn-new').addEventListener('click', () => showStart(true));
  $('#btn-again').addEventListener('click', () => showStart(true));
  // The home button quits: the game is dropped, not kept.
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
    toastTimer = setTimeout(() => t.classList.remove('show'), 1900);
  }
  function openSheet(html, dismissable) {
    sheet.innerHTML = html;
    overlay.hidden = false;
    overlay.dataset.dismiss = dismissable ? '1' : '';
    requestAnimationFrame(() => overlay.classList.add('show'));
    sheet.scrollTop = 0;
  }
  function closeSheet() { overlay.classList.remove('show'); overlay.hidden = true; sheet.textContent = ''; }

  let size = SIZES.some(s => s.key === load(SIZE_KEY, 'easy')) ? load(SIZE_KEY, 'easy') : 'easy';
  const FLAG_ICON = '<svg viewBox="0 0 24 24"><path d="M7 21V4" stroke="#2a2420" stroke-width="2.4" stroke-linecap="round"/><path d="M8 4.5 19 9 8 13.5Z" fill="#e5483b"/></svg>';
  function statLine(key) {
    const s = stats[key];
    if (!s || !s.played) return 'No games at this size yet.';
    return `Won ${s.won} of ${s.played}${s.best ? `. Best time ${fmt(s.best)}` : ''}.`;
  }
  function showStart(fromGame) {
    const inPlay = fromGame && G && G.laid && !G.over;
    openSheet(`
      <h2>Mines</h2>
      <ul class="how">
        <li><i class="cov"></i><span>Tap a square to dig. Your first dig is always safe.</span></li>
        <li><i>2</i><span>A number tells you how many mines touch that square.</span></li>
        <li><i>${FLAG_ICON}</i><span>Mark a mine with a long press, or switch to Flag at the bottom.</span></li>
        <li><i>✓</i><span>Tap a number once its flags are all placed to open the rest around it. Dig every safe square to win.</span></li>
      </ul>
      <div class="seg" role="group" aria-label="Field size">${SIZES.map(s => `<button type="button" data-size="${s.key}" class="${s.key === size ? 'on' : ''}" aria-pressed="${s.key === size}">${s.name}<small>${s.a}×${s.b}, ${s.m} mines</small></button>`).join('')}</div>
      <p class="stats" id="size-stats">${statLine(size)}${inPlay ? ' Starting a new game ends this one.' : ''}</p>
      <div class="row">
        <button class="primary" data-act="start">${fromGame ? 'New game' : 'Start'}</button>
        ${fromGame ? '<button class="ghost" data-act="close">Back</button>' : ''}
        <button class="ghost" data-theme-open>Change theme</button>
      </div>`, !!fromGame);
  }
  function showWon() {
    if (!G || G.over !== 'won') return;
    const sz = sizeOf(G.key), s = stat(G.key);
    openSheet(`
      <h2>Field cleared!</h2>
      <p class="big">${fmt(G.acc)}</p>
      <p class="lede" style="text-align:center">${G.record && s.won > 1 ? 'A new best time for ' + sz.name.toLowerCase() + '.' : `You found all ${G.M} mines on ${sz.name.toLowerCase()}.`}</p>
      <p class="stats">${statLine(G.key)}</p>
      <div class="row">
        <button class="primary" data-act="again">Play again</button>
        <button data-act="sizes">Change size</button>
        <button class="ghost" data-act="close">Look at the field</button>
      </div>`, true);
  }
  function showLost() {
    if (!G || G.over !== 'lost') return;
    const total = G.C * G.R - G.M, done = total - safeLeft();
    openSheet(`
      <h2>Boom!</h2>
      <p class="lede">That square had a mine. You cleared ${done} of ${total} safe squares in ${fmt(G.acc)}.</p>
      <p class="stats">${statLine(G.key)}</p>
      <div class="row">
        <button class="primary" data-act="again">Try again</button>
        <button data-act="sizes">Change size</button>
        <button class="ghost" data-act="close">Look at the field</button>
      </div>`, true);
  }
  overlay.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) { if (overlay.dataset.dismiss && e.target === overlay) closeSheet(); return; }
    if (btn.dataset.size) {
      size = btn.dataset.size; keep(SIZE_KEY, size);
      sheet.querySelectorAll('[data-size]').forEach(b => { const on = b.dataset.size === size; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      const st = sheet.querySelector('#size-stats'); if (st) st.textContent = statLine(size);
      return;
    }
    const act = btn.dataset.act;
    if (act === 'start') { closeSheet(); newGame(size); }
    else if (act === 'again') { closeSheet(); newGame(G ? G.key : size); }
    else if (act === 'sizes') showStart(true);
    else if (act === 'close') closeSheet();
  });

  // ---------- keep things tidy ----------
  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls')) e.preventDefault(); }, { passive: false });
  window.addEventListener('pagehide', save);
  // The clock stops while the app is out of sight.
  document.addEventListener('visibilitychange', () => {
    if (!G) return;
    if (document.hidden) { if (runningSince) { stopClock(); G.paused = true; } save(); }
    else if (G.paused) { G.paused = false; startClock(); }
  });
  document.addEventListener('themechange', readColors);
  readColors();

  let rt = 0;
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(sizeCanvas, 40); }).observe(board);
  window.addEventListener('orientationchange', () => setTimeout(sizeCanvas, 250));
  sizeCanvas();

  // ---------- start ----------
  // A saved game is only here when the page reloaded mid-game (the menu clears it), so pick it back up.
  const saved = load(SAVE_KEY, null);
  if (!(saved && restore(saved))) {
    newGame(size);
    showStart(false);
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) { /* not allowed here */ }
  }

  window.__mines = { get state() { return G; }, dig, toggleFlag, newGame, get view() { return { cs, ox, oy, W, H, fitCs }; } };
})();
