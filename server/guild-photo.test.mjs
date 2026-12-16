// Photo de guilde (14/12) : file, deux visiteurs, portrait en échec, retirés exclus, limites, réglage coupé
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applySettings } from './lib.mjs';
import { bucketOf } from './ratelimit.mjs';
import { makeScheduler } from './scheduler.mjs';
import { AUTO, makeGuildPhotos, PHOTO } from './guild-photo.mjs';
import { guildTop, refreshGuilds } from './hs-index.mjs';
import { computeScores } from './hs-stats.mjs';
import { crawlPlayer } from './crawl-lib.mjs';
import { needsMedia, openCrawlDb, saveChar, setMedia, startCrawl } from './crawl.mjs';
import { hsRoutes } from './hs-routes.mjs';

const G = 'eu/guilde', H = 3600e3, jourDe = t => Math.floor(t / 864e5), jour = () => Math.floor(Date.now() / 864e5);
function monde({ max } = {}) {
  const W = { t: Date.parse('2026-12-14T15:00:00Z'), on: true, queue: true, halt: false, lus: [], casse: new Set() }, now = () => W.t;
  W.sched = makeScheduler({ now, ...(max ? { max: { p1: max, p2: 10, p3: 10 } } : {}) });
  W.ph = makeGuildPhotos({ sched: W.sched, isOn: () => W.on, queueOn: () => W.queue, halted: () => W.halt, eta: k => W.sched.eta(k, 1), now, read: async k => { W.pendant?.(k); W.lus.push(k); if (W.casse.has(k)) throw new Error('500'); } });
  W.tour = async () => { const j = W.sched.next(); if (!j) return null; assert.equal(j.kind, 'photo'); W.sched.done(j.key, await W.ph.run(j.data)); return j; };
  return W;
}

