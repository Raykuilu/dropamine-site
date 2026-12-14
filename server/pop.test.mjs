// Codex en deux couches (01/12) : couche population (pop_day depuis les listes de guilde) et couche détail (fiches lues)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openCrawlDb, addChars, saveChar, goneChar } from './crawl.mjs';
import { openPop, ALL, popScan, popRows, popApply, popView, popFactionsByRs, surnameStats, levelStats, POP_DAYS } from './pop-lib.mjs';
import { detailExtras, weaponSkills, timeTo60 } from './detail-lib.mjs';
import { codexOf } from './codex-lib.mjs';

const today = 20800;
const mk = () => {
  const db = openCrawlDb(':memory:');
  addChars(db, [
    { key: 'eu/a-mage', level: 60, cls: 8, race: 1, faction: 'ALLIANCE', name: 'A', surname: 'Mage', gkey: 'eu/g1' },
    { key: 'eu/b-x', level: 40, cls: 8, race: 1, faction: 'ALLIANCE', name: 'B', surname: 'Stark', gkey: 'eu/g1' },
    { key: 'eu/c-x', level: 20, cls: 1, race: 2, faction: 'HORDE', name: 'C', surname: 'Stark', gkey: 'eu/g2' },
    { key: 'eu/d-x', level: 5, cls: 1, race: 2, faction: 'HORDE', name: 'D', surname: 'Petit', gkey: 'eu/g2' },   // sous 10 : jamais gardé
    { key: 'eu/e-guerrier', level: 30, cls: 1, race: 2, faction: 'HORDE', name: 'E', surname: 'Guerrier', gkey: 'eu/g2' },
    { key: 'us/f-x', level: 60, cls: 11, race: 4, faction: 'ALLIANCE', name: 'F', surname: 'Stark', gkey: 'us/g3' },
  ], 'guild', today);
  db.prepare("UPDATE chars SET prs = 1 WHERE guild = 'eu/g1'").run();   // type de la guilde g1 connu (un membre lu)
  return db;
};

test('population : comptée par jour depuis les listes (seen_at), type de la fiche, sinon de la guilde, sinon inconnu', () => {
  const db = mk();
  assert.ok(db.prepare("SELECT seen_at FROM chars WHERE key = 'eu/b-x'").get().seen_at === today, 'liste de guilde : seen_at du jour');
  const rows = popRows(db, today);
  const eu = rows.filter(r => r[0] === 'eu');
  assert.equal(eu.reduce((a, r) => a + r[6], 0), 4, 'niveau 10 et plus seulement');
  assert.deepEqual(eu.filter(r => r[1] === 1).map(r => r[2]).sort(), [40, 60], 'g1 : type 1 (prs)');
  assert.deepEqual(eu.filter(r => r[1] === 0).map(r => r[2]).sort(), [20, 30], 'g2 : type inconnu (0)');
  // absent des listes depuis plus de POP_DAYS jours : plus compté ; parti (gone) : plus compté
  db.prepare("UPDATE chars SET seen_at = ? WHERE key = 'eu/c-x'").run(today - POP_DAYS - 1);
  goneChar(db, 'eu/e-guerrier');
  assert.equal(popRows(db, today).filter(r => r[0] === 'eu' && r[1] === 0).length, 0);
});

