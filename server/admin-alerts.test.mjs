// Refonte des notifications (30/11) : séparation admin / site, niveaux, anti-rafale, heures calmes, contenu, préférences.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeAlertEngine, autopilotToAlerts, allowed, isQuiet, parisHour, summarize, summaryFor, normPrefs, prefsView, makeAdminPushStore, deviceId,
  ALERT_TYPES, ADMIN_PAGES, PLAYER_PUSH_TYPES, normPlayerPrefs, playerPrefsView } from './admin-alerts.mjs';

// 30/11/2026 en heure de Paris (UTC+1) : 02:30 → 01:30 UTC
const paris = (h, m = 0) => Date.UTC(2026, 10, 30, h - 1, m);
const sub = n => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(10) } });

test('heures calmes (Paris), défaut 23 h → 8 h', () => {
  assert.equal(parisHour(paris(2, 30)), 2);
  assert.equal(isQuiet({}, paris(23)), true); assert.equal(isQuiet({}, paris(3)), true); assert.equal(isQuiet({}, paris(8)), false); assert.equal(isQuiet({}, paris(14)), false);
  assert.equal(isQuiet({ quietStart: 13, quietEnd: 15 }, paris(14)), true, 'plage dans la journée');
  assert.equal(isQuiet({ quietStart: 0, quietEnd: 0 }, paris(3)), false, 'début = fin : jamais calme');
});

test('niveaux : critique et sécurité passent les heures calmes, info non ; types désactivés ; sécurité verrouillée', () => {
  const night = paris(3), day = paris(14);
  const crit = { type: 'refusal', level: 'critical' }, info = { type: 'netpause', level: 'info' }, sec = { type: 'passkeyLogin', level: 'security' };
  assert.equal(allowed(crit, {}, night), true); assert.equal(allowed(sec, {}, night), true);
  assert.equal(allowed(info, {}, night), false); assert.equal(allowed(info, {}, day), true);
  assert.equal(allowed(crit, { types: { refusal: false } }, day), false, 'type coupé par le compte');
  assert.equal(allowed(sec, { types: { passkeyLogin: false } }, day), true, 'sécurité : toujours envoyé');
  assert.equal(normPrefs({ types: { passkeyAdd: false } }).types.passkeyAdd, true);
  assert.deepEqual(normPrefs({ quietStart: 25, quietEnd: -1 }), { ...normPrefs({}), quietStart: 23, quietEnd: 8 }, 'heures invalides : défaut');
  const v = prefsView({}); assert.equal(v.tz, 'Europe/Paris'); assert.equal(v.types.passkeyLogin.locked, true); assert.equal(v.types.egress.level, 'critical');
});

test('anti-rafale : une alerte à l’ouverture d’un incident, une à sa clôture, même tag', () => {
  let t = paris(10); const a = makeAlertEngine({ clock: () => t });
  const o = a.open('refusal', 'refusal', 'Refus de Blizzard : relevé en pause', 'Blizzard ou le relais refuse');
  assert.equal(o.level, 'critical'); assert.equal(o.silent, false); assert.equal(o.tag, 'inc-refusal'); assert.equal(o.url, ADMIN_PAGES.releve);
  assert.equal(a.open('refusal', 'refusal', 'x', 'y'), null, 'déjà ouvert : rien');
  const c = a.close('refusal', 'Relevé reparti', 'essai réussi');
  assert.equal(c.tag, o.tag, 'la clôture remplace l’alerte'); assert.equal(c.closed, true);
  assert.equal(a.close('refusal', 'x', 'y'), null, 'déjà clos : rien');
  assert.ok(o.title.length <= 48 && !o.body.includes('\n'), 'titre court, corps d’une ligne');
  assert.ok(a.open('watchdog', 'watchdog', 'R', 'x'.repeat(300)).body.length <= 120);
});

test('pilote automatique : critique pour sortie et refus, info pour le reste, reprise = clôture', () => {
  let t = paris(10); const a = makeAlertEngine({ clock: () => t });
  assert.equal(autopilotToAlerts({ action: 'pause refus', reason: 'r' }, a)[0].type, 'refusal');
  assert.deepEqual(autopilotToAlerts({ action: 'pause refus', reason: 'r' }, a), [], 'même incident : une seule alerte');
  assert.deepEqual(autopilotToAlerts({ action: 'pause réseau', reason: 'r' }, a), [], 'info : regroupé');
  assert.deepEqual(autopilotToAlerts({ action: 'palier', reason: '50 %' }, a), []);
  const closed = autopilotToAlerts({ action: 'reprise', reason: 'essai réussi' }, a);
  assert.equal(closed.length, 1); assert.equal(closed[0].tag, 'inc-refusal');
  assert.equal(autopilotToAlerts({ action: 'arrêt sortie', reason: 'x' }, a)[0].type, 'egress');
  assert.deepEqual(autopilotToAlerts({ action: 'sortie notée' }, a), []);
  t = paris(11, 1);
  const items = a.takeHour();
  assert.deepEqual(items.map(i => i.type), ['netpause', 'step', 'resume']);
});

