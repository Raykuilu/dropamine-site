// Dropamine : application installable. Démarrage rapide, et une version en cache si le site ou l'API a un problème.
// - pages et données (data/*.json) : réseau d'abord, relu sans le cache HTTP (une mise en ligne est vue tout de suite) ; si le
//   réseau échoue ou met plus de 3 s : la dernière copie (la réponse du réseau, si elle arrive ensuite, remplace la copie) ;
//   une seule version gardée par fichier de données (data/x.json?v=… remplace la précédente), 40 fichiers au plus ;
// - fichiers du site (css, js, polices, images) : cache d'abord, rafraîchi en arrière-plan (stale-while-revalidate) ;
// - lectures publiques de l'API : tranches à rafraîchissement espacé (API_TTL, validé par le user) ; toutes les autres lectures
//   publiques : la dernière réponse réussie par adresse (sans le paramètre anti-cache nc=), servie si l'API échoue ou met plus de
//   3 s ; jamais le compte (/me…, /hs/me-dash), ni une requête avec cookie, ni une écriture, ni Battle.net ;
// - 16/12 (page Raids restée 14 h sur une vieille copie, sur le téléphone du user) : les données « en direct » (/hs/raids, /hs/status,
//   /hs/dps, /hs/noel, /me/*) ne passent plus par ici ; pour les autres lectures, aucune copie de plus de 10 min (API_AGE) n'est
//   servie à la place d'une réponse lente, ni sans relire le réseau. Réseau coupé ou API en erreur : la dernière copie sert
//   encore, marquée « X-Dropamine-Cache » (mode hors ligne), jusqu'à la prochaine lecture réussie ;
// - une réponse servie faute de réseau porte « X-Dropamine-Cache: <date ISO de la copie> » : la page peut écrire « données du hh:mm ».
// Taille (02/12, 200 Mo vus sur un téléphone) : les portraits et icônes de Blizzard chargés sans CORS sont des réponses « opaques »,
// que Chrome compte environ 7 Mo chacune dans le quota, quelle que soit leur vraie taille : elles ne sont plus gardées (le cache
// HTTP du navigateur s'en charge). Images lues en CORS (cartes à partager) : 150 au plus. Réponses de l'API : 120 au plus.
// Budget total : 20 Mo (navigator.storage.estimate) ; au-delà, les plus anciennes entrées partent (images, puis API, puis données).
// Versions (15/12) : BUILD est écrit par scripts/build.mjs (empreinte de app.js, share.js, style.css et de ce fichier) : il ne
// change qu'avec le site, pas à chaque relevé horaire. Le cache des fichiers du site porte BUILD ; à l'activation, tout cache d'une
// autre version est supprimé (données et API changent seulement avec SCHEMA). skipWaiting + clients.claim : jamais bloqué sur une
// vieille version ; la nouvelle sert au chargement suivant. Tout défaut ici retombe sur le réseau seul.
const SCHEMA = 'v7';   // v7 (15/12) : copie servie après 3 s ; v6 : cache plafonné (20 Mo) ; v5 : aucun ancien app.js ; v4 : tranches de l'API
const BUILD = 'dev';   // remplacé à la publication
const ASSETS = [];     // app.js?v=…, share.js?v=…, style.css?v=… de cette version : mis en cache dès l'installation
const VERSION = `${SCHEMA}-${BUILD}`;
const SHELL = `shell-${VERSION}`, DATA = `data-${SCHEMA}`, IMG = `img-${SCHEMA}`, API = `api-${SCHEMA}`;
const SLOW = 3e3;   // au-delà : la copie en cache
// fréquence de rafraîchissement par type de données (validée par le user : classements toutes les 3 h, Codex une fois par jour,
// fiches et guildes à l'heure)
const H = 36e5;
const API_TTL = { '/hs/rank': 3 * H, '/hs/guilds': 3 * H, '/hs/pending': 3 * H, '/hs/codex': 24 * H, '/hs/rsinfo': 24 * H, '/hs/marks': 3 * H,
  '/hs/guild': H, '/hs/char': H };
const API_AGE = 10 * 60e3;   // 16/12 : jamais une copie de plus de 10 min sans nouvelle lecture réussie (plafonne API_TTL)
// jamais en cache : compte et données personnelles, écritures, santé du serveur, recherches (une par lettre tapée) ; données en direct
// (16/12) : raids, état du serveur, classement DPS, compteur de Noël
const API_NEVER = /^\/(me\b|hs\/me|hs\/raids|hs\/status|hs\/dps|hs\/noel|hs\/lookup|hs\/search|hs\/refresh|auth|bnet|admin|push|client|runs|hunt|upload|hit|health|stats|shot)/;
const API_MAX = 120, IMG_MAX = 150, DATA_MAX = 40, BUDGET = 20e6;
const PRECACHE = ['./', 'index.html', 'img/logo-64.webp', 'icons/icon-192.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  // fichier par fichier : un échec (réseau coupé) n'empêche pas la nouvelle version de s'installer
  e.waitUntil(caches.open(SHELL).then(c => Promise.allSettled([...PRECACHE, ...ASSETS].map(u => c.add(new Request(new URL(u, location.href), { cache: 'no-cache' })))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![SHELL, DATA, IMG, API].includes(k)).map(k => caches.delete(k))))
    .then(() => trim(true)).catch(() => {}).then(() => self.clients.claim()));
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

