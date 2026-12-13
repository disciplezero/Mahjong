/* The table shared by FreeCell, Spider, TriPeaks, Pyramid, Golf and Yukon.
   Each game supplies its rules (CGRules[id]); this file draws the cards, handles taps and drags,
   undo, hints, saving, the sheets and the clock. A tap selects a card, a second tap places it. */
(function (root) {
  'use strict';

  // ---------- helpers the rules use too ----------
  const CG = root.CG = root.CG || {};
  CG.mulberry32 = function (a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  };
  CG.shuffle = function (rnd, n) {
    const d = [];
    for (let i = 0; i < n; i++) d.push(i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
    return d;
  };
  // The 24 ways to swap suits around; games that only look at ranks stay winnable under any of them.
  CG.PERMS = (function () {
    const out = [];
    (function go(a, rest) { if (!rest.length) { out.push(a); return; } rest.forEach((x, k) => go(a.concat(x), rest.slice(0, k).concat(rest.slice(k + 1)))); })([], [0, 1, 2, 3]);
    return out;
  })();
  CG.suit = c => ((c % 52) / 13) | 0;
  CG.rank = c => c % 13 + 1;
  CG.red = c => { const s = CG.suit(c); return s === 1 || s === 2; };
  CG.top = a => a.length ? a[a.length - 1] : -1;
  CG.clone = s => JSON.parse(JSON.stringify(s));
  CG.RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  // A fanned column. Squeezes the spacing so the column fits in `avail` pixels below its top.
  CG.fan = function (out, cards, down, x, y, avail, ch, pile, z0, opt) {
    const o = opt || {};
    const nd = Math.min(down || 0, cards.length), nu = cards.length - nd;
    let dd = ch * (o.dd || 0.12), du = ch * (o.du || 0.29);
    const need = () => nd * dd + Math.max(0, nu - 1) * du;
    if (need() > avail && nu > 1) du = Math.max(ch * (o.minDu || 0.17), (avail - nd * dd) / (nu - 1));
    if (need() > avail && need() > 0) { const k = avail / need(); dd *= k; du *= k; }
    let yy = y;
    for (let i = 0; i < cards.length; i++) {
      out[cards[i]] = { x, y: yy, z: z0 + i, down: i < nd, pile, idx: i };
      yy += i < nd ? dd : du;
    }
  };
  // A squared-up pile; the top two cards lift a little so it looks like a stack.
  CG.stack = function (out, cards, x, y, pile, z0, down) {
    const n = cards.length;
    for (let i = 0; i < n; i++) {
      const fromTop = n - 1 - i, lift = n >= 3 && fromTop < 2 ? (2 - fromTop) * 1.1 : 0;
      out[cards[i]] = { x, y: y - lift, z: z0 + i, down: !!down, pile, idx: i };
    }
  };

  const ICON_STOCK = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';
  CG.ICON_STOCK = ICON_STOCK;

  // ---------- the game screen ----------
  CG.start = function (def) {
    const ART = root.KLArt;
    const $ = s => document.querySelector(s);
    const board = $('#board'), overlay = $('#overlay'), sheet = $('#sheet'), finishBtn = $('#finish');
    const SAVE_KEY = def.id + '.game.v1', SET_KEY = def.id + '.settings.v1', STATS_KEY = def.id + '.stats.v1';
    const N = def.deckSize || 52;
    const HIST_MAX = 400;
    const face = (c, mode) => def.face ? def.face(c, mode) : c % 52;
    const modes = def.modes || [{ v: 0, name: '' }];
    const modeName = v => { const m = modes.find(x => x.v === v); return m ? m.name : ''; };

    // art follows the theme
    const cardPal = () => (root.Themes && root.Themes.cardPalette()) || null;
    const artStyle = document.createElement('style'); document.head.appendChild(artStyle);
    function injectArt() {
      const P = cardPal();
      let css = `:root{--back:${ART.url(ART.backSVG())}}\n`;
      for (let c = 0; c < 52; c++) css += `.c${c} .fc{background-image:${ART.url(ART.faceSVG(c, P))}}\n`;
      for (let s = 0; s < 4; s++) css += `.slot.fs${s}{background-image:${ART.url(ART.slotSuitSVG(s, P && P.slot))}}\n`;
      artStyle.textContent = css;
    }
    injectArt();
    document.addEventListener('themechange', injectArt);

    const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
    const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };

    let settings = load(SET_KEY, { mode: def.defaultMode != null ? def.defaultMode : modes[0].v });
    if (!modes.some(m => m.v === settings.mode)) settings.mode = modes[0].v;
    let stats = load(STATS_KEY, {});
    const statOf = m => (stats[m] = stats[m] || { played: 0, won: 0 });
    let G = null;          // { s, mode, moves, time, hist:[{s,moves}], won }
    let lastHint = null, plan = null, geo = null, pos = null, busy = false, hintTimer = 0, sel = null, quitting = false;
    const cardEls = [], zTimers = [], lastPos = [];
    const slots = {};

    // ---------- table ----------
    for (let c = 0; c < N; c++) {
      const el = document.createElement('div');
      el.className = 'card down'; el.dataset.c = c;
      el.innerHTML = '<div class="in"><div class="fc"></div><div class="bk"></div></div>';
      board.appendChild(el); cardEls.push(el);
    }
    function setFaces() {
      for (let c = 0; c < N; c++) {
        const el = cardEls[c], f = face(c, G.mode);
        if (el.dataset.f !== String(f)) { if (el.dataset.f != null) el.classList.remove('c' + el.dataset.f); el.classList.add('c' + f); el.dataset.f = f; }
      }
    }
    function ensureSlots(g) {
      for (const id in g.piles) {
        const p = g.piles[id];
        if (!p.slot) continue;
        let el = slots[id];
        if (!el) {
          el = document.createElement('div');
          el.dataset.pile = id;
          board.insertBefore(el, board.firstChild);
          slots[id] = el;
        }
        const cls = 'slot ' + (p.cls || '');
        if (el.className !== cls) el.className = cls;
        const html = typeof p.html === 'function' ? p.html(G.s) : (p.html || '');
        if (el._html !== html) { el.innerHTML = html; el._html = html; }
        el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
      }
    }

    function render(opts) {
      const W = board.clientWidth, H = board.clientHeight;
      if (!W || !H || !G) return;
      geo = def.measure(W, H, G.s);
      const g = geo;
      board.style.setProperty('--cw', g.cw + 'px');
      board.style.setProperty('--ch', g.ch + 'px');
      board.style.setProperty('--cr', Math.max(3, g.cw * 0.09).toFixed(1) + 'px');
      ensureSlots(g);
      pos = def.layout(G.s, g);
      const instant = opts && opts.instant;
      for (let c = 0; c < N; c++) {
        const el = cardEls[c], p = pos[c];
        if (!p) { el.classList.add('gone'); continue; }
        el.classList.remove('gone');
        el.classList.toggle('down', !!p.down);
        const moved = !lastPos[c] || lastPos[c].x !== p.x || lastPos[c].y !== p.y;
        if (instant) el.style.transition = 'none';
        el.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
        clearTimeout(zTimers[c]);
        const jumped = moved && !instant && lastPos[c] && lastPos[c].pile !== p.pile;
        if (jumped) {
          el.style.zIndex = 5000 + p.z;
          zTimers[c] = setTimeout(() => { el.style.zIndex = p.z; }, 260);
        } else el.style.zIndex = p.z;
        lastPos[c] = p;
      }
      if (instant) { void board.offsetWidth; for (const el of cardEls) el.style.transition = ''; }
      if (sel) markSel();
      hud();
    }

    function fmtTime(t) { const m = Math.floor(t / 60), s = t % 60; return `${m}:${s < 10 ? '0' : ''}${s}`; }
    function hud() {
      const mn = def.modes ? modeName(G.mode) : '';
      $('#hud-name').textContent = def.title + (mn ? ' · ' + mn : '');
      $('#hud-moves').textContent = G.moves === 1 ? '1 move' : `${G.moves} moves`;
      $('#hud-time').textContent = fmtTime(G.time);
      $('#hud-info').textContent = def.info ? def.info(G.s) : '';
      $('#btn-undo').disabled = !G.hist.length || busy;
    }

    // ---------- game flow ----------
    function save() {
      if (quitting || !G) return;
      keep(SAVE_KEY, { s: G.s, mode: G.mode, moves: G.moves, time: G.time, hist: G.hist.slice(-HIST_MAX), won: G.won });
    }

    function countPlayed() { if (G && !G.won && G.moves > 0) { statOf(G.mode).played++; keep(STATS_KEY, stats); } }

    function newGame(mode) {
      countPlayed();
      settings.mode = mode; keep(SET_KEY, settings);
      G = { s: def.deal(mode), mode, moves: 0, time: 0, hist: [], won: false };
      plan = null; clearHint(); setSel(null); finishBtn.hidden = true;
      setFaces();
      save();
      dealAnimation();
    }

    function dealAnimation() {
      busy = true;
      const W = board.clientWidth, H = board.clientHeight;
      if (!W || !H) { busy = false; render(); return; }
      geo = def.measure(W, H, G.s);
      ensureSlots(geo);
      const final = def.layout(G.s, geo);
      const from = def.dealFrom ? def.dealFrom(geo) : { x: (W - geo.cw) / 2, y: H - geo.ch - 4 };
      const order = [];
      for (let c = 0; c < N; c++) {
        const el = cardEls[c];
        el.style.transition = 'none';
        el.classList.add('down');
        el.classList.remove('gone');
        el.style.transform = `translate3d(${from.x}px,${from.y}px,0)`;
        el.style.zIndex = 200 + c;
        lastPos[c] = null;
        if (final[c]) order.push(c);
      }
      void board.offsetWidth;
      // Cards that stay in the stock go first and quietly; the rest are dealt top row first.
      order.sort((a, b) => (final[a].pile === def.stockPile) - (final[b].pile === def.stockPile) || final[a].y - final[b].y || final[a].x - final[b].x);
      const stockCards = order.filter(c => final[c].pile === def.stockPile);
      const dealt = order.filter(c => final[c].pile !== def.stockPile);
      for (const c of stockCards) {
        const el = cardEls[c], p = final[c];
        el.style.zIndex = p.z; el.style.transform = `translate3d(${p.x}px,${p.y}px,0)`; lastPos[c] = p;
      }
      const delay = Math.max(10, Math.min(30, 1100 / Math.max(1, dealt.length)));
      dealt.forEach((c, k) => {
        setTimeout(() => {
          const el = cardEls[c], p = final[c];
          el.style.transition = '';
          el.style.zIndex = p.z;
          el.style.transform = `translate3d(${p.x}px,${p.y}px,0)`;
          el.classList.toggle('down', !!p.down);
          lastPos[c] = p;
        }, k * delay);
      });
      setTimeout(() => {
        for (const el of cardEls) el.style.transition = '';
        busy = false; render(); afterMove();
      }, dealt.length * delay + 320);
      hud();
    }

    function resume(saved) {
      if (!saved || !saved.s || !saved.s.piles || saved.won) return false;
      let count = 0;
      for (const id in saved.s.piles) count += saved.s.piles[id].length;
      if (count !== N) return false;
      if (!modes.some(m => m.v === saved.mode)) return false;
      G = { s: saved.s, mode: saved.mode, moves: saved.moves || 0, time: saved.time || 0, hist: saved.hist || [], won: false };
      setFaces();
      render({ instant: true });
      afterMove();
      return true;
    }

    const sameMove = (a, b) => !!a && !!b && a.k === b.k && a.from === b.from && a.i === b.i && a.to === b.to;
    const fix = m => def.fix ? def.fix(G.s, m) : m;

    function doMove(m0, quiet) {
      const m = fix(m0);
      if (!m || !def.legal(G.s, m)) return false;
      G.hist.push({ s: CG.clone(G.s), moves: G.moves });
      if (G.hist.length > HIST_MAX) G.hist.shift();
      def.apply(G.s, m);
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

    let stuckTimer = 0;
    function afterMove() {
      clearTimeout(stuckTimer);
      if (def.won(G.s)) { finishBtn.hidden = true; win(); return; }
      if (def.finish) {
        const f = def.finish(G.s);
        if (f) plan = f;
        finishBtn.hidden = !f;
      }
      if (!def.anyMove(G.s) && finishBtn.hidden) stuckTimer = setTimeout(() => { if (!def.anyMove(G.s) && overlay.hidden && !G.won) showStuck(); }, 450);
    }

    function autoFinish() {
      if (busy || !plan) return;
      finishBtn.hidden = true;
      busy = true; clearHint(); setSel(null);
      const steps = plan.slice();
      const tick = () => {
        if (!steps.length) { busy = false; afterMove(); return; }
        const m = steps.shift();
        if (!def.legal(G.s, m)) { busy = false; plan = null; afterMove(); return; }
        G.hist.push({ s: CG.clone(G.s), moves: G.moves });
        def.apply(G.s, m); G.moves++;
        save(); render();
        setTimeout(tick, 95);
      };
      tick();
    }

    function win() {
      if (G.won) return;
      G.won = true;
      const st = statOf(G.mode); st.played++; st.won++; keep(STATS_KEY, stats);
      try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
      // Any king in view hops.
      let k = 0;
      for (let c = 0; c < N && k < 8; c++) {
        if (c % 13 !== 12 || !pos[c] || pos[c].down) continue;
        const el = cardEls[c], d = 200 + k++ * 120;
        setTimeout(() => { el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop'); }, d);
      }
      setTimeout(showWin, 1000);
    }

    // ---------- taps ----------
    function nudge(el) {
      if (!el) return;
      el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
      setTimeout(() => el.classList.remove('nope'), 380);
    }
    const pileOf = id => G.s.piles[id] || [];
    function grabbable(c) {
      const p = pos[c];
      if (!p || p.down) return false;
      return def.canGrab(G.s, p.pile, p.idx);
    }
    function markSel() {
      board.querySelectorAll('.card.sel').forEach(e => e.classList.remove('sel'));
      if (!sel) return;
      const cards = pileOf(sel.pile).slice(sel.i);
      cards.forEach(x => cardEls[x].classList.add('sel'));
    }
    function setSel(c) {
      sel = null;
      if (c != null && grabbable(c)) { sel = { pile: pos[c].pile, i: pos[c].idx, c }; if (def.onSelect) { const t = def.onSelect(G.s, sel); if (t) toast(t); } }
      markSel();
    }

    function tapStock() {
      if (!def.stockPile) return;
      setSel(null);
      const m = { k: 'stock' };
      if (def.legal(G.s, m)) { doMove(m); return; }
      const why = def.stockBlocked ? def.stockBlocked(G.s) : '';
      if (why) toast(why);
      const top = CG.top(pileOf(def.stockPile));
      nudge(top >= 0 ? cardEls[top] : slots[def.stockPile]);
    }

    function placeOn(pile, tapped) {
      const m = { from: sel.pile, i: sel.i, to: pile };
      if (doMove(m)) return;
      if (tapped != null && grabbable(tapped)) { setSel(tapped); return; }
      nudge(cardEls[sel.c]); setSel(null);
    }

    function tapCard(c) {
      const p = pos[c];
      if (!p) return;
      if (p.pile === def.stockPile) { tapStock(); return; }
      if (sel) {
        if (c === sel.c) { setSel(null); return; }
        if (p.pile === sel.pile && p.idx > sel.i) { setSel(c); return; }
        placeOn(p.pile, c);
        return;
      }
      if (grabbable(c)) setSel(c); else nudge(cardEls[c]);
    }

    function tapSlot(id) {
      if (id === def.stockPile) { tapStock(); return; }
      if (sel) placeOn(id, null);
    }

    // ---------- drags ----------
    let press = null;
    board.addEventListener('pointerdown', e => {
      if (busy || press || !G) return;
      if (e.target.closest('#finish')) return;
      const el = e.target.closest('.card');
      if (!el) {
        const slot = e.target.closest('.slot');
        e.preventDefault(); clearHint();
        if (slot) tapSlot(slot.dataset.pile); else setSel(null);
        return;
      }
      e.preventDefault();
      clearHint();
      const c = +el.dataset.c, p = pos[c];
      const cards = p && grabbable(c) ? pileOf(p.pile).slice(p.idx) : null;
      press = { c, id: e.pointerId, x0: e.clientX, y0: e.clientY, drag: false, cards };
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
      if (!pr.drag) { if (!cancelled) tapCard(pr.c); return; }
      for (const c of pr.cards) cardEls[c].classList.remove('drag');
      const m = cancelled ? null : dropMove(pr.c, pr.dx, pr.dy);
      if (!m || !doMove(m)) render();
    }
    board.addEventListener('pointerup', e => endPress(e, false));
    board.addEventListener('pointercancel', e => endPress(e, true));

    function overlap(ax, ay, bx, by, bw, bh) {
      const w = Math.min(ax + geo.cw, bx + bw) - Math.max(ax, bx);
      const h = Math.min(ay + geo.ch, by + bh) - Math.max(ay, by);
      return w > 0 && h > 0 ? w * h : 0;
    }
    function pileRect(id) {
      const a = geo.piles[id], cards = pileOf(id);
      let x = a.x, y = a.y, w = geo.cw, h = geo.ch;
      if (cards.length) {
        const t = pos[cards[cards.length - 1]];
        if (a.fan) { h = Math.max(t.y + geo.ch, geo.H) - y; }
        else { x = t.x; y = t.y; }
      } else if (a.fan) h = geo.H - y;
      return { x, y, w, h };
    }
    function dropMove(c, dx, dy) {
      const p = pos[c], ax = p.x + dx, ay = p.y + dy, cand = [];
      for (const id in geo.piles) {
        if (id === p.pile || geo.piles[id].drop === false) continue;
        const r = pileRect(id), area = overlap(ax, ay, r.x, r.y, r.w, r.h);
        if (area > 0) cand.push({ m: { from: p.pile, i: p.idx, to: id }, area });
      }
      cand.sort((a, b) => b.area - a.area);
      for (const x of cand) { const m = fix(x.m); if (m && def.legal(G.s, m)) return m; }
      return null;
    }

    // ---------- hints ----------
    function clearHint() {
      clearTimeout(hintTimer);
      board.querySelectorAll('.hint,.hintbk').forEach(e => e.classList.remove('hint', 'hintbk'));
    }
    function showHintFor(m) {
      clearHint(); lastHint = m;
      const mark = [];
      if (m.k === 'stock') {
        const top = CG.top(pileOf(def.stockPile));
        if (top >= 0) cardEls[top].classList.add('hintbk'); else if (slots[def.stockPile]) mark.push(slots[def.stockPile]);
        toast(def.stockHint ? def.stockHint(G.s) : 'Tap the stock');
      } else {
        pileOf(m.from).slice(m.i).forEach(c => mark.push(cardEls[c]));
        const t = CG.top(pileOf(m.to));
        if (t >= 0) mark.push(cardEls[t]); else if (slots[m.to]) mark.push(slots[m.to]);
      }
      mark.forEach(e => e.classList.add('hint'));
      hintTimer = setTimeout(clearHint, 2600);
    }
    function hint() {
      if (busy || G.won) return;
      closeSheet(); setSel(null); lastHint = null;
      if (plan && plan.length && def.legal(G.s, plan[0])) { showHintFor(plan[0]); return; }
      busy = true; $('#btn-hint').disabled = true;
      setTimeout(() => {
        let r = def.solve ? def.solve(G.s) : null;
        busy = false; $('#btn-hint').disabled = false;
        if (r && r.status === 'solved' && r.path.length) { plan = r.path; showHintFor(plan[0]); return; }
        const all = def.hints(G.s);
        if (r && r.status === 'none') { showLost(); return; }
        if (!all.length) { showStuck(); return; }
        // Skip moves that only lead back to a position already played, so hints never go round in circles.
        const key = st => JSON.stringify(st.piles), seen = new Set([key(G.s)]);
        G.hist.forEach(h => seen.add(key(h.s)));
        const fresh = all.find(m => {
          if (m.k === 'stock') return true;
          const t = CG.clone(G.s); def.apply(t, m); return !seen.has(key(t));
        });
        if (fresh) showHintFor(fresh);
        else toast('Nothing new to try. Undo a few moves or start a new game.');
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

    let pick = settings.mode;
    function statsLine(m) {
      const st = stats[m], mn = def.modes ? modeName(m) + ': ' : '';
      return st && st.played ? `${mn}won ${st.won} of ${st.played} games.`.replace(/^./, x => x.toUpperCase()) : (def.dealNote ? def.dealNote(m) : '');
    }
    function showNew(canCancel) {
      pick = settings.mode;
      const seg = def.modes ? `<div class="seg ${modes.length === 3 ? 'n3' : ''}" role="radiogroup" aria-label="${def.modesLabel || 'Mode'}">` +
        modes.map(m => `<button data-mode="${m.v}" role="radio"><b>${m.name}</b><small>${m.small || ''}</small></button>`).join('') + '</div>' : '';
      openSheet(`
        <h2>New game</h2>
        <p class="lede">${def.rules}</p>
        ${seg}
        <p class="stats" id="stats-line"></p>
        <div class="row">
          <button class="primary" data-act="deal">Deal</button>
          ${canCancel ? '<button class="ghost" data-act="close">Keep playing</button>' : ''}
          <button class="ghost" data-theme-open>Change theme</button>
        </div>`, canCancel);
      markSeg();
    }
    function markSeg() {
      sheet.querySelectorAll('.seg button').forEach(b => { const on = +b.dataset.mode === pick; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      const sl = sheet.querySelector('#stats-line'); if (sl) sl.textContent = statsLine(pick);
    }
    function showWin() {
      const fan = [12, 25, 38, 51].map(c => `<span style="background-image:${ART.url(ART.faceSVG(c, cardPal()))}"></span>`).join('');
      const mn = def.modes ? modeName(G.mode) + ', ' : '';
      openSheet(`
        <div class="fan" aria-hidden="true">${fan}</div>
        <h2>You won!</h2>
        <p class="lede">${mn}${G.moves} moves in ${fmtTime(G.time)}. ${statsLine(G.mode)}</p>
        <div class="row">
          <button class="primary" data-act="again">Deal again</button>
          ${def.modes ? `<button data-act="new">Change ${(def.modesLabel || 'mode').toLowerCase()}</button>` : ''}
        </div>`, false);
    }
    function showStuck() {
      if (!overlay.hidden || G.won) return;
      openSheet(`
        <h2>No more moves</h2>
        <p class="lede">${def.stuckText || 'Nothing left can be played.'} Undo a few moves to try another way, or deal again.</p>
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
      if (btn.dataset.mode != null) { pick = +btn.dataset.mode; markSeg(); return; }
      const act = btn.dataset.act;
      if (act === 'deal') { closeSheet(); newGame(pick); }
      else if (act === 'close') closeSheet();
      else if (act === 'undo') { closeSheet(); undo(); }
      else if (act === 'new') showNew(!G.won);
      else if (act === 'again') { closeSheet(); newGame(G.mode); }
    });

    $('#btn-new').addEventListener('click', () => { if (!busy) showNew(!G.won); });
    $('#btn-undo').addEventListener('click', undo);
    $('#btn-hint').addEventListener('click', hint);
    // The home button quits: the game is dropped, not kept, and counts as played.
    $('#btn-home').addEventListener('click', () => {
      countPlayed();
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

    setInterval(() => {
      if (!G || G.won || !G.moves || document.hidden || !overlay.hidden) return;
      G.time++; $('#hud-time').textContent = fmtTime(G.time);
      if (G.time % 5 === 0) save();
    }, 1000);
    document.addEventListener('visibilitychange', () => { if (document.hidden && G) save(); });

    let rt = 0;
    if (root.ResizeObserver) new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => render({ instant: true }), 60); }).observe(board);
    root.addEventListener('orientationchange', () => setTimeout(() => render({ instant: true }), 250));

    if (!resume(load(SAVE_KEY, null))) {
      G = { s: def.deal(settings.mode), mode: settings.mode, moves: 0, time: 0, hist: [], won: false };
      setFaces();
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

    root.__cg = { get G() { return G; }, get plan() { return plan; }, get pos() { return pos; }, get geo() { return geo; }, get sel() { return sel; }, get busy() { return busy; }, get lastHint() { return lastHint; },
      doMove, undo, hint, tapCard, tapSlot, tapStock, newGame, autoFinish, render, showNew, dropMove, def };
  };
})(typeof window !== 'undefined' ? window : globalThis);
