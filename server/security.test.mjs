// 03/12 (revue de sécurité avant le test d'un ami du user) : adresse du client, compteur « coûteux », en-têtes, clé du cache,
// liste d'attente par les index du nom, échappement de la page /w/ et de l'image
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { clientIp, makeClientIp, bucketOf, createLimiter, LIMITS, SECURITY_HEADERS, readBody } from './ratelimit.mjs';
import { Readable } from 'node:stream';
import { hsKey, PENDING_MAX_PAGE } from './hs-routes.mjs';
import { pendingList } from './hs-stats.mjs';
import { sharePage, ogSvg } from './wrapped-og.mjs';

const req = (xff, remote = '10.0.0.5') => ({ headers: xff == null ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: remote } });

// trafic ordinaire : visiteurs sans en-tête, le proxy n'ajoute que leur adresse (cas attendu chez Infomaniak)
const warm = (ip, k, hop = null) => { for (let i = 0; i < k; i++) ip(req(`198.18.${i >> 8}.${i & 255}` + (hop ? ', ' + hop : ''))); };

test('adresse du client : 1re entrée tant que le trafic n’a pas été vu (comme avant), puis la dernière entrée publique', () => {
  const modes = [], ip = makeClientIp({ sample: 50, onMode: m => modes.push(m) });
  assert.equal(ip(req('1.2.3.4, 203.0.113.7')), '1.2.3.4', 'avant 50 requêtes : comme aujourd’hui');
  warm(ip, 60);
  assert.equal(ip.mode(), 'last'); assert.equal(modes[0].mode, 'last'); assert.equal(modes[0].was, 'first');
  assert.equal(ip(req('203.0.113.7')), '203.0.113.7');
  assert.equal(ip(req('1.2.3.4, 203.0.113.7')), '203.0.113.7', 'entrée inventée par le client ignorée');
  assert.equal(ip(req('1.2.3.4, 203.0.113.7, 10.1.2.3')), '203.0.113.7', 'saut interne privé sauté');
  assert.equal(ip(req('2001:db8::1, 172.20.0.1, fd00::3')), '2001:db8::1');
  assert.equal(ip(req(null, '198.51.100.9')), '198.51.100.9');
  assert.equal(ip(req('10.0.0.1')), '10.0.0.1', 'tout privé : la seule connue');
  assert.ok(ip(req('x'.repeat(500))).length <= 64);
});

test('adresse du client : si le proxy ajoute un saut public à lui (≥ 90 % des requêtes à 2 entrées), on prend celle d’avant', () => {
  const ip = makeClientIp({ sample: 50 });
  warm(ip, 60, '185.125.27.1');
  assert.equal(ip.mode(), 'hop');
  assert.equal(ip(req('198.51.100.9, 185.125.27.1')), '198.51.100.9', 'le visiteur, pas le proxy');
  assert.equal(ip(req('1.2.3.4, 198.51.100.9, 185.125.27.1')), '198.51.100.9', 'inventée ignorée');
  // un attaquant seul (adresses inventées) ne fait pas basculer : la part porte sur tout le trafic
  const ip2 = makeClientIp({ sample: 50 }); warm(ip2, 45); for (let i = 0; i < 10; i++) ip2(req(`1.2.3.${i}, 198.51.100.9`));
  assert.equal(ip2.mode(), 'last');
});

test('limite : 41 requêtes à adresses inventées depuis une même adresse → refusées', () => {
  const ip = makeClientIp({ sample: 50 }); warm(ip, 60);
  const L = createLimiter(); let refused = 0;
  for (let i = 1; i <= 45; i++) if (L.hit(ip(req(`203.0.113.${i}, 198.51.100.9`)), '/push/key').limited) refused++;
  assert.equal(refused, 45 - LIMITS.n);
  assert.equal(typeof clientIp, 'function'); assert.equal(clientIp.mode(), 'first', 'instance du service : comme avant au démarrage');
});

test('compteur « coûteux » (60 / min) : guilde complète, Wrapped, fiche avec rangs, en attente, image', () => {
  const sp = s => new URLSearchParams(s);
  for (const [p, s] of [['/hs/guild', 'k=eu/x&full=1'], ['/hs/wrapped', 'k=eu/a-b'], ['/hs/char', 'k=eu/a-b&ranks=1'], ['/hs/pending', ''], ['/hs/lookup', 'n=x'], ['/wrapped/eu/a-b.png', '']])
    assert.deepEqual(bucketOf(p, 'GET', sp(s)), { bucket: 'h', max: 60 }, p + '?' + s);
  assert.equal(bucketOf('/hs/guild', 'GET', sp('k=eu/x')).bucket, 'f');
  assert.equal(bucketOf('/hs/char', 'GET', sp('k=eu/a-b')).bucket, 'f');
  assert.equal(bucketOf('/w/eu/a-b', 'GET', sp('')).bucket, 'n', 'pages /w/ (robots) : compteur normal');
  const L = createLimiter(); let n = 0;
  for (let i = 0; i < 70; i++) if (!L.hit('1.1.1.1', '/hs/guild', 'GET', sp(`k=eu/g${i}&full=1`)).limited) n++;
  assert.equal(n, 60);
  // navigation soutenue : 10 guildes + 10 fiches + 5 Wrapped + tableau de bord (10 fiches) dans la minute = 35 < 60
  const N = createLimiter(); let refused = 0;
  for (let i = 0; i < 10; i++) { if (N.hit('2.2.2.2', '/hs/guild', 'GET', sp(`k=eu/g${i}&full=1`)).limited) refused++; if (N.hit('2.2.2.2', '/hs/char', 'GET', sp(`k=eu/c${i}&ranks=1`)).limited) refused++; if (N.hit('2.2.2.2', '/hs/char', 'GET', sp(`k=eu/d${i}&ranks=1`)).limited) refused++; }
  for (let i = 0; i < 5; i++) if (N.hit('2.2.2.2', '/hs/wrapped', 'GET', sp(`k=eu/w${i}`)).limited) refused++;
  assert.equal(refused, 0);
});

