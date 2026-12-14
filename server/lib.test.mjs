// Tests du service api.dropamine.app (sans réseau) : node --test server/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugFromHref, charactersFromAccount, applyClaim, applyRelease, parseCookies, validKey } from './lib.mjs';

test('lien de personnage → slug', () => {
  assert.equal(slugFromHref('https://eu.api.blizzard.com/profile/wow/character/ray-kuilu?namespace=profile-forever-eu'), 'ray-kuilu');
  assert.equal(slugFromHref('https://eu.api.blizzard.com/profile/wow/character/some-realm/Bob?namespace=x'), 'bob');
  assert.equal(slugFromHref('pas une adresse'), null);
});

test('compte Battle.net → personnages Forever', () => {
  const json = { wow_accounts: [{ characters: [
    { character: { href: 'https://eu.api.blizzard.com/profile/wow/character/ray-kuilu?namespace=profile-forever-eu' }, name: 'Ray', level: 36, playable_class: { id: 11 } },
    { character: { href: 'https://eu.api.blizzard.com/profile/wow/character/solo?namespace=profile-forever-eu' }, name: 'Solo', level: 5 },
  ] }] };
  const list = charactersFromAccount(json, 'eu');
  assert.equal(list.length, 1);                       // « solo » n'a pas de nom de famille : ignoré
  assert.deepEqual([list[0].key, list[0].level, list[0].classId], ['eu/ray-kuilu', 36, 11]);
});

const mine = new Map([['eu/ray-kuilu', { level: 36 }], ['eu/dé-mine', { level: 8 }]]);

test('inscription : seulement ses personnages, niveau 10 minimum', () => {
  const r = applyClaim({ characters: [] }, ['eu/ray-kuilu', 'eu/dé-mine', 'eu/autre-gars'], 'bnet:1', mine);
  assert.deepEqual(r.done, ['eu/ray-kuilu']);
  assert.deepEqual(r.refused.map(x => x.why), ['level', 'not-yours']);
  assert.deepEqual(r.registry.characters, ['eu/ray-kuilu']);
  assert.equal(r.registry.owners['eu/ray-kuilu'], 'bnet:1');
});

test('inscription déjà faite : pas de doublon', () => {
  const r = applyClaim({ characters: ['eu/ray-kuilu'], owners: { 'eu/ray-kuilu': 'Raykuilu' } }, ['eu/ray-kuilu'], 'bnet:1', mine);
  assert.deepEqual(r.registry.characters, ['eu/ray-kuilu']);
  assert.equal(r.registry.owners['eu/ray-kuilu'], 'bnet:1');   // le compte Battle.net devient propriétaire
});

test('retrait : seulement ses personnages', () => {
  const reg = { characters: ['eu/ray-kuilu', 'eu/autre-gars'], owners: {} };
  const r = applyRelease(reg, ['eu/ray-kuilu', 'eu/autre-gars'], mine);
  assert.deepEqual(r.done, ['eu/ray-kuilu']);
  assert.deepEqual(r.registry.characters, ['eu/autre-gars']);
  assert.equal(reg.characters.length, 2);                        // l'original n'est pas modifié
});

test('cookies et identifiants', () => {
  assert.deepEqual(parseCookies('a=1; dsid=x%2Fy'), { a: '1', dsid: 'x/y' });
  assert.ok(validKey('eu/ray-kuilu')); assert.ok(validKey('eu/dé-mine'));
  assert.ok(!validKey('eu/ray')); assert.ok(!validKey('kr/ray-kuilu')); assert.ok(!validKey('eu/ray-kuilu"><script>'));
});

