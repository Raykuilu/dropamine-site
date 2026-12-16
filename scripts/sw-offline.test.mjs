// Service worker v7 (15/12, « version cachée en cas de bug ») : la copie en cache sert si le site ou l'API échoue ou met plus de 3 s,
// jamais pour le compte ; versions par publication, anciennes purgées ; skipWaiting + clients.claim. Le service worker tourne ici
// dans une petite imitation du navigateur (caches, fetch, événements), avec un délai de 3 s ramené à 150 ms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stampSw } from './build.mjs';

const SRC = readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://dropamine.app';
const wait = ms => new Promise(r => setTimeout(r, ms));

function caches() {
  const all = new Map();
  const norm = (k, ignoreSearch) => { const u = new URL(typeof k === 'string' ? new URL(k, ORIGIN + '/').href : k.url); if (ignoreSearch) u.search = ''; return u.href; };
  const open = async name => {
    if (!all.has(name)) all.set(name, new Map());
    const m = all.get(name);
    return {
      put: async (k, res) => { m.delete(norm(k)); m.set(norm(k), res.clone()); },
      add: async k => { const res = await globalThis.__fetch(typeof k === 'string' ? new Request(new URL(k, ORIGIN + '/')) : k); if (!res.ok) throw new Error('add'); m.set(norm(k), res); },
      match: async (k, o = {}) => { const want = norm(k, o.ignoreSearch); for (const [u, r] of m) if (norm(u, o.ignoreSearch) === want) return r.clone(); return undefined; },
      keys: async () => [...m.keys()].map(u => new Request(u)),
      delete: async k => m.delete(norm(k)),
    };
  };
  return { all, open, keys: async () => [...all.keys()], delete: async n => all.delete(n),
    match: async k => { for (const n of all.keys()) { const r = await (await open(n)).match(k); if (r) return r; } } };
}

