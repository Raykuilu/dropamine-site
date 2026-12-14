// 30/11 (validé par le user) : relectures selon l'intérêt, découverte en 4 appels (Défense estimée), listes de guilde à 7 jours,
// voie découverte à 60 % du total tant qu'il reste des inconnus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CRAWL, GUARD, nextVisit, laneRates, moved, histPoint, crawlPlayer, progressed } from './crawl-lib.mjs';
import { openCrawlDb, saveChar, addChars, isKeen, markSeen, refreshKeen, _resetSeenDay, HC_CONF } from './crawl.mjs';
import { skillValues, rankList } from './hs-index.mjs';
import { skillSnapshot } from '../scripts/build.mjs';

const today = 20800;
const P = (key, o = {}) => ({ key, region: 'eu', slug: key.split('/')[1], name: 'x', surname: 'y', level: 60, total: 1000, rulesetId: 1,
  classId: 1, defense: 300, weaponList: [], professions: [], stats: {}, ...o });
const next = (db, k) => db.prepare('SELECT next_at FROM chars WHERE key = ?').get(k).next_at;

test('rythme : 1 jour (intérêt), 3 jours (actif 60), 7 jours (autre actif), 14 jours (inactif)', () => {
  assert.equal(nextVisit(100, null, false, { keen: true }), 101);
  assert.equal(nextVisit(100, 99, false, { level: 60 }), 103);
  assert.equal(nextVisit(100, 99, false, { level: 42 }), 107);
  assert.equal(nextVisit(100, 50, false, { level: 60 }), 114);
  assert.equal(nextVisit(100, null, true, { level: 60 }), 103, 'première lecture : comme un actif');
  assert.ok(CRAWL.REFRESH_IDLE < CRAWL.KEEP_DAYS, 'relu avant les 30 jours de Blizzard');
  assert.equal(CRAWL.ROSTER_DAYS, 1);   // 01/12 : listes de guilde chaque jour (Codex, population du jour)
});

test('intérêt : inscrit, Hardcore, top d’un classement, fiche vue sur le site', () => {
  const db = openCrawlDb(':memory:');
  addChars(db, [{ key: 'eu/reg-a', level: 30 }], 'reg');
  saveChar(db, P('eu/reg-a', { level: 30 }), today - 1); saveChar(db, P('eu/reg-a', { level: 30 }), today);
  assert.equal(next(db, 'eu/reg-a'), today + 1, 'inscrit : chaque jour');
  HC_CONF.rulesets = [40];
  try { saveChar(db, P('eu/hc-a', { rulesetId: 40 }), today - 1); saveChar(db, P('eu/hc-a', { rulesetId: 40 }), today); assert.equal(next(db, 'eu/hc-a'), today + 1, 'Hardcore'); }
  finally { HC_CONF.rulesets = []; }
  saveChar(db, P('eu/idle-a'), today - 20); saveChar(db, P('eu/idle-a'), today);
  assert.equal(next(db, 'eu/idle-a'), today + 14, 'inactif');
  _resetSeenDay();
  assert.equal(markSeen(db, 'eu/idle-a', today), true);
  assert.equal(next(db, 'eu/idle-a'), today + 1, 'vu sur le site : relu dès demain');
  assert.equal(markSeen(db, 'eu/idle-a', today), false, 'une fois par jour');
  assert.equal(markSeen(db, 'pas une clé', today), false);
  assert.equal(isKeen(db, 'eu/idle-a', {}, today + CRAWL.SEEN_DAYS), true);
  assert.equal(isKeen(db, 'eu/idle-a', {}, today + CRAWL.SEEN_DAYS + 1), false, 'vu il y a plus de 14 jours : fini');
});

test('vus sur le site : au plus SEEN_DAY_MAX nouveaux par jour', () => {
  const db = openCrawlDb(':memory:'); _resetSeenDay();
  const keep = CRAWL.SEEN_DAY_MAX; CRAWL.SEEN_DAY_MAX = 2;
  try { assert.deepEqual(['eu/a-a', 'eu/b-b', 'eu/c-c'].map(k => markSeen(db, k, today)), [true, true, false]); }
  finally { CRAWL.SEEN_DAY_MAX = keep; _resetSeenDay(); }
});