// copie gardée : la réponse, plus la date à laquelle elle a été reçue (x-sw-at)
async function keep(cache, key, res) {
  const headers = new Headers(res.headers); headers.set('x-sw-at', String(Date.now()));
  await cache.put(key, new Response(await res.clone().blob(), { status: res.status, statusText: res.statusText, headers }));
}
// copie servie faute de réseau : marquée pour la page (« données du hh:mm »)
async function stale(hit) {
  const headers = new Headers(hit.headers), at = +hit.headers.get('x-sw-at') || Date.parse(hit.headers.get('date') || '') || 0;
  headers.set('X-Dropamine-Cache', at ? new Date(at).toISOString() : 'unknown');
  return new Response(await hit.blob(), { status: hit.status, statusText: hit.statusText, headers });
}
// réseau d'abord ; s'il échoue, ou s'il met plus de SLOW alors qu'une copie existe : la copie (la réponse arrivée ensuite la remplace)
// maxAge : au-delà, la copie ne remplace pas une réponse lente (on attend le réseau) ; elle sert seulement s'il échoue
function raceCopy(e, net, hit, maxAge = 0) {
  if (!hit) return net;
  if (maxAge && Date.now() - (+hit.headers.get('x-sw-at') || 0) >= maxAge) return net.then(res => res.ok || res.status === 404 ? res : stale(hit), () => stale(hit));
  const late = net.then(res => res, () => null);
  e.waitUntil(late);
  let timer;
  const slow = new Promise(r => { timer = setTimeout(() => r(null), SLOW); });
  return Promise.race([late, slow]).then(res => { clearTimeout(timer); return res && (res.ok || res.status === 404) ? res : stale(hit); });
}

async function networkFirst(e, req, cacheName) {
  const cache = await caches.open(cacheName), nav = req.mode === 'navigate';
  // données : la copie d'une autre version du fichier vaut mieux que rien ; page : l'accueil sert pour /?p=… (application d'une page)
  const root = nav && new URL(req.url).pathname === '/';
  const hit = (await cache.match(req, { ignoreSearch: !nav || root })) || (root ? await cache.match('index.html') || await cache.match('./') : null);
  // page : revalidée auprès du serveur (304 si rien n'a changé) au lieu d'une copie HTTP de 10 min
  const net = fetch(req, nav ? { cache: 'no-cache' } : undefined).then(async res => {
    if (res.ok && res.type !== 'opaque') {
      await keep(cache, root ? new Request(new URL('./', location.href).href) : req, res);   // accueil : une seule copie, quelle que soit ?p=…
      // données : une seule version par fichier (data/x.json?v=… remplace la précédente)
      if (cacheName === DATA) { const u = new URL(req.url); for (const k of await cache.keys()) { const o = new URL(k.url); if (o.pathname === u.pathname && o.search !== u.search) await cache.delete(k); } }
      trim();
    }
    return res;
  });
  return raceCopy(e, net, hit);
}
async function staleWhileRevalidate(e, req, cacheName, max = 0) {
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
  });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

// adresse de l'API sans le paramètre anti-cache (nc=…) : une seule copie par lecture
function apiKey(url) { const u = new URL(url); u.searchParams.delete('nc'); return new Request(u.href); }
// lecture publique de l'API : servie du cache tant qu'elle est fraîche (API_TTL) ; sinon relue, et la dernière copie sert
// si l'API échoue ou met plus de SLOW
async function apiRead(e, req, ttl) {
  const cache = await caches.open(API), key = apiKey(req.url), hit = await cache.match(key);
  const at = hit ? +hit.headers.get('x-sw-at') || 0 : 0;
  if (hit && ttl && !new URL(req.url).searchParams.has('nc') && Date.now() - at < Math.min(ttl, API_AGE)) return hit;
  const net = fetch(req).then(async res => {
    if (res.ok && res.type !== 'opaque') { await keep(cache, key, res); await cap(API, API_MAX); trim(); }
    return res;
  });
  return raceCopy(e, net, hit, API_AGE);
}

// tout défaut du service worker retombe sur le réseau seul : jamais une page bloquée par lui
const safe = (req, p) => p.catch(() => fetch(req));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'api.dropamine.app') {
    if (req.credentials === 'include' || API_NEVER.test(url.pathname)) return;   // compte, cookie : en direct
    e.respondWith(safe(req, apiRead(e, req, API_TTL[url.pathname] || 0))); return;
  }
  if (url.hostname.endsWith('battle.net')) return;            // en direct
  // icônes et portraits : sans CORS (balises img), laissés au navigateur ; en CORS (cartes à partager), 150 gardés au plus
  if (url.hostname === 'render.worldofwarcraft.com') { if (req.mode === 'cors') e.respondWith(safe(req, staleWhileRevalidate(e, req, IMG, IMG_MAX))); return; }
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate' || url.pathname.startsWith('/data/')) { e.respondWith(safe(req, networkFirst(e, req, req.mode === 'navigate' ? SHELL : DATA))); return; }
  e.respondWith(safe(req, staleWhileRevalidate(e, req, SHELL)));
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
