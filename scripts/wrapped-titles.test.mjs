// Forever Wrapped 2026 : titre de personnalité (titres.md du GRAPHIC DESIGNER, mise à jour du 03/12 : 3 étapes, N1-N20, secours, faits)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WRAPPED_TITLES, WRAPPED_TITLES_N, WRAPPED_FAMILIES, DEFAULT_TITLE, WRAPPED_RATIO_LABELS, wrappedTitle, wrappedName, wrappedFacts, fmtNum } from './wrapped-titles.mjs';
import { WRAP_RATIOS } from '../server/wrapped-lib.mjs';

const pick = (t, ...k) => Object.fromEntries(k.map(x => [x, t[x]]));

test('étape A, lignes 1-25 : la plus rare gagne, égalité → la plus haute du tableau', () => {
  assert.equal(WRAPPED_TITLES.length, 25); assert.equal(WRAPPED_TITLES_N.length, 20);
  const w = { name: 'Gue', surname: 'Rrier', level: 60, gender: 'MALE', stats: { critters: { pctClass: 93 }, fish: { pctClass: 93 }, kills: { pctClass: 94 } } };
  assert.deepEqual(pick(wrappedTitle(w), 'title', 'id', 'kind', 'stat', 'dir', 'pct'), { title: 'Fléau des Lapins', id: 'critters:up', kind: 'main', stat: 'critters', dir: 'up', pct: 93 }, 'égalité 93 : critters ; kills sous 95');
  assert.equal(wrappedTitle(w).quip, 'Elles s’en souviennent.');
  assert.equal(wrappedName(w, wrappedTitle(w).title), 'Gue Rrier, Fléau des Lapins');
  assert.equal(wrappedTitle({ ...w, stats: { fish: { pctClass: 99 }, critters: { pctClass: 93 } } }).title, 'le Pêcheur contemplatif');
  assert.equal(wrappedTitle({ ...w, gender: 'FEMALE', stats: { fish: { pctClass: 99 } } }).title, 'la Pêcheuse contemplative');
  assert.equal(wrappedTitle({ ...w, stats: { fish: { pctClass: 99 } } }, 'en').title, 'the Patient Angler');
  assert.equal(wrappedTitle({ ...w, stats: { fish: { pctClass: null, pctAll: 95 } } }).title, 'le Pêcheur contemplatif', 'pctAll en repli');
});

test('centile : pctLvl (tranche) avant pctClass avant pctAll', () => {
  const w = { level: 33, stats: { fish: { pctLvl: 92, pctClass: 20, pctAll: 10 } } };
  assert.deepEqual(pick(wrappedTitle(w), 'stat', 'pct', 'src'), { stat: 'fish', pct: 92, src: 'lvl' });
  assert.equal(wrappedTitle({ level: 33, stats: { fish: { pctLvl: 40, pctClass: 99 } } }).kind, 'default', 'la tranche décide, même si la classe tous niveaux dirait mieux');
});

test('sens bas : l’Immortel seulement au niveau 60 ; titre par défaut', () => {
  const w = { level: 60, gender: 'MALE', stats: { deaths: { pctClass: 3 } } };
  assert.deepEqual(pick(wrappedTitle(w), 'title', 'stat', 'dir', 'pct'), { title: "l'Immortel", stat: 'deaths', dir: 'down', pct: 3 });
  assert.equal(wrappedTitle({ ...w, level: 12 }).kind, 'default', 'personnage tout neuf : ni immortel ni prudent');
  assert.equal(wrappedTitle({ level: 60, gender: 'FEMALE', stats: {} }).title, "l'Aventurière");
  assert.equal(wrappedTitle(null, 'en').title, 'the Adventurer');
});

