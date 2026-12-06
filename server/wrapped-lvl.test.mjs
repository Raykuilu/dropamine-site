// 03/12 (le user : « tous mes potes sont aventurier ») : centiles par tranche de niveau, ratios, rangs dans la guilde, 3 faits
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { pctTables, wrappedOf, bandOf, ratiosOf, guildColumns, guildRanksOf, LVL_MIN_CLS } from './wrapped-lib.mjs';
import { guildStatRanks } from './hs-index.mjs';
import { withUnz } from './zdata.mjs';

test('tranches de niveau', () => {
  assert.deepEqual([5, 10, 19, 20, 39, 40, 59, 60, null].map(bandOf), ['1-19', '1-19', '1-19', '20-39', '20-39', '40-59', '40-59', '60', null]);
});

test('ratios : seulement avec assez de dénominateur, arrondis au millième', () => {
  const r = ratiosOf({ kills: 1000, deaths: 3, fallDeaths: 1, quests: 19, questsAbandoned: 5, drinks: 30, food: 10, hk: 7, dungeons: 5, dungeonDeaths: 2 });
  assert.deepEqual(r.killsPerDeath, { v: 333.333, num: 1000, den: 3 });
  assert.equal(r.fallShare, undefined, '3 morts < 5');
  assert.equal(r.abandonRate, undefined, '19 quêtes < 20');
  assert.equal(r.drinksPerFood.v, 3);
  assert.equal(r.hkPerPvpDeath, undefined, 'pas de pvpDeaths');
  assert.equal(r.dungeonDeathRate.v, 0.4);
  assert.deepEqual(ratiosOf({}), {});
});

// population : 300 niveaux 60 (classe 1) avec beaucoup de tout, 100 niveaux 33 (classe 1 : 50, classe 2 : 50) avec peu
const pop = () => {
  const out = [];
  for (let i = 0; i < 300; i++) out.push({ level: 60, classId: 1, stats: { kills: 20000 + i * 10, deaths: 100 + i, fish: 500 + i, drinks: 400, food: 100 } });
  for (let i = 0; i < 100; i++) out.push({ level: 33, classId: i < 50 ? 1 : 2, stats: { kills: 1000 + i * 10, deaths: 20 + (i % 10), fish: i, drinks: 10 + i, food: 10 } });
  return out;
};

test('pctLvl : un niveau 33 se compare aux 20-39 (repli toutes classes sous 200), les 60 à leur classe', () => {
  const T = pctTables(pop());
  assert.equal(T.nl['20-39'].all, 100); assert.equal(T.nl['60'][1], 300);
  assert.deepEqual(Object.keys(T.stats.kills.lvl['20-39'].cls), [], 'tranche × classe sous 200 : pas de table (jamais lue)');
  assert.deepEqual(Object.keys(T.stats.kills.lvl['60'].cls), ['1']);
  assert.deepEqual(Object.keys(T.stats.kills.cls).sort(), ['1', '2']);
  const low = wrappedOf({ key: 'eu/a-b', level: 33, classId: 1, stats: { kills: 1990, deaths: 25, fish: 99, drinks: 109, food: 10 } }, null, T);
  assert.ok(low.stats.kills.pctClass < 30, `pctClass ${low.stats.kills.pctClass} (contre les 60)`);
  assert.ok(low.stats.kills.pctLvl >= 95, `pctLvl ${low.stats.kills.pctLvl}`);
  assert.deepEqual(low.lvlBand, { id: '20-39', scope: 'all', n: 100 });
  assert.ok(low.ratios.drinksPerFood.pctLvl >= 95 && low.ratios.drinksPerFood.v === 10.9);
  const top = wrappedOf({ key: 'eu/c-d', level: 60, classId: 1, stats: { kills: 25000 } }, null, T);
  assert.deepEqual(top.lvlBand, { id: '60', scope: 'class', n: 300 });
  assert.ok(LVL_MIN_CLS === 200 && top.stats.kills.pctLvl === 100);
  // champs existants gardés
  for (const k of ['pctClass', 'pctAll']) assert.ok(k in low.stats.kills);
  assert.ok(Array.isArray(low.highlights) && 'sample' in low);
});

test('rangs dans la guilde : colonnes triées, égalité même rang, ratios compris', () => {
  const g = guildColumns([{ drinks: 50, food: 10 }, { drinks: 50, food: 10 }, { drinks: 10, food: 20 }, { drinks: 5 }, null]);
  assert.equal(g.n, 5);
  assert.deepEqual([...g.cols.drinks], [5, 10, 50, 50]);
  const r = guildRanksOf({ drinks: 50, food: 10 }, g);
  assert.deepEqual(r.ranks.drinks, { r: 1, of: 4 });
  assert.deepEqual(r.ranks.food, { r: 2, of: 3 });
  assert.deepEqual(r.ranks.drinksPerFood, { r: 1, of: 3 });
  assert.equal(guildRanksOf({ drinks: 0 }, g).ranks.drinks, undefined, 'valeur nulle : pas de rang');
  assert.equal(guildRanksOf({ drinks: 1 }, null), null);
});

