// Hardcore (préparation, 30/11) : signaux du profil, veille, détection de mort, schéma, réglages. Profils fabriqués.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { profileSignals, makeHcWatch, hcState, addonDeath, normRulesetList, KNOWN_PROFILE_KEYS } from './hardcore.mjs';
import { openCrawlDb, saveChar, goneChar, addAddonDeath, HC_CONF } from './crawl.mjs';
import { RULESETS, setRulesets, syncRulesetsFile } from './hs-index.mjs';
import { hcFlags, crawlPlayer, refreshFromProfile } from './crawl-lib.mjs';
import { applySettings } from './lib.mjs';
import { publicStatus } from './hs-routes.mjs';
import { ALERT_TYPES } from './admin-alerts.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'hc-'));
const profile = (o = {}) => ({ _links: {}, id: 1, name: 'Teji', surname: 'Nightstalker', level: 49, ruleset: { id: 2, name: 'Normal' }, last_login_timestamp: 1, ...o });

test('signaux du profil : style, fantôme, Self-Found seulement quand ils existent', () => {
  assert.deepEqual(profileSignals(profile()).isGhost, null);
  const s = profileSignals(profile({ is_ghost: true, is_self_found: false, ruleset: { id: 40, name: 'Hardcore' } }));
  assert.equal(s.rulesetId, 40); assert.equal(s.isGhost, true); assert.equal(s.isSelfFound, false);
  assert.equal(profileSignals(null), null);
  assert.deepEqual(hcFlags(profile()), {}, 'rien ajouté à la fiche tant que Blizzard ne les donne pas');
  assert.deepEqual(hcFlags(profile({ is_ghost: false, is_self_found: true })), { isGhost: false, isSelfFound: true });
  assert.deepEqual(refreshFromProfile({ level: 49 }, profile({ is_ghost: true })).isGhost, true, 'lecture légère : le profil suffit');
});

test('veille : style inconnu signalé une fois ; champ nouveau signalé après la période d’apprentissage', () => {
  const file = join(tmp(), 'hc-watch.json');
  const w = makeHcWatch(file, { baseline: 2 });
  assert.deepEqual(w.observe(profileSignals(profile({ odd_field: 1 })), [1, 2, 3, 15], 'eu/a-b'), [], 'apprentissage : pas d’alerte');
  w.observe(profileSignals(profile()), [1, 2, 3, 15]);
  const a = w.observe(profileSignals(profile({ is_hardcore: true, ruleset: { id: 40, name: 'Hardcore' } })), [1, 2, 3, 15], 'eu/c-d');
  assert.deepEqual(a.map(x => x.kind).sort(), ['field', 'ruleset']);
  assert.equal(a.find(x => x.kind === 'field').field, 'is_hardcore'); assert.equal(a.find(x => x.kind === 'ruleset').id, 40);
  assert.deepEqual(w.observe(profileSignals(profile({ is_hardcore: true, ruleset: { id: 40 } })), [1, 2, 3, 15]), [], 'une seule fois');
  assert.ok(KNOWN_PROFILE_KEYS.includes('is_ghost') && KNOWN_PROFILE_KEYS.includes('is_self_found'), 'champs attendus : pas d’alerte');
  w.flush();
  const again = makeHcWatch(file, { baseline: 2 });
  assert.deepEqual(again.observe(profileSignals(profile({ is_hardcore: true, ruleset: { id: 40 } })), [1, 2, 3, 15]), [], 'gardé sur disque');
  assert.ok(again.state().unknownRulesets[40]);
});

test('détection de mort : fantôme, style quitté, statistique, 404 = disparu ; faux positifs évités', () => {
  const HC = [40];
  const alive = { rulesetId: 40, isGhost: false, deaths: 0 };
  assert.equal(hcState(null, { rulesetId: 2 }, HC), null, 'pas Hardcore : rien');
  assert.deepEqual(hcState(null, alive, HC), { hc: true, mode: null, state: 'alive', signal: null, death: false });
  assert.equal(hcState(null, { ...alive, isSelfFound: true }, HC).mode, 'sf');
  const prev = { hc: true, state: 'alive', ...alive };
  assert.deepEqual(hcState(prev, { ...alive, isGhost: true }, HC), { hc: true, mode: null, state: 'dead', signal: 'ghost', death: true });
  assert.equal(hcState({ ...prev, state: 'dead' }, { ...alive, isGhost: true }, HC).death, false, 'déjà mort : pas deux fois');
  assert.deepEqual(hcState(prev, { rulesetId: 2, deaths: 1 }, HC), { hc: true, mode: null, state: 'dead', signal: 'ruleset', death: true }, 'transfert après une mort');
  assert.equal(hcState(prev, { rulesetId: 2, deaths: 0 }, HC).state, 'left', 'sorti du mode sans mort');
  assert.equal(hcState(prev, { ...alive, deaths: 1 }, HC).signal, 'stat');
  assert.equal(hcState(null, { ...alive, deaths: 5 }, HC).state, 'alive', '1re lecture avec des morts : ne prouve rien');
  assert.equal(hcState(prev, null, HC).state, 'gone', '404 : disparu, jamais mort');
  assert.equal(hcState(prev, null, HC).death, false);
  assert.equal(hcState({ ...prev, isSelfFound: true, mode: 'sf' }, { ...alive, isSelfFound: false }, HC).mode, null, 'renoncement au Self-Found');
  assert.equal(hcState(null, alive, []), null, 'aucun style Hardcore réglé : rien ne se passe');
});

