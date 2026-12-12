// 12/12 (rg19) : export allégé /hs/all.ndjson.gz, écrit en même temps qu'all.gz (export-ndjson.mjs), fiches courtes (export-format.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { openCrawlDb, saveChar, buildExportGz } from './crawl.mjs';
import { compactPoints, leanPlayer, parseNdjsonBuf, wantsFull, FULL_TOP } from './export-format.mjs';
import { makeNdjsonWriter } from './export-ndjson.mjs';
import { hsRoutes } from './hs-routes.mjs';

const dir = () => mkdtempSync(join(tmpdir(), 'nd-'));
const read = f => parseNdjsonBuf(gunzipSync(readFileSync(f)));
const P = (i, x = {}) => ({ key: `eu/m-${i}`, region: 'eu', slug: `m-${i}`, name: 'x', surname: 'é\n', level: 40, total: 900 + i, rulesetId: 1, classId: 1, class: 'Mage', race: 'Nain', defense: 200,
  weaponList: [{ id: 'bows', rank: 3 }], professions: [{ id: 165, name: 'Leatherworking', skill: 3, max: 300, recipes: 4 }], stats: { hk: i }, ...x });

test('écrit avec all.gz : all.gz inchangé, mêmes fiches, plusieurs blocs, en-tête et ligne de fin', () => {
  const db = openCrawlDb(':memory:'), d = dir(), f = join(d, 'all.ndjson.gz'), now = Date.now(), day = Math.floor(now / 864e5);
  for (let i = 0; i < 9; i++) { saveChar(db, P(i), day - 1); saveChar(db, P(i, { total: 950 + i }), day); }
  const nd = makeNdjsonWriter(f, { at: now, now, status: { read: 9 }, chunk: 500 });
  const gz = buildExportGz(db, { read: 9 }, now, null, db, nd), st = nd.finish();
  assert.ok(gz.equals(buildExportGz(db, { read: 9 }, now)));
  const all = JSON.parse(gunzipSync(gz).toString()), j = read(f);
  assert.equal(st.ok, true); assert.equal(st.n, 9); assert.equal(st.full, 9, 'sans Score : fiches entières');
  assert.equal(j.at, all.at); assert.deepEqual(j.status, all.status); assert.deepEqual(j.players, all.players);
  assert.ok(!existsSync(f + '.tmp')); rmSync(d, { recursive: true });
});

test('fiche entière : inscrit, sans Score, haut de liste ; sinon courte, sans toucher la fiche d’origine', () => {
  assert.ok(wantsFull(0, { r: 9e5 })); assert.ok(wantsFull(3, undefined)); assert.ok(wantsFull(3, { r: FULL_TOP })); assert.ok(!wantsFull(3, { r: FULL_TOP + 1 }));
  const p = P(1, { history: [1, 1, 1, 2].map((t, i) => ({ d: `2026-12-0${i + 1}`, t, s: {}, r: i % 2 })) }), was = JSON.stringify(p), o = leanPlayer(p);
  assert.equal(JSON.stringify(p), was);
  assert.equal(o.stats, undefined); assert.equal(o.weaponList, undefined); assert.equal(o.class, 'Mage', 'lu par les aperçus de liens');
  assert.deepEqual(o.professions, [{ id: 165, skill: 3, max: 300 }]); assert.deepEqual(o.history.map(h => h.d.slice(-2)), ['01', '03', '04']);
  assert.equal(compactPoints(undefined), undefined);
});

test('erreur d’écriture : signalée, jamais levée ; abandon : l’ancien fichier reste', () => {
  const warns = [], bad = makeNdjsonWriter(join(dir(), 'absent', 'x.gz'), { at: 0, warn: (...a) => warns.push(a.join(' ')) });
  bad.add(P(1), 0); assert.equal(bad.finish().ok, false); assert.equal(warns.length, 1);
  const f = join(dir(), 'x.gz'); writeFileSync(f, 'ancien');
  const w = makeNdjsonWriter(f, { at: 0 }); w.add(P(1), 0); w.abort();
  assert.equal(readFileSync(f, 'utf8'), 'ancien'); assert.ok(!existsSync(f + '.tmp'));
});

test('/hs/all.ndjson.gz : servi s’il est récent, 404 s’il est absent ou trop vieux (le build lit alors all.gz)', async () => {
  const f = join(dir(), 'all.ndjson.gz');
  const send = (res, code, body) => { res.writeHead(code); res.end(JSON.stringify(body)); };
  const route = hsRoutes({ getCrawl: () => ({ call: async () => null }), send, cors: {}, validKey: () => true, regions: ['eu', 'us'], ndjsonFile: f, ndjsonMaxAge: () => 60e3 });
  const srv = createServer((q, s) => route(q, s, new URL(q.url, 'http://x'))).listen(0); await once(srv, 'listening');
  const url = `http://127.0.0.1:${srv.address().port}/hs/all.ndjson.gz`;
  try {
    assert.equal((await fetch(url)).status, 404);
    const w = makeNdjsonWriter(f, { at: Date.now() }); w.add(P(1, { history: [] }), 0); w.finish();
    const r = await fetch(url); assert.equal(r.status, 200);
    assert.equal(parseNdjsonBuf(gunzipSync(Buffer.from(await r.arrayBuffer()))).players.length, 1);
    utimesSync(f, new Date(Date.now() - 61e3), new Date(Date.now() - 61e3));
    assert.equal((await fetch(url)).status, 404);
  } finally { srv.close(); }
});

test('branchement : le fil des statistiques écrit .state/all.ndjson.gz, la route le garde autant qu’all.gz', () => {
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8'), srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(sw, /catch \(err\) \{ nd\.abort\(\); throw err; \}\s+prof\.nd = nd\.finish\(\);/);
  assert.match(srv, /ndjsonFile: STATE_DIR \+ 'all\.ndjson\.gz', ndjsonMaxAge: \(\) => exportTtl\(/);
});
