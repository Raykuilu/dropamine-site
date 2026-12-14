// Alertes push de l'admin (30/11, refonte validée par le user).
// - Séparation stricte : les alertes techniques partent UNIQUEMENT vers les abonnements pris dans l'appli admin
//   (scope /admin, .state/admin-push.json), jamais vers l'appli principale (dropamine.app), même pour un compte admin.
// - Niveaux : critique (immédiat, avec son), info (silencieux, regroupé par heure), sécurité (toujours envoyé).
// - Anti-rafale : une notification à l'ouverture d'un incident, une à sa clôture (même tag : la clôture remplace l'alerte).
// - Heures calmes (défaut 23 h → 8 h, heure de Paris) : seules les alertes critiques et de sécurité passent ;
//   les résumés « info » attendent la fin des heures calmes.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const ALERT_TYPES = {
  egress: { level: 'critical', page: 'releve', label: 'Sortie du relais incorrecte' },
  refusal: { level: 'critical', page: 'releve', label: 'Refus ou blocage de Blizzard' },
  watchdog: { level: 'critical', page: 'releve', label: 'Relance du relevé (chien de garde)' },
  stalled: { level: 'critical', page: 'releve', label: 'Aucune lecture depuis 10 min' },
  netpause: { level: 'info', page: 'releve', label: 'Pause réseau' },
  resume: { level: 'info', page: 'releve', label: 'Reprise du relevé' },
  step: { level: 'info', page: 'releve', label: 'Palier de reprise' },
  cap: { level: 'info', page: 'releve', label: 'Plafond atteint ou levé' },
  discovery: { level: 'critical', page: 'releve', label: 'Hardcore : nouveau style de jeu ou nouveau champ Blizzard' },
  passkeyLogin: { level: 'security', page: 'reglages', label: 'Connexion par clé d’accès', locked: true },
  passkeyAdd: { level: 'security', page: 'reglages', label: 'Nouvelle clé d’accès', locked: true },
};
// liens profonds vers les pages de l'admin (noms accordés avec ADMIN 2.0)
export const ADMIN_PAGES = { releve: '/admin#releve', sante: '/admin#sante', reglages: '/admin#reglages' };
export const TZ = 'Europe/Paris';
export const DEFAULT_QUIET = { quietStart: 23, quietEnd: 8 };

const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' });
const hmFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const parisHour = (t = Date.now()) => Number(hourFmt.formatToParts(new Date(t)).find(p => p.type === 'hour').value) % 24;
export const parisHM = (t = Date.now()) => hmFmt.format(new Date(t));
export function isQuiet(prefs, t = Date.now()) {
  const s = prefs?.quietStart ?? DEFAULT_QUIET.quietStart, e = prefs?.quietEnd ?? DEFAULT_QUIET.quietEnd, h = parisHour(t);
  if (s === e) return false;
  return s < e ? h >= s && h < e : h >= s || h < e;
}
// préférences d'un compte : types on/off (sécurité verrouillée), heures calmes entières 0-23
export function normPrefs(p = {}) {
  const hour = (v, d) => (Number.isInteger(v) && v >= 0 && v <= 23 ? v : d);
  const types = {};
  for (const [k, t] of Object.entries(ALERT_TYPES)) types[k] = t.locked ? true : p.types?.[k] !== false;
  return { types, quietStart: hour(p.quietStart, DEFAULT_QUIET.quietStart), quietEnd: hour(p.quietEnd, DEFAULT_QUIET.quietEnd) };
}
export function prefsView(p) {
  const n = normPrefs(p);
  return { types: Object.fromEntries(Object.entries(ALERT_TYPES).map(([k, t]) => [k, { on: n.types[k], level: t.level, locked: !!t.locked, label: t.label }])),
    quietStart: n.quietStart, quietEnd: n.quietEnd, tz: TZ };
}
// une alerte (déjà construite) peut-elle partir vers ce compte maintenant ?
export function allowed(msg, prefs, t = Date.now()) {
  if (msg.level === 'security' || msg.level === 'test') return true;
  const n = normPrefs(prefs);
  if (msg.type && n.types[msg.type] === false) return false;
  if (msg.level === 'critical') return true;
  return !isQuiet(n, t);
}