test('file : une tâche par guilde, en cours, finie ; deux visiteurs = la même tâche, comptée une fois', async () => {
  const W = monde(); assert.deepEqual(W.ph.status(G), { state: 'idle' });
  const a = W.ph.ask(G, '1.1.1.1', ['eu/a-x', 'eu/b-x']); assert.deepEqual(a, { state: 'queued', pos: 1, eta: 1 });
  assert.equal(W.ph.ask(G, '2.2.2.2', ['eu/a-x']).state, 'queued'); assert.equal(W.sched.sizes().p1, 1);
  const vus = []; W.pendant = () => vus.push(W.ph.status(G)); await W.tour();
  assert.deepEqual(vus, [{ state: 'running', done: 0, total: 2 }, { state: 'running', done: 1, total: 2 }]); assert.deepEqual(W.lus, ['eu/a-x', 'eu/b-x']);
  assert.deepEqual(W.ph.status(G), { state: 'done', at: '2026-12-14T15:00:00.000Z', nextAt: '2026-12-14T21:00:00.000Z' });
  W.t += 5 * H; assert.equal(W.ph.ask(G, '1.1.1.1', ['eu/c-x']).state, 'done', 'pas de nouvelle lecture avant 6 h'); assert.equal(W.sched.sizes().p1, 0);
  W.t += H; assert.equal(W.ph.status(G).state, 'idle'); assert.equal(W.ph.ask(G, '1.1.1.1', ['eu/c-x']).state, 'queued');
});
test('aucun portrait manquant : fini tout de suite, sans file ni décompte', () => {
  const W = monde(); for (let i = 0; i < 30; i++) assert.equal(W.ph.ask('eu/g' + i, '1.1.1.1', []).state, 'done'); assert.equal(W.sched.sizes().p1, 0); assert.equal(W.ph.ask(G, '1.1.1.1', ['eu/a-x']).state, 'queued');
});
test('un portrait en échec n’arrête pas les autres ; trois d’affilée ou Blizzard en pause : arrêt, et nouvel essai permis après 10 min', async () => {
  const k = Array.from({ length: 8 }, (_, i) => `eu/p${i}-x`);
  let W = monde(); W.casse = new Set([k[0], k[2], k[3], k[7]]); W.ph.ask(G, 'a', k); await W.tour(); assert.equal(W.lus.length, 8); assert.equal(W.ph.status(G).nextAt, '2026-12-14T15:10:00.000Z');
  W = monde(); W.casse = new Set(k.slice(2)); W.ph.ask(G, 'a', k); await W.tour(); assert.equal(W.lus.length, 5);
  W = monde(); W.pendant = () => { W.halt = true; }; W.ph.ask(G, 'a', k); await W.tour(); assert.equal(W.lus.length, 1); W.halt = false; W.t += 10 * 60e3; assert.equal(W.ph.ask(G, 'a', k).state, 'queued');
});
test('limites : 10 guildes par adresse et par jour, 25 portraits, file pleine ou en pause (pas comptées)', () => {
  const W = monde(); for (let i = 0; i < PHOTO.IP_DAY; i++) assert.equal(W.ph.ask('eu/g' + i, 'a', ['eu/a-x']).state, 'queued');
  assert.deepEqual(W.ph.ask(G, 'a', ['eu/a-x']), { state: 'busy', retryAfter: 9 * 3600 }); assert.equal(W.ph.ask('eu/g3', 'a', ['eu/a-x']).state, 'queued', 'guilde déjà en file : toujours suivie');
  assert.equal(W.ph.ask(G, 'b', Array(40).fill('eu/a-x')).state, 'queued'); W.sched.purge('p1'); W.t += 9 * H; assert.equal(W.ph.ask('eu/g99', 'a', ['eu/a-x']).state, 'queued', 'nouveau jour');
  const P = monde({ max: 1 }); P.ph.ask(G, 'a', ['eu/a-x']); for (let i = 0; i < 12; i++) assert.equal(P.ph.ask('eu/h' + i, 'b', ['eu/a-x']).state, 'full');
  P.sched.purge('p1'); P.sched.pause('p1'); assert.equal(P.ph.ask(G, 'b', ['eu/a-x']).state, 'unavailable'); P.sched.resume('p1'); assert.equal(P.ph.ask(G, 'b', ['eu/a-x']).state, 'queued');
  assert.deepEqual(bucketOf('/hs/guildphoto', 'POST'), { bucket: 'h', max: 60 }); assert.equal(bucketOf('/hs/guildphoto', 'GET').bucket, 'h');
});
test('coupé (guildPhoto 0), file unique éteinte ou Blizzard en pause : indisponible ; coupé pendant l’attente : aucun appel', async () => {
  const W = monde(); W.ph.ask(G, 'a', ['eu/a-x']); W.on = false; assert.equal(W.ph.status(G).state, 'unavailable'); await W.tour(); assert.deepEqual(W.lus, []); assert.equal(W.ph.ask('eu/b', 'a', ['eu/a-x']).state, 'unavailable');
  W.on = true; W.queue = false; assert.equal(W.ph.ask('eu/b', 'a', ['eu/a-x']).state, 'unavailable'); W.queue = true; W.halt = true; assert.equal(W.ph.ask('eu/b', 'a', ['eu/a-x']).state, 'unavailable');
  assert.equal(applySettings({}, { guildPhoto: 0 }).registry.guildPhoto, 0); assert.equal(applySettings({}, { guildPhoto: 2 }).error, 'guildPhoto');
});