import { hsChecksum, parseHiscoresLine, matchUpload, HS_PREFIX, HS_PREFIXES } from './lib.mjs';
test('ligne du jeu : nouveau préfixe DROP:HS2 (Dropamine 3.13+), ancien toujours accepté', () => {
  const body = 'n=Ray;l=37;r=eu;g=EK;d=185;ws=110;w=staves=110;p=185=218;v=3.13.0;t=1';
  for (const pre of HS_PREFIXES) {
    const p = parseHiscoresLine(pre + body + ';c=' + hsChecksum(body));
    assert.equal(p.name, 'Ray'); assert.equal(p.level, 37);
  }
  assert.equal(parseHiscoresLine('DROP:XX9:' + body + ';c=' + hsChecksum(body)).error, 'format');
  const b2 = body + ';lc=frFR;hu=274599~Brassards féaux~3~0,7756~2~0';
  const p2 = parseHiscoresLine('DROP:HS2:' + b2 + ';c=' + hsChecksum(b2));
  assert.equal(p2.lc, 'frFR');
  assert.equal(p2.hunt[0].name, 'Brassards féaux'); assert.equal(p2.hunt[1].name, '');
});
const hsLine = body => HS_PREFIX + body + ';c=' + hsChecksum(body);
const BODY = 'n=Ray;l=36;r=eu;g=Everybody Knows;d=177;ws=278;w=136=176,54=102;p=393=223,129=208;v=3.11.0;t=1795600000';

test('ligne hiscores : lue, vérifiée, rattachée au bon personnage', () => {
  const p = parseHiscoresLine(hsLine(BODY) + '\n \nRay · niveau 36');
  assert.equal(p.weapons, 278); assert.equal(p.defense, 177); assert.equal(p.guild, 'Everybody Knows');
  assert.deepEqual(p.weaponList, [{ id: 136, rank: 176 }, { id: 54, rank: 102 }]);
  const chars = new Map([['eu/ray-kuilu', { key: 'eu/ray-kuilu', region: 'eu', name: 'Ray', level: 36 }], ['us/ray-other', { key: 'us/ray-other', region: 'us', name: 'Ray', level: 20 }]]);
  assert.equal(matchUpload(p, chars).key, 'eu/ray-kuilu');
  assert.equal(matchUpload({ ...p, name: 'Bob' }, chars), null);
});
test('ligne hiscores : /played facultatif', () => {
  assert.equal(parseHiscoresLine(hsLine(BODY)).played, null);                 // case décochée : rien
  assert.equal(parseHiscoresLine(hsLine(BODY + ';tp=300000')).played, 300000);
  assert.equal(parseHiscoresLine(hsLine(BODY + ';tp=abc')).played, null);
  assert.equal(parseHiscoresLine(hsLine(BODY + ';tp=999999999999')).played, null);
});
test('ligne hiscores : groupes facultatifs (collection, succès, records, chasse, JcJ)', () => {
  const extra = ";ct=6~69;cl=Gnomeregan~5~29,Onyxia's Lair~1~12;ac=2~3~goal1.sess25;rc=61~19~88~7~30~4~123456;hu=9449~Roueur manuel [test]~42~1;pv=12~340~900~1~3~0~0";
  const p = parseHiscoresLine(hsLine(BODY + extra));
  assert.deepEqual(p.collection, { x: 6, y: 69, dungeons: [{ name: 'Gnomeregan', x: 5, y: 29 }, { name: "Onyxia's Lair", x: 1, y: 12 }] });
  assert.deepEqual(p.achievements, { n: 2, total: 3, ids: ['goal1', 'sess25'] });
  assert.equal(p.records.bestDay, 88); assert.equal(p.records.playtime, 123456);
  assert.deepEqual(p.hunt, [{ id: 9449, name: 'Roueur manuel [test]', tries: 42, drops: 1 }]);
  assert.equal(p.pvp.honorWeek, 340);
  const none = parseHiscoresLine(hsLine(BODY));                               // tout décoché
  for (const k of ['collection', 'achievements', 'records', 'hunt', 'pvp']) assert.equal(none[k], undefined);
  assert.equal(parseHiscoresLine(hsLine(BODY + ';ct=70~69')).collection, undefined);   // incohérent : ignoré
  // objets obtenus en base 36
  assert.deepEqual(parseHiscoresLine(hsLine(BODY + ';ct=2~69;cl=Gnomeregan~2~29;ci=5vgb.7ah.7ah.zz!z.10')).collection.items, [36, 9449, 274043]);   // doublon et valeur invalide ignorés
  assert.equal(parseHiscoresLine(hsLine(BODY + ';hu=1~<script>~1~0')).hunt[0].name, 'script');
});
test('ligne hiscores : modifiée, tronquée ou impossible → refusée', () => {
  assert.equal(parseHiscoresLine(hsLine(BODY).replace('176', '300')).error, 'checksum');
  assert.equal(parseHiscoresLine('bonjour').error, 'format');
  assert.equal(parseHiscoresLine(hsLine(BODY.replace('136=176', '136=999'))).error, 'values');
});

