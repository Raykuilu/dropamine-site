// 08/12 (étape b) : lectures du fil des statistiques par tranches (read-slices.mjs) : exactement les mêmes résultats que les requêtes
// d'avant (une seule lecture), avec des tranches minuscules pour couper partout ; ordre de SQLite reproduit (ex æquo, accents).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { openCrawlDb, saveChar, addChars, buildExportGz } from './crawl.mjs';
import { setReadSpan, cmpSql, groupSliced } from './read-slices.mjs';
import { popRows, surnameStats, POP_DAYS, POP_MIN_LEVEL, ALL } from './pop-lib.mjs';
import { pendingCompute, skRowsPaged, setScorePage, scoreCompute } from './hs-stats.mjs';
import { withUnz } from './zdata.mjs';

const SUR = ['Dupont', 'dupont', 'Émeraude', 'emeraude', 'Zèle', 'Ångström', 'Lune', 'Lune', 'Lune', 'Ombre', null, 'Ombre', '🐺Loup', 'Warrior', 'guerrier'];
const P = (i, o = {}) => ({ key: `${i % 2 ? 'us' : 'eu'}/s-${i}`, region: i % 2 ? 'us' : 'eu', slug: `s-${i}`, name: `S${i}`, surname: SUR[i % SUR.length],
  level: [12, 60, 60, 45, 60, 9][i % 6], total: 100 + (i % 7) * 10, rulesetId: [1, 1, 3][i % 3], classId: 1 + (i % 9), raceId: 1 + (i % 5),
  faction: i % 2 ? 'ALLIANCE' : 'HORDE', lastLogin: 1700000000000 + i, defense: 100 + (i % 4), stats: { hk: (i % 6) * 3, kills: i % 3, deaths: 1 },
  professions: [{ id: 164, skill: 50 + (i % 5) * 10 }], guild: i % 4 ? { name: 'G' + (i % 3), slug: 'g' + (i % 3) } : null, ...o });
const TODAY = 20800, NOW = Date.UTC(2026, 11, 8, 12);
function sample() {
  const db = openCrawlDb(':memory:');
  addChars(db, Array.from({ length: 70 }, (_, i) => ({ key: `eu/n-${i}`, level: i % 61, gkey: `eu/g${i % 3}`, name: `N${i}` })), 'guild', TODAY);
  for (let i = 0; i < 90; i++) saveChar(db, P(i), TODAY - (i % 3), NOW - (i % 3) * 864e5);
  db.exec("UPDATE chars SET gone = 1 WHERE key LIKE '%7'; UPDATE chars SET seen_at = 20700 WHERE key LIKE '%3'; UPDATE chars SET seen_at = NULL WHERE key LIKE '%1'");
  db.exec("UPDATE chars SET prs = 3 WHERE key LIKE 'eu/n-%' AND key LIKE '%2'");
  withUnz(db);
  return db;
}
const withSpan = (n, f) => { setReadSpan(n); try { return f(); } finally { setReadSpan(50000); } };

test('ordre de SQLite reproduit : NULL, nombres, texte en octets UTF-8 (accents, émoji, majuscules)', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE t (v)');
  const vals = [null, 3, -1, 2.5, 'b', 'B', 'é', 'e', 'Z', '🐺', 'ﬀ', 'a', '', 10];
  for (const v of vals) db.prepare('INSERT INTO t VALUES (?)').run(v);
  assert.deepEqual([...vals].sort(cmpSql), db.prepare('SELECT v FROM t ORDER BY v').all().map(r => r.v));
  const max = db.prepare("SELECT MAX(v) AS m FROM t WHERE typeof(v) = 'text'").get().m;
  assert.equal(vals.filter(v => typeof v === 'string').reduce((a, b) => (cmpSql(a, b) >= 0 ? a : b)), max);
});

test('population du jour : mêmes lignes, même ordre que la requête d’avant', () => {
  const db = sample(), d = TODAY;
  const old = db.prepare(`SELECT region, COALESCE(rs, prs, 0) AS rs, level, COALESCE(cls, 0) AS cls, COALESCE(race, 0) AS race, COALESCE(faction, '?') AS faction, COUNT(*) AS n
    FROM chars WHERE gone = 0 AND level >= ? AND (seen_at IS NULL OR seen_at >= ? OR fetched >= ?) GROUP BY 1, 2, 3, 4, 5, 6`).all(POP_MIN_LEVEL, d - POP_DAYS, d - POP_DAYS)
    .map(r => [r.region, r.rs, r.level, r.cls, r.race, r.faction, r.n]);
  assert.ok(old.length > 20);
  for (const span of [1, 3, 17, 50000]) assert.deepEqual(withSpan(span, () => popRows(db, d)), old, `tranches de ${span}`);
});

