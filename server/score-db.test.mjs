// 03/12 : Score global dans un fichier à part (score-db.mjs) : mêmes réponses qu'avec sk, échange sans fichier à moitié écrit,
// réouverture dans chaque connexion, retour à sk sans pointeur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openCrawlDb, saveChar, scoreRanks } from './crawl.mjs';
import { computeScores, scoreCompute, scoreParts } from './hs-stats.mjs';
import { rankList, ranksOf, rankMarks, guildFull, refreshGuilds } from './hs-index.mjs';
import { rankSkills } from './ranks-export.mjs';
import { buildScoreDb, syncScoreDb, dropScorePointer, readPointer, scoreSource, SCORE_PTR } from './score-db.mjs';

const today = 20800;
const P = (i, o = {}) => ({ key: `eu/p-${i}`, region: 'eu', slug: `p-${i}`, name: 'x', surname: 'y', level: 30 + (i % 31), total: 500 + i * 7 % 900, rulesetId: i % 4 ? 1 : 3, classId: 1 + (i % 9),
  defense: 100 + i % 200, weaponList: [], professions: [{ id: 164, skill: i % 300 }], stats: { hk: i, kills: i * 3 }, guild: { name: 'G' + (i % 5), slug: 'g' + (i % 5) }, ...o });
function world() {
  const dir = mkdtempSync(join(tmpdir(), 'score-db-'));
  const db = openCrawlDb(join(dir, 'crawl.db'));
  for (let i = 0; i < 70; i++) saveChar(db, P(i), today);
  refreshGuilds(db);
  return { dir, db, ro: () => new DatabaseSync(join(dir, 'crawl.db'), { readOnly: true }) };
}
const views = db => ({
  rank: rankList(db, { region: 'eu', rs: 1, skill: 'score', per: 100 }).rows.map(r => [r.p.key, r.r, r.v]),
  rankCls: rankList(db, { region: 'eu', rs: 1, skill: 'score', cls: 3, per: 100 }).total,
  me: ranksOf(db, 'eu/p-7', ['score', 'level']),
  all: ranksOf(db, 'eu/p-8'),
  marks: rankMarks(db, { region: 'eu', rs: 1 }).skills.score,
  guild: guildFull(db, 'eu/g1').players.map(p => [p.key, p.score]),
  parts: scoreParts(db, 'eu/p-7'),
  skills: rankSkills(db, 'eu', 1),
  ranks: [...scoreRanks(db)].sort(),
});
const close = (...dbs) => dbs.forEach(d => { try { d.close(); } catch { /* fermée */ } });

test('fichier à part : mêmes réponses qu’avec le Score dans sk (classement, rangs, repères, guilde, détail, ranks.gz, export)', () => {
  const { dir, db, ro } = world();
  computeScores(db);
  const ref = views(db);
  assert.ok(ref.rank.length > 10 && ref.parts && ref.skills.includes('score'));
  const f = buildScoreDb(dir, scoreCompute(db));
  assert.equal(readPointer(dir).file, f.file);
  db.exec("DELETE FROM sk WHERE skill = 'score'; DELETE FROM scp");   // plus rien dans crawl.db : tout vient du fichier
  const r = ro();
  assert.equal(scoreSource(r), f.file);
  assert.deepEqual(views(r), ref);
  syncScoreDb(db, { force: true });
  assert.deepEqual(views(db), ref, 'connexion du relevé aussi');
  close(r, db); rmSync(dir, { recursive: true, force: true });
});

test('échange : l’ancien fichier reste lu jusqu’au pointeur, puis le nouveau ; jamais un fichier en cours d’écriture', () => {
  const { dir, db, ro } = world();
  const a = buildScoreDb(dir, scoreCompute(db));
  const r = ro();
  const v1 = rankList(r, { region: 'eu', rs: 1, skill: 'score' }).rows[0].v;
  // un fichier en cours d'écriture (.tmp) n'est jamais pris : le pointeur désigne toujours le précédent
  writeFileSync(join(dir, 'score-9999999999999.db.tmp'), 'pas encore une base');
  assert.equal(syncScoreDb(r, { force: true }), a.file);
  db.exec("UPDATE sk SET v = 1000 - v WHERE skill = 'hk'");   // les scores changent
  const b = buildScoreDb(dir, scoreCompute(db));
  assert.notEqual(b.file, a.file);
  assert.equal(syncScoreDb(r, { now: () => 0 }), a.file, 'entre deux vérifications : encore l’ancien (attaché)');
  assert.equal(syncScoreDb(r, { force: true }), b.file);
  const v2 = rankList(r, { region: 'eu', rs: 1, skill: 'score' }).rows[0].v;
  assert.notEqual(v2, v1);
  const left = readdirSync(dir).filter(n => /^score-/.test(n));
  assert.ok(left.includes(a.file) && left.includes(b.file), 'le précédent est gardé (encore ouvert ailleurs)');
  assert.ok(!left.some(n => n.endsWith('.tmp')), 'restes d’écriture retirés');
  const c = buildScoreDb(dir, scoreCompute(db));
  syncScoreDb(r, { force: true });
  assert.ok(!readdirSync(dir).includes(a.file) || process.platform === 'win32', 'les plus anciens retirés');
  assert.equal(scoreSource(r), c.file);
  close(r, db); rmSync(dir, { recursive: true, force: true });
});

test('retour arrière : sans pointeur, ou fichier illisible, le Score se lit dans sk', () => {
  const { dir, db, ro } = world();
  computeScores(db);
  const ref = rankList(db, { region: 'eu', rs: 1, skill: 'score' }).rows.map(r => r.v);
  db.exec("UPDATE sk SET v = 1000 - v WHERE skill = 'hk'");
  buildScoreDb(dir, scoreCompute(db));   // fichier différent de sk
  const r = ro();
  assert.notDeepEqual(rankList(r, { region: 'eu', rs: 1, skill: 'score' }).rows.map(x => x.v), ref);
  dropScorePointer(dir);
  assert.equal(syncScoreDb(r, { force: true }), null);
  assert.deepEqual(rankList(r, { region: 'eu', rs: 1, skill: 'score' }).rows.map(x => x.v), ref, 'de nouveau sk');
  writeFileSync(join(dir, 'score-123.db'), 'abîmé'); writeFileSync(join(dir, SCORE_PTR), JSON.stringify({ file: 'score-123.db' }));
  const warn = console.warn; console.warn = () => {};
  try { assert.equal(syncScoreDb(r, { force: true }), null); } finally { console.warn = warn; }
  assert.deepEqual(rankList(r, { region: 'eu', rs: 1, skill: 'score' }).rows.map(x => x.v), ref);
  close(r, db); rmSync(dir, { recursive: true, force: true });
});

test('jamais d’attache ou de détache pendant une transaction du relevé ; base en mémoire : toujours sk', () => {
  const { dir, db } = world();
  const f = buildScoreDb(dir, scoreCompute(db));
  db.exec('BEGIN');
  assert.equal(syncScoreDb(db, { force: true }), null, 'transaction ouverte : rien ne change');
  db.exec('COMMIT');
  assert.equal(syncScoreDb(db, { force: true }), f.file);
  const m = openCrawlDb(':memory:');
  assert.equal(syncScoreDb(m, { force: true }), null);
  close(db, m); rmSync(dir, { recursive: true, force: true });
});
