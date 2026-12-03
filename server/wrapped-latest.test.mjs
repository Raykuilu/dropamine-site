// 03/12 : derniers Wrapped consultés (wrapped-latest.mjs) et route /hs/wrapped-latest
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeWrappedLatest, makeWrappedCount, latestEntry, LATEST_MAX, RENDER_RETRY_MS, RENDER_RETRY_STEPS } from './wrapped-latest.mjs';
import { hsRoutes } from './hs-routes.mjs';
import { bucketOf } from './ratelimit.mjs';

const W = (key, o = {}) => ({ key, name: key.split('/')[1].split('-')[0], surname: 'Fam', classId: 1, raceId: 2, gender: 'MALE', level: 40, stats: {}, render: 'https://render.worldofwarcraft.com/eu/x-main-raw.png', ...o });

test('entrée : champs publics seulement ; sous le niveau 10, sans nom ou inconnu : exclu', () => {
  const e = latestEntry('eu/ana-fam', W('eu/ana-fam', { gender: 'FEMALE', guild: 'G', total: 5, facts: [1] }), 1000);
  assert.deepEqual(Object.keys(e).sort(), ['at', 'classId', 'gender', 'key', 'level', 'name', 'raceId', 'render', 'surname', 'title'].sort());
  assert.ok(e.title.fr && e.title.en, 'titre FR et EN');
  assert.equal(e.at, 1000);
  assert.equal(latestEntry('eu/a-b', W('eu/a-b', { level: 9 }), 1), null);
  assert.equal(latestEntry('eu/a-b', W('eu/a-b', { name: null }), 1), null);
  assert.equal(latestEntry('eu/a-b', null, 1), null);
  assert.equal(latestEntry('eu/a-b', W('eu/a-b', { render: 'http://evil.example/x.png' }), 1).render, null, 'portrait en https seulement');
  assert.equal(latestEntry('eu/a-b', W('eu/a-b', { render: undefined }), 1).render, null);
});

test('50 au plus, sans doublon, une clé revue remonte en tête ; région et masqués filtrés', () => {
  let t = 0; const L = makeWrappedLatest({ now: () => ++t });
  for (let i = 0; i < 60; i++) L.seen(`${i % 2 ? 'us' : 'eu'}/p${i}-x`, W(`eu/p${i}-x`));
  assert.equal(L.size(), LATEST_MAX);
  assert.equal(L.list('all', 100).at(-1).key, 'eu/p10-x', 'les plus anciennes sortent');
  L.seen('eu/p20-x', W('eu/p20-x'));
  assert.equal(L.list()[0].key, 'eu/p20-x'); assert.equal(L.size(), LATEST_MAX, 'pas de doublon');
  assert.equal(L.list().length, 12);
  assert.ok(L.list('us').every(x => x.key.startsWith('us/')) && L.list('us').length === 12);
  assert.ok(L.list('eu').every(x => x.key.startsWith('eu/')));
  const hid = L.list('all', 100, new Set(['eu/p20-x']));
  assert.ok(!hid.some(x => x.key === 'eu/p20-x')); assert.equal(L.size(), LATEST_MAX - 1, 'masqué : retiré pour de bon');
  L.seen('eu/p22-x', W('eu/p22-x', { level: 5 }));
  assert.ok(!L.list('all', 100).some(x => x.key === 'eu/p22-x'), 'repassé sous le niveau 10 : retiré');
});

