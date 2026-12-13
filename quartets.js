/* Quartets: sort sixteen words into four groups of four. */
(function () {
  'use strict';
  const PUZZLES = window.QuartetsPuzzles;
  const $ = s => document.querySelector(s);
  const board = $('#board'), grid = $('#grid'), overlay = $('#overlay'), sheet = $('#sheet');
  const SAVE_KEY = 'quartets.game.v1', STATS_KEY = 'quartets.stats.v1', PLAYED_KEY = 'quartets.played.v1';
  const MISTAKES = 4;
  const LEVELS = ['Easiest', 'Medium', 'Hard', 'Trickiest'];

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let stats = load(STATS_KEY, { played: 0, won: 0, perfect: 0 });
  let G = null;     // { id, order:[words left, in grid order], solved:[levels, in the order found], missed:[levels shown after a loss], sel:[words], left, guesses:[keys], over, won, marked }
  let busy = false, quitting = false;

  const puzzle = () => PUZZLES[G.id];
  const groupOf = w => puzzle().groups.find(g => g.words.indexOf(w) >= 0);
  const keyOf = ws => ws.slice().sort().join('|');

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // ---------- picking a puzzle: none repeats on this device until all have been played ----------
  function pickPuzzle() {
    let played = load(PLAYED_KEY, []).filter(id => id < PUZZLES.length);
    let fresh = PUZZLES.map(p => p.id).filter(id => played.indexOf(id) < 0);
    let wrapped = false;
    if (!fresh.length) { played = []; keep(PLAYED_KEY, played); fresh = PUZZLES.map(p => p.id); wrapped = true; }
    return { id: fresh[Math.floor(Math.random() * fresh.length)], wrapped };
  }
  function markPlayed() {
    if (G.marked) return;
    G.marked = true;
    const played = load(PLAYED_KEY, []);
    if (played.indexOf(G.id) < 0) { played.push(G.id); keep(PLAYED_KEY, played); }
  }
  function remaining() {
    const played = load(PLAYED_KEY, []);
    return PUZZLES.filter(p => played.indexOf(p.id) < 0).length;
  }

  // ---------- layout ----------
  function layout() {
    const W = board.clientWidth - 20, H = board.clientHeight - 12;
    if (W <= 0 || H <= 0) return;
    const gap = Math.max(6, Math.min(10, W * 0.02));
    const tw = Math.floor(Math.min(150, (W - gap * 3) / 4));
    const th = Math.floor(Math.max(40, Math.min(tw * 0.78, 96, (H - gap * 3) / 4)));
    grid.style.setProperty('--tw', tw + 'px');
    grid.style.setProperty('--th', th + 'px');
    grid.style.setProperty('--gap', gap + 'px');
    const fs = Math.max(11, Math.min(20, tw * 0.17, th * 0.3));
    grid.style.setProperty('--fs', fs.toFixed(1) + 'px');
    // Long words shrink to fit their tile.
    grid.querySelectorAll('.wt').forEach(el => {
      const n = el.dataset.w.length;
      const fit = (tw - 10) / (n * 0.66);
      el.style.fontSize = n > 0 && fit < fs ? Math.max(8.5, fit).toFixed(1) + 'px' : '';
    });
  }

  // ---------- drawing ----------
  function render() {
    let h = '';
    for (const lv of G.solved.concat(G.missed)) {
      const g = puzzle().groups[lv];
      h += `<div class="bar l${lv}${G.missed.indexOf(lv) >= 0 ? ' missed' : ''}" aria-label="${esc(g.name)}: ${esc(g.words.join(', '))}"><b>${esc(g.name)}</b><small>${esc(g.words.join(', '))}</small></div>`;
    }
    for (const w of G.order) h += `<button type="button" class="wt${G.sel.indexOf(w) >= 0 ? ' sel' : ''}" data-w="${esc(w)}" aria-pressed="${G.sel.indexOf(w) >= 0}"><span>${esc(w)}</span></button>`;
    grid.innerHTML = h;
    layout();
    hud();
  }
  function hud() {
    $('#dots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('gone', i >= G.left));
    $('#dots').setAttribute('aria-label', `${G.left} mistakes left`);
    const over = G.over;
    $('#btn-shuffle').hidden = over; $('#btn-clear').hidden = over; $('#btn-submit').hidden = over;
    $('#btn-next').hidden = !over;
    $('#btn-submit').disabled = G.sel.length !== 4 || busy;
    $('#btn-clear').disabled = !G.sel.length || busy;
    $('#btn-shuffle').disabled = busy;
  }
  function tileEl(w) { return grid.querySelector(`.wt[data-w="${w}"]`); }

  function save() {
    if (quitting || !G) return;
    keep(SAVE_KEY, G);
  }

  // ---------- play ----------
  function newGame() {
    const pick = pickPuzzle();
    const p = PUZZLES[pick.id];
    G = { id: p.id, order: shuffle([].concat.apply([], p.groups.map(g => g.words))), solved: [], missed: [], sel: [], left: MISTAKES, guesses: [], over: false, won: false, marked: false };
    busy = false;
    render(); save();
    if (pick.wrapped) toast(`You've played all ${PUZZLES.length} puzzles, so they start over`);
  }

  function tap(w) {
    if (busy || G.over) return;
    const i = G.sel.indexOf(w);
    if (i >= 0) G.sel.splice(i, 1);
    else if (G.sel.length < 4) G.sel.push(w);
    else { toast('Four at a time'); return; }
    const el = tileEl(w);
    if (el) { el.classList.toggle('sel', i < 0); el.setAttribute('aria-pressed', i < 0); }
    hud(); save();
  }

  function submit() {
    if (busy || G.over || G.sel.length !== 4) return;
    const k = keyOf(G.sel);
    if (G.guesses.indexOf(k) >= 0) { toast('You already tried those four'); return; }
    G.guesses.push(k);
    markPlayed();
    busy = true; hud();
    const sel = G.sel.slice();
    // The four chosen words hop in turn, then the answer.
    G.order.filter(w => sel.indexOf(w) >= 0).forEach((w, n) => {
      const el = tileEl(w); if (!el) return;
      setTimeout(() => { el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop'); }, n * 90);
    });
    setTimeout(() => {
      const g = groupOf(sel[0]);
      const right = sel.every(w => g.words.indexOf(w) >= 0);
      if (right) {
        G.solved.push(g.level);
        G.order = G.order.filter(w => sel.indexOf(w) < 0);
        G.sel = [];
        busy = false;
        render();
        if (G.solved.length === 4) finish(true);
        else save();
        return;
      }
      // Wrong: is it one away from a group?
      const counts = puzzle().groups.map(gr => sel.filter(w => gr.words.indexOf(w) >= 0).length);
      const oneAway = counts.some(c => c === 3);
      G.left--;
      sel.forEach(w => { const el = tileEl(w); if (el) { el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope'); } });
      busy = false;
      hud(); save();
      if (G.left <= 0) { setTimeout(() => finish(false), 450); return; }
      toast(oneAway ? 'One away!' : (G.left === 1 ? 'Last chance' : 'Not a group'));
    }, 4 * 90 + 380);
  }

  function finish(won) {
    G.over = true; G.won = won; G.sel = [];
    stats.played++; if (won) { stats.won++; if (G.left === MISTAKES) stats.perfect++; }
    keep(STATS_KEY, stats);
    markPlayed();
    if (won) { render(); save(); setTimeout(showWin, 500); return; }
    // Show the groups that were left, easiest first.
    busy = true; render();
    const rest = puzzle().groups.map(g => g.level).filter(lv => G.solved.indexOf(lv) < 0);
    rest.forEach((lv, n) => setTimeout(() => {
      G.missed.push(lv);
      G.order = G.order.filter(w => puzzle().groups[lv].words.indexOf(w) < 0);
      if (n === rest.length - 1) busy = false;
      render(); save();
      if (n === rest.length - 1) setTimeout(showLost, 700);
    }, 350 + n * 650));
  }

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
    const first = sheet.querySelector('button.primary') || sheet.querySelector('button');
    if (first) try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closeSheet() { overlay.classList.remove('show'); overlay.hidden = true; sheet.textContent = ''; }

  function statsLine() {
    const left = remaining();
    const rest = left ? `${left} of ${PUZZLES.length} puzzles left to play.` : `You've played all ${PUZZLES.length} puzzles, so the next one starts them over.`;
    return stats.played ? `Solved ${stats.won} of ${stats.played}. ${rest}` : `${PUZZLES.length} puzzles to play.`;
  }
  const levelsArt = () => `<div class="levels" aria-hidden="true">${LEVELS.map((l, i) => `<span class="l${i}">${l}</span>`).join('')}</div>`;

  function showIntro() {
    openSheet(`
      ${levelsArt()}
      <h2>Quartets</h2>
      <p class="lede">Sixteen words hide four groups of four. Tap four words you think belong together, then Submit. Some words seem to fit more than one group, so take care.</p>
      <p class="lede">You can make four mistakes. Groups go from easiest to trickiest, and each one you find gets its color.</p>
      <p class="stats">${statsLine()}</p>
      <div class="row">
        <button class="primary" data-act="play">Play</button>
        <button class="ghost" data-theme-open>Change theme</button>
      </div>`, false);
  }
  function showWin() {
    const m = MISTAKES - G.left;
    openSheet(`
      ${levelsArt()}
      <h2>${m ? 'Solved!' : 'Perfect!'}</h2>
      <p class="lede">You found all four groups${m ? ` with ${m} mistake${m > 1 ? 's' : ''}` : ' without a single mistake'}.</p>
      <p class="stats">${statsLine()}</p>
      <div class="row">
        <button class="primary" data-act="next">Next puzzle</button>
        <button class="ghost" data-act="close">See the board</button>
      </div>`, true);
  }
  function showLost() {
    const n = G.solved.length;
    openSheet(`
      <h2>Out of guesses</h2>
      <p class="lede">You found ${n ? (n === 1 ? 'one group' : n === 2 ? 'two groups' : 'three groups') : 'no groups'} this time. The rest are shown on the board.</p>
      <p class="stats">${statsLine()}</p>
      <div class="row">
        <button class="primary" data-act="next">Next puzzle</button>
        <button class="ghost" data-act="close">See the board</button>
      </div>`, true);
  }

  // ---------- input ----------
  grid.addEventListener('click', e => {
    const b = e.target.closest('.wt');
    if (b) tap(b.dataset.w);
  });
  overlay.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) { if (overlay.dataset.dismiss && e.target === overlay) closeSheet(); return; }
    const act = btn.dataset.act;
    if (act === 'play') { closeSheet(); }
    else if (act === 'next') { closeSheet(); newGame(); }
    else if (act === 'close') closeSheet();
  });
  $('#btn-shuffle').addEventListener('click', () => {
    if (busy || G.over) return;
    G.order = shuffle(G.order.slice());
    render(); save();
  });
  $('#btn-clear').addEventListener('click', () => { if (busy) return; G.sel = []; render(); save(); });
  $('#btn-submit').addEventListener('click', submit);
  $('#btn-next').addEventListener('click', () => { if (!busy) newGame(); });
  // The home button quits: the game is dropped, not kept.
  $('#btn-home').addEventListener('click', () => {
    quitting = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
    location.href = './';
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !overlay.hidden && overlay.dataset.dismiss) closeSheet();
    else if (overlay.hidden && e.key === 'Enter') submit();
  });

  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls')) e.preventDefault(); }, { passive: false });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  let rt = 0;
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(layout, 60); }).observe(board);
  window.addEventListener('orientationchange', () => setTimeout(layout, 250));

  // ---------- start ----------
  // A saved game is only here when the page reloaded mid-game (the menu clears it), so pick it back up.
  const saved = load(SAVE_KEY, null);
  if (saved && PUZZLES[saved.id] && Array.isArray(saved.order) && !saved.over) {
    G = Object.assign({ missed: [], guesses: [], sel: [] }, saved);
    render();
  } else {
    newGame();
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

  window.__qt = { get state() { return G; }, tap, submit, newGame, render, PUZZLES };
})();