test('N1-N11 : ratios, conditions de volume, chute remplie', () => {
  const base = { level: 60, gender: 'FEMALE', stats: { deaths: { v: 20 }, fallDeaths: { v: 9 }, kills: { v: 300 } } };
  const t = wrappedTitle({ ...base, ratios: { fallShare: { v: 0.45, pctLvl: 97 } } });
  assert.notEqual(wrappedTitle({ ...base, ratios: { fallShare: { v: 0.06, pctLvl: 97 } } }).id, 'N4', 'N4 : au moins 15 % des morts (vraies fiches : 90e centile vers 5 %)');
  assert.ok(!wrappedFacts({ ...base, ratios: { fallShare: { v: 0.06, pctLvl: 97 } } }, 'fr', { stat: null }).some(x => x.stat === 'fallDeaths'), 'fait des chutes : 15 % aussi');
  assert.deepEqual(pick(t, 'id', 'kind', 'stat', 'title', 'quip'), { id: 'N4', kind: 'ratio', stat: 'fallShare', title: 'l’Amie de la gravité', quip: '45 % de tes morts : le sol.' });
  assert.equal(wrappedTitle({ ...base, stats: { ...base.stats, fallDeaths: { v: 2 } }, ratios: { fallShare: { v: 0.1, pctLvl: 97 } } }).kind, 'default', 'N4 : au moins 3 chutes');
  // N1 : sens bas, niveau ≥ 15 ; {kills} = total de l'année
  const p = wrappedTitle({ level: 22, stats: { kills: { v: 40 } }, ratios: { killsPerLevel: { v: 1.8, pctLvl: 4 } } }, 'en');
  assert.deepEqual(pick(p, 'id', 'title', 'quip'), { id: 'N1', title: 'the Pacifist', quip: 'Level 22 with only 40 kills. The wolves thank you.' });
  // N5 : « 1 quête sur n » sur les quêtes acceptées (rendues + abandonnées)
  const a = wrappedTitle({ level: 30, stats: { quests: { v: 60 }, questsAbandoned: { v: 20 } }, ratios: { abandonRate: { v: 0.333, pctLvl: 95 } } });
  assert.equal(a.quip, '1 quête sur 4 abandonnée en route. Les PNJ attendent encore.');
  // N7 : boissons / nourriture jamais à toutes classes
  const d = { level: 40, stats: { drinks: { v: 80 } } };
  assert.equal(wrappedTitle({ ...d, ratios: { drinksPerFood: { v: 8, pctAll: 99 } } }).kind, 'default');
  assert.equal(wrappedTitle({ ...d, ratios: { drinksPerFood: { v: 8, pctLvl: 96 } } }).id, 'N7');
  assert.equal(wrappedTitle({ ...d, ratios: { drinksPerFood: { v: 8, pctLvl: 96 } } }).quip, '8 boissons pour 1 repas.');
  // tous les ratios des titres existent côté serveur
  for (const r of WRAPPED_TITLES_N.filter(r => r.ratio)) assert.ok(WRAP_RATIOS[r.ratio], r.ratio);
  for (const k of Object.keys(WRAP_RATIOS)) assert.ok(WRAPPED_RATIO_LABELS[k], 'libellé ' + k);
});

test('N12-N20 : rang 1 de la guilde (au moins 5 membres), rareté 100 − 50 / taille', () => {
  const w = { level: 40, gender: 'FEMALE', guild: 'Les Pintes', stats: { drinks: { v: 300 }, fish: { v: 50, pctLvl: 97 } }, guildStats: { name: 'Les Pintes', n: 41, ranks: { drinks: { r: 1, of: 30 } } } };
  const t = wrappedTitle(w);
  assert.deepEqual(pick(t, 'id', 'kind', 'title', 'quip', 'rank'), { id: 'N15', kind: 'guild', title: 'la Sommelière de la guilde', quip: 'Première au comptoir de Les Pintes.', rank: 1 }, '98,8 > 97');
  assert.equal(wrappedTitle({ ...w, guildStats: { ...w.guildStats, n: 10 } }).stat, 'fish', 'guilde de 10 : 95 < 97');
  assert.notEqual(wrappedTitle({ ...w, guildStats: { name: 'x', n: 41, ranks: { drinks: { r: 1, of: 4 } } } }).kind, 'guild', 'moins de 5 membres classés');
});

