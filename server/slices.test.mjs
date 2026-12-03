// 02/12 : calculs de repli par tranches (Score global, en attente, guildes, top des classements) : mêmes résultats que les
// calculs d'un bloc, et le fil rend la main (tranches courtes) pendant le calcul
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb, saveChar, addChars, refreshKeen, refreshKeenSliced } from './crawl.mjs';
import { scoreCompute, scoreComputeSliced, pendingCompute, pendingComputeSliced, skTypes, skSkills } from './hs-stats.mjs';
import { refreshGuilds, guildsCompute, guildsComputeSliced, guildsApply, guildsApplySliced } from './hs-index.mjs';
import { makeSlicer } from './slices.mjs';
import { readFileSync } from 'node:fs';

const MON = 20789;
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const P = (key, o = {}) => ({ key, region: key.split('/')[0], slug: key.split('/')[1], name: key.split('/')[1].split('-')[0], surname: 'zed', classId: 1 + rnd(9), raceId: 1,
  faction: rnd(2) ? 'ALLIANCE' : 'HORDE', rulesetId: 1, level: 60, total: 1000, max: 2460, defense: 300, weaponList: [], professions: [{ id: 356, skill: 100 }],
  parts: { professions: 100 }, stats: { hk: 30, pvpDeaths: 10, quests: 50 }, complete: true, ...o });

// base variée : 2 régions, 2 types, ex æquo nombreux (valeurs arrondies), guildes, personnages connus mais pas lus
function sample() {
  const db = openCrawlDb(':memory:');
  for (let i = 0; i < 160; i++) {
    const region = i % 3 ? 'eu' : 'us', g = rnd(7);
    saveChar(db, P(`${region}/p${i}-x${i}`, { rulesetId: rnd(3) ? 1 : 3, level: 50 + rnd(11), total: 100 * rnd(25), defense: 10 * rnd(31),
      professions: rnd(4) ? [{ id: 356, skill: 25 * rnd(13) }, { id: 185, skill: 50 * rnd(7) }] : [],
      stats: { hk: 10 * rnd(6), pvpDeaths: rnd(30), quests: 20 * rnd(9), duelsWon: rnd(5), kills: 100 * rnd(4) },
      ...(g < 5 ? { guild: { name: `G${g}${region}`, slug: `g${g}${region}` } } : {}) }), MON);
  }
  refreshGuilds(db);
  addChars(db, Array.from({ length: 30 }, (_, i) => ({ key: `eu/w${i}-y${i}`, name: `W${i}`, surname: 'Y', level: 40 + rnd(21), cls: 1, faction: 'HORDE',
    ...(i % 5 ? { gname: `G${i % 5}eu`, gkey: `eu/g${i % 5}eu` } : {}) })), 'guild');
  return db;
}
const sorted = a => [...a].sort((x, y) => String(x[0] ?? x).localeCompare(String(y[0] ?? y)) || String(x[2]).localeCompare(String(y[2])));
// tranches de 0 ms : rend la main à chaque page (les pages, petites, coupent les ex æquo et les guildes)
const tiny = () => makeSlicer({ budgetMs: 0 });

test('tranches : types et compétences trouvés par sauts dans l’index', () => {
  const db = sample();
  assert.deepEqual(skTypes(db, { skill: 'total' }), db.prepare("SELECT DISTINCT region, rs FROM sk WHERE skill = 'total' ORDER BY region, rs").all().map(r => ({ ...r })));
  for (const { region, rs } of skTypes(db)) assert.deepEqual(skSkills(db, region, rs), db.prepare('SELECT DISTINCT skill FROM sk WHERE region = ? AND rs = ? ORDER BY skill').all(region, rs).map(r => r.skill));
});

test('tranches : Score global identique au calcul d’un bloc (pages de 7, ex æquo coupés)', async () => {
  const db = sample(), want = scoreCompute(db), s = tiny();
  const got = await scoreComputeSliced(db, { page: 7, slicer: s });
  assert.ok(want.rows.length > 100);
  assert.deepEqual(sorted(got.rows), sorted(want.rows));
  assert.deepEqual(sorted(got.parts), sorted(want.parts));
  assert.ok(s.done().slices > 50, 'la main est rendue entre les pages');
});

test('tranches : en attente d’armurerie, guildes et top des classements identiques', async () => {
  const db = sample();
  assert.deepEqual(sorted(await pendingComputeSliced(db, true, { page: 4, slicer: tiny() })), sorted(pendingCompute(db, true)));
  assert.deepEqual(sorted(await pendingComputeSliced(db, false, { page: 4, slicer: tiny() })), sorted(pendingCompute(db, false)));
  const g = guildsCompute(db);
  assert.ok(g.length >= 5);
  assert.deepEqual(sorted(await guildsComputeSliced(db, { page: 3, slicer: tiny() })), sorted(g));
  const gagg = () => db.prepare('SELECT * FROM gagg ORDER BY key, rs').all().map(r => ({ ...r }));
  guildsApply(db, g); const a = gagg();
  db.exec('DELETE FROM gagg');
  assert.equal(await guildsApplySliced(db, g, { batch: 2, slicer: tiny() }), g.length);
  assert.deepEqual(gagg(), a);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'gagg_new'").get().n, 0, 'table de travail retirée');
  const keen = () => db.prepare('SELECT key FROM keen ORDER BY key').all().map(r => r.key);
  refreshKeen(db, 5, MON); const k = keen();
  db.exec('DELETE FROM keen');
  await refreshKeenSliced(db, { top: 5, today: MON, slicer: tiny() });
  assert.deepEqual(keen(), k);
});

test('tranches : pendant le calcul, d’autres tâches du fil passent (aucune attente de tout le calcul)', async () => {
  const db = sample();
  let ticks = 0; const iv = setInterval(() => ticks++, 0);
  await scoreComputeSliced(db, { page: 5, slicer: makeSlicer({ budgetMs: 1 }) });
  clearInterval(iv);
  assert.ok(ticks > 0, 'les minuteries du fil ont tourné pendant le calcul');
});

// 03/12 (CHEF) : étape lente au journal (temps entre deux marques sans rendre la main), la main rendue ne compte pas
test('tranches lentes : étape et durée signalées, attente du yield exclue', async () => {
  let t = 0; const slow = [];
  const s = makeSlicer({ budgetMs: 40, now: () => t, yieldFn: async () => { t += 5000; }, onSlow: (step, ms) => slow.push([step, ms]), slowMs: 250 });
  s.note('écriture'); t += 300; s.note('écriture (commit)'); t += 10; await s.tick('écriture');   // 300 ms d'écriture : signalée ; puis yield (5 s)
  s.note('écriture'); t += 20; s.note('écriture (commit)');                                          // après le yield : rien
  assert.deepEqual(slow, [['écriture → écriture (commit)', 300]]);
  assert.match(readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8'), /onSlow: \(step, ms\) => log\.info\?\.\(`\$\{name\} : tranche lente/);
});