test('disque : save si nouveau, load au démarrage (lignes abîmées et doublons ignorés)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wl-')), file = join(dir, 'l.json');
  try {
    const L = makeWrappedLatest({ file });
    assert.equal(await L.save(), 0, 'rien de neuf');
    L.seen('eu/a-x', W('eu/a-x')); L.seen('us/b-x', W('us/b-x'));
    assert.equal(await L.save(), 2); assert.equal(await L.save(), 0);
    const M = makeWrappedLatest({ file }); assert.equal(M.load(), 2); assert.equal(M.list()[0].key, 'us/b-x');
    const a = JSON.parse(readFileSync(file, 'utf8')); writeFileSync(file, JSON.stringify([...a, a[0], { key: 'eu/c-x', name: 'C', level: 3 }, null, 7]));
    assert.equal(makeWrappedLatest({ file }).load(), 2);
    writeFileSync(file, '{abîmé'); assert.equal(makeWrappedLatest({ file }).load(), 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

function app({ hidden = null, crawlUp = true } = {}) {
  const chars = { 'eu/ana-fam': W('eu/ana-fam'), 'us/bob-fam': W('us/bob-fam'), 'eu/low-fam': W('eu/low-fam', { level: 4 }) };
  const calls = [];
  const crawl = { call: async (fn, k) => { calls.push(fn); if (fn === 'wrapped') return chars[k] ?? null; return null; } };
  const send = (res, code, body) => { res.code = code; res.body = body; };
  const route = hsRoutes({ getCrawl: () => (crawlUp ? crawl : null), send, cors: {}, validKey: k => /^(eu|us)\/[a-z0-9-]+$/.test(k), regions: ['eu', 'us'], hiddenKeys: hidden });
  const get = async path => {
    const res = { code: 0, headers: {}, writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { this.raw = b; } };
    await route({ method: 'GET', headers: {} }, res, new URL('https://api.dropamine.app' + path));
    return { code: res.code, body: res.body ?? (res.raw != null ? JSON.parse(res.raw.toString()) : null), headers: res.headers };
  };
  return { get, calls };
}

test('/hs/wrapped enregistre, /hs/wrapped-latest renvoie ; inconnu et bas niveau exclus ; aucun appel au relevé', async () => {
  const { get, calls } = app();
  assert.equal((await get('/hs/wrapped?k=eu/ana-fam')).code, 200);
  assert.equal((await get('/hs/wrapped?k=us/bob-fam')).code, 200);
  assert.equal((await get('/hs/wrapped?k=eu/low-fam')).code, 200);
  assert.equal((await get('/hs/wrapped?k=eu/nobody-x')).code, 404);
  const n = calls.length;
  const r = await get('/hs/wrapped-latest?r=all');
  assert.equal(r.code, 200); assert.equal(calls.length, n, 'lecture sans le relevé');
  assert.deepEqual(r.body.items.map(x => x.key), ['us/bob-fam', 'eu/ana-fam']);
  assert.match(r.headers['Cache-Control'], /max-age=60\b/);
  assert.ok(!JSON.stringify(r.body).match(/\d+\.\d+\.\d+\.\d+|battletag|owner/i), 'ni adresse ni compte');
  assert.deepEqual((await get('/hs/wrapped-latest?r=eu')).body.items.map(x => x.key), ['eu/ana-fam']);
  assert.deepEqual((await get('/hs/wrapped-latest?r=zz')).body.items.length, 2, 'région inconnue : all');
});

test('/hs/wrapped-latest : masqués par leur joueur exclus ; marche aussi relevé arrêté', async () => {
  const { get } = app({ hidden: async () => new Set(['eu/ana-fam']) });
  await get('/hs/wrapped?k=eu/ana-fam'); await get('/hs/wrapped?k=us/bob-fam');
  assert.deepEqual((await get('/hs/wrapped-latest')).body.items.map(x => x.key), ['us/bob-fam']);
  const down = app({ crawlUp: false });
  const r = await down.get('/hs/wrapped-latest'); assert.equal(r.code, 200); assert.deepEqual(r.body.items, []);
});

test('limiteur : /hs/wrapped-latest au compteur fréquent', () => {
  assert.equal(bucketOf('/hs/wrapped-latest', 'GET', new URLSearchParams()).bucket, 'f');
});

// 03/12 (bug : icône de classe alors que la fiche a un portrait 3D) : portrait complété après coup
test('portrait : jamais remplacé par null ; pending et setRender (https seulement, essai espacé)', () => {
  let t = 0; const L = makeWrappedLatest({ now: () => t });
  L.seen('eu/a-x', W('eu/a-x', { render: null })); L.seen('eu/b-x', W('eu/b-x'));
  assert.deepEqual(L.pending(), ['eu/a-x']);
  assert.deepEqual(L.pending(), [], 'pas de nouvel essai tout de suite');
  t += RENDER_RETRY_MS; assert.deepEqual(L.pending(), ['eu/a-x'], 'nouvel essai après le délai');
  assert.equal(L.setRender('eu/a-x', 'http://evil.example/x.png'), false);
  assert.equal(L.setRender('eu/zz-x', 'https://render.worldofwarcraft.com/z.png'), false, 'clé absente');
  assert.equal(L.setRender('eu/a-x', 'https://render.worldofwarcraft.com/a.png'), true);
  assert.equal(L.list('all', 100).find(x => x.key === 'eu/a-x').render, 'https://render.worldofwarcraft.com/a.png');
  L.seen('eu/a-x', W('eu/a-x', { render: null }));
  assert.equal(L.list()[0].render, 'https://render.worldofwarcraft.com/a.png', 'Wrapped en cache sans portrait : le portrait connu reste');
  assert.deepEqual(L.pending(), []);
});

test('portrait : setRender réécrit le fichier', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wl-')), file = join(dir, 'l.json');
  try {
    const L = makeWrappedLatest({ file }); L.seen('eu/a-x', W('eu/a-x', { render: null })); await L.save();
    assert.equal(await L.save(), 0);
    L.setRender('eu/a-x', 'https://render.worldofwarcraft.com/a.png');
    assert.equal(await L.save(), 1);
    assert.equal(JSON.parse(readFileSync(file, 'utf8'))[0].render, 'https://render.worldofwarcraft.com/a.png');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('/hs/wrapped-latest : portrait manquant lu dans la fiche en fond, sinon média demandé (seen) ; réponse jamais bloquée', async () => {
  const R = 'https://render.worldofwarcraft.com/forever-eu/c-main-raw.png';
  const chars = { 'eu/ana-fam': { ...W('eu/ana-fam'), render: null }, 'eu/bea-fam': { ...W('eu/bea-fam'), render: null } };
  const fiche = { 'eu/ana-fam': { render: R }, 'eu/bea-fam': { render: null } };
  const calls = []; let release; const gate = new Promise(r => { release = r; });
  const crawl = { call: async (fn, k) => { calls.push(fn + ' ' + k); if (fn === 'wrapped') return chars[k] ?? null; if (fn === 'char') { await gate; return fiche[k]; } return null; } };
  const send = (res, code, body) => { res.code = code; res.body = body; };
  const route = hsRoutes({ getCrawl: () => crawl, send, cors: {}, validKey: k => /^(eu|us)\/[a-z0-9-]+$/.test(k), regions: ['eu', 'us'] });
  const get = async path => {
    const res = { code: 0, headers: {}, writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { this.raw = b; } };
    await route({ method: 'GET', headers: {} }, res, new URL('https://api.dropamine.app' + path));
    return { code: res.code, body: res.body ?? (res.raw != null ? JSON.parse(res.raw.toString()) : null) };
  };
  await get('/hs/wrapped?k=eu/ana-fam'); await get('/hs/wrapped?k=eu/bea-fam');
  const r = await get('/hs/wrapped-latest?r=all');   // la fiche n'a pas encore répondu (gate) : la réponse part quand même
  assert.equal(r.code, 200); assert.ok(r.body.items.every(x => x.render === null));
  release(); await new Promise(r => setTimeout(r, 20));
  assert.ok(calls.includes("char eu/ana-fam") && !calls.includes("char eu/bea-fam"), "un seul passage à la fois (bea arrivée pendant le premier)");
  await get("/hs/wrapped-latest?r=us"); await new Promise(r => setTimeout(r, 20));   // passage suivant
  assert.ok(calls.includes('char eu/ana-fam') && calls.includes('char eu/bea-fam'));
  assert.ok(calls.includes('seen eu/bea-fam'), 'sans portrait dans la fiche : média demandé au relevé');
  assert.ok(!calls.includes('seen eu/ana-fam'));
  const after = (await get('/hs/wrapped?k=eu/ana-fam'), await get('/hs/wrapped-latest?r=eu'));   // nouvelle clé de cache : r=eu
  assert.equal(after.body.items.find(x => x.key === 'eu/ana-fam').render, R);
});

// 03/12 : compteur de Wrapped (personnages différents servis, mêmes exclusions que la bande)
test('compteur : une fois par clé, masqués retirés, fichier relu (lignes abîmées ignorées)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wc-')), file = join(dir, 'c.json');
  try {
    const C = makeWrappedCount({ file });
    assert.equal(await C.save(), 0, 'rien de neuf');
    assert.equal(C.add('eu/a-x'), true); assert.equal(C.add('eu/a-x'), false); C.add('us/b-x'); C.add('eu/c-x');
    assert.equal(C.total(), 3);
    assert.equal(C.total(new Set(['eu/c-x'])), 2, 'masqué par son joueur : retiré');
    assert.equal(await C.save(), 2); assert.equal(await C.save(), 0);
    assert.equal(makeWrappedCount({ file }).load(), 2);
    writeFileSync(file, JSON.stringify(['eu/a-x', 7, null, 'zz/q', 'us/b-x'])); assert.equal(makeWrappedCount({ file }).load(), 2);
    writeFileSync(file, '{abîmé'); assert.equal(makeWrappedCount({ file }).load(), 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('/hs/wrapped-latest : total = personnages différents servis ; bas niveau, inconnus et masqués exclus', async () => {
  const { get } = app({ hidden: async () => new Set(['us/bob-fam']) });
  await get('/hs/wrapped?k=eu/ana-fam'); await get('/hs/wrapped?k=eu/ana-fam'); await get('/hs/wrapped?k=us/bob-fam');
  await get('/hs/wrapped?k=eu/low-fam'); await get('/hs/wrapped?k=eu/nobody-x');
  const r = await get('/hs/wrapped-latest');
  assert.equal(r.body.total, 1);
  assert.deepEqual(r.body.items.map(x => x.key), ['eu/ana-fam']);
});

test('compteur : départ depuis la bande et le fichier au démarrage, réécrit à côté de wrapped-latest.json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wc-')), latestFile = join(dir, 'wrapped-latest.json');
  try {
    const L = makeWrappedLatest({ file: latestFile }); L.seen('eu/ana-fam', W('eu/ana-fam')); L.seen('us/zed-fam', W('us/zed-fam')); await L.save();
    writeFileSync(join(dir, 'wrapped-latest-count.json'), JSON.stringify(['eu/old-fam', 'eu/ana-fam']));
    const send = (res, code, body) => { res.code = code; res.body = body; };
    const route = hsRoutes({ getCrawl: () => null, send, cors: {}, validKey: () => true, regions: ['eu', 'us'], latestFile });
    const res = { code: 0, headers: {}, writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { this.raw = b; } };
    await route({ method: 'GET', headers: {} }, res, new URL('https://api.dropamine.app/hs/wrapped-latest'));
    const body = res.body ?? JSON.parse(res.raw.toString());
    assert.equal(body.total, 3, 'fichier (2) + bande (zed)');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// 03/12 (eu/juana-balatro : média lu juste après l'entrée) : essais rapprochés, minuterie, /hs/wrapped complété depuis la bande
test('portrait : essais à 45 s puis 2 min puis 10 min ; nextTry', () => {
  let t = 0; const L = makeWrappedLatest({ now: () => t });
  assert.equal(L.nextTry(), null, 'rien en attente');
  L.seen('eu/a-x', W('eu/a-x', { render: null }));
  assert.equal(L.nextTry(), 0);
  assert.deepEqual(L.pending(), ['eu/a-x']);
  assert.equal(L.nextTry(), RENDER_RETRY_STEPS[0]);
  t += RENDER_RETRY_STEPS[0] - 1; assert.deepEqual(L.pending(), []);
  t += 1; assert.deepEqual(L.pending(), ['eu/a-x'], 'deuxième essai dans la minute');
  t += RENDER_RETRY_STEPS[1]; assert.deepEqual(L.pending(), ['eu/a-x'], 'troisième à 2 min');
  t += RENDER_RETRY_STEPS[1]; assert.deepEqual(L.pending(), [], 'ensuite 10 min');
  t += RENDER_RETRY_MS; assert.deepEqual(L.pending(), ['eu/a-x']);
  assert.equal(L.renderOf('eu/a-x'), null);
  L.setRender('eu/a-x', 'https://render.worldofwarcraft.com/a.png');
  assert.equal(L.renderOf('eu/a-x'), 'https://render.worldofwarcraft.com/a.png'); assert.equal(L.nextTry(), null);
});

test('/hs/wrapped gardé 1 h sans portrait : complété depuis la bande une fois le média lu', async () => {
  const R = 'https://render.worldofwarcraft.com/forever-eu/j-main-raw.png';
  const fiche = { render: null };
  const crawl = { call: async (fn, k) => { if (fn === 'wrapped') return { ...W(k), render: null }; if (fn === 'char') return { ...fiche }; return null; } };
  const send = (res, code, body) => { res.code = code; res.body = body; };
  let t = 1e6;
  const route = hsRoutes({ getCrawl: () => crawl, send, cors: {}, validKey: k => /^(eu|us)\/[a-z0-9-]+$/.test(k), regions: ['eu', 'us'], now: () => t });
  const get = async path => {
    const res = { code: 0, headers: {}, writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { this.raw = b; } };
    await route({ method: 'GET', headers: {} }, res, new URL('https://api.dropamine.app' + path));
    return res.body ?? JSON.parse(res.raw.toString());
  };
  assert.equal((await get('/hs/wrapped?k=eu/juana-balatro')).render, null);
  await new Promise(r => setTimeout(r, 20));
  fiche.render = R;   // média lu juste après (crawl.seen)
  // le deuxième essai de la bande (minuterie, 45 s) est simulé par une visite de la bande avec une autre clé de cache
  const L0 = await get('/hs/wrapped-latest?r=eu'); assert.equal(L0.items[0].render, null, 'pas encore : délai de 45 s');
  assert.equal((await get('/hs/wrapped?k=eu/juana-balatro')).render, null);
  t += 46e3; await get('/hs/wrapped-latest?r=us'); await new Promise(r => setTimeout(r, 20));   // deuxième essai (45 s)
  assert.equal((await get('/hs/wrapped?k=eu/juana-balatro')).render, R, 'réponse en cache complétée depuis la bande');
  assert.equal((await get('/hs/wrapped-latest?r=all')).items[0].render, R);
});