test('retirer un personnage en aperçu de guilde → optout ; le réinscrire → plus optout', () => {
  const mine = new Map([['eu/tim-plar', { key: 'eu/tim-plar', level: 36 }]]);
  const r = applyRelease({ characters: ['eu/ray-kuilu'], owners: {} }, ['eu/tim-plar'], mine);
  assert.deepEqual(r.done, ['eu/tim-plar']); assert.deepEqual(r.registry.optout, ['eu/tim-plar']);
  assert.equal(applyRelease(r.registry, ['eu/tim-plar'], mine).changed, false);   // déjà retiré
  const c = applyClaim(r.registry, ['eu/tim-plar'], 'bnet:1', mine);
  assert.deepEqual(c.registry.optout, []); assert.ok(c.registry.characters.includes('eu/tim-plar'));
});

import { applyRunCreate, applyRunJoin, applyRunLeave, publicRuns, pruneRuns } from './lib.mjs';
test('runs : créer, rejoindre, quitter, annuler, purger', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const mine = new Map([['eu/ray-kuilu', { key: 'eu/ray-kuilu', level: 36 }], ['eu/tim-plar', { key: 'eu/tim-plar', level: 36 }]]);
  const bob = new Map([['eu/bob-x', { key: 'eu/bob-x', level: 30 }]]);
  const dungeons = new Set(['Gnomeregan']);
  assert.equal(applyRunCreate({}, { key: 'eu/bob-x', dungeon: 'Gnomeregan', at: '2026-11-26T20:00:00Z' }, 'A', mine, dungeons, now).error, 'not-yours');
  assert.equal(applyRunCreate({}, { key: 'eu/ray-kuilu', dungeon: 'Nowhere', at: '2026-11-26T20:00:00Z' }, 'A', mine, dungeons, now).error, 'dungeon');
  assert.equal(applyRunCreate({}, { key: 'eu/ray-kuilu', dungeon: 'Gnomeregan', at: '2026-11-20T20:00:00Z' }, 'A', mine, dungeons, now).error, 'date');
  const c = applyRunCreate({}, { key: 'EU/Ray-Kuilu', dungeon: 'Gnomeregan', at: '2026-11-26T20:00:00Z', note: '<b>Roueur</b> !', role: 'heal' }, 'A', mine, dungeons, now);
  assert.equal(c.run.note, 'bRoueur/b !'); assert.deepEqual(c.run.members, [{ key: 'eu/ray-kuilu', role: 'heal', owner: 'A' }]);
  const j = applyRunJoin(c.registry, { id: c.run.id, key: 'eu/bob-x', role: 'tank' }, 'B', bob, now);
  assert.equal(j.run.members.length, 2);
  assert.equal(applyRunJoin(j.registry, { id: c.run.id, key: 'eu/tim-plar' }, 'A', mine, now).error, 'already');   // un perso par compte
  const pub = publicRuns(j.registry, now);
  assert.equal(pub[0].owner, undefined); assert.equal(pub[0].members[1].owner, undefined); assert.equal(pub[0].members[1].role, 'tank');
  const l = applyRunLeave(j.registry, { id: c.run.id }, 'B', now);
  assert.equal(l.registry.runs[0].members.length, 1);
  assert.equal(applyRunLeave(l.registry, { id: c.run.id }, 'A', now).cancelled, true);           // le créateur annule
  assert.equal(pruneRuns(j.registry, now + 12 * 3600e3).runs.length, 0);                          // 3 h après l'heure : disparu
});