function auto({ calls = 100, ip = 3, used = null } = {}) {
  const W = { t: Date.parse('2026-12-14T15:00:00Z'), on: true, halt: false, conf: { calls, ip }, lus: [], casse: new Set(), gardes: [], attend: null }, now = () => W.t;
  W.sched = makeScheduler({ now });
  W.ph = makeGuildPhotos({ sched: W.sched, isOn: () => W.on, queueOn: () => true, halted: () => false, autoHalted: () => W.halt, eta: () => 1, now, read: async k => { W.lus.push('clic ' + k); }, wait: () => new Promise(r => setTimeout(r, 1)),
    readAuto: async k => { W.lus.push(k); await W.attend; if (W.casse.has(k)) throw new Error('500'); }, autoConf: () => W.conf, autoUsed: used, saveAuto: u => W.gardes.push(u) });
  W.fini = async (g = G) => { for (let i = 0; i < 2000 && ['queued', 'running'].includes(W.ph.status(g).state); i++) await new Promise(r => setTimeout(r, 1)); return W.ph.status(g); };
  return W;
}
const cles = (n, p = 'k') => Array.from({ length: n }, (_, i) => `eu/${p}${i}-x`), tic = (ms = 15) => new Promise(r => setTimeout(r, ms));
test('automatique : après les joueurs, même en cours de route ; un clic fait passer la guilde devant', async () => {
  const W = auto(); W.sched.add('eu/joueur-x', 'p1', { kind: 'refresh', owner: 'z' });
  assert.deepEqual(W.ph.askAuto(G, 'a', cles(9)), { state: 'queued', pos: 1, eta: 20 }); assert.equal(W.ph.askAuto(G, 'b', cles(9)).state, 'queued', 'deux visiteurs : la même demande'); await tic(); assert.deepEqual(W.lus, [], 'un joueur attend : rien ne part');
  let libre; W.attend = new Promise(r => { libre = r; }); W.sched.done(W.sched.next().key); await tic(); assert.equal(W.lus.length, AUTO.PAR); assert.equal(W.ph.status(G).state, 'running');
  W.sched.add('eu/autre-x', 'p1', { kind: 'refresh', owner: 'z' }); libre(); W.attend = null; await tic(); assert.equal(W.lus.length, AUTO.PAR, 'un joueur arrive : la photo attend'); assert.equal(W.ph.status(G).done, AUTO.PAR);
  assert.equal(W.ph.askAuto('eu/deux', 'a', cles(2, 'd')).state, 'queued'); const c = W.ph.ask('eu/deux', 'a', cles(2, 'd')); assert.equal(c.state, 'queued'); assert.equal(W.sched.clsOf('photo:eu/deux'), 'p1', 'clic : en p1');
  for (let j; (j = W.sched.next());) { if (j.kind === 'photo') await W.ph.run(j.data); W.sched.done(j.key); }
  assert.equal((await W.fini()).state, 'done'); assert.equal(W.lus.filter(x => x === 'eu/d0-x').length, 0, 'pas lue deux fois'); assert.ok(W.lus.includes('clic eu/d0-x')); assert.equal(W.lus.length, 11); assert.equal(W.ph.autoState().calls, 9);
});
test('automatique : droits à part, par adresse et pour tous, gardés au redémarrage', async () => {
  let W = auto({ calls: 10, ip: 3 }); for (let i = 0; i < 3; i++) { W.ph.askAuto('eu/g' + i, 'a', cles(1, 'g' + i)); await W.fini('eu/g' + i); }
  assert.deepEqual(W.ph.askAuto('eu/g9', 'a', cles(1)), { state: 'limit', why: 'address', retryAfter: 9 * 3600 });
  for (let i = 0; i < PHOTO.IP_DAY; i++) assert.equal(W.ph.ask('eu/c' + i, 'a', cles(1)).state, 'queued', 'les clics gardent tous leurs droits'); W.sched.purge('p1');
  W.ph.askAuto(G, 'b', cles(20)); const f = await W.fini(); assert.equal(f.state, 'done'); assert.equal(f.nextAt, '2026-12-14T15:10:00.000Z', 'plafond atteint en route : arrêt net'); assert.equal(W.lus.length, 10);
  assert.deepEqual(W.ph.askAuto('eu/g8', 'c', cles(1)), { state: 'limit', why: 'day', retryAfter: 9 * 3600 }); assert.deepEqual(W.gardes.at(-1), { day: jourDe(W.t), n: 10 }); assert.equal(W.ph.ask('eu/clic', 'c', cles(1)).state, 'queued', 'un clic passe toujours');
  const R = auto({ calls: 10, used: W.gardes.at(-1) }); assert.equal(R.ph.askAuto(G, 'a', cles(1)).why, 'day', 'redémarrage'); R.t += 9 * H; assert.equal(R.ph.askAuto(G, 'a', cles(1)).state, 'queued', 'nouveau jour');
  W = auto({ calls: 0 }); assert.equal(W.ph.askAuto(G, 'a', cles(1)).state, 'limit', '0 : coupée'); assert.equal(W.ph.askAuto(G, 'a', []).state, 'done');
  W = auto({ ip: 999 }); W.sched.add('eu/j-x', 'p1', {}); for (let i = 0; i < AUTO.MAX; i++) W.ph.askAuto('eu/q' + i, 'a', cles(1)); assert.deepEqual(W.ph.askAuto('eu/trop', 'a', cles(1)), { state: 'limit', why: 'queue', retryAfter: 60 }); assert.equal(W.ph.autoState().queued, AUTO.MAX); W.on = false; await tic();
});
test('automatique : Blizzard en pause ou échecs : réponse claire, jamais bloquée', async () => {
  let W = auto(); W.halt = true; assert.deepEqual(W.ph.askAuto(G, 'a', cles(3)), { state: 'paused' });
  W = auto(); W.casse = new Set(['eu/k1-x']); W.ph.askAuto(G, 'a', cles(8)); const f = await W.fini(); assert.equal(f.state, 'done'); assert.equal(W.lus.length, 8, 'un échec n’arrête pas les autres');
  W = auto(); let libre; W.attend = new Promise(r => { libre = r; }); W.ph.askAuto(G, 'a', cles(12)); await tic(); W.halt = true; libre(); await W.fini(); assert.equal(W.lus.length, AUTO.PAR, 'pause en route : arrêt'); W.on = false; assert.equal(W.ph.askAuto('eu/z', 'a', cles(1)).state, 'unavailable');
  assert.equal(applySettings({}, { guildPhotoAuto: 0, guildPhotoAutoIp: 30 }).registry.guildPhotoAutoIp, 30); assert.equal(applySettings({}, { guildPhotoAuto: 50001 }).error, 'guildPhotoAuto');
});

