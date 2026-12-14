// 02/12 (soir) : la purge par tranches laisse exactement la même base que purgeOld d'un bloc, sans relire de table entière.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, saveChar, purgeOld, purgeOldSliced } from './crawl.mjs';
import { crawlPlayer, CRAWL } from './crawl-lib.mjs';
import { makeSlicer } from './slices.mjs';

const api = (name, extra = {}) => ({ profile: { name, level: 60, character_class: { id: 1 }, race: { id: 1 }, faction: { type: 'ALLIANCE' }, guild: null, ...extra }, professions: null, equipment: null, statistics: null, achStats: null });
function build() {
  const db = openCrawlDb(':memory:');
  for (let i = 0; i < 40; i++) saveChar(db, crawlPlayer('eu', 'c' + i + '-x', api('C' + i)), 100 + (i % 20));
  db.exec(`UPDATE chars SET gone = 3, next_at = 90 WHERE key IN ('eu/c1-x', 'eu/c2-x')`);
  db.exec(`UPDATE chars SET data = NULL WHERE key = 'eu/c13-x'`);   // orpheline : lignes de sk sans fiche
  db.exec(`INSERT OR IGNORE INTO ms (key, what, region, rs, d) VALUES ('eu/c4-x', 'a', 'eu', 1, 50), ('eu/c4-x', 'b', 'eu', 1, 200), ('eu/c5-x', 'a', 'eu', 1, 10)`);
  return db;
}
const dump = db => Object.fromEntries(['chars', 'sk', 'hist', 'ms'].map(t => [t, db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2, 3`).all().map(r => JSON.stringify(r)).sort()]));

test('purge par tranches : même résultat que purgeOld', async () => {
  const today = 110 + CRAWL.KEEP_DAYS;
  const a = build(), b = build();
  const before = dump(a);
  purgeOld(a, today);
  const n = await purgeOldSliced(b, today, { slicer: makeSlicer(), page: 7 });
  assert.notDeepEqual(dump(a), before, 'la purge a bien quelque chose à faire');
  assert.ok(n.expired > 0 && n.retry === 2 && n.orphans >= 1, JSON.stringify(n));
  const da = dump(a), db_ = dump(b);
  for (const t of Object.keys(da)) assert.deepEqual(db_[t], da[t], t);
});

test('purge par tranches : aucune lecture de table entière', async () => {
  const db = build(), seen = [], prep = db.prepare.bind(db);
  db.prepare = sql => { seen.push(sql); return prep(sql); };
  await purgeOldSliced(db, 110 + CRAWL.KEEP_DAYS, { slicer: makeSlicer() });
  for (const q of new Set(seen)) {
    if (!/^\s*SELECT/.test(q)) continue;
    const args = (q.match(/\?/g) ?? []).map(() => 'a');
    const plan = prep('EXPLAIN QUERY PLAN ' + q).all(...args).map(r => r.detail).join(' | ');
    assert.doesNotMatch(plan, /^SCAN |\| SCAN (chars|sk|hist|ms)\b/, q + ' → ' + plan);
  }
});

test('purge par tranches : orphelins, une pause possible toutes les 8 fiches lues (03/12)', async () => {
  const db = build(), labels = [];
  await purgeOldSliced(db, 110 + CRAWL.KEEP_DAYS, { slicer: makeSlicer({ onTick: l => labels.push(l) }), page: 500 });
  const keys = db.prepare('SELECT COUNT(DISTINCT key) AS n FROM sk').get().n;
  const reads = labels.filter(l => l === 'purge : orphelins (lecture)').length;
  assert.ok(reads >= Math.floor(keys / 8), `${reads} pauses possibles pour ${keys} fiches`);
});

// 09/12 : filet des orphelins une fois par jour seulement ; le reste du ménage inchangé
test('purge par tranches : orphans = false saute seulement le filet', async () => {
  const today = 110 + CRAWL.KEEP_DAYS;
  const n = await purgeOldSliced(build(), today, { slicer: makeSlicer(), page: 7, orphans: false });
  assert.equal(n.orphans, 0);
  assert.ok(n.expired > 0 && n.retry === 2, JSON.stringify(n));
});

test('relevé : ménage sauté s\'il a eu lieu il y a moins de 5 h, 30 min après le démarrage', async () => {
  const { readFileSync } = await import('node:fs');
  const cr = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(cr, /metaAge\(db, 'purgeAt'\); if \(age != null && age < PURGE_MIN_MS\)/);
  assert.match(cr, /setTimeout\(\(\) => \{ if \(!stopped\) purgeJob\(\); \}, 30 \* 60e3\)/);
});

test('vieux gains : remis à 0 quand la dernière lecture a plus de 7 jours, recalculés à la relecture (14/12)', async () => {
  const lire = (db, k, level, d) => saveChar(db, crawlPlayer('eu', k, api(k, { level, ruleset: { id: 1 } })), d), g = (db, k) => [db.prepare('SELECT g7 FROM chars WHERE key = ?').get('eu/' + k).g7, db.prepare('SELECT max(g7) m FROM sk WHERE key = ?').get('eu/' + k).m];
  for (const purge of [db => purgeOld(db, 120), db => purgeOldSliced(db, 120, { slicer: makeSlicer(), page: 7 })]) {
    const db = openCrawlDb(':memory:');
    for (const [k, d] of [['vieux-x', 112], ['limite-x', 113]]) { lire(db, k, 50, d - 3); lire(db, k, 54, d); assert.deepEqual(g(db, k), [4, 4]); }
    await purge(db); assert.deepEqual(g(db, 'vieux-x'), [0, 0]); assert.deepEqual(g(db, 'limite-x'), [4, 4], '7 jours pile : gardé');
    lire(db, 'vieux-x', 57, 120); assert.deepEqual(g(db, 'vieux-x'), [3, 3], 'relu : nouveau gain');
  }
});