import { applyRunEdit } from './lib.mjs';
test('runs : modifier (organisateur seulement), changer de rôle', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const mine = new Map([['eu/ray-kuilu', { key: 'eu/ray-kuilu', level: 36 }]]), bob = new Map([['eu/bob-x', { key: 'eu/bob-x', level: 30 }]]);
  const dungeons = new Set(['Gnomeregan', 'ShadowfangKeep']);
  const c = applyRunCreate({}, { key: 'eu/ray-kuilu', dungeon: 'Gnomeregan', at: '2026-11-26T20:00:00Z' }, 'A', mine, dungeons, now);
  const j = applyRunJoin(c.registry, { id: c.run.id, key: 'eu/bob-x', role: 'dps' }, 'B', bob, now);
  assert.equal(applyRunEdit(j.registry, { id: c.run.id, note: 'x' }, 'B', dungeons, now).error, 'not-yours');
  assert.equal(applyRunEdit(j.registry, { id: c.run.id, at: '2027-06-01T20:00:00Z' }, 'A', dungeons, now).error, 'date');
  const e = applyRunEdit(j.registry, { id: c.run.id, at: '2026-11-27T21:00:00Z', note: 'Full clear', dungeon: 'ShadowfangKeep' }, 'A', dungeons, now);
  assert.equal(e.run.at, '2026-11-27T21:00:00.000Z'); assert.equal(e.run.note, 'Full clear'); assert.equal(e.run.dungeon, 'ShadowfangKeep'); assert.equal(e.run.members.length, 2);
  const r = applyRunJoin(e.registry, { id: c.run.id, key: 'eu/bob-x', role: 'heal' }, 'B', bob, now);   // même perso : change de rôle
  assert.equal(r.run.members.find(m => m.key === 'eu/bob-x').role, 'heal');
  assert.equal(r.run.members.length, 2);
});

import { applyHuntEdit, keepSiteHunt } from './lib.mjs';
test('liste d’objets recherchés modifiée sur le site', () => {
  const up = { 'eu/ray-kuilu': { at: '2026-11-20', hunt: [{ id: 2262, name: 'Marque de Kern', tries: 7, drops: 0 }], collection: { x: 1 } } };
  const r = applyHuntEdit(up, 'eu/ray-kuilu', [{ id: 2262, name: 'x' }, { id: 7720, name: 'Bandeau de la Croisade écarlate' }, { id: 7720, name: 'doublon' }], '2026-11-26');
  assert.equal(r.changed, true);
  const e = r.registry['eu/ray-kuilu'];
  assert.deepEqual(e.hunt[0], { id: 2262, name: 'Marque de Kern', tries: 7, drops: 0 }, 'essais gardés');
  assert.deepEqual(e.hunt[1], { id: 7720, name: 'Bandeau de la Croisade écarlate', tries: 0, drops: 0 });
  assert.equal(e.hunt.length, 2, 'doublon ignoré');
  assert.equal(e.huntSite, '2026-11-26'); assert.equal(e.collection.x, 1); assert.equal(e.at, '2026-11-20', 'date de l’export du jeu inchangée');
  assert.equal(applyHuntEdit(up, 'eu/ray-kuilu', Array.from({ length: 21 }, (_, i) => ({ id: i + 1, name: 'o' }))).error, 'full');
  assert.equal(applyHuntEdit(up, 'eu/ray-kuilu', 'x').error, 'items');
  // personnage sans ligne Dropamine : la liste suffit
  assert.equal(applyHuntEdit({}, 'eu/new-one', [{ id: 5, name: 'A' }], '2026-11-26').registry['eu/new-one'].hunt.length, 1);
  // liste vidée
  assert.equal(applyHuntEdit(up, 'eu/ray-kuilu', [], '2026-11-26').registry['eu/ray-kuilu'].hunt, undefined);
  // nouvelle ligne du jeu sans chasse : la liste du site reste ; avec chasse : le jeu remplace
  assert.equal(keepSiteHunt({ at: 'x' }, e).hunt.length, 2);
  assert.equal(keepSiteHunt({ at: 'x', hunt: [{ id: 9 }] }, e).hunt.length, 1);
  assert.equal(keepSiteHunt({ at: 'x' }, { hunt: [{ id: 1 }] }).hunt, undefined, 'liste du jeu d’avant : pas gardée');
});
test('chasse en codes seuls (Dropamine 3.12.0)', () => {
  const BODY = 'n=Ray;l=36;r=eu;d=177;w=staves:104;p=393:224;v=3.12.0;t=1;ct=1~2;cl=Gnomeregan~1~2;hu=9449~42~1,2262~0~0';
  const sum = hsChecksum(BODY), p = parseHiscoresLine(HS_PREFIX + BODY + ';c=' + sum);
  assert.deepEqual(p.hunt, [{ id: 9449, name: '', tries: 42, drops: 1 }, { id: 2262, name: '', tries: 0, drops: 0 }]);
});

