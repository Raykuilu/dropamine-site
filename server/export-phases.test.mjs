// 11/12 (P1, demande du CHEF) : temps par phase de l'export (/hs/status export.phases), sans changer un octet de l'export
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openCrawlDb, saveChar, buildExportGz, exportPhases } from './crawl.mjs';

test('export : mêmes octets avec ou sans mesure ; phases en ms entières, fiches comptées, taille compressée', () => {
  const db = openCrawlDb(':memory:');
  const P = (i, t) => ({ key: `eu/m-${i}`, region: 'eu', slug: `m-${i}`, name: 'x', surname: 'y', level: 40, total: t, rulesetId: 1, classId: 1, defense: 200, weaponList: [], professions: [], stats: { hk: i } });
  for (let i = 0; i < 7; i++) { saveChar(db, P(i, 900), 20799); saveChar(db, P(i, 950 + i), 20800); }
  const plain = buildExportGz(db, { a: 1 }, 0), prof = exportPhases(), measured = buildExportGz(db, { a: 1 }, 0, prof);
  assert.equal(gunzipSync(measured).toString(), gunzipSync(plain).toString());
  assert.equal(prof.n, 7);
  assert.equal(prof.bytes, measured.length);
  for (const k of ['score', 'rows', 'parse', 'hist', 'assemble', 'json', 'gzip']) assert.ok(Number.isInteger(prof[k]) && prof[k] >= 0, k);
  assert.equal(JSON.parse(gunzipSync(measured).toString()).players.length, 7);
});

test('export : phases envoyées par le fil des statistiques et montrées dans /hs/status (export.phases, 6 derniers exports)', () => {
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8'), srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(sw, /buildExportGz\(base\(\), m\.status \?\? null, at, prof, h, nd, sink\)/);
  assert.match(sw, /type: 'export:prof', phases:/);
  assert.match(srv, /m\.type === 'export:prof'\) \{ EXPORT_PHASES\.push\(m\.phases\); if \(EXPORT_PHASES\.length > 6\)/);
  assert.match(srv, /phases: EXPORT_PHASES \}; r\.growth = growthAlerts\(EXPORT_PHASES\);/);
});

