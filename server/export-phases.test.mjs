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
  assert.match(sw, /buildExportGz\(base\(\), m\.status \?\? null, Date\.now\(\), prof\)/);
  assert.match(sw, /type: 'export:prof', phases:/);
  assert.match(srv, /m\.type === 'export:prof'\) \{ EXPORT_PHASES\.push\(m\.phases\); if \(EXPORT_PHASES\.length > 6\)/);
  assert.match(srv, /phases: EXPORT_PHASES \}/);
});
