/* Mahjong: the game screen. */
(function () {
  'use strict';
  const MJ = window.MJ, FACES = window.MJFaces;
  const $ = s => document.querySelector(s);
  const board = $('#board'), hudName = $('#hud-name'), hudTiles = $('#hud-tiles'), hudMoves = $('#hud-moves');
  const overlay = $('#overlay'), sheet = $('#sheet');
  const SAVE_KEY = 'mahjong.game.v1';
  const RATIO = 1.3, DEPTH = 0.11;

  // Tile art: one CSS class per face, each an SVG image.
  // Faces are coloured by the chosen theme (themes.js), and redrawn when it changes.
  const faceStyle = document.createElement('style'); document.head.appendChild(faceStyle);
  function injectFaces() {
    if (window.Themes) { faceStyle.textContent = window.Themes.faceCSS(FACES); return; }
    let css = '';
    for (const f of FACES.ALL_FACES) {
      css += `.f-${f}{--face:url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(FACES.faceSVG(f))}")}\n`;
    }
    faceStyle.textContent = css;
  }
  injectFaces();
  document.addEventListener('themechange', injectFaces);

  const store = {
    get() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } },
    set(v) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };

  let G = null;        // { layoutId, tiles, present, history }
  let layout = null, geo = null, els = [];
  let sel = -1, hintPairs = [], hintIdx = 0, hintTimer = 0, busy = false;

  const layoutById = id => MJ.LAYOUTS.find(l => l.id === id) || MJ.LAYOUTS[0];

  let quitting = false;
  function save() { if (!quitting) store.set(G); }

  function newGame(layoutId) {
    layout = layoutById(layoutId); geo = MJ.geometry(layout);
    const tiles = layout.friendly ? MJ.makeFriendlyDeal(layout, Math.random, layout.friendly[0], layout.friendly[1]) : MJ.makeDeal(layout);
    G = { layoutId: layout.id, tiles, present: new Array(geo.n).fill(true), history: [] };
    save(); buildBoard(true);
  }

  function resume(saved) {
    const l = layoutById(saved.layoutId), g = MJ.geometry(l);
    if (!Array.isArray(saved.tiles) || saved.tiles.length !== g.n || !Array.isArray(saved.present) || saved.present.length !== g.n) return false;
    layout = l; geo = g; G = { layoutId: l.id, tiles: saved.tiles, present: saved.present, history: saved.history || [] };
    buildBoard(false);
    return true;
  }

  function buildBoard(deal) {
    board.textContent = '';
    els = []; sel = -1; clearHint();
    const frag = document.createDocumentFragment();
    for (let i = 0; i < geo.n; i++) {
      const [x, y, z] = geo.pos[i];
      const el = document.createElement('div');
      el.className = 'tile f-' + G.tiles[i].face;
      el.dataset.i = i;
      el.style.zIndex = z * 1000 + (x + y) * 10 + x;
      if (!G.present[i]) el.classList.add('gone');
      if (deal) { el.classList.add('deal'); el.style.animationDelay = (z * 70 + (x + y) * 6) + 'ms'; }
      frag.appendChild(el); els.push(el);
    }
    board.appendChild(frag);
    hudName.textContent = `${layout.name} · ${layout.level}`;
    fit(); refresh();
    if (deal) setTimeout(() => els.forEach(e => e.classList.remove('deal')), 1400);
  }

  function fit() {
    if (!geo) return;
    const W = board.clientWidth, H = board.clientHeight;
    if (!W || !H) return;
    const sx = (geo.maxX - geo.minX) / 2, sy = (geo.maxY - geo.minY) / 2, layers = geo.maxZ + 1;
    const pad = Math.min(14, W * 0.03);
    let w = Math.min((W - 2 * pad) / (sx + DEPTH * layers), (H - 2 * pad) / (sy * RATIO + DEPTH * layers), 92);
    w = Math.floor(w * 2) / 2;
    const h = w * RATIO, d = w * DEPTH;
    const bw = sx * w + d * layers, bh = sy * h + d * layers;
    const ox = (W - bw) / 2 + d * geo.maxZ, oy = (H - bh) / 2 + d * geo.maxZ;
    board.style.setProperty('--w', w + 'px');
    board.style.setProperty('--h', h + 'px');
    board.style.setProperty('--d', d.toFixed(2) + 'px');
    board.style.setProperty('--r', (w * 0.13).toFixed(2) + 'px');
    for (let i = 0; i < geo.n; i++) {
      const [x, y, z] = geo.pos[i];
      els[i].style.left = (ox + (x - geo.minX) / 2 * w - z * d).toFixed(2) + 'px';
      els[i].style.top = (oy + (y - geo.minY) / 2 * h - z * d).toFixed(2) + 'px';
    }
  }

  function refresh() {
    let left = 0;
    for (let i = 0; i < geo.n; i++) {
      if (!G.present[i]) continue;
      left++;
      els[i].classList.toggle('blocked', !MJ.isFree(geo, G.present, i));
    }
    const moves = MJ.findMatches(layout, G.tiles, G.present).length;
    hudTiles.textContent = left === 1 ? '1 tile' : `${left} tiles`;
    hudMoves.textContent = moves === 1 ? '1 match' : `${moves} matches`;
    $('#btn-undo').disabled = !G.history.length;
    return { left, moves };
  }

  function select(i) {
    if (sel >= 0) els[sel].classList.remove('sel');
    sel = i;
    if (i >= 0) els[i].classList.add('sel');
  }

  function clearHint() {
    clearTimeout(hintTimer);
    for (const e of els) e.classList.remove('hint');
  }

  function nudge(el) {
    el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
    setTimeout(() => el.classList.remove('nope'), 400);
  }

  function tap(i) {
    if (busy || !G.present[i]) return;
    if (!MJ.isFree(geo, G.present, i)) { nudge(els[i]); return; }
    clearHint(); hintPairs = [];
    if (sel === i) { select(-1); return; }
    if (sel >= 0 && G.tiles[sel].kind === G.tiles[i].kind) { removePair(sel, i); return; }
    select(i);
  }

  function removePair(a, b) {
    select(-1);
    G.present[a] = false; G.present[b] = false;
    G.history.push([a, b]);
    for (const i of [a, b]) {
      const el = els[i];
      el.classList.add('out');
      setTimeout(() => { el.classList.remove('out'); el.classList.add('gone'); }, 260);
    }
    save();
    const st = refresh();
    if (st.left === 0) setTimeout(showWin, 420);
    else if (st.moves === 0) setTimeout(showStuck, 520);
  }

  function undo() {
    if (busy || !G.history.length) return;
    closeSheet();
    clearHint(); select(-1); hintPairs = [];
    const [a, b] = G.history.pop();
    G.present[a] = true; G.present[b] = true;
    for (const i of [a, b]) {
      const el = els[i];
      el.classList.remove('gone', 'out');
      el.classList.add('back');
      setTimeout(() => el.classList.remove('back'), 320);
    }
    save(); refresh();
  }

  function hint() {
    if (busy) return;
    clearHint();
    if (!hintPairs.length) {
      const res = MJ.solve(layout, G.tiles, G.present, 25000);
      if (res.status === 'stuck') { showDeadEnd(); return; }
      const ranked = MJ.rankHints(layout, G.tiles, G.present, MJ.findMatches(layout, G.tiles, G.present));
      if (res.status === 'solved') {
        const best = res.path[0];
        hintPairs = [best].concat(ranked.filter(p => !(p[0] === best[0] && p[1] === best[1]) && !(p[0] === best[1] && p[1] === best[0])));
      } else hintPairs = ranked;
      hintIdx = 0;
    }
    if (!hintPairs.length) { showStuck(); return; }
    const [a, b] = hintPairs[hintIdx % hintPairs.length];
    hintIdx++;
    select(-1);
    els[a].classList.add('hint'); els[b].classList.add('hint');
    hintTimer = setTimeout(clearHint, 2600);
  }

  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  function doShuffle() {
    closeSheet();
    // If the tiles left are stacked so no shuffle can clear them, put back recent pairs until one can.
    const present = G.present.slice(), hist = G.history.slice();
    let next = MJ.reshuffle(layout, G.tiles, present), back = 0;
    while (!next && hist.length) {
      const [a, b] = hist.pop();
      present[a] = true; present[b] = true; back++;
      next = MJ.reshuffle(layout, G.tiles, present);
    }
    if (!next) { showNoShuffle(); return; }
    busy = true; select(-1); clearHint(); hintPairs = [];
    board.classList.add('mixing');
    setTimeout(() => {
      G.tiles = next; G.present = present; G.history = [];
      for (let i = 0; i < geo.n; i++) els[i].className = 'tile f-' + G.tiles[i].face + (G.present[i] ? '' : ' gone');
      save();
      board.classList.remove('mixing');
      busy = false;
      const st = refresh();
      if (back) toast(back === 1 ? 'Put one pair back so the tiles could be shuffled' : `Put ${back} pairs back so the tiles could be shuffled`);
      if (st.moves === 0) setTimeout(showStuck, 520);
    }, 380);
  }

  // ---------- sheets ----------
  function openSheet(html, dismissable) {
    sheet.innerHTML = html;
    overlay.hidden = false;
    overlay.dataset.dismiss = dismissable ? '1' : '';
    requestAnimationFrame(() => overlay.classList.add('show'));
    const first = sheet.querySelector('button.primary, button');
    if (first) try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closeSheet() {
    overlay.classList.remove('show');
    overlay.hidden = true;
    sheet.textContent = '';
  }

  function preview(l) {
    const g = MJ.geometry(l);
    const sx = (g.maxX - g.minX), sy = (g.maxY - g.minY) * RATIO;
    const order = g.pos.map((p, i) => i).sort((a, b) => {
      const A = g.pos[a], B = g.pos[b];
      return (A[2] - B[2]) || (A[0] + A[1] - B[0] - B[1]) || (A[0] - B[0]);
    });
    let s = '';
    for (const i of order) {
      const [x, y, z] = g.pos[i];
      const px = x - g.minX - z * 0.35 + g.maxZ * 0.35, py = (y - g.minY) * RATIO - z * 0.35 + g.maxZ * 0.35;
      s += `<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="1.9" height="${(2 * RATIO - 0.1).toFixed(2)}" rx="0.3" class="z${z}"/>`;
    }
    const pad = g.maxZ * 0.35;
    return `<svg viewBox="-0.3 -0.3 ${(sx + pad + 0.8).toFixed(2)} ${(sy + pad + 0.8).toFixed(2)}" aria-hidden="true">${s}</svg>`;
  }

  function showPicker(canCancel) {
    const cur = G ? G.layoutId : '';
    const items = MJ.LAYOUTS.map(l => `
      <button class="pick${l.id === cur ? ' current' : ''}" data-layout="${l.id}">
        <span class="pv">${preview(l)}</span>
        <span class="pt"><b>${l.name}</b><small>${l.level} · ${l.pos.length} tiles</small></span>
      </button>`).join('');
    openSheet(`
      <h2>New game</h2>
      <p class="lede">Tap two matching tiles to clear them. A tile can be picked when nothing sits on it and its left or right side is open. Any flower matches any flower, and any season matches any season.</p>
      <div class="picks">${items}</div>
      <div class="row">${canCancel ? '<button class="ghost" data-act="close">Keep playing</button>' : ''}<button class="ghost" data-theme-open>Change theme</button></div>`, canCancel);
  }

  function showStuck() {
    if (!overlay.hidden) return;
    openSheet(`
      <h2>No more matches</h2>
      <p class="lede">The free tiles don't pair up. Shuffle the tiles that are left into a layout you can finish, or undo a few moves.</p>
      <div class="row">
        <button class="primary" data-act="shuffle">Shuffle</button>
        ${G.history.length ? '<button data-act="undo">Undo</button>' : ''}
        <button class="ghost" data-act="new">New game</button>
      </div>`, true);
  }

  function showDeadEnd() {
    openSheet(`
      <h2>This board can't be cleared from here</h2>
      <p class="lede">There are still matches, but no order of moves clears every tile. Undo a few moves, or shuffle the tiles that are left.</p>
      <div class="row">
        ${G.history.length ? '<button class="primary" data-act="undo">Undo</button>' : ''}
        <button${G.history.length ? '' : ' class="primary"'} data-act="shuffle">Shuffle</button>
        <button class="ghost" data-act="close">Keep playing</button>
      </div>`, true);
  }

  function showNoShuffle() {
    openSheet(`
      <h2>These tiles can't be reshuffled</h2>
      <p class="lede">The tiles left are stacked so that no shuffle can clear them. Undo a few moves or start a new game.</p>
      <div class="row">${G.history.length ? '<button class="primary" data-act="undo">Undo</button>' : ''}<button data-act="new">New game</button></div>`, true);
  }

  function showWin() {
    openSheet(`
      <div class="trophy" aria-hidden="true"><span class="t1 f-jR"></span><span class="t2 f-p1"></span><span class="t3 f-jG"></span></div>
      <h2>Board cleared!</h2>
      <p class="lede">You cleared ${layout.name}. Nicely done.</p>
      <div class="row">
        <button class="primary" data-act="again">Play ${layout.name} again</button>
        <button data-act="new">Choose a layout</button>
      </div>`, false);
  }

  overlay.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) { if (overlay.dataset.dismiss && e.target === overlay) closeSheet(); return; }
    const lay = btn.dataset.layout, act = btn.dataset.act;
    if (lay) { closeSheet(); newGame(lay); }
    else if (act === 'close') closeSheet();
    else if (act === 'shuffle') doShuffle();
    else if (act === 'undo') { closeSheet(); undo(); }
    else if (act === 'new') showPicker(G && G.present.some(Boolean));
    else if (act === 'again') { closeSheet(); newGame(layout.id); }
  });

  // ---------- input ----------
  board.addEventListener('pointerdown', e => {
    const el = e.target.closest('.tile');
    if (!el || el.classList.contains('gone')) return;
    e.preventDefault();
    tap(+el.dataset.i);
  });
  board.addEventListener('pointerdown', e => {
    if (!e.target.closest('.tile') && sel >= 0) select(-1);
  });
  $('#btn-new').addEventListener('click', () => showPicker(true));
  // The home button quits: the game is dropped, not kept.
  $('#btn-home').addEventListener('click', () => {
    quitting = true;
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
    location.href = './';
  });
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-hint').addEventListener('click', hint);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !overlay.hidden && overlay.dataset.dismiss) closeSheet();
    else if (overlay.hidden && (e.key === 'z' || e.key === 'u') ) undo();
    else if (overlay.hidden && e.key === 'h') hint();
  });

  // No page zoom or bounce: this is a game, not a page.
  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scrolls')) e.preventDefault(); }, { passive: false });

  const ro = new ResizeObserver(() => fit());
  ro.observe(board);
  window.addEventListener('orientationchange', () => setTimeout(fit, 250));

  // ---------- start ----------
  const saved = store.get();
  if (!(saved && saved.present && saved.present.some(Boolean) && resume(saved))) {
    newGame('pyramid');
    showPicker(false);
  } else {
    const st = refresh();
    if (st.moves === 0) setTimeout(showStuck, 400);
  }

  // Offline: cache every file so the game opens with no connection.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    try {
      // When a newer version installs, reload once so it shows straight away.
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && !reloaded) { reloaded = true; location.reload(); }
      });
      navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) { /* not allowed here */ }
  }

  window.__mj = { get state() { return G; }, tap, undo, hint, doShuffle, newGame, fit, refresh, get layout() { return layout; } };
})();