test('noms de famille : mêmes tops (ex æquo compris) et mêmes classes en nom', () => {
  const db = sample(), d = TODAY;
  // calcul de référence en SQL pur, une seule lecture par requête ; orthographe affichée : la plus portée, puis la première (14/12)
  const ref = (cols, from) => `SELECT * FROM (SELECT ${cols}, surname, SUM(c) OVER (PARTITION BY ${cols}) AS n, ROW_NUMBER() OVER (PARTITION BY ${cols} ORDER BY c DESC, surname) AS k
      FROM (SELECT ${cols}, surname, COUNT(*) AS c FROM (SELECT COALESCE(rs, prs, 0) AS rs, sf, surname FROM chars ${from}) GROUP BY ${cols}, surname)) WHERE k = 1 ORDER BY ${cols}`;
  const oldStats = region => {
    const tops = {}, top = 3;
    const keep = (rs, sf, surname, n) => { const t = tops[rs] ??= []; if (t.length < top || n > t[t.length - 1].n) { t.push({ surname, n }); t.sort((a, b) => b.n - a.n || (a.surname < b.surname ? -1 : 1)); if (t.length > top) t.pop(); } };
    const live = 'gone = 0 AND level >= ? AND (seen_at IS NULL OR seen_at >= ? OR fetched >= ?)', reg = region === ALL ? '' : ' AND region = ?', ra = region === ALL ? [] : [region];
    for (const r of db.prepare(ref('rs, sf', `WHERE sf IS NOT NULL AND sf != ''${reg} AND ${live}`)).iterate(...ra, POP_MIN_LEVEL, d - POP_DAYS, d - POP_DAYS)) keep(r.rs, r.sf, r.surname, r.n);
    for (const r of db.prepare(ref('sf', `WHERE sf IS NOT NULL AND sf != ''${reg} AND ${live}`)).iterate(...ra, POP_MIN_LEVEL, d - POP_DAYS, d - POP_DAYS)) keep(ALL, r.sf, r.surname, r.n);
    return tops;
  };
  for (const region of ['eu', 'us', ALL]) {
    const want = oldStats(region);
    assert.ok(Object.keys(want).length >= 2, JSON.stringify(want));
    for (const span of [1, 4, 50000]) assert.deepEqual(withSpan(span, () => surnameStats(db, region, { top: 3, today: d })).tops, want, `${region}, tranches de ${span}`);
  }
});

test('en attente : mêmes changements de type', () => {
  const db = sample();
  db.exec("INSERT OR REPLACE INTO gagg (key, region, rs, n) VALUES ('eu/g0', 'eu', 1, 5), ('eu/g1', 'eu', 3, 2), ('eu/g2', 'eu', 2, 9), ('eu/g2', 'eu', 1, 4)");
  const typeOf = '(SELECT g.rs FROM gagg g WHERE g.key = chars.guild ORDER BY g.n DESC LIMIT 1)';
  for (const all of [false, true]) {
    const old = db.prepare(`SELECT key, ${typeOf} AS t FROM chars WHERE data IS NULL AND gone = 0 AND guild IS NOT NULL${all ? '' : ' AND prs IS NULL'} AND prs IS NOT ${typeOf}`).all().map(r => [r.key, r.t]);
    assert.ok(old.length > 5);
    const sorted = a => [...a].sort((x, y) => cmpSql(x[0], y[0]));
    for (const span of [1, 9, 50000]) assert.deepEqual(sorted(withSpan(span, () => pendingCompute(db, all))), sorted(old), `all=${all}, tranches de ${span}`);
  }
});

test('Score : mêmes lignes de sk, même ordre (pages), même Score', () => {
  const db = sample();
  const types = db.prepare("SELECT DISTINCT region, rs FROM sk WHERE skill = 'total'").all();
  assert.ok(types.length >= 3);
  for (const { region, rs } of types) {
    const old = db.prepare("SELECT skill, v, key, cls, fac FROM sk WHERE region = ? AND rs = ? AND skill != 'score' AND (skill NOT LIKE '~%' OR skill = '~defense')").all(region, rs);
    for (const page of [1, 2, 7, 20000]) { setScorePage(page); try { assert.deepEqual([...skRowsPaged(db, region, rs)], old, `${region}/${rs}, pages de ${page}`); } finally { setScorePage(20000); } }
  }
  setScorePage(2); let small; try { small = scoreCompute(db); } finally { setScorePage(20000); }
  assert.deepEqual(small, scoreCompute(db));
});

test('export complet : les mêmes fiches, entières, par tranches', () => {
  const db = sample();
  const players = gz => JSON.parse(gunzipSync(gz).toString()).players.sort((a, b) => cmpSql(a.key, b.key));
  const want = players(withSpan(50000, () => buildExportGz(db, null, NOW)));
  assert.equal(want.length, db.prepare('SELECT COUNT(*) AS n FROM chars WHERE data IS NOT NULL').get().n);
  assert.deepEqual(players(withSpan(2, () => buildExportGz(db, null, NOW))), want);
});

test('tranches : chaque requête lit une plage de rowid (aucune lecture de toute la table)', () => {
  const db = sample();
  const seen = [];
  const prep = db.prepare.bind(db);
  db.prepare = sql => { if (/rowid >= \? AND rowid < \?/.test(sql)) seen.push(prep('EXPLAIN QUERY PLAN ' + sql).all(...Array((sql.replace(/'[^']*'/g, '').match(/\?/g) ?? []).length).fill(1)).map(r => r.detail).join(' | ')); return prep(sql); };
  groupSliced(db, 'SELECT region, COUNT(*) AS n FROM chars NOT INDEXED WHERE {R} AND gone = 0 GROUP BY 1', [], { group: ['region'], sum: ['n'] });
  popRows(db, TODAY); surnameStats(db, 'eu', { today: TODAY }); pendingCompute(db, true);
  assert.ok(seen.length >= 4);
  for (const p of seen) assert.match(p, /SEARCH chars USING INTEGER PRIMARY KEY \(rowid>\? AND rowid<\?\)/, p);
});
