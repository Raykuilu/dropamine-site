import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CRAWL, nextVisit, rosterMembers, crawlPlayer, moved, histPoint, discoverOrder, crawlEta, validCharKey } from './crawl-lib.mjs';
import { knownCounts, openCrawlDb, addChars, addGuild, saveChar, goneChar, purgeOld, pickWork, dueGuild, activePlayers, charByKey, searchChars, rankPage, crawlCounts } from './crawl.mjs';
import { parseData } from './zdata.mjs';

const api = (o = {}) => ({
  profile: { name: 'Ray', surname: 'Kuilu', level: 37, character_class: { id: 11, name: 'Druide' }, race: { id: 4, name: 'Elfe de la nuit' }, faction: { type: 'ALLIANCE' },
    guild: { name: 'Everybody Knows', slug: 'everybody-knows' }, ruleset: { id: 1, name: 'Normal' }, ...o.profile },
  professions: { primaries: [{ profession: { id: 393, name: 'Skinning' }, tiers: [{ skill_points: o.skin ?? 200, max_skill_points: 225 }] }] },
  equipment: { equipped_items: [] }, statistics: {}, achStats: { categories: [] },
});

test('relevé : règles pures', () => {
  assert.equal(nextVisit(100, 99), 100 + CRAWL.REFRESH_ACTIVE);
  assert.equal(nextVisit(100, 50), 100 + CRAWL.REFRESH_IDLE);
  assert.equal(nextVisit(100, null), 100 + CRAWL.REFRESH_IDLE);
  assert.ok(CRAWL.REFRESH_IDLE < CRAWL.KEEP_DAYS, 'relu bien avant 30 jours');
  assert.deepEqual(rosterMembers('eu', { guild: { name: 'Krijgers', faction: { type: 'HORDE' } }, members: [
    { character: { slug: 'A-B', level: 12, name: 'A', surname: 'B', playable_class: { id: 8 }, playable_race: { id: 8 } } }, { character: { slug: 'c-d', level: 9 } }, { character: {} }] }),
    [{ key: 'eu/a-b', level: 12, name: 'A', surname: 'B', cls: 8, race: 8, faction: 'HORDE', gname: 'Krijgers' }], 'la liste de guilde donne classe, race et faction');
  assert.ok(validCharKey('eu/ray-kuilu') && !validCharKey('eu/ray') && !validCharKey('xx/a-b'));
  const p = crawlPlayer('eu', 'Ray-Kuilu', api());
  assert.equal(p.key, 'eu/ray-kuilu'); assert.equal(p.level, 37); assert.equal(p.guild.slug, 'everybody-knows'); assert.equal(p.preview, true);
  assert.ok(!('gear' in p));
  assert.equal(moved(null, histPoint(p)), false, 'premier passage : pas « actif »');
  assert.equal(moved(histPoint(p), histPoint(crawlPlayer('eu', 'ray-kuilu', api({ skin: 201 })))), true);
  const order = [{ key: 'b', src: 'guild', level: 60 }, { key: 'a', src: 'scout', level: 10 }, { key: 'c', src: 'guild', level: 20 }].sort(discoverOrder);
  assert.deepEqual(order.map(x => x.key), ['a', 'b', 'c']);
  assert.equal(crawlEta(1000, 5000), 1); assert.equal(crawlEta(10, 0), null);
});