const media = k => ({ assets: [{ key: 'main-raw', value: `https://render.worldofwarcraft.com/${k}.png` }] });
function base(n = 40) {
  const db = openCrawlDb(':memory:');
  for (let i = 0; i < n; i++) saveChar(db, { ...crawlPlayer('eu', `p-${i}`, { profile: { name: 'P' + i, level: 10 + i, character_class: { id: 1 }, ruleset: { id: 1 }, guild: { name: 'Guilde', slug: 'guilde' } }, professions: {}, equipment: {}, achStats: { categories: [] }, statistics: null }), key: `eu/p-${i}` }, jour());
  refreshGuilds(db); computeScores(db); return db;
}
test('choix : 25 au plus, ordre du Score global puis du total, retirés et disparus exclus, portraits de 7 jours à relire', () => {
  const db = base(), ordre = guildTop(db, G).map(x => x.key); assert.equal(ordre.length, 25); assert.equal(guildTop(db, 'eu/inconnue'), null);
  const score = db.prepare("SELECT key FROM sk WHERE skill = 'score' AND rs = 1 ORDER BY v DESC LIMIT 1").get(); if (score) assert.equal(ordre[0], score.key);
  db.prepare("UPDATE sk SET v = 999 WHERE skill = 'score' AND key = 'eu/p-0'").run(); assert.equal(guildTop(db, G)[0].key, score ? 'eu/p-0' : ordre[0]);
  const t = guildTop(db, G, [ordre[0], ordre[1]]).map(x => x.key); assert.ok(!t.includes(ordre[0]) && !t.includes(ordre[1])); assert.equal(t.length, 25, 'remplacés par les suivants');
  db.prepare('UPDATE chars SET gone = 1 WHERE key = ?').run(ordre[2]); assert.ok(!guildTop(db, G).some(x => x.key === ordre[2]));
  for (const [age, manque] of [[0, false], [6, false], [7, true]]) { setMedia(db, ordre[3], media('z'), jour() - age); const x = guildTop(db, G).find(y => y.key === ordre[3]); assert.deepEqual([x.missing, needsMedia({ mediaAt: jour() - age }), x.render], [manque, manque, 'https://render.worldofwarcraft.com/z.png']); }
  db.exec('DELETE FROM gagg'); assert.equal(guildTop(db, G).length, 25, 'guilde pas encore agrégée');
});

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const until = async (fn, ms = 30e3) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 100)); } return null; };
test('de bout en bout : vrai relevé, faux Blizzard, route publique', { timeout: 120e3 }, async () => {
  const appels = [], vrai = globalThis.fetch;
  globalThis.fetch = async url => {
    const u = String(url); if (u.includes('/token')) return json({ access_token: 'faux', expires_in: 86400 });
    const m = u.match(/\/character\/([^/?]+)\/character-media/); if (m) { appels.push(m[1]); return m[1] === 'p-3' ? json({}, 500) : m[1] === 'p-4' ? new Response('', { status: 404 }) : json(media(m[1])); }
    if (/\/character\//.test(u)) appels.push('autre:' + u); return new Response('', { status: 404 });
  };
  const settings = { scheduler: 1, crawlRate: 9, relay: 0, directFallback: 0 }, api = startCrawl({ stateDir: mkdtempSync(join(tmpdir(), 'photo-')), clientId: 'id', clientSecret: 'secret', readRaw: async (p, fb) => (p === 'data/settings.json' ? settings : fb), log: { info() {}, warn() {} } });
  try {
    assert.ok(await until(async () => (await api.status())?.boot?.readyAt));
    for (let i = 0; i < 8; i++) saveChar(api.db, { ...crawlPlayer('eu', `p-${i}`, { profile: { name: 'P' + i, level: 50 + i, character_class: { id: 1 }, ruleset: { id: 1 }, guild: { name: 'Guilde', slug: 'guilde' } }, professions: {}, equipment: {}, achStats: { categories: [] }, statistics: null }), key: `eu/p-${i}` }, jour());
    refreshGuilds(api.db); setMedia(api.db, 'eu/p-7', media('connu'));
    let retires = new Set(['eu/p-5']); const crawl = { call: async (fn, ...a) => api[fn](...a) };
    const route = hsRoutes({ getCrawl: () => crawl, cors: {}, validKey: () => true, regions: ['eu', 'us'], hiddenKeys: async () => retires, send: (res, code, body, h) => Object.assign(res, { code, body, h }) });
    const go = async (method, ip = '1.2.3.4', k = G, plus = '') => { const res = {}; assert.equal(await route({ method, headers: {}, socket: { remoteAddress: ip } }, res, new URL('https://api/hs/guildphoto?k=' + encodeURIComponent(k) + plus)), true); return res; };
    const avant = (await go('GET')).body; assert.deepEqual([avant.state, avant.renders, avant.bodies.length, avant.missing], ['idle', ['https://render.worldofwarcraft.com/connu.png'], 1, 6], 'portraits déjà connus, sans rien lancer'); assert.deepEqual(appels.filter(x => x.startsWith('p-')), [], 'GET ne lance rien');
    assert.equal((await go('POST', '1.2.3.4', 'eu/inconnue')).body.state, 'notfound'); assert.equal((await go('POST', '1.2.3.4', 'zz/x')).code, 400);
    const a = await go('POST'), b = await go('POST', '5.6.7.8'); assert.equal(a.h['Cache-Control'], 'no-store'); for (const r of [a, b]) { assert.equal(r.code, 200); assert.ok(['queued', 'running'].includes(r.body.state), JSON.stringify(r.body)); }
    const fin = await until(async () => { const r = await go('GET'); return r.body.state === 'done' ? r.body : null; }); assert.ok(fin, 'fini');
    assert.deepEqual(appels.filter(x => x.startsWith('p-')).sort(), ['p-0', 'p-1', 'p-2', 'p-3', 'p-4', 'p-6'], 'un appel par portrait manquant : ni le connu, ni le retiré');
    assert.equal(fin.renders.length, 5); assert.equal(fin.missing, 1, 'p-3 en échec ; p-4 sans portrait chez Blizzard : pas compté'); assert.equal(fin.bodies.length, 5); assert.ok(fin.bodies.every(b => /^\d+[MF]$/.test(b)), fin.bodies.join()); assert.ok(fin.renders.includes('https://render.worldofwarcraft.com/connu.png')); assert.equal(api.db.prepare('SELECT count(*) n FROM seen').get().n, 0, '`seen` pas touché');
    retires = new Set(['eu/p-5', 'eu/p-7']); assert.equal((await go('GET')).body.renders.length, 4, 'retiré depuis : plus rendu');
    // automatique : une nouvelle guilde, jusqu'au bout ; x/y : 4 personnages, dont un sans image chez Blizzard
    for (const i of [4, 20, 21, 22]) saveChar(api.db, { ...crawlPlayer('eu', `p-${i}`, { profile: { name: 'P' + i, level: 50, character_class: { id: 1 }, ruleset: { id: 1 }, guild: { name: 'Autre', slug: 'autre' } }, professions: {}, equipment: {}, achStats: { categories: [] }, statistics: null }), key: `eu/p-${i}` }, jour());
    refreshGuilds(api.db); api.db.prepare("UPDATE chars SET data = json_remove(unz(data), '$.mediaAt') WHERE key = 'eu/p-4'").run();
    const A = 'eu/autre', un = await go('POST', '9.9.9.9', A, '&auto=1'); assert.equal(un.code, 200); assert.deepEqual([un.body.state, un.body.known, un.body.expected, un.body.renders], ['queued', 0, 4, []]);
    const bout = await until(async () => { const r = await go('GET', '9.9.9.9', A); return r.body.state === 'done' ? r.body : null; }); assert.deepEqual([bout.known, bout.expected, bout.missing], [3, 3, 0], 'sans image chez Blizzard : sorti du nombre attendu');
    assert.equal((await go('POST', '9.9.9.9', A, '&auto=1')).body.state, 'done'); const etat = (await api.status()).photoAuto; assert.deepEqual([etat.calls, etat.max, etat.queued], [4, AUTO.CALLS_DAY, 0]); assert.equal((await go('POST', '9.9.9.9', 'eu/inconnue', '&auto=1')).body.state, 'notfound');
    assert.deepEqual(JSON.parse(api.db.prepare("SELECT v FROM meta WHERE k = 'photoAuto'").get().v).n, 4);
    settings.guildPhotoAuto = 2; await api.reloadSettings(); assert.equal((await api.status()).photoAuto.max, 2);
    settings.guildPhoto = 0; await api.reloadSettings(); assert.equal((await go('POST')).code, 503); assert.deepEqual((await go('GET')).body, { state: 'unavailable' });
  } finally { api.stop(); globalThis.fetch = vrai; }
});
test('GET : gardé 5 min, sans jamais mettre en file ; retrait et fin de photo appliqués tout de suite', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-14T15:00:00Z') });
  const pers = i => ({ key: 'eu/p-' + i, render: i < 3 ? 'r' + i : null, body: '1M', missing: i > 0 }), lu = []; let etat = { state: 'idle' }, retires = new Set(), attente = null, muet = false;
  const call = async (fn, k, h) => { if (fn === 'guildPhotoStatus') { if (muet) throw new Error('muet'); return etat; } assert.equal(fn, 'guildTop', 'GET ne met jamais en file'); lu.push(k); await attente; return k === 'eu/inconnue' ? null : [0, 1, 2, 3, 4].map(pers).filter(x => !h.includes(x.key)); };
  const route = hsRoutes({ getCrawl: () => ({ call }), cors: {}, validKey: () => true, regions: ['eu'], hiddenKeys: async () => retires, send: (r, code, body, h) => Object.assign(r, { code, body, h }) });
  const get = async (k = G) => { const res = {}; await route({ method: 'GET', headers: {} }, res, new URL('https://api/hs/guildphoto?k=' + k)); return res; };
  for (const s of [{ state: 'idle' }, { state: 'queued', pos: 2, eta: 9 }, { state: 'running', done: 1, total: 4 }]) { etat = s; assert.deepEqual((await get()).body, { ...s, renders: ['r0', 'r1', 'r2'], bodies: ['1M', '1M', '1M'], missing: 2, known: 3, expected: 5, set: 'top:score', reason: 'auto' }); }
  assert.equal(lu.length, 1, 'une seule lecture pour trois visites'); t.mock.timers.tick(3100); await get(); assert.equal(lu.length, 2, 'en cours : relu toutes les 3 s'); lu.length = 1; etat = { state: 'idle' }; assert.equal((await get()).h['Cache-Control'], 'no-store');
  retires = new Set(['eu/p-1']); assert.deepEqual((await get()).body.renders, ['r0', 'r2'], 'retiré : tout de suite'); assert.equal(lu.length, 2); await get(); assert.equal(lu.length, 2);
  etat = { state: 'done', at: new Date().toISOString(), nextAt: 'x' }; t.mock.timers.tick(1000); await get(); assert.equal(lu.length, 3, 'photo finie depuis : relu'); await get(); assert.equal(lu.length, 3);
  t.mock.timers.tick(5 * 60e3); await get(); assert.equal(lu.length, 4, '5 min passées');
  let libre; attente = new Promise(r => { libre = r; }); t.mock.timers.tick(5 * 60e3); const a = get(), b = get(); await new Promise(r => setImmediate(r)); retires = new Set(['eu/p-1', 'eu/p-2']); const c = get(); await new Promise(r => setImmediate(r)); libre(); attente = null;
  await Promise.all([a, b]); assert.equal(lu.length, 5, 'deux visites ensemble : une lecture'); assert.deepEqual((await c).body.renders, ['r0'], 'retiré pendant la lecture : pas rendu');
  assert.deepEqual((await get('eu/inconnue')).body, { ...etat, renders: [], bodies: [], missing: 0, known: 0, expected: 0, set: 'top:score', reason: 'nodata' });
  muet = true; const m = await get(); assert.deepEqual([m.code, m.body.state, m.body.renders.length], [200, 'idle', 1], 'relevé muet : portraits rendus');
  muet = false; etat = { state: 'unavailable' }; assert.deepEqual([(await get()).code, (await get()).body], [503, { state: 'unavailable' }]);
});
test('liste des retraits inconnue : rien n’est rendu', async () => {
  const res = {}, route = hsRoutes({ getCrawl: () => ({ call: async () => assert.fail('aucune lecture') }), cors: {}, validKey: () => true, regions: ['eu'], hiddenKeys: async () => null, send: (r, code, body) => Object.assign(r, { code, body }) });
  await route({ method: 'POST', headers: {} }, res, new URL('https://api/hs/guildphoto?k=eu/guilde')); assert.deepEqual([res.code, res.body], [503, { state: 'unavailable' }]);
});

