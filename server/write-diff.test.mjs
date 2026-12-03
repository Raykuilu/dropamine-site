// 03/12 : écriture des scores et des guildes : seules les lignes qui changent sont réécrites, par petits lots avec une pause,
// sans checkpoint automatique pendant l'écriture ; le résultat reste celui de l'ancienne écriture d'un bloc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, saveChar, addChars } from './crawl.mjs';
import { computeScores, scoreCompute, scoreApply } from './hs-stats.mjs';
import { guildsCompute, guildsApply, guildsApplySliced } from './hs-index.mjs';
import { makeSlicer, holdCheckpoint, checkpointNow } from './slices.mjs';

const today = 20800;
const P = (i, o = {}) => ({ key: `eu/p-${i}`, region: 'eu', slug: `p-${i}`, name: 'x', surname: 'y', level: 30 + (i % 31), total: 500 + i * 7 % 900, rulesetId: i % 4 ? 1 : 3, classId: 1 + (i % 9),
  defense: 100 + i % 200, weaponList: [], professions: [{ id: 164, skill: i % 300 }], stats: { hk: i, kills: i * 3 }, guild: { name: 'G' + (i % 7), slug: 'g' + (i % 7) }, ...o });
function world(n = 80) {
  const db = openCrawlDb(':memory:');
  for (let i = 0; i < n; i++) saveChar(db, P(i), today);
  addChars(db, Array.from({ length: 20 }, (_, i) => ({ key: `eu/u-${i}`, level: 20 + i, gkey: 'eu/g' + (i % 7) })), 'guild', today);
  db.exec('CREATE TABLE IF NOT EXISTS scp (key TEXT PRIMARY KEY, c TEXT NOT NULL)');
  return db;
}
const sk = db => db.prepare("SELECT * FROM sk WHERE skill = 'score' ORDER BY key").all().map(r => ({ ...r }));
const scp = db => db.prepare('SELECT key, c FROM scp ORDER BY key').all().map(r => ({ ...r }));
const gagg = db => db.prepare('SELECT * FROM gagg ORDER BY key, rs').all().map(r => ({ ...r }));
const slicer = () => makeSlicer({ budgetMs: 0 });
const auto = db => Object.values(db.prepare('PRAGMA wal_autocheckpoint').get())[0];

test('scores : un second passage identique ne réécrit rien ; un changement ne réécrit que ce qui bouge', async () => {
  const a = world(), b = world();
  computeScores(a);
  let info = {};
  await scoreApply(b, scoreCompute(b), { batch: 9, pause: 0, slicer: slicer(), info });
  assert.deepEqual(sk(b), sk(a)); assert.deepEqual(scp(b), scp(a));
  assert.equal(info.written, 80); assert.equal(info.same, 0);
  info = {};
  await scoreApply(b, scoreCompute(b), { batch: 9, pause: 0, slicer: slicer(), info });
  assert.deepEqual({ written: info.written, scp: info.scp, removed: info.removed, same: info.same }, { written: 0, scp: 0, removed: 0, same: 80 });
  assert.deepEqual(sk(b), sk(a));
  // un personnage change de classe (sans changer de valeurs), un autre disparaît : seules leurs lignes bougent
  for (const db of [a, b]) {
    db.exec("UPDATE sk SET cls = 9 WHERE key = 'eu/p-5' AND skill != 'score'");
    db.exec("DELETE FROM chars WHERE key = 'eu/p-77'; DELETE FROM sk WHERE key = 'eu/p-77' AND skill != 'score'");
  }
  computeScores(a);
  info = {};
  await scoreApply(b, scoreCompute(b), { batch: 9, pause: 0, slicer: slicer(), info });
  assert.deepEqual(sk(b), sk(a)); assert.deepEqual(scp(b), scp(a));
  assert.equal(info.removed, 1);
  assert.ok(info.written >= 1 && info.written < 79, `réécrites : ${info.written}`);
});

