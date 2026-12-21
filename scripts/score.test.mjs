// Tests du calcul de score (node --test scripts/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, pickStats, pickReps } from './build.mjs';

const prof = (id, skill, max) => ({ profession: { id, name: 'p' + id }, tiers: [{ skill_points: skill, max_skill_points: max, known_recipes: [{}, {}] }] });
const ray = {
  profile: { level: 36 },
  professions: { primaries: [prof(165, 120, 150), prof(393, 223, 300)], secondaries: [prof(185, 161, 225), prof(356, 137, 225), prof(129, 208, 225)] },
  statistics: { defense: { base: 177 } },
  equipment: { equipped_items: [
    { item_class: { id: 2 }, item_subclass: { id: 10 } },   // bâton
    { item_class: { id: 4 }, item_subclass: { id: 2 } },    // cuir (armure)
  ] },
};

test('estimation : une arme équipée = 5 × niveau', () => {
  const s = score(ray);
  assert.equal(s.parts.professions, 849);
  assert.equal(s.defense, 177);
  assert.equal(s.weapons, 180);
  assert.equal(s.total, 36 + 849 + 177 + 180);
  assert.equal(s.complete, false);
});

test('fichier Dropamine : vraies armes, score complet', () => {
  const s = score(ray, { weapons: 278 });
  assert.equal(s.total, 36 + 849 + 177 + 278);
  assert.equal(s.complete, true);
});

test('deux armes du même type ne comptent qu\'une fois', () => {
  const two = { ...ray, equipment: { equipped_items: [
    { item_class: { id: 2 }, item_subclass: { id: 7 } }, { item_class: { id: 2 }, item_subclass: { id: 7 } },
  ] } };
  assert.equal(score(two).weapons, 180);
});

import { parseEntry, parseChangelog } from './build.mjs';

test('inscription : formats acceptés', () => {
  assert.deepEqual(parseEntry('Ray Kuilu'), { region: 'eu', slug: 'ray-kuilu', key: 'eu/ray-kuilu' });
  assert.equal(parseEntry('US/Judgement-Judy').key, 'us/judgement-judy');
  assert.equal(parseEntry('eu: Dé Mine').slug, 'dé-mine');
  assert.equal(parseEntry('Ray'), null);                 // il faut prénom et nom
  assert.equal(parseEntry('xx/ray-kuilu').region, 'eu'); // région inconnue : pas un préfixe
});

test('CHANGELOG : versions, sections, puces imbriquées', () => {
  const md = '# Changelog\n\n## 3.10.0\n\n### New\n- **Big** thing with `/drop hc`\n  - detail\n- Other\n\n### Fixes\n- Fix\n\n## 3.9.0\n\n- Old\n';
  const v = parseChangelog(md);
  assert.equal(v.length, 2);
  assert.equal(v[0].version, '3.10.0');
  assert.equal(v[0].sections[0].items[0], '<b>Big</b> thing with <code>/drop hc</code> — detail');
  assert.equal(v[0].sections[1].title, 'Fixes');
  assert.equal(v[1].sections[0].items[0], 'Old');
});

import { entryFromForm } from './register.mjs';

test('formulaire GitHub → entrée', () => {
  const body = '### Région / Region\n\nEU\n\n### Personnage (prénom et nom) / Character (first name and surname)\n\nRay Kuilu\n\n### Accord / Consent\n\n- [X] ok';
  assert.equal(entryFromForm(body).key, 'eu/ray-kuilu');
  assert.equal(entryFromForm(body.replace('EU', 'KR')), null);              // région non prise en charge
  assert.equal(entryFromForm(body.replace('Ray Kuilu', 'Ray')), null);      // nom incomplet
  assert.equal(entryFromForm('n\'importe quoi'), null);
});

import { previewEntries } from './build.mjs';
test('aperçu de guilde : niveau 10+, sans les inscrits ni les retirés', () => {
  const m = (slug, level) => ({ character: { slug, level } });
  const roster = { members: [m('tim-plar', 36), m('low-guy', 9), m('ray-kuilu', 36), m('gone-away', 20), m('solo', 30)] };
  const out = previewEntries([{ region: 'eu', roster }], new Set(['eu/ray-kuilu']), new Set(['eu/gone-away']));
  assert.deepEqual(out.map(e => e.key), ['eu/tim-plar']);
  assert.equal(out[0].preview, true);
});