function boot({ src = SRC, slow = 150 } = {}) {
  const listeners = {}, calls = { skip: 0, claim: 0 }, net = { mode: 'up', delay: 0, hits: [] }, clock = { off: 0 };
  class FakeDate extends Date { static now() { return Date.now() + clock.off; } }
  const store = caches();
  const fetch = async (req, init) => {
    const r = req instanceof Request ? req : new Request(req, init); net.hits.push(r.url);
    if (net.mode === 'down') { await wait(5); throw new TypeError('Failed to fetch'); }
    if (net.mode === 'slow') await wait(slow * 4);
    if (net.mode === '500') return new Response('oops', { status: 500 });
    const u = new URL(r.url);
    return new Response(JSON.stringify({ url: u.pathname + u.search, n: net.hits.length }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  globalThis.__fetch = fetch;
  const self = { addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting: async () => { calls.skip++; }, clients: { claim: async () => { calls.claim++; } },
    registration: {}, navigator: { storage: { estimate: async () => ({ usage: 1e6 }) } } };
  const ctx = { self, caches: store, fetch, location: { origin: ORIGIN, href: ORIGIN + '/sw.js' }, URL, Headers, Request, Response, setTimeout, clearTimeout, Promise, console, Date: FakeDate };
  vm.runInNewContext(src.replace('const SLOW = 3e3;', `const SLOW = ${slow};`) + '\nthis.VERSION = VERSION; this.SHELL = SHELL; this.API = API;', ctx);
  // un événement fetch : la réponse donnée au navigateur, ou null si le service worker laisse passer
  const ask = async (url, init = {}) => {
    let p = null; const later = [];
    const request = new Request(new URL(url, ORIGIN + '/'), init);
    const mode = init.navigate ? 'navigate' : request.mode, credentials = init.credentials || 'same-origin';
    const req = new Proxy(request, { get: (t, k) => k === 'mode' ? mode : k === 'credentials' ? credentials : typeof t[k] === 'function' ? t[k].bind(t) : t[k] });
    listeners.fetch({ request: req, respondWith: x => { p = x; }, waitUntil: x => later.push(x) });
    if (!p) return null;
    const res = await p; await Promise.allSettled(later); return res;
  };
  const life = async type => { const l = []; listeners[type]({ waitUntil: x => l.push(x) }); await Promise.all(l); };
  return { ask, life, net, calls, store, ctx, clock };
}

test('service worker v7 : API coupée → la dernière réponse, marquée « X-Dropamine-Cache » (date de la copie)', async () => {
  const w = boot();
  const first = await w.ask('https://api.dropamine.app/hs/live');
  assert.equal(first.status, 200); assert.equal(first.headers.get('X-Dropamine-Cache'), null, 'réponse du réseau : pas de marque');
  w.net.mode = 'down';
  const res = await w.ask('https://api.dropamine.app/hs/live');
  assert.equal(res.status, 200); assert.match(res.headers.get('X-Dropamine-Cache'), /^\d{4}-\d\d-\d\dT\d\d:\d\d/);
  assert.equal((await res.json()).url, '/hs/live');
  w.net.mode = '500'; assert.ok((await w.ask('https://api.dropamine.app/hs/live')).headers.get('X-Dropamine-Cache'), 'erreur 500 : la copie aussi');
});

test('service worker v7 : API lente (plus de 3 s) → la copie, puis la réponse arrivée en retard remplace la copie', async () => {
  const w = boot();
  await w.ask('https://api.dropamine.app/hs/movers?r=eu');
  w.net.mode = 'slow'; const t0 = Date.now();
  const res = await w.ask('https://api.dropamine.app/hs/movers?r=eu');
  assert.ok(res.headers.get('X-Dropamine-Cache'));
  assert.ok(Date.now() - t0 < 150 * 4 + 200);
  w.net.mode = 'down';
  const again = await w.ask('https://api.dropamine.app/hs/movers?r=eu');
  assert.equal((await again.json()).n, 2, 'la réponse lente a été gardée');
  assert.match(SRC, /const SLOW = 3e3;/);
});

test('service worker v7 : rien en cache sans réponse réussie ; sans copie, on attend le réseau', async () => {
  const w = boot(); w.net.mode = 'slow';
  const res = await w.ask('https://api.dropamine.app/hs/wrapped?k=eu/a');
  assert.equal(res.headers.get('X-Dropamine-Cache'), null);
  w.net.mode = 'down';
  await assert.rejects(w.ask('https://api.dropamine.app/hs/live'));
});

test('service worker v7 : paramètre anti-cache nc= ignoré pour la copie ; lecture nc= toujours relue', async () => {
  const w = boot();
  await w.ask('https://api.dropamine.app/hs/char?k=eu%2Fa&ranks=1');
  const n = w.net.hits.length;
  await w.ask('https://api.dropamine.app/hs/char?k=eu%2Fa&ranks=1');
  assert.equal(w.net.hits.length, n, 'fiche fraîche (moins d\'une heure) : servie sans réseau');
  await w.ask('https://api.dropamine.app/hs/char?k=eu%2Fa&ranks=1&nc=123');
  assert.equal(w.net.hits.length, n + 1, 'nc= : relue');
  w.net.mode = 'down';
  const res = await w.ask('https://api.dropamine.app/hs/char?k=eu%2Fa&ranks=1&nc=456');
  assert.ok(res.headers.get('X-Dropamine-Cache'), 'nc= hors ligne : la copie sans nc');
  const keys = (await (await w.store.open(w.ctx.API)).keys()).map(r => r.url);
  assert.ok(keys.every(u => !u.includes('nc=')), keys.join());
});

test('service worker v7 : jamais le compte, les cookies, les écritures, les recherches, Battle.net', async () => {
  const w = boot();
  for (const p of ['/me', '/me/raids', '/hs/me-dash?k=eu/a', '/hs/lookup?n=x', '/hs/search?q=ab', '/runs', '/client/list', '/push/key', '/auth/login', '/health', '/hit'])
    assert.equal(await w.ask('https://api.dropamine.app' + p), null, p);
  assert.equal(await w.ask('https://api.dropamine.app/hs/live', { credentials: 'include' }), null, 'avec cookie');
  assert.equal(await w.ask('https://api.dropamine.app/hs/live', { method: 'POST', body: '{}' }), null, 'écriture');
  assert.equal(await w.ask('https://oauth.battle.net/authorize'), null);
});

test('service worker v7 : site hors ligne → la dernière version de la page (toute adresse /?p=…) et des données', async () => {
  const w = boot();
  await w.ask('/', { navigate: true });
  await w.ask('/data/hiscores.json?v=1');
  w.net.mode = 'down';
  const page = await w.ask('/?p=char&c=eu%2Fa', { navigate: true });
  assert.equal(page.status, 200); assert.ok(page.headers.get('X-Dropamine-Cache'));
  assert.equal((await page.json()).url, '/', 'la page d\'accueil gardée');
  const data = await w.ask('/data/hiscores.json?v=2');
  assert.equal((await data.json()).url, '/data/hiscores.json?v=1', 'autre version du fichier : mieux que rien');
  const shell = (await (await w.store.open(w.ctx.SHELL)).keys()).map(r => r.url);
  assert.equal(shell.filter(u => u.startsWith(ORIGIN + '/?') || u === ORIGIN + '/').length, 1, 'une seule copie de l\'accueil : ' + shell);
});

test('service worker v7 : fichiers du site en cache d\'abord, rafraîchis en arrière-plan ; mise en cache dès l\'installation', async () => {
  const src = stampSw(SRC, { 'app.js': 'aaaa1111', 'share.js': 'bbbb2222', 'style.css': 'cccc3333' });
  const w = boot({ src });
  await w.life('install');
  assert.equal(w.calls.skip, 1, 'skipWaiting');
  assert.ok(w.net.hits.some(u => u.endsWith('/app.js?v=aaaa1111')) && w.net.hits.some(u => u.endsWith('/style.css?v=cccc3333')));
  w.net.mode = 'down';
  const js = await w.ask('/app.js?v=aaaa1111');
  assert.equal(js.status, 200);
  w.net.mode = 'up';
  const n = w.net.hits.length; await w.ask('/style.css?v=cccc3333'); assert.equal(w.net.hits.length, n + 1, 'rafraîchi en arrière-plan');
});

test('service worker v7 : installation possible hors ligne (fichiers manquants ignorés)', async () => {
  const w = boot(); w.net.mode = 'down';
  await w.life('install'); assert.equal(w.calls.skip, 1);
});

test('service worker v7 : à l\'activation, les caches d\'une autre version partent, puis clients.claim', async () => {
  const w = boot({ src: stampSw(SRC, { 'app.js': 'a1', 'share.js': 'b1', 'style.css': 'c1' }) });
  for (const n of ['shell-v6', 'data-v6', 'api-v6', 'img-v6', 'shell-v7-0123456789', w.ctx.API]) await w.store.open(n);
  await w.life('activate');
  const left = await w.store.keys();
  assert.ok(left.includes(w.ctx.API), 'les copies de l\'API de cette version restent');
  assert.deepEqual(left.filter(n => /v6|0123456789/.test(n)), [], left.join());
  assert.equal(w.calls.claim, 1);
});

test('service worker v7 : un défaut du service worker retombe sur le réseau', async () => {
  const w = boot({ src: SRC.replace('async function apiRead(e, req, ttl) {', 'async function apiRead(e, req, ttl) { throw new Error(\'bug\');') });
  const res = await w.ask('https://api.dropamine.app/hs/live');
  assert.equal(res.status, 200);
});

// 16/12 : page Raids restée 14 h sur une vieille copie (téléphone du user)
test('service worker : données en direct jamais servies par lui (raids, état, DPS, Noël, compte)', async () => {
  const w = boot();
  for (const p of ['/hs/raids?r=eu', '/hs/raids/guild?r=eu&g=x', '/hs/status', '/hs/dps?r=eu', '/hs/noel', '/me', '/me/raids', '/me/anything'])
    assert.equal(await w.ask('https://api.dropamine.app' + p), null, p);
  assert.ok(await w.ask('https://api.dropamine.app/hs/rank?r=eu&skill=total'), 'les autres lectures publiques restent gardées');
});

test('service worker : jamais une copie de plus de 10 min servie sans nouvelle lecture réussie', async () => {
  const w = boot();
  // classement (TTL de 3 h) : servi sans réseau seulement pendant 10 min
  await w.ask('https://api.dropamine.app/hs/rank?r=eu&skill=total'); const n = w.net.hits.length;
  w.clock.off = 9 * 60e3; await w.ask('https://api.dropamine.app/hs/rank?r=eu&skill=total');
  assert.equal(w.net.hits.length, n, '9 min : la copie, sans réseau');
  w.clock.off = 11 * 60e3; const r = await w.ask('https://api.dropamine.app/hs/rank?r=eu&skill=total');
  assert.equal(w.net.hits.length, n + 1, '11 min : relue'); assert.equal(r.headers.get('X-Dropamine-Cache'), null);
  // API lente : copie de moins de 10 min servie après 3 s ; plus vieille : on attend la vraie réponse
  w.clock.off = 0; await w.ask('https://api.dropamine.app/hs/movers?r=eu');
  w.net.mode = 'slow';
  w.clock.off = 5 * 60e3; assert.ok((await w.ask('https://api.dropamine.app/hs/movers?r=eu')).headers.get('X-Dropamine-Cache'), '5 min : la copie');
  w.clock.off = 30 * 60e3; const late = await w.ask('https://api.dropamine.app/hs/movers?r=eu');
  assert.equal(late.headers.get('X-Dropamine-Cache'), null, '30 min (la copie a 25 min) : la réponse lente, pas la copie');
  // réseau coupé : la dernière copie reste servie, marquée (mode hors ligne)
  w.net.mode = 'down'; w.clock.off = 5 * 3600e3;
  assert.ok((await w.ask('https://api.dropamine.app/hs/movers?r=eu')).headers.get('X-Dropamine-Cache'), 'hors ligne : la copie, marquée');
  w.net.mode = '500'; assert.ok((await w.ask('https://api.dropamine.app/hs/movers?r=eu')).headers.get('X-Dropamine-Cache'), 'API en erreur : la copie, marquée');
  assert.match(SRC, /const API_AGE = 10 \* 60e3;/);
});

test('service worker v7 : version par publication, inchangée par un relevé de données', () => {
  const h = { 'app.js': '11111111', 'share.js': '22222222', 'style.css': '33333333' };
  const a = stampSw(SRC, h), b = stampSw(a, h), c = stampSw(SRC, { ...h, 'app.js': '44444444' });
  const build = s => /const BUILD = '([^']*)';/.exec(s)[1];
  assert.match(build(a), /^[0-9a-f]{10}$/);
  assert.equal(build(b), build(a), 'refaire la publication sans changement : même version');
  assert.notEqual(build(c), build(a), 'app.js changé : nouvelle version');
  assert.match(a, /const ASSETS = \['app\.js\?v=11111111', 'share\.js\?v=22222222', 'style\.css\?v=33333333'\];/);
  assert.match(SRC, /const BUILD = 'dev';/); assert.match(SRC, /const ASSETS = \[\];/);
});

test('enregistrement : trois lignes dans index.html, jamais en local', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const i = html.indexOf("navigator.serviceWorker.register('/sw.js'"), j = html.indexOf('<script src="app.js');
  assert.ok(i > 0 && i < j, 'avant app.js');
  assert.ok(html.includes("isSecureContext && !/^(localhost|127\\.0\\.0\\.1|\\[::1\\])$/.test(location.hostname)"));
});