// 15/12 (photo « Top 20 by <stat> », contrat avec DEV SITE) : set=top:<stat> ; set et reason dans la réponse ; inconnu → top:score
test('set=top:<stat> : ordre par la compétence, set et reason rendus, pas de découverte automatique hors score', async () => {
  const db = base(), parNiveau = guildTop(db, G, [], 25, undefined, 'total').map(x => x.key);
  db.prepare("UPDATE sk SET v = 99999 WHERE skill = 'total' AND key = ?").run(parNiveau.at(-1));
  assert.equal(guildTop(db, G, [], 25, undefined, 'total')[0].key, parNiveau.at(-1), 'ordre de la compétence demandée');
  const vus = [], call = async (fn, k, h, stat) => { vus.push([fn, stat]); if (fn === 'guildPhotoStatus') return { state: 'idle' }; if (fn === 'guildPhotoAuto') return { state: 'queued' };
    return [{ key: 'eu/a', render: 'r', body: '1M', missing: false }, { key: 'eu/b', render: null, body: '1M', missing: true }]; };
  const route = hsRoutes({ getCrawl: () => ({ call }), cors: {}, validKey: () => true, regions: ['eu'], hiddenKeys: async () => new Set(), send: (r, code, body) => Object.assign(r, { code, body }) });
  const go = async (q, m = 'GET') => { const res = {}; await route({ method: m, headers: {}, socket: {} }, res, new URL('https://api/hs/guildphoto?k=' + G + q)); return res.body; };
  let b = await go('&set=top:hk'); assert.deepEqual([b.set, b.reason, b.known, b.expected], ['top:hk', 'click', 1, 2]); assert.ok(vus.some(([f, s]) => f === 'guildTop' && s === 'hk'));
  b = await go('&set=top:rien%20de%20connu'); assert.equal(b.set, 'top:score'); assert.equal(b.reason, 'auto');
  b = await go('&set=roster:ony'); assert.deepEqual([b.set, b.reason, b.state], ['roster:ony', 'nodata', 'notfound'], 'roster sans journal Warcraft Logs : rien');
  vus.length = 0; b = await go('&set=top:level&auto=1', 'POST'); assert.deepEqual([b.set, b.reason], ['top:level', 'click']); assert.ok(!vus.some(([f]) => f === 'guildPhotoAuto'), 'pas de découverte auto hors score');
});

