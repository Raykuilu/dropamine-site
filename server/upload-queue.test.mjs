// File d'attente de l'appli et regroupement : conflits avec le site, retraits, pannes, redémarrage (14/12)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { applyClaim, applyHuntEdit, applyRelease, hsChecksum, sealRegistry } from './lib.mjs';
import { makeUploadLine, mergeEntry } from './upload.mjs';
import { claimRows, flushUploads } from './upload-flush.mjs';
import { makeGithubFiles } from './github-files.mjs';
import { cleanKeys, makeFlusher, makeUploadQueue, pendingRows } from './upload-queue.mjs';

const K = 'eu/ray-kuilu', O = 'bnet:a', KEY = createHash('sha256').update('essai').digest(), MIN = 60e3;
const fiche = (d, o = {}) => ({ weapons: 1, defense: d, level: 60, ...o }), col = (...items) => ({ x: items.length, y: 99, dungeons: [], items });
const ligne = o => { const f = { n: 'Ray', r: 'eu', l: 60, w: '43=300', p: '356=120', d: 300, v: '3.17.0', t: 1000, ...o }, s = Object.entries(f).map(([k, v]) => `${k}=${v}`).join(';'); return `DROP:HS2:${s};c=${hsChecksum(s)}`; };
const CHARS = new Map([[K, { key: K, name: 'Ray', level: 60, region: 'eu' }]]);

// GitHub en mémoire : mêmes règles (empreinte exigée, 409 sinon, contenu vide au-delà de 1 Mo)
function faux({ registry = { characters: [], owners: {}, optout: [] }, uploads = {} } = {}) {
  const sha = t => createHash('sha1').update(t).digest('hex'), G = { files: {}, blobs: {}, commits: [], down: false, avantPut: null, calls: 0 };
  const set = (p, t) => { G.files[p] = t; G.blobs[sha(t)] = t; };
  set('data/registry.json', JSON.stringify(sealRegistry(KEY, registry))); set('data/uploads.json', JSON.stringify(uploads));
  const rep = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => body });
  G.gh = async (path, init = {}) => {
    G.calls++; if (G.down) return rep(503, {});
    if (path.startsWith('/git/blobs/')) return rep(200, G.blobs[path.slice(11)]);
    const p = path.slice(10).split('?')[0]; if (p === G.panne) return rep(503, {});
    if (init.method !== 'PUT') { const t = G.files[p]; return rep(200, { sha: sha(t), content: Buffer.byteLength(t) > 1024 * 1024 ? '' : Buffer.from(t).toString('base64') }); }
    if (G.avantPut) { const f = G.avantPut; G.avantPut = null; await f(p); }
    const b = JSON.parse(init.body); if (b.sha !== sha(G.files[p])) return rep(409, {});
    set(p, Buffer.from(b.content, 'base64').toString('utf8')); G.commits.push([p, b.message]); return rep(200, {});
  };
  return G;
}
function monde(o) {
  const dir = mkdtempSync(join(tmpdir(), 'file-')), file = join(dir, 'uploads.db'), W = { t: Date.parse('2026-12-14T15:00:00Z'), pub: 0, on: true, G: faux(o) }, now = () => W.t, sleep = async () => {};
  const files = () => makeGithubFiles({ gh: W.G.gh, dataKey: KEY, sleep });
  const open = () => { W.q = makeUploadQueue(file, { now }); W.ro = new DatabaseSync(file, { readOnly: true }); W.f = makeFlusher({ queue: W.q, now, isOn: () => W.on, everyMin: () => 30, publish: () => { W.pub++; },
    run: () => flushUploads({ files: files(), rows: () => { const r = pendingRows(W.ro); W.lu?.(); return r; }, clean: () => cleanKeys(W.ro) }) }); };
  const close = () => { W.ro.close(); W.q.close(); }; open();
  const reg = (fn, m) => files().updateFile('data/registry.json', undefined, fn, m), upl = (fn, m) => files().updateFile('data/uploads.json', {}, fn, m);
  Object.assign(W, { file, files, reg, upl, relance() { close(); open(); }, end() { close(); rmSync(dir, { recursive: true, force: true }); },
    put: (entry, key = K, owner = O) => W.q.put({ key, owner, h: JSON.stringify(entry), entry }), flush: async () => { W.t += 31 * MIN; await W.f.tick(); },
    // écritures du site, comme dans server.mjs
    coller: o2 => makeUploadLine({ updateRegistry: reg, updateUploads: upl, log() {}, refreshSite() {}, guard: W.q.guard })(ligne(o2), { characters: CHARS, owner: O, battletag: 'Ray#1' }),
    async retirer() { const r = await W.q.guard([K], 'out', () => reg(x => applyRelease(x, [K], CHARS), 'remove'), x => x.done); await upl(u => { const n = { ...u }, changed = K in n; delete n[K]; return { registry: n, changed }; }, 'remove line'); return r; },
    inscrire: () => W.q.guard([K], 'claim', () => reg(x => applyClaim(x, [K], O, CHARS), 'claim'), x => x.done),
    chasse: items => W.q.guard([K], 'hunt', async absorb => { await reg(x => applyClaim(x, [K], O, CHARS), 'claim'); return upl(u => { const w = absorb(u, K), out = applyHuntEdit(w, K, items); return w === u ? out : { ...out, changed: true }; }, 'hunt'); }),
    uploads: async () => (await files().readFile('data/uploads.json')).data, registry: async () => (await files().readFile('data/registry.json')).data });
  return W;
}
const essai = (nom, fn, o) => test(nom, async () => { const W = monde(o); try { await fn(W); } finally { W.end(); } });