test('étape B : titre de secours de la famille, seuil 75 ; rang 2-3 dans une guilde d’au moins 10 = 80', () => {
  assert.deepEqual(pick(wrappedTitle({ level: 25, gender: 'MALE', stats: { fish: { v: 5, pctLvl: 78 }, kills: { v: 9, pctLvl: 76 } } }), 'title', 'id', 'kind', 'stat', 'pct'),
    { title: 'le Pêcheur du dimanche', id: 'fb:fishing', kind: 'fallback', stat: 'fish', pct: 78 });
  assert.equal(wrappedTitle({ level: 60, gender: 'FEMALE', stats: { deaths: { v: 4, pctLvl: 20 }, cheers: { v: 3, pctLvl: 76 } } }).title, 'la Prudente', 'sens bas ≤ 25 au niveau 60');
  assert.equal(wrappedTitle({ level: 59, stats: { deaths: { v: 4, pctLvl: 20 } } }).kind, 'default');
  assert.equal(wrappedTitle({ level: 30, stats: { deaths: { v: 90, pctLvl: 85 }, cheers: { v: 3, pctLvl: 76 } } }, 'en').title, 'the Revenant');
  const g = wrappedTitle({ level: 30, stats: { hk: { v: 12, pctLvl: 40 }, cheers: { v: 3, pctLvl: 76 } }, guildStats: { name: 'G', n: 30, ranks: { hk: { r: 2, of: 12 } } } });
  assert.deepEqual(pick(g, 'id', 'rank', 'of', 'pct'), { id: 'fb:pvp', rank: 2, of: 12, pct: null });
  assert.equal(wrappedTitle({ level: 30, stats: { hk: { v: 12 } }, guildStats: { name: 'G', n: 30, ranks: { hk: { r: 2, of: 9 } } } }).kind, 'default', 'guilde de moins de 10');
  // 03/12 (CHEF) : secours sans aucun fait à montrer → Aventurier
  assert.equal(wrappedTitle({ level: 60, gender: 'FEMALE', stats: { deaths: { v: 4, pctLvl: 20 } } }).kind, 'default', 'Prudente sans fait');
  assert.equal(wrappedTitle({ level: 30, stats: { deaths: { v: 90, pctLvl: 85 }, pvpDeaths: { v: 9, pctLvl: 76 } } }).kind, 'default', 'les morts ne font pas un fait pour un titre de morts');
  // chaque stat des lignes 1-25 a une famille
  for (const [stat, dir] of WRAPPED_TITLES) assert.ok(Object.values(WRAPPED_FAMILIES).some(f => f[0].includes(`${stat}:${dir}`) || f[0].includes(stat)), stat);
  assert.equal(DEFAULT_TITLE[2], 'the Adventurer');
});

test('faits : priorités, une stat une fois, jamais la stat du titre, « moins » seulement flatteur', () => {
  const w = { level: 33, gender: 'FEMALE', classId: 1, lvlBand: { id: '20-39', scope: 'class' }, guild: 'G',
    stats: { fish: { v: 40, pctLvl: 99, avgLvl: 4 }, cheers: { v: 30, pctLvl: 90, avgLvl: 3 }, deaths: { v: 4, pctLvl: 5, avgLvl: 20 }, quests: { v: 10, pctLvl: 10, avgLvl: 40 },
      drinks: { v: 50, pctLvl: 80 }, kills: { v: 200, pctLvl: 82 } },
    ratios: { killsPerDeath: { v: 50, pctLvl: 96 } }, guildStats: { name: 'G', n: 20, ranks: { drinks: { r: 1, of: 12 }, kills: { r: 3, of: 12 } } } };
  const t = wrappedTitle(w); assert.equal(t.stat, 'fish');
  const f = wrappedFacts(w, 'fr', t);
  assert.deepEqual(f.map(x => x.text), ['1re de la guilde en boissons', '10× plus d’acclamations que les niveaux 20-39', '50 victimes par mort'], 'une sorte de fait chacune d’abord');
  assert.equal(wrappedFacts({ level: 33, lvlBand: w.lvlBand, stats: { deaths: { v: 4, avgLvl: 20 } } }, 'fr', { stat: null })[0].quip, 'Le cimetière t’a presque oublié.');
  assert.ok(!f.some(x => x.stat === 'fish'), 'pas la stat du titre'); assert.ok(!f.some(x => x.stat === 'quests'), 'jamais « moins de quêtes »');
  const en = wrappedFacts(w, 'en'); assert.equal(en[0].text, '#1 in the guild for drinks'); assert.equal(en[0].quip, 'Nobody in G does it better.');
  // sans guilde ni moyenne : ratio puis centile, au plus 3
  const s = wrappedFacts({ ...w, guildStats: null, stats: { ...w.stats, cheers: { v: 30, pctLvl: 90 }, deaths: { v: 4, pctLvl: 5 } } }, 'fr');
  assert.deepEqual(s.map(x => x.kind), ['ratio', 'pct', 'pct']);
  assert.equal(s[0].text, '50 victimes par mort'); assert.equal(s[1].text, 'Plus d’acclamations que 90 % des Guerriers de niveau 20-39');
  assert.deepEqual(wrappedFacts(null), []);
  // 03/12 (CHEF) : jamais deux « 1er de la guilde » ; un titre de morts n'a aucun fait de morts (« la Cible préférée », « Plus de morts… »)
  const g3 = wrappedFacts({ level: 60, gender: 'FEMALE', classId: 1, stats: { dungeons: { v: 50 }, bossKills: { v: 90 }, food: { v: 300 }, fish: { v: 8, pctClass: 80 } },
    guildStats: { name: 'G', n: 30, ranks: { dungeons: { r: 1, of: 20 }, bossKills: { r: 1, of: 20 }, food: { r: 1, of: 20 } } } }, 'fr', { stat: null });
  assert.equal(g3.filter(x => x.kind === 'guild').length, 1); assert.equal(g3.length, 2);
  const cib = { level: 60, classId: 5, stats: { pvpDeaths: { v: 300, pctClass: 97 }, deaths: { v: 500, pctClass: 90 }, hk: { v: 400, pctClass: 78 }, fish: { v: 40, pctClass: 88 } } };
  const ct = wrappedTitle(cib); assert.equal(ct.stat, 'pvpDeaths');
  assert.deepEqual(wrappedFacts(cib, 'fr', ct).map(x => x.stat), ['fish'], 'ni morts ni JcJ après « la Cible préférée »');
  assert.equal(wrappedFacts(cib, 'fr', { stat: 'quests', dir: 'up' }).filter(x => ['deaths', 'pvpDeaths'].includes(x.stat)).length, 1, 'un seul fait sur les morts');
  assert.equal(fmtNum(2.44, 'fr'), '2,4'); assert.equal(fmtNum(1234.6, 'fr'), '1\u00a0235'); assert.equal(fmtNum(12.4, 'en'), '12');
});