test('set=roster:<raid> | kill:<id> (16/12) : seuls les joueurs du journal Warcraft Logs, jusqu à 40, sans découverte automatique', async () => {
  const db = base(), tous = guildTop(db, G).map(x => x.key), nfs = tous.slice(0, 3).map(k => db.prepare('SELECT nf FROM chars WHERE key = ?').get(k).nf);
  assert.deepEqual(guildTop(db, G, [], 40, undefined, 'score', [nfs[1], nfs[0], 'inconnu']).map(x => x.key).sort(), tous.slice(0, 2).sort());
  assert.equal(guildTop(db, G, [], 40, undefined, 'score', []), null);
  const vus = [], logs = { view: () => null, roster: (k, set) => (assert.equal(k, G), set === 'kill:abc-3' ? nfs : set === 'roster:hyjal' ? nfs.slice(0, 2) : null) };
  const call = async (fn, k, h, stat, only) => { vus.push([fn, only]); if (fn === 'guildPhotoStatus') return { state: 'idle' }; if (fn === 'guildPhotoAuto') assert.fail('pas de découverte auto');
    return guildTop(db, k, h, only ? 40 : 25, undefined, stat, only); };
  const route = hsRoutes({ getCrawl: () => ({ call }), guildLogs: logs, cors: {}, validKey: () => true, regions: ['eu'], hiddenKeys: async () => new Set(), send: (r, code, body) => Object.assign(r, { code, body }) });
  const go = async (q, m = 'GET') => { const res = {}; await route({ method: m, headers: {}, socket: {} }, res, new URL('https://api/hs/guildphoto?k=' + G + q)); return res; };
  let r = await go('&set=kill:abc-3'); assert.equal(r.code, 200); assert.equal(r.body.set, 'kill:abc-3'); assert.equal(r.body.renders.length + r.body.missing, 3);
  assert.deepEqual(vus.find(([f]) => f === 'guildTop')[1], nfs);
  r = await go('&set=roster:hyjal&auto=1', 'POST'); assert.equal(r.body.set, 'roster:hyjal'); assert.equal(r.body.reason === 'auto', false);
  r = await go('&set=roster:ony'); assert.deepEqual([r.code, r.body.reason], [200, 'nodata']);
});

test('GET /hs/guildlogs (16/12) : journal du suivi, clé vérifiée, guilde inconnue → raids vide', async () => {
  const j = { raids: [{ id: 'hyjal', name: 'Hyjal Summit', size: 25, done: 1, of: 5, kills: [] }] };
  const route = hsRoutes({ getCrawl: () => null, guildLogs: { view: k => (k === G ? j : null), roster: () => null }, cors: {}, validKey: () => true, regions: ['eu'], send: (r, code, body) => Object.assign(r, { code, body }) });
  const go = async k => { const res = {}; await route({ method: 'GET', headers: {}, socket: {} }, res, new URL('https://api/hs/guildlogs?k=' + encodeURIComponent(k))); return res; };
  assert.deepEqual((await go(G)).body, j); assert.deepEqual((await go('eu/autre')).body, { raids: [] }); assert.equal((await go('xx/<>')).code, 400);
});
