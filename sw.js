/* Fabriqué par outils/construire-site.mjs depuis assets/sw-source.js : ne pas modifier. */
/* Yäya · service worker de la page client (v44). Source : assets/sw-source.js ; sw.js est fabriqué par
   outils/construire-site.mjs, qui y met la version (empreinte de la page, du script, du style, de la police et des photos).
   - Page : réseau d'abord (3 s au plus), la copie gardée ensuite : une nouvelle version est prise dès la visite qui la découvre.
   - Script, style (adresses avec ?v=empreinte), départ, police, logo : pris dans la version gardée, mis à jour d'un bloc
     quand le site change (nouvelle version = nouveau sw.js, que le navigateur relit à chaque visite).
   - Photos : gardées à la première vue, avec la même version.
   - Carte figée (assets/carte.json) : réseau d'abord, la copie gardée seulement hors connexion.
   - Tout le reste (appels à Google, autres pages) : jamais touché.
   Pour tout arrêter : remplacer sw.js par un fichier qui fait self.registration.unregister(). */
const VERSION = "c7346ccf6c60";
const NOYAU = ["./","assets/app.css?v=c7346ccf6c60","assets/app.js?v=c7346ccf6c60","assets/depart.js","assets/archivo.woff2","assets/logo.svg"];
const CACHE = 'yaya-' + VERSION;
const base = new URL('./', self.location).pathname;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(NOYAU.map((u) => new Request(u, { cache: 'no-cache' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.indexOf('yaya-') === 0 && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
const bon = (r) => r && r.ok && r.type === 'basic';
function garde(req, cle) {
  return caches.open(CACHE).then((c) => c.match(cle || req).then((r) => r || fetch(req).then((f) => {
    if (bon(f)) c.put(cle || req, f.clone());
    return f;
  })));
}
function page(req) {
  const copie = () => caches.open(CACHE).then((c) => c.match('./'));
  return new Promise((ok) => {
    let fini = false;
    const fin = (r) => { if (!fini && r) { fini = true; ok(r); } };
    const t = setTimeout(() => copie().then(fin), 3000);
    fetch(new Request(req.url, { cache: 'no-cache' })).then((f) => {
      if (bon(f)) { const c2 = f.clone(); caches.open(CACHE).then((c) => c.put('./', c2)); }
      clearTimeout(t); fini = true; ok(f);
    }, () => { clearTimeout(t); copie().then((r) => { if (!fini) { fini = true; ok(r || Response.error()); } }); });
  });
}
function reseau(req) {
  return fetch(req).then((f) => {
    if (bon(f)) { const copie = f.clone(); caches.open(CACHE).then((c) => c.put(req, copie)); }
    return f;
  }, () => caches.open(CACHE).then((c) => c.match(req)).then((r) => r || Response.error()));
}
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || u.pathname.indexOf(base) !== 0) return;
  const chemin = u.pathname.slice(base.length);
  if (r.mode === 'navigate') {
    if (chemin === '' || chemin === 'index.html') e.respondWith(page(r));
    return;
  }
  if (chemin === 'assets/carte.json') return e.respondWith(reseau(r));
  if (NOYAU.indexOf(chemin + u.search) >= 0 || /^photos\/[\w\/-]+\.(jpg|webp)$/.test(chemin)) e.respondWith(garde(r, u.origin + u.pathname));
});