test('Scout : ligne de l\'addon privé, fusion, 30 jours', async () => {
  const { parseScoutLine, applyScout } = await import('./lib.mjs');
  const day = 20784, now = day * 864e5 + 3600e3;
  const p = parseScoutLine(`DROP:SCOUT1:r=eu;t=1;p=Labiere Dubar~42~MAGE~Les Paluches~x~${day}~,Ann Dubar~30~PRIEST~~g~${day}~Les Mortemines,Yhnain~51~SHAMAN~~x~${day}~`);
  assert.equal(p.region, 'eu');
  assert.equal(p.players.length, 2, 'prénom seul ignoré');
  assert.equal(parseScoutLine('DROP:HS2:x').error, 'format');
  assert.equal(parseScoutLine('DROP:SCOUT1:r=zz;p=').error, 'region');
  const old = { players: { 'eu/vieux-joueur': { l: 20, s: 'x', d: day - 40 }, 'eu/ann-dubar': { l: 28, s: 'x', d: day - 3, g: 'Ancienne' } } };
  const r = applyScout(old, p.region, p.players, now);
  assert.equal(r.added, 1);
  assert.ok(!r.registry.players['eu/vieux-joueur'], 'plus de 30 jours : oublié');
  const ann = r.registry.players['eu/ann-dubar'];
  assert.equal(ann.l, 30); assert.equal(ann.s, 'g', 'groupe l\'emporte sur croisé'); assert.equal(ann.dun, 'Les Mortemines'); assert.equal(ann.g, 'Ancienne', 'guilde gardée si absente');
  assert.equal(r.registry.players['eu/labiere-dubar'].g, 'Les Paluches');
  assert.equal(applyScout(r.registry, 'eu', [], now).changed, false);
});

import { queueDue, AUTO_RUN_GAP } from './lib.mjs';
test('queueDue : relance horaire tant que la file a du monde', () => {
  const now = 10 * AUTO_RUN_GAP, q = { players: { 'eu/a-b': {} }, runs: [{ kept: 100, fresh: 50 }] }, s = { newPerRun: 500, maxPreviews: 9000 };
  assert.equal(queueDue(q, s, { at: now - AUTO_RUN_GAP, done: true }, now), true);
  assert.equal(queueDue(q, s, null, now), true);
  assert.equal(queueDue(q, s, { at: now - 60e3, done: true }, now), false);          // trop tôt
  assert.equal(queueDue(q, s, { at: now - 2 * AUTO_RUN_GAP, done: false }, now), false); // déjà en cours
  assert.equal(queueDue({ players: {} }, s, null, now), false);                       // file vide
  assert.equal(queueDue(q, { ...s, newPerRun: 0 }, null, now), false);                // coupé
  assert.equal(queueDue(q, { ...s, maxPreviews: 150 }, null, now), false);            // plafond
});

test('queueDue : en mode relevé serveur, publication chaque heure même file vide', () => {
  const now = 10 * AUTO_RUN_GAP;
  assert.equal(queueDue({ players: {}, runs: [{ mode: 'publish', kept: 0, fresh: 50000 }] }, { maxPreviews: 10 }, { at: now - AUTO_RUN_GAP, done: true }, now), true);
  assert.equal(queueDue({ players: {}, runs: [{ mode: 'publish' }] }, {}, { at: now - 60e3, done: true }, now), false);
});

