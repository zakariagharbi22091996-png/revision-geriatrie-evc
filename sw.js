/* Réseau d'abord, copie locale ensuite : le site reste utilisable sans connexion après une première visite. */
const CACHE = 'evcg-5';
const BASE = ['./', 'index.html', 'assets/app.css?v=5', 'assets/app.js?v=5', 'assets/livres.js', 'assets/fonts/hyperlegible.woff2', 'assets/icon.svg', 'data/questions.json', 'data/fiches.json', 'data/annales.json', 'data/verif.json', 'data/examens-avances.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE.map(path => new Request(path, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('evcg-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const garde = await cache.match(e.request, { ignoreSearch: true });
    const reseau = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!garde) return reseau.catch(() => cache.match('./'));
    // réseau lent : la copie locale répond au bout de 3 secondes
    return Promise.race([reseau.catch(() => garde), new Promise(ok => setTimeout(() => ok(garde), 3000))]);
  })());
});
