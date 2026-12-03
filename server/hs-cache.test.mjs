// 03/12 (user : « prévoir une version cache et si ça rafraîchit pas on affiche la dernière ») : cache des lectures /hs/*
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeHsCache, HS_CAPS, SWR_WAIT_MS } from './hs-routes.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));

test('fraîche servie telle quelle ; périmée + fil lent → la dernière en ~wait ms, la nouvelle la remplace ensuite', async () => {
  let t = 0, n = 0, hold = null;
  const c = makeHsCache({ wait: 30, now: () => t });
  const fn = () => { n++; return n === 1 ? { v: 1 } : new Promise(r => { hold = r; }); };
  assert.deepEqual((await c.get('guilds', 'k', 120, fn)).body, { v: 1 }); assert.equal(n, 1);
  t = 60e3; assert.deepEqual((await c.get('guilds', 'k', 120, fn)).body, { v: 1 }); assert.equal(n, 1, 'fraîche : aucun calcul');
  t = 200e3; const a = Date.now(); const r = await c.get('guilds', 'k', 120, fn);
  assert.deepEqual(r.body, { v: 1 }, 'périmée, fil lent : la dernière'); assert.ok(Date.now() - a < 500);
  assert.ok(r.etag && r.gz && r.text === '{"v":1}', 'ETag et gzip gardés');
  await c.get('guilds', 'k', 120, fn); assert.equal(n, 2, 'un seul calcul à la fois par requête');
  hold({ v: 2 }); await sleep(0);
  assert.deepEqual((await c.get('guilds', 'k', 120, fn)).body, { v: 2 }, 'la nouvelle remplace la dernière');
});

test('fil rapide : la réponse fraîche, pas l’ancienne ; échec : l’ancienne ; jamais vue : on attend (erreur → 503 comme avant)', async () => {
  let t = 0, v = 1; const c = makeHsCache({ wait: 200, now: () => t });
  await c.get('char', 'a', 0, () => ({ v }));
  v = 2; t = 1; assert.deepEqual((await c.get('char', 'a', 0, () => ({ v }))).body, { v: 2 }, 'ttl 0 : relue à chaque fois si le fil répond');
  t = 2; assert.deepEqual((await c.get('char', 'a', 0, () => Promise.reject(new Error('délai dépassé')))).body, { v: 2 }, 'échec : l’ancienne');
  await assert.rejects(c.get('char', 'b', 0, () => Promise.reject(new Error('délai dépassé'))), /délai/);
  assert.equal((await c.get('char', 'c', 0, () => null)).body, null);
  assert.equal(c.stats().char.n, 1, '« inconnu » jamais gardé (une fiche lue ensuite apparaît tout de suite)');
});

test('mémoire : plafond par groupe, les moins récemment servies sortent d’abord', async () => {
  const c = makeHsCache({ caps: { rank: 3000, other: 1e6 } });
  const big = i => ({ i, s: 'x'.repeat(1000) });   // ≈ 1 000 octets de texte (+ gzip)
  for (let i = 0; i < 3; i++) await c.get('rank', 'p' + i, 60, () => big(i));
  await c.get('rank', 'p0', 60, () => big(0));   // p0 servie : redevient récente
  await c.get('rank', 'p3', 60, () => big(3));
  const s = c.stats().rank; assert.ok(s.mo * 1e6 <= 3000 + 1e5, `≤ plafond (${s.mo} Mo)`); assert.ok(s.n < 4);
  let n = 0; await c.get('rank', 'p0', 60, () => (n++, big(0))); assert.equal(n, 0, 'la plus récemment servie est restée');
  assert.equal(c.stats().other, undefined, 'groupes séparés');
  assert.ok(Object.values(HS_CAPS).reduce((a, b) => a + b, 0) <= 80e6, 'au plus ≈ 70–80 Mo en tout');
  assert.equal(SWR_WAIT_MS, 1500);
});

test('branché : recherche, classements, guildes, guilde, fiches passent par le cache', () => {
  const r = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(r, /p === '\/hs\/search'\) await sendHs\(/);
  assert.match(r, /hsCached\('\/hs\/rank\?' \+ regionOf\(url\)/); assert.match(r, /hsCached\('\/hs\/guild\?' \+ k, 300/); assert.match(r, /hsCached\('\/hs\/char\?' \+ k/);
  assert.match(r, /const r = await hsCached\(hsKey\(url\), ttl, fn, groupOf\(url\.pathname\)\);/, 'classements et guildes (sendHs ; 03/12 : clé des seuls paramètres connus)');
  assert.match(r, /if \(r\?\.body\) crawl\.call\('seen', k\)/, 'fiche vue : toujours notée');
});

test('cache gardé au redémarrage : relu du disque, servi périmé après le délai pendant le recalcul', async () => {
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const file = join(mkdtempSync(join(tmpdir(), 'hsc-')), 'hs-cache.txt');
  let t = 1_000_000;
  const a = makeHsCache({ file, wait: 20, now: () => t });
  await a.get('guilds', '/hs/guilds?r=eu&rs=2', 120, async () => ({ rows: [1, 2] }));
  await a.get('char', '/hs/char?k=x', 0, async () => ({ secret: 1 }));
  assert.equal(await a.save(), 1, 'seulement les groupes gardés');
  assert.equal(await a.save(), 0, 'rien de neuf : pas de réécriture');
  t += 3600e3;
  const b = makeHsCache({ file, wait: 20, now: () => t });
  assert.equal(b.load(), 1);
  let calls = 0;
  const slow = () => new Promise(r => setTimeout(() => { calls++; r({ rows: [3] }); }, 200));
  const v = await b.get('guilds', '/hs/guilds?r=eu&rs=2', 120, slow);
  assert.deepEqual(v.body, { rows: [1, 2] }, 'ancienne réponse servie tout de suite');
  assert.ok(v.etag && v.gz.length > 0);
  await new Promise(r => setTimeout(r, 300));
  assert.equal(calls, 1, 'recalcul lancé en fond');
  assert.deepEqual((await b.get('guilds', '/hs/guilds?r=eu&rs=2', 120, slow)).body, { rows: [3] });
  t += 48 * 3600e3;
  assert.equal(makeHsCache({ file, now: () => t }).load(), 0, 'plus de 24 h : ignoré');
});
