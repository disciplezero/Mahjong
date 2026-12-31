/* Keeps every file of the game on the device so it opens with no connection. */
const CACHE = 'mahjong-v27';
const FILES = [
  './', './index.html', './mahjong.html', './engine.js', './faces.js', './app.js',
  './solitaire.html', './solitaire-engine.js', './solitaire-deals.js', './cards.js', './solitaire.js',
  './quartets.html', './quartets-puzzles.js', './quartets.js', './loop.html', './loop-levels.js', './loop.js',
  './gems.html', './gems-art.js', './gems.js',
  './sort.html', './sort-engine.js', './sort.js',
  './mines.html', './mines.js',
  './sudoku.html', './sudoku-engine.js', './sudoku.js',
  './cardgame.css', './cardgame.js', './card-deals.js',
  './freecell.html', './freecell.js', './spider.html', './spider.js', './tripeaks.html', './tripeaks.js',
  './pyramid.html', './pyramid.js', './golf.html', './golf.js', './yukon.html', './yukon.js',
  './themes.css', './themes.js',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-512.png', './icons/favicon-64.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('mahjong-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const page = await cache.match('./index.html');
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        if (page) return page;
        throw err;
      }
    }
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  })());
});
