// 30/11 : calculs lourds sortis du fil du relevé (Score global, en attente, guildes, comptes) ; écriture par lots sans trou.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openCrawlDb, saveChar, addChars } from './crawl.mjs';
import { computeScores, scoreCompute, scoreApply, pendingCompute, pendingApply, refreshPending } from './hs-stats.mjs';
import { refreshGuilds, guildsCompute, guildsApply } from './hs-index.mjs';

const today = 20800;
const P = (i, o = {}) => ({ key: `eu/p-${i}`, region: 'eu', slug: `p-${i}`, name: 'x', surname: 'y', level: 30 + (i % 31), total: 500 + i * 7 % 900, rulesetId: 1, classId: 1 + (i % 9),
  defense: 100 + i % 200, weaponList: [], professions: [{ id: 164, skill: i % 300 }], stats: { hk: i, kills: i * 3 }, guild: { name: 'G' + (i % 5), slug: 'g' + (i % 5) }, ...o });
function world(n = 60) {
  const db = openCrawlDb(':memory:');
  for (let i = 0; i < n; i++) saveChar(db, P(i), today);
  addChars(db, Array.from({ length: 30 }, (_, i) => ({ key: `eu/u-${i}`, level: 20 + i, gkey: 'eu/g' + (i % 5) })), 'guild', today);
  db.exec('CREATE TABLE IF NOT EXISTS scp (key TEXT PRIMARY KEY, c TEXT NOT NULL)');
  return db;
}
const scoreRows = db => db.prepare("SELECT key, v, region, rs FROM sk WHERE skill = 'score' ORDER BY key").all();
const scpRows = db => db.prepare('SELECT key, c FROM scp ORDER BY key').all();

test('Score global : calcul seul + écriture par lots = même résultat que l’ancien calcul d’un bloc', async () => {
  const a = world(), b = world();
  computeScores(a);
  await scoreApply(b, scoreCompute(b), { batch: 7, yieldFn: async () => {} });
  assert.deepEqual(scoreRows(b), scoreRows(a)); assert.deepEqual(scpRows(b), scpRows(a));
  assert.equal(scoreRows(a).length, 60);
});

test('Score global par lots : à chaque pause, aucun personnage absent ni en double (jamais vide ni à moitié rempli)', async () => {
  const db = world();
  computeScores(db);   // classement déjà là
  for (let i = 0; i < 60; i++) saveChar(db, P(i, { total: 900 + i }), today + 1);   // les valeurs changent
  saveChar(db, P(99), today + 1);   // un nouveau
  const r = scoreCompute(db);
  let checks = 0;
  await scoreApply(db, r, { batch: 5, yieldFn: async () => {
    const rows = scoreRows(db), keys = rows.map(x => x.key);
    assert.equal(new Set(keys).size, keys.length, 'aucun doublon');
    assert.ok(rows.length >= 60, `jamais moins que l'ancien classement (${rows.length})`);
    checks++;
  } });
  assert.ok(checks > 5, 'plusieurs lots');
  assert.equal(scoreRows(db).length, 61);
  db.exec("DELETE FROM chars WHERE key = 'eu/p-99'; DELETE FROM sk WHERE key = 'eu/p-99' AND skill != 'score'");
  await scoreApply(db, scoreCompute(db), { batch: 5, yieldFn: async () => {} });
  assert.equal(scoreRows(db).length, 60, 'qui n’a plus de score est retiré à la fin');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM scp WHERE key = 'eu/p-99'").get().n, 0);
});

test('en attente d’armurerie et guildes : calcul seul + écriture = même résultat qu’avant', async () => {
  const a = world(), b = world();
  refreshGuilds(a); guildsApply(b, guildsCompute(b));
  assert.deepEqual(b.prepare('SELECT * FROM gagg ORDER BY key, rs').all(), a.prepare('SELECT * FROM gagg ORDER BY key, rs').all());
  refreshPending(a, true);
  const ch = pendingCompute(b, true); assert.ok(ch.length > 0);
  await pendingApply(b, ch, { batch: 4, yieldFn: async () => {} });
  const prs = db => db.prepare('SELECT key, prs FROM chars WHERE data IS NULL ORDER BY key').all();
  assert.deepEqual(prs(b), prs(a));
  assert.deepEqual(pendingCompute(b, false), [], 'plus rien à changer ensuite');
});

test('branchement : calculs dans le fil des statistiques, écriture dans le relevé, repli si rien n’arrive', () => {
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const cr = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  for (const j of ['counts', 'guilds', 'scores', 'pending']) assert.match(sw, new RegExp(`job\\('${j}'`), j);
  assert.match(srv, /m\.type === 'job'/); assert.match(srv, /crawlCall = call;/);
  for (const f of ['applyCounts', 'applyScores', 'applyPending', 'applyGuilds']) assert.ok(cr.includes(f), f);
  assert.match(cr, /if \(Date\.now\(\) - jobsAt\.scores < 45 \* 60e3\) return;/, 'repli : ancien calcul si le fil des statistiques se tait');
  assert.match(cr, /ROSTER_BATCH/, 'listes de guilde par lots');
});

test('démarrage : le repli n’a lieu que si le fil des statistiques n’a rien envoyé dans le délai (pas juste après un redémarrage)', () => {
  const cr = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(cr, /const jobsAt = \{ scores: Date\.now\(\), guilds: Date\.now\(\), counts: Date\.now\(\) \};/);
  assert.match(cr, /if \(Date\.now\(\) - jobsAt\.counts <= COUNTS_ORPHAN\) return \{\};/, 'premiers comptes : attendus du fil des statistiques (02/12 : 30 min)');
});

test('historique : r = 1 pour une lecture complète (jamais écrasé par une lecture légère du même jour), ll = dernière connexion ; servis', async () => {
  const { charByKey, allPlayers, buildExportGz } = await import('./crawl.mjs');
  const { gunzipSync } = await import('node:zlib');
  const db = openCrawlDb(':memory:');
  saveChar(db, P(1, { lastLogin: 1000 }), today - 1);                       // lecture complète
  saveChar(db, P(1, { lastLogin: 1000 }), today, Date.now(), { full: false }); // lendemain : lecture légère (recopie)
  saveChar(db, P(1, { lastLogin: 2000 }), today + 1);                       // complète
  saveChar(db, P(1, { lastLogin: 2000 }), today + 1, Date.now(), { full: false });   // même jour : légère ensuite
  const h = charByKey(db, 'eu/p-1').history;
  assert.deepEqual(h.map(x => [x.r ?? 0, x.ll]), [[1, 1000], [0, 1000], [1, 2000]], 'r et ll par point ; le complet du jour reste r = 1');
  assert.deepEqual(allPlayers(db)[0].history.map(x => x.r ?? 0), [1, 0, 1]);
  assert.deepEqual(JSON.parse(gunzipSync(buildExportGz(db, {}, 0)).toString()).players[0].history.map(x => x.r ?? 0), [1, 0, 1], 'export aussi');
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /saveChar\(db, same, dayOf\(\), Date\.now\(\), \{ full: false \}\)/, 'la lecture légère écrit r = 0');
});