import { sealSecret, openSecret, openRegistry, sealRegistry } from './lib.mjs';
test('chiffrement : registre public sans lien visible entre personnages d’un même compte', () => {
  const key = Buffer.alloc(32, 7), other = Buffer.alloc(32, 8);
  const a = sealSecret(key, 'bnet:abc'), b = sealSecret(key, 'bnet:abc');
  assert.notEqual(a, b, 'même valeur, textes différents');
  assert.equal(openSecret(key, a), 'bnet:abc'); assert.equal(openSecret(other, a), null, 'mauvaise clé'); assert.equal(openSecret(key, 'v1:abimé'), null);
  const reg = { characters: ['eu/a-b', 'eu/c-d', 'eu/e-f'], owners: { 'eu/a-b': 'bnet:abc', 'eu/c-d': 'bnet:abc', 'eu/e-f': 'octocat' } };
  const pub = sealRegistry(key, reg);
  assert.deepEqual(pub.owners, { 'eu/e-f': 'octocat' }, 'seul l’auteur GitHub (public) reste en clair');
  assert.ok(!JSON.stringify(pub).includes('bnet:'), 'aucune empreinte en clair');
  assert.notEqual(pub.ownersEnc['eu/a-b'], pub.ownersEnc['eu/c-d'], 'pas de lien visible');
  const back = openRegistry(key, pub);
  assert.deepEqual(back.owners, reg.owners);
  assert.equal(sealRegistry(key, back).ownersEnc['eu/a-b'], pub.ownersEnc['eu/a-b'], 'réécrit sans changement : même texte');
  const { _enc, ...r2 } = back; delete r2.owners['eu/c-d'];
  assert.deepEqual(Object.keys(sealRegistry(key, { ...r2, _enc }).ownersEnc), ['eu/a-b'], 'retrait : son entrée chiffrée disparaît');
});

import { makeOauthFetch, OAUTH_BASE } from './lib.mjs';
test('connexion Battle.net : une seule adresse (oauth.battle.net), aucun repli vers les adresses régionales', async () => {
  assert.equal(OAUTH_BASE, 'https://oauth.battle.net');
  const seen = [], fake = status => async (url, init) => { seen.push({ url, ua: init.headers['User-Agent'] }); return { status, ok: status === 200 }; };
  const ok = await makeOauthFetch({ fetchImpl: fake(200), ua: 'UA' })('/token', { method: 'POST' });
  assert.equal(ok.status, 200); assert.deepEqual(seen, [{ url: 'https://oauth.battle.net/token', ua: 'UA' }]);
  seen.length = 0;
  await assert.rejects(makeOauthFetch({ fetchImpl: fake(403) })('/token'), e => e.bnetDown && e.status === 403 && /injoignable/.test(e.message));
  assert.equal(seen.length, 1, '403 : un seul essai, pas d’autre adresse');
  assert.ok(!seen.some(x => /eu\.battle\.net|us\.battle\.net/.test(x.url)));
  await assert.rejects(makeOauthFetch({ fetchImpl: async () => { throw new Error('ECONNRESET'); } })('/userinfo'), e => e.bnetDown);
  await assert.rejects(makeOauthFetch({ fetchImpl: fake(429) })('/token'), e => e.bnetDown && e.status === 429, '429 : injoignable aussi (retour ?bnet=blocked)');
  assert.equal((await makeOauthFetch({ fetchImpl: fake(400) })('/token')).status, 400, 'autre refus : rendu tel quel (retour ?bnet=error)');
});

test('CurseForge (01/12) : relecture toutes les 30 min ; page Addon : relue d’abord si la version a plus de 10 min', async () => {
  const { cfStale, CF_EVERY_MS, CF_FRESH_MS } = await import('./lib.mjs');
  assert.equal(CF_EVERY_MS, 30 * 60e3); assert.equal(CF_FRESH_MS, 10 * 60e3);
  const now = Date.parse('2026-12-01T05:00:00Z');
  assert.equal(cfStale(null, now), true, 'jamais lue');
  assert.equal(cfStale({ at: '2026-12-01T04:55:00Z' }, now), false, '5 min : fraîche');
  assert.equal(cfStale({ at: '2026-12-01T04:50:00Z' }, now), false, '10 min pile : fraîche');
  assert.equal(cfStale({ at: '2026-12-01T04:37:00Z' }, now), true, '23 min : relue');
  assert.equal(cfStale({ at: 'n’importe quoi' }, now), true);
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /setInterval\(cfRefreshOnce, CF_EVERY_MS\)/);
  assert.match(src, /if \(cfStale\(CF_RAW, Date\.now\(\), CF_FRESH_MS\)\) await cfRefreshOnce\(\);/);
  assert.ok(!/setInterval\(cfRefresh, 3 \* 3600e3\)/.test(src), 'plus de relecture toutes les 3 h');
});