import { stampHtml } from './build.mjs';
test('empreintes des fichiers du site', () => {
  const h = { 'app.js': 'aaaa1111', 'style.css': 'bbbb2222' };
  const out = stampHtml('<link rel="stylesheet" href="style.css"><script src="app.js?v=0000ffff"></script>', h);
  assert.equal(out, '<link rel="stylesheet" href="style.css?v=bbbb2222"><script src="app.js?v=aaaa1111"></script>');
});

import { sitemap } from './build.mjs';
test('plan du site : pages fixes, fiches et guildes, adresses échappées', () => {
  const x = sitemap([{ key: 'eu/ray-kuilu', region: 'eu', guild: { slug: 'everybody-knows' } }, { key: 'us/a-b', region: 'us', guild: null }], '2026-11-25');
  assert.ok(x.includes('<loc>https://dropamine.app/?p=char&amp;c=eu%2Fray-kuilu</loc>'));
  assert.ok(x.includes('<loc>https://dropamine.app/?p=guild&amp;g=everybody-knows</loc>'));
  assert.ok(x.includes('<lastmod>2026-11-25</lastmod>'));
});

test('plan du site (03/12) : index sitemap.xml + fichiers de 45 000 adresses au plus (limite 50 000), lastmod de chaque adresse', async () => {
  const { sitemapFiles, sitemapUrls, SITEMAP_MAX } = await import('./build.mjs');
  assert.ok(SITEMAP_MAX <= 50000);
  const urls = Array.from({ length: 90001 }, (_, i) => ({ loc: `https://dropamine.app/?p=char&c=eu%2Fx${i}`, lastmod: i === 3 ? '2026-12-01' : null }));
  const f = sitemapFiles(urls, '2026-12-03');
  assert.deepEqual(Object.keys(f).sort(), ['sitemap-1.xml', 'sitemap-2.xml', 'sitemap-3.xml', 'sitemap.xml']);
  assert.match(f['sitemap.xml'], /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<sitemapindex xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  for (const n of [1, 2, 3]) assert.ok(f['sitemap.xml'].includes(`<sitemap><loc>https://dropamine.app/sitemap-${n}.xml</loc><lastmod>2026-12-03</lastmod></sitemap>`));
  assert.equal((f['sitemap-1.xml'].match(/<url>/g) || []).length, 45000); assert.equal((f['sitemap-3.xml'].match(/<url>/g) || []).length, 1);
  assert.ok(f['sitemap-1.xml'].includes('<loc>https://dropamine.app/?p=char&amp;c=eu%2Fx3</loc><lastmod>2026-12-01</lastmod>'));
  assert.ok(f['sitemap-1.xml'].includes('<loc>https://dropamine.app/?p=char&amp;c=eu%2Fx4</loc><lastmod>2026-12-03</lastmod>'));
  assert.deepEqual(sitemapUrls([{ key: 'eu/a', region: 'eu', guild: null }]).slice(-1), ['https://dropamine.app/?p=char&c=eu%2Fa']);
  // robots.txt annonce l'index
  assert.ok((await import('node:fs')).readFileSync(new URL('../site/robots.txt', import.meta.url), 'utf8').includes('Sitemap: https://dropamine.app/sitemap.xml'));
});

test('total comme l’addon : Défense + arme de mêlée en main + 2e case de la classe', () => {
  const up = { weapons: 999, weaponList: [{ id: 'maces2h', rank: 128 }, { id: 'polearms', rank: 151 }, { id: 'staves', rank: 103 }, { id: 'unarmed', rank: 130 }, { id: 'feral', rank: 999 }, { id: 'axes', rank: 0 }] };
  // druide au bâton : Bâtons + Combat farouche (plafonné à 180), les autres armes ne comptent pas
  const druid = score({ ...ray, profile: { level: 36, character_class: { id: 11 } } }, up);
  assert.deepEqual(druid.weaponList.map(w => w.id), ['maces2h', 'polearms', 'staves', 'unarmed', 'feral']);
  assert.equal(druid.weapons, 103 + 180);
  assert.equal(druid.total, 36 + 849 + 177 + 103 + 180);
  // guerrier : arme en main droite + arme à distance équipée (emplacements de l'armurerie)
  const eq = { equipped_items: [{ slot: { type: 'MAIN_HAND' }, item_class: { id: 2 }, item_subclass: { id: 0 } }, { slot: { type: 'RANGED' }, item_class: { id: 2 }, item_subclass: { id: 2 } }] };
  const war = score({ ...ray, profile: { level: 36, character_class: { id: 1 } }, equipment: eq }, { weapons: 1, weaponList: [{ id: 'axes', rank: 150 }, { id: 'bows', rank: 90 }, { id: 'swords', rank: 170 }] });
  assert.deepEqual(war.equipped, ['axes', 'bows']); assert.equal(war.weapons, 240);
  // paladin : pas de 2e case ; rien en main : Mains nues
  const pal = score({ ...ray, profile: { level: 36, character_class: { id: 2 } }, equipment: {} }, { weapons: 1, weaponList: [{ id: 'unarmed', rank: 60 }, { id: 'maces', rank: 170 }] });
  assert.deepEqual(pal.equipped, ['unarmed']); assert.equal(pal.weapons, 60);
  // estimation : arme de mêlée en main seulement (deux armes sans emplacement : la première de mêlée)
  const est = score({ ...ray, equipment: { equipped_items: [{ item_class: { id: 2 }, item_subclass: { id: 10 } }, { item_class: { id: 2 }, item_subclass: { id: 15 } }] } });
  assert.deepEqual(est.weaponList.map(w => w.id), ['staves']); assert.equal(est.weapons, 180);
});

test('métiers comme l’addon : les 2 meilleurs principaux + Cuisine, Pêche, Secourisme', () => {
  const three = { ...ray, professions: { ...ray.professions, primaries: [prof(165, 120, 150), prof(393, 223, 300), prof(186, 50, 75)] } };
  assert.equal(score(three).parts.professions, 849);
});

test('armes en main : depuis l’armurerie, + Combat farouche pour un druide', () => {
  const eq = { equipped_items: [{ item_class: { id: 2 }, item_subclass: { id: 10 } }] };
  const druid = score({ profile: { level: 36, character_class: { id: 11 } }, professions: {}, statistics: {}, equipment: eq }, { weapons: 100, weaponList: [{ id: 'staves', rank: 100 }] });
  assert.deepEqual(druid.equipped, ['staves', 'feral']);
  const est = score({ profile: { level: 36, character_class: { id: 11 } }, professions: {}, statistics: {}, equipment: eq });
  assert.deepEqual(est.weaponList.map(w => w.id), ['staves', 'feral']);   // l'estimation compte aussi Combat farouche
  assert.equal(est.weapons, 360);
});

import { skillSnapshot } from './build.mjs';
test('historique : chaque compétence du jour, sans les armes estimées', () => {
  const snap = skillSnapshot(score(ray, { weapons: 1, weaponList: [{ id: 'staves', rank: 103 }] }));
  assert.deepEqual(snap, { l: 36, d: 177, p165: 120, p393: 223, p185: 161, p356: 137, p129: 208, wstaves: 103 });
  assert.equal(skillSnapshot(score(ray)).wstaves, undefined);
});

test("statistiques de l'armurerie lues par identifiant (JcJ, donjons)", () => {
  const s = pickStats({ categories: [{ statistics: [{ id: 588, name: 'x', quantity: 24 }], sub_categories: [{ statistics: [
    { id: 1501, name: 'y', quantity: 11 }, { id: 319, quantity: 1 }, { id: 320, quantity: 2 }, { id: 1487, quantity: 2890 }, { id: 932, quantity: 18 }, { id: 9999, quantity: 5 }] }] }] });
  assert.deepEqual(s, { hk: 24, pvpDeaths: 11, duelsWon: 1, duelsLost: 2, killingBlows: 2890, dungeons: 18 });
});

test('réputations de l\'armurerie : deux langues, triées par avancement', () => {
  const r = pickReps({ reputations: [
    { faction: { id: 72, name: { en_US: 'Stormwind', fr_FR: 'Hurlevent' } }, standing: { raw: 14378, value: 5378, max: 12000, tier: 5, name: { en_US: 'Honored', fr_FR: 'Honoré' } } },
    { faction: { id: 69, name: { en_US: 'Darnassus', fr_FR: 'Darnassus' } }, standing: { raw: 20246, value: 11246, max: 12000, tier: 5, name: { en_US: 'Honored', fr_FR: 'Honoré' } } }] });
  assert.deepEqual(r.map(x => x.id), [69, 72]);
  assert.deepEqual(r[1], { id: 72, n: ['Stormwind', 'Hurlevent'], t: 5, s: ['Honored', 'Honoré'], v: 5378, m: 12000 });
});

test('boss vaincus : la sous-catégorie Boss compte les boss différents et le total', () => {
  const s = pickStats({ categories: [{ name: 'Donjons et raids', statistics: [{ id: 932, quantity: 18 }], sub_categories: [{ name: 'Boss', statistics: [
    { id: 63570, name: 'VanCleef', quantity: 2 }, { id: 6140, name: 'Thermojoncteur', quantity: 1 }, { id: 1, name: 'x', quantity: 0 }] }] }] });
  assert.deepEqual(s, { dungeons: 18, bosses: 2, bossKills: 3 });
});

test('derniers loots : seulement ce qui est nouveau depuis le relevé précédent', async () => {
  const { newLoots } = await import('./build.mjs');
  const prev = { dropamine: { collection: { items: [1, 2] }, hunt: [{ id: 9, drops: 0 }] }, loots: [[5, '2026-11-01']] };
  const up = { at: '2026-11-26T10:00:00Z', collection: { items: [1, 2, 3] }, hunt: [{ id: 9, drops: 1 }] };
  assert.deepEqual(newLoots(prev, up, '2026-11-26'), [[3, '2026-11-26'], [9, '2026-11-26'], [5, '2026-11-01']]);
  assert.deepEqual(newLoots(undefined, up, '2026-11-26'), [], 'premier export : rien de « nouveau »');
  assert.deepEqual(newLoots(prev, up, '2026-12-20'), [[3, '2026-11-26'], [9, '2026-11-26']], 'plus de 30 jours : oublié');
});

import { weaponFloor } from './build.mjs';
test('arme : jamais plus bas que le meilleur rang de l’historique (ligne fausse, combat farouche à 1)', () => {
  const up = { weapons: 300, weaponList: [{ id: 'feral', rank: 1 }, { id: 'staves', rank: 108 }] };
  const hist = [{ d: '2026-11-25', s: { wferal: 178, wstaves: 103 } }, { d: '2026-11-26', s: { wferal: 179 } }];
  const r = weaponFloor(up, hist);
  assert.equal(r.weaponList.find(w => w.id === 'feral').rank, 179);
  assert.equal(r.weaponList.find(w => w.id === 'staves').rank, 108, 'la ligne plus haute gagne');
  assert.equal(r.weapons, 287);
  assert.equal(weaponFloor(null, hist), null);
});

test('chasse vérifiée : compte un objet cherché au relevé précédent, vu porté maintenant', async () => {
  const { huntCheck } = await import('./build.mjs');
  assert.deepEqual(huntCheck(undefined, '2026-11-26', [5, 6], [5]), { hq: [6] }, 'premier relevé : la base, rien ne compte');
  assert.deepEqual(huntCheck({ d: '2026-11-25', hq: [6, 7] }, '2026-11-26', [5, 6, 7], [5, 6]), { hq: [7], hf: [6] }, '5 était déjà porté quand il est entré dans la liste');
  assert.deepEqual(huntCheck({ d: '2026-11-26', hq: [7], hf: [6] }, '2026-11-26', [6, 7], [6, 7]), { hq: [], hf: [6, 7] }, 'cumulé sur la journée');
  assert.deepEqual(huntCheck({ d: '2026-11-26', hq: [7], hf: [6] }, '2026-11-27', [7], []), { hq: [7] }, 'nouveau jour : on repart à zéro');
  assert.deepEqual(huntCheck(undefined, '2026-11-26', [], [1]), {}, 'pas de liste : rien');
});

test('Scout : aperçus (récents, niveau 10+, ni inscrits ni retirés)', async () => {
  const { scoutEntries } = await import('./build.mjs');
  const day = 20784;
  const sc = { players: { 'eu/a-b': { l: 30, d: day }, 'eu/c-d': { l: 9, d: day }, 'eu/e-f': { l: 40, d: day - 31 }, 'eu/ray-kuilu': { l: 37, d: day }, 'eu/g-h': { l: 20, d: day - 2, dun: 'Les Mortemines' }, 'eu/x-y': { l: 50, d: day } } };
  const out = scoutEntries(sc, new Set(['eu/ray-kuilu']), new Set(['eu/x-y']), day);
  assert.deepEqual(out.map(e => e.key), ['eu/a-b', 'eu/g-h']);
  assert.equal(out[1].scout.dun, 'Les Mortemines');
  assert.ok(out.every(e => e.preview));
});

test('file d\'attente : entrée, ordre, relectures, guildes (un seul niveau)', async () => {
  const { emptyQueue, enqueue, nextFromQueue, planPreviews, guildsToRead, QUEUE } = await import('./build.mjs');
  const day = 20784, q = emptyQueue(), taken = new Set(['eu/ray-kuilu']), optout = new Set(['eu/no-thanks']);
  q.gone['eu/old-gone'] = day - 2;
  const n = enqueue(q, [{ key: 'eu/a-b', via: 'guild', l: 60 }, { key: 'eu/c-d', via: 'scout', l: 20 }, { key: 'eu/ray-kuilu', via: 'scout', l: 37 },
    { key: 'eu/no-thanks', via: 'scout', l: 50 }, { key: 'eu/old-gone', via: 'scout', l: 50 }, { key: 'eu/solo', via: 'scout', l: 50 }], taken, optout, day);
  assert.equal(n, 2, 'ni inscrit, ni retiré, ni introuvable récent, ni prénom seul');
  enqueue(q, [{ key: 'eu/a-b', via: 'scout', l: 10 }], taken, optout, day);
  assert.equal(q.players['eu/a-b'].via, 'scout', 'la meilleure source l\'emporte');
  assert.equal(q.players['eu/a-b'].l, 60, 'le plus haut niveau est gardé');
  assert.deepEqual(nextFromQueue(q, 5).map(e => e.key), ['eu/a-b', 'eu/c-d'], 'Scout d\'abord, puis niveau');
  const prev = [{ key: 'eu/p-1', region: 'eu', slug: 'p-1', preview: true, fetched: day - 3 }, { key: 'eu/p-2', region: 'eu', slug: 'p-2', preview: true, fetched: day },
    { key: 'eu/p-3', region: 'eu', slug: 'p-3', preview: true, fetched: day - 40 }, { key: 'eu/ray-kuilu', region: 'eu', slug: 'ray-kuilu' }];
  const plan = planPreviews(prev, taken, optout, day);
  assert.deepEqual(plan.refresh.map(e => e.key), ['eu/p-1'], 'relu une fois par jour, le plus ancien d\'abord');
  assert.deepEqual(plan.keep.map(p => p.key), ['eu/p-2'], 'gardé tel quel');
  assert.equal(plan.count, 2, 'trop vieux (plus de 25 jours) : retiré');
  const players = [{ region: 'eu', guild: { slug: 'g1' } }, { region: 'eu', preview: true, via: 'scout', guild: { slug: 'g2' } },
    { region: 'eu', preview: true, via: 'guild', guild: { slug: 'g3' } }, { region: 'eu', guild: { slug: 'g1' } }];
  q.guilds['eu/g2'] = day - 1;
  assert.deepEqual(guildsToRead(players, q, day), ['eu/g1'], 'pas de boule de neige, pas relue avant 7 jours');
  assert.ok(QUEUE.NEW <= 150 && QUEUE.MAX_PREVIEWS >= 1000);
});

test('index léger / fiche complète : ce qui part de l\'index, ce que garde la fiche', async () => {
  const { indexPlayer, detailPlayer, detailPath, RANK_STATS } = await import('./build.mjs');
  const p = { key: 'eu/ray-kuilu', region: 'eu', slug: 'ray-kuilu', name: 'Ray', total: 1470, reps: [{ id: 1 }], gear: [['HEAD', 1]], render: 'r.jpg', inset: 'i.jpg',
    stats: { kills: 5, hk: 29, mounts: 2, critters: 9 }, professions: [{ id: 185, skill: 224, max: 225, recipes: 40, name: 'Cooking' }],
    history: [{ d: '2026-11-01', t: 1, hq: [5] }, { d: '2026-11-02', t: 1 }, { d: '2026-11-03', t: 1 }, { d: '2026-11-04', t: 2 }], dropamine: { collection: { x: 9, y: 1499, items: [1, 2] } } };
  const i = indexPlayer(p);
  assert.equal(i.reps, undefined); assert.equal(i.gear, undefined); assert.equal(i.render, undefined); assert.equal(i.inset, undefined);
  assert.deepEqual(i.stats, { kills: 5, hk: 29 }, 'seulement les statistiques des classements');
  assert.ok(RANK_STATS.includes('kills') && !RANK_STATS.includes('mounts'));
  assert.equal(i.professions[0].recipes, undefined); assert.equal(i.professions[0].skill, 224);
  assert.deepEqual(i.history.map(h => h.d), ['2026-11-01', '2026-11-03', '2026-11-04'], 'historique compact');
  assert.equal(i.history[0].hq, undefined, 'hq reste au relevé');
  assert.deepEqual(i.dropamine.collection.items, [1, 2], 'le carnet reste (explorateur, groupes)');
  const d = detailPlayer(p);
  assert.equal(d.reps.length, 1); assert.equal(d.history.length, 4); assert.equal(d.history[0].hq, undefined);
  assert.equal(detailPath(p), 'data/c/eu/ray-kuilu.json');
});

// 04/12 (règle validée par le user) : canne à pêche en main : la dernière mêlée portée avant la canne, pas « mains nues »
const POLE = { slot: { type: 'MAIN_HAND' }, item_class: { id: 2 }, item_subclass: { id: 20 } };
const rayPole = { ...ray, profile: { level: 39, character_class: { id: 11 } }, statistics: { defense: { base: 188 } }, equipment: { equipped_items: [POLE] } };
const RAY_LIST = [{ id: 'maces2h', rank: 128 }, { id: 'polearms', rank: 151 }, { id: 'staves', rank: 103 }, { id: 'unarmed', rank: 130 }, { id: 'feral', rank: 178 }];
const at = () => '2026-12-04T10:00:00.000Z';

test('canne à pêche : mêlée gardée de la fiche précédente (relevé, sans fichier)', () => {
  const s = score(rayPole, null, { prev: { equipped: ['maces2h', 'feral'] }, now: at });
  assert.deepEqual(s.equipped, ['maces2h', 'feral']);
  assert.equal(s.weapons, 2 * 5 * 39, 'estimation : la mêlée gardée compte comme une arme en main');
  assert.equal(s.fishingPole, true); assert.equal(s.meleeAt, '2026-12-04T10:00:00.000Z');
  const again = score(rayPole, null, { prev: { ...s }, now: () => '2026-12-06T00:00:00.000Z' });
  assert.deepEqual(again.equipped, ['maces2h', 'feral']); assert.equal(again.meleeAt, '2026-12-04T10:00:00.000Z', 'date de la canne reprise');
});

test('canne à pêche : ligne Dropamine plus récente, sinon gardée, sinon meilleure mêlée', () => {
  const prev = { equipped: ['staves', 'feral'], fishingPole: true, meleeAt: '2026-12-02T00:00:00.000Z' };
  const newer = score(rayPole, { weapons: 1, weaponList: RAY_LIST, equipped: ['maces2h', 'feral'], at: '2026-12-03T00:00:00.000Z' }, { prev });
  assert.deepEqual(newer.equipped, ['maces2h', 'feral']); assert.equal(newer.weapons, 128 + 178);
  assert.equal(newer.total, 39 + 849 + 188 + 128 + 178, 'armes : masses 2M + farouche');
  const older = score(rayPole, { weapons: 1, weaponList: RAY_LIST, equipped: ['maces2h', 'feral'], at: '2026-12-01T00:00:00.000Z' }, { prev });
  assert.deepEqual(older.equipped, ['staves', 'feral'], 'ligne plus ancienne : mêlée gardée');
  const none = score(rayPole, { weapons: 1, weaponList: RAY_LIST }, {});
  assert.deepEqual(none.equipped, ['polearms', 'feral'], 'ni ligne ni fiche : meilleure mêlée (mains nues exclues)');
  const nothing = score(rayPole, null, {});
  assert.deepEqual(nothing.equipped, ['feral']); assert.equal(nothing.weapons, 5 * 39, 'rien de connu : seule la 2e case estimée');
});

test('rien en main, sans canne : mains nues, inchangé ; mêlée en main : pas de marqueur', () => {
  const bare = score({ ...rayPole, equipment: { equipped_items: [] } }, { weapons: 1, weaponList: RAY_LIST }, { prev: { equipped: ['maces2h', 'feral'] } });
  assert.deepEqual(bare.equipped, ['unarmed', 'feral']); assert.equal(bare.fishingPole, undefined);
  const mace = score({ ...rayPole, equipment: { equipped_items: [{ slot: { type: 'MAIN_HAND' }, item_class: { id: 2 }, item_subclass: { id: 5 } }] } }, null, {});
  assert.deepEqual(mace.equipped, ['maces2h', 'feral']); assert.equal(mace.meleeAt, undefined);
});

test('canne à pêche : ligne Dropamine datée du jour (at = AAAA-MM-JJ) comptée comme récente', async () => {
  const { dropNewer } = await import('./build.mjs');
  assert.equal(dropNewer('2026-12-04', '2026-12-04T10:00:00.000Z'), true);
  assert.equal(dropNewer('2026-12-03', '2026-12-04T10:00:00.000Z'), false);
  assert.equal(dropNewer('2026-12-03', null), true); assert.equal(dropNewer(null, null), false);
});

test('plan du site (04/12) : pages publiques (Codex, Raids, Groupes, à propos…), EU et US, lastmod seulement sur les pages de données', async () => {
  const { sitemapFiles, sitemapPages, sitemapUrls } = await import('./build.mjs');
  const pages = sitemapPages('2026-12-04', true), locs = pages.map(p => p.loc);
  assert.ok(locs.includes('https://dropamine.app/spes') && locs.includes('https://dropamine.app/fr/spes'), 'Spés (DPS_PUBLIC)'); assert.ok(!locs.includes('https://dropamine.app/?p=raids'), 'Raids retiré du plan'); assert.ok(!sitemapPages('2026-12-04').some(p => /spes/.test(p.loc)), 'Spés fermée : pas au plan');
  for (const p of ['stats', 'runs', 'rank', 'guild']) {
    assert.ok(locs.includes(`https://dropamine.app/?p=${p}`), p); assert.ok(locs.includes(`https://dropamine.app/?p=${p}&r=us`), p + ' US');
  }
  assert.ok(locs.includes('https://dropamine.app/') && locs.includes('https://dropamine.app/?r=us'));
  for (const p of ['news', 'get', 'join', 'privacy', 'about']) assert.ok(locs.includes(`https://dropamine.app/?p=${p}`), p);
  assert.equal(new Set(locs).size, locs.length, 'sans doublon');
  assert.ok(!locs.some(l => /[?&]cl=/.test(l)), 'pas de classe (absente de l’adresse canonique)');
  const x = sitemapFiles(pages, '2026-12-04')['sitemap-1.xml'];
  assert.ok(x.includes('<loc>https://dropamine.app/?p=runs&amp;r=us</loc><lastmod>2026-12-04</lastmod>'));
  assert.ok(x.includes('<url><loc>https://dropamine.app/?p=about</loc></url>'), 'page fixe : sans lastmod');
  assert.deepEqual(sitemapUrls([]), [], 'les pages fixes ne sont plus dans sitemapUrls (pas de doublon)');
});
