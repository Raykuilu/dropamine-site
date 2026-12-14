import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { applyClaim, applyRelease, applySettings, hsChecksum, keepSiteHunt, matchUpload, mergeCollection, mergeRaid, parseHiscoresLine } from './lib.mjs';
import { lineHash, makeUploadLine } from './upload.mjs';
import { CLIENT, makeClientRoute, makeClientStore, newCode, normCode } from './clients.mjs';
import { makeUploadQueue } from './upload-queue.mjs';
import { clientConfig } from './client-config.mjs';
import { bucketOf, createLimiter } from './ratelimit.mjs';

const SITE = 'https://dropamine.app', MIN = 60e3, DAY = 864e5;
const ligne = (o = {}) => { const f = { n: 'Ray', r: 'eu', l: 60, w: '43=300', p: '356=120', d: 300, v: '3.17.0', t: 1000, ...o }, s = Object.entries(f).map(([k, v]) => `${k}=${v}`).join(';'); return `DROP:HS2:${s};c=${hsChecksum(s)}`; };
const perso = (key, name, level = 60) => [key, { key, name, level, region: key.slice(0, 2) }];
function monde({ on = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'client-')), file = join(dir, 'clients.json'), W = { t: Date.parse('2026-12-14T15:00:00Z'), on, sess: null, ip: '1.1.1.1', reg: { characters: [], owners: {}, optout: [] }, upl: {}, commits: [], logs: [], refresh: 0, fail: false,
    chars: { 'bnet:a': new Map([perso('eu/ray-kuilu', 'Ray'), perso('eu/petit-x', 'Petit', 8)]), 'bnet:b': new Map([perso('eu/autre-y', 'Autre')]) } };
  const up = k => async (fn, message) => { if (W.fail) throw new Error('GitHub 500'); const r = fn(W[k]); if (r.changed) { W[k] = r.registry; W.commits.push(message); } return r; };
  const now = () => W.t, log = (...a) => W.logs.push(a), deps = { updateRegistry: up('reg'), updateUploads: up('upl'), log, refreshSite: () => { W.refresh++; } };
  const store = makeClientStore(file, { now }); let queue = makeUploadQueue(join(dir, 'uploads.db'), { now }); W.n = {}; W.set = {};
  const mk = st => makeClientRoute({ noel: { take: (c, p) => W.noel?.(c, p) }, store: st, queue, config: () => clientConfig(W.set), count: k => { W.n[k] = (W.n[k] ?? 0) + 1; }, isOn: () => W.on, session: req => (req.headers.cookie ? W.sess : null), ownerOf: s => 'bnet:' + s.bnetId, charactersOf: o => W.chars[o] ?? new Map(), clientIp: () => W.ip, cors: {}, origins: [SITE], log, now,
    send: (res, status, body, h) => Object.assign(res, { status, body, h }) });
  let route = mk(store);
  const go = async (method, path, { body, token, cookie = false, origin } = {}) => { const res = {}, req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(cookie ? { cookie: 'dsid=x' } : {}), ...(origin ? { origin } : {}) } }); assert.equal(await route(req, res, new URL(path, 'https://api')), true); return res; };
  const A = { bnetId: 'a', battletag: 'Ray#1' }, B = { bnetId: 'b', battletag: 'Autre#2' };
  const site = (path, body, s = A, origin = SITE) => { W.sess = s; return go('POST', path, { body, cookie: true, origin }); };
  const lier = async (s = A, name = 'PC salon') => { const d = (await go('POST', '/client/start', { body: {} })).body; assert.equal((await site('/client/approve', { code: d.code, name }, s)).status, 200); return { ...d, token: (await go('POST', '/client/token', { body: { secret: d.secret } })).body.token }; };
  return { W, A, B, dir, file, store, deps, go, site, lier, get queue() { return queue; }, relance: () => { queue.close(); queue = makeUploadQueue(join(dir, 'uploads.db'), { now }); route = mk(makeClientStore(file, { now })); }, end: () => { queue.close(); rmSync(dir, { recursive: true, force: true }); } };
}
const essai = (nom, fn, opt) => test(nom, async () => { const m = monde(opt); try { await fn(m); } finally { m.end(); } });

