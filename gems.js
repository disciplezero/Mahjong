/* Gem Mosaic: fill a picture with gems, one numbered color at a time. */
(function () {
  'use strict';
  const ART = window.GemArt, PICS = ART.PICTURES, SIZES = ART.SIZES;
  const $ = s => document.querySelector(s);
  const board = $('#board'), cv = $('#cv'), ctx = cv.getContext('2d'), overlay = $('#overlay'), sheet = $('#sheet'), pal = $('#palette');
  const SAVE_KEY = 'gems.game.v1', DONE_KEY = 'gems.done.v1', SIZE_KEY = 'gems.size.v1';

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => performance.now();

  // ---------- the game ----------
  let G = null;      // { id, n, filled: Uint8Array, sel, done }
  let D = null;      // the picture as numbered squares: { n, cells, palette }
  let left = [];     // squares still to fill, per color
  let placed = 0, quitting = false;
  let placedAt = null;  // when each gem went down, for its little pop

  function start(id, n, saved) {
    D = ART.grid(id, n);
    G = { id, n, filled: new Uint8Array(n * n), sel: -1, done: false };
    if (saved) {
      for (let i = 0; i < n * n; i++) G.filled[i] = saved.f.charCodeAt(i) === 49 ? 1 : 0;
      G.sel = saved.sel >= 0 && saved.sel < D.palette.length ? saved.sel : -1;
      G.done = !!saved.done;
    }
    placedAt = new Float64Array(n * n);
    left = D.palette.map(() => 0); placed = 0;
    for (let i = 0; i < D.cells.length; i++) { if (G.filled[i]) placed++; else left[D.cells[i]]++; }
    celebrate = null; pulses = []; flashes = []; tween = null;
    $('#hud-name').textContent = PICS[id].name;
    buildPalette();
    hud();
    fitView(false);
    save();
  }

  function save() {
    if (quitting || !G) return;
    let f = '';
    for (let i = 0; i < G.filled.length; i++) f += G.filled[i] ? '1' : '0';
    keep(SAVE_KEY, { id: G.id, n: G.n, f, sel: G.sel, done: G.done });
  }

  const doneList = () => load(DONE_KEY, []);
  function markDone() {
    const k = G.id + ':' + G.n, d = doneList();
    if (d.indexOf(k) < 0) { d.push(k); keep(DONE_KEY, d); }
  }

  // ---------- palette and top bar ----------
  const RING = 2 * Math.PI * 20;
  function buildPalette() {
    let h = '';
    D.palette.forEach((p, k) => {
      h += `<button type="button" class="chip" data-k="${k}" aria-label="Color ${k + 1}">` +
        `<span class="gm"><svg class="ring" viewBox="0 0 44 44" aria-hidden="true"><circle class="bgc" cx="22" cy="22" r="20"/><circle class="fg" cx="22" cy="22" r="20" stroke-dasharray="${RING.toFixed(2)}"/></svg>` +
        `<canvas width="68" height="68"></canvas><span class="num${ART.light(p.hex) ? ' dk' : ''}">${k + 1}</span></span><small></small></button>`;
    });
    pal.innerHTML = h;
    pal.querySelectorAll('.chip').forEach(b => {
      const g = b.querySelector('canvas').getContext('2d');
      g.drawImage(ART.gem(D.palette[+b.dataset.k].hex, 128), 0, 0, 68, 68);
      chipState(+b.dataset.k);
    });
  }
  function chipState(k) {
    const b = pal.querySelector(`.chip[data-k="${k}"]`);
    if (!b) return;
    const total = D.palette[k].count, rest = left[k];
    b.classList.toggle('on', G.sel === k);
    b.classList.toggle('done', rest === 0);
    b.setAttribute('aria-pressed', String(G.sel === k));
    b.querySelector('.fg').style.strokeDashoffset = (RING * rest / total).toFixed(2);
    b.querySelector('.num').textContent = rest === 0 ? '✓' : String(k + 1);
    b.querySelector('small').textContent = rest === 0 ? 'done' : String(rest);
    b.setAttribute('aria-label', `Color ${k + 1}, ${rest ? rest + ' left' : 'done'}`);
  }
  function hud() {
    const total = G ? G.n * G.n : 0;
    $('#count').textContent = G ? Math.floor(placed * 100 / total) + '%' : '';
    $('#count').setAttribute('aria-label', G ? `${placed} of ${total} gems placed` : '');
    const over = !G || G.done;
    pal.hidden = !G || G.done;
    $('#btn-next').hidden = !G || !G.done;
    $('#btn-find').disabled = over;
    $('#btn-fit').disabled = !G;
  }
  function select(k) {
    if (!G || G.done) return;
    const was = G.sel;
    G.sel = was === k ? -1 : k;
    if (was >= 0) chipState(was);
    chipState(k);
    if (G.sel >= 0 && left[k] === 0) toast(`Every ${k + 1} has its gem`);
    save(); need();
  }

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
    fitCs = Math.max(2, Math.min(W - 20, H - 20) / G.n);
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
  function setView(v) { cs = v.cs; ox = v.ox; oy = v.oy; }
  function fitView(animate) {
    if (!G) return;
    fitCs = Math.max(2, Math.min(W - 20, H - 20) / G.n);
    maxCs = Math.max(fitCs * 1.5, 58);
    const v = clampView({ cs: fitCs, ox: 0, oy: 0 });
    if (animate) goTo(v); else { tween = null; setView(v); need(); }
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
  let tints = null, tintFor = null;
  function makeTints() {
    tintFor = D;
    const lum = rgb => { const v = rgb.match(/\d+/g).map(Number); return v[0] * .299 + v[1] * .587 + v[2] * .114; };
    tints = D.palette.map(p => {
      const sel = ART.mix(p.hex, 'w', .42);
      return { faint: ART.mix(p.hex, 'w', .84), sel, ink: lum(sel) > 150 ? '#1d1d1d' : '#ffffff', gem: ART.gem(p.hex, 128) };
    });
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
    if (tintFor !== D) makeTints();
    const n = G.n, gw = n * cs;
    // the canvas the gems sit on
    const m = Math.max(4, Math.min(14, cs * .5));
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#f4efe3';
    ART.roundRect(ctx, ox - m, oy - m, gw + 2 * m, gw + 2 * m, Math.min(14, m * 1.4)); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#d9d2c0'; ctx.fillRect(ox, oy, gw, gw);

    const c0 = Math.max(0, Math.floor(-ox / cs)), c1 = Math.min(n - 1, Math.floor((W - ox) / cs));
    const r0 = Math.max(0, Math.floor(-oy / cs)), r1 = Math.min(n - 1, Math.floor((H - oy) / cs));
    const gap = cs > 6 ? Math.min(1, cs * .06) : 0;
    const nums = cs >= 13, sel = G.done ? -1 : G.sel;
    if (nums) { ctx.font = `700 ${Math.round(cs * (D.palette.length > 9 ? .42 : .5))}px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; }
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * n + c, k = D.cells[i], x = ox + c * cs, y = oy + r * cs;
        if (G.filled[i]) {
          const dt = t - placedAt[i];
          if (dt < 260) {
            const s = back(clamp(dt / 260, 0, 1)) * .95 + .05, z = cs * s;
            ctx.drawImage(tints[k].gem, x + (cs - z) / 2, y + (cs - z) / 2, z, z);
            again = true;
          } else ctx.drawImage(tints[k].gem, x, y, cs, cs);
        } else {
          const on = k === sel;
          ctx.fillStyle = on ? tints[k].sel : tints[k].faint;
          ctx.fillRect(x + gap, y + gap, cs - 2 * gap, cs - 2 * gap);
          if (nums) {
            ctx.fillStyle = on ? tints[k].ink : 'rgba(40,36,28,.62)';
            ctx.fillText(String(k + 1), x + cs / 2, y + cs / 2 + cs * .03);
          }
        }
      }
    }
    // a ring around the square that Find picked, and a quick red flash on a wrong tap
    pulses = pulses.filter(p => t - p.t0 < 1400);
    for (const p of pulses) {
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

  // When the picture is done: a sweep of light across it and gems twinkling.
  function drawCelebration(t) {
    const e = (t - celebrate.t0) / 2600;
    if (e >= 1) { celebrate = null; return false; }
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

  // ---------- placing gems ----------
  function cellAt(x, y) {
    const c = Math.floor((x - ox) / cs), r = Math.floor((y - oy) / cs);
    if (c < 0 || r < 0 || c >= G.n || r >= G.n) return -1;
    return r * G.n + c;
  }
  function place(i) {
    if (i < 0 || G.done || G.sel < 0 || G.filled[i] || D.cells[i] !== G.sel) return false;
    G.filled[i] = 1; placedAt[i] = now();
    left[G.sel]--; placed++;
    chipState(G.sel); hud();
    if (left[G.sel] === 0) toast(placed === G.n * G.n ? 'All done!' : `Color ${G.sel + 1} is finished`);
    if (placed === G.n * G.n) finish();
    need();
    return true;
  }
  function stroke(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(d / Math.max(2, cs / 3)));
    for (let s = 1; s <= steps; s++) place(cellAt(x0 + (x1 - x0) * s / steps, y0 + (y1 - y0) * s / steps));
  }

  function finish() {
    G.done = true; G.sel = -1;
    markDone(); save(); hud();
    fitView(true);
    const stars = [];
    for (let k = 0; k < 26; k++) stars.push({ x: Math.random(), y: Math.random(), d: Math.random() * .6 });
    celebrate = { t0: now() + 300, stars };
    need();
    setTimeout(showDone, 1900);
  }

  // ---------- touch, mouse and pinch ----------
  const pts = new Map();
  let mode = null, last = null, downAt = 0, moved = false, pinch = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  cv.addEventListener('pointerdown', e => {
    if (!G) return;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const p = pos(e);
    pts.set(e.pointerId, p);
    tween = null;
    if (pts.size === 1) {
      downAt = now(); moved = false; last = p;
      if (e.pointerType === 'mouse' && e.button !== 0) mode = 'pan';
      else if (G.sel >= 0 && !G.done) { mode = 'paint'; place(cellAt(p.x, p.y)); }
      else mode = 'pan';
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pinch = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), cs, wx: (mx - ox) / cs, wy: (my - oy) / cs };
      if (mode === 'paint') save();
      mode = 'pinch'; moved = true;
    }
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const p = pos(e);
    pts.set(e.pointerId, p);
    if (mode === 'paint') {
      if (Math.hypot(p.x - last.x, p.y - last.y) > 4) moved = true;
      stroke(last.x, last.y, p.x, p.y); last = p;
    } else if (mode === 'pan') {
      if (Math.hypot(p.x - last.x, p.y - last.y) > 0) {
        if (Math.abs(p.x - last.x) + Math.abs(p.y - last.y) > 2) moved = true;
        const v = clampView({ cs, ox: ox + p.x - last.x, oy: oy + p.y - last.y }); ox = v.ox; oy = v.oy;
        last = p; need();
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
    if (pts.size === 1) { mode = 'pan'; last = [...pts.values()][0]; return; }  // one finger left after a pinch: it moves, never paints
    if (pts.size > 0) return;
    const tap = !moved && now() - downAt < 450;
    if (tap && G && !G.done) {
      const i = cellAt(p.x, p.y);
      if (i >= 0 && !G.filled[i]) {
        if (G.sel < 0) toast('Pick a gem color at the bottom first');
        else if (D.cells[i] !== G.sel) { flashes.push({ i, t0: now() }); need(); }
      }
    }
    if (mode === 'paint') save();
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
  pal.addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) select(+b.dataset.k); });
  $('#btn-fit').addEventListener('click', () => fitView(true));
  $('#btn-find').addEventListener('click', () => {
    if (!G || G.done) return;
    if (G.sel < 0) { toast('Pick a gem color at the bottom first'); return; }
    if (!left[G.sel]) { toast(`Every ${G.sel + 1} has its gem`); return; }
    // the closest empty square of this color to the middle of the screen
    const n = G.n, mx = (W / 2 - ox) / cs, my = (H / 2 - oy) / cs;
    let best = -1, bd = Infinity;
    for (let i = 0; i < D.cells.length; i++) {
      if (G.filled[i] || D.cells[i] !== G.sel) continue;
      const d = Math.hypot(i % n + .5 - mx, Math.floor(i / n) + .5 - my);
      if (d < bd) { bd = d; best = i; }
    }
    const zc = clamp(Math.max(cs, 30), fitCs, maxCs);
    const v = clampView({ cs: zc, ox: W / 2 - (best % n + .5) * zc, oy: H / 2 - (Math.floor(best / n) + .5) * zc });
    goTo(v);
    pulses.push({ i: best, t0: now() + 200 });
  });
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
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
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
    const count = PICS.filter(p => done.indexOf(p.id + ':' + sz.n) >= 0).length;
    openSheet(`
      <h2>Gem Mosaic</h2>
      <p class="lede">Pick a color at the bottom, then tap or drag over the squares with its number to set its gems. Pinch with two fingers to zoom in, and drag with two fingers to move around.</p>
      <div class="seg" role="group" aria-label="Picture size">${SIZES.map(s => `<button type="button" data-size="${s.key}" class="${s.key === size ? 'on' : ''}" aria-pressed="${s.key === size}">${s.name}<small>${s.n * s.n} gems</small></button>`).join('')}</div>
      <div class="pics">${PICS.map(p => `<button type="button" class="pic" data-pic="${p.id}"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">${done.indexOf(p.id + ':' + sz.n) >= 0 ? TICK : ''}<span>${esc(p.name)}</span></button>`).join('')}</div>
      <p class="stats">${count ? `You've finished ${count} of ${PICS.length} pictures at this size.` : `${PICS.length} pictures to fill.`}</p>
      <div class="row">
        ${fromGame ? '<button class="ghost" data-act="close">Back</button>' : ''}
        <button class="ghost" data-theme-open>Change theme</button>
      </div>`, !!fromGame);
    // Draw the little pictures a few at a time so the sheet opens straight away.
    const job = ++galleryJob, imgs = [...sheet.querySelectorAll('.pic img')];
    let k = 0;
    const step = () => {
      if (job !== galleryJob) return;
      const until = now() + 24;
      while (k < imgs.length && now() < until) { imgs[k].src = ART.thumb(k, sz.n, 180); k++; }
      if (k < imgs.length) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function showDone() {
    if (!G || !G.done) return;
    const sz = SIZES.find(s => s.n === G.n), done = doneList();
    const count = PICS.filter(p => done.indexOf(p.id + ':' + G.n) >= 0).length;
    openSheet(`
      <img class="done-art" alt="" src="${ART.thumb(G.id, G.n, 360)}">
      <h2>Finished!</h2>
      <p class="lede">${esc(PICS[G.id].name)} is complete, with all ${G.n * G.n} gems in place.</p>
      <p class="stats">You've finished ${count} of ${PICS.length} pictures${sz ? ' at ' + sz.name.toLowerCase() + ' size' : ''}.</p>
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
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls') && !e.target.closest('#palette')) e.preventDefault(); }, { passive: false });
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
  const saved = load(SAVE_KEY, null);
  if (saved && PICS[saved.id] && SIZES.some(s => s.n === saved.n) && typeof saved.f === 'string' && saved.f.length === saved.n * saved.n) {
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

  window.__gems = { get state() { return G; }, get grid() { return D; }, start, place, select, get view() { return { cs, ox, oy, W, H, fitCs }; } };
})();
