// 15/12 (CHEF) : un retrait de joueur ou un personnage délié efface tout de suite sa fiche et son accueil connecté gardés (mémoire et disque)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hsRoutes, keysOfCached } from './hs-routes.mjs';

test('clés de personnage d’une réponse gardée', () => {
  assert.deepEqual(keysOfCached('/hs/char?eu/a-b&ranks=1'), { keys: ['eu/a-b'], cut: false });
  assert.deepEqual(keysOfCached('/hs/me-dash?k=eu/a,us/b'), { keys: ['eu/a', 'us/b'], cut: false });
  assert.equal(keysOfCached('/hs/me-dash?k=' + 'x'.repeat(80)).cut, true);
});

test('retrait : fiche et accueil connecté du joueur effacés tout de suite, en mémoire et sur disque ; les autres restent', async () => {
  const cacheFile = join(mkdtempSync(join(tmpdir(), 'hsf-')), 'hs-cache.txt');
  const db = { 'eu/a': { key: 'eu/a', v: 1 }, 'eu/b': { key: 'eu/b', v: 1 } };
  const call = async (fn, x) => fn === 'char' ? db[x] ?? null : fn === 'meDash' ? Object.fromEntries(x.map(k => [k, db[k] ?? null])) : fn === 'ranks' ? {} : fn === 'scoreParts' ? null : null;
  const send = (res, code, body) => { res.writeHead(code); res.end(JSON.stringify(body)); };
  const route = hsRoutes({ getCrawl: () => ({ call }), send, cors: {}, validKey: k => /^(eu|us)\/[a-z-]+$/.test(k), regions: ['eu', 'us'], cacheFile });
  const srv = createServer((q, s) => route(q, s, new URL(q.url, 'http://x'))).listen(0); await once(srv, 'listening');
  const get = async p => { const r = await fetch(`http://127.0.0.1:${srv.address().port}${p}`); return { code: r.status, body: r.status === 200 ? await r.json() : null }; };
  try {
    for (const p of ['/hs/char?k=eu/a', '/hs/char?k=eu/a&ranks=1', '/hs/char?k=eu/b', '/hs/me-dash?k=eu/a,eu/b', '/hs/me-dash?k=eu/b']) assert.equal((await get(p)).code, 200, p);
    // le relevé devient lent (le joueur a encore ses données en base) : sans oubli, la réponse gardée serait servie
    db['eu/a'] = { key: 'eu/a', v: 2 };
    const n = await route.forget(['EU/A']);
    assert.equal(n, 3, 'deux fiches et un accueil connecté');
    const disk = readFileSync(cacheFile, 'utf8');
    assert.doesNotMatch(disk, /eu\/a[,&\t]|eu\/a$/m); assert.match(disk, /\/hs\/char\?eu\/b/); assert.match(disk, /\/hs\/me-dash\?k=eu\/b/);
    // relu au redémarrage : rien du joueur retiré
    const route2 = hsRoutes({ getCrawl: () => ({ call: () => new Promise(() => {}) }), send, cors: {}, validKey: () => true, regions: ['eu'], cacheFile });
    assert.equal(await route2.forget(['eu/a']), 0);
    assert.equal(await route.forget(['eu/zz']), 0, 'rien à effacer : pas de réécriture');
    assert.deepEqual((await get('/hs/char?k=eu/a')).body.v, 2, 'recalculée, pas l’ancienne');
  } finally { srv.close(); }
  assert.ok(existsSync(cacheFile));
});

test('branché : /release, /admin/hide (guard « out ») et les retraits du registre au démarrage', () => {
  const s = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(s, /if \(mode === 'out' && r\?\.done\?\.length\) await crawlRoute\.forget\(r\.done\)/);
  assert.match(s, /crawlRoute\.forget\(got\.registry\.optout \?\? \[\]\)/);
  assert.equal((s.match(/await guard\(\[?key/g) ?? []).length + (s.match(/await guard\(keys, 'out'/g) ?? []).length >= 2, true);
});