function message(type, title, body, { tag, now, level = ALERT_TYPES[type]?.level ?? 'info', page = ALERT_TYPES[type]?.page ?? 'releve' } = {}) {
  return { type, level, title: clip(title, 48), body: clip(body, 120), url: ADMIN_PAGES[page] ?? ADMIN_PAGES.releve, tag, silent: level === 'info', ts: now };
}

// résumé d'une série d'événements info : « 3 pauses réseau, 2 paliers ; reprise à 03:13 »
const NOUNS = { netpause: ['pause réseau', 'pauses réseau'], resume: ['reprise', 'reprises'], step: ['palier', 'paliers'], cap: ['plafond', 'plafonds'] };
export function summarize(items) {
  if (!items.length) return null;
  const n = {};
  for (const it of items) n[it.type] = (n[it.type] ?? 0) + 1;
  const parts = ['netpause', 'cap', 'step'].filter(k => n[k]).map(k => `${n[k]} ${NOUNS[k][n[k] > 1 ? 1 : 0]}`);
  const lastResume = [...items].reverse().find(it => it.type === 'resume');
  const tail = lastResume ? `reprise à ${parisHM(lastResume.at)}` : null;
  const body = [parts.join(', '), tail].filter(Boolean).join(' ; ') || `${items.length} événement${items.length > 1 ? 's' : ''}`;
  return { body: body.charAt(0).toUpperCase() + body.slice(1), from: items[0].at, to: items.at(-1).at };
}

// moteur : incidents ouverts (une alerte à l'ouverture, une à la clôture) et événements info en attente de résumé
export function makeAlertEngine({ clock = () => Date.now() } = {}) {
  const open = new Map();
  let items = [], hourKey = null;
  const hourOf = t => Math.floor(t / 3600e3);
  return {
    isOpen: key => open.has(key),
    openKeys: () => [...open.keys()],
    // incident critique : null s'il est déjà ouvert
    open(key, type, title, body) {
      if (open.has(key)) return null;
      const now = clock(); open.set(key, { type, at: now });
      return message(type, title, body, { tag: `inc-${key}`, now });
    },
    // clôture : null si l'incident n'était pas ouvert ; même tag, même type (mêmes préférences), sans son
    close(key, title, body) {
      const inc = open.get(key); if (!inc) return null;
      open.delete(key);
      const now = clock(), m = message(inc.type, title, body, { tag: `inc-${key}`, now });
      return { ...m, closed: true, silent: true };
    },
    info(type, text = '') { const now = clock(); if (hourKey == null) hourKey = hourOf(now); items.push({ type, text, at: now }); },
    // à chaque changement d'heure : les événements de l'heure écoulée, à résumer par compte (selon ses préférences)
    takeHour(force = false) {
      const now = clock(), h = hourOf(now);
      if (!items.length) { hourKey = h; return []; }
      if (!force && hourKey === h) return [];
      const out = items; items = []; hourKey = h;
      return out;
    },
    security(type, title, body) { const now = clock(); return message(type, title, body, { tag: `sec-${type}-${now}`, now }); },
  };
}
// résumé pour un compte : ses types actifs seulement ; null s'il ne reste rien
export function summaryFor(items, prefs, now = Date.now()) {
  const n = normPrefs(prefs);
  const mine = items.filter(it => n.types[it.type] !== false);
  const s = summarize(mine); if (!s) return null;
  return message('summary', `Relevé : ${parisHM(s.from)}–${parisHM(s.to)}`, s.body, { tag: 'info-summary', now, level: 'info', page: 'releve' });
}

// décisions du pilote → alertes admin : incidents critiques (une à l'ouverture, une à la clôture), le reste en résumé « info »
export function autopilotToAlerts(e, alerts) {
  const out = [], reason = e.reason ?? '';
  switch (e.action) {
    case 'arrêt sortie': out.push(alerts.open('egress', 'egress', 'Relevé arrêté : sortie du relais', reason)); break;
    case 'pause refus': out.push(alerts.open('refusal', 'refusal', 'Refus de Blizzard : relevé en pause', reason)); break;
    case 'pause réseau': case 'Blizzard lent': alerts.info('netpause', reason); break;   // 10/12 : « Blizzard lent » (délais dépassés, fil non figé) = pause réseau courte
    case 'reprise':
      out.push(alerts.close('egress', 'Sortie du relais rétablie', reason), alerts.close('refusal', 'Relevé reparti', reason));
      alerts.info('resume', reason); break;
    case 'palier': case 'rythme plein': alerts.info('step', reason); break;
    case 'plafond': case 'reprise plafond': alerts.info('cap', reason); break;
    default: break;   // « sortie notée » : rien
  }
  return out.filter(Boolean);
}

