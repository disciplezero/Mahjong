/* Sudoku: fill the grid so every row, column and box holds 1 to 9 once. */
(function () {
  'use strict';
  const SD = window.Sudoku;
  const $ = s => document.querySelector(s);
  const board = $('#board'), grid = $('#grid'), pad = $('#pad'), overlay = $('#overlay'), sheet = $('#sheet');
  const SAVE_KEY = 'sudoku.game.v1', STATS_KEY = 'sudoku.stats.v1', SET_KEY = 'sudoku.settings.v1';
  const LEVELS = SD.LEVELS;

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const levelOf = key => LEVELS.find(l => l.key === key) || LEVELS[0];
  const fmtTime = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

  const settings = Object.assign({ level: 'easy', same: true, conflicts: true }, load(SET_KEY, {}));
  const stats = load(STATS_KEY, {});
  LEVELS.forEach(l => { stats[l.key] = Object.assign({ played: 0, won: 0, best: 0 }, stats[l.key]); });

  // G: { lv, given:'81 digits', sol:'81 digits', v:[81], notes:[81 bitmasks], hist:[[ [i, v, notes], ... ]], sel, time, hints, won, counted }
  let G = null, notesMode = false, quitting = false, busy = false;

  // ---------- build the grid and the number pad once ----------
  const cells = new Array(81);
  for (let b = 0; b < 9; b++) {
    const box = document.createElement('div');
    box.className = 'box';
    for (let k = 0; k < 9; k++) {
      const i = (((b / 3) | 0) * 3 + ((k / 3) | 0)) * 9 + (b % 3) * 3 + (k % 3);
      const c = document.createElement('div');
      c.className = 'cell'; c.dataset.i = i; c.setAttribute('role', 'gridcell');
      box.appendChild(c); cells[i] = c;
    }
    grid.appendChild(box);
  }
  for (let d = 1; d <= 9; d++) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.d = d;
    b.innerHTML = `<b>${d}</b><small></small>`;
    pad.appendChild(b);
  }

  // ---------- layout ----------
  function layout() {
    const W = board.clientWidth - 16, H = board.clientHeight - 8;
    if (W <= 0 || H <= 0) return;
    const thick = W > 500 && H > 500 ? 4 : 3;
    const cs = Math.floor((Math.min(W, H, 620) - thick * 4 - 6) / 9);
    const bw = cs * 9 + 6 + thick * 4;
    grid.style.setProperty('--thick', thick + 'px');
    document.documentElement.style.setProperty('--bw', bw + 'px');
    document.documentElement.style.setProperty('--cs', cs + 'px');
    const land = matchMedia('(orientation:landscape) and (max-height:560px)').matches;
    const pw = pad.clientWidth || 360;
    const ph = land ? Math.max(40, Math.min(54, (pw - 20) / 5 * .8)) : Math.max(46, Math.min(66, (pw - 40) / 9 * 1.4));
    pad.style.setProperty('--ph', Math.round(ph) + 'px');
  }

  // ---------- drawing ----------
  const isGiven = i => G.given[i] !== '0';
  function conflictsAt(i) {
    const d = G.v[i];
    if (!d) return false;
    return SD.PEERS[i].some(p => G.v[p] === d);
  }
  function render() {
    if (!G) return;
    const sel = G.sel, sd = sel >= 0 ? G.v[sel] : 0;
    const peers = sel >= 0 ? new Set(SD.PEERS[sel]) : new Set();
    for (let i = 0; i < 81; i++) {
      const c = cells[i], d = G.v[i];
      let cls = 'cell';
      if (d && !isGiven(i)) cls += ' user';
      if (i === sel) cls += ' sel';
      else if (settings.same && sd && d === sd) cls += ' same';
      else if (peers.has(i)) cls += ' peer';
      if (settings.conflicts && d && !isGiven(i) && conflictsAt(i)) cls += ' bad';
      if (c.className.indexOf('pop') >= 0 && c.dataset.v === String(d)) cls += ' pop';
      c.className = cls;
      let h;
      if (d) h = `<span class="d">${d}</span>`;
      else if (G.notes[i]) {
        h = '<span class="nt">';
        for (let n = 1; n <= 9; n++) h += `<i${settings.same && sd === n && (G.notes[i] & (1 << n)) ? ' class="hi"' : ''}>${G.notes[i] & (1 << n) ? n : ''}</i>`;
        h += '</span>';
      } else h = '';
      if (c.dataset.h !== h) { c.innerHTML = h; c.dataset.h = h; }
      c.dataset.v = d;
      const r = Math.floor(i / 9) + 1, col = i % 9 + 1;
      c.setAttribute('aria-label', `Row ${r}, column ${col}, ${d ? d + (isGiven(i) ? ', given' : '') : 'empty'}`);
      c.setAttribute('aria-selected', i === sel);
    }
    // How many of each number are still to place.
    const count = new Array(10).fill(0);
    G.v.forEach(d => { if (d) count[d]++; });
    pad.querySelectorAll('button').forEach(b => {
      const d = +b.dataset.d, left = 9 - count[d];
      b.classList.toggle('done', left <= 0);
      b.querySelector('small').textContent = left > 0 ? left : '';
      b.setAttribute('aria-label', notesMode ? `Note ${d}` : `${d}, ${Math.max(0, left)} left`);
    });
    pad.classList.toggle('notes', notesMode);
    hud();
  }
  function hud() {
    $('#hud-level').textContent = levelOf(G.lv).name;
    $('#hud-time').textContent = fmtTime(G.time);
    $('#btn-undo').disabled = !G.hist.length || G.won;
    $('#btn-erase').disabled = G.won;
    $('#btn-hint').disabled = G.won;
    const nb = $('#btn-notes');
    nb.classList.toggle('on', notesMode); nb.setAttribute('aria-pressed', notesMode);
    $('#notes-flag').textContent = notesMode ? 'ON' : 'OFF';
  }
  function popCell(i) {
    const c = cells[i];
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  }

  function save() {
    if (quitting || !G) return;
    keep(SAVE_KEY, G);
  }

  // ---------- play ----------
  function newGame(lvKey) {
    busy = true;
    $('#making').classList.add('show');
    grid.style.opacity = '.35';
    // Let the page draw "Making a puzzle…" before the work starts.
    setTimeout(() => {
      const p = SD.generate(lvKey);
      G = { lv: lvKey, given: p.puzzle, sol: p.solution, v: p.puzzle.split('').map(Number), notes: new Array(81).fill(0), hist: [], sel: -1, time: 0, hints: 0, won: false, counted: false };
      notesMode = false;
      busy = false;
      $('#making').classList.remove('show');
      grid.style.opacity = '';
      render(); save();
    }, 60);
  }

  function select(i) {
    if (!G || busy) return;
    G.sel = i;
    render(); save();
  }

  // Record the cells a move changes so Undo can put them back.
  function change(list) {
    const step = [];
    for (const [i, v, notes] of list) {
      if (G.v[i] === v && G.notes[i] === notes) continue;
      step.push([i, G.v[i], G.notes[i]]);
      G.v[i] = v; G.notes[i] = notes;
    }
    if (step.length) G.hist.push(step);
    return step.length > 0;
  }

  function startCount() {
    if (!G.counted) { G.counted = true; stats[G.lv].played++; keep(STATS_KEY, stats); }
  }

  function enter(d) {
    if (!G || busy || G.won) return;
    const i = G.sel;
    if (i < 0) { toast('Tap a square first'); return; }
    if (isGiven(i)) { toast('That number is part of the puzzle'); return; }
    if (notesMode) {
      if (G.v[i]) { toast('Erase the number to add notes'); return; }
      change([[i, 0, G.notes[i] ^ (1 << d)]]);
      startCount(); render(); save();
      return;
    }
    if (G.v[i] === d) { change([[i, 0, 0]]); render(); save(); return; }
    // Place it, and clear that note from the row, column and box.
    const list = [[i, d, 0]];
    for (const p of SD.PEERS[i]) if (!G.v[p] && (G.notes[p] & (1 << d))) list.push([p, 0, G.notes[p] & ~(1 << d)]);
    change(list);
    startCount();
    render(); popCell(i); save();
    checkWin();
  }

  function erase() {
    if (!G || busy || G.won) return;
    const i = G.sel;
    if (i < 0) { toast('Tap a square first'); return; }
    if (isGiven(i)) { toast('That number is part of the puzzle'); return; }
    if (!G.v[i] && !G.notes[i]) return;
    change([[i, 0, 0]]);
    render(); save();
  }

  function undo() {
    if (!G || busy || G.won || !G.hist.length) return;
    const step = G.hist.pop();
    for (let k = step.length - 1; k >= 0; k--) { const [i, v, notes] = step[k]; G.v[i] = v; G.notes[i] = notes; }
    G.sel = step[0][0];
    render(); save();
  }

  function hint() {
    if (!G || busy || G.won) return;
    let i = G.sel;
    const right = j => G.v[j] === +G.sol[j];
    if (i < 0 || isGiven(i) || right(i)) {
      // Pick the empty square with the fewest possible numbers, so the hint teaches something.
      let best = -1, bestN = 10;
      for (let j = 0; j < 81; j++) if (!right(j)) {
        if (G.v[j]) { best = j; break; }
        let n = 0; for (let d = 1; d <= 9; d++) if (!SD.PEERS[j].some(p => G.v[p] === d)) n++;
        if (n < bestN) { best = j; bestN = n; }
      }
      if (best < 0) return;
      i = best;
    }
    const d = +G.sol[i];
    const list = [[i, d, 0]];
    for (const p of SD.PEERS[i]) if (!G.v[p] && (G.notes[p] & (1 << d))) list.push([p, 0, G.notes[p] & ~(1 << d)]);
    G.sel = i;
    change(list);
    G.hints++;
    startCount();
    render(); popCell(i); save();
    checkWin();
  }

  function checkWin() {
    for (let i = 0; i < 81; i++) if (G.v[i] !== +G.sol[i]) {
      if (G.v.every(x => x)) toast('Every square is full, but something is off');
      return;
    }
    G.won = true; G.sel = -1;
    const st = stats[G.lv];
    st.won++;
    const record = !st.best || G.time < st.best;
    if (record) st.best = G.time;
    keep(STATS_KEY, stats);
    render(); save();
    busy = true;
    // A ripple from the top left corner.
    for (let i = 0; i < 81; i++) {
      const c = cells[i], delay = (Math.floor(i / 9) + i % 9) * 45;
      setTimeout(() => { c.classList.remove('wave'); void c.offsetWidth; c.classList.add('wave'); }, delay);
    }
    setTimeout(() => { busy = false; showWin(record); }, 16 * 45 + 750);
  }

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
    const first = sheet.querySelector('button.primary') || sheet.querySelector('button');
    if (first) try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closeSheet() { overlay.classList.remove('show'); overlay.hidden = true; sheet.textContent = ''; }

  let pickLv = settings.level;
  function statsLine(key) {
    const st = stats[key], name = levelOf(key).name;
    if (!st.played) return `${name}: every puzzle has exactly one answer.`;
    return `${name}: solved ${st.won} of ${st.played}${st.best ? `, best time ${fmtTime(st.best)}` : ''}.`;
  }
  const optsHTML = () => `
      <div class="opts">
        <button type="button" class="opt" role="switch" data-opt="same" aria-checked="${settings.same}"><span>Highlight matching numbers<small>Tap a 5 to see every 5</small></span><span class="sw"></span></button>
        <button type="button" class="opt" role="switch" data-opt="conflicts" aria-checked="${settings.conflicts}"><span>Show clashes<small>Marks a number that's twice in a row, column or box</small></span><span class="sw"></span></button>
      </div>`;
  const miniArt = () => {
    const d = [5, 3, 0, 6, 0, 9, 0, 8, 2];
    return `<div class="mini" aria-hidden="true">${d.map((x, k) => `<span class="${k === 7 || k === 1 ? 'u' : ''}">${x || ''}</span>`).join('')}</div>`;
  };

  function showNew(canCancel) {
    pickLv = settings.level;
    openSheet(`
      ${canCancel ? '' : miniArt()}
      <h2>${canCancel ? 'New puzzle' : 'Sudoku'}</h2>
      <p class="lede">Fill every row, column and 3×3 box with the numbers 1 to 9, each once. Tap a square, then tap a number. Turn on Notes to pencil in the numbers a square might be.</p>
      <div class="seg" role="radiogroup" aria-label="Difficulty">
        ${LEVELS.map(l => `<button type="button" role="radio" data-lv="${l.key}"><b>${l.name}</b><small>${l.blurb}</small></button>`).join('')}
      </div>
      ${optsHTML()}
      <p class="stats" id="stats-line"></p>
      <div class="row">
        <button class="primary" data-act="play">Play</button>
        ${canCancel ? '<button class="ghost" data-act="close">Keep playing</button>' : ''}
        <button class="ghost" data-theme-open>Change theme</button>
      </div>`, canCancel);
    markSeg();
  }
  function markSeg() {
    sheet.querySelectorAll('.seg button').forEach(b => { const on = b.dataset.lv === pickLv; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    const sl = sheet.querySelector('#stats-line'); if (sl) sl.textContent = statsLine(pickLv);
  }
  function showOpts() {
    openSheet(`
      <h2>Options</h2>
      ${optsHTML()}
      <div class="row">
        <button class="primary" data-act="close">Done</button>
        <button class="ghost" data-theme-open>Change theme</button>
      </div>`, true);
  }
  function showWin(record) {
    const lv = levelOf(G.lv);
    const extra = G.hints ? ` You used ${G.hints === 1 ? 'one hint' : G.hints + ' hints'}.` : '';
    openSheet(`
      ${miniArt()}
      <h2>${record && stats[G.lv].won > 1 ? 'New best time!' : 'Solved!'}</h2>
      <p class="lede">You finished the ${lv.name.toLowerCase()} puzzle in ${fmtTime(G.time)}.${extra}</p>
      <p class="stats">${statsLine(G.lv)}</p>
      <div class="row">
        <button class="primary" data-act="again">Another ${lv.name.toLowerCase()}</button>
        <button data-act="new">Change level</button>
        <button class="ghost" data-act="close">See the grid</button>
      </div>`, true);
  }

  // ---------- input ----------
  grid.addEventListener('click', e => {
    const c = e.target.closest('.cell');
    if (c) select(+c.dataset.i);
  });
  pad.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) enter(+b.dataset.d);
  });
  overlay.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) { if (overlay.dataset.dismiss && e.target === overlay) closeSheet(); return; }
    if (btn.dataset.lv) { pickLv = btn.dataset.lv; markSeg(); return; }
    if (btn.dataset.opt) {
      const k = btn.dataset.opt;
      settings[k] = !settings[k]; keep(SET_KEY, settings);
      btn.setAttribute('aria-checked', settings[k]);
      if (G) render();
      return;
    }
    const act = btn.dataset.act;
    if (act === 'play') { settings.level = pickLv; keep(SET_KEY, settings); closeSheet(); newGame(pickLv); }
    else if (act === 'close') closeSheet();
    else if (act === 'new') showNew(!G.won);
    else if (act === 'again') { closeSheet(); newGame(G.lv); }
  });
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-erase').addEventListener('click', erase);
  $('#btn-hint').addEventListener('click', hint);
  $('#btn-notes').addEventListener('click', () => { if (!G || G.won) return; notesMode = !notesMode; render(); });
  $('#btn-new').addEventListener('click', () => { if (!busy && G) showNew(!G.won); });
  $('#btn-opts').addEventListener('click', showOpts);
  // The home button quits: the game is dropped, not kept.
  $('#btn-home').addEventListener('click', () => {
    quitting = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
    location.href = './';
  });
  document.addEventListener('keydown', e => {
    if (!overlay.hidden) { if (e.key === 'Escape' && overlay.dataset.dismiss) closeSheet(); return; }
    if (!G) return;
    if (e.key >= '1' && e.key <= '9') enter(+e.key);
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') erase();
    else if (e.key === 'n') $('#btn-notes').click();
    else if (e.key === 'z' || e.key === 'u') undo();
    else if (e.key.startsWith('Arrow')) {
      const i = G.sel < 0 ? 40 : G.sel, r = Math.floor(i / 9), c = i % 9;
      const m = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      select(((r + m[0] + 9) % 9) * 9 + (c + m[1] + 9) % 9);
      e.preventDefault();
    }
  });

  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls')) e.preventDefault(); }, { passive: false });

  // Clock: counts while a puzzle is open and on screen.
  setInterval(() => {
    if (!G || G.won || busy || document.hidden || !overlay.hidden) return;
    G.time++; $('#hud-time').textContent = fmtTime(G.time);
    if (G.time % 5 === 0) save();
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  let rt = 0;
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(layout, 60); }).observe(board);
  window.addEventListener('orientationchange', () => setTimeout(layout, 250));
  layout();

  // ---------- start ----------
  // A saved game is only here when the page reloaded mid-game (the menu clears it), so pick it back up.
  const saved = load(SAVE_KEY, null);
  if (saved && typeof saved.given === 'string' && saved.given.length === 81 && Array.isArray(saved.v) && saved.v.length === 81 && !saved.won) {
    G = Object.assign({ hist: [], notes: new Array(81).fill(0), sel: -1, time: 0, hints: 0 }, saved);
    render();
  } else {
    // An empty grid behind the level picker until a puzzle is made.
    G = { lv: settings.level, given: '0'.repeat(81), sol: '0'.repeat(81), v: new Array(81).fill(0), notes: new Array(81).fill(0), hist: [], sel: -1, time: 0, hints: 0, won: false, counted: false };
    render();
    G.won = true; // nothing to play yet
    hud();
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

  window.__sd = { get state() { return G; }, select, enter, erase, undo, hint, newGame, render, showNew, get busy() { return busy; }, set notes(v) { notesMode = v; render(); } };
})();
