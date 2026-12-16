// api.dropamine.app — connexion Battle.net pour les Hiscores de dropamine.app.
// Node 24, aucune dépendance. Les secrets viennent uniquement des variables d'environnement.
//
//   GET  /health              → ok
//   GET  /auth/login          → redirige vers Battle.net (OAuth, portée wow.profile)
//   GET  /auth/callback       → reçoit le code, lit les personnages Forever du compte, ouvre la session
//   GET  /me                  → { battletag, characters: [...], registered: [...] }  (session requise)
//   POST /claim   { keys }    → inscrit ces personnages (seulement ceux du compte connecté)
//   POST /release { keys }    → les retire (seulement ceux du compte connecté)
//   POST /upload  { line }    → ligne « /drop hiscores » : compétences d'armes exactes (inscrit le personnage au passage)
//   POST /logout
//   GET  /push/key            → clé publique VAPID (notifications push)
//   POST /push/subscribe      → { sub } : cet appareil reçoit les notifications des sorties du compte (session requise)
//   POST /push/unsubscribe    → { endpoint }
//
// Le registre vit dans le dépôt GitHub du site (data/registry.json) : le service le met à jour
// par l'API GitHub, puis relance la mise à jour quotidienne du site.

import { createServer } from 'node:http';
import { stallVerdict } from './crawl-lib.mjs';
import { growthAlerts } from './growth.mjs';   // 11/12 (CHEF) : alertes de croissance
import { makeWrappedMemo } from './wrapped-memo.mjs';
import { readerMux, makeSlowLog } from './reader-mux.mjs';
import { makeRouteLog } from './route-log.mjs';
const ROUTE_LOG = makeRouteLog();   // 15/12 : durée et code des routes lues par les visiteurs (30 min), dans /hs/status
import { gzipSync } from 'node:zlib';
import { Worker } from 'node:worker_threads';
import { createAnalytics } from './analytics.mjs';
import { hsRoutes } from './hs-routes.mjs';
import { EXTRA_FNS, fromExtras } from './hs-stats.mjs';
import { codexOf } from './codex-lib.mjs';
import { wrappedOf } from './wrapped-lib.mjs';
import { jobCall } from './job-msg.mjs';
import { createLimiter, clientIp, setClientIpHook, SECURITY_HEADERS, readBody } from './ratelimit.mjs';
import { consumeAdminLink } from './admin-link.mjs';
import { createErrorLog, worst } from './errors.mjs';
import { makeVigie } from './vigie.mjs';
import { makeMemo } from './memo.mjs';
import { makeAdminIcons } from './admin-icons.mjs';
import { makeCfAnalytics } from './cf-analytics.mjs';
const adminIcons = makeAdminIcons();   // 16/12 : /admin/icons/* (icône B de l'appli admin), liste fermée, sans session
import { makeSeries, makeEvents, makeVisitors, buildLive, pills, apiSummary, AUDIT_EVENTS, LIVE as ADMIN_LIVE } from './admin-live.mjs';
import { randomBytes, createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { raidsView, myRaids, raidKills, mergeKills, RAIDS, tableManual, makeBossFile } from './raids.mjs';
import { guildRace, guildKey } from './raid-guild.mjs';
import { makeNoel } from './noel.mjs';
import { makeStreamers } from './streamers.mjs';
import { makeWclClient, makeWclTracker, WCL } from './wcl-raids.mjs';
import { makeWclMeasure } from './wcl-measure.mjs';
import { makeWclDps, WCL_DPS } from './wcl-dps.mjs';
import { makePatchWatch, PATCH_WATCH } from './patch-watch.mjs';
import { makeTwitchClient, makeTwitchLive, thumbExists, TWITCH } from './twitch-live.mjs';
import { makeOgRenderer, makeOgRoute } from './wrapped-og.mjs';
import { makeHuntShareRoute, makeHuntData } from './hunt-share.mjs';
import * as nodeFs from 'node:fs';
import { b64u, makeChallenges, makePasskeyStore, verifyRegistration, verifyAuthentication, clientChallenge, canManagePasskeys, isAdminTag } from './webauthn.mjs';
import { charactersFromAccount, applyClaim, applyRelease, parseCookies, validKey, parseHiscoresLine, matchUpload,
  loginState, loginStateRead, loginNonces, loginNoncesAdd,
  sealSecret, openSecret, openRegistry, sealRegistry, applyRunCreate, applyRunJoin, applyRunLeave, applyRunEdit, publicRuns, applyHuntEdit, keepSiteHunt, mergeCollection, mergeRaid, makeStaleCache, loadExportFile, exportFileAt, saveExportFile, parseScoutLine, applyScout, applySettings, applyGuildFollow, queueDue, makeOauthFetch, makeBnet, relayFromEnv, watchdogVerdict, addonSummary, preferIPv4, relayCheck, relayRetry, makeLimiter, LOGIN_INFLIGHT, loginOrigin, loginReturn, blizzardWaitMin, cfStale, CF_EVERY_MS, CF_FRESH_MS, EXPORT_PLAN, exportHoursOf, exportTtl } from './lib.mjs';
import { onSlots } from './crawl-lib.mjs';
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync, unlinkSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer as createNetServer } from 'node:net';
import { makeSettingsStore, SETTINGS_PATH } from './settings-store.mjs';
import { makeUploadLine } from './upload.mjs';
import { makeClientRoute, makeClientStore } from './clients.mjs';
import { makeGithubFiles } from './github-files.mjs';
import { makeFlusher, makeUploadQueue } from './upload-queue.mjs';
import { CLIENT_DEFAULTS, clientConfig } from './client-config.mjs';
import { SessionMap, makeAccountChars, within, SESSION_DAYS, adminLoginSession } from './session-store.mjs';
import { heapInfo, memLimit, memSnapshot, makeExitLog, makeRssGuard, makeJobMem, RSS_GUARD_EVERY } from './mem-watch.mjs';
import { vapidKeys, sendPush, validSub, addSub, removeSub, runEvents, dueReminders } from './push.mjs';
import { makeAlertEngine, makeAdminPushStore, autopilotToAlerts, allowed, isQuiet, summaryFor, prefsView, parisHM, ALERT_TYPES, ADMIN_PAGES, PLAYER_PUSH_TYPES, normPlayerPrefs, playerPrefsView } from './admin-alerts.mjs';

// Secrets : variables d'environnement, ou à défaut un fichier server/.env privé (jamais versionné)
const ENV_FILE = fileURLToPath(new URL('./.env', import.meta.url));
if (existsSync(ENV_FILE)) {
  for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const env = k => { const v = process.env[k]; if (!v) throw new Error(`variable d'environnement manquante : ${k}`); return v; };
const CFG = {
  port: +(process.env.PORT || 3000),
  clientId: env('BNET_CLIENT_ID'), clientSecret: env('BNET_CLIENT_SECRET'),
  sessionSecret: env('SESSION_SECRET'),
  ghToken: env('GITHUB_TOKEN'), ghRepo: process.env.GITHUB_REPO || 'Raykuilu/dropamine-site',
  publicUrl: (process.env.PUBLIC_URL || 'https://api.dropamine.app').replace(/\/$/, ''),
  siteUrl: (process.env.SITE_URL || 'https://dropamine.app').replace(/\/$/, ''),
  // BattleTags administrateurs (outil Scout), séparés par des virgules : réglés sur le serveur, jamais dans le dépôt
  admins: new Set(String(process.env.ADMIN_TAGS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean)),
};
const isAdmin = s => !!s?.battletag && CFG.admins.has(String(s.battletag).toLowerCase());
// ---------------------------------------------------------------- clés d'accès (passkeys, WebAuthn) de l'admin — Admin 4.0 (30/11)
// Réservées aux comptes de ADMIN_TAGS ; enregistrement seulement depuis une session admin ouverte ; connexion = même session admin
// que Battle.net. RP ID = domaine de l'API (api.dropamine.app), origin = PUBLIC_URL. Clés publiques dans .state/passkeys.json.
const PASSKEY = (() => { const u = new URL(CFG.publicUrl); return { rpId: u.hostname, origin: u.origin, name: 'Dropamine admin', perMin: 10 }; })();
const REGIONS = ['eu', 'us', 'tw'];
const SESSION_HOURS = 12;

// ---------------------------------------------------------------- sessions
// 01/12 (bug de connexion du soir, validé par le user) : gardées sur disque (un redémarrage ne déconnecte plus personne) ;
// Battle.net : SESSION_DAYS (60 jours), prolongées à chaque visite ; comptes admin, lien et clé d'accès : SESSION_HOURS (12 h)
const sessions = new SessionMap(fileURLToPath(new URL('./.state/sessions.json', import.meta.url)));   // id → { exp, bnetId, battletag, characters: Map(key → perso), long?, loginAt }
const ACCOUNT_CHARS = makeAccountChars(fileURLToPath(new URL('./.state/account-chars.json', import.meta.url)));   // dernière liste de personnages par compte
const sign = v => createHmac('sha256', CFG.sessionSecret).update(v).digest('base64url');
const seal = v => `${v}.${sign(v)}`;
// Le registre est public : on n'y écrit jamais le numéro de compte Battle.net, seulement une empreinte
// (HMAC avec le secret du service), stable pour un même compte mais impossible à relier à lui.
const ownerOf = s => `bnet:${createHmac('sha256', CFG.sessionSecret).update('owner:' + s.bnetId).digest('base64url').slice(0, 16)}`;
function unseal(s) {
  const i = String(s ?? '').lastIndexOf('.'); if (i < 1) return null;
  const v = s.slice(0, i), a = Buffer.from(s.slice(i + 1)), b = Buffer.from(sign(v));
  return a.length === b.length && timingSafeEqual(a, b) ? v : null;
}
setInterval(() => sessions.prune(), 10 * 60e3).unref();
const cookie = (name, value, maxAge) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
function session(req) {
  const id = unseal(parseCookies(req.headers.cookie).dsid);
  const s = id && sessions.get(id);
  return s && s.exp > Date.now() ? s : null;
}

// ---------------------------------------------------------------- petites protections
// limite de débit par adresse : trois compteurs (fréquent, admin, normal), code de l'admin non compté (ratelimit.mjs)
const LIMITER = createLimiter();
// 02/12 : lignes « me-401 » du journal, 30 par heure au plus
const me401 = { h: 0, n: 0, ok() { const h = Math.floor(Date.now() / 36e5); if (h !== this.h) { this.h = h; this.n = 0; } return ++this.n <= 30; } };
// 02/12 (connexion sur téléphone) : famille d'appareil (jamais l'adresse ni le navigateur exact) et dernier retour Battle.net réussi
// par famille, pour noter « cookie absent après connexion » dans les 5 min qui suivent
const deviceOf = ua => (/Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : 'ordinateur') + (/; wv\)/.test(ua) ? ' (webview)' : '');
const deviceFamily = ua => (/Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : 'ordinateur');
const LOGIN_OK_AT = new Map(), ME401_AFTER_MS = 5 * 60e3;
// 02/12 (diagnostic téléphone) : /me et /health venant d'un téléphone : statut, durée, taille de l'en-tête Cookie et famille
// d'adresse (IPv4 / IPv6, jamais l'adresse) ; 30 lignes par heure au plus, ni BattleTag ni adresse
const reqDiag = { h: 0, n: 0, ok() { const h = Math.floor(Date.now() / 36e5); if (h !== this.h) { this.h = h; this.n = 0; } return ++this.n <= 30; } };
const ipFamily = ip => (!ip || ip === '?' ? '?' : /^(::ffff:)?\d+\.\d+\.\d+\.\d+$/.test(ip) ? 'IPv4' : ip.includes(':') ? 'IPv6' : '?');
setInterval(() => LIMITER.clear(), 10 * 60e3).unref();

// ---------------------------------------------------------------- Battle.net
// Une seule adresse OAuth (oauth.battle.net), sans repli : voir lib.makeOauthFetch. Le serveur se nomme (User-Agent) auprès de Blizzard.
const BNET_UA = 'Dropamine/1.0 (+https://dropamine.app)';
// relais (29/11, décision du user) : RELAY_URL / RELAY_KEY dans server/.env + réglage admin relay = 1 → tous les appels Blizzard
// (jeton, userinfo, personnages du compte) sortent par le relais ; sinon en direct. Aucun repli : voir lib.makeBnet.
const RELAY = relayFromEnv();
preferIPv4();   // 29/11 : appels au relais en IPv4 (l'IPv6 du conteneur est inconnue du relais : 404 « not found », arrêt net)
const bnet = makeBnet(RELAY);
async function syncRelay() {
  try { const s = await readRaw('data/settings.json', {}); const was = bnet.via; bnet.setOn(s?.relay === 1); if (s?.relay !== 1 && bnet.configured) console.warn(`Battle.net (connexion) : réglage relay = ${s?.relay === undefined ? 'absent' : JSON.stringify(s.relay)} → appels en direct alors que le relais est configuré`); if (bnet.via !== was) console.warn(`Battle.net (connexion) : appels ${bnet.via === 'relay' ? `par le relais (${bnet.host})` : bnet.via === 'missing' ? 'coupés : relais activé mais non configuré' : 'en direct'}`); }
  catch (err) { console.warn('réglage relais :', err.message); }
}
// 29/11 : connexions au plus LOGIN_INFLIGHT (2) appels en vol, tous comptes confondus ; relais plein : nouvel essai court
const LOGIN_LIMIT = makeLimiter(LOGIN_INFLIGHT);
const oauthFetchRaw = makeOauthFetch({ ua: BNET_UA, bnet, limiter: LOGIN_LIMIT });
// 30/11 : chaque appel Blizzard du fil principal est compté par le relevé (appels manuels) et passe sous sa garde dure
// (30 000 / h tout compris) : au-delà, il attend 15 s au plus, puis « Blizzard momentanément injoignable ».
async function bnetGate() {
  if (!crawl) return;
  const r = await crawl.call('manualCall', 1).catch(() => ({ ok: true }));
  if (!r?.ok) throw Object.assign(new Error(`Battle.net : garde-fou (${r?.why ?? 'heure'})`), { bnetDown: true });
}
const oauthFetch = async (path, init) => { await bnetGate(); return oauthFetchRaw(path, init); };
async function bnetToken(code) {
  const res = await oauthFetch('/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${CFG.clientId}:${CFG.clientSecret}`).toString('base64') },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: `${CFG.publicUrl}/auth/callback` }),
  });
  if (!res.ok) throw new Error(`échange du code refusé (${res.status})`);
  return (await res.json()).access_token;
}
async function bnetUser(tok) {
  const res = await oauthFetch('/userinfo', { headers: { Authorization: `Bearer ${tok}` } });
  return res.ok ? res.json() : null;
}
async function bnetJson(region, path, tok, info = null) {
  await bnetGate();
  const { res, verdict } = await LOGIN_LIMIT.run(() => relayRetry(() => fetch(bnet.url(region, path), { headers: bnet.headers({ Authorization: `Bearer ${tok}`, 'User-Agent': BNET_UA }), signal: AbortSignal.timeout(15e3) }), bnet));
  const rr = verdict;   // réponse propre au relais (relais encore plein après 2 essais compris)   // refus du relais lui-même : comme une passerelle bloquée, sans repli vers le direct (502 / 504 : erreur ci-dessous)
  if ((res.status === 403 || rr) && info) info.blocked = true;
  if (res.status === 404 || res.status === 403 || rr) return null;     // pas de personnage dans cette région (ou passerelle bloquée)
  if (!res.ok) throw new Error(`${path.split('?')[0]} → ${res.status}`);
  return res.json();
}
// info.blocked : la passerelle d'API refuse le serveur (403) : la connexion aboutit, mais sans la liste des personnages
async function accountCharacters(tok, info = {}) {
  const all = [];
  await Promise.all(REGIONS.map(async r => {
    const j = await bnetJson(r, `/profile/user/wow?namespace=profile-forever-${r}&locale=en_US`, tok, info).catch(() => null);
    if (j) all.push(...charactersFromAccount(j, r));
  }));
  return all;
}

