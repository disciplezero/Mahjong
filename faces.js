/* Tile face artwork, drawn as small SVG images. */
(function (root) {
  'use strict';
  // Ink colours. A theme can pass its own set to faceSVG(face, palette).
  const DEFAULT = { red: '#b3302a', green: '#17704a', blue: '#1d4c8c', navy: '#1b2550', cream: '#fbf6e8', gold: '#c88a14', dkR: '#7d1d18', dkG: '#0d4a30', leaf: '#3e9b52' };
  let C = DEFAULT;
  const CJK = "'Songti SC','STSong','Hiragino Mincho ProN','Noto Serif CJK SC','Noto Sans CJK SC','PingFang SC','WenQuanYi Zen Hei',serif";
  const SANS = "-apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif";

  const wrap = s => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80">${s}</svg>`;
  const idx = (t, c) => `<text x="5" y="11.5" font-family="${SANS}" font-size="10" font-weight="700" fill="${c}">${t}</text>`;

  function dot(x, y, r, c) {
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>` +
      `<circle cx="${x}" cy="${y}" r="${(r * 0.72).toFixed(2)}" fill="${C.cream}"/>` +
      `<circle cx="${x}" cy="${y}" r="${(r * 0.5).toFixed(2)}" fill="${c}"/>` +
      `<circle cx="${x}" cy="${y}" r="${(r * 0.17).toFixed(2)}" fill="${C.cream}"/>`;
  }

  function dots(n) {
    const G = C.green, B = C.blue, R = C.red;
    const L = {
      1: () => {
        let s = `<circle cx="30" cy="45" r="19" fill="${G}"/><circle cx="30" cy="45" r="16" fill="${C.cream}"/>`;
        for (let a = 0; a < 12; a++) {
          const t = a * Math.PI / 6;
          s += `<circle cx="${(30 + Math.cos(t) * 12.5).toFixed(2)}" cy="${(45 + Math.sin(t) * 12.5).toFixed(2)}" r="2.3" fill="${B}"/>`;
        }
        return s + `<circle cx="30" cy="45" r="8.5" fill="${R}"/><circle cx="30" cy="45" r="5" fill="${C.cream}"/><circle cx="30" cy="45" r="2.4" fill="${R}"/>`;
      },
      2: () => dot(30, 29, 11, G) + dot(30, 61, 11, B),
      3: () => dot(17, 25, 9, B) + dot(30, 45, 9, R) + dot(43, 65, 9, G),
      4: () => dot(18, 30, 10, B) + dot(42, 30, 10, G) + dot(18, 60, 10, G) + dot(42, 60, 10, B),
      5: () => dot(17, 27, 9, B) + dot(43, 27, 9, G) + dot(30, 45, 9, R) + dot(17, 63, 9, G) + dot(43, 63, 9, B),
      6: () => [24, 47, 68].map((y, i) => dot(19, y, 8.5, i ? R : G) + dot(41, y, 8.5, i ? R : G)).join(''),
      7: () => dot(14, 20, 6.8, G) + dot(30, 27, 6.8, G) + dot(46, 34, 6.8, G) +
        dot(19, 51, 7.5, R) + dot(41, 51, 7.5, R) + dot(19, 68, 7.5, R) + dot(41, 68, 7.5, R),
      8: () => [21, 37, 53, 69].map(y => dot(19, y, 7.6, B) + dot(41, y, 7.6, B)).join(''),
      9: () => [[24, B], [45, R], [66, G]].map(([y, c]) => dot(15, y, 7.6, c) + dot(30, y, 7.6, c) + dot(45, y, 7.6, c)).join('')
    };
    return wrap(idx(n, C.blue) + L[n]());
  }

  function stick(x, y, len, c, w) {
    w = w || 7;
    const top = y - len / 2, dark = c === C.red ? C.dkR : C.dkG;
    return `<rect x="${x - w / 2}" y="${top}" width="${w}" height="${len}" rx="${w / 2}" fill="${c}"/>` +
      `<rect x="${x - 0.8}" y="${top + 2}" width="1.6" height="${len - 4}" rx="0.8" fill="#ffffff" opacity="0.35"/>` +
      `<rect x="${x - w / 2 - 1}" y="${y - 1.2}" width="${w + 2}" height="2.4" rx="1.2" fill="${dark}"/>` +
      `<rect x="${x - w / 2 - 0.6}" y="${top}" width="${w + 1.2}" height="2" rx="1" fill="${dark}"/>` +
      `<rect x="${x - w / 2 - 0.6}" y="${top + len - 2}" width="${w + 1.2}" height="2" rx="1" fill="${dark}"/>`;
  }

  function bamboo(n) {
    const G = C.green, R = C.red;
    const L = {
      1: () => {
        let s = stick(30, 46, 54, G, 8);
        s += `<rect x="25" y="${30.8}" width="10" height="2.4" rx="1.2" fill="${C.dkG}"/><rect x="25" y="${59.8}" width="10" height="2.4" rx="1.2" fill="${C.dkG}"/>`;
        s += `<path d="M34 32 C46 24 52 28 53 20 C45 22 40 24 34 32 Z" fill="${G}"/>`;
        s += `<path d="M26 58 C14 50 8 54 7 46 C15 48 20 50 26 58 Z" fill="${G}"/>`;
        s += `<circle cx="45" cy="64" r="4.5" fill="${R}"/><circle cx="43.6" cy="62.6" r="1.3" fill="#fff" opacity=".6"/>`;
        return s;
      },
      2: () => stick(30, 30, 26, G) + stick(30, 60, 26, C.blue),
      3: () => stick(30, 30, 26, C.blue) + stick(20, 60, 26, G) + stick(40, 60, 26, G),
      4: () => stick(20, 30, 26, C.blue) + stick(40, 30, 26, G) + stick(20, 60, 26, G) + stick(40, 60, 26, C.blue),
      5: () => stick(17, 30, 26, G) + stick(43, 30, 26, C.blue) + stick(30, 45, 24, R) + stick(17, 60, 26, C.blue) + stick(43, 60, 26, G),
      6: () => [16, 30, 44].map(x => stick(x, 30, 26, G) + stick(x, 60, 26, C.blue)).join(''),
      7: () => stick(30, 24, 17, R) + [16, 30, 44].map(x => stick(x, 45, 17, G) + stick(x, 66, 17, G)).join(''),
      8: () => [12, 24, 36, 48].map(x => stick(x, 30, 26, G, 6) + stick(x, 60, 26, G, 6)).join(''),
      9: () => [24, 45, 66].map(y => stick(16, y, 17, G) + stick(30, y, 17, R) + stick(44, y, 17, C.blue)).join('')
    };
    return wrap(idx(n, C.green) + L[n]());
  }

  const NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  function chars(n) {
    return wrap(idx(n, C.navy) +
      `<text x="30" y="42" text-anchor="middle" font-family="${CJK}" font-size="25" font-weight="700" fill="${C.navy}">${NUM[n]}</text>` +
      `<text x="30" y="72" text-anchor="middle" font-family="${CJK}" font-size="27" font-weight="700" fill="${C.red}">萬</text>`);
  }

  function big(ch, color, size) {
    return `<text x="30" y="${45 + size * 0.36}" text-anchor="middle" font-family="${CJK}" font-size="${size}" font-weight="700" fill="${color}">${ch}</text>`;
  }

  const WINDS = { E: '東', S: '南', W: '西', N: '北' };

  function flower(cx, cy, petals, rx, ry, color, center) {
    let s = '';
    for (let i = 0; i < petals; i++) {
      const a = (360 / petals) * i;
      s += `<ellipse cx="${cx}" cy="${cy - ry}" rx="${rx}" ry="${ry}" fill="${color}" transform="rotate(${a} ${cx} ${cy})"/>`;
    }
    return s + `<circle cx="${cx}" cy="${cy}" r="${Math.max(2.5, rx * 0.7)}" fill="${center}"/>`;
  }
  const stem = () => `<path d="M30 52 C30 60 28 66 26 74" stroke="${C.green}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` +
    `<path d="M28.5 64 C20 62 16 56 15 52 C22 53 26 57 28.5 64 Z" fill="${C.green}"/><path d="M29.5 60 C37 59 42 54 44 50 C37 50 32 54 29.5 60 Z" fill="${C.green}"/>`;

  const FLOWERS = {
    F1: () => stem() + flower(30, 38, 5, 6.5, 7.5, '#e07a9a', '#f2c94c'),
    F2: () => stem() + flower(30, 38, 3, 4.5, 11, '#8e5bb5', '#f2c94c') + flower(30, 38, 3, 2.5, 6, '#c9a6e6', '#8e5bb5').replace(/rotate\((\d+)/g, (m, a) => 'rotate(' + (+a + 60)),
    F3: () => stem() + flower(30, 38, 14, 2.4, 10, '#e0a51c', '#a8590c'),
    F4: () => `<path d="M10 70 Q20 66 30 70 T50 70" stroke="${C.blue}" stroke-width="2" fill="none"/>` +
      `<path d="M17 62 C22 66 38 66 43 62 C38 60 22 60 17 62 Z" fill="${C.green}"/>` +
      flower(30, 46, 6, 5, 11, '#e36d6d', '#f6d36b').replace(/<ellipse/g, '<ellipse opacity="0.92"')
  };

  const SEASONS = {
    X1: () => `<path d="M30 74 L30 46" stroke="${C.green}" stroke-width="2.6" stroke-linecap="round"/>` +
      `<path d="M30 50 C18 50 12 40 12 30 C24 30 30 38 30 50 Z" fill="${C.leaf}"/><path d="M30 46 C40 44 46 34 46 24 C36 26 30 34 30 46 Z" fill="${C.green}"/>` +
      `<circle cx="30" cy="22" r="5" fill="#f0a3b8"/><circle cx="30" cy="22" r="2" fill="#f2c94c"/>`,
    X2: () => {
      let s = '';
      for (let i = 0; i < 12; i++) s += `<rect x="28.6" y="20" width="2.8" height="9" rx="1.4" fill="#e7931d" transform="rotate(${i * 30} 30 45)"/>`;
      return s + `<circle cx="30" cy="45" r="12" fill="#f0a21f"/><circle cx="30" cy="45" r="8.5" fill="#f6c23e"/>`;
    },
    X3: () => `<path d="M30 20 L34 31 L45 27 L40 38 L50 42 L39 47 L43 58 L32 53 L30 64 L28 53 L17 58 L21 47 L10 42 L20 38 L15 27 L26 31 Z" fill="#cf4e22"/>` +
      `<path d="M30 64 L30 74" stroke="#8a3a16" stroke-width="2.4" stroke-linecap="round"/><path d="M30 60 L30 30 M30 46 L40 38 M30 46 L20 38" stroke="#8a3a16" stroke-width="1.4" fill="none"/>`,
    X4: () => {
      let s = '';
      for (let i = 0; i < 6; i++) {
        s += `<g transform="rotate(${i * 60} 30 45)"><path d="M30 45 L30 24 M30 31 L25 26 M30 31 L35 26 M30 38 L26 34 M30 38 L34 34" stroke="${C.blue}" stroke-width="2.4" stroke-linecap="round" fill="none"/></g>`;
      }
      return s + `<circle cx="30" cy="45" r="3" fill="${C.blue}"/>`;
    }
  };

  function faceSVG(face, palette) {
    C = palette ? Object.assign({}, DEFAULT, palette) : DEFAULT;
    const s = face[0], n = +face.slice(1);
    if (s === 'p') return dots(n);
    if (s === 's') return bamboo(n);
    if (s === 'm') return chars(n);
    if (s === 'w') return wrap(idx(face[1], C.navy) + big(WINDS[face[1]], C.navy, 38));
    if (face === 'jR') return wrap(big('中', C.red, 42));
    if (face === 'jG') return wrap(big('發', C.green, 38));
    if (face === 'jW') return wrap(`<rect x="13" y="20" width="34" height="50" rx="3" fill="none" stroke="${C.blue}" stroke-width="3.2"/><rect x="18" y="25" width="24" height="40" rx="2" fill="none" stroke="${C.blue}" stroke-width="1.4"/>`);
    if (s === 'F') return wrap(idx(n, C.red) + FLOWERS[face]());
    if (s === 'X') return wrap(idx(n, C.blue) + SEASONS[face]());
    return wrap('');
  }

  const ALL_FACES = [];
  for (const s of ['p', 's', 'm']) for (let n = 1; n <= 9; n++) ALL_FACES.push(s + n);
  ALL_FACES.push('wE', 'wS', 'wW', 'wN', 'jR', 'jG', 'jW', 'F1', 'F2', 'F3', 'F4', 'X1', 'X2', 'X3', 'X4');

  const api = { faceSVG, ALL_FACES, DEFAULT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MJFaces = api;
})(typeof self !== 'undefined' ? self : this);