test('faits : 3 plus rares, une stat une fois, rangs de guilde comptés à partir de 5 membres', () => {
  const T = pctTables(pop());
  const char = { key: 'eu/a-b', level: 33, classId: 1, guild: { name: 'Everybody Knows' }, stats: { kills: 1990, deaths: 25, fish: 99, drinks: 109, food: 10 } };
  const guildStats = { n: 8, ranks: { drinks: { r: 1, of: 8 }, fish: { r: 1, of: 8 }, kills: { r: 4, of: 8 } } };
  const w = wrappedOf(char, null, T, { guildStats });
  assert.equal(w.facts.length, 3);
  assert.equal(new Set(w.facts.map(f => f.stat)).size, 3);
  for (const f of w.facts) {
    assert.ok(['lvl', 'ratio', 'guild'].includes(f.kind));
    if (f.kind === 'guild') assert.ok(f.rank >= 1 && f.of >= 5 && !('pct' in f)); else assert.ok(Number.isFinite(f.pct) && !('rank' in f));
    assert.ok(!('rare' in f));
  }
  assert.deepEqual(w.guildStats, { name: 'Everybody Knows', ...guildStats });
  assert.ok(!w.facts.some(f => f.kind === 'guild' && f.stat === 'kills'), '4e : pas un fait (podium seulement)');
  const agg = wrappedOf(char, null, T, { extras: false });
  assert.deepEqual([agg.facts, agg.ratios, agg.lvlBand, agg.stats.kills.pctLvl], [[], {}, null, null], 'agrégats : sans extras');
  assert.equal(agg.stats.kills.pctClass, w.stats.kills.pctClass);
  const few = wrappedOf(char, null, T, { guildStats: { n: 3, ranks: { drinks: { r: 1, of: 3 } } } });
  assert.ok(!few.facts.some(f => f.kind === 'guild'), 'guilde de 3 : pas de fait de guilde');
  const none = wrappedOf({ ...char, guild: null }, null, T, { guildStats });
  assert.equal(none.guildStats, null);
  const bare = wrappedOf({ key: 'eu/x-y', level: 33, stats: { kills: 5 } }, null, null);
  assert.deepEqual([bare.facts, bare.ratios.killsPerDeath, bare.stats.kills.pctLvl], [[], undefined, null]);
});

test('guildStatRanks : index chars_guild, cache 1 h, même type de royaume', () => {
  const db = withUnz(new DatabaseSync(':memory:'));   // unz(data) : comme chaque connexion du serveur (zdata.mjs)
  db.exec('CREATE TABLE chars (key TEXT PRIMARY KEY, guild TEXT, rs INTEGER, data TEXT); CREATE INDEX chars_guild ON chars (guild);');
  const ins = db.prepare('INSERT INTO chars VALUES (?, ?, ?, ?)');
  for (let i = 0; i < 6; i++) ins.run(`eu/r-m${i}`, 'eu/r/g', 1, JSON.stringify({ stats: { drinks: i * 10, food: 10 } }));
  ins.run('eu/r-z', 'eu/r/g', 2, JSON.stringify({ stats: { drinks: 999 } }));   // autre type de royaume : ignoré
  ins.run('eu/r-nog', null, 1, JSON.stringify({ stats: { drinks: 1 } }));
  const r = guildStatRanks(db, 'eu/r-m5', 1000);
  assert.deepEqual(r.ranks.drinks, { r: 1, of: 6 });
  assert.equal(r.n, 6);
  ins.run('eu/r-m9', 'eu/r/g', 1, JSON.stringify({ stats: { drinks: 500 } }));
  assert.deepEqual(guildStatRanks(db, 'eu/r-m5', 2000).ranks.drinks, { r: 1, of: 6 }, 'cache');
  assert.deepEqual(guildStatRanks(db, 'eu/r-m5', 1000 + 3600e3 + 1).ranks.drinks, { r: 2, of: 7 }, 'cache expiré');
  assert.equal(guildStatRanks(db, 'eu/r-nog'), null);
  const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT json_extract(data, '$.stats') AS s FROM chars INDEXED BY chars_guild WHERE guild = ? AND rs = ? AND data IS NOT NULL`).all('x', 1).map(x => x.detail).join(' ');
  assert.match(plan, /chars_guild/);
});