essai('éteint : 404 partout, même avec une clé valable ; allumé par le réglage clientOn', async m => {
  const { token } = await m.lier(); m.W.on = false;
  for (const [a, b] of [['POST', 'start'], ['POST', 'approve'], ['GET', 'config'], ['GET', 'list'], ['POST', 'revoke'], ['POST', 'token'], ['POST', 'upload'], ['POST', 'logout']]) assert.equal((await m.go(a, '/client/' + b, { token, body: a === 'POST' ? {} : undefined })).status, 404, b);
  m.W.on = true; assert.equal((await m.go('POST', '/client/autre', { body: {} })).status, 404); assert.equal((await m.go('GET', '/client/start')).status, 405);
  assert.equal(applySettings({}, { clientOn: 1 }).registry.clientOn, 1); assert.ok(applySettings({}, { clientOn: 2 }).error);
});
essai('liaison : en attente, approuvée, clé donnée une seule fois ; code réutilisé refusé', async m => {
  const d = (await m.go('POST', '/client/start', { body: {} })).body;
  assert.match(d.code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/); assert.deepEqual([d.expiresIn, d.every], [600, 3]);
  assert.deepEqual([(await m.go('POST', '/client/token', { body: { secret: d.secret } })).status], [202]);
  assert.equal((await m.site('/client/approve', { code: d.code.toLowerCase().replace('-', ' '), name: '<b>PC</b>' })).status, 200, 'casse et tiret sans importance');
  assert.deepEqual([(await m.site('/client/approve', { code: d.code })).status, (await m.site('/client/approve', { code: d.code }, m.B)).body.error], [404, 'code']);
  const r = await m.go('POST', '/client/token', { body: { secret: d.secret } });
  assert.deepEqual([r.status, r.body.battletag, r.body.token.length], [200, 'Ray#1', 43]);
  assert.equal((await m.go('POST', '/client/token', { body: { secret: d.secret } })).status, 410);
  assert.equal((await m.go('POST', '/client/token', { body: {} })).status, 410);
  m.W.sess = m.A; assert.equal((await m.go('GET', '/client/list', { cookie: true })).body.clients[0].name, 'bPCb');
});
essai('code expiré : 404 sur le site, 410 pour l’appli', async m => {
  const d = (await m.go('POST', '/client/start', { body: {} })).body; m.W.t += CLIENT.CODE_MS;
  assert.equal((await m.site('/client/approve', { code: d.code })).status, 404); assert.equal((await m.go('POST', '/client/token', { body: { secret: d.secret } })).status, 410);
  const e = (await m.go('POST', '/client/start', { body: {} })).body; await m.site('/client/approve', { code: e.code }); m.W.t += CLIENT.CODE_MS;
  assert.equal((await m.go('POST', '/client/token', { body: { secret: e.secret } })).status, 410, 'approuvé mais jamais retiré');
});
essai('approve et revoke : connecté et Origin du site seulement', async m => {
  const d = (await m.go('POST', '/client/start', { body: {} })).body;
  for (const o of [undefined, 'https://evil.example', 'null']) assert.equal((await m.site('/client/approve', { code: d.code }, m.A, o === undefined ? '' : o)).status, 403);
  assert.equal((await m.site('/client/revoke', { id: 'x' }, m.A, 'https://evil.example')).status, 403);
  assert.equal((await m.site('/client/approve', { code: d.code }, null)).status, 401); assert.equal((await m.go('GET', '/client/list')).status, 401);
  assert.equal((await m.go('POST', '/client/token', { body: { secret: d.secret } })).status, 202, 'rien approuvé');
});
essai('clé révoquée, déconnectée, expirée ; seulement par son propriétaire ; après redémarrage aussi', async m => {
  const { token } = await m.lier(), two = await m.lier(m.B); m.W.sess = m.A;
  const id = (await m.go('GET', '/client/list', { cookie: true })).body.clients[0].id;
  assert.equal((await m.site('/client/revoke', { id }, m.B)).status, 404); assert.equal((await m.go('POST', '/client/upload', { token, body: { line: ligne() } })).status, 200);
  assert.equal((await m.site('/client/revoke', { id })).status, 200);
  const no = await m.go('POST', '/client/upload', { token, body: { line: ligne() } }); assert.deepEqual([no.status, no.body.error], [401, 'token']);
  m.relance(); assert.equal((await m.go('POST', '/client/upload', { token, body: { line: ligne() } })).status, 401);
  assert.equal((await m.go('POST', '/client/logout', { token: two.token })).status, 200); assert.equal((await m.go('POST', '/client/logout', { token: two.token })).status, 401);
  const c = await m.lier(); m.W.t += 100 * DAY; await m.go('POST', '/client/upload', { token: c.token, body: { line: ligne({ l: 60, d: 299 }) } });
  m.W.t += 170 * DAY; assert.equal((await m.go('POST', '/client/upload', { token: c.token, body: { line: 'x' } })).status, 400, 'prolongée à l’usage');
  m.W.t += 181 * DAY; assert.equal((await m.go('POST', '/client/upload', { token: c.token, body: { line: ligne() } })).status, 401);
});
test('la clé n’ouvre ni /me ni l’admin : Authorization n’est lu que par clients.mjs, la session que dans le cookie', () => {
  const dir = new URL('./', import.meta.url);
  for (const f of readdirSync(dir).filter(x => x.endsWith('.mjs') && !x.endsWith('.test.mjs') && x !== 'clients.mjs')) assert.ok(!/headers\??\.?(\[')?authorization/i.test(readFileSync(new URL(f, dir), 'utf8')), f);
  const src = readFileSync(new URL('server.mjs', dir), 'utf8'), s = src.slice(src.indexOf('function session(req)'), src.indexOf('function session(req)') + 220);
  assert.ok(s.includes('unseal(parseCookies(req.headers.cookie).dsid)')); assert.ok(!readFileSync(new URL('clients.mjs', dir), 'utf8').includes('sessions.'));
});
essai('une clé ne compte pas comme session sur les routes du site', async m => {
  const { token } = await m.lier(); m.W.sess = m.A;
  assert.equal((await m.go('GET', '/client/list', { token })).status, 401);
  assert.equal((await m.go('POST', '/client/approve', { token, origin: SITE, body: { code: 'ABCD-EFGH' } })).status, 401);
});
essai('personnage d’un autre compte, trop petit, ligne abîmée ou trop longue : 400, rien d’écrit', async m => {
  const { token } = await m.lier(), up = async line => { const r = await m.go('POST', '/client/upload', { token, body: { line } }); return [r.status, r.body.error]; };
  assert.deepEqual(await up(ligne({ n: 'Autre' })), [400, 'not-yours']); assert.deepEqual(await up(ligne({ n: 'Petit', l: 8, w: '43=10' })), [400, 'level']);
  assert.deepEqual(await up(ligne().replace('l=60', 'l=59')), [400, 'checksum']); assert.deepEqual(await up('x'.repeat(CLIENT.LINE_MAX + 1)), [400, 'format']); assert.deepEqual(await up(undefined), [400, 'format']);
  assert.equal(m.queue.waiting().pending, 0); assert.equal(m.W.n.refused, 3, 'ligne illisible (format) non comptée');
});
essai('envoi : gardé sur le disque et répondu sans GitHub ; identique (même à une autre heure) : rien ; 10 min entre deux', async m => {
  const { token } = await m.lier(), up = o => m.go('POST', '/client/upload', { token, body: { line: ligne(o) } }); m.W.fail = true;
  let r = await up(); assert.deepEqual([r.status, r.body], [200, { key: 'eu/ray-kuilu', weapons: 300, count: 1, pending: true, visibleInMin: 60 }]);
  assert.deepEqual([m.W.commits, m.W.refresh, m.queue.waiting().pending], [[], 0, 1]);
  r = await up({ t: 99999 }); assert.deepEqual([r.status, r.body], [200, { key: 'eu/ray-kuilu', same: true }]);
  m.relance(); assert.equal((await up()).body.same, true, 'gardé au redémarrage');
  r = await up({ d: 301 }); assert.deepEqual([r.status, r.body, r.h['Retry-After']], [429, { error: 'rate', retryAfter: 600 }, '600']);
  m.W.t += 10 * MIN; assert.equal((await up({ d: 301 })).status, 200); assert.equal(m.queue.waiting().pending, 1, 'une ligne par personnage'); assert.deepEqual(m.W.n, { received: 2, same: 2 });
});
essai('retiré du site : refusé tout de suite ; réinscrit par le joueur : la même ligne est de nouveau acceptée', async m => {
  const { token } = await m.lier(), up = () => m.go('POST', '/client/upload', { token, body: { line: ligne() } }), k = ['eu/ray-kuilu']; await up();
  await m.queue.guard(k, 'out', async () => ({ done: k }), r => r.done); assert.equal(m.queue.waiting().pending, 0, 'la ligne en attente disparaît');
  const r = await up(); assert.deepEqual([r.status, r.body.error], [400, 'optout']); m.relance(); assert.equal((await up()).body.error, 'optout');
  await m.queue.guard(k, 'claim', async () => ({ done: k }), r => r.done); assert.deepEqual([(await up()).status, m.queue.waiting().pending], [200, 1]);
});
essai('configuration : sans clé, 60 s de cache, valeurs par défaut puis réglages d’admin vérifiés', async m => {
  let r = await m.go('GET', '/client/config'); assert.equal(r.h['Cache-Control'], 'public, max-age=60');
  assert.deepEqual(r.body, { minVersion: '0.1.0', latestVersion: '0.1.0', downloadUrl: 'https://dropamine.app/', uploadEveryMin: 10, pause: false, message: null, visibleInMin: 60 });
  m.W.set = applySettings({}, { clientMin: '0.2.0', clientLatest: '0.3.1', clientUrl: 'https://github.com/Raykuilu/dropamine-site/releases', clientEvery: 30, clientPause: 1, clientMsgFr: 'Pause', clientVisible: 90 }).registry;
  assert.deepEqual((await m.go('GET', '/client/config')).body, { minVersion: '0.2.0', latestVersion: '0.3.1', downloadUrl: 'https://github.com/Raykuilu/dropamine-site/releases', uploadEveryMin: 30, pause: true, message: { fr: 'Pause', en: 'Pause' }, visibleInMin: 90 });
  assert.equal(clientConfig(applySettings(m.W.set, { clientMsgFr: '', clientPause: 0 }).registry).message, null);
  for (const [k, v] of [['clientUrl', 'https://evil.example/x'], ['clientUrl', 'http://dropamine.app/'], ['clientUrl', 'https://dropamine.app@evil.example/'], ['clientUrl', 'https://github.com/Raykuilu/dropamine-site-faux'], ['clientUrl', 'https://github.com/autre/x'], ['clientMin', '1'], ['clientMin', 3], ['clientMsgFr', 'x'.repeat(301)], ['clientMsgEn', '<b>'], ['clientEvery', 5], ['clientFlush', 1]]) assert.equal(applySettings({}, { [k]: v }).error, k, k + ' ' + v);
});
essai('limites : codes par adresse, essais par compte, plus de plafond commun, compteur d’adresse à part', async m => {
  for (let i = 0; i < CLIENT.START_IP; i++) assert.equal((await m.go('POST', '/client/start', { body: {} })).status, 200);
  const r = await m.go('POST', '/client/start', { body: {} }); assert.deepEqual([r.status, r.body.error], [429, 'rate']); m.W.ip = '2.2.2.2'; assert.equal((await m.go('POST', '/client/start', { body: {} })).status, 200);
  for (let i = 0; i < CLIENT.APPROVE_TRIES; i++) assert.equal((await m.site('/client/approve', { code: 'AAAA-AAAA' })).status, 404); assert.equal((await m.site('/client/approve', { code: 'AAAA-AAAA' })).status, 429);
  m.W.t += 10 * MIN; const { token } = await m.lier(); m.W.chars['bnet:a'] = new Map(Array.from({ length: 300 }, (_, i) => perso(`eu/p${i}-x`, `P${i}`)));
  for (let i = 0; i < 300; i++) assert.equal((await m.go('POST', '/client/upload', { token, body: { line: ligne({ n: `P${i}` }) } })).status, 200);
  assert.deepEqual(bucketOf('/client/token', 'POST'), { bucket: 'c', max: 60 }); const L = createLimiter(); for (let i = 0; i < 60; i++) assert.equal(L.hit('a', '/client/token', 'POST').limited, false); assert.equal(L.hit('a', '/client/token', 'POST').limited, true); assert.equal(L.hit('a', '/upload', 'POST').limited, false);
});
essai('rien de secret : ni clé, ni secret, ni code dans le fichier, les journaux ou les réponses suivantes ; 10 PC au plus', async m => {
  const d = await m.lier(); await m.go('POST', '/client/upload', { token: d.token, body: { line: ligne() } });
  const all = readFileSync(m.file, 'utf8') + readFileSync(join(m.dir, 'uploads.db'), 'latin1') + readFileSync(join(m.dir, 'uploads.db-wal'), 'latin1') + JSON.stringify(m.W.logs) + JSON.stringify((await m.go('GET', '/client/list', { cookie: true })).body) + m.W.commits.join();
  for (const x of [d.token, d.secret, d.code]) assert.ok(!all.includes(x)); assert.deepEqual(Object.keys((await m.go('GET', '/client/list', { cookie: true })).body.clients[0]), ['id', 'name', 'createdAt', 'lastAt']);
  for (let i = 0; i < 10; i++) { m.W.t += 10 * MIN; await m.lier(m.A, 'PC ' + i); }
  assert.equal(m.store.list('bnet:a').length, 10); assert.equal((await m.go('POST', '/client/upload', { token: d.token, body: { line: ligne() } })).status, 401, 'le plus ancien est délié');
});
test('fichier des clés ou des lignes abîmé : mis de côté, le serveur démarre ; codes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'client-')), f = join(dir, 'clients.json');
  try { writeFileSync(f, '{oups'); assert.deepEqual(makeClientStore(f).list('x'), []); assert.ok(existsSync(f + '.illisible')); const b = join(dir, 'uploads.db'); writeFileSync(b, 'oups'.repeat(2000)); const q = makeUploadQueue(b); assert.equal(q.waiting().pending, 0); q.close(); assert.ok(existsSync(b + '.illisible')); } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.equal(new Set(Array.from({ length: 200 }, newCode)).size, 200); assert.equal(normCode('abc'), null);
});
// /upload : même résultat, mêmes écritures, mêmes messages que l'ancien code de server.mjs (recopié ici tel quel, avant le 14/12)
test('/upload inchangé : comparé à l’ancien code, y compris retrait annulé, collections et raids additionnés', async () => {
  async function ancien(line, s, d) {
    const p = parseHiscoresLine(line); if (p.error) return [400, { error: p.error }];
    const c = matchUpload(p, s.characters); if (!c) return [400, { error: 'not-yours' }]; if (c.level < 10) return [400, { error: 'level' }];
    await d.updateRegistry(reg => applyClaim(reg, [c.key], 'bnet:a', s.characters), `Hiscores: register ${c.key} (Battle.net)`);
    const entry = { weapons: p.weapons, weaponList: p.weaponList, defense: p.defense, level: p.level, professions: p.professions, version: p.version, at: new Date().toISOString().slice(0, 10),
      ...(p.played ? { played: p.played } : {}), ...(p.lc ? { lc: p.lc } : {}), ...(p.equipped ? { equipped: p.equipped } : {}), ...Object.fromEntries(['collection', 'achievements', 'records', 'hunt', 'pvp', 'raid'].filter(k => p[k]).map(k => [k, p[k]])) };
    await d.updateUploads(u => { const e = keepSiteHunt(entry, u[c.key]), col = mergeCollection(e.collection, u[c.key]?.collection), raid = mergeRaid(e.raid, u[c.key]?.raid); return { registry: { ...u, [c.key]: { ...e, ...(col ? { collection: col } : {}), ...(raid ? { raid } : {}) } }, changed: true }; }, `Hiscores: Dropamine line for ${c.key}`);
    d.log('upload', s.battletag, c.key); d.refreshSite(); return [200, { key: c.key, weapons: p.weapons, count: p.weaponList.length }];
  }
  const a = monde(), b = monde();
  try {
    for (const m of [a, b]) { m.W.reg.optout = ['eu/ray-kuilu']; m.W.upl = { 'eu/ray-kuilu': { huntSite: true, hunt: [1, 2], collection: { x: 1, y: 5, dungeons: [], items: [99] }, level: 3 }, 'eu/autre-y': { level: 9 } }; }
    const s = { characters: a.W.chars['bnet:a'], battletag: 'Ray#1' }, up = makeUploadLine(b.deps);
    for (const l of [ligne(), ligne({ tp: 5000, lc: 'frFR', eq: 'maces2h', ct: '2~5', cl: 'Gnomeregan~1~2', ci: 'a.b' }), ligne(), ligne({ n: 'Autre' }), ligne({ n: 'Petit', l: 8, w: '43=10' }), 'abc', undefined, ligne() + 'x']) {
      const x = await ancien(l, s, a.deps), y = await up(l, { characters: s.characters, owner: 'bnet:a', battletag: s.battletag }); assert.deepEqual([y.error ? 400 : 200, y], x);
    }
    assert.deepEqual(b.W.reg, a.W.reg); assert.deepEqual(b.W.upl, a.W.upl); assert.deepEqual(b.W.commits, a.W.commits); assert.deepEqual(b.W.logs, a.W.logs); assert.equal(b.W.refresh, a.W.refresh); assert.equal(a.W.commits.length, 6); assert.deepEqual(a.W.reg.optout, []);
    assert.deepEqual(a.W.upl['eu/ray-kuilu'].collection.items, [10, 11, 99]); assert.deepEqual([a.W.upl['eu/ray-kuilu'].hunt, a.W.upl['eu/ray-kuilu'].weapons], [[1, 2], 300]);
    assert.notEqual(lineHash(parseHiscoresLine(ligne())), lineHash(parseHiscoresLine(ligne({ d: 1 }))));
  } finally { a.end(); b.end(); }
});
essai('cadeaux de Noël : pris en compte même si la ligne n’a pas d’autre progrès', async m => {
  const { token } = await m.lier(), vus = []; m.W.noel = (c, p) => vus.push([c.key, p.noel]); const up = o => m.go('POST', '/client/upload', { token, body: { line: ligne(o) } });
  assert.equal((await up({ nl: '1~1' })).status, 200); assert.equal((await up({ nl: '2~2' })).body.same, true); assert.deepEqual(vus, [['eu/ray-kuilu', { g: 1, d: 1 }], ['eu/ray-kuilu', { g: 2, d: 2 }]]);
});