test('relevé : base, découverte, actifs, introuvables, 30 jours, recherche, classement', () => {
  const db = openCrawlDb(':memory:');
  assert.equal(addChars(db, [{ key: 'eu/ray-kuilu', level: 37 }, { key: 'eu/x-y', level: 60 }, { key: 'pas-valide' }], 'guild', 100), 2);
  addChars(db, [{ key: 'eu/ray-kuilu' }], 'scout', 100);   // meilleure source : passe devant
  assert.deepEqual(pickWork(db, 2, new Set(), 100).map(w => w.key), ['eu/ray-kuilu', 'eu/x-y']);
  assert.deepEqual(pickWork(db, 2, new Set(['eu/ray-kuilu']), 100).map(w => w.key), ['eu/x-y']);

  saveChar(db, crawlPlayer('eu', 'ray-kuilu', api()), 100);
  assert.equal(activePlayers(db, 14, 100).length, 0, 'un seul point : pas encore actif');
  assert.equal(dueGuild(db, 100)?.key, 'eu/everybody-knows', 'sa guilde entre dans la boule de neige');
  saveChar(db, crawlPlayer('eu', 'ray-kuilu', api({ skin: 210 })), 101);
  const act = activePlayers(db, 14, 101);
  assert.equal(act.length, 1); assert.equal(act[0].history.length, 2); assert.equal(act[0].history[1].s.p393, 210);
  assert.equal(charByKey(db, 'eu/ray-kuilu').total, act[0].total);
  assert.deepEqual(pickWork(db, 5, new Set(), 101).map(w => w.key), ['eu/x-y'], 'déjà lu aujourd\'hui : pas relu');
  assert.deepEqual(searchChars(db, 'ray').map(r => r.key), ['eu/ray-kuilu']);
  assert.deepEqual(searchChars(db, 'kui').map(r => r.key), ['eu/ray-kuilu'], 'par le nom de famille');
  assert.deepEqual(searchChars(db, 'ray ku').map(r => r.key), ['eu/ray-kuilu']);
  assert.deepEqual(searchChars(db, 'r'), [], 'au moins 2 lettres');
  const rk = rankPage(db, 'eu', 1, 50); assert.equal(rk.total, 1); assert.equal(rk.rows[0].r, 1);

  goneChar(db, 'eu/ray-kuilu', 102);
  assert.equal(charByKey(db, 'eu/ray-kuilu'), null, 'introuvable : effacé');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM hist').get().n, 0);
  saveChar(db, crawlPlayer('eu', 'x-y', api({ profile: { name: 'X', surname: 'Y', guild: null } })), 102);
  purgeOld(db, 102 + CRAWL.KEEP_DAYS + 1);
  assert.equal(charByKey(db, 'eu/x-y'), null, 'plus de 30 jours sans relecture : effacé');
  addGuild(db, 'eu', 'Les-Veilleurs', 'Les Veilleurs', 'follow');
  addChars(db, [{ key: 'eu/frosty-wizard', level: 60, name: 'Frosty', surname: 'Wizard', cls: 8, race: 8, faction: 'HORDE', gname: 'Krijgers' }], 'guild', 140);
  assert.deepEqual(searchChars(db, 'frosty').map(r => [r.key, r.read, r.classId]), [['eu/frosty-wizard', false, 8]], 'connu par sa guilde : cherchable');
  const k = knownCounts(db, 'eu');
  assert.equal(k.n, 1); assert.equal(k.lvl60, 1); assert.deepEqual(k.factions, { HORDE: 1 }); assert.deepEqual(k.classes, { 8: 1 });
  const c = crawlCounts(db, 140);
  assert.equal(c.known, 3); assert.equal(c.read, 0); assert.equal(c.guilds, 2);
});

import { lookupSlug } from './crawl-lib.mjs';
test('recherche directe : seulement un « Prénom Nom » complet', () => {
  assert.equal(lookupSlug('Ray Kuilu'), 'ray-kuilu');
  assert.equal(lookupSlug('  Dé   Monique '), 'dé-monique');
  for (const bad of ['ray', 'a b', 'ray kuilu x', 'x<y z', 'ray-kuilu', '']) assert.equal(lookupSlug(bad), null, bad);
});

import { slowDown, speedUp, regMode, HOUR_CAP, GUARD } from './crawl-lib.mjs';
test('régulateur : refus → débit / 2, remontée d’un demi-cran par minute, modes', () => {
  assert.equal(slowDown(9), 4.5); assert.equal(slowDown(1.5), 1, 'jamais sous 1 appel / s');
  assert.equal(speedUp(4.5, 9, 30e3), 4.5, 'moins d’une minute après un refus : on attend');
  assert.equal(speedUp(4.5, 9, 61e3), 5); assert.equal(speedUp(8.8, 9, 61e3), 9); assert.equal(speedUp(9, 6, 61e3), 6, 'réglage baissé dans l’admin');
  assert.equal(regMode({ rate: 9, target: 9, hourCalls: GUARD.HARD, manualLastMin: 0 }), 'pause');
  assert.equal(regMode({ rate: 4.5, target: 9, hourCalls: 1000, manualLastMin: 0 }), 'ralenti');
  assert.equal(regMode({ rate: 9, target: 9, hourCalls: 1000, manualLastMin: 200 }), 'afflux');
  assert.equal(regMode({ rate: 9, target: 9, hourCalls: 1000, manualLastMin: 10 }), 'normal');
});

