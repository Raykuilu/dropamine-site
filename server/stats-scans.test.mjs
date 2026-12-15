// 10/12 (CHEF : fil des statistiques occupé > 90 % du temps en prod) : moins de lectures complètes de la table, mêmes résultats.
// knownCounts (8 lectures) compté pendant la lecture des fiches ; popRows + surnameStats (7 lectures) en une seule ; skPairs par recherches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { openCrawlDb, knownCounts } from './crawl.mjs';
import { openPop, popRows, surnameStats, popScan, ALL } from './pop-lib.mjs';
import { loadRegions, PlayerStore, knownAcc, knownOf } from './stats-build.mjs';
import { skPairs } from './detail-lib.mjs';
import { setReadSpan } from './read-slices.mjs';

const DAY = 20800;
let seed = 3; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const pick = a => a[Math.floor(rnd() * a.length)];
function fixture(n = 900) {
  const db = openCrawlDb(':memory:'); openPop(db);
  const ins = db.prepare(`INSERT INTO chars (key, region, slug, level, cls, race, faction, gone, gname, rs, prs, sf, surname, seen_at, fetched)
    VALUES (?, ?, 'x', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const names = ['Stark', 'stark', 'Ståark', 'Mage', 'Guerrier', 'Druide', 'Zed', 'Éclat', 'eclat', null, ''];
  for (let i = 0; i < n; i++) {
    const surname = pick(names), sf = surname == null ? null : surname === '' ? '' : surname.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    ins.run(`${pick(['eu', 'eu', 'us', 'tw'])}/x/p${i}`, pick(['eu', 'eu', 'us', 'tw']), pick([null, 1, 5, 9, 10, 19, 30, 59, 60, 60, 60]), pick([null, 1, 2, 8, 11]), pick([null, 1, 2, 4]),
      pick([null, 'ALLIANCE', 'HORDE', 'NEUTRAL']), pick([0, 0, 0, 1, 2]), (rnd() < 0.3 ? null : pick(['Ordre', 'Lumière', 'ordre']) + Math.floor(rnd() * 80)), pick([null, 1, 2, 3]), pick([null, 1, 2]),
      sf, surname, pick([null, DAY, DAY - 5, DAY - 40]), pick([null, DAY - 2, DAY - 60]));
  }
  return db;
}

test('comptes connus : mêmes valeurs que knownCounts, pendant la lecture des fiches (une seule lecture de la table)', () => {
  const db = fixture();
  setReadSpan(97);
  try {
    const known = { eu: knownAcc(), us: knownAcc() };
    loadRegions(db, new PlayerStore(), ['eu', 'us'], new Map(), known);
    for (const x of ['eu', 'us']) assert.deepEqual(knownOf(known[x]), knownCounts(db, x), x);
    assert.deepEqual(Object.keys(knownOf(known.eu).factions), Object.keys(knownCounts(db, 'eu').factions), 'même ordre des factions');
  } finally { setReadSpan(50000); }
  const sb = readFileSync(new URL('./stats-build.mjs', import.meta.url), 'utf8');
  assert.match(sb, /known: knownOf\(known\[x\]\) \};/);
  assert.ok(!/knownCounts\(/.test(sb.replace(/\/\/.*$/gm, '')), 'plus aucun appel à knownCounts dans le calcul des statistiques');
});

test('population et noms de famille : popScan = popRows + surnameStats de chaque région et du Monde', () => {
  const db = fixture(1500);
  setReadSpan(113);
  try {
    for (const top of [20, 2]) {
      const got = popScan(db, DAY, { regions: ['eu', 'us', 'tw', ALL], top });
      assert.deepEqual(got.rows, popRows(db, DAY));
      for (const r of ['eu', 'us', 'tw', ALL]) assert.deepEqual(got.surnames[r], surnameStats(db, r, { today: DAY, top }), `${r} top ${top}`);
    }
  } finally { setReadSpan(50000); }
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  assert.match(sw, /\{ rows, surnames \} = popScan\(base\(\), day, \{ regions: \[\.\.\.REGIONS, ALL\] \}\); POPX = \{ at: Date\.now\(\), surnames \};/);
});

test('couples (région, type) de sk : mêmes couples, dans le même ordre', () => {
  const db = openCrawlDb(':memory:');
  const ins = db.prepare("INSERT INTO sk (region, rs, skill, v, key) VALUES (?, ?, 'total', ?, ?)");
  let i = 0; for (const [r, t] of [['eu', 3], ['eu', 1], ['us', 2], ['eu', 1], ['tw', 15], ['us', 1], ['eu', 15]]) ins.run(r, t, i, 'k' + i++);
  const old = []; const next = db.prepare('SELECT region, rs FROM sk WHERE (region, rs) > (?, ?) ORDER BY region, rs LIMIT 1');
  for (let r = db.prepare('SELECT region, rs FROM sk ORDER BY region, rs LIMIT 1').get(); r; r = next.get(r.region, r.rs)) old.push([r.region, r.rs]);
  assert.deepEqual(skPairs(db), old);
  assert.deepEqual(skPairs(openCrawlDb(':memory:')), []);
});

test('calendrier du fil des statistiques : grands chiffres toutes les heures, population toutes les 6 h, export gardé 50 min', () => {
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  assert.match(sw, /const EVERY = 60 \* 60e3, FIRST/);
  assert.match(sw, /const JOBS = \{ counts: 5 \* 60e3, pop: 6 \* 3600e3 \};/);
  assert.match(sw, /export const EXPORT_KEEP = 50 \* 60e3;/);
  assert.match(sw, /if \(!exp \|\| !there \|\| Date\.now\(\) - exp\.at > EXPORT_KEEP\) \{.{0,400}?exp = \{ at, bytes:/s);   // 11/12 (P1) : bloc avec la mesure des phases
});

test('export : grand cache SQLite le temps de la construction, rendu ensuite (même après une erreur)', async () => {
  const { withCache, EXPORT_CACHE_KB } = await import('./stats-build.mjs');
  const db = new DatabaseSync(':memory:');
  const size = () => db.prepare('PRAGMA cache_size').get().cache_size;
  const was = size();
  assert.equal(withCache(db, EXPORT_CACHE_KB, () => size()), -EXPORT_CACHE_KB);
  assert.equal(size(), was);
  assert.throws(() => withCache(db, 4096, () => { throw new Error('x'); }), /x/);
  assert.equal(size(), was);
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8');
  assert.match(sw, /withCache\(base\(\), EXPORT_CHARS_CACHE_KB, \(\) => writeExportFile\(GZ_FILE, sink => buildExportGz\(base\(\), m\.status \?\? null, at, prof, h, nd, sink\)\)\)/);   // 11/12 (rg17) : chars avec un petit cache, hist sur sa connexion
});