test('scores : retirés en tête et en queue de l’ordre des clés, lot plus grand que la liste, liste vide', async () => {
  const db = world(30);
  await scoreApply(db, scoreCompute(db), { pause: 0, slicer: slicer() });
  const ins = db.prepare("INSERT INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES ('eu', 1, 'score', 50, ?, 1, 'HORDE', 0, 0)");
  for (const k of ['a/avant', 'zz/apres']) { ins.run(k); db.prepare('INSERT INTO scp (key, c) VALUES (?, ?)').run(k, '{}'); }
  const info = {};
  await scoreApply(db, scoreCompute(db), { batch: 1000, pause: 0, slicer: slicer(), info });
  assert.equal(info.removed, 2); assert.equal(info.written, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sk WHERE key IN ('a/avant', 'zz/apres')").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM scp WHERE key IN ('a/avant', 'zz/apres')").get().n, 0);
  await scoreApply(db, { rows: [], parts: [] }, { pause: 0, slicer: slicer() });
  assert.equal(sk(db).length, 0, 'plus personne : classement vidé, comme avant');
});

test('scores : à chaque pause, aucun personnage absent ni en double', async () => {
  const db = world();
  computeScores(db);
  db.exec("UPDATE sk SET v = 1000 - v WHERE skill = 'hk'");   // l'ordre des HK s'inverse : presque tous les scores bougent
  const r = scoreCompute(db); let checks = 0;
  const s = slicer(); const rest = s.rest;
  s.rest = async (l, ms) => { const keys = sk(db).map(x => x.key); assert.equal(new Set(keys).size, keys.length); assert.ok(keys.length >= 80); checks++; return rest(l, 0); };
  await scoreApply(db, r, { batch: 6, slicer: s });
  assert.ok(checks > 5, `pauses : ${checks}`);
});

test('scores : arrondi (option) : v gardé à n décimales, un second passage ne réécrit rien', async () => {
  const db = world();
  await scoreApply(db, scoreCompute(db), { round: 2, pause: 0, slicer: slicer() });
  for (const r of sk(db)) assert.equal(r.v, Math.round(r.v * 100) / 100);
  const info = {};
  await scoreApply(db, scoreCompute(db), { round: 2, pause: 0, slicer: slicer(), info });
  assert.equal(info.written, 0);
});

test('guildes : même résultat que l’écriture d’un bloc ; second passage sans écriture ; retirées et changées seulement', async () => {
  const a = world(), b = world();
  const g = guildsCompute(a);
  guildsApply(a, g);
  let info = {};
  assert.equal(await guildsApplySliced(b, g, { batch: 2, pause: 0, slicer: slicer(), info }), g.length);
  assert.deepEqual(gagg(b), gagg(a)); assert.equal(info.written, g.length);
  info = {};
  await guildsApplySliced(b, g, { batch: 2, pause: 0, slicer: slicer(), info });
  assert.deepEqual({ w: info.written, r: info.removed, s: info.same }, { w: 0, r: 0, s: g.length });
  const g2 = g.slice(1).map((r, i) => (i === 0 ? [...r.slice(0, 6), r[6] + 1, ...r.slice(7)] : r));
  guildsApply(a, g2); info = {};
  await guildsApplySliced(b, g2, { batch: 3, pause: 0, slicer: slicer(), info });
  assert.deepEqual(gagg(b), gagg(a));
  assert.deepEqual({ w: info.written, r: info.removed }, { w: 1, r: 1 });
});

test('checkpoint : coupé pendant l’écriture (scores et guildes en même temps), réglage d’origine rendu à la fin', async () => {
  const db = world();
  db.exec('PRAGMA wal_autocheckpoint = 777');
  const r1 = holdCheckpoint(db); assert.equal(auto(db), 0);
  const r2 = holdCheckpoint(db); r1(); r1(); assert.equal(auto(db), 0, 'l’autre écriture tourne encore');
  assert.equal(checkpointNow(db).ckLater, true);
  r2(); assert.equal(auto(db), 777);
  let during = null; const s = slicer(); const rest = s.rest;
  s.rest = async (l, ms) => { during ??= auto(db); return rest(l, 0); };
  const info = {};
  await scoreApply(db, scoreCompute(db), { batch: 10, slicer: s, info });
  assert.equal(during, 0); assert.equal(auto(db), 777);
  assert.ok(Number.isFinite(info.ckMs));
});