test('population : pop_day (jour remplacé, 90 jours gardés), vue du dernier jour, historique, niveau moyen et médian par classe', () => {
  const db = mk();
  assert.equal(popApply(db, today - 1, popRows(db, today - 1)), popRows(db, today - 1).length);
  addChars(db, [{ key: 'eu/g-x', level: 60, cls: 8, race: 1, faction: 'ALLIANCE', name: 'G', surname: 'Neuf', gkey: 'eu/g1' }], 'guild', today);
  db.prepare("UPDATE chars SET prs = 1 WHERE guild = 'eu/g1'").run();
  popApply(db, today, popRows(db, today)); popApply(db, today, popRows(db, today));   // deux fois le même jour : remplacé
  popApply(db, today - 200, [['eu', 1, 10, 1, 1, 'HORDE', 1]]);   // trop vieux : effacé au prochain jour
  popApply(db, today, popRows(db, today));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pop_day WHERE day < ?').get(today - 90).n, 0);
  const v = popView(db, 'eu', 1);
  assert.equal(v.day, today); assert.equal(v.total, 3); assert.equal(v.l60, 2); assert.equal(v.share60, 0.667);
  assert.equal(v.levels[60], 2); assert.equal(v.levels[40], 1);
  assert.deepEqual(v.classes, { 8: 3 }); assert.deepEqual(v.raceClass, { 1: { 8: 3 } }); assert.deepEqual(v.factionClass, { 8: { ALLIANCE: 3 } });
  assert.deepEqual(v.classLevel[8], { n: 3, mean: 53.3, median: 60 });
  assert.deepEqual(v.history.map(h => [h.day, h.total, h.l60]), [[today - 1, 2, 1], [today, 3, 2]], 'jour par jour');
  assert.deepEqual(v.history[1].classLevel[8], [53.3, 60]);
  assert.deepEqual(popFactionsByRs(db, 'eu'), { 0: { HORDE: 2 }, 1: { ALLIANCE: 3 } });
  assert.equal(popView(db, 'tw', 1), null, 'rien pour cette région');
  assert.deepEqual(levelStats([0, 2, 0, 1]), { n: 3, mean: 1.7, median: 1 });
});

test('noms de famille : les plus fréquents par type, et « classe en nom de famille » (anglais ou français)', () => {
  const db = mk();
  const s = surnameStats(db, 'eu', { today });
  assert.deepEqual(s.tops[1], [{ surname: 'Mage', n: 1 }, { surname: 'Stark', n: 1 }]);
  assert.deepEqual(s.tops[0][0], { surname: 'Guerrier', n: 1 });
  assert.deepEqual(s.classWords[1], { 8: { n: 1, same: 1, sameShare: 1 } }, 'Mage, et joue mage');
  assert.deepEqual(s.classWords[0], { 1: { n: 1, same: 1, sameShare: 1 } }, 'Guerrier (français), et joue guerrier');
});

test('détail (échantillon des fiches lues) : connectés dans la semaine par tranche, niveaux de métier, armes, temps pour le 60', () => {
  const now = Date.parse('2026-12-01T00:00:00Z'), day = 864e5;
  const d = detailExtras([
    { level: 60, lastLogin: now - day, professions: [{ id: 171, skill: 300 }, { id: 182, skill: 150 }] },
    { level: 60, lastLogin: now - 10 * day, professions: [{ id: 171, skill: 80 }] },
    { level: 60 }, { level: 15, lastLogin: now - 2 * day },
  ], now);
  const b60 = d.activeWeek.find(x => x.a === 60), b10 = d.activeWeek.find(x => x.a === 10);
  assert.deepEqual([b60.n, b60.known, b60.week, b60.share], [3, 2, 1, 0.5], 'dernière connexion connue seulement');
  assert.deepEqual([b10.n, b10.week, b10.share], [1, 1, 1]);
  assert.deepEqual(d.profLevels, { 171: [0, 1, 0, 0, 1], 182: [0, 0, 1, 0, 0] });
  assert.deepEqual(d.profBuckets, ['1-74', '75-149', '150-224', '225-299', '300']);
  // armes réelles (sk « w… »), jamais les estimations « ~w »
  const db = openCrawlDb(':memory:');
  const P = (i, lv) => ({ key: `eu/w-${i}`, region: 'eu', slug: `w-${i}`, name: 'w', surname: 's', level: lv, total: 900, rulesetId: 1, classId: 1, defense: 5 * lv, professions: [], stats: {} });
  saveChar(db, P(1, 60), today); saveChar(db, P(2, 60), today); saveChar(db, P(3, 59), today - 5);
  const ins = db.prepare('INSERT INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES (?, ?, ?, ?, ?, 1, NULL, 0, 0)');
  ins.run('eu', 1, 'wsword', 300, 'eu/w-1'); ins.run('eu', 1, 'wsword', 250, 'eu/w-2'); ins.run('eu', 1, '~wsword', 300, 'eu/w-2');
  assert.deepEqual(weaponSkills(db, 'eu', 1), { sword: { n: 2, mean: 275, median: 275, maxShare: 0.5 } });
  // temps pour le 60 : vu sous le 60 le jour today - 5, arrivé au 60 le jour today
  saveChar(db, P(3, 60), today);
  const t = timeTo60(db, 'eu', 1);
  assert.equal(t.n, 1); assert.equal(t.median, 5); assert.equal(t.hist.find(h => h.a === 3).n, 1);
});