import { guildMembers } from './crawl.mjs';
test('guilde : tous les membres connus, lus ou seulement vus dans la liste', () => {
  const db = openCrawlDb(':memory:');
  addGuild(db, 'eu', 'krijgers', 'Krijgers', 'follow');
  addChars(db, [{ key: 'eu/frosty-wizard', level: 53, name: 'Frosty', surname: 'Wizard', cls: 8, race: 8, faction: 'HORDE', gname: 'Krijgers', gkey: 'eu/krijgers' }], 'guild', 100);
  saveChar(db, crawlPlayer('eu', 'ray-kuilu', api({ profile: { guild: { name: 'Krijgers', slug: 'krijgers' } } })), 100);
  const g = guildMembers(db, 'eu/krijgers');
  assert.equal(g.name, 'Krijgers');
  assert.deepEqual(g.members.map(m => [m.key, m.read]), [['eu/ray-kuilu', true], ['eu/frosty-wizard', false]]);
});

test('historique du site : les jours manquants entrent dans hist, sans écraser le relevé ; les gains reviennent', async () => {
  const { openCrawlDb, saveChar, importHistory } = await import('./crawl.mjs');
  const { rankList } = await import('./hs-index.mjs');
  const { histPoint, isoDay } = await import('./crawl-lib.mjs');
  const D = 20785;   // 2026-11-28
  const P = (key, total, o = {}) => ({ key, region: 'eu', slug: key.split('/')[1], name: 'A', surname: 'B', classId: 1, raceId: 1, faction: 'ALLIANCE', rulesetId: 1,
    level: 60, total, max: 2460, defense: 300, weaponList: [], professions: [{ id: 356, skill: total - 900 }], parts: { professions: total - 900 }, stats: { hk: 30 }, complete: true, ...o });
  const db = openCrawlDb(':memory:');
  saveChar(db, P('eu/aa-bb', 1100), D);                         // le relevé : un seul point, le 28
  const pt = p => ({ d: isoDay(D - 1), ...histPoint(p) });
  const site = [{ key: 'eu/aa-bb', history: [pt(P('eu/aa-bb', 1050)), { d: isoDay(D), ...histPoint(P('eu/aa-bb', 9999)) }] },
    { key: 'eu/cc-dd', history: [pt(P('eu/cc-dd', 500))] }, { key: 'pas une clé', history: [] }, { key: 'eu/ee-ff' }];
  assert.equal(rankList(db, { region: 'eu', rs: 1, skill: 'total' }).rows[0].g1, 0, 'avant : un seul point, aucun gain');
  const r = await importHistory(db, site, { yieldFn: async () => {} });
  assert.deepEqual(r, { points: 2, fiches: 0, chars: 2, reindexed: 1 }, 'le 28 du relevé est gardé, la fiche non lue n’est pas recalculée');
  assert.equal(db.prepare('SELECT t FROM hist WHERE key = ? AND d = ?').get('eu/aa-bb', D).t, 1100, 'le point du relevé n’est pas écrasé');
  const row = rankList(db, { region: 'eu', rs: 1, skill: 'total' }).rows[0];
  // 30/11 : le point importé (ancien, premier de l'historique) ne sert pas de base : pas de gain tant qu'il n'y a pas deux points valables
  assert.equal(row.g1, 0); assert.equal(row.g7, 0);
  assert.deepEqual(await importHistory(db, site, { yieldFn: async () => {} }), { points: 0, fiches: 0, chars: 0, reindexed: 0 }, 'relancé : rien de nouveau');
  // fiche du site pour un joueur jamais lu par le relevé : reprise avec sa date ; trop vieille (plus de 30 jours) : ignorée ; déjà lue : jamais remplacée
  const F = (key, total, fetched) => ({ ...P(key, total), fetched, history: [{ d: isoDay(D - 1), ...histPoint(P(key, total - 7)) }, { d: isoDay(D), ...histPoint(P(key, total)) }] });
  const r2 = await importHistory(db, [F('eu/gg-hh', 1200, D), F('eu/ii-jj', 1300, D - 31), F('eu/aa-bb', 5, D)], { today: D, yieldFn: async () => {} });
  assert.equal(r2.fiches, 1);
  const g = db.prepare('SELECT fetched, data, active_at FROM chars WHERE key = ?').get('eu/gg-hh');
  assert.equal(g.fetched, D); assert.equal(parseData(g.data).fromSite, true); assert.equal(g.active_at, D, 'a progressé le 28 : actif');
  assert.equal(db.prepare('SELECT data FROM chars WHERE key = ?').get('eu/ii-jj')?.data ?? null, null, 'plus de 30 jours : pas reprise');
  assert.equal(parseData(db.prepare('SELECT data FROM chars WHERE key = ?').get('eu/aa-bb').data).total, 1100, 'fiche du relevé gardée');
  const top = rankList(db, { region: 'eu', rs: 1, skill: 'total', sort: 'g1' }).rows.map(x => [x.p.key, x.g1]);
  assert.deepEqual(top, [], '30/11 : historiques importés (premier point ancien) : pas encore de gain du jour');
});

