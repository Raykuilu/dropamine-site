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
  assert.match(r, /const g = groupOf\(url\.pathname\), r = await hsCached\(hsKey\(url\), ttl, fn, g, FIRST\[g\]\);/, 'classements et guildes (sendHs ; 03/12 : clé des seuls paramètres connus)');
  assert.match(r, /if \(r\?\.body\) crawl\.call\('seen', k\)/, 'fiche vue : toujours notée');
});

test('cache gardé au redémarrage : relu du disque, servi périmé après le délai pendant le recalcul', async () => {
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const file = join(mkdtempSync(join(tmpdir(), 'hsc-')), 'hs-cache.txt');
  let t = 1_000_000;
  const a = makeHsCache({ file, wait: 20, now: () => t });
  await a.get('guilds', '/hs/guilds?r=eu&rs=2', 120, async () => ({ rows: [1, 2] }));
  await a.get('other', '/hs/compare?r=eu', 0, async () => ({ secret: 1 }));   // 15/12 : fiches et accueil connecté gardés aussi (HS_PERSIST)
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

// 15/12 (CHEF, accueil connecté en squelette) : fiche et accueil connecté : la dernière réponse au bout de 0,5 s, gardée sur disque
test('fiche et accueil connecté : la dernière réponse en 0,5 s, gardée sur disque et relue au démarrage ; un retrait l’efface', async () => {
  const { HS_WAITS, HS_PERSIST } = await import('./hs-routes.mjs');
  assert.deepEqual(HS_WAITS, { char: 500, medash: 500, guilds: 0, heavy: 0, rank: 0 }); assert.ok(HS_PERSIST.includes('char') && HS_PERSIST.includes('medash'));
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const file = join(mkdtempSync(join(tmpdir(), 'hsw-')), 'c.tsv');
  let t = 0; const C = makeHsCache({ file, now: () => t });
  await C.get('medash', 'k=a', 60, async () => ({ chars: { a: 1 } }));
  await C.get('other', 'x', 60, async () => 1);
  assert.equal(await C.save(), 1);
  t = 120e3; const C2 = makeHsCache({ file, now: () => t }); assert.equal(C2.load(), 1);
  const slow = () => new Promise(r => setTimeout(r, 2000, { chars: { a: 2 } }));
  const t0 = Date.now(); const r = await C2.get('medash', 'k=a', 60, slow);
  assert.deepEqual(r.body, { chars: { a: 1 } }); assert.ok(Date.now() - t0 < 1200, 'servie en ~0,5 s');
  await C2.get('char', 'k', 0, async () => ({ v: 1 })); t += 1;
  await C2.get('char', 'k', 0, async () => null);   // retrait : plus de fiche
  assert.equal((await C2.get('char', 'k', 0, async () => null)).body, null);
});

// 15/12 (prod : marks et me-dash en 503 au bout de 30 s) : réponse jamais vue → { pending: true } au bout du délai, calcul continué une fois
test('première réponse lente : pending au bout du délai, le calcul continue et sert la suivante', async () => {
  const c = makeHsCache();
  let n = 0, done; const slow = () => { n++; return new Promise(r => { done = r; }); };
  const a = await c.get('heavy', 'k', 600, slow, { ms: 20, body: { pending: true, retryIn: 5000 } });
  assert.equal(a.pending, true); assert.deepEqual(JSON.parse(a.text), { pending: true, retryIn: 5000 });
  const b = await c.get('heavy', 'k', 600, slow, { ms: 20, body: { pending: true } });
  assert.equal(b.pending, true); assert.equal(n, 1, 'un seul calcul par clé');
  done({ skills: { x: 1 } }); await new Promise(r => setTimeout(r, 5));
  const d = await c.get('heavy', 'k', 600, slow, { ms: 20, body: { pending: true } });
  assert.equal(d.pending, undefined); assert.deepEqual(d.body, { skills: { x: 1 } }); assert.equal(n, 1);
  // sans first : on attend le calcul, comme avant
  const e = await c.get('other', 'z', 60, () => new Promise(r => setTimeout(r, 40, { ok: 1 })));
  assert.deepEqual(e.body, { ok: 1 });
});
test('routes lourdes : groupe heavy gardé sur disque, pending sans cache', async () => {
  const { readFileSync } = await import('node:fs');
  const { HS_PERSIST } = await import('./hs-routes.mjs');
  assert.ok(HS_PERSIST.includes('heavy') && HS_PERSIST.includes('medash'));
  const s = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(s, /'\/hs\/marks': 'heavy', '\/hs\/movers': 'heavy', '\/hs\/compare': 'heavy', '\/hs\/pending': 'heavy'/);
  assert.match(s, /function sendPending\(res, r\) \{ res\.writeHead\(200, \{ \.\.\.cors, 'Content-Type': 'application\/json; charset=utf-8', 'Cache-Control': 'no-store' \}\)/);
  assert.match(s, /if \(r\.pending\) return sendPending\(res, r\);/);
});
test('première réponse en échec (délai du fil) : pending, jamais d’erreur', async () => {
  const c = makeHsCache();
  const r = await c.get('heavy', 'k2', 600, () => Promise.reject(new Error('délai dépassé')), { ms: 50, body: { pending: true, retryIn: 5000 } });
  assert.equal(r.pending, true);
});
// 15/12 (CHEF) : calcul plus long que le délai du fil (40 s en prod, ici 40 × 10 ms) : pending pendant le calcul, le résultat à sa fin,
// puis tout de suite à l'appel suivant ; marks, movers, compare, pending attendus 5 min par le fil principal (server.mjs)
test('calcul de 40 s : pending, puis le résultat à sa fin, puis tout de suite', async () => {
  const c = makeHsCache(), first = { ms: 20, body: { pending: true, retryIn: 5000 } };
  let n = 0; const slow = () => { n++; return new Promise(r => setTimeout(r, 400, { skills: { a: 1 } })); };
  const t0 = Date.now();
  assert.equal((await c.get('heavy', 'm', 600, slow, first)).pending, true);
  assert.equal((await c.get('heavy', 'm', 600, slow, first)).pending, true, 'toujours en calcul');
  let got = null; while (!got) { const r = await c.get('heavy', 'm', 600, slow, first); if (!r.pending) got = r; else await new Promise(r => setTimeout(r, 30)); }
  assert.deepEqual(got.body, { skills: { a: 1 } }); assert.ok(Date.now() - t0 >= 390);
  const t1 = Date.now(); const again = await c.get('heavy', 'm', 600, slow, first);
  assert.deepEqual(again.body, { skills: { a: 1 } }); assert.ok(Date.now() - t1 < 15, 'tout de suite'); assert.equal(n, 1, 'un seul calcul');
  const { readFileSync } = await import('node:fs');
  const s = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(s, /const LONG_READS = new Set\(\['marks', 'movers', 'compare', 'pending', 'meDash', 'guild', 'guildFull'\]\), LONG_READ_MS = 5 \* 60e3;/);
  const r = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(r, /guild: \{ body: \{ pending: true, retryIn: 3000 \} \}, rank: \{ body: \{ pending: true, retryIn: 2000 \} \} \};/, '/hs/guild?full=1 et /hs/rank : pending au bout de 2 s');
  assert.match(r, /if \(url\.searchParams\.get\('full'\) === '1'\) await sendHs\(/, 'full=1 passe par sendHs (groupe guild)');
  assert.match(s, /rej\(new Error\('délai dépassé'\)\); \}, LONG_READS\.has\(fn\) \? LONG_READ_MS : 30e3\);/);
});

// 15/12 soir (sonde prod DEV PERF sur b5d299d4) : guilds à 1,5 s même à chaud, guilde sans full=1 à 12–20 s à froid, pending de 2 s
// pendant un calcul déjà en cours, me-dash jamais mesuré
test('listes et agrégats lourds : copie expirée servie tout de suite, rafraîchie en fond', async () => {
  let t = 0, n = 0, hold = null;
  const c = makeHsCache({ now: () => t });
  const fn = () => { n++; return n === 1 ? { v: 1 } : new Promise(r => { hold = r; }); };
  for (const g of ['guilds', 'heavy']) {
    t = 0; n = 0; await c.get(g, 'x', 120, fn);
    t = 200e3; const a = Date.now(); const r = await c.get(g, 'x', 120, fn);
    assert.deepEqual(r.body, { v: 1 }); assert.ok(Date.now() - a < 100, g + ' : pas d’attente de 1,5 s'); assert.equal(n, 2, 'rafraîchie en fond');
    hold({ v: 2 }); await sleep(0); assert.deepEqual((await c.get(g, 'x', 120, fn)).body, { v: 2 });
  }
});
test('calcul déjà en vol : pending au bout de 250 ms, pas 2 s', async () => {
  const { HS_FLY_MS } = await import('./hs-routes.mjs');
  assert.equal(HS_FLY_MS, 250);
  const c = makeHsCache(), first = { ms: 300, flyMs: 30, body: { pending: true, retryIn: 2000 } };
  const slow = () => new Promise(r => setTimeout(r, 2000, { ok: 1 }));
  let a = Date.now(); assert.equal((await c.get('medash', 'z', 120, slow, first)).pending, true); assert.ok(Date.now() - a >= 290, 'premier appel : délai normal');
  a = Date.now(); assert.equal((await c.get('medash', 'z', 120, slow, first)).pending, true); assert.ok(Date.now() - a < 150, 'en vol : délai court');
  const fast = () => new Promise(r => setTimeout(r, 10, { ok: 2 }));
  assert.deepEqual((await c.get('medash', 'y', 120, fast, first)).body, { ok: 2 }, 'calcul rapide : la vraie réponse');
});
test('durées des calculs par groupe dans les stats (/hs/status, champ hsCache)', async () => {
  let t = 0; const c = makeHsCache({ now: () => t });
  for (const d of [100, 300, 200]) await c.get('medash', 'k' + d, 120, () => { t += d; return { d }; });
  assert.deepEqual(c.stats().medash.ms, { n: 3, p50: 200, max: 300 });
  const s = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(s, /hsCache: HS\.stats\(\)/);
});
test('guilde sans full=1 : même pending rapide que full=1', () => {
  const s = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(s, /hsCached\('\/hs\/guild\?' \+ k, 300, \(\) => crawl\.call\('guild', k\), 'guild', FIRST\.guild\); g\.pending \? sendPending\(res, g\)/);
});