test('export (rg17) : historique lu sur une 2e connexion, mêmes octets ; raw = taille du texte avant compression', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const { DatabaseSync } = await import('node:sqlite');
  const dir = mkdtempSync(join(tmpdir(), 'rg17-')), file = join(dir, 'c.db');
  try {
    const db = openCrawlDb(file);
    const P = (i, t) => ({ key: `eu/m-${i}`, region: 'eu', slug: `m-${i}`, name: 'x', surname: 'y', level: 40, total: t, rulesetId: 1, classId: 1, defense: 200, weaponList: [], professions: [], stats: { hk: i } });
    for (let i = 0; i < 5; i++) { saveChar(db, P(i, 900), 20799); saveChar(db, P(i, 950 + i), 20800); }
    const plain = buildExportGz(db, null, 0);
    const h = new DatabaseSync(file, { readOnly: true }), prof = exportPhases();
    const two = buildExportGz(db, null, 0, prof, h); h.close();
    const txt = gunzipSync(two).toString();
    assert.equal(txt, gunzipSync(plain).toString());
    assert.equal(prof.raw, txt.length);
    assert.ok(JSON.parse(txt).players.every(p => p.history.length === 2));
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('export (rg17) : connexion de l\'historique avec son cache, toujours fermée (même après une erreur)', async () => {
  const { withHistConn, EXPORT_HIST_CACHE_KB, EXPORT_CHARS_CACHE_KB } = await import('./stats-build.mjs');
  const { DatabaseSync } = await import('node:sqlite');
  assert.ok(EXPORT_CHARS_CACHE_KB + EXPORT_HIST_CACHE_KB <= 180 * 1024);   // mémoire : ≈ 168 Mo pendant l'export (128 avant)
  let conn;
  const open = () => (conn = new DatabaseSync(':memory:'));
  assert.equal(withHistConn(open, EXPORT_HIST_CACHE_KB, h => h.prepare('PRAGMA cache_size').get().cache_size), -EXPORT_HIST_CACHE_KB);
  assert.equal(conn.isOpen, false);
  assert.throws(() => withHistConn(open, 1024, () => { throw new Error('boom'); }), /boom/);
  assert.equal(conn.isOpen, false);
});

test('croissance : alerte sur la taille décompressée de l\'export (450 Mo) et sur sa durée (15 min)', async () => {
  const { growthAlerts, GROWTH } = await import('./growth.mjs');
  assert.deepEqual(growthAlerts([]), []);
  assert.deepEqual(growthAlerts([{ raw: 300e6, ms: 60e3 }]), []);
  const a = growthAlerts([{ raw: 1, ms: 1 }, { raw: 543273845, ms: 660105 }]);
  assert.deepEqual(a.map(x => x.k), ['export.raw']);
  assert.equal(a[0].max, GROWTH.V8_MAX);
  assert.deepEqual(growthAlerts([{ raw: 0, ms: 16 * 60e3 }]).map(x => x.k), ['export.ms']);
});

test('export (rg18) : copie privée de l\'historique, mêmes octets même si la base est écrite ensuite ; vraie table intacte', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const { DatabaseSync } = await import('node:sqlite'); const { copyHist } = await import('./stats-build.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'rg18-')), file = join(dir, 'c.db');
  let db, h;
  try {
    db = openCrawlDb(file);
    const P = (i, t) => ({ key: `eu/m-${i}`, region: 'eu', slug: `m-${i}`, name: 'x', surname: 'y', level: 40, total: t, rulesetId: 1, classId: 1, defense: 200, weaponList: [], professions: [], stats: { hk: i } });
    for (const d of [20799, 20800]) for (let i = 4; i >= 0; i--) saveChar(db, P(i, 900 + d - 20799 + i), d);
    const plain = gunzipSync(buildExportGz(db, null, 0)).toString(), n = db.prepare('SELECT COUNT(*) AS n FROM hist').get().n;
    h = new DatabaseSync(file, { readOnly: true });
    assert.equal(copyHist(h, 1024), true);
    db.prepare('DELETE FROM hist WHERE key = ?').run('eu/m-1');
    assert.equal(gunzipSync(buildExportGz(db, null, 0, null, h)).toString(), plain);
    assert.equal(h.prepare('SELECT COUNT(*) AS n FROM main.hist').get().n, n - 2);
    h.close(); h = new DatabaseSync(':memory:');   // pas de table hist : échec signalé, pas d'exception
    const logs = []; assert.equal(copyHist(h, 1024, (...a) => logs.push(a)), false); assert.equal(logs.length, 1);
    assert.equal(h.prepare("SELECT COUNT(*) AS n FROM sqlite_temp_master WHERE name = 'hist'").get().n, 0);
  } finally { try { h?.close(); } catch {} try { db?.close(); } catch {} rmSync(dir, { recursive: true, force: true }); }
  assert.match(readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8'), /prof\.copied = copyHist\(h, EXPORT_HIST_CACHE_KB\)/);
});

test('export en flux (15/12, mémoire) : mêmes octets écrits dans le fichier, .part renommé, export vide ou en erreur : rien ne remplace l’ancien', async () => {
  const { mkdtempSync, rmSync, writeFileSync, existsSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const { writeExportFile } = await import('./export-file.mjs');
  const db = openCrawlDb(':memory:');
  const P = i => ({ key: `eu/f-${i}`, region: 'eu', slug: `f-${i}`, name: 'x', surname: 'y', level: 40, total: 900 + i, rulesetId: 1, classId: 1, defense: 200, weaponList: [], professions: [], stats: {} });
  for (let i = 0; i < 30; i++) saveChar(db, P(i), 20800);
  const dir = mkdtempSync(join(tmpdir(), 'expf-')), f = join(dir, 'all.gz');
  try {
    const plain = buildExportGz(db, { a: 1 }, 0), prof = exportPhases();
    const n = writeExportFile(f, sink => buildExportGz(db, { a: 1 }, 0, prof, db, null, sink));
    assert.equal(n, readFileSync(f).length); assert.equal(prof.bytes, n);
    assert.equal(gunzipSync(readFileSync(f)).toString(), gunzipSync(plain).toString());
    assert.ok(!existsSync(f + '.part'));
    writeFileSync(f, 'ancien');
    assert.throws(() => writeExportFile(f, () => { throw new Error('boum'); }), /boum/);
    assert.throws(() => writeExportFile(f, () => 0), /export vide/);
    assert.equal(readFileSync(f, 'utf8'), 'ancien'); assert.ok(!existsSync(f + '.part'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
