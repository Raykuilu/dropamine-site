// 02/12 (soir) : la sélection des raideurs (dès le 9/12) ne doit jamais relire toute la table des personnages (gel du fil).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, raidWatchPick } from './crawl.mjs';

function base() {
  const db = openCrawlDb(':memory:');
  const g = db.prepare('INSERT INTO guilds (key, region, slug, n60) VALUES (?, ?, ?, ?)');
  g.run('eu-a-big', 'eu', 'a', 6); g.run('eu-a-small', 'eu', 'a', 2); g.run('us-b-big', 'us', 'b', 9);
  const c = db.prepare("INSERT INTO chars (key, region, slug, guild, level, gone, fetched) VALUES (?, ?, 's', ?, ?, ?, ?)");
  for (let i = 0; i < 30; i++) c.run('eu-s-r' + i, 'eu', 'eu-a-big', 60, i === 0 ? 1 : 0, i === 1 ? 100 : i === 2 ? null : 50);   // r0 parti, r1 lu aujourd'hui, r2 jamais lu
  c.run('eu-s-low', 'eu', 'eu-a-big', 59, 0, 50); c.run('eu-s-x', 'eu', 'eu-a-small', 60, 0, 50); c.run('us-s-y', 'us', 'us-b-big', 60, 0, 50);
  return db;
}

test('raideurs : par guilde (index chars_guild), jamais chars_due ni la table entière', () => {
  const db = base(), seen = [], prep = db.prepare.bind(db);
  db.prepare = sql => { seen.push(sql); return prep(sql); };
  raidWatchPick(db, '', 100);
  for (const q of seen) {
    const plan = prep('EXPLAIN QUERY PLAN ' + q).all(...(q.includes('LIMIT ?') ? ['', 5, 8] : ['k', 100])).map(r => r.detail).join(' | ');
    assert.doesNotMatch(plan, /chars_due|SCAN c(hars)?\b/, plan);
    if (/FROM chars/.test(q)) assert.match(plan, /chars_guild/, plan);
  }
});

test('raideurs : 60 des guildes d’au moins 5 niveaux 60, non relus aujourd’hui, régions ouvertes, curseur qui tourne', () => {
  const db = base();
  const a = raidWatchPick(db, '', 100, { regions: ['eu'] });
  const keys = a.rows.map(r => r.key).sort();
  assert.equal(keys.length, 27, 'r3 à r29 (r0 parti, r1 lu aujourd’hui, r2 jamais lu, niveau 59 et petite guilde écartés)');
  assert.ok(!keys.includes('eu-s-x') && !keys.includes('eu-s-low') && !keys.includes('us-s-y'));
  const b = raidWatchPick(db, a.cursor, 100, { regions: ['eu', 'us'] });
  assert.deepEqual(b.rows.map(r => r.key), ['us-s-y']);
  assert.equal(b.cursor, '', 'tour fini : retour au début');
});

test('raideurs (16/12, E2) : 2 guildes au plus par appel, arrêt au budget de temps, mais toujours au moins une guilde (le curseur avance)', () => {
  const db = base();
  const g = db.prepare('INSERT INTO guilds (key, region, slug, n60) VALUES (?, ?, ?, ?)');
  for (const k of ['eu-c', 'eu-d', 'eu-e']) g.run(k, 'eu', 'x', 7);
  const one = raidWatchPick(db, '', 100, { budgetMs: 0 });
  assert.equal(one.cursor, 'eu-a-big', 'budget 0 : une guilde quand même'); assert.equal(one.rows.length, 27);
  let t = 0; const two = raidWatchPick(db, '', 100, { clock: () => (t += 1), limit: 1000 });
  assert.equal(two.cursor, 'eu-c', '2 guildes au plus (eu-a-big, eu-a-small écartée n60 < 5, eu-c)');
  let n = 0, cur = '', guard = 0; do { const r = raidWatchPick(db, cur, 100, { budgetMs: 0 }); n += r.rows.length; cur = r.cursor; } while (cur && ++guard < 20);
  assert.equal(n, 28, 'un tour complet quand même, guilde par guilde'); assert.ok(guard < 20);
});
