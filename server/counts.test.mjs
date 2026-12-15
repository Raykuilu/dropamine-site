// 08/12 : comptes du fil des statistiques (crawlCounts) lus dans les index chars_read et chars_pk_due : mêmes chiffres que les
// requêtes d'avant (lecture de chaque fiche), plans sans lecture de la table, et repli sans les index (connexion en lecture seule).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, saveChar, addChars, crawlCounts } from './crawl.mjs';

const P = (i, o = {}) => ({ key: `${i % 2 ? 'us' : 'eu'}/c-${i}`, region: i % 2 ? 'us' : 'eu', slug: `c-${i}`, name: `C${i}`, level: [12, 60, 60, 45, 60][i % 5],
  total: 100 + i, rulesetId: 1, classId: 1 + (i % 9), raceId: 2, faction: 'HORDE', lastLogin: 1700000000000 + i,
  guild: i % 3 ? { name: ['Alpha', 'Beta', 'Gamma'][i % 3], slug: ['alpha', 'beta', 'gamma'][i % 3] } : null, ...o });
const NOW = Date.UTC(2026, 11, 8, 12), TODAY = 20800;

function sample() {
  const db = openCrawlDb(':memory:');
  addChars(db, Array.from({ length: 80 }, (_, i) => ({ key: `eu/n-${i}`, level: i % 61, gkey: 'eu/alpha', name: `N${i}` })), 'guild', TODAY);
  for (let i = 0; i < 60; i++) saveChar(db, P(i), TODAY - (i % 4), NOW - (i % 4) * 864e5);
  db.exec("UPDATE chars SET gone = 1 WHERE key IN ('eu/c-4', 'us/c-7', 'eu/n-3'); UPDATE chars SET next_at = 0 WHERE key LIKE '%5'");
  return db;
}
// requêtes d'avant le 08/12 (chaque fiche lue)
const old = (db, today) => ({
  read: db.prepare('SELECT COUNT(*) AS n FROM chars NOT INDEXED WHERE data IS NOT NULL').get().n,
  due: db.prepare('SELECT COUNT(*) AS n FROM chars NOT INDEXED WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ?').get(today).n,
  lvl60: db.prepare('SELECT COUNT(*) AS n FROM chars NOT INDEXED WHERE data IS NOT NULL AND level >= 60').get().n,
  guildsRead: db.prepare("SELECT COUNT(DISTINCT region || '/' || gname) AS n FROM chars NOT INDEXED WHERE data IS NOT NULL AND gone = 0 AND gname IS NOT NULL").get().n,
});

test('comptes : mêmes chiffres qu’avant, lus dans les index seuls', () => {
  const db = sample(), c = crawlCounts(db, TODAY), want = old(db, TODAY);
  for (const k of Object.keys(want)) assert.equal(c[k], want[k], k);
  assert.ok(c.read > 40 && c.lvl60 > 10 && c.guildsRead >= 3 && c.due > 0, JSON.stringify(c));
  const plan = sql => db.prepare('EXPLAIN QUERY PLAN ' + sql).all().map(r => r.detail).join(' | ');
  for (const sql of ['SELECT COUNT(*) AS n FROM chars INDEXED BY chars_read WHERE data IS NOT NULL',
    'SELECT COUNT(*) AS n FROM chars INDEXED BY chars_read WHERE data IS NOT NULL AND level >= 60',
    "SELECT COUNT(DISTINCT region || '/' || gname) AS n FROM chars INDEXED BY chars_read WHERE data IS NOT NULL AND gone = 0 AND gname IS NOT NULL",
    'SELECT COUNT(*) AS n FROM chars INDEXED BY chars_pk_due WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ?'])
    assert.match(plan(sql.replace('?', String(TODAY))), /COVERING INDEX chars_(read|pk_due)/, sql);
});

test('comptes : sans les index (base pas encore migrée), requêtes d’avant, mêmes chiffres', () => {
  const db = sample(), want = crawlCounts(db, TODAY);
  db.exec('DROP INDEX chars_read; DROP INDEX chars_pk_due');
  assert.deepEqual(crawlCounts(db, TODAY), want);
});

// 16/12 (CHEF, /admin/vigie) : connus et lus par région = la requête simple « COUNT(*), SUM(data IS NOT NULL) … WHERE gone = 0 GROUP BY region »
test('comptes : knownBy et readBy = fiches non effacées par région (requête simple), avec et sans index', () => {
  for (const drop of [false, true]) {
    const db = sample();
    if (drop) db.exec('DROP INDEX chars_read');
    const c = crawlCounts(db, TODAY), want = { knownBy: {}, readBy: {} };
    for (const x of db.prepare('SELECT region, COUNT(*) AS k, SUM(data IS NOT NULL) AS r FROM chars NOT INDEXED WHERE gone = 0 GROUP BY region ORDER BY region').all()) {
      want.knownBy[x.region] = x.k; if (x.r) want.readBy[x.region] = x.r;
    }
    assert.deepEqual(c.knownBy, want.knownBy, 'knownBy ' + drop); assert.deepEqual(c.readBy, want.readBy, 'readBy ' + drop);
    assert.ok(c.knownBy.eu > c.readBy.eu && c.readBy.us > 0, JSON.stringify(c));
    for (const r of Object.keys(c.knownBy)) assert.equal(c.knownBy[r], (c.waitingBy[r] ?? 0) + (c.readBy[r] ?? 0), r);
  }
  const db = sample(), plan = db.prepare('EXPLAIN QUERY PLAN SELECT region, COUNT(*) AS n FROM chars INDEXED BY chars_read WHERE data IS NOT NULL AND gone = 0 GROUP BY region').all().map(r => r.detail).join(' | ');
  assert.match(plan, /COVERING INDEX chars_read/, plan);
});
