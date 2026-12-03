// 03/12 : /hs/search choisit ses 20 réponses dans les index chars_nfs / chars_sfs seuls (jamais chars_due, jamais une lecture de
// ligne par fiche qui correspond), puis lit ces 20 lignes ; mêmes réponses et même ordre que la requête d'avant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, searchChars, addChars, saveChar, SEARCH_ONE } from './crawl.mjs';
import { refreshGuilds } from './hs-index.mjs';

// la requête d'avant (un mot), gardée ici comme référence
function searchRef(db, q, limit = 20, rs = 0) {
  const a = q.toLowerCase(), hi = s => s + '\u{10FFFF}';
  const cols = 'c.key, c.region, c.slug, c.name, c.surname, c.level, c.cls, c.total, c.gname, c.data IS NOT NULL AS isread, COALESCE(c.rs, g.rs) AS rsx';
  const from = 'FROM chars c LEFT JOIN (SELECT key, MAX(rs) AS rs FROM gagg GROUP BY key) g ON g.key = c.guild';
  return db.prepare(`SELECT ${cols} ${from} WHERE +c.gone = 0 AND ((c.nf >= ? AND c.nf < ?) OR (c.sf >= ? AND c.sf < ?)) ORDER BY (rsx = ?) DESC, isread DESC, c.total DESC, c.level DESC, c.key LIMIT ?`)
    .all(a, hi(a), a, hi(a), Number(rs) || 0, limit)
    .map(r => ({ key: r.key, region: r.region, slug: r.slug, name: r.name, surname: r.surname, level: r.level, classId: r.cls, total: r.total, guild: r.gname, read: !!r.isread, rs: r.rsx ?? null }));
}
let seed = 3; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const NAMES = ['Morgan', 'Mordred', 'Moria', 'Dalia', 'Dante', 'Darius', 'Lia', 'Liam', 'Lilith', 'Sam'];
function world() {
  const db = openCrawlDb(':memory:');
  for (let i = 0; i < 120; i++) {
    const name = NAMES[rnd(NAMES.length)], g = rnd(6);
    saveChar(db, { key: `eu/${name.toLowerCase()}-${i}`, region: 'eu', slug: `${name.toLowerCase()}-${i}`, name, surname: NAMES[rnd(NAMES.length)], level: 50 + rnd(11), total: 100 * rnd(5),
      rulesetId: rnd(3) ? 1 : 3, classId: 1 + rnd(9), weaponList: [], professions: [], stats: {}, guild: { name: 'G' + g, slug: 'g' + g } }, 20800);
  }
  // connus par les listes de guilde seulement (pas lus) : leur type vient de la guilde
  addChars(db, Array.from({ length: 80 }, (_, i) => ({ key: `eu/${NAMES[i % NAMES.length].toLowerCase()}x-${i}`, level: 20 + (i % 40), gkey: 'eu/g' + (i % 7) })), 'guild', 20800);
  db.exec("UPDATE chars SET nf = substr(key, 4), name = substr(key, 4) WHERE nf IS NULL");
  db.exec("UPDATE chars SET gone = 1 WHERE key LIKE '%-1_'");   // partis : jamais montrés
  refreshGuilds(db);
  return db;
}

test('recherche (un mot) : 20 réponses choisies dans les index du nom seuls, jamais chars_due ni la table', () => {
  const db = openCrawlDb(':memory:');
  const plan = db.prepare('EXPLAIN QUERY PLAN ' + SEARCH_ONE).all().map(r => r.detail).join(' | ');
  assert.match(plan, /COVERING INDEX chars_nfs/, plan);
  assert.match(plan, /COVERING INDEX chars_sfs/, plan);
  assert.doesNotMatch(plan, /chars_due|SCAN c\b|SCAN gagg|MATERIALIZE/, plan);
});

test('recherche : mêmes réponses et même ordre que la requête d’avant (lus, pas lus, partis, type de royaume, ex æquo)', () => {
  const db = world();
  let n = 0;
  for (const q of ['mo', 'mor', 'morgan', 'da', 'li', 'lia', 'sa', 'zz', 'Mo']) for (const rs of [0, 1, 3]) for (const limit of [5, 20]) {
    assert.deepEqual(searchChars(db, q, limit, rs), searchRef(db, q, limit, rs), `${q} rs=${rs} limit=${limit}`); n++;
  }
  const seen = ['mo', 'da', 'li', 'sa'].flatMap(q => searchChars(db, q, 20, 0));
  assert.ok(seen.some(r => r.read) && seen.some(r => !r.read) && seen.some(r => !r.read && r.rs != null), 'lus, pas lus, et type venu de la guilde, tous couverts');
  assert.equal(n, 54);
});

test('recherche : ex æquo (même total, même niveau) toujours dans l’ordre des clés', () => {
  const db = openCrawlDb(':memory:');
  addChars(db, ['c', 'a', 'd', 'b'].map(x => ({ key: `eu/morgan-${x}`, level: 40 })), 'guild', 20800);
  db.exec("UPDATE chars SET nf = 'morgan', name = 'Morgan'");
  assert.deepEqual(searchChars(db, 'mor').map(r => r.key), ['eu/morgan-a', 'eu/morgan-b', 'eu/morgan-c', 'eu/morgan-d']);
});