test('collection (01/12, deux PC) : union des objets à chaque envoi, jamais de retrait ; total et donjons au plus haut ; chasse remplacée', async () => {
  const { mergeCollection, COLLECTION_MAX_ITEMS, extras } = await import('./lib.mjs');
  const { readFileSync } = await import('node:fs');
  const full = { x: 40, y: 100, dungeons: [{ name: 'Mortemines', x: 10, y: 20 }, { name: 'Stratholme', x: 5, y: 30 }], items: [1, 2, 3, 4] };
  const partial = { x: 12, y: 100, dungeons: [{ name: 'Mortemines', x: 8, y: 20 }, { name: 'Maraudon', x: 2, y: 25 }], items: [2, 9] };
  const m = mergeCollection(partial, full);
  assert.deepEqual(m.items, [1, 2, 3, 4, 9], 'le PC au log incomplet n’efface rien et ajoute le sien');
  assert.equal(m.x, 40); assert.equal(m.y, 100);
  assert.deepEqual(m.dungeons, [{ name: 'Mortemines', x: 10, y: 20 }, { name: 'Maraudon', x: 2, y: 25 }, { name: 'Stratholme', x: 5, y: 30 }]);
  assert.equal(mergeCollection(undefined, full), full, 'envoi sans collection : celle du site reste');
  assert.equal(mergeCollection(partial, undefined), partial, 'premier envoi');
  assert.equal(mergeCollection({ x: 3, y: 4, dungeons: [], items: [1, 2, 3, 4, 5] }, { x: 1, y: 4, dungeons: [], items: [] }).x, 4, 'jamais au-delà de y');
  assert.equal(COLLECTION_MAX_ITEMS, 10000);
  const many = Array.from({ length: 5000 }, (_, i) => (i + 1).toString(36)).join('.');
  assert.equal(extras({ ct: '5000~6000', ci: many }).collection.items.length, 5000, 'plus de 3 000 objets gardés');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /uploadLine\(\(await readBody\(req, 128e3\)\)\.line, /);
  assert.match(readFileSync(new URL('./upload.mjs', import.meta.url), 'utf8'), /col = mergeCollection\(e\.collection, old\?\.collection\)/);   // 14/12 : sorti de server.mjs
});

test('registre (01/12, /me bloqué par une lecture GitHub lente) : lecture partagée, 2,5 s au plus avec la dernière valeur connue', async () => {
  const { makeStaleCache } = await import('./lib.mjs');
  let t = 0, calls = 0, release = null;
  const c = makeStaleCache(() => { calls++; return calls === 1 ? 'v1' : new Promise(r => { release = r; }); }, { ttl: 1000, wait: 30, now: () => t });
  assert.equal(await c.get(), 'v1', 'première lecture : attendue');
  assert.equal(await c.get(), 'v1'); assert.equal(calls, 1, 'fraîche : pas de relecture');
  t = 2000;
  const a = Date.now(), [x, y] = await Promise.all([c.get(), c.get()]);
  assert.deepEqual([x, y], ['v1', 'v1'], 'GitHub lent : ancienne valeur après « wait »'); assert.ok(Date.now() - a < 500); assert.equal(calls, 2, 'une seule lecture partagée');
  release('v2'); await new Promise(r => setImmediate(r));
  assert.equal(await c.get(), 'v2', 'la lecture lente a remplacé la valeur en fond');
  t = 5000;
  const bad = makeStaleCache(() => { throw new Error('GitHub 503'); }, { now: () => t });
  await assert.rejects(bad.get(), /503/, 'aucune valeur connue : l’erreur remonte (500, comme avant)');
  let n = 0; const fail = makeStaleCache(() => (++n === 1 ? 'ok' : Promise.reject(new Error('panne'))), { ttl: 10, wait: 1000, now: () => t });
  await fail.get(); t += 100; assert.equal(await fail.get(), 'ok', 'panne : ancienne valeur');
  fail.clear(); assert.equal(fail.peek().at, 0, 'après une écriture : relue au prochain appel');
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /signal: AbortSignal\.timeout\(20e3\), \.\.\.init,/);
  assert.match(src, /const REG = makeStaleCache\(/);
});