import { pickFresh } from './crawl.mjs';
test('voie découverte : seulement les inconnus, même ordre que la découverte ; rien → inactive', () => {
  const db = openCrawlDb(':memory:');
  addChars(db, [{ key: 'eu/a-b', level: 20 }, { key: 'eu/c-d', level: 60 }, { key: 'us/e-f', level: 50 }], 'guild', 100);
  addChars(db, [{ key: 'eu/a-b' }], 'scout', 100);
  assert.equal(pickFresh(db, new Set())?.key, 'eu/a-b', 'Scout d’abord');
  assert.equal(pickFresh(db, new Set(['eu/a-b']))?.key, 'eu/c-d', 'puis les plus hauts niveaux');
  assert.equal(pickFresh(db, new Set(['eu/a-b']), ['us']), null, '01/12 : non-lu sous le 60 (us/e-f, 50) : compté par les listes, plus lu');
  addChars(db, [{ key: 'us/g-h', level: 60 }], 'guild', 100);
  assert.equal(pickFresh(db, new Set(['eu/a-b']), ['us'])?.key, 'us/g-h', 'régions ouvertes seulement ; les 60 jamais lus, oui');
  saveChar(db, crawlPlayer('us', 'g-h', api()), 100);
  saveChar(db, crawlPlayer('eu', 'c-d', api()), 100); saveChar(db, crawlPlayer('eu', 'a-b', api()), 100); saveChar(db, crawlPlayer('us', 'e-f', api()), 100);
  assert.equal(pickFresh(db, new Set()), null, 'plus d’inconnus : aucune relecture prise');
});

test('guildsRead : guildes distinctes parmi les personnages lus, toutes régions', () => {
  const db = openCrawlDb(':memory:');
  assert.equal(crawlCounts(db, 100).guildsRead, 0);
  const g = name => ({ profile: { guild: name ? { name, slug: name.toLowerCase() } : null } });
  saveChar(db, crawlPlayer('eu', 'a-b', api(g('Alpha'))), 100);
  saveChar(db, crawlPlayer('eu', 'c-d', api(g('Alpha'))), 100);
  saveChar(db, crawlPlayer('us', 'e-f', api(g('Alpha'))), 100);   // même nom, autre région : autre guilde
  saveChar(db, crawlPlayer('eu', 'g-h', api(g('Beta'))), 100);
  saveChar(db, crawlPlayer('eu', 'i-j', api(g(null))), 100);     // sans guilde
  addChars(db, [{ key: 'eu/k-l', level: 60, gname: 'Gamma' }], 'guild', 100);   // connu, pas lu : ne compte pas
  assert.equal(crawlCounts(db, 100).guildsRead, 3);
  goneChar(db, 'eu/g-h', 100);
  assert.equal(crawlCounts(db, 100).guildsRead, 2, 'introuvable : ne compte plus');
});

