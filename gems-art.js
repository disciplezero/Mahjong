/* Gem Mosaic: the pictures, how they turn into a grid of numbered squares, and how a gem is drawn.
   Every picture is drawn here in code from simple shapes, in a 0..1 square, so it can be cut into
   a grid of any size. Add new pictures at the end only: a picture's place in the list is its id. */
(function (root) {
  'use strict';

  // ---------- a tiny drawing language ----------
  // Each call adds a shape. Later shapes cover earlier ones. A colour is a key of the picture's
  // palette, or a function (x, y) => key for patterns inside the shape.
  function Pen() { this.ops = []; }
  Pen.prototype.add = function (test, c) { this.ops.push({ test: test, c: c }); return this; };
  Pen.prototype.fill = function (c) { return this.add(function () { return true; }, c); };
  Pen.prototype.rect = function (x0, y0, x1, y1, c) { return this.add(function (x, y) { return x >= x0 && x <= x1 && y >= y0 && y <= y1; }, c); };
  Pen.prototype.circle = function (cx, cy, r, c) { return this.add(function (x, y) { var dx = x - cx, dy = y - cy; return dx * dx + dy * dy <= r * r; }, c); };
  Pen.prototype.ring = function (cx, cy, r0, r1, c) {
    return this.add(function (x, y) { var d = Math.hypot(x - cx, y - cy); return d >= r0 && d <= r1; }, c);
  };
  // An ellipse, turned by deg degrees.
  Pen.prototype.oval = function (cx, cy, rx, ry, c, deg) {
    var a = (deg || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    return this.add(function (x, y) {
      var dx = x - cx, dy = y - cy, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      return (u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1;
    }, c);
  };
  Pen.prototype.poly = function (pts, c) {
    return this.add(function (x, y) {
      var inside = false;
      for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }, c);
  };
  Pen.prototype.line = function (x0, y0, x1, y1, w, c) {
    var dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1e-9, h = w / 2;
    return this.add(function (x, y) {
      var t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L));
      return Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy)) <= h;
    }, c);
  };
  Pen.prototype.star = function (cx, cy, r1, r2, n, c, deg) {
    var pts = [], a0 = ((deg || 0) - 90) * Math.PI / 180;
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? r2 : r1, a = a0 + i * Math.PI / n;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return this.poly(pts, c);
  };
  Pen.prototype.when = function (fn, c) { return this.add(fn, c); };
  // Horizontal bands: [[yEnd, colour], ...] from the top down.
  Pen.prototype.bands = function (list) {
    return this.add(function () { return true; }, function (x, y) {
      for (var i = 0; i < list.length; i++) if (y <= list[i][0]) return list[i][1];
      return list[list.length - 1][1];
    });
  };
  Pen.prototype.heart = function (cx, cy, s, c) {
    this.circle(cx - s * .5, cy - s * .2, s * .55, c);
    this.circle(cx + s * .5, cy - s * .2, s * .55, c);
    return this.poly([[cx - s * 1.02, cy], [cx + s * 1.02, cy], [cx + s * .62, cy + s * .55], [cx, cy + s * 1.2], [cx - s * .62, cy + s * .55]], c);
  };

  // A few small helpers for patterns.
  var stripes = function (n, a, b, deg) {
    var r = (deg || 0) * Math.PI / 180, ca = Math.cos(r), sa = Math.sin(r);
    return function (x, y) { return (Math.floor((x * ca + y * sa) * n) % 2 + 2) % 2 ? b : a; };
  };
  var checks = function (n, a, b) { return function (x, y) { return (Math.floor(x * n) + Math.floor(y * n)) % 2 ? b : a; }; };
  // Stars or snow scattered over a sky: the same spots every time.
  function scatter(n, seed) {
    var pts = [], s = seed || 7;
    var rnd = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    for (var i = 0; i < n; i++) pts.push([rnd(), rnd()]);
    return pts;
  }

  // ---------- the pictures ----------
  var PICTURES = [];
  function pic(name, colors, draw) { PICTURES.push({ id: PICTURES.length, name: name, colors: colors, draw: draw }); }

  pic('Sparkling diamond', { bg: '#3a2466', bg2: '#4b3080', a: '#bfe9ff', b: '#7fd0f5', c: '#45a7e0', d: '#2a73b8', e: '#e8f8ff', w: '#ffffff' }, function (p) {
    p.fill(checks(6, 'bg', 'bg2'));
    var T = .3, M = .42, B = .86, L = .14, R = .86;
    p.poly([[.3, T], [.7, T], [R, M], [.5, B], [L, M]], 'c');
    p.poly([[.3, T], [.5, T], [.4, M]], 'a');
    p.poly([[.5, T], [.7, T], [.6, M]], 'b');
    p.poly([[.3, T], [.4, M], [L, M]], 'b');
    p.poly([[.7, T], [R, M], [.6, M]], 'a');
    p.poly([[.5, T], [.6, M], [.4, M]], 'e');
    p.poly([[L, M], [.4, M], [.5, B]], 'b');
    p.poly([[.4, M], [.6, M], [.5, B]], 'c');
    p.poly([[.6, M], [R, M], [.5, B]], 'd');
    p.star(.2, .18, .07, .025, 4, 'w');
    p.star(.82, .76, .07, .025, 4, 'w');
    p.star(.86, .2, .05, .02, 4, 'e');
  });

  pic('Sweet heart', { bg: '#fde2ea', bg2: '#f8c8d8', dk: '#a8233a', red: '#e0344f', hi: '#ff8fa3', w: '#fff7fa' }, function (p) {
    p.fill(stripes(10, 'bg', 'bg2', 45));
    p.heart(.52, .47, .3, 'dk');
    p.heart(.5, .45, .29, 'red');
    p.oval(.33, .32, .07, .045, 'hi', -35);
    p.circle(.27, .37, .025, 'w');
  });

  pic('Sunset sail', { s1: '#3b2a6b', s2: '#7a3b8f', s3: '#d9536f', s4: '#f4874b', s5: '#ffc65c', sun: '#fff1a8', sea1: '#2b4f8a', sea2: '#1d3566', glint: '#ffd27a', boat: '#1b1b2f' }, function (p) {
    p.bands([[.14, 's1'], [.26, 's2'], [.38, 's3'], [.5, 's4'], [.6, 's5']]);
    p.circle(.5, .6, .17, 'sun');
    p.rect(0, .6, 1, 1, function (x, y) { return Math.floor(y * 14) % 2 ? 'sea2' : 'sea1'; });
    p.when(function (x, y) { return y > .62 && Math.abs(x - .5) < .2 - (y - .6) * .25 && Math.floor(y * 28) % 2 === 0; }, 'glint');
    p.poly([[.66, .66], [.86, .66], [.83, .7], [.69, .7]], 'boat');
    p.poly([[.75, .38], [.75, .64], [.86, .64]], 'boat');
    p.poly([[.73, .43], [.73, .64], [.66, .64]], 'boat');
  });

  pic('Hot air balloon', { sky: '#9fd8f5', sky2: '#c4e8fa', cl: '#ffffff', red: '#e5484d', yel: '#ffd23f', dk: '#b23038', bas: '#8a5a2b', rope: '#5c3b1c', grn: '#7cc46a' }, function (p) {
    p.bands([[.45, 'sky'], [1, 'sky2']]);
    p.oval(.18, .72, .14, .06, 'cl'); p.circle(.13, .68, .06, 'cl'); p.circle(.22, .67, .07, 'cl');
    p.oval(.83, .28, .13, .05, 'cl'); p.circle(.86, .24, .06, 'cl');
    p.rect(0, .9, 1, 1, 'grn');
    var stripe = function (x) { return Math.floor((x - .22) / .08) % 2 ? 'yel' : 'red'; };
    p.circle(.5, .36, .28, stripe);
    p.poly([[.24, .46], [.76, .46], [.6, .66], [.4, .66]], stripe);
    p.rect(.4, .64, .6, .67, 'dk');
    p.line(.42, .67, .45, .77, .012, 'rope'); p.line(.58, .67, .55, .77, .012, 'rope');
    p.rect(.43, .76, .57, .85, 'bas');
    p.rect(.43, .76, .57, .78, 'rope');
  });

  pic('Toadstool cottage', { sky: '#bfe6d8', grass: '#5bb35a', grass2: '#3f8f45', cap: '#e23d3d', capdk: '#a82828', dot: '#fff6e6', stem: '#f3e2c0', door: '#8a5a2b', win: '#ffd86b', path: '#d9b98a' }, function (p) {
    p.fill('sky');
    p.rect(0, .78, 1, 1, function (x, y) { return Math.floor(x * 12 + y * 6) % 3 ? 'grass' : 'grass2'; });
    p.poly([[.44, .8], [.56, .8], [.66, 1], [.34, 1]], 'path');
    p.oval(.5, .5, .42, .32, 'capdk');
    p.oval(.5, .49, .41, .3, 'cap');
    p.rect(0, .5, 1, .77, 'sky');
    p.rect(.09, .47, .91, .52, 'capdk');
    p.poly([[.32, .52], [.68, .52], [.66, .82], [.34, .82]], 'stem');
    p.circle(.32, .32, .055, 'dot'); p.circle(.55, .24, .06, 'dot'); p.circle(.72, .37, .05, 'dot'); p.circle(.45, .42, .035, 'dot'); p.circle(.2, .43, .03, 'dot'); p.circle(.82, .45, .03, 'dot');
    p.circle(.5, .68, .07, 'door'); p.rect(.43, .68, .57, .82, 'door');
    p.circle(.39, .6, .035, 'win'); p.circle(.62, .6, .035, 'win');
  });

  pic('Ginger cat', { bg: '#5bbcb0', bg2: '#4aa99d', fur: '#f29a3a', furdk: '#c96f1f', ear: '#f7b5b5', w: '#fff4e2', eye: '#6ccf5b', blk: '#1e1e1e', nose: '#e86a8a' }, function (p) {
    p.fill(checks(5, 'bg', 'bg2'));
    p.poly([[.2, .45], [.25, .12], [.45, .3]], 'fur');
    p.poly([[.8, .45], [.75, .12], [.55, .3]], 'fur');
    p.poly([[.25, .38], [.27, .2], [.39, .31]], 'ear');
    p.poly([[.75, .38], [.73, .2], [.61, .31]], 'ear');
    p.oval(.5, .55, .34, .3, 'fur');
    p.rect(.45, .25, .47, .38, 'furdk'); p.rect(.53, .25, .55, .38, 'furdk');
    p.oval(.5, .7, .17, .12, 'w');
    p.oval(.37, .52, .07, .065, 'eye'); p.oval(.63, .52, .07, .065, 'eye');
    p.oval(.37, .52, .025, .055, 'blk'); p.oval(.63, .52, .025, .055, 'blk');
    p.poly([[.45, .64], [.55, .64], [.5, .7]], 'nose');
    p.line(.12, .66, .32, .68, .012, 'w'); p.line(.12, .74, .32, .72, .012, 'w');
    p.line(.88, .66, .68, .68, .012, 'w'); p.line(.88, .74, .68, .72, .012, 'w');
  });

  pic('Lighthouse', { sky: '#2c3e7a', sky2: '#3d56a0', beam: '#fff1a0', lamp: '#ffd23f', red: '#d93a3a', w: '#f4f1ea', roof: '#1f1f3a', rock: '#6b6b7a', rock2: '#4b4b58', sea: '#1b6aa0', foam: '#d8f1ff' }, function (p) {
    p.bands([[.5, 'sky'], [1, 'sky2']]);
    scatter(16, 11).forEach(function (s) { if (s[1] < .5) p.circle(s[0], s[1], .009, 'w'); });
    p.poly([[.5, .25], [0, .1], [0, .3]], 'beam');
    p.poly([[.5, .25], [1, .08], [1, .28]], 'beam');
    p.rect(0, .78, 1, 1, function (x, y) { return Math.floor((y + Math.sin(x * 18) * .015) * 30) % 3 === 0 ? 'foam' : 'sea'; });
    p.oval(.5, .86, .3, .1, 'rock2'); p.oval(.45, .83, .2, .07, 'rock');
    p.poly([[.4, .8], [.6, .8], [.56, .32], [.44, .32]], function (x, y) { return Math.floor((y - .32) / .08) % 2 ? 'w' : 'red'; });
    p.rect(.42, .22, .58, .32, 'lamp');
    p.rect(.42, .22, .58, .24, 'roof'); p.rect(.42, .3, .58, .32, 'roof');
    p.poly([[.4, .22], [.6, .22], [.5, .14]], 'red');
    p.rect(.48, .64, .52, .8, 'roof');
  });

  pic('Rainbow day', { sky: '#a9dcf7', r: '#e84a4a', o: '#f59a3b', y: '#f7d64a', g: '#5cc25a', b: '#4a90e2', v: '#8e5bd1', cl: '#ffffff', cl2: '#dfeefa', grn: '#7ccf6a' }, function (p) {
    p.fill('sky');
    var cols = ['r', 'o', 'y', 'g', 'b', 'v'];
    cols.forEach(function (c, i) { p.ring(.5, .82, .42 - i * .055, .42 - i * .055 + .055, c); });
    p.rect(0, .82, 1, 1, 'grn');
    [[.13, .8], [.87, .8]].forEach(function (q) {
      p.circle(q[0] - .06, q[1], .07, 'cl2'); p.circle(q[0] + .06, q[1], .07, 'cl2'); p.circle(q[0], q[1] - .05, .08, 'cl'); p.oval(q[0], q[1] + .03, .13, .05, 'cl');
    });
  });

  pic('Sunflower', { sky: '#7ec8f2', sky2: '#a5daf6', pet: '#ffcc2e', pet2: '#f2a516', c1: '#6b3e1f', c2: '#8f5a2c', stem: '#3f9a3c', leaf: '#59b552' }, function (p) {
    p.fill(stripes(8, 'sky', 'sky2', 90));
    p.rect(.47, .5, .53, 1, 'stem');
    p.oval(.33, .78, .14, .06, 'leaf', -30); p.oval(.67, .7, .14, .06, 'leaf', 30);
    for (var i = 0; i < 12; i++) {
      var a = i * Math.PI / 6;
      p.oval(.5 + Math.cos(a) * .2, .38 + Math.sin(a) * .2, .12, .055, i % 2 ? 'pet2' : 'pet', i * 30);
    }
    p.circle(.5, .38, .16, checks(14, 'c1', 'c2'));
  });

  pic('Goldfish', { w1: '#1f78c1', w2: '#2a8fd8', fish: '#f7821b', fin: '#ffb24a', st: '#fff3e0', eye: '#1b1b1b', bub: '#cdeeff', weed: '#2fa36b', sand: '#f0d9a0' }, function (p) {
    p.bands([[.33, 'w2'], [1, 'w1']]);
    p.rect(0, .88, 1, 1, 'sand');
    p.when(function (x, y) { return y > .45 && y < .9 && Math.abs(x - .12 - Math.sin(y * 18) * .03) < .025; }, 'weed');
    p.when(function (x, y) { return y > .55 && y < .9 && Math.abs(x - .88 - Math.sin(y * 16) * .03) < .025; }, 'weed');
    p.poly([[.62, .52], [.86, .34], [.8, .52], [.86, .7]], 'fin');
    p.poly([[.38, .4], [.52, .3], [.6, .42]], 'fin');
    p.oval(.45, .52, .22, .14, function (x) { return Math.abs(x - .46) < .025 || Math.abs(x - .56) < .025 ? 'st' : 'fish'; });
    p.poly([[.4, .62], [.5, .62], [.44, .72]], 'fin');
    p.circle(.32, .49, .03, 'st'); p.circle(.32, .49, .016, 'eye');
    p.ring(.22, .3, .02, .035, 'bub'); p.ring(.16, .18, .015, .028, 'bub'); p.ring(.24, .08, .012, .024, 'bub');
  });

  pic('Butterfly', { bg: '#d8f2c9', bg2: '#c4e9b0', w1: '#7a4fd0', w2: '#4a8ee8', sp: '#ffd84a', sp2: '#ffffff', body: '#2a2238', fl: '#f58fb0' }, function (p) {
    p.fill(checks(7, 'bg', 'bg2'));
    p.oval(.32, .35, .2, .15, 'w1', -35); p.oval(.68, .35, .2, .15, 'w1', 35);
    p.oval(.35, .62, .15, .11, 'w2', 35); p.oval(.65, .62, .15, .11, 'w2', -35);
    p.circle(.27, .32, .055, 'sp'); p.circle(.73, .32, .055, 'sp');
    p.circle(.34, .63, .04, 'sp2'); p.circle(.66, .63, .04, 'sp2');
    p.circle(.2, .42, .025, 'sp2'); p.circle(.8, .42, .025, 'sp2');
    p.oval(.5, .5, .035, .22, 'body');
    p.circle(.5, .27, .04, 'body');
    p.line(.49, .25, .4, .1, .015, 'body'); p.line(.51, .25, .6, .1, .015, 'body');
    p.circle(.4, .1, .02, 'fl'); p.circle(.6, .1, .02, 'fl');
  });

  pic('Snowman', { sky: '#1e2f5c', sky2: '#2b4178', snow: '#ffffff', snow2: '#dfe9f5', hat: '#1b1b24', band: '#d93a3a', scarf: '#e0453a', sc2: '#ffd23f', nose: '#f28a1d', coal: '#2b2b2b' }, function (p) {
    p.bands([[.55, 'sky'], [1, 'sky2']]);
    scatter(30, 3).forEach(function (s) { p.circle(s[0], s[1] * .85, .012, 'snow'); });
    p.rect(0, .86, 1, 1, 'snow2');
    p.oval(.5, .9, .5, .07, 'snow');
    p.circle(.5, .72, .2, 'snow'); p.circle(.5, .46, .14, 'snow');
    p.rect(.38, .53, .62, .58, function (x) { return Math.floor(x * 30) % 2 ? 'sc2' : 'scarf'; });
    p.rect(.54, .55, .6, .68, 'scarf');
    p.rect(.38, .26, .62, .29, 'hat'); p.rect(.42, .1, .58, .27, 'hat'); p.rect(.42, .22, .58, .25, 'band');
    p.circle(.45, .42, .026, 'coal'); p.circle(.55, .42, .026, 'coal');
    p.poly([[.49, .46], [.52, .46], [.64, .49]], 'nose');
    p.circle(.5, .65, .026, 'coal'); p.circle(.5, .73, .026, 'coal'); p.circle(.5, .81, .026, 'coal');
  });

  pic('Christmas tree', { bg: '#14304f', bg2: '#1b3b60', t1: '#1f7a3f', t2: '#2e9a52', trunk: '#7a4a24', star: '#ffd23f', red: '#e2343f', blue: '#4aa8ff', snow: '#f4f8ff', gold: '#f5b53a' }, function (p) {
    p.fill(stripes(12, 'bg', 'bg2', 0));
    scatter(22, 5).forEach(function (s) { p.circle(s[0], s[1] * .8, .01, 'snow'); });
    p.rect(0, .88, 1, 1, 'snow');
    p.rect(.45, .78, .55, .9, 'trunk');
    p.poly([[.5, .48], [.82, .8], [.18, .8]], 't1');
    p.poly([[.5, .3], [.74, .58], [.26, .58]], 't2');
    p.poly([[.5, .14], [.66, .38], [.34, .38]], 't1');
    p.line(.3, .52, .7, .44, .02, 'gold'); p.line(.24, .74, .76, .64, .02, 'gold');
    [[.4, .33, 'red'], [.58, .5, 'blue'], [.38, .56, 'red'], [.63, .72, 'red'], [.32, .7, 'blue'], [.5, .66, 'gold'], [.56, .29, 'blue']].forEach(function (o) { p.circle(o[0], o[1], .03, o[2]); });
    p.star(.5, .13, .08, .035, 5, 'star');
  });

  pic('Night owl', { sky: '#3a2a5c', sky2: '#4c3876', moon: '#fff2b8', br: '#6b4423', leaf: '#3f8f4f', ow: '#9a6a3f', owdk: '#6e4a2a', belly: '#e8cfa6', eye: '#ffd23f', blk: '#1a1a1a', beak: '#f28a1d' }, function (p) {
    p.bands([[.5, 'sky'], [1, 'sky2']]);
    p.circle(.8, .18, .12, 'moon'); p.circle(.86, .14, .1, 'sky');
    p.line(0, .82, 1, .78, .06, 'br');
    p.oval(.12, .74, .07, .035, 'leaf', -20); p.oval(.9, .72, .07, .035, 'leaf', 20);
    p.poly([[.3, .3], [.36, .14], [.42, .28]], 'owdk'); p.poly([[.7, .3], [.64, .14], [.58, .28]], 'owdk');
    p.oval(.5, .52, .22, .28, 'ow');
    p.oval(.32, .56, .07, .17, 'owdk', 10); p.oval(.68, .56, .07, .17, 'owdk', -10);
    p.oval(.5, .6, .13, .17, function (x, y) { return Math.floor(y * 22) % 2 ? 'belly' : 'ow'; });
    p.circle(.41, .38, .085, 'belly'); p.circle(.59, .38, .085, 'belly');
    p.circle(.41, .38, .055, 'eye'); p.circle(.59, .38, .055, 'eye');
    p.circle(.41, .38, .027, 'blk'); p.circle(.59, .38, .027, 'blk');
    p.poly([[.47, .44], [.53, .44], [.5, .51]], 'beak');
    p.rect(.42, .78, .46, .82, 'beak'); p.rect(.54, .78, .58, .82, 'beak');
  });

  pic('Strawberry', { bg: '#fff3e0', dot: '#ffd6dc', berry: '#e5303f', bdk: '#b52230', seed: '#ffe27a', leaf: '#3f9a3c', leaf2: '#62bb52', hi: '#ff8a94' }, function (p) {
    p.fill('bg');
    scatter(26, 9).forEach(function (s) { p.circle(s[0], s[1], .025, 'dot'); });
    var berry = function (q, c, o) { o = o || 0;
      q.circle(.38 + o, .45 + o, .2, c); q.circle(.62 + o, .45 + o, .2, c);
      q.poly([[.2 + o, .5 + o], [.8 + o, .5 + o], [.62 + o, .8 + o], [.5 + o, .88 + o], [.38 + o, .8 + o]], c); };
    berry(p, 'bdk', .015);
    berry(p, function (x, y) { var u = x * 10, v = y * 10 + (Math.floor(u) % 2) * .5; return (u % 1 > .4 && u % 1 < .62 && v % 1 > .4 && v % 1 < .6) ? 'seed' : 'berry'; });
    p.oval(.33, .45, .05, .1, 'hi', 20);
    p.star(.5, .28, .2, .07, 6, 'leaf');
    p.star(.5, .28, .11, .04, 6, 'leaf2', 30);
    p.rect(.48, .1, .52, .26, 'leaf');
  });

  pic('Rocket trip', { sp: '#0f1430', sp2: '#18204a', st: '#ffffff', pl: '#e07a4a', ring: '#f5c96b', body: '#eef2f8', bdk: '#b9c4d6', red: '#e2343f', win: '#5bc0f5', fl1: '#ffd23f', fl2: '#ff7a2a' }, function (p) {
    p.fill(checks(4, 'sp', 'sp2'));
    scatter(30, 21).forEach(function (s) { p.circle(s[0], s[1], .008, 'st'); });
    p.oval(.2, .78, .17, .05, 'ring', -15);
    p.circle(.2, .78, .1, 'pl');
    p.poly([[.36, .76], [.04, .86], [.04, .82], [.34, .72]], 'ring');
    p.poly([[.62, .7], [.72, .7], [.67, .95]], 'fl2'); p.poly([[.64, .7], [.7, .7], [.67, .86]], 'fl1');
    p.poly([[.56, .6], [.56, .74], [.48, .76]], 'red'); p.poly([[.78, .6], [.78, .74], [.86, .76]], 'red');
    p.oval(.67, .42, .12, .3, function (x) { return x > .72 ? 'bdk' : 'body'; });
    p.rect(.55, .5, .79, .72, function (x) { return x > .72 ? 'bdk' : 'body'; });
    p.poly([[.58, .25], [.76, .25], [.67, .1]], 'red');
    p.circle(.67, .4, .06, 'red'); p.circle(.67, .4, .042, 'win');
    p.rect(.55, .66, .79, .7, 'red');
  });

  pic('Ice cream cone', { bg: '#c8f0e2', bg2: '#b4e6d4', cone: '#e0a85a', cdk: '#b97c36', pink: '#f59ab8', choc: '#7a4a2a', mint: '#9de0c2', mdk: '#6cc3a0', cherry: '#e2343f', spr: '#ffe14d', stem: '#3f8f3f' }, function (p) {
    p.fill(stripes(9, 'bg', 'bg2', -45));
    p.poly([[.3, .52], [.7, .52], [.5, .94]], function (x, y) { return (Math.abs(((x + y) * 14) % 2 - 1) < .2 || Math.abs(((x - y) * 14 % 2 + 2) % 2 - 1) < .2) ? 'cdk' : 'cone'; });
    p.circle(.5, .5, .2, 'mint');
    p.oval(.5, .56, .22, .06, 'mdk');
    p.circle(.4, .36, .16, 'pink');
    p.circle(.62, .35, .15, 'choc');
    [[.35, .3], [.42, .4], [.33, .42], [.6, .28], [.66, .38], [.56, .4], [.48, .5]].forEach(function (s, i) { p.oval(s[0], s[1], .022, .008, 'spr', i * 50); });
    p.circle(.52, .2, .05, 'cherry');
    p.line(.53, .16, .6, .06, .015, 'stem');
  });

  pic('Sea turtle', { w1: '#1a7fb5', w2: '#2696cc', sh: '#3d8f4a', shdk: '#2a6b35', skin: '#8fd06a', skdk: '#6aa94f', eye: '#1a1a1a', sand: '#f2dca2', bub: '#d6f2ff' }, function (p) {
    p.bands([[.4, 'w2'], [1, 'w1']]);
    p.rect(0, .9, 1, 1, 'sand');
    p.oval(.28, .38, .13, .06, 'skin', -35); p.oval(.72, .38, .13, .06, 'skin', 35);
    p.oval(.33, .72, .1, .05, 'skin', 35); p.oval(.67, .72, .1, .05, 'skin', -35);
    p.circle(.5, .23, .08, 'skin');
    p.circle(.46, .21, .015, 'eye'); p.circle(.54, .21, .015, 'eye');
    p.poly([[.47, .75], [.53, .75], [.5, .86]], 'skdk');
    p.oval(.5, .52, .22, .26, function (x, y) {
      var u = (x - .5) * 9, v = (y - .52) * 9 + (Math.floor(u + .5) % 2 ? .5 : 0);
      var fu = u - Math.round(u), fv = v - Math.round(v);
      return Math.abs(fu) > .38 || Math.abs(fv) > .38 ? 'shdk' : 'sh';
    });
    p.ring(.84, .18, .02, .034, 'bub'); p.ring(.9, .08, .014, .026, 'bub');
  });

  pic('Penguin pal', { sky: '#bfe3f7', ice: '#e9f6ff', ice2: '#b8dbf0', blk: '#1e2430', w: '#ffffff', bk: '#f59a23', eye: '#ffffff', ch: '#f7a6b8', sea: '#3b8fd0' }, function (p) {
    p.fill('sky');
    p.poly([[0, .55], [.2, .3], [.35, .5], [.5, .38], [.7, .55]], 'ice2');
    p.rect(0, .7, 1, .78, 'sea');
    p.rect(0, .78, 1, 1, 'ice');
    p.oval(.6, .55, .2, .3, 'blk');
    p.oval(.6, .6, .13, .22, 'w');
    p.circle(.6, .3, .14, 'blk');
    p.oval(.55, .33, .05, .06, 'w'); p.oval(.65, .33, .05, .06, 'w');
    p.circle(.55, .32, .02, 'blk'); p.circle(.65, .32, .02, 'blk');
    p.oval(.5, .38, .025, .015, 'ch'); p.oval(.7, .38, .025, .015, 'ch');
    p.poly([[.56, .38], [.64, .38], [.6, .44]], 'bk');
    p.oval(.41, .55, .05, .15, 'blk', 20); p.oval(.79, .55, .05, .15, 'blk', -20);
    p.oval(.53, .85, .06, .025, 'bk'); p.oval(.67, .85, .06, .025, 'bk');
  });

  pic('Cupcake', { bg: '#ffd7e6', bg2: '#ffc3d8', wr: '#5bb7e8', wr2: '#3d97c8', cake: '#e9b77a', fr: '#fff2f6', fr2: '#ffbfd4', cherry: '#d92a3a', spr1: '#ffd23f', spr2: '#7ad16a', stem: '#3f8f3f' }, function (p) {
    p.fill(checks(6, 'bg', 'bg2'));
    p.poly([[.24, .55], [.76, .55], [.68, .9], [.32, .9]], function (x) { return Math.floor(x * 16) % 2 ? 'wr2' : 'wr'; });
    p.rect(.24, .52, .76, .56, 'cake');
    p.oval(.5, .5, .3, .1, 'fr2');
    p.oval(.5, .46, .28, .09, 'fr');
    p.oval(.5, .37, .22, .08, 'fr2');
    p.oval(.5, .33, .2, .07, 'fr');
    p.oval(.5, .25, .13, .06, 'fr2');
    p.oval(.5, .22, .12, .05, 'fr');
    [[.33, .46, 'spr1'], [.42, .5, 'spr2'], [.6, .48, 'spr1'], [.68, .44, 'spr2'], [.4, .34, 'spr2'], [.58, .33, 'spr1'], [.48, .41, 'spr1'], [.54, .24, 'spr2']].forEach(function (s, i) { p.oval(s[0], s[1], .022, .008, s[2], i * 40); });
    p.circle(.5, .13, .055, 'cherry');
    p.line(.51, .09, .58, .02, .014, 'stem');
  });

  pic('Pumpkin patch', { sky: '#2a1d45', sky2: '#3a2860', moon: '#fff3c4', pk: '#f28a1d', pkdk: '#c9650d', stem: '#4f7a2a', vine: '#5f9a3a', grd: '#3b2a1f', bat: '#120c1f' }, function (p) {
    p.bands([[.55, 'sky'], [1, 'sky2']]);
    p.circle(.78, .2, .12, 'moon');
    p.poly([[.2, .2], [.25, .16], [.28, .19], [.31, .16], [.36, .2], [.31, .19], [.28, .22], [.25, .19]], 'bat');
    p.rect(0, .82, 1, 1, 'grd');
    p.line(0, .8, 1, .76, .02, 'vine');
    p.rect(.47, .3, .54, .42, 'stem');
    p.oval(.32, .62, .16, .2, 'pkdk'); p.oval(.68, .62, .16, .2, 'pkdk');
    p.oval(.42, .62, .14, .22, 'pk'); p.oval(.58, .62, .14, .22, 'pk');
    p.oval(.5, .62, .1, .23, 'pkdk');
    p.oval(.5, .62, .07, .22, 'pk');
    p.oval(.6, .34, .08, .035, 'vine', -20);
  });

  pic('Mountain lake', { s1: '#7ec2ef', s2: '#a9d6f5', m1: '#6a7d99', m2: '#8b9bb5', snow: '#ffffff', pine: '#2f6b3a', pine2: '#3f8a4a', lake: '#3d8fc9', lake2: '#5fa8db', grass: '#6cbf5a', sun: '#fff1a8' }, function (p) {
    p.bands([[.25, 's1'], [.55, 's2']]);
    p.circle(.82, .16, .08, 'sun');
    p.poly([[0, .6], [.3, .2], [.55, .6]], 'm1');
    p.poly([[.35, .6], [.66, .28], [1, .6]], 'm2');
    p.poly([[.3, .2], [.37, .29], [.33, .27], [.28, .3], [.24, .28]], 'snow');
    p.poly([[.66, .28], [.73, .36], [.69, .34], [.64, .37], [.6, .34]], 'snow');
    p.rect(0, .6, 1, 1, function (x, y) { return Math.floor(y * 24 + Math.sin(x * 20)) % 3 ? 'lake' : 'lake2'; });
    p.rect(0, .58, 1, .62, 'grass');
    [[.08, .62], [.17, .6], [.86, .62], [.94, .6]].forEach(function (t, i) { p.poly([[t[0], t[1] - .2], [t[0] + .06, t[1]], [t[0] - .06, t[1]]], i % 2 ? 'pine2' : 'pine'); });
    p.rect(0, .9, 1, 1, 'grass');
  });

  pic('Cozy cottage', { sky: '#9fd3f2', cl: '#ffffff', wall: '#f2d6a8', wdk: '#d9b57f', roof: '#c4473a', rdk: '#943027', door: '#6b4423', win: '#ffd86b', grass: '#6cc05a', tree: '#3f9a4a', trunk: '#7a4a24', smoke: '#e2e8ee' }, function (p) {
    p.fill('sky');
    p.oval(.22, .16, .12, .045, 'cl'); p.circle(.2, .13, .05, 'cl');
    p.rect(0, .78, 1, 1, 'grass');
    p.rect(.81, .55, .85, .8, 'trunk'); p.circle(.83, .5, .12, 'tree');
    p.rect(.58, .22, .66, .4, 'rdk');
    p.circle(.63, .16, .03, 'smoke'); p.circle(.67, .1, .035, 'smoke'); p.circle(.72, .05, .03, 'smoke');
    p.rect(.18, .46, .7, .8, 'wall'); p.rect(.18, .76, .7, .8, 'wdk');
    p.poly([[.12, .48], [.44, .2], [.76, .48]], 'roof'); p.poly([[.12, .48], [.76, .48], [.74, .5], [.14, .5]], 'rdk');
    p.rect(.39, .6, .5, .8, 'door'); p.circle(.48, .7, .008, 'win');
    p.rect(.23, .56, .33, .66, 'win'); p.rect(.56, .56, .66, .66, 'win');
    p.rect(.277, .56, .283, .66, 'wdk'); p.rect(.607, .56, .613, .66, 'wdk');
    p.poly([[.4, .8], [.49, .8], [.56, 1], [.33, 1]], 'wdk');
  });

  pic('Ladybug', { bg: '#fff6d6', leaf: '#5ab54e', leaf2: '#3f8f3a', vein: '#9ddc7a', red: '#e2343f', rdk: '#b02430', blk: '#1c1c1c', w: '#ffffff', fl: '#ffb8d0' }, function (p) {
    p.fill('bg');
    p.circle(.12, .12, .06, 'fl'); p.circle(.88, .88, .07, 'fl'); p.circle(.9, .14, .04, 'fl');
    p.oval(.5, .55, .44, .3, 'leaf2', -30);
    p.oval(.5, .55, .42, .28, 'leaf', -30);
    p.line(.15, .78, .86, .34, .018, 'vein');
    p.line(.4, .62, .34, .44, .012, 'vein'); p.line(.6, .5, .66, .68, .012, 'vein');
    p.circle(.5, .32, .09, 'blk');
    p.circle(.47, .3, .02, 'w'); p.circle(.53, .3, .02, 'w');
    p.oval(.5, .52, .2, .2, 'rdk');
    p.oval(.5, .51, .19, .19, 'red');
    p.rect(.495, .33, .505, .7, 'blk');
    [[.4, .45], [.6, .45], [.38, .6], [.62, .6], [.45, .68], [.55, .68]].forEach(function (s) { p.circle(s[0], s[1], .035, 'blk'); });
    p.line(.46, .24, .4, .14, .012, 'blk'); p.line(.54, .24, .6, .14, .012, 'blk');
  });

  pic('Little dino', { sky: '#bfe8d0', vol: '#7a5a4a', lava: '#ff6a2a', lava2: '#ffc23f', dn: '#6cc05a', dndk: '#4a9a3f', belly: '#d8f0a0', eye: '#1a1a1a', palm: '#3f8f3a', trunk: '#9a6a3a', grd: '#d9b47a' }, function (p) {
    p.fill('sky');
    p.poly([[.55, .72], [.72, .26], [.84, .26], [1, .72]], 'vol');
    p.poly([[.72, .26], [.84, .26], [.86, .12], [.78, .2], [.7, .1]], 'lava');
    p.poly([[.74, .26], [.82, .26], [.78, .16]], 'lava2');
    p.rect(0, .78, 1, 1, 'grd');
    p.rect(.1, .5, .14, .8, 'trunk');
    p.oval(.04, .46, .1, .035, 'palm', 20); p.oval(.2, .46, .1, .035, 'palm', -20); p.oval(.12, .42, .03, .08, 'palm');
    p.poly([[.62, .62], [.92, .78], [.62, .72]], 'dndk');
    p.rect(.33, .62, .4, .84, 'dndk'); p.rect(.52, .62, .59, .84, 'dndk');
    p.oval(.48, .6, .18, .13, 'dn');
    p.oval(.48, .66, .12, .06, 'belly');
    p.line(.36, .56, .3, .3, .09, 'dn');
    p.oval(.33, .26, .1, .07, 'dn');
    p.circle(.31, .24, .018, 'eye');
    p.circle(.38, .74, .05, 'dn'); p.circle(.56, .74, .05, 'dn');
    [[.44, .48], [.52, .48], [.6, .52]].forEach(function (s) { p.poly([[s[0] - .03, s[1] + .01], [s[0] + .03, s[1] + .01], [s[0], s[1] - .04]], 'dndk'); });
  });

  // ---------- turning a picture into numbered squares ----------
  var SIZES = [
    { key: 's', name: 'Small', n: 20 },
    { key: 'm', name: 'Medium', n: 30 },
    { key: 'l', name: 'Large', n: 42 }
  ];
  var cache = {};
  // Returns { n, cells:[palette index per square, 0-based], palette:[{ key, hex, count }] }.
  function grid(id, n) {
    var k = id + ':' + n;
    if (cache[k]) return cache[k];
    var P = PICTURES[id], pen = new Pen();
    P.draw(pen);
    // Each square looks at 16 points inside it. A colour from a shape drawn later (a detail, like
    // an eye) wins when it covers about a third of the square, so small details don't vanish.
    var keys = new Array(n * n), SS = 4, first = Object.keys(P.colors)[0];
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
      var seen = {};
      for (var sy = 0; sy < SS; sy++) for (var sx = 0; sx < SS; sx++) {
        var x = (c + (sx + .5) / SS) / n, y = (r + (sy + .5) / SS) / n, key = first, top = -1;
        for (var i = pen.ops.length - 1; i >= 0; i--) {
          var op = pen.ops[i];
          if (op.test(x, y)) { key = typeof op.c === 'function' ? op.c(x, y) : op.c; top = i; break; }
        }
        var e = seen[key] || (seen[key] = { key: key, top: top, count: 0 });
        e.count++; if (top > e.top) e.top = top;
      }
      var list = Object.keys(seen).map(function (k) { return seen[k]; });
      list.sort(function (p1, p2) { return p2.top - p1.top; });
      var pick = null;
      for (var q = 0; q < list.length && !pick; q++) if (list[q].count >= 5) pick = list[q];
      if (!pick) pick = list.slice().sort(function (p1, p2) { return p2.count - p1.count; })[0];
      keys[r * n + c] = pick.key;
    }
    // Number the colours in the picture's own order, leaving out any that didn't make it in.
    var order = Object.keys(P.colors).filter(function (key) { return keys.indexOf(key) >= 0; });
    var palette = order.map(function (key) { return { key: key, hex: P.colors[key], count: 0 }; });
    var cells = new Uint8Array(n * n);
    for (var j = 0; j < keys.length; j++) { var ix = order.indexOf(keys[j]); cells[j] = ix; palette[ix].count++; }
    return (cache[k] = { n: n, cells: cells, palette: palette });
  }

  // ---------- colour helpers ----------
  function rgb(hex) { var v = parseInt(hex.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; }
  function mix(hex, to, t) {
    var a = rgb(hex), b = to === 'w' ? [255, 255, 255] : to === 'k' ? [0, 0, 0] : rgb(to);
    return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')';
  }
  function light(hex) { var c = rgb(hex); return (c[0] * .299 + c[1] * .587 + c[2] * .114) > 160; }

  // ---------- one gem, a square cut stone with facets ----------
  // Drawn once per colour at a good size, then scaled onto the board.
  var gemCache = {};
  function gem(hex, S) {
    S = S || 96;
    var k = hex + ':' + S;
    if (gemCache[k]) return gemCache[k];
    var cv = document.createElement('canvas'); cv.width = cv.height = S;
    var g = cv.getContext('2d');
    var m = S * .05, a = m, b = S - m, t = S * .3, u = S - t;
    var face = function (pts, fill) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fillStyle = fill; g.fill(); };
    // soft shadow under the stone
    g.fillStyle = 'rgba(0,0,0,.28)'; roundRect(g, a + S * .02, a + S * .04, b - a, b - a, S * .12); g.fill();
    g.save(); roundRect(g, a, a, b - a, b - a, S * .12); g.clip();
    face([[a, a], [b, a], [u, t], [t, t]], mix(hex, 'w', .38));   // top
    face([[a, a], [t, t], [t, u], [a, b]], mix(hex, 'w', .14));   // left
    face([[b, a], [b, b], [u, u], [u, t]], mix(hex, 'k', .16));   // right
    face([[a, b], [t, u], [u, u], [b, b]], mix(hex, 'k', .32));   // bottom
    var gr = g.createLinearGradient(t, t, u, u);
    gr.addColorStop(0, mix(hex, 'w', .3)); gr.addColorStop(1, hex);
    face([[t, t], [u, t], [u, u], [t, u]], gr);                    // table
    // crossing facet lines
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = S * .018;
    g.beginPath(); g.moveTo(a, a); g.lineTo(t, t); g.moveTo(b, a); g.lineTo(u, t); g.moveTo(a, b); g.lineTo(t, u); g.moveTo(b, b); g.lineTo(u, u); g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = S * .025; roundRect(g, a, a, b - a, b - a, S * .12); g.stroke();
    // a glint
    g.fillStyle = 'rgba(255,255,255,.85)';
    var cx = S * .37, cy = S * .37, r = S * .15;
    g.beginPath(); g.moveTo(cx, cy - r); g.quadraticCurveTo(cx, cy, cx + r, cy); g.quadraticCurveTo(cx, cy, cx, cy + r); g.quadraticCurveTo(cx, cy, cx - r, cy); g.quadraticCurveTo(cx, cy, cx, cy - r); g.fill();
    return (gemCache[k] = cv);
  }
  // An eight-sided stone, for Sparkle Sort: its cut corners let the square behind it show.
  function octa(hex, S) {
    S = S || 96;
    var k = hex + ':o' + S;
    if (gemCache[k]) return gemCache[k];
    var cv = document.createElement('canvas'); cv.width = cv.height = S;
    var g = cv.getContext('2d'), mid = S / 2;
    var ring = function (r) {   // the corners of an octagon with flat sides r from the middle
      var h = r * Math.tan(Math.PI / 8);
      return [[-h, -r], [h, -r], [r, -h], [r, h], [h, r], [-h, r], [-r, h], [-r, -h]].map(function (p) { return [mid + p[0], mid + p[1]]; });
    };
    var path = function (pts, dx, dy) { g.beginPath(); pts.forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](p[0] + (dx || 0), p[1] + (dy || 0)); }); g.closePath(); };
    var out = ring(S * .43), tab = ring(S * .255);
    g.fillStyle = 'rgba(0,0,0,.3)'; path(out, S * .012, S * .035); g.fill();   // soft shadow
    // eight facets, lit from the top left
    var lit = [['w', .42], ['w', .2], ['k', .08], ['k', .26], ['k', .36], ['k', .2], ['w', .1], ['w', .34]];
    for (var i = 0; i < 8; i++) {
      var j = (i + 1) % 8;
      path([out[i], out[j], tab[j], tab[i]]); g.fillStyle = mix(hex, lit[i][0], lit[i][1]); g.fill();
    }
    var gr = g.createLinearGradient(mid - S * .25, mid - S * .25, mid + S * .25, mid + S * .25);
    gr.addColorStop(0, mix(hex, 'w', .26)); gr.addColorStop(1, hex);
    path(tab); g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = S * .016;
    g.beginPath(); for (var q = 0; q < 8; q++) { g.moveTo(out[q][0], out[q][1]); g.lineTo(tab[q][0], tab[q][1]); } g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.42)'; g.lineWidth = S * .03; path(out); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.85)';
    var x = S * .4, y = S * .4, r = S * .13;
    g.beginPath(); g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r); g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.fill();
    return (gemCache[k] = cv);
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  // The finished picture as gems, for the gallery and the menu.
  var thumbCache = {};
  function thumb(id, n, px) {
    n = n || 20; px = px || 160;
    var k = id + ':' + n + ':' + px;
    if (thumbCache[k]) return thumbCache[k];
    // Whole pixels per square, so no stripes show between them.
    var cs = Math.max(2, Math.round(px / n)), G = grid(id, n), cv = document.createElement('canvas');
    px = cs * n; cv.width = cv.height = px;
    var g = cv.getContext('2d');
    g.fillStyle = '#2a2a2a'; g.fillRect(0, 0, px, px);
    for (var i = 0; i < G.cells.length; i++) {
      var x = (i % n) * cs, y = Math.floor(i / n) * cs, hex = G.palette[G.cells[i]].hex;
      if (cs >= 7) { g.drawImage(gem(hex, 32), x, y, cs, cs); continue; }
      // too small for facets: a flat stone with a light corner
      g.fillStyle = hex; g.fillRect(x, y, cs, cs);
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x, y, cs - 1, 1); g.fillRect(x, y, 1, cs - 1);
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x + cs - 1, y, 1, cs); g.fillRect(x, y + cs - 1, cs, 1);
    }
    return (thumbCache[k] = cv.toDataURL('image/png'));
  }

  root.GemArt = { PICTURES: PICTURES, SIZES: SIZES, grid: grid, gem: gem, octa: octa, thumb: thumb, mix: mix, light: light, roundRect: roundRect };
})(typeof self !== 'undefined' ? self : this);