test('schéma : colonnes et table créées sans risque, morts enregistrées une fois, 404 = disparu', () => {
  const db = openCrawlDb(':memory:'); openCrawlDb(':memory:');   // deux ouvertures : migration sans erreur
  const cols = db.prepare("SELECT name FROM pragma_table_info('chars')").all().map(r => r.name);
  for (const c of ['hc', 'hc_mode', 'hc_state', 'alive_at', 'dead_at']) assert.ok(cols.includes(c), c);
  HC_CONF.rulesets = [40];
  const P = o => ({ key: 'eu/te-ji', region: 'eu', slug: 'te-ji', name: 'Teji', level: 49, total: 1000, rulesetId: 40, classId: 5, raceId: 1, stats: { deaths: 0 }, lastLogin: 1700, ...o });
  try {
    assert.equal(saveChar(db, P(), 20800, 1000).hc.state, 'alive');
    assert.equal(db.prepare("SELECT hc, hc_state, alive_at FROM chars WHERE key = 'eu/te-ji'").get().alive_at, 1000);
    saveChar(db, P({ isGhost: true, stats: { deaths: 1 } }), 20800, 5000);
    saveChar(db, P({ isGhost: true, stats: { deaths: 1 } }), 20801, 9000);
    const d = db.prepare('SELECT * FROM hc_deaths').all();
    assert.equal(d.length, 1, 'une seule ligne par mort'); assert.equal(d[0].signal, 'ghost'); assert.equal(d[0].confirmed, 1);
    assert.equal(d[0].alive_at, 1000); assert.equal(d[0].dead_at, 5000); assert.equal(d[0].logout_at, 1700); assert.equal(d[0].source, 'api');
    assert.equal(db.prepare("SELECT hc_state, dead_at FROM chars WHERE key = 'eu/te-ji'").get().dead_at, 5000);
    saveChar(db, P({ key: 'eu/gi-orga', slug: 'gi-orga' }), 20800, 1000); goneChar(db, 'eu/gi-orga', 20801);
    assert.equal(db.prepare("SELECT hc_state FROM chars WHERE key = 'eu/gi-orga'").get().hc_state, 'gone');
    saveChar(db, P({ key: 'eu/no-hc', slug: 'no-hc', rulesetId: 2 }), 20800, 1000);
    assert.equal(db.prepare("SELECT hc FROM chars WHERE key = 'eu/no-hc'").get().hc, 0);
  } finally { HC_CONF.rulesets = []; }
});

test('morts remontées par l’addon : champs prévus, nettoyés, source addon', () => {
  assert.equal(addonDeath({ name: 'X', level: 61, at: 1 }), null, 'niveau impossible');
  assert.equal(addonDeath({ level: 20, at: 1 }), null, 'sans nom');
  const x = addonDeath({ name: ' Teji ', level: 49, zone: 'Tanaris', cause: 'Wastewander Bandit', at: '2026-12-01T10:00:00Z', mode: 'gf' });
  assert.deepEqual(x, { name: 'Teji', level: 49, zone: 'Tanaris', cause: 'Wastewander Bandit', at: Date.parse('2026-12-01T10:00:00Z'), mode: 'gf', source: 'addon' });
  const db = openCrawlDb(':memory:');
  assert.equal(addAddonDeath(db, 'eu/te-ji', 'eu', { name: 'Teji', level: 49, zone: 'Tanaris', at: 5, mode: 'sf' }), true);
  const r = db.prepare('SELECT * FROM hc_deaths').get();
  assert.equal(r.source, 'addon'); assert.equal(r.zone, 'Tanaris'); assert.equal(r.mode, 'sf'); assert.equal(r.confirmed, 0);
});

test('styles de jeu réglables sans déploiement ; rien de public', () => {
  assert.deepEqual(normRulesetList([2, 2, 40, -1, 'x'], null), [2, 40]); assert.equal(normRulesetList('x', null), null);
  assert.deepEqual(applySettings({}, { rulesets: [1, 2, 3, 15, 40], hcRulesets: [40] }).registry, { rulesets: [1, 2, 3, 15, 40], hcRulesets: [40] });
  assert.equal(applySettings({}, { rulesets: [] }).error, 'rulesets'); assert.equal(applySettings({}, { hcRulesets: [0] }).error, 'hcRulesets');
  const keep = [...RULESETS];
  try {
    assert.equal(setRulesets([1, 2, 3, 15, 40]), true); assert.deepEqual(RULESETS, [1, 2, 3, 15, 40], 'modifié sur place');
    assert.equal(setRulesets([1, 2, 3, 15, 40]), false, 'identique : rien');
    const f = join(tmp(), 'rulesets.json'); writeFileSync(f, JSON.stringify({ rulesets: [2, 3] }));
    assert.equal(syncRulesetsFile(f), true); assert.deepEqual(RULESETS, [2, 3]);
    assert.equal(syncRulesetsFile(f), false, 'fichier inchangé : pas relu');
  } finally { setRulesets(keep); }
  assert.equal(publicStatus({ hardcore: { hc: 1 }, autopilot: { mode: 'running' } }).hardcore, undefined, '/hs/status : rien');
  assert.equal(ALERT_TYPES.discovery.level, 'critical');
  const p = crawlPlayer('eu', 'te-ji', { profile: profile({ is_ghost: false }), professions: {}, equipment: {}, statistics: {}, achStats: { categories: [] } });
  assert.equal(p.isGhost, false);
});