test('victoires honorables : un saut impossible n’est pas un gain ; rien avant le 29/11 comme base (Fighter of the week, 30/11)', async () => {
  const { sanitizeHk, HK_JUMP } = await import('./crawl-lib.mjs');
  const H = (d, hk, t = 1000) => ({ d, t, s: {}, ...(hk != null ? { hk } : {}) });
  assert.equal(HK_JUMP.FROM, '2026-11-29');
  // B : les relevés du 28/11 ou d'avant n'ont plus de hk (cas réel : eu/teji-nightstalker, 204 le 28/11 puis 2 674 le 30/11)
  const teji = sanitizeHk([H('2026-11-27', 150), H('2026-11-28', 204), H('2026-11-30', 2674)]);
  assert.deepEqual(teji.map(x => x.hk), [undefined, undefined, 2674], 'pas de base avant le 29/11 : aucun gain');
  assert.deepEqual(teji.map(x => x.t), [1000, 1000, 1000], 'le reste du point est gardé');
  // A : à partir du 29/11, un saut au-delà de 1 200 le 1er jour (+300 par jour suivant) fait repartir la série
  assert.deepEqual(sanitizeHk([H('2026-12-01', 100), H('2026-12-02', 1350)]).map(x => x.hk), [undefined, 1350]);
  const ok = [H('2026-11-29', 100), H('2026-11-30', 1150), H('2026-12-02', 2600)];
  assert.deepEqual(sanitizeHk(ok), ok, '1 050 en 1 jour et 1 450 en 2 jours : gardés');
  const two = sanitizeHk([H('2026-12-01', 10), H('2026-12-02', 3000), H('2026-12-03'), H('2026-12-04', 3100), H('2026-12-05', 6000)]);
  assert.deepEqual(two.map(x => x.hk), [undefined, undefined, undefined, undefined, 6000]);
  assert.deepEqual(sanitizeHk([H('2026-12-01', 5)]), [H('2026-12-01', 5)]);
  assert.deepEqual(sanitizeHk([H('2026-11-28', 5)]), [H('2026-11-28')], 'un seul point avant le 29/11 : sans hk');
  // fiche servie : plus de saut ; base de données intacte
  const db = openCrawlDb(':memory:');
  const P = (hk, total) => ({ key: 'eu/te-ji', region: 'eu', slug: 'te-ji', name: 'T', level: 49, total, rulesetId: 1, stats: { hk } });
  saveChar(db, P(204, 1248), 20785); saveChar(db, P(2674, 1251), 20787);
  assert.deepEqual(charByKey(db, 'eu/te-ji').history.map(h => h.hk), [undefined, 2674]);
  assert.deepEqual(db.prepare("SELECT hk FROM hist WHERE key = 'eu/te-ji' ORDER BY d").all().map(r => r.hk), [204, 2674], 'base intacte');
});

