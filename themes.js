/* Themes: the list, the saved choice and the picker. Built by themes/build.mjs. */
(function (root) {
  'use strict';
  var KEY = 'games.theme.v1';
  var LIST = [
 {
  "id": "classic",
  "name": "Classic",
  "blurb": "Green felt and ivory tiles",
  "color": "#174a2f",
  "faces": null,
  "cards": null
 },
 {
  "id": "christmas",
  "name": "Christmas",
  "blurb": "Snowfall, holly and twinkling lights",
  "color": "#134a33",
  "faces": {
   "red": "#c4202b",
   "green": "#0f6a3c",
   "blue": "#1d4c8c",
   "navy": "#16324f",
   "cream": "#fbfdff",
   "leaf": "#2f9a55"
  },
  "cards": {
   "face": "#ffffff",
   "red": "#c4202b",
   "black": "#1c2330",
   "courtR": "#fdecec",
   "courtB": "#e8f2ec"
  }
 },
 {
  "id": "space",
  "name": "Outer space",
  "blurb": "Starfield, ringed planet and glowing tiles",
  "color": "#080c1c",
  "faces": {
   "red": "#ff6f7d",
   "green": "#4cf0a0",
   "blue": "#61c9ff",
   "navy": "#dbe6ff",
   "cream": "#1b2645",
   "gold": "#ffd166",
   "dkR": "#3a0c18",
   "dkG": "#0b2433",
   "leaf": "#2fd58a"
  },
  "cards": {
   "face": "#f3f7ff",
   "red": "#d2283c",
   "black": "#141c33",
   "courtR": "#fde9ee",
   "courtB": "#e3ebfb"
  }
 },
 {
  "id": "ocean",
  "name": "Ocean",
  "blurb": "Coral reef, bubbles and sea glass tiles",
  "color": "#0b4670",
  "faces": {
   "red": "#c8493c",
   "green": "#11705c",
   "blue": "#1a5f9e",
   "navy": "#163a5e",
   "cream": "#eef9f6",
   "dkG": "#0a4a3c",
   "leaf": "#2a9a7a"
  },
  "cards": {
   "face": "#fbfefd",
   "red": "#c8392f",
   "black": "#102a40",
   "courtR": "#fdeee8",
   "courtB": "#e4f2f2"
  }
 },
 {
  "id": "zen",
  "name": "Zen garden",
  "blurb": "Raked sand, cherry blossoms and jade",
  "color": "#cdbd98",
  "faces": {
   "red": "#b5483f",
   "green": "#3e7d5e",
   "blue": "#40698f",
   "navy": "#2e3a4c",
   "cream": "#f8f8f0",
   "dkR": "#7a2c26",
   "dkG": "#285440",
   "leaf": "#5f9a6f"
  },
  "cards": {
   "face": "#fdfcf6",
   "red": "#b5383a",
   "black": "#2b2f2a",
   "courtR": "#f8ebe6",
   "courtB": "#eceee6",
   "slot": "rgba(80,66,40,.32)"
  }
 },
 {
  "id": "halloween",
  "name": "Halloween",
  "blurb": "Moonlit night, bats and pumpkins",
  "color": "#1a0d2e",
  "faces": {
   "red": "#c2391f",
   "green": "#2f6d2a",
   "blue": "#5b2d8e",
   "navy": "#2a1a45",
   "cream": "#fdf7ea",
   "dkG": "#1c4319",
   "dkR": "#6e1e0e",
   "leaf": "#4f8a2e"
  },
  "cards": {
   "face": "#fffaf0",
   "red": "#c2391f",
   "black": "#22172e",
   "courtR": "#fdebd9",
   "courtB": "#efe8f5"
  }
 },
 {
  "id": "dino",
  "name": "Dinosaurs",
  "blurb": "Jungle ferns, a volcano and fossil stone",
  "color": "#24552d",
  "faces": {
   "red": "#b23a22",
   "green": "#2c6a2a",
   "blue": "#2b5f80",
   "navy": "#3a2a18",
   "cream": "#f5ecda",
   "dkG": "#173d16",
   "dkR": "#6a2212",
   "leaf": "#4e8f3c"
  },
  "cards": {
   "face": "#fbf6ea",
   "red": "#b5301f",
   "black": "#2a2016",
   "courtR": "#f8e8dc",
   "courtB": "#ece9dc"
  }
 }
];
  var byId = function (id) { for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i]; return LIST[0]; };
  var cur = 'classic';
  try { cur = byId(localStorage.getItem(KEY) || 'classic').id; } catch (e) { /* private mode */ }

  function setMeta(color) {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', color);
  }

  function apply(id, quiet) {
    var t = byId(id);
    cur = t.id;
    document.documentElement.setAttribute('data-theme', t.id);
    setMeta(t.color);
    try { localStorage.setItem(KEY, t.id); } catch (e) { /* private mode */ }
    if (!quiet) {
      var ev; try { ev = new CustomEvent('themechange', { detail: { id: t.id } }); } catch (e) { ev = document.createEvent('CustomEvent'); ev.initCustomEvent('themechange', false, false, { id: t.id }); }
      document.dispatchEvent(ev);
    }
  }

  // Face art for mahjong tiles, coloured for a theme.
  var faceCache = {};
  function faceURL(FACES, face, id) {
    var t = byId(id || cur), k = t.id + ':' + face;
    if (!faceCache[k]) faceCache[k] = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(FACES.faceSVG(face, t.faces)) + '")';
    return faceCache[k];
  }
  function faceCSS(FACES) {
    var css = '';
    for (var i = 0; i < FACES.ALL_FACES.length; i++) { var f = FACES.ALL_FACES[i]; css += '.f-' + f + '{--face:' + faceURL(FACES, f) + '}\n'; }
    return css;
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // The picker's grid. Each swatch carries its own data-theme, so it shows that theme's colours.
  function pickerHTML(FACES) {
    var h = '<div class="themes">';
    for (var i = 0; i < LIST.length; i++) {
      var t = LIST[i];
      var f1 = FACES ? ' style="--face:' + esc(faceURL(FACES, 'jR', t.id)) + '"' : '';
      var f2 = FACES ? ' style="--face:' + esc(faceURL(FACES, 'p5', t.id)) + '"' : '';
      h += '<button type="button" class="theme-pick' + (t.id === cur ? ' current' : '') + '" data-theme-pick="' + t.id + '" aria-pressed="' + (t.id === cur) + '">' +
        '<span class="tsw" data-theme="' + t.id + '" aria-hidden="true"><span class="tt"' + f1 + '></span><span class="tt t2"' + f2 + '></span><span class="tc"></span></span>' +
        '<b>' + esc(t.name) + '</b><small>' + esc(t.blurb) + '</small></button>';
    }
    return h + '</div>';
  }
  function markCurrent(container) {
    var b = container.querySelectorAll('[data-theme-pick]');
    for (var i = 0; i < b.length; i++) { var on = b[i].getAttribute('data-theme-pick') === cur; b[i].classList.toggle('current', on); b[i].setAttribute('aria-pressed', String(on)); }
  }

  // Card colours for solitaire (null means the cards' own colours).
  function cardPalette(id) { return byId(id || cur).cards; }

  // The sheet: tap a theme to try it straight away, then Done.
  var tp = null;
  function openPicker() {
    if (tp) return;
    tp = document.createElement('div');
    tp.className = 'tp-overlay';
    tp.innerHTML = '<div class="tp-sheet" role="dialog" aria-modal="true" aria-label="Theme"><div class="tp-head"><h2>Theme</h2>' +
      '<p class="lede">Changes the look of both games. A game you are playing keeps going in the new look.</p></div>' +
      '<div class="tp-list scrolls">' + pickerHTML(root.MJFaces) + '</div>' +
      '<div class="tp-foot"><button type="button" class="done">Done</button></div></div>';
    document.body.appendChild(tp);
    requestAnimationFrame(function () { if (tp) tp.classList.add('show'); });
    tp.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) { if (e.target === tp) closePicker(); return; }
      var id = b.getAttribute('data-theme-pick');
      if (id) { apply(id); markCurrent(tp); return; }
      if (b.classList.contains('done')) closePicker();
    });
    var cur0 = tp.querySelector('.theme-pick.current');
    try { (cur0 || tp.querySelector('button')).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closePicker() { if (tp) { tp.parentNode.removeChild(tp); tp = null; } }
  document.addEventListener('keydown', function (e) { if (tp && e.key === 'Escape') closePicker(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-theme-open]') : null;
    if (b) { e.preventDefault(); e.stopPropagation(); openPicker(); }
  }, true);

  apply(cur, true);

  root.Themes = { LIST: LIST, get current() { return cur; }, get name() { return byId(cur).name; }, apply: apply, faceURL: faceURL, faceCSS: faceCSS, cardPalette: cardPalette, pickerHTML: pickerHTML, markCurrent: markCurrent, openPicker: openPicker, closePicker: closePicker };
})(typeof self !== 'undefined' ? self : this);