test('en-têtes de sécurité', () => {
  const h = Object.fromEntries(SECURITY_HEADERS);
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
  assert.equal(h['X-Frame-Options'], 'SAMEORIGIN');
  assert.match(h['Strict-Transport-Security'], /max-age=\d{7,}/);
  assert.ok(h['Referrer-Policy']);
});

test('clé du cache : paramètres inventés ignorés, forme d’avant gardée (cache disque), valeurs coupées', () => {
  const u = s => new URL('http://x' + s);
  assert.equal(hsKey(u('/hs/guild?k=eu/a&full=1&x=1')), hsKey(u('/hs/guild?full=1&k=eu/a&zz=2')));
  assert.equal(hsKey(u('/hs/rank?skill=total&r=eu&pg=2')), '/hs/rank?pg=2&r=eu&skill=total', 'comme avant : noms triés');
  assert.ok(hsKey(u('/hs/search?q=' + 'a'.repeat(500))).length < 120);
  assert.notEqual(hsKey(u('/hs/rank?pg=2')), hsKey(u('/hs/rank?pg=3')));
  assert.equal(PENDING_MAX_PAGE, 200);
});

test('en attente avec recherche : par les index du nom, jamais tout le type', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE chars (key TEXT PRIMARY KEY, region TEXT, prs INTEGER, data TEXT, gone INTEGER, cls INTEGER, faction TEXT, nf TEXT, sf TEXT, level INTEGER,
    name TEXT, surname TEXT, race INTEGER, gname TEXT, guild TEXT, rs INTEGER);
    CREATE INDEX chars_pending ON chars (region, prs); CREATE INDEX chars_nf ON chars (nf); CREATE INDEX chars_sf ON chars (sf);
    CREATE TABLE gagg (key TEXT, region TEXT, rs INTEGER, n INTEGER);`);
  const ins = db.prepare('INSERT INTO chars (key, region, prs, data, gone, cls, faction, nf, sf, level, name, rs) VALUES (?, ?, 1, NULL, 0, ?, ?, ?, ?, ?, ?, NULL)');
  ins.run('eu/abel-x', 'eu', 1, 'HORDE', 'abel', 'x', 30, 'Abel');
  ins.run('eu/zed-abba', 'eu', 2, 'HORDE', 'zed', 'abba', 40, 'Zed');
  ins.run('eu/bob-y', 'eu', 1, 'ALLIANCE', 'bob', 'y', 50, 'Bob');
  ins.run('us/abe-z', 'us', 1, 'HORDE', 'abe', 'z', 20, 'Abe');
  const r = pendingList(db, { region: 'eu', rs: 1, q: 'Ab' });
  assert.deepEqual(r.rows.map(x => [x.key, x.r]), [['eu/zed-abba', 1], ['eu/abel-x', 2]]);
  assert.equal(r.total, 2);
  assert.equal(pendingList(db, { region: 'eu', rs: 1, q: 'ab', fac: 'HORDE', cls: 1 }).total, 1);
  assert.equal(pendingList(db, { region: 'eu', rs: 1 }).total, 3);
  const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT COUNT(*) AS n FROM (SELECT key FROM chars WHERE nf >= ? AND nf < ? UNION SELECT key FROM chars WHERE sf >= ? AND sf < ?) m CROSS JOIN chars c ON c.key = m.key WHERE c.region = ? AND c.prs = ?`)
    .all('ab', 'ac', 'ab', 'ac', 'eu', 1).map(x => x.detail).join(' | ');
  assert.match(plan, /chars_nf/); assert.match(plan, /chars_sf/); assert.doesNotMatch(plan, /chars_pending/);
});

test('/w/ et image : un nom ou une guilde piégés sont échappés', () => {
  const evil = '<script>alert(1)</script>"&';
  const w = { key: 'eu/a-b', name: evil, surname: evil, classId: 1, raceId: 1, level: 60, guild: evil, stats: { kills: { v: 5 } }, highlights: [] };
  const h = sharePage(w, { key: 'eu/a-b', siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app' });
  assert.ok(!h.includes('<script>alert'), 'page');
  const svg = ogSvg(w, { lang: 'fr' });
  assert.ok(!svg.includes('<script>') && svg.includes('&lt;script&gt;'), 'image');
});

test('corps de requête : illisible → 400, trop gros → 413 (plus de 500)', async () => {
  const body = s => Readable.from([Buffer.from(s)]);
  assert.deepEqual(await readBody(body('{"a":1}')), { a: 1 });
  assert.deepEqual(await readBody(body('')), {});
  await assert.rejects(readBody(body('{nope')), e => e.status === 400);
  await assert.rejects(readBody(body('x'.repeat(20)), 10), e => e.status === 413);
});