test('top de chaque classement : relus chaque jour, les nouveaux entrants dès demain ; estimés exclus', () => {
  const db = openCrawlDb(':memory:');
  const T = i => P(`eu/t-${i}`, { total: 1000 + i, level: 50 + i, defense: 0 });   // ordre identique dans chaque classement
  for (let i = 0; i < 5; i++) { saveChar(db, T(i), today - 20); saveChar(db, T(i), today); }
  assert.equal(next(db, 'eu/t-4'), today + 14, 'inactif avant : 14 jours');
  assert.equal(refreshKeen(db, 2, today), 2);
  assert.equal(next(db, 'eu/t-4'), today + 1, 'entré dans le top : relu dès demain');
  assert.equal(isKeen(db, 'eu/t-4'), true); assert.equal(isKeen(db, 'eu/t-0'), false);
  saveChar(db, T(4), today + 1);
  assert.equal(next(db, 'eu/t-4'), today + 2, 'dans le top : chaque jour');
});

test('découverte en 4 appels : Défense estimée à 5 × niveau, dans le total, hors du classement Défense et des gains', () => {
  assert.equal(CRAWL.CALLS_CHAR, 4);
  const c = { profile: { name: 'Teji', level: 50, character_class: { id: 1 }, ruleset: { id: 1 } }, professions: {}, equipment: {}, statistics: null, achStats: { categories: [] } };
  const est = crawlPlayer('eu', 'te-ji', c);
  assert.equal(est.defense, 250); assert.equal(est.defenseEst, true);
  const real = crawlPlayer('eu', 'te-ji', { ...c, statistics: { defense: { base: 240 } } });
  assert.equal(real.defenseEst, undefined); assert.equal(est.total - real.total, 10, 'compté dans le total comme les armes estimées');
  assert.equal(skillValues(est).defense, undefined, 'pas dans le classement Défense'); assert.equal(skillValues(real).defense, 240);
  assert.equal(skillSnapshot(est).d, undefined, 'hors des gains');
  assert.equal(moved(histPoint(est), histPoint(real)), false, 'la vraie lecture n’est pas une progression');
  assert.equal(progressed(est, real), false);
  assert.equal(moved(histPoint(est), histPoint({ ...real, level: 51 })), true, 'une vraie progression reste vue');
  const db = openCrawlDb(':memory:');
  saveChar(db, { ...est, key: 'eu/te-ji' }, today);
  assert.equal(db.prepare("SELECT v FROM sk WHERE key = 'eu/te-ji' AND skill = '~defense'").get()?.v, 250, 'listée à part sous ~defense');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sk WHERE key = 'eu/te-ji' AND skill = 'defense'").get().n, 0);
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /const estDef = !prev && !manual;/, 'seulement à la découverte de fond ; un visiteur a la vraie valeur');
  assert.match(src, /estDef \? null : get\(w\.region, `\$\{base\}\/statistics`/);
});

test('voie découverte : 60 % du total tant qu’il reste des inconnus, partage de l’admin ensuite', () => {
  assert.deepEqual(laneRates(5, 2, false), { main: 5, disc: 2 });
  assert.deepEqual(laneRates(5, 2, true), { main: 2.8, disc: 4.2 }, '7/s réglés par le user : total inchangé');
  assert.deepEqual(laneRates(3, 2, true), { main: 2, disc: 3 });
  assert.deepEqual(laneRates(1, 4, true), { main: 1, disc: 3 }, 'déjà plus de 60 % : inchangé (DISC_MAX)');
  assert.deepEqual(laneRates(5, 0, true), { main: 5, disc: 0 }, 'découverte coupée par l’admin : reste coupée');
  const r = laneRates(5, 3, true); assert.ok(r.disc <= GUARD.DISC_BOOST_MAX && r.main + r.disc <= GUARD.PER_SEC + 1e-9);
});

test('Défense estimée : liste à part servie (est=1), notée comme absente dans le Score global, marquée dans son détail', async () => {
  const { computeScores, scoreParts } = await import('./hs-stats.mjs');
  const db = openCrawlDb(':memory:');
  const c = { profile: { name: 'A', level: 50, character_class: { id: 1 }, ruleset: { id: 1 } }, professions: {}, equipment: {}, achStats: { categories: [] } };
  saveChar(db, { ...crawlPlayer('eu', 'es-t', { ...c, statistics: null }), key: 'eu/es-t' }, today);
  saveChar(db, { ...crawlPlayer('eu', 're-al', { ...c, statistics: { defense: { base: 250 } } }), key: 'eu/re-al' }, today);
  computeScores(db);
  const est = scoreParts(db, 'eu/es-t'), real = scoreParts(db, 'eu/re-al');
  assert.equal(est.defenseEst, true); assert.equal(real.defenseEst, undefined);
  assert.ok(est.defense < real.defense, 'estimée : notée comme absente, pas au maximum');
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1, skill: 'defense', est: true }).rows.map(r => [r.p.key, r.v]), [['eu/es-t', 250]], 'liste des estimées');
  assert.deepEqual(rankList(db, { region: 'eu', rs: 1, skill: 'defense' }).rows.map(r => r.p.key), ['eu/re-al'], 'classement : vraies valeurs seulement');
  const routes = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(routes, /est: url\.searchParams\.get\('est'\) === '1' && \/\^\(w\|defense\$\)\/\.test\(skill\)/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sk WHERE skill = '~defense' AND key = 'eu/es-t'").get().n, 1);
});

