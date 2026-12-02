// Dropamine : application installable. Démarrage rapide et consultation hors connexion.
// - pages et données (data/*.json) : réseau d'abord, copie en cache si le réseau manque ; la page est relue sans le cache HTTP
//   (GitHub Pages : max-age=600), pour qu'une mise en ligne soit vue tout de suite (app.js?v=… et style.css?v=… changent avec elle) ;
//   une seule version gardée par fichier de données (data/x.json?v=… remplace la précédente), 40 fichiers au plus ;
// - fichiers du site (css, js, polices, icônes) : cache d'abord, rafraîchi en arrière-plan ;
// - lectures publiques de l'API (classements page par page, guildes, Codex, fiches…) : tranches gardées en cache avec un
//   rafraîchissement espacé (API_TTL) ; rien n'est redemandé avant l'échéance, puis la tranche est relue (304 si rien n'a changé
//   grâce à l'ETag du serveur) ; sans réseau, la dernière tranche reste servie ;
// - le reste de l'API (compte, tableau de bord, sorties, envois) et Battle.net : jamais en cache (toujours en direct).
// Taille (02/12, 200 Mo vus sur un téléphone) : les portraits et icônes de Blizzard chargés sans CORS sont des réponses « opaques »,
// que Chrome compte environ 7 Mo chacune dans le quota, quelle que soit leur vraie taille : elles ne sont plus gardées (le cache
// HTTP du navigateur s'en charge). Images lues en CORS (cartes à partager) : 150 au plus. Tranches de l'API : 120 au plus.
// Budget total : 20 Mo (navigator.storage.estimate) ; au-delà, les plus anciennes entrées partent (images, puis API, puis données).
// À l'activation : tous les caches d'une autre version supprimés, puis le budget appliqué.
const VERSION = 'v6';   // v6 (02/12) : cache plafonné (20 Mo) ; v5 : aucun ancien app.js gardé ; v4 : tranches de l'API en cache (01/12)
const SHELL = `shell-${VERSION}`, DATA = `data-${VERSION}`, IMG = `img-${VERSION}`, API = `api-${VERSION}`;
// fréquence de rafraîchissement par type de données (validée par le user : classements toutes les 3 h, Codex une fois par jour,
// fiches et guildes à l'heure) ; une route absente n'est jamais gardée
const H = 36e5;
const API_TTL = { '/hs/rank': 3 * H, '/hs/guilds': 3 * H, '/hs/pending': 3 * H, '/hs/codex': 24 * H, '/hs/rsinfo': 24 * H, '/hs/marks': 3 * H,
  '/hs/guild': H, '/hs/char': H, '/hs/status': H };
const API_MAX = 120, IMG_MAX = 150, DATA_MAX = 40, BUDGET = 20e6;
const PRECACHE = ['./', 'index.html', 'Dropamine-Logo.png', 'icons/icon-192.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![SHELL, DATA, IMG, API].includes(k)).map(k => caches.delete(k))))
    .then(() => trim(true)).then(() => self.clients.claim()));
});
// les plus anciennes entrées d'un cache au-delà de max (les clés sont rangées par ordre d'ajout)
async function cap(name, max) { const c = await caches.open(name), keys = await c.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(k); }
// budget total : au plus une mesure par minute ; au-delà de 20 Mo, la moitié la plus ancienne des images, puis de l'API, puis des données
let trimAt = 0;
async function trim(force) {
  if (!force && Date.now() - trimAt < 60e3) return; trimAt = Date.now();
  await Promise.all([cap(IMG, IMG_MAX), cap(API, API_MAX), cap(DATA, DATA_MAX)]);
  for (const name of [IMG, API, DATA, IMG, API, DATA]) {
    const est = await self.navigator?.storage?.estimate?.().catch(() => null); if (!est || !(est.usage > BUDGET)) return;
    const c = await caches.open(name), keys = await c.keys(); for (const k of keys.slice(0, Math.ceil(keys.length / 2))) await c.delete(k);
  }
}

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    // page : revalidée auprès du serveur (304 si rien n'a changé) au lieu d'une copie HTTP de 10 min
    const res = await fetch(req, req.mode === 'navigate' ? { cache: 'no-cache' } : undefined);
    if (res.ok && res.type !== 'opaque') {
      await cache.put(req, res.clone());
      // données : une seule version par fichier (data/x.json?v=… remplace la précédente)
      if (cacheName === DATA) { const u = new URL(req.url); for (const k of await cache.keys()) { const o = new URL(k.url); if (o.pathname === u.pathname && o.search !== u.search) await cache.delete(k); } }
      trim();
    }
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: req.mode === 'navigate' })) || (await caches.match('index.html')) || Response.error();
  }
}
async function staleWhileRevalidate(req, cacheName, max = 0) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const net = fetch(req).then(async res => {
    if (res.ok && res.type !== 'opaque') {   // réponse opaque : jamais gardée (≈ 7 Mo chacune dans le quota de Chrome)
      await cache.put(req, res.clone());
      // fichier du site à empreinte (app.js?v=…) : les versions précédentes du même fichier ne servent plus
      const u = new URL(req.url);
      if (cacheName === SHELL && u.searchParams.has('v')) for (const k of await cache.keys()) { const o = new URL(k.url); if (o.pathname === u.pathname && o.search !== u.search) await cache.delete(k); }
      if (max) await cap(cacheName, max);
      trim();
    }
    return res;
  }).catch(() => hit);
  return hit || net;
}

// tranche de l'API : servie du cache tant qu'elle est fraîche ; ensuite relue, et l'ancienne sert si le réseau manque
async function apiSlice(req, ttl) {
  const cache = await caches.open(API), hit = await cache.match(req);
  const at = hit ? +hit.headers.get('x-sw-at') || 0 : 0;
  if (hit && Date.now() - at < ttl) return hit;
  try {
    const res = await fetch(req);
    if (res.ok && res.type !== 'opaque') {
      const body = await res.clone().blob(), headers = new Headers(res.headers); headers.set('x-sw-at', String(Date.now()));
      await cache.put(req, new Response(body, { status: res.status, statusText: res.statusText, headers }));
      await cap(API, API_MAX); trim();
    }
    return res;
  } catch (err) { if (hit) return hit; throw err; }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'api.dropamine.app') { const ttl = API_TTL[url.pathname]; if (ttl) e.respondWith(apiSlice(req, ttl)); return; }   // le reste : en direct
  if (url.hostname.endsWith('battle.net')) return;            // en direct
  // icônes et portraits : sans CORS (balises img), laissés au navigateur ; en CORS (cartes à partager), 150 gardés au plus
  if (url.hostname === 'render.worldofwarcraft.com') { if (req.mode === 'cors') e.respondWith(staleWhileRevalidate(req, IMG, IMG_MAX)); return; }
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate' || url.pathname.startsWith('/data/')) { e.respondWith(networkFirst(req, req.mode === 'navigate' ? SHELL : DATA)); return; }
  e.respondWith(staleWhileRevalidate(req, SHELL));
});

// notifications push (sorties de la chasse en groupe)
self.addEventListener('push', e => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch { m = { title: 'Dropamine', body: e.data?.text() }; }
  // toujours afficher (Chrome l'exige pour chaque push) ; le même « tag » remplace l'alerte précédente de la même sortie
  e.waitUntil(self.registration.showNotification(m.title || 'Dropamine', { body: m.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: m.tag, renotify: !!m.tag, data: { url: m.url || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(x => new URL(x.url).origin === location.origin);
    return c ? c.navigate(url).then(x => (x || c).focus()) : self.clients.openWindow(url);
  }));
});
