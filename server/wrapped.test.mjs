// Forever Wrapped 2026 (02/12) : tables de centiles, centile d'une valeur, carte de l'année
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quantiles, pctTables, pctOf, wrappedOf, WRAP_STATS, PCT_STEPS } from './wrapped-lib.mjs';

const P = (i, cls, o = {}) => ({ key: `eu/p-${i}`, level: 60, classId: cls, stats: { deaths: i, fish: i % 10, kills: 1000 + i }, ...o });

test('centiles : 101 valeurs, au moins 20 fiches ; part strictement plus petite (égalités à moitié)', () => {
  assert.equal(quantiles([1, 2, 3]), null, 'trop peu');
  const q = quantiles(Array.from({ length: 101 }, (_, i) => i));
  assert.equal(q.length, PCT_STEPS + 1); assert.deepEqual([q[0], q[50], q[100]], [0, 50, 100]);
  assert.equal(pctOf(q, 92.5), 92); assert.equal(pctOf(q, 0), 0); assert.equal(pctOf(q, 1000), 100);
  assert.equal(pctOf(Array(101).fill(0), 0), 50, 'tout le monde à égalité : 50 %');
  assert.equal(pctOf(null, 5), null);
  assert.ok(WRAP_STATS.includes('fallDeaths') && WRAP_STATS.includes('critters') && WRAP_STATS.includes('hk'));
});

test('tables par type : toutes classes et par classe (niveau 10 et plus) ; classe trop petite sans table', () => {
  const ps = [...Array.from({ length: 100 }, (_, i) => P(i, 1)), ...Array.from({ length: 5 }, (_, i) => P(200 + i, 8)), { level: 5, classId: 1, stats: { deaths: 999 } }];
  const t = pctTables(ps);
  assert.deepEqual(t.n, { all: 105, 1: 100, 8: 5 });
  assert.ok(t.stats.deaths.all && t.stats.deaths.cls[1]); assert.equal(t.stats.deaths.cls[8], undefined, '5 mages : pas de centile');
  assert.equal(t.stats.deaths.cls[1][100], 99, 'niveau 5 exclu');
});

test('carte : stats avec centile de classe et global, faits marquants, meilleur rang, 60 atteint, premier point, /played déclaré', () => {
  const t = pctTables(Array.from({ length: 100 }, (_, i) => P(i, 1)));
  const me = P(95, 1, { name: 'Ray', surname: 'Kuilu', rulesetId: 1, total: 2000, played: 3600, guild: { name: 'G' }, history: [{ d: '2026-11-28' }, { d: '2026-11-26' }] });
  const ranks = { score: { r: 4, of: 1000, v: 87.456 }, total: { r: 50, of: 1000 }, p356: { r: 3, of: 900 }, level: { r: 1, of: 1000, at: '2026-11-27', pre: false } };
  const w = wrappedOf(me, ranks, t);
  assert.equal(w.year, 2026); assert.equal(w.key, 'eu/p-95');
  assert.ok(Math.abs(w.stats.deaths.pctClass - 95) <= 1, String(w.stats.deaths.pctClass)); assert.equal(w.stats.deaths.v, 95);   // table de 101 valeurs : à 1 point près
  assert.deepEqual(w.score, { v: 87.46, r: 4, of: 1000 });
  assert.ok(!('rankBest' in w), '03/12 : plus de rang par compétence (« uniquement score global »)'); assert.equal(w.guildRank, null);
  assert.deepEqual(wrappedOf(me, ranks, t, { guildRank: { key: 'eu/g', r: 2, of: 9, v: 80, top: { key: 'eu/x' } } }).guildRank.of, 9, 'écran guilde transmis');
  assert.ok(w.highlights.length && w.highlights.length <= 5 && w.highlights.every(h => h.pctClass >= 75));
  assert.ok(w.highlights.some(h => h.stat === 'deaths'), 'morts parmi les faits marquants');
  assert.ok(!w.highlights.some(h => h.stat === 'fish'), 'poissons (centile moyen) : pas un fait marquant');
  assert.equal(w.reached60, '2026-11-27'); assert.equal(w.firstSeen, '2026-11-26');
  assert.deepEqual(w.played, { seconds: 3600, declared: true });
  assert.deepEqual(w.sample, { all: 100, cls: 100 });
  assert.equal(wrappedOf(P(1, 1, { level: 60 }), { level: { at: '2026-11-20', pre: true } }, t).reached60, null, 'déjà 60 à la première lecture : pas de date');
  assert.equal(wrappedOf(null), null);
});

test('câblage : tables dans le fil des statistiques, route /hs/wrapped en cache, calcul dans le fil principal', () => {
  const sw = readFileSync(new URL('./stats-build.mjs', import.meta.url), 'utf8'), rt = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8'), srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(sw, /pct\[x \+ '\/' \+ t\] = pctTables\(part\)/); assert.match(sw, /stats: \{ at: Date\.now\(\), by, codex, pct \}/, 'tables à part, jamais dans /hs/stats ni /hs/codex');
  assert.match(rt, /p === '\/hs\/wrapped'/);
  assert.match(srv, /if \(fn === 'wrapped'\)/);
});