// ---------------------------------------------------------------- abonnements de l'appli admin (.state/admin-push.json)
// { subs: { owner: [{ id, endpoint, keys, name, battletag, addedAt, lastSentAt, lastOk }] }, prefs: { owner: {...} }, pending: { owner: [items] } }
export const deviceId = endpoint => createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 16);
export function makeAdminPushStore(file, { maxPerOwner = 10 } = {}) {
  let d = { subs: {}, prefs: {}, pending: {} };
  try { const j = JSON.parse(readFileSync(file, 'utf8')); d = { subs: j.subs ?? {}, prefs: j.prefs ?? {}, pending: j.pending ?? {} }; } catch { /* rien encore */ }
  const save = () => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file + '.tmp', JSON.stringify(d), { mode: 0o600 }); renameSync(file + '.tmp', file); };
  const pub = s => ({ id: s.id, name: s.name, addedAt: s.addedAt, lastSentAt: s.lastSentAt ?? null, lastOk: s.lastOk ?? null });
  return {
    add(owner, battletag, sub, name = '') {
      const id = deviceId(sub.endpoint);
      for (const o of Object.keys(d.subs)) d.subs[o] = d.subs[o].filter(s => s.endpoint !== sub.endpoint);
      const list = d.subs[owner] ?? [];
      list.push({ id, endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, name: clip(name, 40) || 'Appareil', battletag, addedAt: new Date().toISOString() });
      d.subs[owner] = list.slice(-maxPerOwner); save(); return id;
    },
    removeEndpoint(endpoint) { let n = 0; for (const o of Object.keys(d.subs)) { const k = d.subs[o].length; d.subs[o] = d.subs[o].filter(s => s.endpoint !== endpoint); n += k - d.subs[o].length; if (!d.subs[o].length) delete d.subs[o]; } if (n) save(); return n > 0; },
    removeId(owner, id) { const l = d.subs[owner] ?? []; const k = l.filter(s => s.id !== id); if (k.length === l.length) return false; if (k.length) d.subs[owner] = k; else delete d.subs[owner]; save(); return true; },
    devices: owner => (d.subs[owner] ?? []).map(pub),
    all: () => Object.entries(d.subs).flatMap(([owner, l]) => l.map(s => ({ owner, sub: s }))),
    count: () => Object.values(d.subs).reduce((n, l) => n + l.length, 0),
    owners: () => Object.keys(d.subs),
    touch(endpoint, ok) { for (const l of Object.values(d.subs)) for (const s of l) if (s.endpoint === endpoint) { s.lastSentAt = new Date().toISOString(); s.lastOk = ok; } save(); },
    prefs: owner => normPrefs(d.prefs[owner]),
    setPrefs(owner, p) { const cur = normPrefs(d.prefs[owner]); d.prefs[owner] = normPrefs({ ...cur, ...p, types: { ...cur.types, ...(p?.types ?? {}) } }); save(); return d.prefs[owner]; },
    pending: owner => d.pending[owner] ?? [],
    setPending(owner, items) { if (items.length) d.pending[owner] = items.slice(-200); else delete d.pending[owner]; save(); },
  };
}

// ---------------------------------------------------------------- appli principale : cadre des notifications joueur (opt-in)
// Seules les sorties de la chasse en groupe (runs) existent et restent actives comme avant. Les autres types sont prévus
// mais pas disponibles (available: false) : aucun envoi tant qu'ils ne sont pas ouverts.
export const PLAYER_PUSH_TYPES = {
  runs: { available: true, default: true, label: 'Sorties de chasse en groupe' },
  progress: { available: false, default: false, label: 'Mes progrès (paliers de compétence)' },
  records: { available: false, default: false, label: 'Records et classements' },
};
export function normPlayerPrefs(p = {}) {
  return Object.fromEntries(Object.entries(PLAYER_PUSH_TYPES).map(([k, t]) => [k, t.available ? (typeof p[k] === 'boolean' ? p[k] : t.default) : false]));
}
export const playerPrefsView = p => { const n = normPlayerPrefs(p); return { types: Object.fromEntries(Object.entries(PLAYER_PUSH_TYPES).map(([k, t]) => [k, { on: n[k], available: t.available, label: t.label }])) }; };
