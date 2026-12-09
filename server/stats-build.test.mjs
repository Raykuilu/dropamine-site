// Grands chiffres en colonnes (03/12, allègement du serveur) : exactement le même résultat que l'ancien calcul (bench/stats-legacy.mjs),
// fiches de forme inattendue comprises (stats ou métiers absents, valeurs nulles, décimales, texte, -0, guilde nulle…)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrawlDb } from './crawl.mjs';
import { buildStats, PlayerStore, writeJsonChunked } from './stats-build.mjs';
import { buildStatsLegacy } from './bench/stats-legacy.mjs';
import { worldSlim } from './stats-lib.mjs';

let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = a => a[Math.floor(rnd() * a.length)];
const STATS = ['kills', 'quests', 'deaths', 'hk', 'pvpDeaths', 'duelsWon', 'duelsLost', 'killingBlows', 'dungeons', 'bossKills', 'bosses', 'flights', 'fish', 'cheers',
  'critters', 'manaPotions', 'healthPotions', 'factionDeaths', 'dungeonDeaths', 'questsAbandoned', 'fallDeaths', 'hearth', 'mounts', 'food', 'drinks', 'fatigueDeaths'];
function player(i) {
  const region = i % 5 === 0 ? 'us' : 'eu', level = pick([5, 12, 25, 40, 59, 60, 60, 60]);
  const stats = {}; for (const k of STATS) if (rnd() < 0.9) stats[k] = Math.floor(rnd() * (k === 'kills' ? 50000 : 400));
  if (i % 17 === 0) stats.deaths = null; if (i % 19 === 0) stats.quests = 12.5; if (i % 23 === 0) stats.hk = '7'; if (i % 29 === 0) stats.fish = -0;
  const p = {
    key: `${region}/p${i}-s${i % 13}`, region, slug: `p${i}-s${i % 13}`, name: 'P' + i, surname: 'S' + (i % 13), class: 'X', classId: pick([1, 2, 3, 4, 5, 8, 9, 11]),
    raceId: pick([1, 2, 3, 4, 5, 6, 7, 8]), gender: pick(['MALE', 'FEMALE', undefined]), faction: pick(['ALLIANCE', 'HORDE']), level, rulesetId: pick([1, 1, 2, 3, 15]),
    total: Math.floor(rnd() * 2400), defense: Math.floor(rnd() * 300), defenseEst: rnd() < 0.2 || undefined, lastLogin: Date.UTC(2026, 11, 3) - Math.floor(rnd() * 20 * 864e5),
    guild: i % 7 === 0 ? null : i % 11 === 0 ? undefined : { name: 'G' + (i % 9), slug: 'g' + (i % 9), id: i % 9 },
    stats: i % 31 === 0 ? undefined : i % 37 === 0 ? {} : stats,
    professions: i % 13 === 0 ? undefined : [{ id: pick([164, 165, 171, 182, 186, 197, 202, 333, 393]), name: 'x', skill: Math.floor(rnd() * 301), max: 300, recipes: Math.floor(rnd() * 80) },
      { id: pick([185, 129, 356]), skill: Math.floor(rnd() * 301), ...(rnd() < 0.5 ? { recipes: 3 } : {}) }],
    equipped: i % 3 === 0 ? ['maces2h', 'feral'] : i % 3 === 1 ? ['swords'] : undefined, avatar: rnd() < 0.5 ? `https://x.invalid/${i}.jpg` : undefined,
    weaponList: [{ id: 1, rank: 2 }], preview: false, complete: true,
  };
  return p;
}
function mkDb(n = 400) {
  const db = openCrawlDb(':memory:');
  // 09/12 : fiches lues dans l'ordre de la table (rowid, par tranches : read-slices.mjs) ; l'ancien calcul (allPlayers) suit le plan de
  // SQLite : sans l'index partiel chars_read (08/12), c'est aussi l'ordre de la table, la référence d'avant le 08/12
  db.exec('DROP INDEX IF EXISTS chars_read');
  const ins = db.prepare('INSERT INTO chars (key, region, slug, level, fetched, data, cls, rs) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (let i = 0; i < n; i++) { const p = player(i); ins.run(p.key, p.region, p.slug, p.level, 20780 + (i % 9), JSON.stringify(p), p.classId, p.rulesetId); }
  db.prepare('INSERT INTO ov (key, data) VALUES (?, ?)').run('eu/p1-s1', JSON.stringify({ avatar: 'https://ov.invalid/a.jpg' }));
  db.prepare("INSERT INTO sk (region, rs, skill, v, key) VALUES ('eu', 1, 'score', 55.5, ?)").run(player(1).key);
  return db;
}
const strip = o => (Array.isArray(o) ? o.map(strip) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k, v]) => k !== 'at' || typeof v !== 'string').map(([k, v]) => [k, strip(v)])) : o);
const norm = r => JSON.parse(JSON.stringify({ stats: strip(r.stats), sitemap: r.sitemap, agg: r.agg.result(new Date(0)) }));

test('grands chiffres en colonnes : résultat identique à l’ancien calcul (par région, par type, Monde, centiles, plan du site, agrégats)', () => {
  const db = mkDb(), now = Date.now; Date.now = () => Date.UTC(2026, 11, 3, 12);
  try {
    const a = norm(buildStatsLegacy(db)), b = norm(buildStats(db));
    assert.ok(Object.keys(a.stats.by).length > 6 && a.sitemap.length > 100);
    assert.deepEqual(b, a);
  } finally { Date.now = now; }
});

test('fiche recréée : mêmes champs et valeurs que worldSlim (plus fetched), valeurs de forme inattendue gardées', () => {
  const s = new PlayerStore();
  for (let i = 0; i < 120; i++) { const p = player(i); assert.equal(s.add(p, 20790), i); assert.deepEqual(s.view(i), { ...worldSlim(p), fetched: 20790 }, p.key); }
  assert.ok(Object.is(s.view(29).stats.fish, -0), '-0 gardé');
  assert.equal(s.view(23).stats.hk, '7'); assert.equal(s.view(19).stats.quests, 12.5); assert.equal(s.view(17).stats.deaths, null);
  assert.equal(s.guilds.length, 9, 'guildes partagées');
  assert.deepEqual([...s.range(0, 10).where(i => s.ints.level.get(i) >= 60)].map(p => p.level >= 60), [...s.range(0, 10).filter(p => p.level >= 60)].map(() => true));
});

test('résultat des gros calculs écrit par morceaux : même texte que JSON.stringify, lecteur inchangé', async () => {
  const fs = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const file = join(tmpdir(), `job-${process.pid}.json`);
  const cases = [
    { rows: [['eu', 1, 55.123456789, 'eu/a-b', 8, 'HORDE'], ['us', 2, 0, 'us/c-d', null, undefined]], parts: [['eu/a-b', '{"total":99,"x":"é\\"'], ['k', '{}']], n: 3, skip: undefined, o: { a: [1, undefined] } },
    { rows: [], parts: [] }, [1, 2, 3], null, { a: 'x'.repeat(3000), b: Array.from({ length: 5000 }, (_, i) => ({ i, s: 'ü' + i })) },
  ];
  try {
    for (const c of cases) { const want = JSON.stringify(c); writeJsonChunked(fs, file, structuredClone(c), 512); assert.equal(fs.readFileSync(file, 'utf8'), want); }
  } finally { fs.rmSync(file, { force: true }); }
});