essai('regroupement : un commit par fichier et une publication pour tous ; rien de neuf : aucun commit ; au plus un par 30 min', async W => {
  for (let i = 0; i < 50; i++) W.put(fiche(i), `eu/p${i}-x`, 'bnet:' + (i % 7));
  await W.f.tick(); assert.deepEqual(W.G.commits.map(c => c[0]), ['data/registry.json', 'data/uploads.json']); assert.ok(W.G.commits.every(c => c[1].endsWith('[skip ci]'))); assert.equal(W.pub, 1);
  const r = await W.registry(), u = await W.uploads(); assert.equal(r.characters.length, 50); assert.equal(r.owners['eu/p8-x'], 'bnet:1'); assert.equal(u['eu/p49-x'].defense, 49); assert.equal(W.q.waiting().pending, 0);
  const n = W.G.calls; W.t += 31 * MIN; assert.equal(W.f.tick(), null); assert.equal(W.G.calls, n, 'rien en attente : pas un appel GitHub');
  W.put(fiche(0), 'eu/p0-x', 'bnet:0'); await W.f.tick(); assert.equal(W.G.commits.length, 2, 'même contenu : rien à écrire'); assert.deepEqual([W.pub, W.q.waiting().pending], [1, 0]);
  W.put(fiche(7), 'eu/p0-x', 'bnet:0'); W.t += 29 * MIN; assert.equal(W.f.tick(), null); W.relance(); assert.equal(W.f.tick(), null, 'délai gardé au redémarrage'); W.t += MIN; await W.f.tick(); assert.equal(W.G.commits.length, 3, 'déjà inscrit : registre pas réécrit');
  assert.deepEqual([W.f.status().flush.characters, W.f.status().flush.ok, W.f.status().pending], [1, true, 0]);
});
essai('GitHub en panne puis redémarrage : tout est gardé, nouvel essai après 5 min ; âge du plus ancien visible', async W => {
  W.put(fiche(1)); W.G.down = true; await W.f.tick(); assert.deepEqual([W.q.waiting().pending, W.f.status().flush.ok, W.pub], [1, false, 0]);
  W.t += 4 * MIN; assert.equal(W.f.tick(), null); W.relance(); W.t += 2 * MIN; W.put(fiche(2)); assert.equal(W.f.status().oldestMin, 6);
  W.G.down = false; await W.f.tick(); assert.deepEqual([(await W.uploads())[K].defense, W.q.waiting().pending, W.pub], [2, 0, 1]);
});
essai('registre écrit puis panne avant la ligne : le prochain essai finit, sans réécrire le registre', async W => {
  W.put(fiche(1)); W.G.panne = 'data/uploads.json'; await W.flush(); assert.deepEqual([W.G.commits.map(c => c[0]), W.q.waiting().pending, W.pub], [['data/registry.json'], 1, 0]);
  W.G.panne = null; await W.flush(); assert.deepEqual([W.G.commits.map(c => c[0]), W.q.waiting().pending, W.pub], [['data/registry.json', 'data/uploads.json'], 0, 1]); assert.equal((await W.uploads())[K].defense, 1);
});
essai('éteint : rien ne part, rien n’est perdu ; rallumé : envoyé', async W => {
  W.put(fiche(1)); W.on = false; await W.flush(); assert.equal(W.G.calls, 0); W.on = true; await W.flush(); assert.equal((await W.uploads())[K].defense, 1);
});
essai('deux PC avant le même regroupement : la plus récente gagne, les collections s’additionnent', async W => {
  W.put(fiche(1, { collection: col(1, 2) })); W.put(fiche(2, { collection: col(2, 3) })); await W.flush();
  const e = (await W.uploads())[K]; assert.deepEqual([e.defense, e.collection.items], [2, [1, 2, 3]]);
});
essai('ligne collée pendant qu’une ligne de l’appli attend : la collée gagne, la collection de l’appli n’est pas perdue', async W => {
  W.put(fiche(1, { collection: col(1, 2) })); await W.coller({ d: 300, ct: '1~99', ci: '9' });
  let e = (await W.uploads())[K]; assert.deepEqual([e.defense, e.collection.items], [300, [1, 2, 9]]); assert.equal(W.q.waiting().pending, 0); assert.equal(W.q.lineOf(K), null);
  await W.flush(); assert.equal((await W.uploads())[K].defense, 300); W.put(fiche(5)); await W.flush(); assert.equal((await W.uploads())[K].defense, 5, 'ligne de l’appli plus récente');
});
essai('ligne collée refusée par GitHub : la ligne de l’appli attend toujours', async W => {
  W.put(fiche(1)); W.G.down = true; await assert.rejects(W.coller()); assert.equal(W.q.waiting().pending, 1); W.G.down = false; await W.flush(); assert.equal((await W.uploads())[K].defense, 1);
});
essai('ligne de l’appli reçue pendant une écriture du site : elle attend, puis passe par-dessus', async W => {
  W.put(fiche(1)); W.G.avantPut = async () => { W.put(fiche(7)); assert.equal(pendingRows(W.ro).length, 0, 'personnage retenu'); }; await W.coller();
  assert.equal((await W.uploads())[K].defense, 300); assert.equal(W.q.waiting().pending, 1); await W.flush(); assert.equal((await W.uploads())[K].defense, 7);
});
essai('même chose pour un personnage encore inconnu de la file', async W => {
  W.G.avantPut = async () => { W.put(fiche(7)); assert.equal(pendingRows(W.ro).length, 0); }; await W.coller(); assert.equal(pendingRows(W.ro).length, 1);
});
// une écriture du site qui tombe à chaque étape du regroupement (juste avant l'écriture du registre, puis de la ligne)
for (const etape of ['data/registry.json', 'data/uploads.json']) {
  const pendant = (W, f) => { const guet = async p => { if (p === etape) await f(); else W.G.avantPut = guet; }; W.G.avantPut = guet; };
  essai(`ligne collée pendant un regroupement (${etape}) : la collée gagne`, async W => {
    W.put(fiche(1)); pendant(W, () => W.coller()); await W.flush(); await W.flush(); assert.equal((await W.uploads())[K].defense, 300); assert.equal(W.q.waiting().pending, 0);
  });
  essai(`retrait pendant un regroupement (${etape}) : jamais réinscrit, ligne effacée`, async W => {
    W.put(fiche(1)); W.put(fiche(3), 'eu/b-x', 'bnet:b'); pendant(W, () => W.retirer()); await W.flush(); await W.flush();
    const r = await W.registry(), u = await W.uploads(); assert.deepEqual([r.optout, r.characters], [[K], ['eu/b-x']]); assert.equal(u[K], undefined); assert.equal(u['eu/b-x'].defense, 3); assert.ok(W.q.isOut(K)); assert.equal(W.q.waiting().pending, 0);
  });
}
essai('retrait dont l’effacement passe avant l’écriture du regroupement : la ligne revenue est nettoyée au suivant', async W => {
  W.put(fiche(1)); const v = W.q.begin(); await W.q.guard([K], 'out', () => W.reg(x => applyRelease(x, [K], CHARS), 'x'), r => r.done);
  await W.upl(u => ({ registry: { ...u, [K]: fiche(1) }, changed: true }), 'regroupement en retard'); await W.q.settle({ optout: [] }, v); W.q.end();
  assert.ok(W.q.isOut(K), 'liste périmée ignorée'); assert.equal(W.q.waiting().clean, 1); await W.flush(); assert.equal((await W.uploads())[K], undefined); assert.equal(W.q.waiting().clean, 0);
});
essai('retrait, puis réinscription et ligne collée pendant un regroupement : la fiche voulue reste', async W => {
  W.put(fiche(1)); const guet = async p => { if (p !== 'data/uploads.json') { W.G.avantPut = guet; return; } await W.retirer(); await W.inscrire(); await W.coller(); }; W.G.avantPut = guet;
  await W.flush(); await W.flush(); assert.equal((await W.uploads())[K].defense, 300); assert.deepEqual((await W.registry()).optout, []); assert.ok(!W.q.isOut(K));
});
essai('retrait dans le registre inconnu de la base locale : ligne jetée, refus immédiat ensuite', async W => {
  W.put(fiche(1)); await W.flush(); assert.deepEqual(W.G.commits, []); assert.ok(W.q.isOut(K)); assert.equal(W.q.waiting().pending, 0); await W.inscrire(); assert.ok(!W.q.isOut(K));
}, { registry: { characters: [], owners: {}, optout: [K] } });
essai('chasse choisie sur le site pendant qu’une ligne attend : la liste du site gagne, le reste de la ligne est gardé', async W => {
  W.put(fiche(4, { hunt: [{ id: 1, name: 'A', tries: 5, drops: 0 }], collection: col(8) })); await W.chasse([{ id: 2, name: 'B' }]); await W.flush();
  const e = (await W.uploads())[K]; assert.deepEqual([e.defense, e.hunt.map(h => h.id), e.collection.items], [4, [2], [8]]); assert.equal(W.q.waiting().pending, 0); assert.ok(W.q.lineOf(K));
  W.put(fiche(5)); await W.chasse([{ id: 2, name: 'B' }]); assert.equal((await W.uploads())[K].defense, 5, 'liste inchangée : la ligne en attente est quand même écrite');
});
test('claimRows : même résultat qu’applyClaim ; fichier au-delà de 1 Mo relu ; absorb sans ligne en attente ne change rien', async () => {
  const reg = { characters: ['EU/Vieux-x'], owners: { 'eu/vieux-x': 'bnet:z' }, optout: ['eu/non-x'], autre: 1 }, rows = ['eu/a-x', 'eu/vieux-x'].map((key, seq) => ({ key, seq, owner: O }));
  assert.deepEqual(claimRows(reg, rows).registry, applyClaim(reg, rows.map(r => r.key), O, new Map(rows.map(r => [r.key, { level: 60 }]))).registry); assert.deepEqual(reg.characters, ['EU/Vieux-x']);
  const G = faux({ uploads: { x: 'é'.repeat(600e3) } }), f = makeGithubFiles({ gh: G.gh, dataKey: KEY }); await f.updateFile('data/uploads.json', {}, u => ({ registry: { ...u, y: 1 }, changed: true }), 'm'); const { data } = await f.readFile('data/uploads.json'); assert.deepEqual([data.x.length, data.y], [600e3, 1]);
  const W = monde(); try { const u = {}; await W.q.guard([K], 'line', async absorb => { assert.equal(absorb(u, K), u); }); } finally { W.end(); }
});
test('vrai fil uploads-worker.mjs sur un faux GitHub local : publié, puis échec propre sans jeton dans le message', async () => {
  const W = monde(), jeton = 'jeton-d-essai'; let auth = null;
  const srv = createServer(async (req, res) => { auth = req.headers.authorization; let b = ''; for await (const c of req) b += c; const r = await W.G.gh(req.url.replace('/repos/a/b', ''), { method: req.method, body: b }); res.writeHead(r.status); res.end(JSON.stringify(await r.json())); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const go = () => new Promise((ok, ko) => { const w = new Worker(new URL('./uploads-worker.mjs', import.meta.url), { workerData: { file: W.file, repo: 'a/b', token: jeton, dataKey: KEY, base: `http://127.0.0.1:${srv.address().port}` } }); w.once('message', ok); w.once('error', ko); });
  try {
    W.put(fiche(9)); const m = await go(); assert.ok(m.ok, m.error); assert.deepEqual([m.r.registry, m.r.uploads, m.r.done.length, auth], [true, true, 1, 'Bearer ' + jeton]); assert.equal((await W.uploads())[K].defense, 9);
    W.G.down = true; const e = await go(); assert.equal(e.ok, false); assert.ok(!JSON.stringify(e).includes(jeton));
  } finally { srv.close(); srv.closeAllConnections(); W.end(); }
});
test('mergeEntry : reprendre ce qui attend puis écrire = les deux écritures dans l’ordre', () => {
  const a = fiche(1, { collection: col(1) }), b = fiche(2, { collection: col(2) }), u = { [K]: fiche(0, { collection: col(3) }) };
  assert.deepEqual(mergeEntry(mergeEntry(u, K, a).registry, K, b).registry[K].collection.items, [1, 2, 3]);
});