// ---------------------------------------------------------------- GitHub (registre + historique)
// 01/12 : 20 s au plus par appel GitHub (avant : aucun délai, une requête bloquée pouvait attendre des minutes)
const gh = (path, init = {}) => fetch(`https://api.github.com/repos/${CFG.ghRepo}${path}`, {
  signal: AbortSignal.timeout(20e3), ...init, headers: { Authorization: `Bearer ${CFG.ghToken}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'dropamine-api', ...(init.headers || {}) },
});
// données sensibles gardées dans le dépôt public : chiffrées avec une clé tirée du secret du serveur (jamais dans le dépôt)
const DATA_KEY = createHash('sha256').update('dropamine-data:' + CFG.sessionSecret).digest();
const { readFile, updateFile } = makeGithubFiles({ gh, dataKey: DATA_KEY });   // github-files.mjs (commun avec le fil uploads-worker.mjs)
// registre lu à chaque appel de /me : gardé 3 min en mémoire (une lecture GitHub lente ne ralentit plus la connexion),
// oublié dès qu'on l'écrit ; une lecture en cours est partagée
// 01/12 : GitHub lent ou en panne → /me répond en 2,5 s au plus avec le dernier registre lu (lib.makeStaleCache)
const REG_FILE = fileURLToPath(new URL('./.state/registry-cache.json', import.meta.url));   // dernier registre lu, pour les redémarrages (jamais versionné)
const REG = makeStaleCache(() => readFile('data/registry.json').then(({ data, sha }) => ({ registry: data, sha })), { ttl: 180e3, wait: 2500,
  initial: (() => { try { return { registry: JSON.parse(readFileSync(REG_FILE, 'utf8')), sha: null }; } catch { return null; } })(),
  onLoad: v => { try { writeFileSync(REG_FILE + '.tmp', JSON.stringify(v.registry), { mode: 0o600 }); renameSync(REG_FILE + '.tmp', REG_FILE); } catch { /* disque */ } } });
const readRegistry = () => REG.get();
// 02/12 (page Raids) : uploads.json (kills et butin déclarés) gardé 60 s ; GitHub lent → la dernière version lue
const UPL = makeStaleCache(() => readFile('data/uploads.json', {}).then(({ data }) => data), { ttl: 60e3, wait: 3000 });
async function deleteHistory(key) {
  const [region, slug] = key.split('/');
  const path = `/contents/data/history/${region}/${encodeURIComponent(slug)}.json`;
  const res = await gh(`${path}?ref=main`); if (!res.ok) return;
  const { sha } = await res.json();
  await gh(path, { method: 'DELETE', body: JSON.stringify({ message: `Hiscores: remove history of ${key}`, sha, branch: 'main' }) });
}
const refreshSite = () => gh('/actions/workflows/update.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) }).catch(() => {});
// vidage automatique de la file : toutes les 10 min on regarde s'il faut relancer (une fois par heure au plus, voir queueDue)
const ghRaw = async (path, fallback) => {
  const res = await gh(`/contents/${path}?ref=main`, { headers: { Accept: 'application/vnd.github.raw+json' } });
  if (res.status === 404) return fallback;
  if (!res.ok) throw new Error(`lecture de ${path} (${res.status})`);
  return res.json();
};
// 30/11 (décision du user) : réglages de l'admin sur le serveur (.state/settings.json), plus de commit GitHub ni de run ;
// data/settings.json sur GitHub n'est lu qu'une fois, au premier démarrage (voir settings-store.mjs)
const SETTINGS = makeSettingsStore(fileURLToPath(new URL('./.state/settings.json', import.meta.url)), { bootstrap: () => ghRaw(SETTINGS_PATH, {}) });
const readRaw = (path, fallback) => (path === SETTINGS_PATH ? SETTINGS.get() : ghRaw(path, fallback));
async function autoRun() {
  try {
    const runs = await gh('/actions/workflows/update.yml/runs?per_page=1').then(r => r.ok ? r.json() : null);
    const r = runs?.workflow_runs?.[0];
    const lastRun = r ? { at: Date.parse(r.created_at), done: r.status === 'completed' } : null;
    if (lastRun && !lastRun.done) return;
    const [queue, settings] = await Promise.all([readRaw('data/queue.json', {}), readRaw('data/settings.json', {})]);
    if (!queueDue(queue, settings, lastRun)) return;
    console.log(new Date().toISOString(), `file : ${Object.keys(queue.players ?? {}).length} en attente, mise à jour lancée`);
    await refreshSite();
  } catch (err) { console.warn('vidage de la file :', err.message); }
}
setInterval(autoRun, 10 * 60e3).unref();
syncRelay(); setInterval(syncRelay, 10 * 60e3).unref();
setTimeout(async () => {
  try {
    const raw = await gh('/contents/data/registry.json?ref=main', { headers: { Accept: 'application/vnd.github.raw+json' } }).then(r => r.ok ? r.json() : null);
    if (raw && Object.values(raw.owners ?? {}).some(v => String(v).startsWith('bnet:')))
      await updateRegistry(r => ({ registry: r, changed: true }), 'Hiscores: encrypt account links');
    const runs = await gh('/contents/data/runs.json?ref=main', { headers: { Accept: 'application/vnd.github.raw+json' } }).then(r => r.ok ? r.json() : null);
    if (runs && !runs.enc) { await runsLoad(); await updateFile('data/runs.json', { runs: [] }, () => ({ registry: RUNS, changed: true }), 'Runs: encrypted backup'); }
  } catch (err) { console.warn('chiffrement du registre :', err.message); }
}, 20e3).unref();
const updateRegistry = async (fn, message) => { try { return await updateFile('data/registry.json', undefined, fn, message); } finally { REG.clear(); } };
const updateUploads = (fn, message) => updateFile('data/uploads.json', {}, fn, message);
// ---------------------------------------------------------------- runs : en mémoire, sauvegardés sur le disque du serveur
// Beaucoup d'inscriptions possibles : pas un commit GitHub par clic. La mémoire fait foi, chaque changement est écrit
// sur disque (fichier temporaire puis renommage), les écritures passent une par une (file), et une copie de secours
// part sur GitHub (data/runs.json) au plus toutes les 15 minutes s'il y a eu du changement.
const STATE_DIR = fileURLToPath(new URL('./.state/', import.meta.url));
// 16/12 (CHEF) : statistiques Cloudflare pour /admin/cloudflare, si CF_API_TOKEN et CF_ZONE_ID sont dans server/.env (lu plus haut) ;
// sinon la carte affiche « non relié ». La clé n'est jamais journalisée ni renvoyée (cf-analytics.mjs).
const CF_STATS = makeCfAnalytics();
// 08/12 (CHEF) : course aux raids d'après Warcraft Logs, seulement si WCL_CLIENT_ID et WCL_CLIENT_SECRET sont dans server/.env.
// Résultats calculés seuls dans .state/wcl-raids.json ; une passe toutes les 12 min, 1 min après le démarrage.
const WCL_FILE = STATE_DIR + 'wcl-raids.json';
// 09/12 (ouverture des raids) : boss ajoutés à chaud dans .state/raid-bosses.json (voir raids.mjs, tableManual), sans redémarrage
const RAID_BOSSES = makeBossFile(STATE_DIR + 'raid-bosses.json', { stat: p => nodeFs.statSync(p), read: p => readFileSync(p, 'utf8') });
const raidTable = () => tableManual(RAIDS, RAID_BOSSES.get());
const WCL_GLOGS_FILE = STATE_DIR + 'guild-logs.json';
const WCLT = process.env.WCL_CLIENT_ID && process.env.WCL_CLIENT_SECRET ? makeWclTracker({
  client: makeWclClient({ clientId: process.env.WCL_CLIENT_ID, clientSecret: process.env.WCL_CLIENT_SECRET }),
  load: () => existsSync(WCL_FILE) ? JSON.parse(readFileSync(WCL_FILE, 'utf8')) : null,
  save: st => { try { writeFileSync(WCL_FILE + '.tmp', JSON.stringify(st)); renameSync(WCL_FILE + '.tmp', WCL_FILE); } catch (err) { console.warn('Warcraft Logs (disque) :', err.message); } },
  log: (m, level) => (level === 'warn' ? console.warn(m) : console.log(m)),
  // 16/12 matin (CHEF) : part réservée au DPS tant qu'il a à lire ; journal des guildes dans son propre fichier (10 min au plus, et à l'arrêt)
  share: () => WCL.MAX_SHARE - (WCLD?.wants() ? WCLD.reserve() : 0),
  // 16/12 (user : « reprends tous les rapports wcl », CHEF) : liste d'attente lue seulement sur réglage wclBacklog = 1 et DPS sans travail
  backlogOn: () => SETTINGS.get()?.wclBacklog === 1, dpsIdle: () => !WCLD?.wants(),   // 16/12 : 20 % tant qu'Hyjal n'est pas complet, puis 8 %
  loadGlogs: () => { try { return existsSync(WCL_GLOGS_FILE) ? JSON.parse(readFileSync(WCL_GLOGS_FILE, 'utf8')) : null; } catch { return null; } },
  saveGlogs: v => { writeFileSync(WCL_GLOGS_FILE + '.tmp', JSON.stringify(v)); renameSync(WCL_GLOGS_FILE + '.tmp', WCL_GLOGS_FILE); },
}) : null;
// 08/12 (CHEF, page Raids) : lives Twitch de WoW Forever ; API Helix si TWITCH_CLIENT_ID et TWITCH_CLIENT_SECRET sont dans server/.env,
// sinon logins du réglage twitchLogins (sans état en direct). Seul le format public est gardé (.state/twitch-live.json).
const LIVE_FILE = STATE_DIR + 'twitch-live.json';
// 09/12 (page guilde) : lien streamer → personnage → guilde, automatique et confirmé par l'armurerie (streamers.mjs) ; cas douteux pour l'admin.
// Base du relevé seulement (charsBrief, clé primaire) ; Blizzard n'est appelé que sur choix de l'admin (lookup) ou relecture d'un lien (refresh, file p1).
const STREAMERS_FILE = STATE_DIR + 'streamers.json';
const readOrCrawl = (fn, ...args) => (reader ? reader.call(fn, ...args) : crawlCall(fn, ...args));
const STREAMERS = makeStreamers({
  // 09/12 (gels « api:charsByNames » du fil du relevé) : ces trois lectures passent par le fil de lecture (relevé en secours s'il est arrêté) ;
  // lookup, lookupWhy et refresh restent dans le relevé (ils écrivent)
  // 10/12 : personnages par prénom seul (racines du login), par la recherche du site puis leur état (clé primaire) ; 40 prénoms au plus par passage
  byFirst: async names => { const keys = []; for (const n of names) for (const r of (await readOrCrawl('search', n, 20)) ?? []) keys.push(r.key); return keys.length ? readOrCrawl('charsBrief', keys) : []; },
  byNames: pairs => readOrCrawl('charsByNames', pairs), roster: names => readOrCrawl('guildRoster', names),
  brief: keys => readOrCrawl('charsBrief', keys), lookup: (r, name) => crawlCall('lookup', r, name), lookupWhy: (r, name) => crawlCall('lookupWhy', r, name), refresh: k => crawlCall('refresh', k, 'streamers'),
  legacy: async () => (await SETTINGS.get())?.twitchGuilds ?? {},
  // .state/streamers-inbox.jsonl : actions déposées par la console (CHEF), lues puis supprimées au passage Twitch suivant (4 min)
  inbox: async () => { const f = STATE_DIR + 'streamers-inbox.jsonl'; if (!existsSync(f)) return []; const t = readFileSync(f, 'utf8'); unlinkSync(f); return t.split(String.fromCharCode(10)).map(x => x.trim()).filter(Boolean); },
  load: () => existsSync(STREAMERS_FILE) ? JSON.parse(readFileSync(STREAMERS_FILE, 'utf8')) : null,
  save: st => { writeFileSync(STREAMERS_FILE + '.tmp', JSON.stringify(st)); renameSync(STREAMERS_FILE + '.tmp', STREAMERS_FILE); },
  log: (m, level) => (level === 'warn' ? console.warn(m) : console.log(m)),
});
const LIVE = makeTwitchLive({
  watch: () => STREAMERS.watched(), onPass: x => STREAMERS.pass(x), probe: thumbExists,
  client: process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET ? makeTwitchClient({ clientId: process.env.TWITCH_CLIENT_ID, clientSecret: process.env.TWITCH_CLIENT_SECRET }) : null,
  settings: () => SETTINGS.get(),
  load: () => existsSync(LIVE_FILE) ? JSON.parse(readFileSync(LIVE_FILE, 'utf8')) : null,
  save: st => { try { writeFileSync(LIVE_FILE + '.tmp', JSON.stringify(st)); renameSync(LIVE_FILE + '.tmp', LIVE_FILE); } catch (err) { console.warn('Twitch (disque) :', err.message); } },
  log: (m, level) => (level === 'warn' ? console.warn(m) : console.log(m)),
});
setTimeout(() => { LIVE.run(); setInterval(() => LIVE.run(), TWITCH.EVERY_MS).unref(); }, TWITCH.FIRST_MS).unref();
// 16/12 : la mesure unique du prix (WCLM, plus bas) part juste APRÈS chaque passe du suivi, tant qu'elle n'a pas abouti (prix non gonflés par le suivi)
// 16/12 nuit (CHEF, DEV PERF) : puis le lecteur DPS (WCLD), dans la même chaîne, seulement une fois la mesure faite et la file du suivi vide
// 16/12 (EADDRINUSE au redémarrage de 03:30) : pas de passe WCL tant que le port n'est pas à nous (un 2e processus ne dépense rien)
let LISTENING = false;
const wclPass = () => !LISTENING ? Promise.resolve() : WCLT.run().catch(() => {}).then(() => (WCLM && !WCLM.result()?.done ? WCLM.run() : null)).catch(() => {})
  .then(() => (WCLD ? WCLD.run() : null)).catch(() => {});   // 16/12 matin (CHEF) : la mesure WM n'est plus un préalable du DPS
if (WCLT) setTimeout(() => { wclPass(); setInterval(wclPass, WCL.EVERY_MS).unref(); }, WCL.FIRST_MS).unref();
// 16/12 (CHEF, go du user « page DPS ») : mesure UNIQUE du prix des requêtes WCL (quelques points), juste après une passe du suivi,
// sautée si une passe tourne, reprise à la passe suivante tant qu'elle n'a pas abouti ; réglage wclMeasure = 0 → jamais. Prix seul dans /hs/raids.
const WCL_MEASURE_FILE = STATE_DIR + 'wcl-measure.json';
const WCLM = WCLT ? makeWclMeasure({
  client: makeWclClient({ clientId: process.env.WCL_CLIENT_ID, clientSecret: process.env.WCL_CLIENT_SECRET }),
  zone: () => WCLT.info().zones.find(z => z.raid === 'hyjal')?.zone ?? null,
  kills: () => ['eu', 'us'].flatMap(r => WCLT.killsFor(r)),
  busy: () => WCLT.info().running === true,
  load: () => { try { return existsSync(WCL_MEASURE_FILE) ? JSON.parse(readFileSync(WCL_MEASURE_FILE, 'utf8')) : null; } catch { return null; } },
  save: v => { writeFileSync(WCL_MEASURE_FILE + '.tmp', JSON.stringify(v)); renameSync(WCL_MEASURE_FILE + '.tmp', WCL_MEASURE_FILE); },
  settings: () => SETTINGS.get(),
  log: m => console.log(m),
}) : null;
// 16/12 (CHEF, go du user « page DPS ») : classement DPS / Heal / Tank par spé des 3 raids (wcl-dps.mjs), chiffres seulement, dans /hs/dps.
// 16/12 nuit : lancé par wclPass après le suivi (file vide), arrêt à 70 % du quota, seuls les boss avec de nouveaux kills ; réglage wclDps = 0 → arrêté.
const WCL_DPS_FILE = STATE_DIR + 'wcl-dps.json', WCL_DPS_HIST_FILE = STATE_DIR + 'wcl-dps-history.json';
// 16/12 (CHEF, page DPS en ligne) : ?raid= ou ?zone= (nom du raid ou id de zone WCL) ; Hyjal par défaut
const dpsRaid = q => { const v = String(q.get('raid') ?? q.get('zone') ?? ''); if (WCL_DPS.RAIDS.includes(v)) return v; const z = WCLT?.info().zones.find(x => String(x.zone) === v); return z && WCL_DPS.RAIDS.includes(z.raid) ? z.raid : WCL_DPS.RAIDS[0]; };
const WCLD = WCLT ? makeWclDps({
  client: makeWclClient({ clientId: process.env.WCL_CLIENT_ID, clientSecret: process.env.WCL_CLIENT_SECRET }),
  zones: () => Object.fromEntries(WCLT.info().zones.map(z => [z.raid, z.zone])),
  kills: () => ['eu', 'us'].flatMap(r => WCLT.killsFor(r)),
  busy: () => WCLT.info().running === true,
  queued: () => WCLT.info().todo > 0,
  load: () => { try { return existsSync(WCL_DPS_FILE) ? JSON.parse(readFileSync(WCL_DPS_FILE, 'utf8')) : null; } catch { return null; } },
  save: v => { writeFileSync(WCL_DPS_FILE + '.tmp', JSON.stringify(v)); renameSync(WCL_DPS_FILE + '.tmp', WCL_DPS_FILE); },
  // 16/12 (CHEF, DEV PERF) : historique dans .state/wcl-dps-history.json, écrit une fois par jour et à l'arrêt
  loadHist: () => { try { return existsSync(WCL_DPS_HIST_FILE) ? JSON.parse(readFileSync(WCL_DPS_HIST_FILE, 'utf8')) : null; } catch { return null; } },
  saveHist: v => { writeFileSync(WCL_DPS_HIST_FILE + '.tmp', JSON.stringify(v)); renameSync(WCL_DPS_HIST_FILE + '.tmp', WCL_DPS_HIST_FILE); },
  settings: () => SETTINGS.get(),
  log: (m, level) => (level === 'warn' ? console.warn(m) : console.log(m)),
}) : null;
// 16/12 (CHEF, page DPS, étape 3) : veilleur des notes de patch Forever (forum, sujets du staff) → propositions « à valider » (admin)
const PATCH_FILE = STATE_DIR + 'patch-watch.json';
const PATCHW = makePatchWatch({
  load: () => { try { return existsSync(PATCH_FILE) ? JSON.parse(readFileSync(PATCH_FILE, 'utf8')) : null; } catch { return null; } },
  save: v => { writeFileSync(PATCH_FILE + '.tmp', JSON.stringify(v)); renameSync(PATCH_FILE + '.tmp', PATCH_FILE); },
  log: (m, level) => (level === 'warn' ? console.warn(m) : console.log(m)),
});
setTimeout(() => { const go = () => PATCHW.run().catch(() => {}); go(); setInterval(go, PATCH_WATCH.EVERY_MS).unref(); }, 240e3).unref();
const wclMeasureView = () => { const m = WCLM?.result(); return m ? { at: m.at, done: m.done, error: m.error, cost: m.cost ?? null } : null; };   // public : le prix seul (CHEF)
// journal des erreurs (Admin v3) : .state/errors.jsonl, 30 jours ; plantages notés sans changer le comportement de Node
// 16/12 (CHEF) : refus 429 des robots d'aperçu sur les pages partagées, par jour UTC (7 jours, en mémoire), dans /admin/health
// 16/12 (CHEF, « admin avec le moins d'erreurs possible ») : ce qui n'est pas une erreur est compté ici (par jour UTC, 7 jours, en mémoire),
// visible dans /admin/health → info : délai isolé du fil de lecture, messages de démarrage
const INFO = {};
function noteInfo(k) { const d = new Date().toISOString().slice(0, 10); (INFO[d] ??= {})[k] = (INFO[d][k] ?? 0) + 1;
  for (const x of Object.keys(INFO)) if (x < new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10)) delete INFO[x]; }
// délais du fil de lecture : une erreur seulement s'il y en a READ_TIMEOUT_BURST en 10 min (vraie panne), un délai isolé = info
const READ_TIMEOUT_BURST = 3, readTimeouts = [];
const ROBOTS429 = {}, BOT_UA = /bot\b|crawl|spider|slurp|preview|facebookexternalhit|discord|whatsapp|telegram/i;   // bot\b : pas les téléphones CUBOT_… (DEV PERF)
const ERRORS = createErrorLog({ dir: STATE_DIR, root: fileURLToPath(new URL('../', import.meta.url)) });
// 03/12 (revue de sécurité) : choix de l'entrée de X-Forwarded-For fait sur le trafic réel (ratelimit.mjs) : noté au journal, sans adresse
// 10/12 (audit) : le mode repart de « first » à chaque démarrage ; n'est noté au journal (alerte admin) que s'il diffère du dernier mode gardé sur le disque
const IPMODE_FILE = STATE_DIR + 'client-ip-mode.txt';
setClientIpHook(m => { const msg = `adresse du client : mode « ${m.mode} » (avant « ${m.was} ») ; ${m.multi} requêtes sur ${m.n} avec plusieurs entrées publiques`; console.warn(msg); let prev = null; try { prev = readFileSync(IPMODE_FILE, 'utf8').trim(); } catch { /* premier démarrage */ } if (prev !== m.mode) { ERRORS.record('warn', 'http', msg); try { writeFileSync(IPMODE_FILE, m.mode); } catch { /* disque */ } } });
process.on('uncaughtExceptionMonitor', (err, origin) => ERRORS.record('fatal', 'process', err, { origin }));
// 30/11 : journal des arrêts et de la mémoire (.state/exits.jsonl, .state/mem.json) — raison et mémoire au moment de l'arrêt
let PHOTO = null;   // 14/12 : dernière photo du carnet de Noël (stats-worker.mjs), dans /hs/status ; null après un redémarrage jusqu'à la suivante
const STATS_SLOW = [];   // 09/12 : 20 derniers travaux du fil des statistiques au-delà de 2 s (stats-worker.mjs, timed), dans /hs/status
const EXPORT_PHASES = [];   // 11/12 (P1) : temps par phase des 6 derniers exports (crawl.mjs buildExportGz), dans /hs/status export.phases
const EXITS = makeExitLog(STATE_DIR), MEM_LIMIT = memLimit(), MEM = { stats: null, reader: null, crawl: null };
// 16/12 (E3, CHEF + DEV PERF : 60 EADDRINUSE en 4 min à 03:56, chacun ouvrait crawl.db en écriture) : le port d'abord. Port pris →
// noté (exits.jsonl) puis sortie, AVANT toute base SQLite (relevé, file de l'appli, Noël) et toute sauvegarde (sessions, audit)
await new Promise(resolve => {
  const probe = createNetServer();
  probe.once('error', err => {
    if (err.code !== 'EADDRINUSE') { resolve(); return; }   // autre erreur : le vrai listen la dira
    console.error(`port ${CFG.port} déjà pris : une autre instance tourne, arrêt sans ouvrir la base (pid ${process.pid})`);
    try { EXITS.record('port occupé', { port: CFG.port }); } catch { /* disque */ }
    process.exit(1);
  });
  probe.listen(CFG.port, () => probe.close(() => resolve()));
});
const memNow = () => ({ ...memSnapshot({ heaps: { main: heapInfo(), crawl: MEM.crawl, stats: MEM.stats, reader: MEM.reader }, limit: MEM_LIMIT }), guard: RSS_GUARD?.info() ?? null });
// 30/11 (nuit) : garde-fou rss (mem-watch.makeRssGuard) : fil des statistiques arrêté au-delà de 1 400 Mo, noté dans exits.jsonl et status.mem.guard
let STATS_TRIPPED = false;
const RSS_GUARD = makeRssGuard({ active: () => !!statsW, stop: () => { STATS_TRIPPED = true; JOB_MEM.killed(); statsW?.terminate(); }, onTrip: t => { EXITS.record('garde mémoire', { thread: 'statistiques', ...t, mem: memSnapshot({ limit: MEM_LIMIT }) }); console.warn(`garde mémoire : rss ${t.rss} Mo > ${t.limit} Mo, fil des statistiques arrêté (relance dans 15 min)`); } });
const JOB_MEM = makeJobMem();   // 15/12 : pic de rss par tâche du fil des statistiques (/hs/status statsMem)
setInterval(() => { JOB_MEM.sample(Math.round(process.memoryUsage.rss() / 2 ** 20)); RSS_GUARD.tick(); }, RSS_GUARD_EVERY).unref();
process.on('uncaughtExceptionMonitor', (err, origin) => EXITS.record('exception', { origin, message: String(err?.message ?? err).slice(0, 300), mem: memNow() }));
// promesse rejetée sans gestion : notée, puis même comportement que Node par défaut (arrêt), pour ne rien masquer
process.on('unhandledRejection', err => { EXITS.record('promesse rejetée', { message: String(err?.message ?? err).slice(0, 300), mem: memNow() }); throw err; });
// 02/12 : journal (enregistré toutes les 10 min) et sessions (5 s) écrits AVANT de quitter : ce gestionnaire passait avant celui
// d'analytics.mjs et les dernières minutes du journal étaient perdues à chaque redémarrage
// 16/12 (CHEF, EADDRINUSE en boucle à 03:30 et 03:56, quota WCL qui monte seul) : arrêt garanti et daté. Sur un signal : plus aucune passe WCL,
// sauvegardes, journal avec l'heure, sortie immédiate (filet : 4 s). Processus orphelin (parent npm disparu sans nous transmettre le signal,
// soupçon du « processus fantôme ») : 16/12 (DEV PERF) seulement NOTÉ au journal, une fois, jamais d'arrêt (un lanceur qui se détache
// changerait aussi le ppid) — preuve d'abord, décision ensuite.
let STOPPING = false;
function shutdown(why, code) {
  if (STOPPING) return; STOPPING = true; LISTENING = false;
  console.log(`arrêt du serveur (${why}) à ${new Date().toISOString()}, pid ${process.pid}`);
  setTimeout(() => process.exit(code), 4e3).unref();
  try { EXITS.record(why, { mem: memNow() }); } catch { /* disque */ }
  try { AUDIT.save(); } catch { /* disque */ } try { sessions.save(); } catch { /* disque */ }
  try { WCLT?.flushGlogs(true); } catch { /* disque */ }
  try { WCLD?.flushHist(true); } catch { /* disque */ }
  process.exit(code);
}
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => shutdown('signal ' + sig, 128 + ({ SIGHUP: 1, SIGINT: 2, SIGTERM: 15 })[sig]));
const PPID0 = process.ppid;
let orphanSeen = false;
console.log(`serveur : pid ${process.pid}, parent ${PPID0}`);
setInterval(() => { if (!orphanSeen && process.ppid !== PPID0) { orphanSeen = true; console.log(`parent disparu à ${new Date().toISOString()} : pid ${process.pid}, parent ${PPID0} → ${process.ppid} (aucun arrêt)`); try { EXITS.record('parent disparu', { mem: memNow() }); } catch { /* disque */ } } }, 5e3).unref();
process.on('exit', code => EXITS.record('arrêt du processus', { code, mem: EXITS.last() }));
setInterval(() => EXITS.sample(memNow()), 60e3).unref();
const STARTED_AT = new Date().toISOString();
const COMMIT = (() => { try {
  const root = fileURLToPath(new URL('../.git/', import.meta.url)), head = readFileSync(root + 'HEAD', 'utf8').trim();
  if (!head.startsWith('ref:')) return head.slice(0, 8);
  const ref = head.slice(5).trim();
  try { return readFileSync(root + ref, 'utf8').trim().slice(0, 8); }
  catch { const line = readFileSync(root + 'packed-refs', 'utf8').split('\n').find(l => l.endsWith(' ' + ref)); return line ? line.slice(0, 8) : null; }
} catch { return null; } })();
// mesure d'audience maison (sans cookie ni IP) et journal des actions des comptes (30 jours), pour la page admin
const AUDIT = createAnalytics(STATE_DIR);
// 15/12 (nuit, centre de contrôle, admin-live.mjs) : journal unifié, séries 24 h, visiteurs en direct (adresses hachées, sel du processus)
const EVENTS = makeEvents(), LIVE_SERIES = makeSeries({ file: STATE_DIR + 'admin-series.json' });
const VISIT_SALT = randomBytes(16), VISITORS = makeVisitors({ hash: ip => createHmac('sha256', VISIT_SALT).update(ip).digest('base64url').slice(0, 16) });
{ const log = AUDIT.log.bind(AUDIT);   // action admin : chemin seulement (jamais le corps de la requête)
  AUDIT.log = (type, who, detail = null) => { if (AUDIT_EVENTS[type]) EVENTS.push(type, AUDIT_EVENTS[type], `${String(who ?? '').trim()} ${type === 'admin' ? String(detail ?? '').split(' ')[0] : type === 'login' || type === 'login-fail' ? '' : String(detail ?? '').slice(0, 60)}`.trim()); return log(type, who, detail); }; }
{ const rec = ERRORS.record.bind(ERRORS);
  ERRORS.record = (level, source, msg, ...r) => { if (level === 'warn' || level === 'error' || level === 'fatal') EVENTS.push('erreur', level === 'warn' ? 'warn' : 'crit', `${source} : ${String(msg ?? '').slice(0, 120)}`); return rec(level, source, msg, ...r); }; }
const PASSKEYS = makePasskeyStore(STATE_DIR + 'passkeys.json');
const PK_CHALLENGES = makeChallenges({ ttl: 120e3 });
const PK_TRIES = new Map();   // adresse → dates des essais (10 par minute au plus)
function passkeyLimited(ip) {
  const now = Date.now(), list = (PK_TRIES.get(ip) ?? []).filter(t => now - t < 60e3);
  if (list.length >= PASSKEY.perMin) { PK_TRIES.set(ip, list); return true; }
  list.push(now); PK_TRIES.set(ip, list); if (PK_TRIES.size > 2000) PK_TRIES.delete(PK_TRIES.keys().next().value); return false;
}
const ipOf = req => clientIp(req);
const RUNS_FILE = STATE_DIR + 'runs.json';
let RUNS = null, runsDirty = false, runsQueue = Promise.resolve();
async function runsLoad() {
  if (RUNS) return RUNS;
  try { RUNS = JSON.parse(readFileSync(RUNS_FILE, 'utf8')); }
  catch { RUNS = (await readFile('data/runs.json', { runs: [] }).catch(() => ({ data: { runs: [] } }))).data; }   // premier démarrage : reprise de la copie GitHub
  return RUNS;
}
let runsPub = null;
function runsPublic() {
  const slot = Math.floor(Date.now() / 900e3);
  if (!runsPub || runsPub.slot !== slot) {
    const text = JSON.stringify({ runs: publicRuns(RUNS ?? { runs: [] }) });
    runsPub = { slot, text, gz: gzipSync(text), etag: '"' + createHmac('sha1', 'runs').update(text).digest('base64url').slice(0, 16) + '"' };
  }
  return runsPub;
}
function sendRuns(req, res) {
  const p = runsPublic(), h = { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', ETag: p.etag };
  if (req.headers['if-none-match'] === p.etag) { res.writeHead(304, h); return res.end(); }
  if (/gzip/.test(String(req.headers['accept-encoding'] || ''))) { res.writeHead(200, { ...h, 'Content-Encoding': 'gzip' }); return res.end(p.gz); }
  res.writeHead(200, h); res.end(p.text);
}
function runsSave() {
  runsPub = null;
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(RUNS_FILE + '.tmp', JSON.stringify(RUNS));
  renameSync(RUNS_FILE + '.tmp', RUNS_FILE);
  runsDirty = true;
}
// une modification à la fois ; fn(données) → { registry, changed, … } ou { error }
const updateRuns = fn => (runsQueue = runsQueue.then(async () => {
  const cur = await runsLoad(), r = fn(cur);
  if (!r.error && r.changed) { RUNS = r.registry; runsSave(); }
  return r;
}).catch(err => { console.error('runs :', err.message); return { error: 'x' }; }));
setInterval(async () => {
  if (!runsDirty || !RUNS) return;
  runsDirty = false;
  try { await updateFile('data/runs.json', { runs: [] }, () => ({ registry: RUNS, changed: true }), 'Runs: backup'); }
  catch (err) { runsDirty = true; console.warn('copie des runs sur GitHub :', err.message); }
}, 15 * 60e3).unref();
// Admin 4.0 : page Addon — dépôt de l'addon (ADDON_REPO, Raykuilu/Dropamine par défaut) relu toutes les 10 min au plus, à la demande
const ADDON_REPO = process.env.ADDON_REPO || 'Raykuilu/Dropamine';
let ADDON = { t: 0, data: null, pending: null };
const ghAny = path => fetch(`https://api.github.com${path}`, { headers: { Authorization: `Bearer ${CFG.ghToken}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'dropamine-api' }, signal: AbortSignal.timeout(15e3) });
async function addonData() {
  if (ADDON.data && Date.now() - ADDON.t < 10 * 60e3) return ADDON.data;
  ADDON.pending ??= (async () => {
    if (cfStale(CF_RAW, Date.now(), CF_FRESH_MS)) await cfRefreshOnce();   // 01/12 : version CurseForge de plus de 10 min → relue d'abord
    const errs = [];
    const j = async (path, label) => { try { const r = await ghAny(`/repos/${ADDON_REPO}${path}`); if (r.ok) return r.json(); errs.push(`${label} : ${r.status}`); } catch (e) { errs.push(`${label} : ${e.message}`); } return null; };
    const [release, tags, runs] = await Promise.all([j('/releases/latest', 'release'), j('/tags?per_page=1', 'tags'), j('/actions/runs?per_page=60', 'workflows')]);
    ADDON = { t: Date.now(), data: addonSummary({ release, tags, runs: runs?.workflow_runs, cf: CF_RAW, error: errs.length ? errs.join(' ; ') : null }), pending: null };
    return ADDON.data;
  })();
  try { return await ADDON.pending; } finally { ADDON.pending = null; }
}
// téléchargements CurseForge : relevés toutes les 30 min via cfwidget (la page CurseForge refuse les robots) ; 01/12 : 3 h → 30 min
// (au démarrage de 04:37, cfwidget n'avait pas encore la 3.15.0, listée à 04:39 : l'admin et le site ont gardé l'ancienne version des heures)
let cfStats = { downloads: 593, at: null }, CF_RAW = null;
async function cfRefresh() {
  try {
    const res = await fetch('https://api.cfwidget.com/wow/addons/dropamine', { headers: { 'User-Agent': 'dropamine-api' }, signal: AbortSignal.timeout(15e3) });
    const j = res.ok ? await res.json() : null, n = Number(j?.downloads?.total);
    if (Number.isFinite(n) && n >= cfStats.downloads) cfStats = { downloads: n, at: new Date().toISOString() };
    if (j) CF_RAW = { downloads: j.downloads, files: Array.isArray(j.files) ? j.files : [], at: new Date().toISOString() };
  } catch (err) { console.warn('téléchargements CurseForge :', err.message); }
}
let cfPending = null;
const cfRefreshOnce = () => (cfPending ??= cfRefresh().finally(() => { cfPending = null; }));   // un seul appel à la fois
cfRefreshOnce(); setInterval(cfRefreshOnce, CF_EVERY_MS).unref();
// donjons connus : les tables de butin du site (même dépôt), relues au plus une fois par heure
const LOOT_FILE = fileURLToPath(new URL('../site/data/loot.json', import.meta.url));
let dunCache = { t: 0, set: new Set(), names: new Map() };
const dungeonKeys = () => {
  if (Date.now() - dunCache.t > 3600e3) {
    try {
      const ds = JSON.parse(readFileSync(LOOT_FILE, 'utf8')).dungeons;
      // notifications en français : noms officiels du Journal Blizzard (site/data/dnames.json), sinon le nom anglais
      let fr = {}; try { fr = JSON.parse(readFileSync(LOOT_FILE.replace('loot.json', 'dnames.json'), 'utf8')); } catch { /* noms anglais */ }
      // raids annoncés sans table de butin (Barrow Deeps, Hyjal…) : site/data/raids.json
      let raids = []; try { const rj = JSON.parse(readFileSync(LOOT_FILE.replace('loot.json', 'raids.json'), 'utf8')); raids = [...(rj.raids ?? []), ...(rj.activities ?? [])]; } catch { /* aucun */ }
      const all = [...ds, ...raids.filter(r => !ds.some(d => d.key === r.key)).map(r => ({ key: r.key, name: r.names?.[0] ?? r.key }))];
      dunCache = { t: Date.now(), set: new Set(all.map(d => d.key)), names: new Map(all.map(d => [d.key, fr[d.key]?.[1] || raids.find(r => r.key === d.key)?.names?.[1] || d.name])) };
    } catch { /* on garde l'ancienne liste */ }
  }
  return dunCache.set;
};

// ---------------------------------------------------------------- notifications push
// abonnements par compte (empreinte Battle.net, jamais l'identifiant) dans .state/push.json ; clés VAPID dans .state/vapid.json
const PUSH_FILE = STATE_DIR + 'push.json', VAPID = vapidKeys(STATE_DIR);
let SUBS = {}; try { SUBS = JSON.parse(readFileSync(PUSH_FILE, 'utf8')); } catch { /* aucun abonnement encore */ }
function subsSave() { mkdirSync(STATE_DIR, { recursive: true }); writeFileSync(PUSH_FILE + '.tmp', JSON.stringify(SUBS)); renameSync(PUSH_FILE + '.tmp', PUSH_FILE); }
// préférences joueur (opt-in par type, 30/11) : .state/push-prefs.json { owner: { runs: bool, … } }
const PLAYER_PREFS_FILE = STATE_DIR + 'push-prefs.json';
let PLAYER_PREFS = {}; try { PLAYER_PREFS = JSON.parse(readFileSync(PLAYER_PREFS_FILE, 'utf8')); } catch { /* défauts */ }
function playerPrefsSave() { mkdirSync(STATE_DIR, { recursive: true }); writeFileSync(PLAYER_PREFS_FILE + '.tmp', JSON.stringify(PLAYER_PREFS)); renameSync(PLAYER_PREFS_FILE + '.tmp', PLAYER_PREFS_FILE); }
const dunName = k => (dungeonKeys(), dunCache.names.get(k) ?? k);
const RAID_RE = /Raid|Core|Lair|Naxx|Qiraj|Gurub|Hyjal|Blackwing|Onyxia|WorldBosses/i;
const PUSH_STATE = { lastSendAt: null, lastSendOk: null };
async function notify(events) {
  let gone = false;
  for (const { owner, msg } of events) for (const sub of (normPlayerPrefs(PLAYER_PREFS[owner])[msg.kind ?? 'runs'] ? SUBS[owner] ?? [] : [])) {
    const r = await sendPush(sub, { ...msg, url: CFG.siteUrl + msg.url }, VAPID, CFG.siteUrl).catch(e => 'err:' + e.message);
    PUSH_STATE.lastSendAt = new Date().toISOString(); PUSH_STATE.lastSendOk = r === 'ok' || r === 'gone';
    if (r === 'gone') { SUBS = removeSub(SUBS, sub.endpoint); gone = true; }   // abonnement expiré : pas une erreur
    else if (r !== 'ok') { console.warn('push :', r); ERRORS.record('warn', 'push', 'envoi push en échec : ' + r); }
  }
  if (gone) subsSave();
}
// ---------------------------------------------------------------- alertes push de l'admin (30/11, voir admin-alerts.mjs)
// UNIQUEMENT vers les abonnements de l'appli admin (.state/admin-push.json, pris sur api.dropamine.app/admin) ; plus jamais
// vers les abonnements du site (push.json), même d'un compte admin. Un appareil ne reçoit que si son compte est encore admin.
const APUSH = makeAdminPushStore(STATE_DIR + 'admin-push.json');
const ALERTS = makeAlertEngine();
const APUSH_STATE = { lastSendAt: null, lastSendOk: null };
async function adminDeliver(msg, { owner = null, force = false } = {}) {
  if (!msg) return { sent: 0, failed: 0, gone: 0 };
  const r = { sent: 0, failed: 0, gone: 0 }, now = Date.now();
  for (const { owner: o, sub } of APUSH.all()) {
    if (owner && o !== owner) continue;
    if (!isAdminTag(sub.battletag, CFG.admins)) continue;   // compte retiré des admins : plus rien
    if (!force && !allowed(msg, APUSH.prefs(o), now)) continue;
    const out = await sendPush(sub, { ...msg, url: CFG.publicUrl + msg.url }, VAPID, CFG.publicUrl,
      msg.level === 'info' ? { urgency: 'normal', ttl: 6 * 3600 } : { urgency: 'high', ttl: 3600 }).catch(e => 'err:' + e.message);
    APUSH_STATE.lastSendAt = new Date().toISOString(); APUSH_STATE.lastSendOk = out === 'ok' || out === 'gone';
    if (out === 'gone') { APUSH.removeEndpoint(sub.endpoint); r.gone++; }
    else if (out === 'ok') { APUSH.touch(sub.endpoint, true); r.sent++; }
    else { APUSH.touch(sub.endpoint, false); r.failed++; console.warn('push admin :', out); ERRORS.record('warn', 'push', 'envoi push admin en échec : ' + out); }
  }
  return r;
}
const alertOut = msg => { if (msg) { EVENTS.push('alerte', msg.level === 'critical' ? 'crit' : msg.level === 'info' ? 'info' : 'warn', `${msg.title} — ${msg.body}`); console.warn(new Date().toISOString(), 'alerte admin :', msg.title, '—', msg.body); adminDeliver(msg).catch(err => console.warn('alerte admin :', err.message)); } };
// résumés « info » : à chaque changement d'heure, par compte (ses types actifs) ; pendant ses heures calmes ils attendent
async function flushInfo(force = false) {
  const items = ALERTS.takeHour(force), now = Date.now();
  for (const owner of APUSH.owners()) {
    const all = [...APUSH.pending(owner), ...items], prefs = APUSH.prefs(owner);
    if (!all.length) continue;
    if (isQuiet(prefs, now)) { APUSH.setPending(owner, all); continue; }
    APUSH.setPending(owner, []);
    await adminDeliver(summaryFor(all, prefs, now), { owner }).catch(err => console.warn('résumé admin :', err.message));
  }
}
setInterval(() => flushInfo().catch(() => {}), 60e3).unref();
// Ancienne liste des comptes admins à prévenir (28/11) : gardée, mais plus utilisée pour les alertes (30/11 : admin-push.json).
const ADMINS_FILE = STATE_DIR + 'admins.json';
let ADMIN_OWNERS = new Set(); try { ADMIN_OWNERS = new Set(JSON.parse(readFileSync(ADMINS_FILE, 'utf8'))); } catch { /* aucun encore */ }
function rememberAdmin(s) {
  if (!isAdmin(s) || !s.bnetId || s.bnetId === 'admin-link') return;
  const o = ownerOf(s); if (ADMIN_OWNERS.has(o)) return;
  ADMIN_OWNERS.add(o); mkdirSync(STATE_DIR, { recursive: true }); writeFileSync(ADMINS_FILE, JSON.stringify([...ADMIN_OWNERS]));
}
// GitHub : dernier workflow « mise à jour et publication » et quota, lus toutes les 10 min (jamais pendant une requête)
const GH_STATE = { at: null, lastWorkflow: null, rateRemaining: null, rateResetAt: null, error: null, lastFailId: null, lastSuccess: null, behind: null, behindError: null };
async function pollGithub() {
  try {
    const res = await gh('/actions/runs?per_page=5');
    GH_STATE.rateRemaining = Number(res.headers.get('x-ratelimit-remaining')) || null;
    const reset = Number(res.headers.get('x-ratelimit-reset')); GH_STATE.rateResetAt = reset ? new Date(reset * 1000).toISOString() : null;
    if (!res.ok) throw new Error(`API GitHub → ${res.status}`);
    const runs = (await res.json()).workflow_runs ?? [];
    const run = runs.find(r => r.status === 'completed'), ok = runs.find(r => r.conclusion === 'success');
    if (ok) GH_STATE.lastSuccess = { at: ok.updated_at, url: ok.html_url, name: ok.name };
    // retard du code en service sur main (Admin 4.0) : commits de main absents du serveur
    if (COMMIT) try { const c = await gh(`/compare/${COMMIT}...main`); if (c.ok) { GH_STATE.behind = Number((await c.json()).ahead_by) || 0; GH_STATE.behindError = null; } else { GH_STATE.behind = null; GH_STATE.behindError = c.status === 404 ? 'commit du serveur absent de main (historique réécrit ?)' : `API GitHub → ${c.status}`; } } catch (e) { GH_STATE.behindError = e.message; }
    GH_STATE.lastWorkflow = run ? { status: run.status, conclusion: run.conclusion, at: run.updated_at, url: run.html_url, name: run.name } : null;
    GH_STATE.error = null; GH_STATE.at = new Date().toISOString();
    if (run && run.conclusion === 'failure' && GH_STATE.lastFailId !== run.id) { GH_STATE.lastFailId = run.id; ERRORS.record('error', 'site', `workflow « ${run.name} » en échec`, { run: run.id }); }
    if (GH_STATE.rateRemaining != null && GH_STATE.rateRemaining < 500) ERRORS.record('warn', 'github', `quota GitHub bas : ${GH_STATE.rateRemaining}`);
  } catch (err) { GH_STATE.error = err.message; ERRORS.record('error', 'github', err); }
}
setTimeout(pollGithub, 20e3).unref(); setInterval(pollGithub, 10 * 60e3).unref();
async function health() {
  const st = crawl ? await crawl.call('status').catch(() => null) : null, b = st?.blizzard ?? null, now = Date.now();
  const mem = process.memoryUsage();
  const c = {};
  c.server = { state: 'ok', startedAt: STARTED_AT, uptime: Math.round(process.uptime()), commit: COMMIT, node: process.version, rss: mem.rss, heapUsed: mem.heapUsed };
  if (!st) c.crawl = { state: 'unknown' };
  else {
    const reason = b?.blocked ? 'blizzard' : b?.open ? 'breaker' : (st.target ?? 0) <= 0 ? 'manual' : null;
    const age = st.lastReadAt ? (now - Date.parse(st.lastReadAt)) / 60e3 : Infinity;
    c.crawl = { state: reason ? 'paused' : age < 2 ? 'ok' : age < 15 ? 'warn' : 'down', lastReadAt: st.lastReadAt ?? null, rate: st.rate, target: st.target, known: st.known, read: st.read, reason };
  }
  c.blizzard = b ? { state: b.blocked ? 'down' : b.open ? 'paused' : 'ok', ...b } : { state: 'unknown' };
  if (st) Object.assign(c.crawl, { autopilot: st.autopilot, watchdog: { restarts: WATCHDOG.restarts.filter(t => Date.now() - t < 3600e3).length, lastRestartAt: WATCHDOG.lastRestartAt, lastReason: WATCHDOG.lastReason }, totalLastHour: st.totalLastHour, manualLastHour: st.manualLastHour, reserve: st.reserve, brake: st.brake, lanes: st.lanes, guard: st.guard });
  c.blizzard.relayLogin = { configured: bnet.configured, on: bnet.on, via: bnet.via, host: bnet.host };
  c.relay = relayCheck(bnet.accessRefusals(now), b?.relay?.access ?? null, { on: bnet.via === 'relay' || b?.relay?.via === 'relay' });   // connexion des visiteurs (fil principal) ; b.relay = relevé
  const wf = GH_STATE.lastWorkflow;
  c.github = { state: GH_STATE.error ? 'down' : !GH_STATE.at ? 'unknown' : wf?.conclusion === 'failure' ? 'down' : (GH_STATE.rateRemaining ?? 5000) < 500 ? 'warn' : 'ok',
    lastWorkflow: wf, rateRemaining: GH_STATE.rateRemaining, rateResetAt: GH_STATE.rateResetAt, checkedAt: GH_STATE.at, error: GH_STATE.error };
  const lastError = wf && wf.conclusion !== 'success' ? `${wf.name} : ${wf.conclusion}` : null;
  c.site = { state: !wf ? 'unknown' : lastError ? 'down' : 'ok', lastPublishAt: wf?.conclusion === 'success' ? wf.at : null, lastError,
    commit: COMMIT, at: GH_STATE.lastSuccess?.at ?? null, runUrl: GH_STATE.lastSuccess?.url ?? null, behind: GH_STATE.behind, behindError: GH_STATE.behindError };
  c.push = { state: PUSH_STATE.lastSendOk === false || APUSH_STATE.lastSendOk === false ? 'warn' : 'ok', subs: Object.values(SUBS).reduce((k, l) => k + (l?.length ?? 0), 0), lastSendAt: PUSH_STATE.lastSendAt, lastSendOk: PUSH_STATE.lastSendOk,
    admin: { devices: APUSH.count(), lastSendAt: APUSH_STATE.lastSendAt, lastSendOk: APUSH_STATE.lastSendOk, openIncidents: ALERTS.openKeys() } };
  const e = ERRORS.last24h();
  c.errors = { state: e.fatal24h ? 'down' : e.errors24h ? 'warn' : 'ok', last24h: e.last24h, unseen: e.unseen, fatal24h: e.fatal24h };
  // 15/12 (nuit) : pastilles de la salle de contrôle (admin 4.8), mêmes vérifications présentées en liste
  const cf = { state: !cfStats.at ? 'unknown' : Date.now() - Date.parse(cfStats.at) < 2 * 3600e3 ? 'ok' : 'warn' };
  const pl = pills({ ...c, curseforge: cf, backup: { state: 'unknown' } }, apiSummary(ROUTE_LOG.all()));
  return { at: new Date().toISOString(), overall: worst(Object.values(c).map(x => x.state)), checks: c, pills: pl, streamers: STREAMERS.counts(), robots429: { ...ROBOTS429 }, info: JSON.parse(JSON.stringify(INFO)) };   // 09/12 : cas « à confirmer » pour l'accueil de l'admin
}
// ---------------------------------------------------------------- pilote automatique (30/11)
// Chien de garde du relevé : chaque minute, statut demandé au fil (30 s au plus). 3 silences d'affilée, ou aucune activité depuis
// 15 min alors que rien n'est en pause → le fil est arrêté puis relancé (30 s plus tard, par le gestionnaire « exit »).
// Au plus WATCHDOG.MAX relances par heure, ensuite une alerte seulement.
// Alertes push admin : chaque décision importante du pilote (alert: true), une par incident (même action pas renvoyée dans l'heure).
const WATCHDOG = { EVERY: 60e3, TIMEOUT: 30e3, MISSES: 3, IDLE: 15 * 60e3, MAX: 3, restarts: [], lastRestartAt: null, lastReason: null, misses: 0, alertedAt: 0 };
const AP_ALERT = { lastAt: null };
function watchdogRestart(reason) {
  const now = Date.now();
  WATCHDOG.restarts = WATCHDOG.restarts.filter(t => now - t < 3600e3);
  if (WATCHDOG.restarts.length >= WATCHDOG.MAX) {
    alertOut(ALERTS.open('watchdog-max', 'watchdog', 'Relevé bloqué', `${reason} ; ${WATCHDOG.MAX} relances cette heure, plus de relance avant la prochaine`));
    return;
  }
  WATCHDOG.restarts.push(now); WATCHDOG.lastRestartAt = new Date(now).toISOString(); WATCHDOG.lastReason = reason; WATCHDOG.misses = 0;
  console.warn(new Date().toISOString(), 'chien de garde : relance du relevé —', reason);
  EXITS.record('chien de garde', { thread: 'relevé', reason, mem: memNow() });   // 02/12 : la raison reste dans exits.jsonl (avant : seulement dans la sortie du processus)
  alertOut(ALERTS.open('watchdog', 'watchdog', 'Relevé relancé', `chien de garde : ${reason}`));
  try { crawlWorker?.terminate(); } catch { /* déjà arrêté */ }
}
setInterval(async () => {
  if (!crawl || !crawlWorker) return;
  const st = await Promise.race([crawl.call('status').catch(() => null), new Promise(r => setTimeout(r, WATCHDOG.TIMEOUT, null))]);
  WATCHDOG.misses = st ? 0 : WATCHDOG.misses + 1;
  try { LIVE_SERIES.sample(st, cfStats.downloads); } catch { /* séries de l'admin : jamais bloquant */ }
  const why = watchdogVerdict(st, { misses: WATCHDOG.misses, startedAt: crawlStartedAt });   // silence répété, ou inactif alors que rien n'est en pause
  if (why) watchdogRestart(why);
  if (!st) return;
  // 14/12 : aucune fiche lue depuis 10 min (le chien de garde compte aussi les essais sans jeton, il n'avait rien vu)
  const stall = stallVerdict(st);
  if (stall) alertOut(ALERTS.open('stalled', 'stalled', 'Relevé arrêté', stall));
  else if (st.lastReadAt && Date.now() - Date.parse(st.lastReadAt) < 5 * 60e3) alertOut(ALERTS.close('stalled', 'Relevé reparti', 'les lectures ont repris'));
  // chien de garde : relevé reparti (réponse et activité) 5 min après la dernière relance → clôture de l'incident
  if (!why && WATCHDOG.lastRestartAt && Date.now() - Date.parse(WATCHDOG.lastRestartAt) > 5 * 60e3) {
    alertOut(ALERTS.close('watchdog', 'Relevé reparti', 'le chien de garde ne voit plus de blocage'));
    alertOut(ALERTS.close('watchdog-max', 'Relevé reparti', 'le chien de garde ne voit plus de blocage'));
  }
  const ap = st.autopilot;
  // toutes les nouvelles décisions du pilote (plus seulement celles marquées alert) : le tri se fait dans autopilotToAlerts
  // au démarrage, le journal déjà présent n'est pas rejoué (pas de fausse alerte d'un incident ancien)
  const fresh = AP_ALERT.lastAt == null ? [] : (ap?.log ?? []).filter(e => e.at > AP_ALERT.lastAt).reverse();
  AP_ALERT.lastAt = ap?.log?.[0]?.at ?? AP_ALERT.lastAt ?? '';
  for (const e of fresh) for (const m of autopilotToAlerts(e, ALERTS)) alertOut(m);
  // Hardcore (préparation) : nouveau style de jeu ou nouveau champ du profil vu par le relevé → une alerte admin chacun (jamais rejouée au démarrage)
  const hw = st.hardcore?.watch?.alerts ?? [];
  const hwFresh = AP_ALERT.hcAt == null ? [] : hw.filter(a => a.at > AP_ALERT.hcAt);
  AP_ALERT.hcAt = hw.at(-1)?.at ?? AP_ALERT.hcAt ?? '';
  for (const a of hwFresh) alertOut(ALERTS.open(`hcw-${a.kind}-${a.id ?? a.field}`, 'discovery', a.kind === 'ruleset' ? 'Nouveau style de jeu Blizzard' : 'Nouveau champ du profil Blizzard',
    a.kind === 'ruleset' ? `style ${a.id} (${a.name ?? 'sans nom'}) vu sur ${a.key}` : `« ${a.field} » vu sur ${a.key}`));
}, WATCHDOG.EVERY).unref();
let blizzPrev = null;
setInterval(async () => {
  const b = crawl ? (await crawl.call('status').catch(() => null))?.blizzard : null;
  if (!b) return;
  const blocked = !!b.blocked;
  if (blizzPrev !== null && blocked !== blizzPrev) {
    alertOut(blocked
      ? ALERTS.open('blizzard', 'refusal', 'Blizzard bloque le serveur', 'Connexions Battle.net et relevé en pause ; prévenu dès que ça revient')
      : ALERTS.close('blizzard', 'Accès Blizzard rétabli', 'Connexion Battle.net revenue, le relevé peut reprendre'));
  }
  blizzPrev = blocked;
}, 5 * 60e3).unref();
// rappels 30 min avant, vérifiés chaque minute
const reminded = new Set();
setInterval(() => { if (RUNS) notify(dueReminders(RUNS.runs ?? [], reminded, Date.now(), dunName)).catch(() => {}); }, 60e3).unref();

// ---------------------------------------------------------------- HTTP
// 15/12 (nuit) : corps déjà en JSON (réponses gardées en mémoire, sérialisées une seule fois)
function sendJsonText(res, status, text, headers = {}) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }); res.end(text); }
// 15/12 (DEV PERF, kit eebd4074 b) : deux mémoires, pour que 400 fiches de guilde ne chassent pas raids:eu/us ni kills
const RAIDS_MEMO = makeMemo({ ttl: 60e3, max: 8 }), GUILD_MEMO = makeMemo({ ttl: 60e3, max: 400 });
function send(res, status, body, headers = {}) {
  const json = typeof body !== 'string';
  res.writeHead(status, { 'Content-Type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(json ? JSON.stringify(body) : body);
}
const cors = { 'Access-Control-Allow-Origin': CFG.siteUrl, 'Access-Control-Allow-Credentials': 'true', Vary: 'Origin, Accept-Encoding' };
// readBody : ratelimit.mjs (03/12 : 400 / 413 au lieu de 500)
// retour de connexion : vers l'origine portée par le state OAuth scellé (30/11 ; avant : cookie dto, écrasé par une autre connexion)
const loginBack = (url, outcome, opts = {}) => loginReturn(loginStateRead(url.searchParams.get('state'), unseal).to, outcome, { siteUrl: CFG.siteUrl, publicUrl: CFG.publicUrl, ...opts });

// outils internes facultatifs (hors dépôt) : chargés seulement s'ils sont présents sur le serveur
let internal = null;
try {
  internal = (await import('./private/admin.mjs')).default({ gh, readRaw, session, isAdmin, send, cfStats: () => cfStats, stateDir: STATE_DIR });
} catch (err) { if (err.code !== 'ERR_MODULE_NOT_FOUND') console.warn('outils internes :', err.message); }

// relevé continu de tout le serveur WoW Forever (crawl.mjs), dans son propre fil (crawl-worker.mjs) pour ne jamais
// ralentir les réponses au site ; CRAWL=off dans server/.env pour le couper
// 15/12 : /admin/vigie (vigie.mjs) : un appel « feed » au fil du relevé (comme /hs/feed), régions recalculées toutes les 30 s
// 15/12 (nuit) : /admin/live, une réponse commune à tous les onglets pendant ADMIN_LIVE.CACHE_MS (statut du relevé lu une fois)
const LIVE_CACHE = { at: 0, p: null };
function liveData() {
  if (LIVE_CACHE.p && Date.now() - LIVE_CACHE.at < ADMIN_LIVE.CACHE_MS) return LIVE_CACHE.p;
  LIVE_CACHE.at = Date.now();
  LIVE_CACHE.p = (async () => {
    const st = crawl ? await Promise.race([crawl.call('status').catch(() => null), new Promise(r => setTimeout(r, 5000, null))]) : null, now = Date.now();
    const rl = relayCheck(bnet.accessRefusals(now), st?.blizzard?.relay?.access ?? null, { on: bnet.via === 'relay' || st?.blizzard?.relay?.via === 'relay' });
    return buildLive({ st, series: LIVE_SERIES, routes: ROUTE_LOG.all(), now, visitorsLive: VISITORS.count(), downloads: cfStats.downloads,
      nextTask: st?.export?.nextAt ? { label: 'Export complet', at: st.export.nextAt } : null,
      relay: { ok: rl.state === 'ok', state: rl.state, on: rl.on, refusalsLastHour: rl.refusalsLastHour, lastOkAt: null, latencyMs: null } });
  })().catch(() => null);
  return LIVE_CACHE.p;
}
const VIGIE_GET = makeVigie({ getFeed: (since, withStatus) => (crawl ? Promise.race([crawl.call(withStatus ? 'feed' : 'feedEvents', since), new Promise(r => setTimeout(r, 3000, null))]) : null) });
let crawl = null, crawlWorker = null;
// 30/11 : interrupteur des calculs du fil des statistiques (réglage statsCompute, 1 par défaut), sans redémarrage
let STATS_COMPUTE = true;
function setStatsCompute(on) {
  on = !!on; if (on === STATS_COMPUTE) return;
  STATS_COMPUTE = on;
  statsW?.postMessage({ type: 'config', compute: on });
  crawlCall('setStatsJobs', on).catch(() => {});
  console.warn(`calculs lourds : ${on ? 'fil des statistiques' : 'relevé (ancien calcul)'}`);
}
SETTINGS.get().then(s => setStatsCompute(s?.statsCompute !== 0)).catch(() => {});
// 03/12 : réglage scoreDb (1 par défaut) : Score global dans un fichier à part (score-db.mjs) ; à 0, retour au Score dans sk
let SCORE_DB = true;
function setScoreDb(on) { on = !!on; if (on === SCORE_DB) return; SCORE_DB = on; statsW?.postMessage({ type: 'config', scoreDb: on }); console.warn(`Score global : ${on ? 'fichier à part' : 'dans sk'}`); }
SETTINGS.get().then(s => setScoreDb(s?.scoreDb !== 0)).catch(() => {});
setInterval(() => { if (reader) reader.call('mem').then(h => { MEM.reader = h; }, () => {}); }, 60e3).unref();
let crawlStartedAt = null;
let crawlCall = async () => { throw new Error('relevé absent'); };   // 30/11 : délai de grâce du chien de garde au démarrage du fil
function startCrawlWorker() {
  crawlStartedAt = Date.now();
  const w = crawlWorker = new Worker(new URL('./crawl-worker.mjs', import.meta.url), { workerData: { stateDir: STATE_DIR, clientId: CFG.clientId, clientSecret: CFG.clientSecret, relay: RELAY, expectedEgress: (process.env.EXPECTED_EGRESS || '').trim() || null } });
  const calls = new Map(); let n = 0;
  w.on('message', async m => {
    if (m.type === 'res') { const c = calls.get(m.id); if (!c) return; calls.delete(m.id); clearTimeout(c.t); m.err ? c.rej(new Error(m.err)) : c.res(m.r); }
    else if (m.type === 'log') logFromWorker(m, 'crawl');
    else if (m.type === 'netCheck') {   // 02/12 (soir) : sonde légère de la passerelle, hors du fil du relevé (qui peut être figé)
      const a = Date.now(); let status;
      try { const { url, headers } = bnet.probeReq('eu', '/data/wow/token/index', m.via === 'relay' ? 'relay' : 'direct'); status = (await fetch(url, { headers: { ...headers, 'User-Agent': BNET_UA }, signal: AbortSignal.timeout(10e3) })).status; }
      catch { status = 'réseau'; }
      w.postMessage({ type: 'netCheck:res', id: m.id, data: { status, ms: Date.now() - a, via: m.via } });
    }
    else if (m.type === 'readRaw') { const data = await readRaw(m.path, m.fallback).catch(() => (m.path === SETTINGS_PATH ? null : m.fallback)); w.postMessage({ type: 'readRaw:res', id: m.id, data }); }   // réglages illisibles : null, le relevé garde les siens
  });
  w.on('error', err => { console.warn('relevé serveur (fil) :', err.message); EXITS.record('erreur du fil', { thread: 'relevé', message: String(err?.message ?? err).slice(0, 300), mem: memNow() }); });
  // le fil s'arrête (erreur) : les appels en cours échouent, il est relancé 30 s plus tard
  w.on('exit', code => {
    for (const c of calls.values()) { clearTimeout(c.t); c.rej(new Error('relevé arrêté')); }
    calls.clear(); crawl = null; crawlWorker = null;
    EXITS.record('fil arrêté', { thread: 'relevé', code, mem: memNow() });
    console.warn(`relevé serveur : fil arrêté (${code}), relance dans 30 s`);
    setTimeout(startCrawlWorker, 30e3).unref();
  });
  const call = (fn, ...args) => new Promise((res, rej) => {
    const id = ++n, t = setTimeout(() => { calls.delete(id); rej(new Error('délai dépassé')); }, 120e3);
    calls.set(id, { res, rej, t }); w.postMessage({ type: 'call', id, fn, args });
  });
  crawlCall = call;   // 30/11 : résultats du fil des statistiques transmis au relevé
  setTimeout(() => call('setStatsJobs', STATS_COMPUTE).catch(() => {}), 5e3).unref?.();   // interrupteur statsCompute
  // 02/12 (Forever Wrapped) : fiche et rangs par le fil de lecture, centiles de son type depuis le cache des statistiques
  // 15/12 : calculé une fois par heure et par personnage (wrapped-memo.mjs) ; 6 à 8 s au fil de lecture
  const WR_MEMO = makeWrappedMemo(async k => {
    // 03/12 : un délai dépassé du fil de lecture remonte en erreur (page « réessaie », 503), jamais « pas de Wrapped »
    const c = await (reader ? reader.call('char', k) : call('char', k));
    if (!c) return null;
    // 03/12 (lot Wrapped) : Score global et niveau seulement (plus de rang par compétence), et rang dans la guilde au Score global
    // 03/12 (« tous mes potes sont aventurier ») : rangs dans la guilde stat par stat, en plus (facultatif : null si erreur)
    const [r, g, gs] = await Promise.all([(reader ? reader.call('ranks', k, ['score', 'level']) : call('ranks', k)).catch(() => null),
      reader ? reader.call('guildRank', k).catch(() => null) : null,
      reader && c.guild?.name ? reader.call('guildStats', k).catch(() => null) : null]);
    // 03/12 : render (portrait déjà connu de la fiche, jamais lu chez Blizzard ici) pour le bloc « Derniers Wrapped »
    return { ...wrappedOf(c, r, STATS?.pct?.[`${c.region || 'eu'}/${c.rulesetId}`] ?? null, { guildRank: g, guildStats: gs }), render: c.render ?? null };
  });
  crawl = {
    // lectures du site : fil de lecture séparé (hs-reader.mjs), sinon le relevé lui-même
    call: async (fn, ...args) => {
      // statistiques : toujours la dernière version calculée en tâche de fond (jamais de calcul pendant une requête)
      // 03/12 : servis depuis la dernière version reçue même si le fil des statistiques est arrêté (débordement mémoire à 09:01 : 503 pendant 15 min)
      if (fn === 'stats') return statsOf(...args);   // 30/11 (soir) : jamais de repli dans le relevé (tout l'historique en mémoire)
      if (fn === 'codex') return codexOf(STATS, ...args);   // Codex : tout en une réponse, depuis le même cache
      // 02/12 (Forever Wrapped) : fiche et rangs par le fil de lecture, centiles de son type depuis le cache des statistiques
      if (fn === 'wrapped') return WR_MEMO(args[0]);   // 15/12 : mémoire commune à /hs/wrapped, /w/ et l'image .png
      if (fn === 'status') { const r = await call(fn, ...args); if (r) { MEM.crawl = r.heap ?? null; r.mem = memNow(); } if (r) r.statsSlow = STATS_SLOW; if (r) r.statsMem = { jobs: JOB_MEM.list(), now: JOB_MEM.current(), streaks: JOB_MEM.streaks(), skipped: JOB_MEM.skipped() }; if (r) r.readSlow = READ_SLOW.list; if (r) r.routes = ROUTE_LOG.summary(); if (r && PHOTO) r.photo = PHOTO; if (r) { const g = EXPORT.peek(); r.export = { hours: EXPORT_HOURS, builtAt: g?.at ? new Date(g.at).toISOString() : null, nextAt: exportSlots ? new Date(exportSlots.next()).toISOString() : null, phases: EXPORT_PHASES }; r.growth = growthAlerts(EXPORT_PHASES); } return r; }   // 30/11 : mémoire du processus et de chaque fil
      if (fn === 'allGz') return await EXPORT.get();   // 30/11 (soir) : plus de repli dans le fil du relevé (≈ 1 Go) ; 03/12 : dernier export servi pendant qu'un nouveau se construit
      // page Stats (mur, semaine, centiles, face-à-face) : le précalcul du même fil, s'il a ce type ; sinon le fil de lecture
      if (EXTRA_FNS.has(fn) && STATS?.x) { const r = fromExtras(STATS.x, fn, args[0]); if (r !== undefined) return r; }
      if (reader && READ_FNS.has(fn)) {
        try {
          const r = await reader.call(fn, ...args);
          if (fn !== 'char' || r) return r;
        } catch (err) {
          console.warn('lecture du relevé :', fn, err.message);
          if (/délai dépassé/.test(err.message)) { const t = Date.now(); readTimeouts.push(t); while (readTimeouts.length && t - readTimeouts[0] > 10 * 60e3) readTimeouts.shift();
            if (readTimeouts.length >= READ_TIMEOUT_BURST) { ERRORS.record('warn', 'crawl', `lecture du relevé : ${readTimeouts.length} délais dépassés en 10 min`, { fn }); readTimeouts.length = 0; } else noteInfo('lecture : délai isolé'); }
          else ERRORS.record('warn', 'crawl', 'lecture du relevé : ' + err.message, { fn });
          // 03/12 : plus de repli dans le relevé après une erreur ou un délai dépassé du fil de lecture (sauf une fiche, lue par sa clé) :
          // à 08:40, deux pages de guilde relancées dans le relevé l'ont bloqué 47 s
          if (fn !== 'char') throw err;
        }
      }
      return call(fn, ...args);   // personnage pas encore lu : le relevé le lit à la demande
    },
  };
}
// fil de lecture : connexion SQLite en lecture seule, jamais bloquée par les écritures du relevé
const READ_FNS = new Set(['ovKeys', 'search', 'rsinfo', 'rankList', 'guilds', 'guildSkills', 'wall', 'weekSkill', 'quantiles', 'compare', 'scoreParts', 'charLocal', 'pending', 'movers', 'marks', 'meDash', 'ranks', 'guildFull', 'guildTop', 'char', 'guild', 'rank']);
let reader = null, statsW = null, STATS = null, readSlow = null, readFast = null, readMid = null;
const READ_SLOW = makeSlowLog(1000);   // 15/12 : lectures de plus d'1 s (les 20 dernières), dans /hs/status
const READER_SMALL = { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 8 };   // 15/12 : fils rapide et accueil
const setReaders = () => { reader = readerMux(readFast, readSlow, readMid); };
// journal venu d'un fil (console.warn / console.error du relevé ou des statistiques) : Blizzard repéré au texte
function logFromWorker(m, source) {
  const msg = String(m.msg ?? '');
  // 16/12 (CHEF) : pas des erreurs → info : messages de démarrage. Les gels restent TOUS des erreurs, « repos » compris (DEV PERF : l'étiquette
  // est partagée par les boucles du fil ; un gel « repos » est du vrai code non marqué ou le ramasse-miettes) : on les corrige, on ne les cache pas.
  if (/^WAL : recopie par un fil à part|^démarrage : réglage relay = /.test(msg)) { noteInfo('démarrage'); return; }
  // (prudence : un autre chemin non marqué du même fil peut tourner pendant l'attente → au-delà de 3 s, ça reste une erreur)
  const src = source === 'crawl' && /blizzard|jeton|oauth|passerelle|disjoncteur/i.test(msg) ? 'blizzard' : source;
  const level = src === 'blizzard' && /403|401|refus/i.test(msg) ? 'error' : (m.level === 'error' ? 'error' : 'warn');
  ERRORS.record(level, src, msg);
}
// /hs/all.gz (30/11) : construit par le fil des statistiques (jamais par le fil du relevé) ; le statut du relevé y est joint
const exportCalls = new Map(); let exportN = 0;
async function exportGz() {
  const status = await crawl.call('status');
  return new Promise((res, rej) => {
    const w = statsW; if (!w) return rej(new Error('export indisponible (fil des statistiques arrêté)'));
    const id = ++exportN, t = setTimeout(() => { exportCalls.delete(id); rej(new Error('délai dépassé')); }, EXPORT_PLAN.WAIT_MS);
    exportCalls.set(id, { res, rej, t }); w.postMessage({ type: 'export', id, status });
  });
}
// 03/12 (CHEF) : pendant un long calcul du fil des statistiques (Score global, plusieurs minutes), /hs/all.gz attendait son tour et
// la publication horaire abandonnait. Le dernier export est gardé ici : frais (10 min, = EXPORT_TTL du fil) servi tout de suite ;
// plus ancien : 2 s d'attente au plus pour le nouveau, sinon l'ancien (le nouveau se construit en fond). Seul le premier export attend.
// 10/12 (CHEF : /hs/all.gz vide ≈ 30 min après chaque redémarrage, le fil des statistiques recalculant tout) : le dernier export est
// gardé sur le disque (.state/all.gz) et servi dès le démarrage, comme un export ancien (le nouveau se construit en fond) ; plus de 24 h : ignoré.
const EXPORT_FILE = STATE_DIR + 'all.gz';
// 15/12 (mémoire) : le fil des statistiques écrit lui-même .state/all.gz ; ici, seulement { file, bytes, at } (plus de copie de ≈ 100 Mo)
const exportMeta = () => { const at = exportFileAt(EXPORT_FILE); if (!at) return undefined; try { return { file: EXPORT_FILE, bytes: statSync(EXPORT_FILE).size, at }; } catch { return undefined; } };
const EXPORT = makeStaleCache(exportGz, { ttl: exportTtl(EXPORT_PLAN.HOURS), wait: 2000, initial: exportMeta(), initialAt: exportFileAt(EXPORT_FILE) });
// 10/12 : reconstruction à heure fixe toutes les exportHours h (réglage de l'admin, 2 par défaut), réglable à chaud
let EXPORT_HOURS = null, exportSlots = null;
function setExportHours(h) {
  h = exportHoursOf(h); if (h === EXPORT_HOURS) return;
  EXPORT_HOURS = h; EXPORT.setTtl(exportTtl(h)); exportSlots?.stop();
  exportSlots = onSlots(() => { EXPORT.refresh().catch(err => console.warn('export (créneau) :', err.message)); }, EXPORT_PLAN.AT_MS, { everyMs: h * 3600e3 });
}
SETTINGS.get().then(s => setExportHours(s?.exportHours), () => setExportHours(EXPORT_PLAN.HOURS));
// /hs/stats : réponse immédiate depuis la dernière version reçue du fil des statistiques (null : premier calcul en cours)
const statsOf = (r, rs) => !STATS ? null : rs == null ? (STATS.by[r] ?? null) : (STATS.by[r + '/' + rs] ?? { rs, n: 0, empty: true });
const STATS_HEAP_MB = 600;   // 30/11 (nuit) : 450 → 600 : à 450 le premier calcul débordait (arrêts 20:45 et 21:09, rss ≈ 1,13–1,2 Go au moment de l'arrêt) ; avec le calcul par région, pic attendu ≤ ≈ 1,35 Go   // 30/11 (soir) : 700 → 450   // 30/11 : conteneur limité à 1 536 Mo (status.mem.limit), relevé ≈ 220 Mo au démarrage
function startStats() {
  // 30/11 (soir) : tas plafonné (STATS_HEAP_MB) : s'il déborde, seul ce fil s'arrête (le site reste en ligne), relancé 15 min plus tard
  const w = new Worker(new URL('./stats-worker.mjs', import.meta.url), { workerData: { stateDir: STATE_DIR, publicUrl: CFG.publicUrl, skip: JOB_MEM.skipNext() }, resourceLimits: { maxOldGenerationSizeMb: STATS_HEAP_MB, maxYoungGenerationSizeMb: 16 } });
  statsW = w;
  w.on('message', m => {
    if (m.type === 'stats') STATS = m.cache; else if (m.type === 'log') logFromWorker(m, 'stats');
    else if (m.type === 'mem') MEM.stats = m.heap;
    else if (m.type === 'photo') PHOTO = m.photo;
    else if (m.type === 'export:prof') { EXPORT_PHASES.push(m.phases); if (EXPORT_PHASES.length > 6) EXPORT_PHASES.shift(); }   // 11/12 (P1) : temps par phase de l'export
    else if (m.type === 'job:start') JOB_MEM.start(m.job, Math.round(process.memoryUsage.rss() / 2 ** 20));
    else if (m.type === 'job:end') JOB_MEM.end(m.job);
    else if (m.type === 'slow') { STATS_SLOW.push({ job: m.job, ms: m.ms, at: new Date(m.at).toISOString() }); if (STATS_SLOW.length > 20) STATS_SLOW.shift(); }   // 09/12 : travaux longs du fil des statistiques
    else if (m.type === 'job' && !STATS_COMPUTE && m.job !== 'counts' && m.job !== 'pop') { /* interrupteur à 0 : gros calculs ignorés ; les comptes et la population passent toujours */ }
    else if (m.type === 'job') { const c = jobCall(m); if (c && crawlWorker) crawlCall(...c).catch(err => console.warn(`relevé (${m.job}) :`, err.message)); }   // 03/12 : gros calculs en { file }, voir job-msg.mjs
    else if (m.type === 'export:res') { const c = exportCalls.get(m.id); if (c) { exportCalls.delete(m.id); clearTimeout(c.t); m.err ? c.rej(new Error(m.err)) : c.res({ file: m.file, bytes: m.bytes, at: m.at }); } }
  });
  w.on('error', err => { console.warn('statistiques (fil) :', err.message); EXITS.record('erreur du fil', { thread: 'statistiques', message: String(err?.message ?? err).slice(0, 300), mem: memNow() }); });
  w.on('exit', code => { statsW = null; EXITS.record('fil arrêté', { thread: 'statistiques', code, mem: memNow() }); const wait = code || STATS_TRIPPED ? 15 * 60e3 : 30e3; STATS_TRIPPED = false; console.warn(`statistiques : fil arrêté (${code}), relance dans ${wait / 1000} s`); setTimeout(startStats, wait).unref(); });
  w.postMessage({ type: 'config', compute: STATS_COMPUTE, scoreDb: SCORE_DB });
}
// un fil en lecture seule (lectures du site, ou statistiques en tâche de fond), relancé 30 s après un arrêt
// 15/12 : limits = resourceLimits du fil (les deux fils de lecture ajoutés : tas plafonné à 64 Mo)
const LONG_READS = new Set(['marks', 'movers', 'compare', 'pending', 'meDash', 'guild', 'guildFull']), LONG_READ_MS = 5 * 60e3;   // 15/12 : + accueil connecté, page de guilde
function startHelper(file, label, set, extra = {}, limits = undefined) {
  const w = new Worker(new URL(file, import.meta.url), { workerData: { stateDir: STATE_DIR, ...extra }, ...(limits ? { resourceLimits: limits } : {}) });
  const calls = new Map(), fns = new Map(); let n = 0;   // fns : nom de chaque lecture en cours, même abandonnée (journal des lectures longues)
  w.on('message', m => { if (m.type !== 'res') return; if (m.ms != null) READ_SLOW.add(label, fns.get(m.id) ?? '?', m.ms); fns.delete(m.id); const c = calls.get(m.id); if (!c) return; calls.delete(m.id); clearTimeout(c.t); m.err ? c.rej(new Error(m.err)) : c.res(m.r); });
  w.on('error', err => console.warn(`${label} (fil) :`, err.message));
  w.on('exit', code => {
    for (const c of calls.values()) { clearTimeout(c.t); c.rej(new Error(`${label} arrêté`)); }
    calls.clear(); fns.clear(); set(null);
    EXITS.record('fil arrêté', { thread: label, code, mem: memNow() });
    console.warn(`${label} : fil arrêté (${code}), relance dans 30 s`);
    setTimeout(() => startHelper(file, label, set, extra, limits), 30e3).unref();
  });
  set({
    call: (fn, ...args) => new Promise((res, rej) => {
      // 15/12 (DEV PERF, CHEF) : marks, movers, compare, pending peuvent dépasser 30 s à froid ; leur réponse est attendue jusqu'à
      // LONG_READ_MS (le fil la termine de toute façon une fois commencée) pour être rangée dans le cache des routes, qui répond pending entre-temps
      const id = ++n, t = setTimeout(() => { calls.delete(id); rej(new Error('délai dépassé')); }, LONG_READS.has(fn) ? LONG_READ_MS : 30e3);
      calls.set(id, { res, rej, t }); w.postMessage({ type: 'call', id, fn, args, until: Date.now() + 30e3 });   // 03/12 : sauté par le fil s'il arrive après
      if (fns.size < 5000) fns.set(id, fn);
    }),
  });
}
// 16/12 (E3) : fils du relevé, des lectures et des statistiques lancés une fois le port à nous (rappel de listen)
function startWorkers() {
  if (process.env.CRAWL === 'off') return;
  try { startCrawlWorker(); } catch (err) { console.warn('relevé serveur indisponible :', err.message); }
  try { startHelper('./hs-reader.mjs', 'lecture du relevé', x => { readSlow = x; setReaders(); }); } catch (err) { console.warn('lecture du relevé indisponible :', err.message); }
  // 15/12 : second fil de lecture, réservé aux lectures d'un visiteur par clé (reader-mux.mjs), cache SQLite de 4 Mo
  try { startHelper('./hs-reader.mjs', 'lecture rapide', x => { readFast = x; setReaders(); }, { cacheKb: 4096, fast: true }, READER_SMALL); } catch (err) { console.warn('lecture rapide indisponible :', err.message); }
  try { startHelper('./hs-reader.mjs', 'lecture accueil', x => { readMid = x; setReaders(); }, { cacheKb: 4096, fast: true }, READER_SMALL); } catch (err) { console.warn('lecture accueil indisponible :', err.message); }
  try { startStats(); } catch (err) { console.warn('statistiques indisponibles :', err.message); }
}
// 02/12 (Forever Wrapped) : image d'aperçu de lien /wrapped/<région>/<slug>.png ; moteur chargé au premier rendu, cache .state/og
const OG_DIR = fileURLToPath(new URL('./.state/og', import.meta.url));
try { mkdirSync(OG_DIR, { recursive: true }); } catch { /* disque */ }
const OG_RENDERER = makeOgRenderer(), OG_LOGO = (() => { try { return 'data:image/svg+xml;base64,' + readFileSync(new URL('../site/img/dropamine-logo.svg', import.meta.url)).toString('base64'); } catch { return null; } })();
const ogRoute = makeOgRoute({ getCrawl: () => crawl, send, cors, validKey, renderer: OG_RENDERER, cacheDir: OG_DIR, fs: nodeFs, siteUrl: CFG.siteUrl, publicUrl: CFG.publicUrl,
  sitemapDir: fileURLToPath(new URL('./.state/sitemap', import.meta.url)),
  aggFile: fileURLToPath(new URL('./.state/wrapped-agg.json', import.meta.url)),   // 03/12 : /hs/wrapped-agg   // 03/12 (SEO) : robots.txt et plan du site des pages /w/
  logo: OG_LOGO });
// 08/12 (partage de chasse v1) : /h/<code> (page de partage) et /h/<code>.png (vignette) ; même moteur d'image et même cache que Wrapped
const huntShareRoute = makeHuntShareRoute({ getCrawl: () => crawl, send, cors, renderer: OG_RENDERER, cacheDir: OG_DIR, fs: nodeFs, logo: OG_LOGO, siteUrl: CFG.siteUrl, publicUrl: CFG.publicUrl,
  data: makeHuntData({ siteUrl: CFG.siteUrl, readLocal: name => readFileSync(new URL('../site/data/' + name, import.meta.url), 'utf8') }) });
const crawlRoute = hsRoutes({ getCrawl: () => crawl, guildLogs: { view: k => WCLT?.guildLogs(k) ?? null, roster: (k, set) => WCLT?.roster(k, set) ?? null }, send, cors, validKey, regions: REGIONS, ranksFile: STATE_DIR + 'ranks.gz', ndjsonFile: STATE_DIR + 'all.ndjson.gz', ndjsonMaxAge: () => exportTtl(EXPORT_HOURS ?? EXPORT_PLAN.HOURS), cacheFile: STATE_DIR + 'hs-cache.txt',
  // 03/12 (bloc « Derniers Wrapped ») : liste gardée sur disque ; personnages retirés par leur joueur (optout du registre) exclus
  extraStatus: () => (FLUSHER && (clientOn() || QUEUE.waiting().pending) ? { client: FLUSHER.status() } : null),   // 14/12 : envois de l'appli, nombres seulement
  charLive: k => STREAMERS.charLive(k, LIVE.watchOf),   // 09/12 : encadré « En live » de la fiche personnage
  latestFile: STATE_DIR + 'wrapped-latest.json', hiddenKeys: async () => { const got = await readRegistry(); return got?.registry ? new Set((got.registry.optout ?? []).map(k => String(k).toLowerCase())) : null; } });   // 03/12 : /hs/ranks.gz ; dernières réponses gardées au redémarrage

// 14/12 : Dropamine Client (clients.mjs) : routes /client/* ; réglage clientOn, 0 par défaut (404 partout)
let CLIENT_SET = {};
SETTINGS.get().then(s => { CLIENT_SET = s ?? {}; }).catch(() => {});
const CLIENTS = makeClientStore(STATE_DIR + 'clients.json');
// lignes reçues de l'appli : base locale, regroupées toutes les 30 min (upload-queue.mjs). Base impossible à ouvrir : l'appli est fermée, le site marche.
const QUEUE_FILE = STATE_DIR + 'uploads.db';
const QUEUE = (() => { try { return makeUploadQueue(QUEUE_FILE); } catch (err) { console.warn('lignes de l’appli indisponibles :', err.message); return null; } })();
const clientOn = () => !!QUEUE && CLIENT_SET.clientOn === 1;
const guardQ = (keys, mode, fn, done) => (QUEUE ? QUEUE.guard(keys, mode, fn, done) : fn(u => u));
// 15/12 (CHEF) : retrait ou personnage délié → sa fiche et ses accueils connectés gardés sont effacés tout de suite (mémoire et disque)
const guard = async (keys, mode, fn, done) => {
  const r = await guardQ(keys, mode, fn, done);
  if (mode === 'out' && r?.done?.length) await crawlRoute.forget(r.done).catch(err => console.warn('oubli des fiches gardées :', err.message));
  return r;
};
// un fil par regroupement, arrêté après 10 min quoi qu'il arrive
const runFlush = () => new Promise((res, rej) => {
  const w = new Worker(new URL('./uploads-worker.mjs', import.meta.url), { workerData: { file: QUEUE_FILE, repo: CFG.ghRepo, token: CFG.ghToken, dataKey: DATA_KEY }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
  const t = setTimeout(() => { w.terminate(); rej(new Error('trop long')); }, 10 * 60e3);
  w.once('message', m => { clearTimeout(t); m.ok ? res(m.r) : rej(Object.assign(new Error(m.error), { registry: m.registry })); });
  w.once('error', err => { clearTimeout(t); rej(err); });
  w.once('exit', () => { clearTimeout(t); rej(new Error('fil arrêté')); });
});
const FLUSHER = QUEUE && makeFlusher({ queue: QUEUE, run: runFlush, isOn: clientOn, everyMin: () => CLIENT_SET.clientFlush ?? CLIENT_DEFAULTS.flush, publish: refreshSite, afterRegistry: () => REG.clear() });
if (QUEUE) {
  readRegistry().then(got => { if (got?.registry) QUEUE.syncOut(got.registry.optout ?? []); }).catch(() => {});
  // 15/12 : au démarrage, aucune fiche gardée sur disque d'un personnage retiré (retrait fait pendant l'arrêt ou par un autre chemin)
  readRegistry().then(got => got?.registry && crawlRoute.forget(got.registry.optout ?? [])).catch(() => {});
  setInterval(() => { try { FLUSHER.tick(); } catch (err) { console.warn('lignes de l’appli :', err.message); } }, 60e3).unref();
}
const auditLog = (...a) => AUDIT.log(...a);
// 14/12 : compteur de cadeaux et lutins de Noël (noel.mjs) ; réglage noelGifts, 0 = coupé
const NOEL_GIFTS = makeNoel({ file: STATE_DIR + 'noel.db', isOn: () => CLIENT_SET.noelGifts !== 0, brief: keys => readOrCrawl('charsBrief', keys),
  hidden: async () => { const got = await within(readRegistry(), 4e3, null); return got?.registry ? new Set((got.registry.optout ?? []).map(k => String(k).toLowerCase())) : null; } });
const uploadLine = makeUploadLine({ updateRegistry, updateUploads, log: auditLog, refreshSite, guard, noel: NOEL_GIFTS });
const clientRoute = makeClientRoute({ noel: NOEL_GIFTS, store: CLIENTS, queue: QUEUE, isOn: clientOn, config: () => clientConfig(CLIENT_SET), count: k => FLUSHER?.count(k), session, ownerOf, clientIp, send, cors, log: auditLog, origins: [CFG.siteUrl, CFG.publicUrl],
  onApprove: (s, owner) => { if (!ACCOUNT_CHARS.get(owner) && s.characters.size) ACCOUNT_CHARS.put(owner, [...s.characters.values()]); },
  charactersOf: owner => new Map((ACCOUNT_CHARS.get(owner)?.chars ?? []).map(c => [c.key, c])) });   // liste relevée à la dernière connexion Battle.net

const server = createServer(async (req, res) => {
  const url = new URL(req.url, CFG.publicUrl);
  for (const [k, v] of SECURITY_HEADERS) res.setHeader(k, v);   // 03/12 (revue de sécurité) : sur toutes les réponses ; une route peut les remplacer
  if (ROUTE_LOG.has(url.pathname)) { const t0 = performance.now(); res.on('close', () => ROUTE_LOG.add(url.pathname, performance.now() - t0, res.writableFinished ? res.statusCode : 'abandon')); }
  res.on('finish', () => { if (res.statusCode >= 500) ERRORS.record(res.statusCode === 503 ? 'warn' : 'error', 'http', `${req.method} ${url.pathname} → ${res.statusCode}`, { route: url.pathname, status: res.statusCode }); });
  if ((url.pathname === '/me' || url.pathname === '/health') && deviceFamily(req.headers['user-agent'] || '') !== 'ordinateur') {
    const t0 = Date.now();
    res.on('close', () => {
      if (!reqDiag.ok()) return;
      const xff = clientIp(req);
      const end = res.writableFinished ? res.statusCode : `abandonné (${res.headersSent ? res.statusCode : 'avant réponse'})`;
      AUDIT.log('req-diag', '', `${req.method} ${url.pathname} → ${end} · ${Date.now() - t0} ms · cookie ${String(req.headers.cookie || '').length} o · ${ipFamily(xff)} · ${deviceOf(req.headers['user-agent'] || '')}`);
    });
  }
  try {
    const lim = LIMITER.hit(clientIp(req), url.pathname, req.method, url.searchParams);
    if (lim.limited) {
      // journal : une ligne au plus par adresse, compteur et minute (l'adresse elle-même n'est pas écrite)
      // 16/12 (CHEF, « les erreurs continuent ») : robot sur une page partagée (/w/, /wrapped/) → toujours refusé, mais compté (robots429), pas une erreur
      if (/^\/(w|wrapped)\//.test(url.pathname) && (!String(req.headers['user-agent'] || '').trim() || BOT_UA.test(String(req.headers['user-agent'])))) {   // ua vide = robot (16/12 : 24 des 47 refus, aucun navigateur)
 const d = new Date().toISOString().slice(0, 10); ROBOTS429[d] = (ROBOTS429[d] ?? 0) + 1; for (const k of Object.keys(ROBOTS429)) if (k < new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10)) delete ROBOTS429[k]; }
      else if (lim.first) ERRORS.record('warn', 'http', `429 trop de requêtes : ${req.method} ${url.pathname}`, { route: url.pathname, bucket: lim.bucket, max: lim.max, status: 429, ua: String(req.headers['user-agent'] || '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 120) || null, top: lim.top });   // top : chemins de la minute (02/12) ; ua (16/12, accord du user) : nom du robot, tronqué, sans l'adresse IP, placé avant top (contexte coupé à 500 caractères)
      return send(res, 429, { error: 'trop de requêtes' }, { ...cors, 'Retry-After': '60' });
    }
    if (req.method === 'OPTIONS') return send(res, 204, '', { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });

    if (url.pathname === '/hit' && req.method === 'POST') {
      try { VISITORS.hit(ipOf(req)); } catch { /* compteur en direct */ }
      try { AUDIT.hit(ipOf(req), req.headers['user-agent'] || '', await readBody(req, 2000)); } catch { /* visite ignorée */ }
      return send(res, 204, '', cors);
    }
    // 02/12 : /admin → /admin/ (scope de l'app admin : « /admin/ » ; avant « / », l'app installée captait /auth/callback du site)
    if (url.pathname === '/admin' && (req.method === 'GET' || req.method === 'HEAD')) return send(res, 301, '', { Location: '/admin/' + url.search, 'Cache-Control': 'no-store' });
    if (adminIcons(req, res, url)) return;
    if (internal && await internal(req, res, url)) return;
    if (await clientRoute(req, res, url)) return;
    // 02/12 (page Raids, contrat avec DEV SITE) : premiers kills, guildes, flux et butin d'une région ; aucun appel Blizzard
    // 15/12 (nuit, DEV PERF point 1) : réponse gardée 60 s par région (déjà en JSON), un seul calcul en vol ; même chose pour la fiche
    // de guilde et pour la liste commune des kills des deux régions qu'elle relit. Un 503 (uploads illisibles) n'est pas gardé.
    if (url.pathname === '/hs/raids' && req.method === 'GET') {
      const region = url.searchParams.get('r') === 'us' ? 'us' : 'eu';
      const body = await RAIDS_MEMO.get('raids:' + region, async () => {
        const uploads = (await within(UPL.get(), 4e3, null)) ?? (WCLT ? {} : null);
        if (!uploads) return null;
        const wcl = WCLT ? { wcl: WCLT.killsFor(region), bosses: WCLT.bosses(), wclInfo: WCLT.info() } : {};
        return JSON.stringify({ ...raidsView(uploads, { region, table: raidTable(), ...wcl }), manual: RAID_BOSSES.info(), wclMeasure: wclMeasureView() });
      });
      if (!body) { RAIDS_MEMO.clear(); return send(res, 503, { error: 'raids indisponibles' }, cors); }
      return sendJsonText(res, 200, body, { ...cors, 'Cache-Control': 'public, max-age=60' });
    }
    // 16/12 (CHEF, page DPS, visible des admins côté site) : classement par spé, chiffres seulement (aucun nom), mis à jour toutes les 10 min au plus
    // 16/12 (CHEF, grand graphique) : historique quotidien d'un rôle (metric = dps | hps | tank), d'une région (EU | US), sur 7d | 30d | all
    if (url.pathname === '/hs/dps/history' && req.method === 'GET') {
      if (!WCLD) return send(res, 503, { error: 'classement indisponible' }, cors);
      const q = url.searchParams, metric = ['dps', 'hps', 'tank'].includes(q.get('metric')) ? q.get('metric') : 'dps';
      const rg = String(q.get('region') ?? '').toLowerCase(), region = rg === 'us' ? 'US' : rg === 'all' ? 'all' : 'EU', range = ['7d', '30d', 'all'].includes(q.get('range')) ? q.get('range') : '30d';
      const raid = dpsRaid(q);
      return send(res, 200, WCLD.history({ raid, metric, region, range }), { ...cors, 'Cache-Control': 'public, max-age=600' });
    }
    if (url.pathname === '/hs/dps' && req.method === 'GET') {
      if (!WCLD) return send(res, 503, { error: 'classement indisponible' }, cors);
      const raid = dpsRaid(url.searchParams);   // ?raid= ou ?zone= : hyjal|barrow|ony (ou l'id de zone WCL)
      return send(res, 200, { ...WCLD.view({ raid }), zone: WCLT.info().zones.find(z => z.raid === raid)?.zone ?? null, info: { at: WCLD.info().at }, estimates: PATCHW.estimates(x => WCLD.measured(x)) }, { ...cors, 'Cache-Control': 'public, max-age=300' });
    }
    // 09/12 (CHEF, page guilde, maquette A) : fiche d'une guilde (?r=eu|us&g=<nom>) ; kills des deux régions pour les rangs et firsts mondiaux
    if (url.pathname === '/hs/raids/guild' && req.method === 'GET') {
      const region = url.searchParams.get('r') === 'us' ? 'us' : 'eu', name = String(url.searchParams.get('g') ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
      if (!name) return send(res, 400, { error: 'guilde manquante' }, cors);
      const uploads = (await within(UPL.get(), 4e3, null)) ?? (WCLT ? {} : null);
      if (!uploads) return send(res, 503, { error: 'raids indisponibles' }, cors);
      const kills = await RAIDS_MEMO.get('kills', () => ['eu', 'us'].flatMap(r => mergeKills(raidKills(uploads, r), WCLT ? WCLT.killsFor(r) : []).map(k => ({ ...k, region: r }))));
      // clé normalisée (casse, espaces) : « Everybody Knows » et « everybody  knows » partagent un calcul (kit eebd4074 c)
      const v = await GUILD_MEMO.get(guildKey(region, name), () => guildRace({ kills, region, guild: name, table: raidTable(), bosses: WCLT?.bosses() ?? null, streamers: STREAMERS.guildStreamers(LIVE.watchOf) }));
      if (!v) return send(res, 404, { error: 'guilde inconnue' }, { ...cors, 'Cache-Control': 'public, max-age=60' });
      return send(res, 200, v, { ...cors, 'Cache-Control': 'public, max-age=60' });
    }
    // 08/12 (page Raids, option B) : lives Twitch de WoW Forever { live: [{ login, name, title, viewers, thumb, guild? }], at, mode }
    if (url.pathname === '/hs/live' && req.method === 'GET') return send(res, 200, LIVE.view(), { ...cors, 'Cache-Control': 'public, max-age=60' });
    if (url.pathname === '/hs/noel' && req.method === 'GET') { const r = await NOEL_GIFTS.view(); return send(res, r.status, r.body, { ...cors, 'Cache-Control': r.status === 200 ? 'public, max-age=60' : 'no-store' }); }
    if (await ogRoute(req, res, url)) return;
    if (await huntShareRoute(req, res, url)) return;
    if (await crawlRoute(req, res, url)) return;
    if (url.pathname === '/health') return send(res, 200, 'ok', cors);
    if (url.pathname === '/runs' && req.method === 'GET') { await runsLoad(); return sendRuns(req, res); }
    if (url.pathname === '/push/key' && req.method === 'GET') return send(res, 200, { key: VAPID.publicKey }, { ...cors, 'Cache-Control': 'public, max-age=86400' });
    if (url.pathname === '/stats' && req.method === 'GET') return send(res, 200, { curseforge: cfStats }, { ...cors, 'Cache-Control': 'public, max-age=900' });

    // clés d'accès de l'admin (WebAuthn) : enregistrement depuis une session admin, connexion sans Battle.net (mode appli)
    if (url.pathname.startsWith('/auth/passkey/') && req.method === 'POST') {
      const ip = clientIp(req);
      const nc = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
      if (passkeyLimited(ip)) return send(res, 429, { error: 'trop d’essais, réessaie dans une minute' }, { ...nc, 'Retry-After': '60' });
      const s = session(req);
      const fail = (status, error, why) => { AUDIT.log('passkey-refus', s?.battletag ?? '', why ?? error); ERRORS.record('warn', 'auth', `clé d'accès refusée : ${why ?? error}`); return send(res, status, { error }, nc); };
      if (url.pathname === '/auth/passkey/register/options') {
        if (!canManagePasskeys(s, CFG.admins)) return send(res, 404, { error: 'introuvable' }, nc);
        const owner = ownerOf(s), challenge = PK_CHALLENGES.issue('reg', owner);
        return send(res, 200, { challenge, rp: { id: PASSKEY.rpId, name: PASSKEY.name }, user: { id: b64u.enc(createHash('sha256').update(owner).digest().subarray(0, 16)), name: s.battletag, displayName: s.battletag },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 120000, attestation: 'none',
          authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
          excludeCredentials: PASSKEYS.list(owner).map(k => ({ type: 'public-key', id: k.id })) }, nc);
      }
      if (url.pathname === '/auth/passkey/register/verify') {
        if (!canManagePasskeys(s, CFG.admins)) return send(res, 404, { error: 'introuvable' }, nc);
        const body = await readBody(req), owner = ownerOf(s);
        const ch = clientChallenge(body?.response?.clientDataJSON);
        if (!PK_CHALLENGES.take(ch, 'reg', owner)) return fail(400, 'challenge inconnu, expiré ou déjà utilisé', 'challenge');
        let k; try { k = verifyRegistration(body, { challenge: ch, origin: PASSKEY.origin, rpId: PASSKEY.rpId }); } catch (e) { return fail(400, 'clé refusée', e.message); }
        const name = String(body?.name ?? '').trim().slice(0, 40) || 'Clé d’accès';
        let pubKey; try { pubKey = PASSKEYS.add({ ...k, owner, bnetId: s.bnetId, battletag: s.battletag, name, createdAt: new Date().toISOString(), lastUsedAt: null }); } catch (e) { return fail(400, e.message); }
        AUDIT.log('passkey-ajout', s.battletag, name);
        ERRORS.record('warn', 'auth', `clé d'accès ajoutée : « ${name} »`);
        alertOut(ALERTS.security('passkeyAdd', 'Nouvelle clé d’accès', `« ${name} » ajoutée par ${s.battletag}`));
        return send(res, 200, { ok: true, key: pubKey }, nc);
      }
      if (url.pathname === '/auth/passkey/login/options') {
        const challenge = PK_CHALLENGES.issue('login');
        return send(res, 200, { challenge, rpId: PASSKEY.rpId, timeout: 120000, userVerification: 'required', allowCredentials: PASSKEYS.ids().map(k => ({ type: 'public-key', id: k.id, transports: k.transports })) }, nc);
      }
      if (url.pathname === '/auth/passkey/login/verify') {
        const body = await readBody(req);
        const ch = clientChallenge(body?.response?.clientDataJSON);
        if (!PK_CHALLENGES.take(ch, 'login')) return fail(400, 'challenge inconnu, expiré ou déjà utilisé', 'challenge');
        const stored = PASSKEYS.get(typeof body?.id === 'string' ? body.id : '');
        if (!stored) return fail(403, 'clé inconnue', 'clé inconnue');
        if (!isAdminTag(stored.battletag, CFG.admins)) return fail(403, 'clé inconnue', 'compte plus admin');
        let r; try { r = verifyAuthentication(body, stored, { challenge: ch, origin: PASSKEY.origin, rpId: PASSKEY.rpId }); } catch (e) { return fail(403, 'clé refusée', e.message); }
        PASSKEYS.touch(stored.id, r.signCount);
        // 04/12 : personnages du compte repris (ACCOUNT_CHARS) ; session Battle.net du même compte déjà ouverte : gardée (cookie non écrasé)
        const bnetId = stored.bnetId || 'passkey';
        const adm = adminLoginSession({ current: session(req), battletag: stored.battletag, bnetId, owner: bnetId !== 'passkey' ? ownerOf({ bnetId }) : null,
          accountChars: ACCOUNT_CHARS, hours: SESSION_HOURS, extra: { viaPasskey: true } });
        AUDIT.log('login', stored.battletag, `clé d'accès « ${stored.name} »${adm.reuse ? ' (session gardée)' : ''}`);
        // 16/12 (CHEF) : connexion réussie = événement (journal AUDIT ci-dessus + alerte sécurité), plus une ligne d'erreur (badge rouge pour rien)
        alertOut(ALERTS.security('passkeyLogin', 'Connexion admin par clé', `Clé d’accès « ${stored.name} » utilisée`));
        if (adm.reuse) return send(res, 200, { ok: true, to: '/admin/' }, nc);
        const id = randomBytes(24).toString('base64url'); sessions.set(id, adm.session);
        return send(res, 200, { ok: true, to: '/admin/' }, { ...nc, 'Set-Cookie': [cookie('dsid', seal(id), SESSION_HOURS * 3600)] });
      }
      return send(res, 404, { error: 'introuvable' }, nc);
    }
    if (url.pathname === '/admin/passkeys' && req.method === 'GET' || url.pathname.startsWith('/admin/passkeys/') && req.method === 'DELETE') {
      const s = session(req), nc = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
      if (!canManagePasskeys(s, CFG.admins)) return send(res, 404, { error: 'introuvable' }, nc);
      if (req.method === 'GET') return send(res, 200, PASSKEYS.list(ownerOf(s)), nc);
      const kid = decodeURIComponent(url.pathname.slice('/admin/passkeys/'.length));
      const ok = PASSKEYS.remove(kid, ownerOf(s));
      if (ok) AUDIT.log('passkey-retrait', s.battletag, kid.slice(0, 12));
      return send(res, ok ? 200 : 404, ok ? { ok: true } : { error: 'introuvable' }, nc);
    }
    // 02/12 (file unique, admin 4.2) : GET /admin/queue → état de la file ; POST /admin/queue { action, cls | key } → pause, reprise,
    // vidage, forcer. Session admin obligatoire (404 sinon), écritures seulement depuis l'admin (Origin), jamais en cache, audit.
    if (url.pathname === '/admin/queue') {
      const s = session(req), nc = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
      if (!canManagePasskeys(s, CFG.admins)) return send(res, 404, { error: 'introuvable' }, nc);
      if (!crawl) return send(res, 503, { error: 'relevé indisponible' }, nc);
      if (req.method === 'GET') return send(res, 200, await crawl.call('queueStatus'), nc);
      if (req.method !== 'POST') return send(res, 405, { error: 'méthode' }, nc);
      if (req.headers.origin !== CFG.publicUrl) return send(res, 403, { error: 'origine refusée' }, nc);
      const body = await readBody(req).catch(() => null);
      const action = String(body?.action ?? ''), cls = body?.cls == null ? null : String(body.cls), key = body?.key == null ? null : String(body.key).toLowerCase().slice(0, 80);
      const r = await crawl.call('queueControl', { action, cls, key });
      AUDIT.log('queue', s.battletag, `${action} ${cls ?? key ?? ''}`.trim());
      return r?.ok ? send(res, 200, r, nc) : send(res, 400, { error: r?.error ?? 'action', ...(r?.state ? { state: r.state } : {}) }, nc);
    }
    // 02/12 (soir) : POST /admin/crawl/retry → le relevé réessaie tout de suite (jeton, sonde, disjoncteur réseau) ; jamais sur un
    // refus explicite de Blizzard (403 / 429 : l'attente est gardée). Session admin, Origin de l'admin, audit.
    if (url.pathname === '/admin/crawl/retry') {
      const s = session(req), nc = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
      if (!canManagePasskeys(s, CFG.admins)) return send(res, 404, { error: 'introuvable' }, nc);
      if (!crawl) return send(res, 503, { error: 'relevé indisponible' }, nc);
      if (req.method !== 'POST') return send(res, 405, { error: 'méthode' }, nc);
      if (req.headers.origin !== CFG.publicUrl) return send(res, 403, { error: 'origine refusée' }, nc);
      const r = await crawl.call('retryNow', 'admin');
      AUDIT.log('crawl-retry', s.battletag, r?.ok ? 'réessai' : String(r?.error ?? 'refusé'));
      return r?.ok ? send(res, 200, r, nc) : send(res, 409, r ?? { error: 'refusé' }, nc);
    }
    // notifications de l'appli admin (30/11) : abonnement distinct (scope /admin), préférences, test, appareils.
    // Session admin obligatoire (404 sinon, comme les clés d'accès) ; écritures seulement depuis l'admin (Origin api.dropamine.app).
    if (url.pathname.startsWith('/admin/push/')) {
      const s = session(req), nc = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }, sub = url.pathname.slice('/admin/push/'.length);
      if (!canManagePasskeys(s, CFG.admins)) return send(res, 404, { error: 'introuvable' }, nc);
      if (req.method !== 'GET' && req.headers.origin !== CFG.publicUrl) return send(res, 403, { error: 'origine refusée' }, nc);
      const owner = ownerOf(s);
      if (sub === 'subscribe' && req.method === 'POST') {
        const body = await readBody(req).catch(() => null);
        if (!validSub(body?.sub)) return send(res, 400, { error: 'abonnement invalide' }, nc);
        const id = APUSH.add(owner, s.battletag, body.sub, typeof body.name === 'string' ? body.name : '');
        AUDIT.log('push-admin-on', s.battletag, id);
        return send(res, 200, { id }, nc);
      }
      if (sub === 'unsubscribe' && req.method === 'POST') {
        const body = await readBody(req).catch(() => null);
        return send(res, 200, { ok: APUSH.removeEndpoint(String(body?.endpoint ?? '')) }, nc);
      }
      if (sub === 'devices' && req.method === 'GET') return send(res, 200, { devices: APUSH.devices(owner), siteSubs: SUBS[owner]?.length ?? 0 }, nc);   // siteSubs : abonnements du site de ce compte (push.json)
      if (sub.startsWith('devices/') && req.method === 'DELETE') {
        const ok = APUSH.removeId(owner, decodeURIComponent(sub.slice('devices/'.length)));
        if (ok) AUDIT.log('push-admin-off', s.battletag);
        return send(res, ok ? 200 : 404, ok ? { ok: true } : { error: 'introuvable' }, nc);
      }
      if (sub === 'prefs' && req.method === 'GET') return send(res, 200, prefsView(APUSH.prefs(owner)), nc);
      if (sub === 'prefs' && req.method === 'POST') {
        const body = await readBody(req).catch(() => null);
        if (!body || typeof body !== 'object') return send(res, 400, { error: 'préférences invalides' }, nc);
        const types = body.types && typeof body.types === 'object' ? Object.fromEntries(Object.entries(body.types).filter(([k, v]) => k in ALERT_TYPES && typeof v === 'boolean')) : {};
        const p = { types };
        for (const k of ['quietStart', 'quietEnd']) if (Number.isInteger(body[k]) && body[k] >= 0 && body[k] <= 23) p[k] = body[k];
        return send(res, 200, prefsView(APUSH.setPrefs(owner, p)), nc);
      }
      if (sub === 'test' && req.method === 'POST') {
        const r = await adminDeliver({ type: 'test', level: 'test', title: 'Test des notifications', body: `Envoyé depuis l’admin à ${parisHM()}`, url: ADMIN_PAGES.reglages, tag: 'test', silent: false, ts: Date.now() }, { owner, force: true });
        return send(res, 200, r, nc);
      }
      return send(res, 404, { error: 'introuvable' }, nc);
    }
    // accès admin de secours sans Battle.net : lien à usage unique créé dans la console SSH (node server/admin-link.mjs)
    if (url.pathname === '/auth/admin-link' && req.method === 'GET') {
      const tag = [...CFG.admins][0];
      if (!tag || !consumeAdminLink(STATE_DIR, url.searchParams.get('t'))) return send(res, 403, { error: 'lien invalide, expiré ou déjà utilisé' });
      // 04/12 : comme la clé d'accès (personnages repris d'après le compte de ses clés, session du même compte gardée)
      const linkBnet = PASSKEYS.bnetIdOf(tag);
      const adm = adminLoginSession({ current: session(req), battletag: tag, bnetId: linkBnet ?? 'admin-link', owner: linkBnet ? ownerOf({ bnetId: linkBnet }) : null,
        accountChars: ACCOUNT_CHARS, hours: SESSION_HOURS, extra: { viaLink: true } });
      AUDIT.log('login', tag, 'lien admin de secours' + (adm.reuse ? ' (session gardée)' : ''));
      if (adm.reuse) return send(res, 302, '', { Location: `${CFG.publicUrl}/admin/` });
      const id = randomBytes(24).toString('base64url'); sessions.set(id, adm.session);
      return send(res, 302, '', { Location: `${CFG.publicUrl}/admin/`, 'Set-Cookie': [cookie('dsid', seal(id), SESSION_HOURS * 3600)] });
    }
    if (url.pathname === '/auth/login' && req.method === 'GET') {
      const nonce = randomBytes(18).toString('base64url');
      const to = loginOrigin(url.searchParams);
      const state = loginState(nonce, to, seal);   // l'origine voyage dans le state scellé, renvoyé tel quel par Battle.net
      const nonces = loginNoncesAdd(loginNonces(parseCookies(req.headers.cookie).dstate, unseal), nonce);
      const q = new URLSearchParams({ client_id: CFG.clientId, response_type: 'code', scope: 'openid wow.profile', state, redirect_uri: `${CFG.publicUrl}/auth/callback` });
      // ?to=admin (ou ?return=admin) : retour sur la page admin (api.dropamine.app/admin), y compris en cas d'échec (liste fermée : pas de redirection ouverte)
      return send(res, 302, '', { Location: `https://oauth.battle.net/authorize?${q}`, 'Set-Cookie': [cookie('dstate', seal(JSON.stringify(nonces)), 600), cookie('dto', '', 0)] });
    }

    if (url.pathname === '/auth/callback' && req.method === 'GET') {
      const st = loginStateRead(url.searchParams.get('state'), unseal), nonces = loginNonces(parseCookies(req.headers.cookie).dstate, unseal);
      if (!st.nonce || !nonces.includes(st.nonce) || !url.searchParams.get('code')) {
        // 02/12 : raison notée (sans BattleTag ni adresse) : nonce absente du cookie = connexion lancée dans un navigateur, retour dans
        // un autre (l'app admin installée captait /auth/callback quand son scope était « / »)
        const why = !st.nonce ? 'state illisible' : !url.searchParams.get('code') ? `code absent (${String(url.searchParams.get('error') || '?').slice(0, 40)})` : nonces.length ? 'nonce inconnue' : 'cookie dstate absent';
        AUDIT.log('login-fail', '', `${why} · ${st.to || '?'} · ${/Android/.test(req.headers['user-agent'] || '') ? 'Android' : /iPhone|iPad/.test(req.headers['user-agent'] || '') ? 'iOS' : 'ordinateur'}`);
        return send(res, 302, '', { Location: loginBack(url, 'error'), 'Set-Cookie': [cookie('dto', '', 0)] });
      }
      const left = nonces.filter(x => x !== st.nonce);   // nonce utilisée : retirée ; les autres connexions en cours restent valables
      const tok = await bnetToken(url.searchParams.get('code'));
      const charInfo = {};
      // 01/12 : liste des personnages bornée à 6 s ; Blizzard ou relais en échec ou trop lent → dernière liste connue du compte (stale)
      const [user, fresh] = await Promise.all([bnetUser(tok), within(accountCharacters(tok, charInfo), 6e3, null)]);
      if (!user?.id && !user?.sub) throw new Error('compte Battle.net illisible');
      const bnetId = String(user?.id ?? user?.sub ?? ''), owner = ownerOf({ bnetId }), known = ACCOUNT_CHARS.get(owner);
      let characters = fresh ?? [], charsStale = false;
      if (fresh?.length) ACCOUNT_CHARS.put(owner, fresh);
      else if (known?.chars?.length) { characters = known.chars; charsStale = true; }
      const id = randomBytes(24).toString('base64url'), admin = isAdmin({ battletag: user?.battletag ?? '' }), now = Date.now();
      sessions.set(id, { exp: now + (admin ? SESSION_HOURS * 3600e3 : SESSION_DAYS * 864e5), long: !admin, loginAt: now, bnetId, battletag: user?.battletag ?? '',
        characters: new Map(characters.map(c => [c.key, c])), charsBlocked: !characters.length && (!!charInfo.blocked || fresh === null), ...(charsStale ? { charsStale: true, charsAt: known.at } : {}) });
      AUDIT.log('login', user?.battletag ?? '', `${characters.length} personnage(s)`);
      LOGIN_OK_AT.set(deviceFamily(req.headers['user-agent'] || ''), Date.now());   // 02/12 : pour « cookie absent après connexion »
      rememberAdmin(sessions.get(id));
      // le jeton Battle.net n'est pas gardé : seule la liste des personnages l'est, pour la durée de la session
      // depuis /admin avec un compte non admin : retour sur /admin avec « accès refusé »
      return send(res, 302, '', { Location: loginBack(url, 'ok', { admin: isAdmin(sessions.get(id)) }), 'Set-Cookie': [cookie('dsid', seal(id), Math.round((sessions.get(id).exp - Date.now()) / 1000)), cookie('dstate', left.length ? seal(JSON.stringify(left)) : '', left.length ? 600 : 0), cookie('dto', '', 0)] });
    }

    // routes de session : appelées par dropamine.app (CORS avec cookie)
    if (['/me', '/me/raids', '/claim', '/release', '/upload', '/logout', '/runs/create', '/runs/join', '/runs/leave', '/runs/edit', '/push/subscribe', '/push/unsubscribe', '/push/prefs', '/hunt/save', '/scout', '/admin/run', '/admin/settings', '/admin/guild', '/admin/hide', '/admin/audience', '/admin/journal', '/admin/errors', '/admin/errors/seen', '/admin/health', '/admin/vigie', '/admin/live', '/admin/events', '/admin/cloudflare', '/admin/wcl', '/admin/addon', '/admin/streamers', '/admin/patches', '/admin/patches/decide'].includes(url.pathname)) {
      if (req.method === 'POST' && req.headers.origin !== CFG.siteUrl && req.headers.origin !== CFG.publicUrl) return send(res, 403, { error: 'origine refusée' }, cors);
      const s = session(req);
      if (url.pathname === '/logout') {
        const id = unseal(parseCookies(req.headers.cookie).dsid); if (id) sessions.delete(id);
        return send(res, 200, { ok: true }, { ...cors, 'Set-Cookie': cookie('dsid', '', 0) });
      }
      if (!s) {
        // 02/12 : /me refusé alors qu'un cookie de session est présent (session inconnue, expirée ou cookie illisible) : noté au journal,
        // sans BattleTag ni adresse ; 30 lignes par heure au plus (un visiteur sans cookie n'est jamais noté)
        // 02/12 : cookie absent : noté seulement dans les 5 min qui suivent un retour Battle.net réussi depuis la même famille
        // d'appareil (« absent après connexion » : le navigateur n'envoie pas le cookie posé au retour) ; Sec-Fetch-Site dit d'où vient l'appel
        const dsid = parseCookies(req.headers.cookie).dsid, ua = req.headers['user-agent'] || '';
        const okAt = LOGIN_OK_AT.get(deviceFamily(ua)), recent = okAt && Date.now() - okAt < ME401_AFTER_MS;
        if (url.pathname === '/me' && (dsid || recent) && me401.ok()) {
          const id = dsid ? unseal(dsid) : null, known = id ? sessions.get(id) : null;
          const why = !dsid ? 'cookie absent après connexion' : !id ? 'cookie présent mais illisible' : !known ? 'session inconnue' : 'session expirée';
          const sfs = String(req.headers['sec-fetch-site'] || '-').replace(/[^a-z-]/g, '').slice(0, 12);
          AUDIT.log('me-401', '', `${why} · ${deviceOf(ua)} · sec-fetch-site ${sfs}${recent ? ` · connexion il y a ${Math.round((Date.now() - okAt) / 1000)} s` : ''}`);
        }
        return send(res, 401, { error: 'non connecté' }, cors);
      }

      // 02/12 (page Raids) : « ma progression », personnages du compte connecté
      if (url.pathname === '/me/raids' && req.method === 'GET') {
        const uploads = await within(UPL.get(), 4e3, null);
        if (!uploads) return send(res, 503, { error: 'raids indisponibles' }, cors);
        return send(res, 200, myRaids(uploads, [...s.characters.keys()]), { ...cors, 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/me' && req.method === 'GET') {
        // 01/12 : registre 3 s au plus (sinon le dernier lu, ou vide avec registryStale) ; session longue prolongée à chaque visite
        const renew = sessions.touch(s) ? { 'Set-Cookie': cookie('dsid', parseCookies(req.headers.cookie).dsid, Math.round((s.exp - Date.now()) / 1000)) } : {};
        try {
        const got = await within(readRegistry(), 3e3, null), registry = got?.registry ?? {}, registryStale = !got;
        const reg = new Set((registry.characters ?? []).map(k => String(k).toLowerCase()));
        const out = new Set((registry.optout ?? []).map(k => String(k).toLowerCase()));
        let list = [...s.characters.values()].sort((a, b) => b.level - a.level).map(c => ({ ...c, registered: reg.has(c.key), optout: out.has(c.key) }));
        // Blizzard injoignable : ses personnages inscrits, d'après le registre (empreinte du compte) et notre base, sans appel Blizzard
        if (s.charsBlocked && !list.length) {
          const mine = ownerOf(s);
          const keys = Object.entries(registry.owners ?? {}).filter(([, o]) => o === mine).map(([k]) => (String(k).includes('/') ? String(k) : 'eu/' + k).toLowerCase());
          const local = await within(Promise.all(keys.map(k => crawl ? crawl.call('charLocal', k).catch(() => null) : null)), 1500, keys.map(() => null));
          list = keys.map((key, i) => { const c = local[i]; const [region, slug] = key.split('/');
            return { key, region, slug, name: c?.name ?? null, surname: c?.surname ?? null, level: c?.level ?? 0, classId: c?.classId ?? null, raceId: c?.raceId ?? null,
              faction: c?.faction ?? null, registered: reg.has(key), optout: out.has(key), fromRegistry: true }; }).sort((a, b) => b.level - a.level);
        }
        return send(res, 200, { battletag: s.battletag, characters: list, ...(s.charsBlocked ? { charsBlocked: true } : {}), ...(s.charsStale ? { stale: true, staleAt: new Date(s.charsAt).toISOString() } : {}), ...(registryStale ? { registryStale: true } : {}), ...(isAdmin(s) ? { admin: true, roles: ['admin'] } : {}) }, { ...cors, ...renew });   // charsBlocked : Blizzard injoignable, liste vide ; stale : dernière liste connue du compte
        } catch (err) {   // jamais de 5xx pour un compte connecté : la session telle quelle
          console.warn('/me :', err.message);
          return send(res, 200, { battletag: s.battletag, characters: [...s.characters.values()].map(c => ({ ...c, registered: false })), registryStale: true, ...(isAdmin(s) ? { admin: true, roles: ['admin'] } : {}) }, { ...cors, ...renew });
        }
      }
      if ((url.pathname === '/claim' || url.pathname === '/release') && req.method === 'POST') {
        const body = await readBody(req);
        const keys = [...new Set((Array.isArray(body.keys) ? body.keys : []).map(k => String(k).toLowerCase()))].filter(validKey).slice(0, 50);
        if (!keys.length) return send(res, 400, { error: 'aucun personnage' }, cors);
        const owner = ownerOf(s);
        const r = url.pathname === '/claim'
          ? await guard(keys, 'claim', () => updateRegistry(reg => applyClaim(reg, keys, owner, s.characters), `Hiscores: register ${keys.join(', ')} (Battle.net)`), r => r.done)
          : await guard(keys, 'out', () => updateRegistry(reg => applyRelease(reg, keys, s.characters), `Hiscores: remove ${keys.join(', ')} (Battle.net)`), r => r.done);   // 14/12 : efface aussi la ligne de l'appli en attente
        if (url.pathname === '/release' && r.done.length) {
          NOEL_GIFTS.forget(r.done);
          for (const k of r.done) await deleteHistory(k).catch(() => {});
          await updateUploads(u => {
            const n = { ...u }; let changed = false;
            for (const k of r.done) if (n[k]) { delete n[k]; changed = true; }
            return { registry: n, changed };
          }, `Hiscores: remove Dropamine line of ${r.done.join(', ')}`).catch(() => {});
        }
        if (r.done?.length) AUDIT.log(url.pathname === '/claim' ? 'register' : 'unregister', s.battletag, r.done.join(', '));
        if (r.changed) refreshSite();
        return send(res, 200, { done: r.done, refused: r.refused }, cors);
      }
      if (url.pathname === '/upload' && req.method === 'POST') {
        const r = await uploadLine((await readBody(req, 128e3)).line, { characters: s.characters, get owner() { return ownerOf(s); }, battletag: s.battletag });   // upload.mjs (commun avec l'appli)
        if (r.error) return send(res, 400, { error: r.error }, cors);
        return send(res, 200, r, cors);
      }
      // objets recherchés choisis sur le site, pour un personnage du compte connecté
      if (url.pathname === '/hunt/save' && req.method === 'POST') {
        const body = await readBody(req), key = String(body.key ?? '').toLowerCase(), c = s.characters.get(key);
        if (!validKey(key) || !c) return send(res, 400, { error: 'not-yours' }, cors);
        if (c.level < 10) return send(res, 400, { error: 'level' }, cors);
        let out = null;
        const r = await guard([key], 'hunt', async absorb => {   // 14/12 : la liste du site passe après la ligne de l'appli en attente
          await updateRegistry(reg => applyClaim(reg, [key], ownerOf(s), s.characters), `Hiscores: register ${key} (Battle.net)`);
          return updateUploads(u => { const w = absorb(u, key); out = applyHuntEdit(w, key, body.items); return out.error ? { changed: false, error: out.error } : w === u ? out : { ...out, changed: true }; }, `Hiscores: wanted items of ${key} (site)`);
        });
        if (out?.error) return send(res, 400, { error: out.error }, cors);
        AUDIT.log('hunt', s.battletag, `${key} · ${out.hunt?.length ?? 0} objet(s)`);
        if (r.changed) refreshSite();
        return send(res, 200, { ok: true, hunt: out.hunt }, cors);
      }
      // Admin v3 : journal des erreurs et état de santé (admin seulement, jamais en cache)
      if (url.pathname === '/admin/addon' && req.method === 'GET') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        return send(res, 200, await addonData(), { ...cors, 'Cache-Control': 'no-store' });
      }
      // 09/12 (ADMIN 2.0) : liens streamer → guilde et cas à confirmer (streamers.mjs)
      if (url.pathname === '/admin/streamers' && req.method === 'GET') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        return send(res, 200, STREAMERS.view(), { ...cors, 'Cache-Control': 'no-store' });
      }
      // 15/12 (nuit, ADMIN 2.0 4.8) : chiffres animés (un appel toutes les 5 s) et journal unifié ; lecture seule
      if ((url.pathname === '/admin/live' || url.pathname === '/admin/events') && req.method === 'GET') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        const body = url.pathname === '/admin/events' ? EVENTS.since(url.searchParams.get('since')) : await liveData();
        return send(res, 200, body, { ...cors, 'Cache-Control': 'no-store' });
      }
      // 15/12 (ADMIN 2.0) : globe de la Vigie, régions et impulsions des fiches lues (vigie.mjs), lecture seule
      // 16/12 (CHEF, page DPS) : propositions tirées des notes de patch ; valider (avec un % et la spé) ou rejeter
      if (url.pathname === '/admin/patches' && req.method === 'GET') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        return send(res, 200, PATCHW.list(), { ...cors, 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/admin/patches/decide' && req.method === 'POST') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        const b = await readBody(req, 2000);
        const out = PATCHW.decide(String(b?.id ?? ''), { action: b?.action, pct: b?.pct, spec: b?.spec == null ? undefined : String(b.spec) });
        return send(res, out.error ? 400 : 200, out, { ...cors, 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/admin/cloudflare' && req.method === 'GET') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        return send(res, 200, await CF_STATS.get(), { ...cors, 'Cache-Control': 'no-store' });   // jamais d'exception ; 8 s au plus au tout premier appel
      }
      // 16/12 (CHEF, courbe ADMIN 2.0) : quota Warcraft Logs — consommation par heure (24 dernières), état du suivi, mesure WM complète
      if (url.pathname === '/admin/wcl' && req.method === 'GET') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        return send(res, 200, WCLT ? { hourly: WCLT.hourly(), tracker: WCLT.info(), measure: WCLM?.result() ?? null, dps: WCLD?.info() ?? null } : { hourly: [], tracker: null, measure: null }, { ...cors, 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/admin/vigie' && req.method === 'GET') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        return send(res, 200, await VIGIE_GET(url.searchParams.get('since')), { ...cors, 'Cache-Control': 'no-store' });
      }
      if ((url.pathname === '/admin/errors' || url.pathname === '/admin/health') && req.method === 'GET') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        const ns = { ...cors, 'Cache-Control': 'no-store' };
        if (url.pathname === '/admin/errors') {
          const p = url.searchParams;
          return send(res, 200, ERRORS.list({ level: p.get('level') || 'warn', source: p.get('source') || null, since: p.get('since') || '7d', q: (p.get('q') || '').slice(0, 80),
            seen: p.has('seen') ? p.get('seen') : null, limit: +p.get('limit') || 50, before: p.get('before') || null }), ns);
        }
        return send(res, 200, await health(), ns);
      }
      if ((url.pathname === '/admin/audience' || url.pathname === '/admin/journal') && req.method === 'GET') {
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        if (url.pathname === '/admin/audience') {
          const n = Math.max(1, Math.min(90, Math.floor(+url.searchParams.get('days') || 30)));
          return send(res, 200, { ...AUDIT.summary(n), pushSubs: Object.values(SUBS).reduce((k, l) => k + (l?.length ?? 0), 0), sessions: sessions.size }, cors);
        }
        const limit = Math.max(1, Math.min(2000, Math.floor(+url.searchParams.get('limit') || 300)));
        return send(res, 200, { entries: AUDIT.journal(limit, url.searchParams.get('type') || null) }, cors);
      }
      // Admin (page admin.html) : relancer un relevé, réglages du remplissage, guildes suivies, retirer un personnage
      if (url.pathname.startsWith('/admin/') && req.method === 'POST') {
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        const body = await readBody(req);
        AUDIT.log('admin', s.battletag, `${url.pathname.slice(7)} ${JSON.stringify(body).slice(0, 120)}`);
        if (url.pathname === '/admin/errors/seen') return send(res, 200, { ok: true, unseen: ERRORS.markSeen({ fp: typeof body.fp === 'string' ? body.fp : null, all: body.all === true }) }, { ...cors, 'Cache-Control': 'no-store' });
        if (url.pathname === '/admin/run') { await refreshSite(); return send(res, 200, { ok: true }, cors); }
        if (url.pathname === '/admin/streamers') { const r = await STREAMERS.act(body).catch(err => ({ error: 'indisponible', detail: String(err?.message ?? err).slice(0, 120) })); return send(res, r.error ? 400 : 200, r, { ...cors, 'Cache-Control': 'no-store' }); }
        if (url.pathname === '/admin/settings') {
          let out = null;
          const r = await SETTINGS.update(d => (out = applySettings(d, body)).error ? { changed: false } : out);   // disque du serveur : pas de commit, pas de run
          if (out?.error) return send(res, 400, { error: out.error }, cors);
          if ('relay' in body) bnet.setOn(out.registry.relay === 1);   // connexion : tout de suite
          if (r.changed) crawlWorker?.postMessage({ type: 'call', id: 0, fn: 'reloadSettings', args: [] });   // relevé : tout de suite aussi
          if ('statsCompute' in body) setStatsCompute(out.registry.statsCompute !== 0);   // interrupteur des calculs du fil des statistiques
          CLIENT_SET = out.registry;   // Dropamine Client : routes /client/* et /client/config, tout de suite
          if ('scoreDb' in body) setScoreDb(out.registry.scoreDb !== 0);
          if ('exportHours' in body) setExportHours(out.registry.exportHours);   // 10/12 : intervalle de l'export, tout de suite   // 03/12 : Score global dans un fichier à part (score-db.mjs)
          return send(res, 200, { ok: true, settings: out.registry, changed: !!r.changed }, cors);
        }
        if (url.pathname === '/admin/guild') {
          let out = null;
          const r = await updateFile('data/guilds.json', { guilds: [] }, d => (out = applyGuildFollow(d, body.key, !!body.follow)).error ? { changed: false } : out, `Hiscores: ${body.follow ? 'follow' : 'unfollow'} guild ${String(body.key ?? '')} (admin)`);
          if (out?.error) return send(res, 400, { error: out.error }, cors);
          if (r.changed) refreshSite();
          return send(res, 200, { ok: true, guilds: out.registry.guilds }, cors);
        }
        if (url.pathname === '/admin/hide') {
          const key = String(body.key ?? '').toLowerCase();
          if (!validKey(key)) return send(res, 400, { error: 'key' }, cors);
          const r = await guard([key], 'out', () => updateRegistry(reg => applyRelease(reg, [key], new Set([key])), `Hiscores: remove ${key} (admin)`), r => r.done);
          for (const k of r.done ?? []) await deleteHistory(k).catch(() => {});
          if (r.changed) refreshSite();
          return send(res, 200, { ok: true, done: r.done ?? [] }, cors);
        }
      }
      // Scout : la ligne de l'addon privé de l'administrateur → data/scouted.json (joueurs montrés en aperçu au relevé suivant)
      if (url.pathname === '/scout' && req.method === 'POST') {
        if (!isAdmin(s)) return send(res, 403, { error: 'admin' }, cors);
        const p = parseScoutLine((await readBody(req, 512e3)).line);   // jusqu'à ~5 000 joueurs
        if (p.error) return send(res, 400, { error: p.error }, cors);
        let out = null;
        const r = await updateFile('data/scouted.json', { players: {} }, d => (out = applyScout(d, p.region, p.players)), `Hiscores: scout (${p.players.length} players)`);
        AUDIT.log('scout', s.battletag, `${p.players.length} reçus, ${out?.added ?? 0} nouveaux`);
        if (r.changed) refreshSite();
        return send(res, 200, { ok: true, received: p.players.length, added: out?.added ?? 0, total: out?.total ?? 0 }, cors);
      }
      if (url.pathname === '/push/subscribe' && req.method === 'POST') {
        // 30/11 : abonnements joueurs seulement depuis le site ; l'appli admin a les siens (/admin/push/subscribe)
        if (req.headers.origin !== CFG.siteUrl) return send(res, 403, { error: 'abonnement admin : /admin/push/subscribe' }, cors);
        const { sub } = await readBody(req);
        if (!validSub(sub)) return send(res, 400, { error: 'abonnement invalide' }, cors);
        const r = addSub(SUBS, ownerOf(s), sub);
        if (r.error) return send(res, 503, { error: r.error }, cors);
        SUBS = r.store; subsSave(); AUDIT.log('push-on', s.battletag); rememberAdmin(s);
        return send(res, 200, { ok: true }, cors);
      }
      // cadre des notifications joueur (opt-in, 30/11) : seuls les types disponibles peuvent être activés (aujourd'hui : runs)
      if (url.pathname === '/push/prefs') {
        if (!s) return send(res, 401, { error: 'non connecté' }, cors);
        if (req.method === 'GET') return send(res, 200, playerPrefsView(PLAYER_PREFS[ownerOf(s)]), cors);
        if (req.method === 'POST') {
          const body = await readBody(req).catch(() => null);
          const p = Object.fromEntries(Object.entries(body?.types ?? {}).filter(([k, v]) => PLAYER_PUSH_TYPES[k]?.available && typeof v === 'boolean'));
          PLAYER_PREFS[ownerOf(s)] = normPlayerPrefs({ ...normPlayerPrefs(PLAYER_PREFS[ownerOf(s)]), ...p }); playerPrefsSave();
          return send(res, 200, playerPrefsView(PLAYER_PREFS[ownerOf(s)]), cors);
        }
      }
      if (url.pathname === '/push/unsubscribe' && req.method === 'POST') {
        const { endpoint } = await readBody(req);
        SUBS = removeSub(SUBS, String(endpoint ?? '')); subsSave();
        return send(res, 200, { ok: true }, cors);
      }
      // runs : créer (avec un de ses personnages), rejoindre, quitter (le créateur annule)
      if (url.pathname.startsWith('/runs/') && req.method === 'POST') {
        const body = await readBody(req), owner = ownerOf(s);
        const fn = url.pathname === '/runs/create' ? d => applyRunCreate(d, body, owner, s.characters, dungeonKeys())
          : url.pathname === '/runs/edit' ? d => applyRunEdit(d, body, owner, dungeonKeys())
          : url.pathname === '/runs/join' ? d => applyRunJoin(d, body, owner, s.characters) : d => applyRunLeave(d, body, owner);
        const before = structuredClone((await runsLoad()).runs?.find(x => x.id === body.id) ?? null);
        const r = await updateRuns(fn);
        if (r.error) return send(res, 400, { error: r.error }, cors);
        // notifications : l'organisateur (arrivées, départs), les inscrits (place libérée, groupe complet, annulation)
        const after = RUNS.runs?.find(x => x.id === (r.run?.id ?? body.id)) ?? null;
        AUDIT.log(url.pathname.slice(1).replace('/', '-'), s.battletag, `${after?.d ?? before?.d ?? ''} ${r.run?.id ?? body.id ?? ''}`.trim());
        if (before || after) notify(runEvents(before, after, owner, { dungeonName: dunName, isRaid: k => RAID_RE.test(k) })).catch(() => {});
        return send(res, 200, { ok: true, id: r.run?.id ?? body.id, cancelled: !!r.cancelled, runs: publicRuns(RUNS) }, cors);
      }
    }
    return send(res, 404, { error: 'introuvable' });
  } catch (err) {
    // 03/12 (revue de sécurité) : corps illisible ou trop gros (readBody) : erreur du client, jamais une erreur du service
    if ((err.status === 400 || err.status === 413) && !res.headersSent) return send(res, err.status, { error: err.message }, cors);
    console.error(new Date().toISOString(), req.method, url.pathname, err.message);
    ERRORS.record('error', 'http', err, { route: url.pathname, method: req.method });
    // Blizzard refuse (403, 429, réseau, relais en pause) : message dédié, sur le site ou sur /admin selon l'origine du login
    if (url.pathname === '/auth/callback') {
      const waitMin = err.bnetDown && crawl ? blizzardWaitMin((await Promise.race([crawl.call('status').catch(() => null), new Promise(r => setTimeout(r, 2000, null))]))?.blizzard) : null;
      return send(res, 302, '', { Location: loginBack(url, err.bnetDown ? 'blocked' : 'error', { waitMin }), 'Set-Cookie': [cookie('dto', '', 0)] });
    }
    return send(res, 500, { error: 'erreur du service' }, cors);
  }
});
// 16/12 (E3) : port pris entre la sonde et ici → noté, sortie sans rien sauvegarder (les fichiers sont ceux de l'instance vivante)
server.on('error', err => { if (err.code !== 'EADDRINUSE') throw err; try { EXITS.record('port occupé', { port: CFG.port }); } catch { /* disque */ } process.exit(1); });
server.listen(CFG.port, () => { LISTENING = true; startWorkers(); console.log(`api.dropamine.app à l'écoute sur le port ${CFG.port}`); });
