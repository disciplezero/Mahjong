/* Card art for solitaire: original faces and backs drawn as SVG. */
(function (root) {
  'use strict';
  const RED = '#c42a3c', BLACK = '#1c2330';
  const SUIT_PATH = [
    // spade
    'M50 5C64 22 94 38 92 62C91 79 70 85 56 72C58 82 63 89 72 95H28C37 89 42 82 44 72C30 85 9 79 8 62C6 38 36 22 50 5Z',
    // heart
    'M50 92C30 74 6 58 6 34C6 18 18 8 31 8C40 8 46 13 50 21C54 13 60 8 69 8C82 8 94 18 94 34C94 58 70 74 50 92Z',
    // diamond
    'M50 3C62 21 75 36 90 50C75 64 62 79 50 97C38 79 25 64 10 50C25 36 38 21 50 3Z',
    // club
    'M50 6A19 19 0 0 1 66 35A19 19 0 1 1 57 68C59 80 64 88 72 95H28C36 88 41 80 43 68A19 19 0 1 1 34 35A19 19 0 0 1 50 6Z'
  ];
  const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  function suitSVG(s, x, y, size, fill) {
    const k = size / 100;
    return `<path transform="translate(${x} ${y}) scale(${k})" d="${SUIT_PATH[s]}" fill="${fill}"/>`;
  }

  // Original emblems for the court cards.
  function emblem(r, col) {
    const gold = '#d8a62a', dark = '#6d4b10';
    if (r === 13) { // crown
      return `<path d="M26 82 L22 50 L36 64 L50 42 L64 64 L78 50 L74 82 Z" fill="${gold}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
        <rect x="25" y="82" width="50" height="9" rx="2" fill="${gold}" stroke="${dark}" stroke-width="2"/>
        <circle cx="22" cy="48" r="4" fill="${col}"/><circle cx="50" cy="40" r="4.5" fill="${col}"/><circle cx="78" cy="48" r="4" fill="${col}"/>
        <circle cx="50" cy="69" r="4" fill="${col}"/>`;
    }
    if (r === 12) { // coronet with pearls
      return `<path d="M24 84 Q28 62 36 70 Q40 52 50 46 Q60 52 64 70 Q72 62 76 84 Z" fill="${gold}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M24 84 H76" stroke="${dark}" stroke-width="2"/>
        <circle cx="36" cy="66" r="3.4" fill="#fff8e6" stroke="${dark}" stroke-width="1.2"/><circle cx="50" cy="42" r="4" fill="#fff8e6" stroke="${dark}" stroke-width="1.2"/>
        <circle cx="64" cy="66" r="3.4" fill="#fff8e6" stroke="${dark}" stroke-width="1.2"/>
        <path d="M44 74 L50 66 L56 74 L50 82 Z" fill="${col}"/>`;
    }
    // jack: shield with a chevron
    return `<path d="M30 44 H70 V64 Q70 84 50 94 Q30 84 30 64 Z" fill="${gold}" stroke="${dark}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M36 66 L50 54 L64 66" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M38 78 L50 68 L62 78" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  // Card is 100 x 140. The rank and a small suit sit in the top strip so they show when cards overlap.
  // pal (optional, from the theme): { face, red, black, courtR, courtB }
  function faceSVG(card, pal) {
    const P = pal || {};
    const s = (card / 13) | 0, r = card % 13 + 1;
    const col = s === 1 || s === 2 ? (P.red || RED) : (P.black || BLACK);
    const label = RANKS[r];
    const fs = label.length > 1 ? 31 : 36;
    let body = '';
    if (r === 1) body = suitSVG(s, 22, 52, 56, col) + `<circle cx="50" cy="80" r="40" fill="none" stroke="${col}" stroke-opacity=".18" stroke-width="2"/>`;
    else if (r > 10) {
      body = `<rect x="14" y="44" width="72" height="88" rx="9" fill="${s === 1 || s === 2 ? (P.courtR || '#fbeee6') : (P.courtB || '#eef0f2')}" stroke="${col}" stroke-opacity=".35" stroke-width="1.5"/>
        <g transform="translate(5 13) scale(.9)">${emblem(r, col)}</g>` + suitSVG(s, 37, 104, 26, col);
    } else body = suitSVG(s, 26, 56, 48, col);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140">
      <rect x="0" y="0" width="100" height="140" rx="9" fill="${P.face || '#fffdf8'}"/>
      <text x="7" y="35" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="${fs}" fill="${col}" letter-spacing="${label.length > 1 ? -2 : 0}">${label}</text>
      ${suitSVG(s, 66, 8, 27, col)}
      ${body}
    </svg>`;
  }

  function backSVG() {
    let lattice = '';
    for (let i = -140; i < 240; i += 14) {
      lattice += `<path d="M${i} 0 L${i + 140} 140" /><path d="M${i + 140} 0 L${i} 140" />`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140">
      <defs><clipPath id="c"><rect x="8" y="8" width="84" height="124" rx="5"/></clipPath>
      <radialGradient id="g" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#9c2c3f"/><stop offset="1" stop-color="#6a1626"/></radialGradient></defs>
      <rect width="100" height="140" rx="9" fill="#fffaf0"/>
      <rect x="5" y="5" width="90" height="130" rx="6" fill="url(#g)"/>
      <g clip-path="url(#c)" stroke="#f0cf86" stroke-opacity=".38" stroke-width="1.2">${lattice}</g>
      <rect x="8" y="8" width="84" height="124" rx="5" fill="none" stroke="#e8c26c" stroke-width="1.6"/>
      <circle cx="50" cy="70" r="17" fill="#6a1626" stroke="#e8c26c" stroke-width="1.6"/>
      <path d="M50 57 L58 70 L50 83 L42 70 Z" fill="#e8c26c"/>
      <circle cx="50" cy="70" r="3" fill="#6a1626"/>
    </svg>`;
  }

  function slotSuitSVG(s, color) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140">${suitSVG(s, 25, 45, 50, color || 'rgba(255,248,230,.28)')}</svg>`;
  }

  const url = svg => `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' '))}")`;

  root.KLArt = { faceSVG, backSVG, slotSuitSVG, suitSVG, url, SUIT_PATH, RED, BLACK };
})(typeof window !== 'undefined' ? window : globalThis);