test('compteurs sur 24 h : par type d’appel, cases d’une heure qui glissent', async () => {
  const { makeCounter24, callKind } = await import('./crawl-lib.mjs');
  let t = 1000 * 3600e3; const c = makeCounter24(() => t);
  c.add('profile'); c.add('profile'); c.add('roster', 3);
  t += 23 * 3600e3; c.add('profile');
  assert.deepEqual(c.total(), { profile: 3, roster: 3 });
  t += 3600e3; assert.deepEqual(c.total(), { profile: 1 }, 'plus de 24 h : sorti');
  assert.equal(callKind('/profile/wow/character/te-ji'), 'profile');
  assert.equal(callKind('/profile/wow/character/te-ji/achievements/statistics'), 'achStats');
  assert.equal(callKind('/profile/wow/character/te-ji/character-media'), 'media');
  assert.equal(callKind('/data/wow/guild/les-g/roster'), 'roster');
  assert.equal(callKind('/data/wow/token/index'), 'other');
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /calls24\.add\(manual \? 'visitor' : callKind\(path\)\)/);
  assert.match(src, /last24h: \{ calls: calls24\.total\(\), reads: reads24\.total\(\), byRegion: /);
});

test('listes de guilde : niveau monté → relu demain ; inchangé sous 60, sans intérêt ni progrès → 28 jours', async () => {
  const { rosterSignal } = await import('./crawl.mjs');
  const db = openCrawlDb(':memory:');
  const R = (k, level) => ({ key: k, level });
  for (const [k, l] of [['eu/up-a', 30], ['eu/same-b', 30], ['eu/l60-c', 60], ['eu/act-d', 30], ['eu/seen-e', 30]]) { saveChar(db, P(k, { level: l }), today - 20); saveChar(db, P(k, { level: l }), today); }
  db.exec(`UPDATE chars SET active_at = ${today - 1} WHERE key = 'eu/act-d'`);
  _resetSeenDay(); markSeen(db, 'eu/seen-e', today);
  const before = { ...rosterSignal };
  addChars(db, [R('eu/up-a', 31), R('eu/same-b', 30), R('eu/l60-c', 60), R('eu/act-d', 30), R('eu/seen-e', 30), R('eu/new-f', 40)], 'guild', today + 2);
  assert.equal(next(db, 'eu/up-a'), today + 3, 'niveau monté : relu le lendemain de la liste');
  assert.equal(next(db, 'eu/same-b'), today + CRAWL.ROSTER_IDLE, '28 jours après sa lecture');
  assert.ok(CRAWL.ROSTER_IDLE < CRAWL.KEEP_DAYS, 'avant la purge des 30 jours');
  assert.equal(next(db, 'eu/l60-c'), today + 14, 'niveau 60 : aucun signal');
  assert.equal(next(db, 'eu/act-d'), today + 14, 'a progressé ces 7 jours : inchangé');
  assert.equal(next(db, 'eu/seen-e'), today + 1, 'vu sur le site : inchangé');
  assert.equal(db.prepare("SELECT fetched FROM chars WHERE key = 'eu/new-f'").get().fetched, null, 'nouveau : simplement ajouté');
  assert.deepEqual({ up: rosterSignal.up - before.up, idle: rosterSignal.idle - before.idle }, { up: 1, idle: 1 });
});

test('images : jamais en relevé de fond ; à la demande (visiteur, fiche ouverte), une fois par jour au plus', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(manual && needsMedia\(player\)\) setMedia/);
  assert.doesNotMatch(src, /if \(active && needsMedia/, 'plus en relevé de fond');
  assert.match(src, /async seen\(k\) \{\n[^\n]+\n\s+if \(!markSeen\(db, k\) && !again\) return false;/, 'seulement si la fiche est notée « vue » aujourd’hui (plafond du jour)');
  assert.match(src, /character-media`, true\)\); seenFail\.delete\(k\); \}/, 'compté comme appel visiteur');
});