test('résumé info : un seul par heure, « 3 pauses réseau, reprise à 03:13 »', () => {
  let t = paris(3, 2); const a = makeAlertEngine({ clock: () => t });
  for (const m of [2, 20, 40]) { t = paris(3, m); a.info('netpause'); }
  t = paris(3, 13); a.info('resume');
  t = paris(3, 50); assert.deepEqual(a.takeHour(), [], 'heure pas finie');
  t = paris(4, 0); const items = a.takeHour();
  assert.equal(items.length, 4);
  assert.equal(summarize(items).body, '3 pauses réseau ; reprise à 03:13');
  const m = summaryFor(items, {}, paris(9));
  assert.equal(m.level, 'info'); assert.equal(m.silent, true); assert.equal(m.tag, 'info-summary'); assert.match(m.title, /^Relevé : 03:02–03:13$/);
  assert.equal(summaryFor(items, { types: { netpause: false, resume: false } }, paris(9)), null, 'types coupés : rien');
});

test('appareils de l’appli admin : stockage à part, un appareil par endpoint, retrait, préférences, attente', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'apush-')), 'admin-push.json');
  const st = makeAdminPushStore(file);
  const id = st.add('o1', 'Ray#1', sub(1), 'Téléphone');
  assert.equal(id, deviceId(sub(1).endpoint)); assert.equal(id.length, 16);
  st.add('o2', 'Bob#2', sub(1), 'repris');   // même appareil, autre compte : déplacé
  assert.equal(st.devices('o1').length, 0); assert.equal(st.devices('o2').length, 1);
  assert.deepEqual(Object.keys(st.devices('o2')[0]).sort(), ['addedAt', 'id', 'lastOk', 'lastSentAt', 'name'], 'jamais l’endpoint ni les clés');
  st.add('o1', 'Ray#1', sub(2), 'PC');
  assert.equal(st.removeId('o2', st.devices('o1')[0].id), false, 'pas le sien');
  assert.equal(st.removeId('o1', st.devices('o1')[0].id), true);
  st.setPrefs('o1', { quietStart: 22, types: { cap: false } });
  st.setPending('o1', [{ type: 'netpause', at: 1 }]);
  const again = makeAdminPushStore(file);
  assert.equal(again.prefs('o1').quietStart, 22); assert.equal(again.prefs('o1').types.cap, false); assert.equal(again.pending('o1').length, 1);
  assert.equal(again.count(), 1);
});

test('séparation : alertes techniques seulement vers l’appli admin, jamais vers le site', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(!/notify\(\[\.\.\.ADMIN_OWNERS\]/.test(src), 'plus aucune alerte vers les abonnements du site des admins');
  assert.ok(!/autopilotAlert\(/.test(src));
  const deliver = src.slice(src.indexOf('async function adminDeliver'), src.indexOf('const alertOut'));
  assert.ok(deliver.includes('APUSH.all()') && !deliver.includes('SUBS'), 'adminDeliver ne lit que admin-push.json');
  assert.ok(deliver.includes('isAdminTag(sub.battletag, CFG.admins)'), 'compte plus admin : rien');
  assert.match(src, /if \(req\.headers\.origin !== CFG\.siteUrl\) return send\(res, 403/, '/push/subscribe : seulement depuis le site');
  assert.match(src, /url\.pathname\.startsWith\('\/admin\/push\/'\)/);
  assert.ok(src.includes('siteSubs: SUBS[owner]?.length ?? 0'), 'devices : nombre d’abonnements du site de ce compte');
  assert.equal(ALERT_TYPES.watchdog.page, 'releve', 'pas de page Santé dans l’admin');
  assert.match(src, /alertOut\(ALERTS\.security\('passkeyLogin'/); assert.match(src, /alertOut\(ALERTS\.security\('passkeyAdd'/);
  assert.match(src, /ALERTS\.open\('blizzard', 'refusal'/); assert.match(src, /ALERTS\.close\('blizzard'/);
  assert.match(src, /ALERTS\.open\('watchdog', 'watchdog'/);
  for (const k of Object.keys(ALERT_TYPES)) assert.ok(['critical', 'info', 'security'].includes(ALERT_TYPES[k].level));
});

test('site : cadre des notifications joueur, opt-in, seuls les runs actifs', () => {
  assert.deepEqual(normPlayerPrefs({}), { runs: true, progress: false, records: false });
  assert.deepEqual(normPlayerPrefs({ runs: false, progress: true }), { runs: false, progress: false, records: false }, 'type non disponible : jamais activé');
  assert.equal(playerPrefsView({}).types.progress.available, false);
  assert.ok(Object.values(PLAYER_PUSH_TYPES).filter(t => t.available).length === 1);
});
