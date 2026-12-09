// 30/11 (validé par le user) : classements par compétence départagés par l'ordre d'arrivée, à la façon d'Old School RuneScape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openCrawlDb, saveChar } from './crawl.mjs';
import { rankList, ranksOf, reachedAt, AT_NONE, atOut } from './hs-index.mjs';

const D = 20790;   // 2026-11-30 = 20787 + 3 ; peu importe : jours en nombres
const iso = d => new Date(d * 864e5).toISOString().slice(0, 10);
const P = (k, o = {}) => ({ key: `eu/${k}`, region: 'eu', slug: k, name: k, surname: 'y', level: 50, total: 1000, rulesetId: 1, classId: 1, defense: 250,
  weaponList: [], professions: [{ id: 164, skill: 300 }], stats: { hk: 10 }, ...o });

test('date d’arrivée : premier jour où la valeur actuelle est vue ; pre si déjà là au premier point ; inconnue sinon', () => {
  const h = [{ d: 1, t: 900, s: { l: 50, p164: 290 }, hk: 5 }, { d: 2, t: 950, s: { l: 50, p164: 300 }, hk: 5 }, { d: 3, t: 950, s: { l: 50, p164: 300 }, hk: 9 }];
  assert.deepEqual(reachedAt(h, 'total', 950), { at: 2, pre: false });
  assert.deepEqual(reachedAt(h, 'p164', 300), { at: 2, pre: false });
  assert.deepEqual(reachedAt(h, 'level', 50), { at: 1, pre: true }, 'déjà là à notre première lecture');
  assert.deepEqual(reachedAt(h, 'hk', 9), { at: 3, pre: false });
  assert.equal(reachedAt(h, 'total', 999), null, 'valeur actuelle absente du dernier point : inconnue');
  assert.equal(reachedAt(h, 'kills', 3), null, 'compétence que l’historique ne garde pas : inconnue');
  assert.equal(reachedAt([], 'total', 1), null);
  assert.deepEqual(atOut({ at: 20787, pre: 1 }), { at: '2026-11-30', pre: true }); assert.deepEqual(atOut({ at: AT_NONE, pre: 0 }), { at: null, pre: false });
});

test('classement : même valeur → le premier arrivé passe devant ; même jour → même rang ; rows[].at et pre ; /hs/char ranks', () => {
  const db = openCrawlDb(':memory:');
  // a : 300 en Cuisine dès sa première lecture (D) ; b : vu arriver à 300 le jour D+1 ; c : arrivé à 300 le jour D+2 ; d : aussi D+2 ; e : 299
  saveChar(db, P('a'), D); saveChar(db, P('a'), D + 2);
  saveChar(db, P('b', { professions: [{ id: 164, skill: 280 }] }), D); saveChar(db, P('b'), D + 1); saveChar(db, P('b'), D + 2);
  saveChar(db, P('c', { professions: [{ id: 164, skill: 250 }] }), D + 1); saveChar(db, P('c'), D + 2);
  saveChar(db, P('d', { professions: [{ id: 164, skill: 250 }] }), D + 1); saveChar(db, P('d'), D + 2);
  saveChar(db, P('e', { professions: [{ id: 164, skill: 299 }] }), D + 2);
  const r = rankList(db, { region: 'eu', rs: 1, skill: 'p164' });
  assert.deepEqual(r.rows.map(x => [x.p.key, x.r, x.at, x.pre]), [
    ['eu/a', 1, iso(D), true],        // là dès notre première lecture (D) : au plus tard D, donc avant b
    ['eu/b', 2, iso(D + 1), false],
    ['eu/c', 3, iso(D + 2), false],   // c et d : même jour → même rang
    ['eu/d', 3, iso(D + 2), false],
    ['eu/e', 5, iso(D + 2), true],
  ]);
  const me = rankList(db, { region: 'eu', rs: 1, skill: 'p164', k: 'eu/d', per: 2 });
  assert.deepEqual([me.me.r, me.me.at, me.page], [3, iso(D + 2), 2], 'page et rang du personnage demandé');
  const ranks = ranksOf(db, 'eu/b');
  assert.deepEqual([ranks.p164.r, ranks.p164.at, ranks.p164.pre], [2, iso(D + 1), false], '/hs/char : rang et date par compétence');
  assert.ok('at' in ranks.total && 'pre' in ranks.total);
});

test('Score global inchangé (pas de date), gains inchangés, et rattrapage progressif dans le relevé', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8'), idx = readFileSync(new URL('./hs-index.mjs', import.meta.url), 'utf8');
  assert.match(idx, /ALTER TABLE sk ADD COLUMN at INTEGER NOT NULL DEFAULT \$\{AT_NONE\}/, 'colonne ajoutée sans réécrire la table');
  assert.match(idx, /CREATE INDEX IF NOT EXISTS sk_rank ON sk \(region, rs, skill, v DESC, at, key\)/);
  assert.match(idx, /const order = by \? `\$\{by\} DESC, v DESC, key` : 'v DESC, at, key';/, 'tri par gain inchangé');
  // 09/12 : atBackfillStep (curseur rowid, position dans meta), toujours 100 fiches à la fois ; voir gels-guildes.test.mjs
  assert.match(src, /export function atBackfillStep\(db, \{ today = dayOf\(\), n = 100, budgetMs = 40 \} = \{\}\)/, '100 fiches à la fois');
  assert.match(src, /WHERE rowid > \? AND data IS NOT NULL ORDER BY rowid LIMIT \?'\)\.all\(from, n\)/);
  assert.match(src, /setInterval\(\(\) => \{ try \{ atBackfill\(\); \}/);
  const db = openCrawlDb(':memory:'); openCrawlDb(':memory:');
  const cols = db.prepare("SELECT name FROM pragma_table_info('sk')").all().map(r => r.name);
  assert.ok(cols.includes('at') && cols.includes('pre'));
});