test('raids (02/12, addon 3.16.1) : rk / rl lus dans la ligne HS2 (≈ 5 Ko), validés, additionnés d’une synchro à l’autre', async () => {
  const { parseHiscoresLine, hsChecksum, mergeRaid, RAID_MAX, extras } = await import('./lib.mjs');
  const t0 = Date.parse('2026-11-30T20:00:00Z') / 1000;   // heures passées (le futur est écarté)
  const rk = Array.from({ length: 60 }, (_, i) => `${600 + (i % 10)}~0~${t0 + i * 600}~${20 + (i % 20)}~${i === 3 ? 'Autre Guilde' : ''}`).join(',');
  const rl = Array.from({ length: 100 }, (_, i) => `${17000 + i}~${600 + (i % 10)}~${t0 + i * 60}`).join(',');
  const body = `n=Ray;r=eu;l=60;g=Everybody Knows;d=300;w=;p=;v=3.16.1;rk=${rk};rl=${rl}`;
  const line = `DROP:HS2:${body};c=${hsChecksum(body)}`;
  assert.ok(line.length > 3000, `${line.length} caractères`);
  const p = parseHiscoresLine(line);
  assert.equal(p.error, undefined);
  assert.equal(p.raid.kills.length, 60); assert.equal(p.raid.loot.length, 100);
  assert.deepEqual(p.raid.kills[0], { e: 600, d: 0, t: t0, n: 20 });
  assert.equal(p.raid.kills[3].g, 'Autre Guilde', 'guilde du kill quand elle diffère');
  assert.deepEqual(p.raid.loot[0], { i: 17000, e: 600, t: t0 });
  // heures absurdes et champs cassés : écartés
  assert.equal(extras({ rk: '600~0~12~20~,abc,601~0~99999999999~20~' }).raid, undefined);
  // union : deux PC, rien de retiré, premier kill de chaque boss gardé au-delà du plafond
  const a = { kills: [{ e: 1, t: 100, n: 20 }], loot: [{ i: 5, e: 1, t: 100 }] }, b = { kills: [{ e: 1, t: 100, n: 20 }, { e: 2, t: 200, n: 20 }], loot: [] };
  assert.deepEqual(mergeRaid(b, a), { kills: [{ e: 1, t: 100, n: 20 }, { e: 2, t: 200, n: 20 }], loot: [{ i: 5, e: 1, t: 100 }] });
  const many = { kills: Array.from({ length: RAID_MAX + 50 }, (_, i) => ({ e: 900, t: 1000 + i })), loot: [] };
  const m = mergeRaid({ kills: [{ e: 7, t: 1 }], loot: [] }, many);
  assert.equal(m.kills.length, RAID_MAX); assert.ok(m.kills.some(k => k.e === 7) && m.kills.some(k => k.e === 900 && k.t === 1000), 'premiers kills gardés');
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const upl = readFileSync(new URL('./upload.mjs', import.meta.url), 'utf8');   // 14/12 : sorti de server.mjs
  assert.match(upl, /'collection', 'achievements', 'records', 'hunt', 'pvp', 'raid'/);
  assert.match(upl, /raid = mergeRaid\(e\.raid, old\?\.raid\)/);
});

// 04/12 (Dropamine 3.16.5) : eq= = mêlée comptée par l'addon (canne à pêche en main : dernière mêlée portée avant la canne)
test('ligne hiscores : champ eq= lu en equipped, absent ou invalide : null', () => {
  assert.deepEqual(parseHiscoresLine(hsLine(BODY + ';eq=maces2h')).equipped, ['maces2h']);
  assert.equal(parseHiscoresLine(hsLine(BODY)).equipped, null, 'addon plus ancien');
  assert.equal(parseHiscoresLine(hsLine(BODY + ';eq=<b>')).equipped, null);
});