test('accord (03/12, CHEF) : singulier sous 2 en FR, sauf 1 en EN ; « le Pilier de taverne » ; titre sans fait → meilleur centile de tranche ≥ 60', () => {
  const d = (v, lang) => wrappedFacts({ level: 30, stats: { dungeons: { v: 9 } }, ratios: { dungeonDeathRate: { v, pctLvl: 95 } } }, lang, { stat: null }).find(x => x.stat === 'dungeonDeaths')?.text;
  assert.equal(d(0.7, 'fr'), '0,7 mort par donjon'); assert.equal(d(2.5, 'fr'), '2,5 morts par donjon');
  assert.equal(d(0.7, 'en'), '0.7 deaths per dungeon'); assert.equal(d(1, 'en'), '1 death per dungeon'); assert.equal(d(1, 'fr'), '1 mort par donjon');
  const n1 = wrappedTitle({ level: 22, stats: { kills: { v: 1 } }, ratios: { killsPerLevel: { v: 0.05, pctLvl: 2 } } });
  assert.equal(n1.id, 'N1'); assert.match(n1.quip, /seulement 1 victime\./);
  const k = wrappedFacts({ level: 30, stats: { deaths: { v: 5 }, kills: { v: 9 } }, ratios: { killsPerDeath: { v: 1.8, pctLvl: 95 } } }, 'fr', { stat: null });
  assert.equal(k[0].text, '1,8 victime par mort');
  assert.equal(wrappedTitle({ level: 40, stats: { drinks: { v: 200, pctLvl: 97 } } }).title, 'le Pilier de taverne');
  // titre principal sans fait : meilleur pctLvl ≥ 60 d'une autre famille ; sous 60, rien
  const base = { level: 32, classId: 7, lvlBand: { id: '20-39', scope: 'class' }, stats: { duelsLost: { v: 40, pctLvl: 98 }, fish: { v: 3, pctLvl: 64 }, cheers: { v: 2, pctLvl: 61 }, duelsWon: { v: 9, pctLvl: 70 } } };
  const t = wrappedTitle(base); assert.equal(t.stat, 'duelsLost');
  assert.deepEqual(wrappedFacts(base, 'fr', t).map(x => x.text), ['Plus de poissons pêchés que 64 % des Chamans de niveau 20-39']);
  assert.deepEqual(wrappedFacts({ ...base, stats: { ...base.stats, fish: { v: 3, pctLvl: 59 }, cheers: { v: 2, pctLvl: 40 } } }, 'fr', t), []);
  assert.deepEqual(wrappedFacts(base, 'fr', { ...t, kind: 'fallback' }), [], 'pas pour un titre de secours');
});
