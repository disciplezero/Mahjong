/* Letter Loop: spell words from a ring of letters to fill a small crossword. */
(function () {
  'use strict';
  const LEVELS = window.LoopLevels;
  const $ = s => document.querySelector(s);
  const board = $('#board'), cw = $('#cw'), wheel = $('#wheel'), line = $('#path polyline'), wordEl = $('#word');
  const overlay = $('#overlay'), sheet = $('#sheet');
  const SAVE_KEY = 'loop.game.v1', PROG_KEY = 'loop.progress.v1';

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Progress on this device: which levels are done, and the level to play next.
  let P = Object.assign({ done: [], next: 0, bonus: 0 }, load(PROG_KEY, {}));
  P.done = (P.done || []).filter(i => i >= 0 && i < LEVELS.length);
  P.next = Math.max(0, Math.min(LEVELS.length - 1, P.next | 0));
  const unlocked = () => Math.min(LEVELS.length - 1, Math.max(P.next, P.done.length ? Math.max.apply(null, P.done) + 1 : 0));

  let G = null;     // { id, order:[letters on the wheel], found:[words], bonus:[words], revealed:['r,c'], over }
  let L = null;     // the level's data, unpacked
  let sel = [];     // indexes into G.order, in the order picked
  let quitting = false;

  function unpack(lv) {
    const words = lv.words.map(([w, r, c, d]) => {
      const cells = [];
      for (let i = 0; i < w.length; i++) cells.push(d === 'H' ? r + ',' + (c + i) : (r + i) + ',' + c);
      return { w, r, c, d, cells };
    });
    const letterAt = {};
    words.forEach(x => x.cells.forEach((k, i) => { letterAt[k] = x.w[i]; }));
    return { lv, words, letterAt, bonus: new Set(lv.bonus ? lv.bonus.split(' ') : []), answers: new Set(words.map(x => x.w)) };
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // ---------- cells ----------
  const filled = () => {
    const s = new Set(G.revealed);
    L.words.forEach(x => { if (G.found.indexOf(x.w) >= 0) x.cells.forEach(k => s.add(k)); });
    return s;
  };
  const allCells = () => Object.keys(L.letterAt);

  // ---------- layout ----------
  function layout() {
    if (!L) return;
    const landscape = window.matchMedia('(orientation:landscape) and (max-height:560px)').matches;
    const app = $('#app').getBoundingClientRect();
    // The wheel takes what is left after a fair share for the crossword.
    let wd;
    if (landscape) wd = Math.min(app.height - 90, 260);
    else wd = Math.min(app.width - 70, 300, (app.height - 70 - 80 - 60) * 0.46);
    wd = Math.max(150, Math.floor(wd));
    wheel.style.setProperty('--wd', wd + 'px');
    placeLetters(wd);
    requestAnimationFrame(sizeGrid);
  }
  function sizeGrid() {
    const W = board.clientWidth - 20, H = board.clientHeight - 16;
    if (W <= 0 || H <= 0) return;
    const { w, h } = L.lv;
    const gap = 5;
    const cs = Math.floor(Math.max(18, Math.min(60, (W - gap * (w - 1)) / w, (H - gap * (h - 1)) / h)));
    const step = cs + Math.max(3, Math.round(cs * 0.1));
    cw.style.setProperty('--cs', cs + 'px');
    cw.style.setProperty('--gw', (step * (w - 1) + cs) + 'px');
    cw.style.setProperty('--gh', (step * (h - 1) + cs) + 'px');
    cw.querySelectorAll('.cell').forEach(el => {
      const [r, c] = el.dataset.k.split(',').map(Number);
      el.style.left = (c * step) + 'px'; el.style.top = (r * step) + 'px';
    });
  }
  let centers = [];   // per wheel slot: [x, y] in px inside the wheel
  let lsize = 58;
  function placeLetters(wd) {
    const n = G.order.length;
    lsize = Math.round(wd * (n <= 4 ? 0.26 : n === 5 ? 0.24 : n === 6 ? 0.22 : 0.2));
    wheel.style.setProperty('--ls', lsize + 'px');
    const R = wd / 2 - lsize * 0.62 - wd * 0.04;
    centers = G.order.map((_, i) => {
      const a = -Math.PI / 2 + i * 2 * Math.PI / n;
      return [wd / 2 + R * Math.cos(a), wd / 2 + R * Math.sin(a)];
    });
    wheel.querySelectorAll('.lt').forEach(el => {
      const i = +el.dataset.i;
      el.style.left = centers[i][0] + 'px'; el.style.top = centers[i][1] + 'px';
    });
    drawPath();
  }

  // ---------- drawing ----------
  function render() {
    const on = filled();
    let h = '';
    for (const k of allCells()) {
      const isOn = on.has(k);
      const hinted = isOn && G.revealed.indexOf(k) >= 0 && !L.words.some(x => G.found.indexOf(x.w) >= 0 && x.cells.indexOf(k) >= 0);
      h += `<div class="cell${isOn ? ' on' : ''}${hinted ? ' hint' : ''}" data-k="${k}">${isOn ? L.letterAt[k] : ''}</div>`;
    }
    cw.innerHTML = h;
    let wl = '';
    G.order.forEach((ch, i) => { wl += `<span class="lt" role="button" aria-label="Letter ${esc(ch)}" data-i="${i}">${esc(ch)}</span>`; });
    wheel.querySelectorAll('.lt').forEach(el => el.remove());
    wheel.insertAdjacentHTML('beforeend', wl);
    layout();
    hud();
    showSel();
  }
  function hud() {
    const n = L.words.length, f = L.words.filter(x => G.found.indexOf(x.w) >= 0).length;
    $('#counts').textContent = `Level ${G.id + 1} · ${f}/${n}`;
    const b = $('#bonus-n');
    b.hidden = !G.bonus.length; b.textContent = G.bonus.length;
    const over = G.over;
    $('#btn-shuffle').hidden = over; $('#btn-hint').hidden = over;
    $('#btn-next').hidden = !over;
  }
  function showSel() {
    const s = sel.map(i => G.order[i]).join('');
    wordEl.textContent = s;
    wordEl.classList.toggle('empty', !s);
    wheel.querySelectorAll('.lt').forEach(el => el.classList.toggle('on', sel.indexOf(+el.dataset.i) >= 0));
    $('#clear').disabled = !sel.length;
    $('#enter').disabled = sel.length < 2;
    drawPath();
  }
  let pointerAt = null;
  function drawPath() {
    const pts = sel.map(i => centers[i]).filter(Boolean);
    if (dragging && pointerAt && pts.length) pts.push(pointerAt);
    line.setAttribute('points', pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
  }

  function save() {
    if (quitting || !G) return;
    keep(SAVE_KEY, G);
  }

  // ---------- play ----------
  function start(id) {
    const lv = LEVELS[id];
    L = unpack(lv);
    let order = lv.letters.split('');
    G = { id, order, found: [], bonus: [], revealed: [], over: false };
    sel = [];
    P.next = id; keep(PROG_KEY, P);
    render(); save();
  }

  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1700);
  }
  function bounce(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  function flashWord(x, popNew, before) {
    x.cells.forEach((k, i) => {
      const el = cw.querySelector(`.cell[data-k="${k}"]`); if (!el) return;
      setTimeout(() => {
        if (popNew && !before.has(k)) bounce(el, 'pop'); else bounce(el, 'flash');
      }, i * 70);
    });
  }

  function submit() {
    if (!G || G.over) { sel = []; showSel(); return; }
    const w = sel.map(i => G.order[i]).join('');
    sel = []; showSel();
    if (!w) return;
    if (w.length < 3) { wordEl.textContent = w; wordEl.classList.remove('empty'); bounce(wordEl, 'nope'); toast('Words need at least 3 letters'); setTimeout(showSel, 400); return; }
    wordEl.textContent = w; wordEl.classList.remove('empty');
    const on = filled();
    if (L.answers.has(w)) {
      const x = L.words.find(y => y.w === w);
      const already = G.found.indexOf(w) >= 0 || x.cells.every(k => on.has(k));
      if (already) {
        if (G.found.indexOf(w) < 0) G.found.push(w);
        bounce(wordEl, 'nope'); toast('Already found'); flashWord(x, false, on); hud(); save();
      } else {
        G.found.push(w);
        bounce(wordEl, 'good');
        render(); flashWord(x, true, on);
        afterFill();
      }
    } else if (L.bonus.has(w)) {
      if (G.bonus.indexOf(w) >= 0) { bounce(wordEl, 'nope'); toast('Already found'); }
      else {
        G.bonus.push(w); P.bonus = (P.bonus || 0) + 1; keep(PROG_KEY, P);
        bounce(wordEl, 'good'); toast(`Bonus word: ${w}`); hud(); bounce($('#bonus-n'), 'bump'); save();
      }
    } else {
      bounce(wordEl, 'nope'); toast('Not in the word list');
    }
    setTimeout(() => { if (!sel.length) showSel(); }, 600);
  }

  // Words whose every square is filled count as found; then check for the end.
  function afterFill() {
    const on = filled();
    L.words.forEach(x => { if (G.found.indexOf(x.w) < 0 && x.cells.every(k => on.has(k))) G.found.push(x.w); });
    hud();
    if (allCells().every(k => on.has(k))) finish();
    else save();
  }

  function hint() {
    if (!G || G.over) return;
    const on = filled();
    // The shortest word still to find, then its first empty square.
    const todo = L.words.filter(x => G.found.indexOf(x.w) < 0 && x.cells.some(k => !on.has(k)))
      .sort((a, b) => a.w.length - b.w.length || a.cells.filter(k => !on.has(k)).length - b.cells.filter(k => !on.has(k)).length);
    if (!todo.length) return;
    const k = todo[0].cells.find(c => !on.has(c));
    G.revealed.push(k);
    render();
    const el = cw.querySelector(`.cell[data-k="${k}"]`); if (el) bounce(el, 'pop');
    afterFill();
  }

  function finish() {
    G.over = true; sel = [];
    if (P.done.indexOf(G.id) < 0) P.done.push(G.id);
    P.next = (G.id + 1) % LEVELS.length;
    keep(PROG_KEY, P);
    render(); save();
    setTimeout(showWin, 900);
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
  const mini = s => `<div class="mini" aria-hidden="true">${s.split('').map(c => `<span>${esc(c)}</span>`).join('')}</div>`;
  const progressLine = () => {
    const d = P.done.length;
    return d ? `${d} of ${LEVELS.length} levels done${P.bonus ? `, and ${P.bonus} bonus word${P.bonus > 1 ? 's' : ''} found` : ''}.` : `${LEVELS.length} levels, from three letters up to seven.`;
  };

  function showIntro() {
    openSheet(`
      ${mini('LOOP')}
      <h2>Letter Loop</h2>
      <p class="lede">Make words from the letters on the wheel to fill the crossword. Drag across the letters, or tap them one at a time and then tap the tick.</p>
      <p class="lede">Real words that aren't in the crossword count as bonus words. Stuck? Hint fills in one letter, and Shuffle moves the letters around.</p>
      <p class="stats">${progressLine()}</p>
      <div class="row">
        <button class="primary" data-act="play">Play level ${G.id + 1}</button>
        <button data-act="levels">Choose a level</button>
        <button class="ghost" data-theme-open>Change theme</button>
      </div>`, false);
  }
  function showWin() {
    const last = G.id === LEVELS.length - 1;
    const b = G.bonus.length, hints = G.revealed.length;
    let extra = b ? ` and ${b} bonus word${b > 1 ? 's' : ''}` : '';
    openSheet(`
      ${mini(LEVELS[G.id].letters)}
      <h2>${last ? 'You finished every level!' : `Level ${G.id + 1} done!`}</h2>
      <p class="lede">You found all ${L.words.length} words${extra}${hints ? `, with ${hints} hint${hints > 1 ? 's' : ''}` : ''}.</p>
      ${last ? `<p class="lede">That was the last of the ${LEVELS.length} levels. Next takes you back to level 1, or choose any level to play again.</p>` : ''}
      <p class="stats">${progressLine()}</p>
      <div class="row">
        <button class="primary" data-act="next">${last ? 'Back to level 1' : `Level ${G.id + 2}`}</button>
        <button class="ghost" data-act="close">See the board</button>
      </div>`, true);
  }
  function showBonus() {
    const list = G.bonus.length ? `<div class="words">${G.bonus.slice().sort().map(w => `<span>${esc(w)}</span>`).join('')}</div>` : '<p class="lede">None yet. Any real word you can make from the wheel that isn\'t in the crossword counts.</p>';
    openSheet(`
      <h2>Bonus words</h2>
      ${G.bonus.length ? `<p class="lede">Found on this level:</p>` : ''}
      ${list}
      <p class="stats">${P.bonus ? `${P.bonus} bonus word${P.bonus > 1 ? 's' : ''} found across all levels.` : ''}</p>
      <div class="row"><button class="primary" data-act="close">Done</button></div>`, true);
  }
  function showLevels() {
    const top = unlocked();
    const sizes = [];
    let h = '';
    LEVELS.forEach((lv, i) => {
      const n = lv.letters.length;
      if (sizes.indexOf(n) < 0) { sizes.push(n); h += `<h3>${n} letters</h3>`; }
      const done = P.done.indexOf(i) >= 0;
      h += `<button type="button" data-lv="${i}" class="${done ? 'done' : ''}${G && G.id === i ? ' cur' : ''}"${i > top ? ' disabled' : ''} aria-label="Level ${i + 1}${done ? ', done' : ''}">${i + 1}</button>`;
    });
    openSheet(`
      <h2>Levels</h2>
      <p class="lede">Play any level you've reached. Green ones are done.</p>
      <div class="lv">${h}</div>
      <div class="row"><button class="ghost" data-act="close">Close</button></div>`, true);
    const cur = sheet.querySelector('.lv .cur');
    if (cur) try { cur.scrollIntoView({ block: 'center' }); } catch (e) { /* ignore */ }
  }

  // ---------- the wheel: drag across letters, or tap one at a time ----------
  let dragging = false, moved = false, dropLast = false, pid = null;
  function hit(x, y, frac) {
    let best = -1, bd = Infinity;
    centers.forEach((p, i) => {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < bd) { bd = d; best = i; }
    });
    return bd <= lsize * frac ? best : -1;
  }
  function local(e) {
    const r = wheel.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  wheel.addEventListener('pointerdown', e => {
    if (!G || G.over || dragging) return;
    const [x, y] = local(e);
    const i = hit(x, y, 0.75);
    if (i < 0) return;
    e.preventDefault();
    dragging = true; moved = false; dropLast = false; pid = e.pointerId;
    try { wheel.setPointerCapture(pid); } catch (err) { /* ignore */ }
    if (sel.length && sel[sel.length - 1] === i) dropLast = true;
    else if (sel.indexOf(i) < 0) sel.push(i);
    pointerAt = [x, y];
    showSel();
  });
  wheel.addEventListener('pointermove', e => {
    if (!dragging || e.pointerId !== pid) return;
    const [x, y] = local(e);
    pointerAt = [x, y];
    const i = hit(x, y, 0.42);
    if (i >= 0 && i !== sel[sel.length - 1]) {
      if (sel.length >= 2 && sel[sel.length - 2] === i) { sel.pop(); moved = true; }
      else if (sel.indexOf(i) < 0) { sel.push(i); moved = true; }
      showSel();
    } else drawPath();
  });
  function up(e) {
    if (!dragging || (e && e.pointerId !== pid)) return;
    dragging = false; pointerAt = null;
    try { wheel.releasePointerCapture(pid); } catch (err) { /* ignore */ }
    if (moved) { submit(); return; }
    if (dropLast) sel.pop();
    showSel();
  }
  wheel.addEventListener('pointerup', up);
  wheel.addEventListener('pointercancel', e => { if (dragging && e.pointerId === pid) { dragging = false; pointerAt = null; showSel(); } });

  $('#enter').addEventListener('click', submit);
  $('#clear').addEventListener('click', () => { sel = []; showSel(); });
  $('#btn-shuffle').addEventListener('click', () => {
    if (!G || G.over) return;
    // Keep each letter's element so it slides to its new place.
    const n = G.order.length, perm = shuffle([...Array(n).keys()]);
    if (perm.every((p, i) => p === i)) perm.push(perm.shift());
    G.order = perm.map(p => G.order[p]);
    sel = [];
    const els = [...wheel.querySelectorAll('.lt')];
    els.forEach(el => { const old = +el.dataset.i; el.dataset.i = perm.indexOf(old); });
    placeLetters(parseFloat(wheel.style.getPropertyValue('--wd')) || wheel.clientWidth);
    showSel(); save();
  });
  $('#btn-hint').addEventListener('click', hint);
  $('#btn-bonus').addEventListener('click', showBonus);
  $('#btn-levels').addEventListener('click', showLevels);
  $('#btn-next').addEventListener('click', () => start((G.id + 1) % LEVELS.length));
  overlay.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) { if (overlay.dataset.dismiss && e.target === overlay) closeSheet(); return; }
    if (btn.dataset.lv != null) { closeSheet(); start(+btn.dataset.lv); return; }
    const act = btn.dataset.act;
    if (act === 'play' || act === 'close') closeSheet();
    else if (act === 'next') { closeSheet(); start((G.id + 1) % LEVELS.length); }
    else if (act === 'levels') showLevels();
  });
  // The home button quits: the board is dropped, level progress stays.
  $('#btn-home').addEventListener('click', () => {
    quitting = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
    location.href = './';
  });
  document.addEventListener('keydown', e => {
    if (!overlay.hidden) { if (e.key === 'Escape' && overlay.dataset.dismiss) closeSheet(); return; }
    if (!G || G.over) return;
    if (e.key === 'Enter') submit();
    else if (e.key === 'Backspace') { sel.pop(); showSel(); }
    else if (e.key === 'Escape') { sel = []; showSel(); }
    else if (/^[a-z]$/i.test(e.key)) {
      const ch = e.key.toUpperCase();
      const i = G.order.findIndex((c, k) => c === ch && sel.indexOf(k) < 0);
      if (i >= 0) { sel.push(i); showSel(); }
    }
  });

  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls')) e.preventDefault(); }, { passive: false });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  let rt = 0;
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(layout, 60); }).observe(document.getElementById('app'));
  window.addEventListener('orientationchange', () => setTimeout(layout, 250));

  // ---------- start ----------
  // A saved board is only here when the page reloaded mid-level (the menu clears it), so pick it back up.
  const saved = load(SAVE_KEY, null);
  if (saved && LEVELS[saved.id] && Array.isArray(saved.order) && saved.order.length === LEVELS[saved.id].letters.length && !saved.over) {
    L = unpack(LEVELS[saved.id]);
    G = Object.assign({ found: [], bonus: [], revealed: [] }, saved);
    render();
  } else {
    start(P.next);
    showIntro();
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) { /* not allowed here */ }
  }

  window.__loop = { get state() { return G; }, get level() { return L; }, get sel() { return sel; }, start, submit, hint, LEVELS, pick(i) { sel.push(i); showSel(); } };
})();