test('Codex : réponse en deux couches (population, history, detail avec sample / of) ; câblage du fil et du relevé', () => {
  const cache = { at: 0, by: { 'eu/1': { n: 120, lvl60: 30, detail: { activeWeek: [] } } }, codex: { eu: { levels: { byRs: {}, unknown: [] }, known: null, agg: null,
    pop: { byRs: { 1: { day: today, total: 1000, l60: 100, history: [{ day: today, total: 1000, l60: 100 }] } }, factionsByRs: { 1: { HORDE: 1000 } },
      surnames: { tops: { 1: [{ surname: 'Stark', n: 9 }] }, classWords: { 1: { 8: { n: 2, same: 1 } } } },
      guilds: { byRs: { 1: { n: 3, top: [{ key: 'eu/g', name: 'G', n: 50, n60: 9 }] } }, coverage: { guilds: 4, guildsRead24h: 0.75 } } } } } };
  const c = codexOf(cache, 'eu', 1);
  assert.equal(c.population.total, 1000); assert.equal(c.population.history, undefined, 'historique à part');
  assert.deepEqual(c.history, [{ day: today, total: 1000, l60: 100 }]);
  assert.deepEqual(c.population.surnames.top, [{ surname: 'Stark', n: 9 }]);
  assert.deepEqual(c.population.factionsByRs, { 1: { HORDE: 1000 } });
  assert.deepEqual([c.detail.source, c.detail.sample, c.detail.lvl60, c.detail.of, c.detail.of60], ['read-profiles', 120, 30, 1000, 100], 'échantillon et recensement, tous niveaux et 60');
  assert.ok(Array.isArray(c.detail.activeWeek));
  assert.equal(c.detail.stats, cache.by['eu/1'], 'detail.stats = stats (base des fiches lues)');
  assert.deepEqual(c.population.guilds, { n: 3, top: [{ key: 'eu/g', name: 'G', n: 50, n60: 9 }] });
  assert.deepEqual(c.population.coverage, { guilds: 4, guildsRead24h: 0.75 });
  const empty = codexOf({ at: 0, by: {}, codex: { eu: { levels: { byRs: {}, unknown: [] } } } }, 'eu', 1);
  assert.deepEqual([empty.population, empty.history, empty.detail], [null, [], null], 'avant le premier jour compté');
  const sw = readFileSync(new URL('./stats-worker.mjs', import.meta.url), 'utf8'), srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), cr = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(sw, /job\('pop', \(\) => \{ const day = dayOf\(\), \{ rows, surnames \} = popScan\(base\(\), day/);   // 10/12 : une seule lecture (popScan)
  assert.match(srv, /m\.job !== 'counts' && m\.job !== 'pop'/, 'population calculée même avec statsCompute = 0');
  assert.match(readFileSync(new URL('./job-msg.mjs', import.meta.url), 'utf8'), /pop: 'applyPop'/);   // 03/12 : table déplacée dans job-msg.mjs
  assert.match(cr, /applyPop\(v\) \{/); assert.match(cr, /openPop\(db\);/);
  assert.ok(!/'lastLogin'/.test(cr.match(/STATS_DROP = \[[^\]]*\]/)[0]), 'dernière connexion gardée pour la couche détail');
});

test('guildes par type (type dominant, 0 = aucun membre lu) : nombre, plus grosses avec leurs 60, couverture des listes relues en 24 h', async () => {
  const { popGuilds } = await import('./pop-lib.mjs');
  const { addGuild } = await import('./crawl.mjs');
  const db = openCrawlDb(':memory:');
  for (const g of ['g1', 'g2', 'g3']) addGuild(db, 'eu', g, g.toUpperCase(), 'roster');
  const up = db.prepare('UPDATE guilds SET members = ?, n60 = ?, roster_at = ? WHERE key = ?');
  up.run(40, 10, today, 'eu/g1'); up.run(90, 30, today - 1, 'eu/g2'); up.run(5, 0, today - 9, 'eu/g3');
  db.prepare("INSERT INTO gagg (key, region, rs, n) VALUES ('eu/g1', 'eu', 1, 3), ('eu/g2', 'eu', 1, 2), ('eu/g2', 'eu', 2, 5)").run();
  const r = popGuilds(db, 'eu', { today });
  assert.deepEqual(r.byRs[1], { n: 1, top: [{ key: 'eu/g1', name: 'G1', n: 40, n60: 10 }] });
  assert.deepEqual(r.byRs[2].top[0], { key: 'eu/g2', name: 'G2', n: 90, n60: 30 }, 'type dominant de la guilde');
  assert.equal(r.byRs[0].n, 1, 'g3 : aucun membre lu');
  assert.deepEqual(r.coverage, { guilds: 3, read24h: 2, guildsRead24h: 0.667 });
  assert.deepEqual(r.byRs.all.n, 3, 'tous les types');
});

test('Codex, type 0 (« inconnu ») : la route le sert tel quel ; population du type 0 depuis pop_day', () => {
  const src = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(src, /rsq === '0' \? 0 : rsq === 'all' \? 'all' : rsParam\(url\)/);
  const cache = { at: 0, by: {}, codex: { eu: { levels: { byRs: {}, unknown: [] }, pop: { byRs: { 0: { day: today, total: 77, l60: 5, history: [] } } } } } };
  const c = codexOf(cache, 'eu', 0);
  assert.equal(c.rs, 0); assert.equal(c.population.total, 77); assert.equal(c.detail, null, 'aucune fiche lue dans le type inconnu');
});

test('Codex « Monde » (01/12) : r=all et rs=all par sommes (population, guildes, noms, faction), statistiques sur toutes les régions', async () => {
  const { ALL, popGuilds } = await import('./pop-lib.mjs');
  const { computeStats } = await import('./stats-lib.mjs');
  const db = mk();
  db.prepare("UPDATE chars SET prs = 2 WHERE guild = 'us/g3'").run();
  popApply(db, today, popRows(db, today));
  const eu1 = popView(db, 'eu', 1), eu0 = popView(db, 'eu', 0), us2 = popView(db, 'us', 2);
  const euAll = popView(db, 'eu', ALL), world = popView(db, ALL, ALL), w1 = popView(db, ALL, 1);
  assert.equal(euAll.total, eu1.total + eu0.total, 'Tous = somme des types');
  assert.equal(world.total, euAll.total + us2.total, 'Monde = somme des régions');
  assert.equal(world.l60, 2); assert.equal(w1.total, eu1.total);
  assert.deepEqual(world.levels.reduce((a, b) => a + b, 0), world.total);
  assert.equal(world.history.at(-1).total, world.total);
  assert.deepEqual(popFactionsByRs(db, ALL), { 0: { HORDE: 2 }, 1: { ALLIANCE: 2 }, 2: { ALLIANCE: 1 } });
  const sn = surnameStats(db, ALL, { today });
  assert.deepEqual(sn.tops[ALL][0], { surname: 'Stark', n: 3 }, 'Stark : EU (2) + US (1), tous types');
  assert.equal(sn.classWords[ALL][8].n, 1); assert.equal(sn.classWords[ALL][1].n, 1);
  const { addGuild } = await import('./crawl.mjs');
  for (const g of ['g1', 'g2']) addGuild(db, 'eu', g, g, 'roster'); addGuild(db, 'us', 'g3', 'g3', 'roster');
  const gw = popGuilds(db, ALL, { today });
  assert.equal(gw.byRs[ALL].n, 3); assert.equal(gw.coverage.guilds, 3);
  const ps = [{ region: 'eu', level: 60, classId: 1 }, { region: 'us', level: 50, classId: 2 }, { region: 'us', level: 5 }];
  assert.equal(computeStats(ps, ALL).n, 2, 'Monde : les deux régions (niveau 10 et plus)'); assert.equal(computeStats(ps, 'eu').n, 1);
  // codexOf : Monde / Tous, et une région / Tous
  const cache = { at: 0, by: { all: { n: 9, lvl60: 4 }, eu: { n: 7, lvl60: 3 } }, codex: { all: { pop: { byRs: { all: { ...world } } } }, eu: { levels: { byRs: {}, unknown: [] }, pop: { byRs: { all: { ...euAll } } } } } };
  const cw = codexOf(cache, ALL, ALL), ce = codexOf(cache, 'eu', ALL);
  assert.deepEqual([cw.region, cw.rs, cw.population.total, cw.detail.sample, cw.levels], [ALL, ALL, world.total, 9, null]);
  assert.deepEqual([ce.population.total, ce.detail.sample], [euAll.total, 7]);
  assert.equal(ce.population.byRegion, undefined, 'découpage par région : Monde seulement');
  // Monde : découpage par région (carte Représentativité)
  const cache2 = { at: 0, by: { all: { n: 9, lvl60: 4 }, eu: { n: 7, lvl60: 3 }, us: { n: 2, lvl60: 1 }, 'eu/1': { n: 5, lvl60: 2 } },
    codex: { all: { pop: { byRs: { all: { total: 100, l60: 10 }, 1: { total: 60, l60: 6 } } } }, eu: { pop: { byRs: { all: { total: 70, l60: 7 }, 1: { total: 60, l60: 6 } } } }, us: { pop: { byRs: { all: { total: 30, l60: 3 } } } } } };
  const wa = codexOf(cache2, ALL, ALL), w1c = codexOf(cache2, ALL, 1);
  assert.deepEqual(wa.population.byRegion, { eu: { total: 70, l60: 7 }, us: { total: 30, l60: 3 } });
  assert.deepEqual(wa.detail.byRegion, { eu: { sample: 7, lvl60: 3 }, us: { sample: 2, lvl60: 1 } });
  assert.deepEqual(w1c.population.byRegion, { eu: { total: 60, l60: 6 }, us: { total: 0, l60: 0 } });
  const src = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8'), sw = readFileSync(new URL('./stats-build.mjs', import.meta.url), 'utf8');
  assert.match(src, /const reg = url\.searchParams\.get\('r'\) === 'all' \? 'all' : regionOf\(url\), rs = rsq === '0' \? 0 : rsq === 'all' \? 'all' : rsParam\(url\)/);
  assert.match(sw, /by\[ALL\] = \{ \.\.\.computeStats\(world, ALL\)/); assert.match(sw, /codex\[ALL\] = \{ pop:/);
});

// 14/12 : le top affichait « Förëvër, Måge, Löck » : MAX(surname) prenait la forme accentuée dès un seul porteur
test('noms de famille : orthographe la plus portée, par type, pour tous les types et pour le Monde', () => {
  const db = openCrawlDb(':memory:'), today = 20800; openPop(db);
  const ins = db.prepare("INSERT INTO chars (key, region, slug, level, rs, gone, sf, surname, seen_at) VALUES (?, ?, 'x', 60, ?, 0, ?, ?, ?)");
  let i = 0; const add = (region, rs, sf, surname, n) => { while (n--) ins.run(`${region}/p${i++}`, region, rs, sf, surname, today); };
  add('eu', 1, 'forever', 'Förëvër', 1); add('eu', 1, 'forever', 'Forever', 2);
  add('eu', 2, 'forever', 'Förëvër', 2); add('eu', 2, 'forever', 'Forever', 1);   // la forme accentuée gagne quand elle est la plus portée
  add('us', 1, 'forever', 'Förëvër', 4);
  add('eu', 1, 'lock', 'Löck', 1); add('eu', 1, 'lock', 'Lock', 1);   // à égalité : sans accent
  const scan = popScan(db, today, { regions: ['eu', 'us', ALL] }).surnames;
  for (const [r, s] of [['eu', scan.eu], ['us', scan.us], [ALL, scan[ALL]], ...['eu', 'us', ALL].map(r => [r, surnameStats(db, r, { today })])]) {
    const want = { eu: { 1: 'Forever', 2: 'Förëvër', [ALL]: 'Forever' }, us: { 1: 'Förëvër', [ALL]: 'Förëvër' }, [ALL]: { 1: 'Förëvër', 2: 'Förëvër', [ALL]: 'Förëvër' } }[r];
    const n = { eu: { 1: 3, 2: 3, [ALL]: 6 }, us: { 1: 4, [ALL]: 4 }, [ALL]: { 1: 7, 2: 3, [ALL]: 10 } }[r];
    for (const rs of Object.keys(want)) assert.deepEqual(s.tops[rs][0], { surname: want[rs], n: n[rs] }, `${r} ${rs}`);
    if (r !== 'us') assert.deepEqual(s.tops[ALL][1], { surname: 'Lock', n: 2 });
  }
});