test('découverte par région (30/11, nuit) : prorata des non-lus avec plancher 25 %, sonde de guilde, inscrits et scout d’abord', async () => {
  const { regionShares, makeRegionPicker, makeGuildProbe, addGuild, crawlCounts } = await import('./crawl.mjs');
  // parts : prorata des non-lus, plancher 25 % ; sans comptes, parts égales
  assert.deepEqual(regionShares({ eu: 750, us: 250 }), { eu: 0.75, us: 0.25 });
  assert.deepEqual(regionShares({ eu: 950, us: 50 }), { eu: 0.75, us: 0.25 }, 'plancher');
  assert.deepEqual(regionShares({ eu: 600, us: 400 }), { eu: 0.6, us: 0.4 });
  assert.deepEqual(regionShares(undefined), { eu: 0.5, us: 0.5 });
  assert.deepEqual(regionShares({ eu: 10, us: 0 }), { eu: 0.75, us: 0.25 }, 'région vide : plancher quand même (rien à lire : la suivante prend la main)');
  // choix : la région la plus en retard sur sa part ; sur 100 choix, 75 / 25
  const pk = makeRegionPicker(), sh = { eu: 0.75, us: 0.25 }, n = { eu: 0, us: 0 };
  for (let i = 0; i < 100; i++) { const r = pk.order(sh, ['eu', 'us'])[0]; pk.took(r); n[r]++; }
  assert.deepEqual(n, { eu: 75, us: 25 });
  assert.deepEqual(pk.order(sh, ['us']), ['us'], 'régions ouvertes seulement');
  // sonde : un membre (plus haut niveau) par guilde sans membre lu ; guilde déjà dans gagg : ignorée ; une seule fois par tour
  const db = openCrawlDb(':memory:');
  for (const g of ['g1', 'g2', 'g3']) addGuild(db, 'us', g, g, 'roster');
  addGuild(db, 'eu', 'g9', 'g9', 'roster');
  addChars(db, [{ key: 'us/a-1', level: 30, gkey: 'us/g1' }, { key: 'us/b-1', level: 60, gkey: 'us/g1' }, { key: 'us/c-2', level: 50, gkey: 'us/g2' },
    { key: 'us/d-3', level: 60, gkey: 'us/g3' }, { key: 'us/z-0', level: 60 }, { key: 'eu/e-9', level: 40, gkey: 'eu/g9' }], 'guild', 100);
  db.prepare("INSERT INTO gagg (key, region, rs, n) VALUES ('us/g3', 'us', 1, 1)").run();   // g3 a déjà un membre lu
  let t = 0; const probe = makeGuildProbe(db, 'us', 200, { now: () => t });
  const a = probe.next(), b = probe.next();
  assert.deepEqual([a.key, a.why, b.key], ['us/b-1', 'probe', 'us/c-2'], 'g1 : le niveau 60 ; puis g2 ; g3 (dans gagg) ignorée');
  assert.equal(probe.next(), null, 'tour fini');
  assert.ok(probe.info().idleUntil, 'pause de 10 min avant le tour suivant');
  t = 11 * 60e3; assert.equal(probe.next()?.key, 'us/b-1', 'tour suivant : g1 toujours sans membre lu → sondée de nouveau');
  assert.equal(makeGuildProbe(db, 'us').next(new Set(['us/b-1']))?.key, 'us/c-2', 'en cours de lecture : sauté');
  // pickFresh : inscrits / scout d'abord, puis la sonde, puis le reste par niveau ; région demandée seulement
  addChars(db, [{ key: 'us/s-1', level: 10 }], 'scout', 100);
  const p2 = makeGuildProbe(db, 'us');
  assert.equal(pickFresh(db, new Set(), ['us'], s => p2.next(s))?.key, 'us/s-1', 'scout d’abord');
  assert.equal(pickFresh(db, new Set(['us/s-1']), ['us'], s => p2.next(s))?.key, 'us/b-1', 'puis la sonde');
  assert.equal(pickFresh(db, new Set(['us/s-1']), ['eu']), null, 'autre région : la sienne seulement ; eu/e-9 (40) : plus lu (01/12)');
  assert.equal(pickFresh(db, new Set(['us/s-1', 'us/b-1', 'us/c-2']), ['us'])?.key, 'us/d-3', 'après la sonde : les 60 jamais lus');
  // comptes : non-lus par région
  assert.deepEqual(crawlCounts(db, 100).waitingBy, { eu: 1, us: 6 });
  // câblage : statut last24h par région, découverte par région
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /byRegion: \{ calls: callsR24\.total\(\), reads: readsR24\.total\(\) \}/);
  assert.match(src, /regionPick\.order\(regionShares\(countsNow\(\)\.waitingBy\), open\)/);
  assert.match(src, /pickFresh\(db, inflight, \[r\], s => probes\[r\]\?\.next\(s\)\)/);
});

test('knownCounts : total, niveau 60, classes et tranches tirés du même comptage (04/12, trois totaux différents)', () => {
  const db = openCrawlDb(':memory:');
  addChars(db, [
    { key: 'eu/aa-realm', level: 60, name: 'A', cls: 8, race: 8, faction: 'HORDE' }, { key: 'eu/bb-realm', level: 60, name: 'B', cls: 1, race: 1, faction: 'ALLIANCE' },
    { key: 'eu/cc-realm', level: 59, name: 'C', cls: 8, race: 8, faction: 'HORDE' }, { key: 'eu/dd-realm', level: 12, name: 'D', cls: 1, race: 1, faction: 'ALLIANCE' },
    { key: 'us/ee-realm', level: 60, name: 'E', cls: 8, race: 8, faction: 'HORDE' },
  ], 'guild', 140);
  const k = knownCounts(db, 'eu');
  assert.equal(k.n, 4); assert.equal(k.lvl60, 2);
  assert.deepEqual(k.classes, { 1: 2, 8: 2 }); assert.deepEqual(k.classes60, { 1: 1, 8: 1 });
  assert.deepEqual(k.levels, [{ a: 10, b: 19, n: 1 }, { a: 50, b: 59, n: 1 }, { a: 60, b: 60, n: 2 }]);
  assert.equal(Object.values(k.classes60).reduce((a, b) => a + b, 0), k.lvl60);
  assert.equal(k.levels.find(l => l.a === 60).n, k.lvl60);
});
