// Routes publiques /hs/* (lectures du relevé : classements, guildes, gains, fiches, stats, recherche).
// Partagées par le service (server.mjs) et l'API locale de développement (dev-api.mjs).
import { gzipSync } from 'node:zlib';
import { statSync, createReadStream, readFileSync, openSync, fstatSync, closeSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { within } from './session-store.mjs';
import { clientIp } from './ratelimit.mjs';
import { makeWrappedLatest, makeWrappedCount, LATEST_OUT } from './wrapped-latest.mjs';

// 02/12 (/hs/status muet pendant les calculs d'un bloc du relevé, 14:59 et 15:35) : statusWaitMs au plus, sinon le dernier état connu
// (stale: true, staleAt), sinon 503 ; le relevé occupé ne fait plus attendre la page d'état.
export const STATUS_WAIT_MS = 5e3;

// 03/12 (user : « prévoir une version cache et si ça rafraîchit pas on affiche la dernière ») : pendant une grosse écriture du relevé,
// le fil de lecture répondait en 12 à 30 s (503 pour la recherche). Chaque réponse est gardée :
// - fraîche (moins de ttl s) : servie telle quelle ;
// - plus ancienne : un nouveau calcul part (un seul à la fois par requête) ; sans réponse en SWR_WAIT_MS, la dernière réponse est servie
//   et le calcul continue en fond (il la remplace) ; s'il échoue, l'ancienne reste ;
// - jamais vue : on attend le calcul, comme avant.
// Mémoire : plafond par groupe (octets du texte et du gzip gardés), les moins récemment servies sortent d'abord. Au plus ≈ 70 Mo.
export const SWR_WAIT_MS = 1500;
export const HS_CAPS = { rank: 16e6, guilds: 8e6, guild: 10e6, search: 4e6, char: 16e6, medash: 8e6, heavy: 4e6, other: 12e6 };   // 15/12 : marks, movers, compare, pending sortis de « other »
// 15/12 (CHEF : accueil connecté en squelette, « infinite loading ») : la fiche et l'accueil connecté servent leur dernière réponse
// au bout de 0,5 s (et non 1,5 s) quand le calcul tarde ; elles sont gardées sur disque, donc servies aussi juste après un redémarrage.
// 15/12 soir (sonde prod DEV PERF : /hs/guilds à 1,5 s même à chaud, marks 1,53 s un tour sur deux) : listes et agrégats lourds servent
// leur copie expirée tout de suite (0 ms) et se rafraîchissent en fond ; le visiteur ne paie plus l'attente de 1,5 s.
export const HS_WAITS = { char: 500, medash: 500, guilds: 0, heavy: 0, rank: 0 };   // 15/12 (nuit, DEV PERF point 3) : classement expiré servi tout de suite
// 15/12 (prod, DEV PERF : /hs/marks et /hs/me-dash en 503 au bout de 30 s, même après le redémarrage) : une réponse jamais vue (ni en
// mémoire ni sur disque) n'est plus attendue jusqu'au délai du fil : au bout de HS_FIRST_MS, { pending: true, retryIn } (no-store), le
// calcul continue une seule fois par clé et sert l'appel suivant. Groupe « heavy » (marks, movers, compare, pending) gardé sur disque.
export const HS_FIRST_MS = 2000;
// 15/12 soir (DEV PERF : 10 appels pending de 2 s chacun pendant un calcul de 40 s) : si le calcul de la clé est déjà en vol, pending au
// bout de HS_FLY_MS seulement. HS_TIMES : durées des derniers calculs par groupe (/hs/status, champ hsCache), pour mesurer me-dash à froid.
export const HS_FLY_MS = 250, HS_TIMES = 20;
// 15/12 (DEV PERF : fiche avec rangs au p95 de 32 s sous charge) : les rangs d'une fiche attendus 1,5 s au plus ; au-delà, la fiche part
// avec les derniers rangs connus de ce personnage (ou sans rangs : le site les remplace par « — »), et le calcul continue pour la suivante.
// 15/12 (DEV PERF : file « accueil » jamais vidée) : des rangs calculés il y a moins de 10 min sont servis sans relancer de calcul.
export const RANKS_WAIT_MS = 1500, RANKS_KEEP = 5000, RANKS_FRESH_MS = 10 * 60e3;
export function makeRanksBound({ wait = RANKS_WAIT_MS, keep = RANKS_KEEP, fresh = RANKS_FRESH_MS, now = Date.now } = {}) {
  const last = new Map(), at = new Map(), pending = new Map();
  return {
    async get(k, fn) {
      if (last.has(k) && now() - at.get(k) < fresh) return { r: last.get(k), fresh: true };
      let p = pending.get(k);
      if (!p) {
        p = Promise.resolve().then(fn).then(r => { last.delete(k); last.set(k, r); at.set(k, now()); if (last.size > keep) { const o = last.keys().next().value; last.delete(o); at.delete(o); } return r; });
        pending.set(k, p); p.then(() => pending.delete(k), () => pending.delete(k));
      }
      let t; const late = new Promise(r => { t = setTimeout(r, wait, undefined); t.unref?.(); });
      const r = await Promise.race([p.catch(() => undefined), late]); clearTimeout(t);
      return r !== undefined ? { r, fresh: true } : { r: last.get(k) ?? null, fresh: false };
    },
    forget: k => { last.delete(k); at.delete(k); },
  };
}
// 03/12 (CHEF : « Données indisponibles » sur ?p=guild après le redémarrage) : sans réponse connue, le premier visiteur attendait le calcul
// complet (7 à 13 s pour les guildes). Les groupes PERSIST sont recopiés dans `file` (toutes les 10 min, s'il y a du neuf) et relus au
// démarrage, avec leur heure d'origine : périmées, elles sont servies après `wait` pendant que la réponse fraîche se calcule.
export const HS_PERSIST = ['rank', 'guilds', 'guild', 'char', 'medash', 'heavy'], HS_PERSIST_MAX_MS = 24 * 3600e3;
export function makeHsCache({ caps = HS_CAPS, wait = SWR_WAIT_MS, waits = HS_WAITS, now = Date.now, file = null, persist = HS_PERSIST, maxAge = HS_PERSIST_MAX_MS } = {}) {
  const groups = new Map();
  let dirty = false;
  const grp = name => groups.get(name) ?? groups.set(name, { name, map: new Map(), pending: new Map(), bytes: 0, cap: caps[name] ?? caps.other, ms: [] }).get(name);
  const timed = (G, t0) => { G.ms.push(now() - t0); if (G.ms.length > HS_TIMES) G.ms.shift(); };
  const msOf = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return { n: s.length, p50: s[s.length >> 1], max: s[s.length - 1] }; };
  const pack = body => { const text = JSON.stringify(body) ?? 'null'; return { body, text, etag: '"' + createHash('sha1').update(text).digest('base64url').slice(0, 20) + '"', gz: gzipSync(text) }; };
  function store(G, key, val) {
    const old = G.map.get(key); if (old) { G.bytes -= old.size; G.map.delete(key); }
    if (val.body == null) return;   // « inconnu » jamais gardé (une fiche lue ensuite doit apparaître tout de suite)
    const size = val.text.length + val.gz.length;
    G.map.set(key, { at: now(), val, size }); G.bytes += size; if (persist.includes(G.name)) dirty = true;
    for (const [k, e] of G.map) { if (G.bytes <= G.cap || G.map.size <= 1) break; G.map.delete(k); G.bytes -= e.size; }
  }
  return {
    get(group, key, ttl, fn, first = null) {
      const G = grp(group), e = G.map.get(key);
      if (e && now() - e.at < ttl * 1000) { G.map.delete(key); G.map.set(key, e); return Promise.resolve(e.val); }
      let p = G.pending.get(key);
      const flying = !!p;
      if (!p) {
        const t0 = now();
        p = Promise.resolve().then(fn).then(body => { timed(G, t0); const v = pack(body); store(G, key, v); return v; });
        G.pending.set(key, p); p.then(() => G.pending.delete(key), () => G.pending.delete(key));
      }
      if (!e) {
        if (!first) return p;
        // 15/12 (DEV PERF) : un calcul qui échoue (délai du fil de 30 s) pendant l'attente rend aussi pending, jamais 503
        const pend = { ...pack(first.body), pending: true };
        const ms = flying ? Math.min(first.flyMs ?? HS_FLY_MS, first.ms ?? HS_FIRST_MS) : first.ms ?? HS_FIRST_MS;
        return Promise.race([p.catch(() => pend), new Promise(r => { const t = setTimeout(r, ms, pend); t.unref?.(); })]);
      }
      G.map.delete(key); G.map.set(key, e);   // servie : reste parmi les récentes
      return Promise.race([p.catch(() => e.val), new Promise(r => { const t = setTimeout(r, waits[group] ?? wait, e.val); t.unref?.(); })]);
    },
    // 15/12 (CHEF) : retrait d'un joueur ou personnage délié : ses réponses gardées sortent tout de suite (mémoire ; disque au save suivant, forcé par l'appelant)
    forget(names, test) {
      let n = 0;
      for (const name of names) { const G = groups.get(name); if (!G) continue; for (const [k, e] of G.map) if (test(k)) { G.map.delete(k); G.bytes -= e.size; n++; } }
      if (n) dirty = true;
      return n;
    },
    stats: () => Object.fromEntries([...groups].map(([k, G]) => [k, { n: G.map.size, mo: Math.round(G.bytes / 1e5) / 10, pending: G.pending.size, ms: msOf(G.ms) }])),
    // une ligne par réponse : groupe, clé, heure, texte JSON (sans saut de ligne) ; fichier temporaire puis renommage
    async save(force = false) {
      if (!file || (!dirty && !force)) return 0;
      dirty = false;
      const out = [];
      for (const g of persist) for (const [k, e] of groups.get(g)?.map ?? []) if (!/[\t\n]/.test(k)) out.push(`${g}\t${k}\t${e.at}\t${e.val.text}\n`);
      await writeFile(file + '.tmp', out.join('')); await rename(file + '.tmp', file);
      return out.length;
    },
    load() {
      if (!file) return 0;
      let txt; try { txt = readFileSync(file, 'utf8'); } catch { return 0; }
      let n = 0;
      for (const line of txt.split('\n')) {
        const a = line.indexOf('\t'), b = line.indexOf('\t', a + 1), c = line.indexOf('\t', b + 1);
        if (c < 0) continue;
        const g = line.slice(0, a), k = line.slice(a + 1, b), at = +line.slice(b + 1, c), text = line.slice(c + 1);
        if (!persist.includes(g) || !(now() - at < maxAge)) continue;
        try { const v = pack(JSON.parse(text)); const G = grp(g); store(G, k, v); G.map.get(k).at = at; n++; } catch { /* ligne abîmée : ignorée */ }
      }
      dirty = false;
      return n;
    },
  };
}
// 03/12 (revue de sécurité) : clé du cache faite des seuls paramètres lus par les routes (avant : tous ; un paramètre inventé,
// &x=1, &x=2…, contournait le cache et relançait chaque fois une lecture du fil de lecture), valeurs coupées à 80 caractères.
// Même forme qu'avant (noms triés, k=v joints par &) : les réponses gardées sur disque (hs-cache.txt) restent valables au redémarrage.
// 03/12 (revue de sécurité) : en attente d'armurerie : 200 pages au plus (OFFSET profond = lecture de tout l'index du type)
export const PENDING_MAX_PAGE = 200;
export const HS_PARAMS = new Set(['r', 'rs', 'skill', 'k', 'cls', 'fac', 'pg', 'per', 'sort', 'est', 'low', 'm', 'q', 'full', 'n', 'ranks']);
export const hsKey = url => url.pathname + '?' + [...url.searchParams].filter(([k]) => HS_PARAMS.has(k)).sort().map(([k, v]) => k + '=' + String(v).slice(0, 80)).join('&');
// 15/12 (CHEF) : clés de personnage d'une réponse gardée : /hs/char?<clé>[&ranks=1] et /hs/me-dash?k=<clé>,<clé>… (cut : liste coupée à 80 caractères)
export const keysOfCached = key => { const v = key.slice(key.indexOf('?') + 1).replace(/^k=/, '').split('&')[0]; return { keys: v.split(','), cut: v.length >= 80 }; };
export function hsRoutes({ getCrawl, send, cors, validKey, regions, statusWaitMs = STATUS_WAIT_MS, ranksFile = null, ndjsonFile = null, ndjsonMaxAge = () => 0, guildLogs = null, cacheFile = null, latestFile = null, hiddenKeys = null, now = Date.now, charLive = null, extraStatus = () => null }) {
  let lastStatus = null;
const REGIONS = regions;
// réponses publiques du relevé (données de l'armurerie, comme le site) : ETag (304 si rien n'a changé), compressées si le client l'accepte
// 01/12 (site plus léger, go du user) : swr = stale-while-revalidate (le navigateur sert sa copie et revalide en fond, avec l'ETag)
const BROWSER_TTL = { rank: 3 * 3600, guilds: 3 * 3600, pending: 3 * 3600, codex: 24 * 3600, wrapped: 6 * 3600 };
function sendPublic(req, res, body, maxAge = 60, pre = null, swr = 0) {
  const text = pre?.text ?? JSON.stringify(body), etag = pre?.etag ?? etagOf(text);
  const h = { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${maxAge}${swr ? `, stale-while-revalidate=${swr}` : ''}`, ETag: etag };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
  if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) { res.writeHead(200, { ...h, 'Content-Encoding': 'gzip' }); return res.end(pre?.gz ?? gzipSync(text)); }
  res.writeHead(200, h); res.end(text);
}
const etagOf = text => '"' + createHash('sha1').update(text).digest('base64url').slice(0, 20) + '"';
// cache des réponses du relevé (classements, guildes, recherche, fiches…) : voir makeHsCache
const HS = makeHsCache({ file: cacheFile });
if (cacheFile) { try { const n = HS.load(); if (n) console.log(`cache des réponses : ${n} relues du disque`); } catch (err) { console.warn('cache des réponses :', err.message); } setInterval(() => HS.save().catch(err => console.warn('cache des réponses :', err.message)), 10 * 60e3).unref?.(); }
const hsCached = (key, ttl, fn, group = 'other', first = null) => HS.get(group, key, ttl, fn, first);
// 03/12 (bloc « Derniers Wrapped ») : derniers Wrapped consultés (wrapped-latest.mjs), relus au démarrage, réécrits toutes les 10 min
const LATEST = makeWrappedLatest({ file: latestFile, now });
// 03/12 (compteur de Wrapped) : personnages différents servis (wrapped-latest-count.json à côté) ; départ : le fichier, plus les clés de la bande
const COUNT = makeWrappedCount({ file: latestFile ? latestFile.replace(/\.json$/, '') + '-count.json' : null });
if (latestFile) {
  try { LATEST.load(); } catch (err) { console.warn('derniers Wrapped :', err.message); }
  try { COUNT.load(); for (const x of LATEST.list('all', Infinity)) COUNT.add(x.key); } catch (err) { console.warn('compteur de Wrapped :', err.message); }
  // 03/12 : écriture groupée chaque minute (avant : 10 min), seulement s'il y a du neuf
  setInterval(() => {
    LATEST.save().catch(err => console.warn('derniers Wrapped :', err.message));
    COUNT.save().catch(err => console.warn('compteur de Wrapped :', err.message));
  }, 60e3).unref?.();
}
// 03/12 (bug : icône de classe malgré un portrait 3D) : entrées sans portrait complétées en tâche de fond, jamais pendant la réponse.
// Le portrait est lu dans la fiche (render, cache média du relevé, celui de /w/ et de l'image d'aperçu) ; s'il manque, la fiche est
// notée « vue » (crawl.seen : média demandé chez Blizzard dans les limites du relevé : débit, régions ouvertes, plafond par jour),
// le portrait sera repris au passage suivant (45 s, 2 min, puis 10 min). Un seul passage à la fois, 4 clés au plus.
// 03/12 (eu/juana-balatro) : la page /w/ montre l'image /wrapped/<clé>.png, qui relit la fiche à chaque rendu (même source) ; le
// manque venait du délai : média lu juste après l'entrée, repris 10 min plus tard. Passage suivant programmé (minuterie) sans
// attendre une visite de la bande.
let filling = null, fillTimer = null;
const fillLater = () => {
  const d = LATEST.nextTry();
  if (d === null || fillTimer) return;
  fillTimer = setTimeout(() => { fillTimer = null; fillRenders(); }, Math.max(d, 5e3) + 1e3);
  fillTimer.unref?.();
};
const fillRenders = () => {
  const crawl = getCrawl();
  if (filling || !crawl) return filling;
  const keys = LATEST.pending(4);
  if (!keys.length) { fillLater(); return null; }
  filling = (async () => {
    for (const k of keys) {
      try {
        const c = await crawl.call('char', k);
        if (c?.render) LATEST.setRender(k, c.render); else if (c) crawl.call('seen', k).catch(() => {});
      } catch { /* fil de lecture occupé : nouvel essai plus tard */ }
    }
  })().finally(() => { filling = null; fillLater(); });
  return filling;
};
let hiddenLast = null;   // clés masquées par leur joueur (registre, optout) : la dernière liste lue si le registre ne répond pas en 1 s
const hiddenNow = async () => { if (!hiddenKeys) return null; const h = await within(Promise.resolve().then(hiddenKeys), 1e3, null).catch(() => null); if (h) hiddenLast = h; return hiddenLast; };
// les meilleurs d'une guilde, gardés 5 min (PHOTO_TTL) ; relus tout de suite si l'un d'eux vient d'être retiré du site, ou si la photo a fini après (since)
const PHOTO_SHOW = 20, photoTops = new Map(), PHOTO_TTL = 5 * 60e3, PHOTO_KEEP = 500;
function photoTop(crawl, k, hid, since, stat = 'score', only = null, set = 'top:' + stat) {
  const ck = k + '|' + set, c = photoTops.get(ck), now = Date.now();
  if (c && now - c.at < PHOTO_TTL && c.at > since && !c.t?.some(x => hid.has(x.key))) return c.p;
  const e = { at: now, t: null, p: null };
  e.p = (only ? crawl.call('guildTop', k, [...hid], stat, only) : crawl.call('guildTop', k, [...hid], stat)).then(t => e.t = t, err => { if (photoTops.get(ck) === e) photoTops.delete(ck); throw err; });
  photoTops.delete(ck); photoTops.set(ck, e);
  if (photoTops.size > PHOTO_KEEP) photoTops.delete(photoTops.keys().next().value);
  return e.p;
}
const GUILD_KEY = /^(eu|us|tw)\/[\p{L}\p{N}' -]{1,60}$/u;
const groupOf = path => ({ '/hs/rank': 'rank', '/hs/guilds': 'guilds', '/hs/guild': 'guild', '/hs/search': 'search', '/hs/char': 'char', '/hs/me-dash': 'medash', '/hs/marks': 'heavy', '/hs/movers': 'heavy', '/hs/compare': 'heavy', '/hs/pending': 'heavy' })[path] ?? 'other';
const intParam = (url, k, def, min, max) => { const v = Math.floor(+url.searchParams.get(k)); return url.searchParams.has(k) && Number.isFinite(v) && v >= min ? Math.min(v, max) : def; };
const rsParam = url => { const v = +url.searchParams.get('rs'); return [1, 2, 3, 15].includes(v) ? v : null; };
const facParam = url => { const f = url.searchParams.get('fac'); return f === 'ALLIANCE' || f === 'HORDE' ? f : null; };
const SKILL_RE = /^(score|total|level|defense|hk|kd|duels|hpk|pvprank|killingBlows|kills|quests|dungeons|flights|clog|ach|played|rsession|rday|rhour|rcombo|w[a-z0-9]{2,12}|p\d{2,4})$/;
// browser : durée de cache du navigateur (BROWSER_TTL) ; sans elle, au plus 120 s comme avant. ttl : cache interne (HS_CACHE), inchangé
// 15/12 (sonde prod de DEV PERF : /hs/guild?full=1 en 503 à 30 s, 29 s à froid) : page de guilde complète, même traitement
const FIRST = { medash: { body: { pending: true, retryIn: 2000 } }, heavy: { body: { pending: true, retryIn: 5000 } }, guild: { body: { pending: true, retryIn: 3000 } }, rank: { body: { pending: true, retryIn: 2000 } } };   // rank : 15/12 (nuit)
function sendPending(res, r) { res.writeHead(200, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(r.text); }
async function sendHs(req, res, url, ttl, fn, browser = 0) {
  const g = groupOf(url.pathname), r = await hsCached(hsKey(url), ttl, fn, g, FIRST[g]);
  if (r.pending) return sendPending(res, r);
  sendPublic(req, res, r.body, browser || Math.min(ttl, 120), r, browser);
}
const lookups = { hour: 0, n: 0, by: new Map() };   // quotas de la recherche directe chez Blizzard
const regionOf = url => REGIONS.includes(url.searchParams.get('r')) ? url.searchParams.get('r') : 'eu';
// 15/12 (CHEF) : fiches et accueils connectés gardés (mémoire et disque) d'un personnage retiré ou délié, effacés au moment même.
// Clés : /hs/char?<clé>[&ranks=1] et /hs/me-dash?k=<clé>,<clé>… ; une liste coupée à 80 caractères est effacée aussi (prudence).
const RANKS = makeRanksBound();
async function forgetChars(keys) {
  const ks = new Set(keys.map(k => String(k).toLowerCase()));
  for (const k of ks) RANKS.forget(k);
  await within(Promise.resolve(getCrawl()?.call('meForget', [...ks])), 2e3, null).catch(() => {});   // accueil connecté gardé par personnage dans le fil de lecture (2 s au plus)
  const n = HS.forget(['char', 'medash', 'other'], key => (key.startsWith('/hs/char?') || key.startsWith('/hs/me-dash?')) && (({ keys: l, cut }) => cut || l.some(k => ks.has(k)))(keysOfCached(key)));
  if (n) await HS.save(true).catch(err => console.warn('cache des réponses :', err.message));
  return n;
}
return Object.assign(async function crawlRoute(req, res, url) {
  // 02/12 (bouton « Rafraîchir », ouvert à tous) : POST /hs/refresh?k=<région>/<nom>-<nom de famille>
  if (url.pathname === '/hs/refresh' && req.method === 'POST') {
    const crawl = getCrawl();
    if (!crawl) { send(res, 503, { state: 'unavailable' }, cors); return true; }
    const k = String(url.searchParams.get('k') || '').toLowerCase();
    if (!validKey(k)) { send(res, 400, { state: 'notfound', error: 'clé' }, cors); return true; }
    const ip = clientIp(req);
    const r = await crawl.call('refresh', k, ip).catch(() => ({ state: 'unavailable' }));   // limite par adresse et par jour : dans le relevé (réglable dans l'admin)
    if (r) delete r.added;
    send(res, r?.state === 'busy' || r?.state === 'full' ? 429 : r?.state === 'unavailable' ? 503 : 200, r ?? { state: 'unavailable' }, { ...cors, 'Cache-Control': 'no-store' });
    return true;
  }
  // 02/12 : GET /hs/refresh?k= : état d'un rafraîchissement (queued pos eta | running | done | notfound | idle), jamais en cache
  if (url.pathname === '/hs/refresh' && req.method === 'GET') {
    const crawl = getCrawl(), k = String(url.searchParams.get('k') || '').toLowerCase();
    if (!crawl) { send(res, 503, { state: 'unavailable' }, cors); return true; }
    if (!validKey(k)) { send(res, 400, { state: 'notfound', error: 'clé' }, cors); return true; }
    send(res, 200, await crawl.call('refreshStatus', k).catch(() => ({ state: 'unavailable' })), { ...cors, 'Cache-Control': 'no-store' });
    return true;
  }
  // 14/12 (photo de guilde) : POST /hs/guildphoto?k=<région>/<guilde> met la guilde en file (guild-photo.mjs) ; GET : l'état, ne lance rien.
  // Les personnages retirés du site sont exclus ici à chaque réponse ; leur liste inconnue : rien n'est rendu
  if (url.pathname === '/hs/guildphoto' && (req.method === 'POST' || req.method === 'GET')) {
    const crawl = getCrawl(), k = String(url.searchParams.get('k') || '').toLowerCase(), done = (code, body) => { send(res, code, body, { ...cors, 'Cache-Control': 'no-store' }); return true; };
    if (!crawl) return done(503, { state: 'unavailable' });
    if (!GUILD_KEY.test(k)) return done(400, { state: 'notfound', error: 'clé' });
    // known / expected : « x/y personnages découverts », 20 au plus. Un personnage sans image chez Blizzard (lu, rien reçu) sort du nombre attendu
    // 16/12 (CHEF, photo de roster, contrat du 15/12) : set=roster:<raid> (joueurs vus sur les kills du raid) | kill:<id> (joueurs du kill),
    // lus par le suivi Warcraft Logs ; même réponse que top:*, jusqu'à 40 portraits ; inconnu → reason nodata
    const rm = /^(roster|kill):(.{1,80})$/.exec(String(url.searchParams.get('set') || '')), only = rm ? (guildLogs?.roster(k, rm[0]) ?? []) : null, SHOW = rm ? 40 : PHOTO_SHOW;
    const faces = t => { const has = (t ?? []).filter(x => x.render), todo = (t ?? []).filter(x => x.missing && !x.render).length; return { known: Math.min(SHOW, has.length), expected: Math.min(SHOW, has.length + todo), renders: has.map(x => x.render), bodies: has.map(x => x.body) }; };   // bodies : race et sexe (« 3M »), pour la taille de chacun sur la photo
    // 15/12 (contrat avec DEV SITE, photo « Top 20 by <stat> ») : set=top:<stat> (compétence du classement) ; inconnu → top:score.
    // Réponse : set (appliqué) et reason : complete | auto | click | nodata | limit | paused. Découverte automatique pour top:score seulement.
    const sm = /^top:(.+)$/.exec(String(url.searchParams.get('set') || '')), stat = sm && SKILL_RE.test(sm[1]) ? sm[1] : 'score', set = rm ? rm[0] : 'top:' + stat;
    const why = (r, f) => !f.expected && !f.known ? 'nodata' : f.known >= f.expected ? 'complete' : r.state === 'busy' || r.state === 'full' ? 'limit'
      : r.state === 'off' || r.state === 'paused' || r.state === 'halted' ? 'paused' : stat === 'score' && !rm ? 'auto' : 'click';
    const out = (r, t) => { const f = faces(t); return { ...r, ...f, missing: (t ?? []).filter(x => x.missing && !x.render).length, set, reason: t?.length ? why(r, f) : 'nodata' }; };
    try {
      if (rm && !only.length) return done(200, { state: 'notfound', set, reason: 'nodata' });
      const hid = await hiddenNow(); if (!hid) throw new Error('retraits inconnus');
      // GET (affichée à chaque visite d'une page de guilde) : les portraits déjà connus, quel que soit l'état ; missing : portraits jamais lus.
      // Relevé muet : l'état passe pour « idle », les portraits (fil de lecture) sont rendus quand même
      // en cours : relu au plus toutes les 3 s, pour que le compteur avance ; filtre : retiré pendant une lecture en cours
      const seen = async r => (await photoTop(crawl, k, hid, r.state === 'running' ? Date.now() - 3e3 : r.at ? Date.parse(r.at) : 0, stat, only, set))?.filter(x => !hid.has(x.key));
      if (req.method === 'GET') {
        const r = await within(crawl.call('guildPhotoStatus', k), 2e3, null).catch(() => null) ?? { state: 'idle' };
        if (r.state === 'unavailable') return done(503, r);
        const t = await seen(r);
        return done(200, out(r, t));
      }
      // auto=1 (ouverture de la page) : après les joueurs, droits à part ; toujours 200 avec les portraits connus, sauf réglage coupé
      if (url.searchParams.get('auto') === '1') {
        let t = await seen({}); if (!t) return done(200, { state: 'notfound', set, reason: 'nodata' });
        if (stat !== 'score' || rm) return done(200, out({ state: 'idle' }, t));   // pas de découverte automatique hors top:score
        const need = t.filter(x => x.missing && !x.render).map(x => x.key), r = await crawl.call('guildPhotoAuto', k, clientIp(req), need);
        if (r.state === 'unavailable') return done(503, r);
        if (need.length && r.state !== 'queued') t = await seen(r);
        return done(200, out(r, t));
      }
      const t = await photoTop(crawl, k, hid, Infinity, stat, only, set); if (!t) return done(200, { state: 'notfound', set, reason: 'nodata' });
      const r = await crawl.call('guildPhoto', k, clientIp(req), t.filter(x => x.missing).map(x => x.key));
      return done(r.state === 'busy' || r.state === 'full' ? 429 : r.state === 'unavailable' ? 503 : 200, r.state === 'done' ? out(r, t) : { ...r, set, reason: why(r, faces(t)) });
    } catch { return done(503, { state: 'unavailable' }); }
  }
  // 16/12 (CHEF, contrat du 15/12) : GET /hs/guildlogs?k=<région>/<guilde> → { raids: [{ id, name, size, done, of, kills: [{ id, boss, at, size, first, url }] }] },
  // kills du plus récent au plus ancien (suivi Warcraft Logs : seuls les rapports lus) ; inconnue → { raids: [] }
  if (url.pathname === '/hs/guildlogs' && req.method === 'GET') {
    const k = String(url.searchParams.get('k') || '').toLowerCase();
    if (!GUILD_KEY.test(k)) { send(res, 400, { error: 'clé' }, cors); return true; }
    send(res, 200, guildLogs?.view(k) ?? { raids: [] }, { ...cors, 'Cache-Control': 'public, max-age=300' });
    return true;
  }
  if (!url.pathname.startsWith('/hs/') || req.method !== 'GET') return false;
  // 03/12 : GET /hs/wrapped-latest?r=eu|us|all : 12 derniers Wrapped consultés (instantanés en mémoire), 60 s ; ne lit pas le relevé
  if (url.pathname === '/hs/wrapped-latest') {
    const r = ['eu', 'us'].includes(url.searchParams.get('r')) ? url.searchParams.get('r') : 'all';
    const v = await hsCached('wrapped-latest:' + r, 60, async () => { fillRenders(); const hid = await hiddenNow(); return { items: LATEST.list(r, LATEST_OUT, hid), total: COUNT.total(hid) }; }, 'other');
    sendPublic(req, res, v.body, 60, v);
    return true;
  }
  const crawl = getCrawl();
  if (!crawl) { send(res, 503, { error: 'relevé indisponible' }, cors); return true; }
  const p = url.pathname;
  try {
    if (p === '/hs/status') {
      const fresh = crawl.call('status').then(st => { if (st) lastStatus = { st, at: Date.now() }; return st; });
      const st = await within(fresh, statusWaitMs, null);
      const extra = { ...(() => { try { return extraStatus(); } catch { return null; } })(), hsCache: HS.stats() };   // 15/12 soir : tailles et durées des calculs par groupe
      if (st) sendPublic(req, res, { ...publicStatus(st), ...extra }, 30);
      else if (lastStatus) sendPublic(req, res, { ...publicStatus(lastStatus.st), ...extra, stale: true, staleAt: new Date(lastStatus.at).toISOString() }, 5);
      else send(res, 503, { error: 'relevé occupé, réessayer dans un instant' }, { ...cors, 'Cache-Control': 'no-store' });
    }
    else if (p === '/hs/feed') { const f = await crawl.call('feed', Math.max(0, Math.floor(+url.searchParams.get('since') || 0))); sendPublic(req, res, { ...f, status: publicStatus(f?.status) }, 0); }
    else if (p === '/hs/all.gz') {
      // le fichier compressé tel quel (le proxy d'Infomaniak retire la compression HTTP « Content-Encoding »)
      // 15/12 (mémoire) : { file } → lu sur le disque, ouvert avant d'être mesuré (un nouvel export renommé pendant l'envoi ne coupe rien) ;
      // un Buffer (local, essais) : envoyé tel quel
      const v = await crawl.call('allGz'), head = n => ({ ...cors, 'Content-Type': 'application/gzip', 'Content-Length': n, 'Cache-Control': 'public, max-age=300' });
      if (v?.file) {
        let fd = null, s = null; try { fd = openSync(v.file, 'r'); s = fstatSync(fd); } catch { s = null; }
        if (!s?.size) { if (fd != null) try { closeSync(fd); } catch {} send(res, 503, { error: 'export absent' }, { ...cors, 'Cache-Control': 'no-store' }); }
        else { res.writeHead(200, head(s.size)); createReadStream(null, { fd }).on('error', () => res.destroy()).pipe(res); }
      } else { const gz = Buffer.from(v); res.writeHead(200, head(gz.length)); res.end(gz); }
    }
    else if (p === '/hs/all.ndjson.gz') {
      // 12/12 (rg19) : export allégé, une fiche par ligne (export-format.mjs), écrit par le fil des statistiques avec all.gz ; absent ou
      // trop vieux (plus vieux que la durée de garde d'all.gz) : 404, le build lit alors /hs/all.gz. Ouvert avant d'être mesuré : même fichier
      let fd = null, s = null;
      try { if (ndjsonFile) { fd = openSync(ndjsonFile, 'r'); s = fstatSync(fd); } } catch { s = null; }
      if (!s || !s.size || Date.now() - s.mtimeMs > ndjsonMaxAge()) { if (fd != null) closeSync(fd); send(res, 404, { error: 'pas encore de fichier' }, { ...cors, 'Cache-Control': 'no-store' }); }
      else {
        res.writeHead(200, { ...cors, 'Content-Type': 'application/gzip', 'Content-Length': s.size, 'Cache-Control': 'public, max-age=300' });
        const f = createReadStream(null, { fd }); res.on('close', () => f.destroy()); f.on('error', () => res.destroy()).pipe(res);
      }
    }
    else if (p === '/hs/ranks.gz') {
      // 03/12 (GO du user) : les 1 000 premiers de chaque classement, fichier écrit par le fil des statistiques après chaque recalcul
      // de 6 h (ranks-export.mjs), servi tel quel ; absent (avant le premier recalcul) : 404, le site lit alors l'API
      let s = null; try { s = ranksFile ? statSync(ranksFile) : null; } catch { s = null; }
      if (!s) send(res, 404, { error: 'pas encore de fichier' }, { ...cors, 'Cache-Control': 'no-store' });
      else {
        const etag = `"r${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}"`;
        if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ...cors, ETag: etag }); res.end(); }
        else { res.writeHead(200, { ...cors, 'Content-Type': 'application/gzip', 'Content-Length': s.size, 'Cache-Control': 'public, max-age=300', ETag: etag }); createReadStream(ranksFile).on('error', () => res.destroy()).pipe(res); }
      }
    }
    else if (p === '/hs/stats') {
      const s = await crawl.call('stats', regionOf(url), rsParam(url));
      // null : premier calcul pas encore fini (quelques minutes après un premier démarrage)
      s ? sendPublic(req, res, s, 600) : send(res, 503, { error: 'statistiques en préparation' }, { ...cors, 'Retry-After': '120' });
    }
    else if (p === '/hs/codex') {
      // Codex : stats, niveaux 1 à 60, connus par type, mur, semaine, centiles, face-à-face ; une seule réponse, depuis le cache
      // 01/12 : rs=0 (type « inconnu » : guilde pas encore sondée) servi tel quel, pour le Codex seulement
      // 01/12 (Codex « Monde ») : r=all (toutes les régions) et rs=all (tous les types), sommes du même cache
      const rsq = url.searchParams.get('rs');
      // 03/12 (revue de sécurité : Codex Monde ouvert aux visiteurs) : réponse assemblée et compressée une fois par minute et par
      // (région, type), plus à chaque appel (160 à 230 Ko de JSON) ; seules les valeurs reconnues font une clé
      const reg = url.searchParams.get('r') === 'all' ? 'all' : regionOf(url), rs = rsq === '0' ? 0 : rsq === 'all' ? 'all' : rsParam(url);
      const c = await hsCached(`codex:${reg}:${rs}`, 60, () => crawl.call('codex', reg, rs), 'other');
      c.body ? sendPublic(req, res, c.body, BROWSER_TTL.codex, c, BROWSER_TTL.codex) : send(res, 503, { error: 'statistiques en préparation' }, { ...cors, 'Retry-After': '120' });
    }
    else if (p === '/hs/search') await sendHs(req, res, url, 60, async () => ({ results: await crawl.call('search', String(url.searchParams.get('q') || '').slice(0, 40), 20, rsParam(url)) }));
    else if (p === '/hs/rsinfo') await sendHs(req, res, url, 600, () => crawl.call('rsinfo', regionOf(url)));
    else if (p === '/hs/rank' && ['skill', 'rs', 'k', 'cls', 'fac', 'per', 'sort', 'est', 'low'].some(x => url.searchParams.has(x))) {
      // classement complet par compétence, région et type de royaume (pagination, ou page d'un personnage avec k=)
      const skill = String(url.searchParams.get('skill') || 'total'), k = String(url.searchParams.get('k') || '').toLowerCase();
      if (!SKILL_RE.test(skill) || (k && !validKey(k))) { send(res, 400, { error: 'paramètre' }, cors); return true; }
      await sendHs(req, res, url, 60, () => crawl.call('rankList', { region: regionOf(url), rs: rsParam(url), skill, cls: intParam(url, 'cls', null, 1, 20),
        fac: facParam(url), page: intParam(url, 'pg', 1, 1, 100000), per: intParam(url, 'per', 50, 10, 100), k: k || null,
        // sort=g1|g7 : meilleurs gains dans cette compétence ; est=1 : armes ou Défense estimées (sans rang)
        sort: ['g1', 'g7'].includes(url.searchParams.get('sort')) ? url.searchParams.get('sort') : null, est: url.searchParams.get('est') === '1' && /^(w|defense$)/.test(skill),   // armes ou Défense estimées (30/11)
        low: url.searchParams.get('low') === '1' }), BROWSER_TTL.rank);   // low=1 : seulement les niveaux 10 à 59 (catégorie Leveling)
    }
    else if (p === '/hs/guilds' && ['skill', 'cls', 'sort'].some(x => url.searchParams.has(x))) {
      // classement des guildes par compétence (moyenne de leurs 10 meilleurs membres), filtres classe et faction, meilleurs gains
      const skill = String(url.searchParams.get('skill') || 'total');
      if (!SKILL_RE.test(skill)) { send(res, 400, { error: 'paramètre' }, cors); return true; }
      await sendHs(req, res, url, 300, () => crawl.call('guildSkills', { region: regionOf(url), rs: rsParam(url), skill, cls: intParam(url, 'cls', null, 1, 20), fac: facParam(url),
        q: String(url.searchParams.get('q') || '').slice(0, 40), sort: ['g1', 'g7'].includes(url.searchParams.get('sort')) ? url.searchParams.get('sort') : null,
        page: intParam(url, 'pg', 1, 1, 10000), per: intParam(url, 'per', 50, 10, 100) }), BROWSER_TTL.guilds);
    }
    else if (p === '/hs/guilds') {
      const m = String(url.searchParams.get('m') || 'total');
      await sendHs(req, res, url, 120, () => crawl.call('guilds', { region: regionOf(url), rs: rsParam(url), m: ['total', 'avg', 'l60', 'hk', 'prof', 'members', 'g7'].includes(m) ? m : 'total',
        q: String(url.searchParams.get('q') || '').slice(0, 40), fac: facParam(url), page: intParam(url, 'pg', 1, 1, 10000), per: intParam(url, 'per', 50, 10, 100) }), BROWSER_TTL.guilds);
    }
    // page Stats : mur du maximum, compétence de la semaine (k= : ta place), centiles, face-à-face des types de royaume
    else if (p === '/hs/wall') await sendHs(req, res, url, 300, () => crawl.call('wall', { region: regionOf(url), rs: rsParam(url) }));
    else if (p === '/hs/weekskill') {
      const k = String(url.searchParams.get('k') || '').toLowerCase();
      if (k && !validKey(k)) { send(res, 400, { error: 'clé' }, cors); return true; }
      await sendHs(req, res, url, 300, () => crawl.call('weekSkill', { region: regionOf(url), rs: rsParam(url), k: k || null }));
    }
    else if (p === '/hs/quantiles') await sendHs(req, res, url, 600, () => crawl.call('quantiles', { region: regionOf(url), rs: rsParam(url) }));
    // en attente d'armurerie : connus par les listes de guilde, jamais lus en détail (par niveau, par type de royaume)
    else if (p === '/hs/pending') await sendHs(req, res, url, 300, () => crawl.call('pending', { region: regionOf(url), rs: rsParam(url), cls: intParam(url, 'cls', null, 1, 20), fac: facParam(url),
      q: String(url.searchParams.get('q') || '').slice(0, 40), page: intParam(url, 'pg', 1, 1, PENDING_MAX_PAGE), per: intParam(url, 'per', 50, 10, 100) }), BROWSER_TTL.pending);
    else if (p === '/hs/compare') await sendHs(req, res, url, 600, () => crawl.call('compare', { region: regionOf(url) }));
    // 02/12 (accueil 2.0) : valeur du 10e, du 100e et du 1 000e par compétence ; 10 min en cache interne, 3 h dans le navigateur
    else if (p === '/hs/marks') await sendHs(req, res, url, 600, () => crawl.call('marks', { region: regionOf(url), rs: rsParam(url) }), BROWSER_TTL.rank);
    // 10/12 : gains du jour et de la semaine (changent au fil des lectures, pas à la minute) : 30 min en cache au lieu de 5 ; le 1er calcul
    // lit à froid les fiches de tous ceux qui ont progressé (1,2 s en prod), une fois par demi-heure et par région au lieu de 6
    else if (p === '/hs/movers') await sendHs(req, res, url, 1800, () => crawl.call('movers', { region: regionOf(url), rs: rsParam(url), n: intParam(url, 'n', 10, 1, 30) }));
    else if (p === '/hs/me-dash') {
      const keys = [...new Set(String(url.searchParams.get('k') || '').toLowerCase().split(',').map(s => s.trim()).filter(validKey))].slice(0, 10);
      if (!keys.length) { send(res, 400, { error: 'clé' }, cors); return true; }
      await sendHs(req, res, url, 120, async () => ({ chars: await crawl.call('meDash', keys) }));   // 15/12 : 2 min (DEV PERF), la dernière servie au-delà (HS_WAITS)
    }
    else if (p === '/hs/guild') {
      const k = String(url.searchParams.get('k') || '').toLowerCase();
      if (!GUILD_KEY.test(k)) { send(res, 400, { error: 'clé' }, cors); return true; }
      // full=1 : fiches complètes des membres lus (onglets Membres, Stats et Semaine de la page guilde) et rang de la guilde
      if (url.searchParams.get('full') === '1') await sendHs(req, res, url, 120, async () => ({ ...(await crawl.call('guild', k)), ...(await crawl.call('guildFull', k)) }));
      // 15/12 soir (sonde DEV PERF : 12 à 20 s à froid sur 6 tours de 12) : même pending rapide que full=1
      else { const g = await hsCached('/hs/guild?' + k, 300, () => crawl.call('guild', k), 'guild', FIRST.guild); g.pending ? sendPending(res, g) : sendPublic(req, res, g.body, 300, g); }
    }
    // 02/12 (Forever Wrapped 2026) : carte de l'année d'un personnage ; 1 h en cache interne, 6 h dans le navigateur ; aucun appel Blizzard
    else if (p === '/hs/wrapped') {
      const k = String(url.searchParams.get('k') || '').toLowerCase();
      if (!validKey(k)) { send(res, 400, { error: 'clé' }, cors); return true; }
      const w = await hsCached('wrapped:' + k, 3600, () => crawl.call('wrapped', k), 'other');
      if (w.body) { if (LATEST.seen(k, w.body)) COUNT.add(k); if (!w.body.render) fillRenders(); }   // 03/12 : Wrapped consulté (l'image .png ne passe pas ici) ; portrait complété en fond
      // 03/12 (eu/juana-balatro) : réponse gardée 1 h d'avant la lecture du média : portrait complété depuis la bande s'il est connu
      const late = w.body && !w.body.render ? LATEST.renderOf(k) : null;
      if (late) sendPublic(req, res, { ...w.body, render: late }, BROWSER_TTL.wrapped, null, BROWSER_TTL.wrapped);
      else w.body ? sendPublic(req, res, w.body, BROWSER_TTL.wrapped, w, BROWSER_TTL.wrapped) : send(res, 404, { error: 'inconnu' }, cors);
    }
    else if (p === '/hs/char') {
      const k = String(url.searchParams.get('k') || '').toLowerCase();
      const ranks = url.searchParams.get('ranks') === '1';
      // 03/12 : ttl 0 : toujours relue (fraîche dès que le fil de lecture répond en 1,5 s), la dernière servie sinon
      const r = validKey(k) ? await hsCached('/hs/char?' + k + (ranks ? '&ranks=1' : ''), 0, async () => {
        const c = await crawl.call('char', k);
        if (c && ranks) {   // 15/12 : rangs et détail du Score attendus 1,5 s au plus (RANKS_WAIT_MS)
          const g = await RANKS.get(k, async () => ({ ranks: await crawl.call('ranks', k), scoreParts: await crawl.call('scoreParts', k) }));
          if (g.r) { c.ranks = g.r.ranks; c.scoreParts = g.r.scoreParts; }
          if (!g.fresh) c.ranksLate = true;
        }   // + détail du Score global   // rang dans chaque classement, dans son type
        return c;
      }, 'char') : null;
      if (r?.body) crawl.call('seen', k).catch(() => {});   // 30/11 : fiche vue sur le site → relue chaque jour (sans attendre)
      // 09/12 (encadré « En live ») : personnage relié à un streamer → live (objet en direct, null hors ligne), réponse gardée 2 min seulement ;
      // personnage relié à aucun streamer : réponse inchangée (pas de champ live, 5 min)
      let lv; try { lv = r?.body && charLive ? charLive(k) : undefined; } catch { lv = undefined; }
      if (r?.body && lv !== undefined) sendPublic(req, res, { ...r.body, live: lv }, 120);
      else r?.body ? sendPublic(req, res, r.body, 300, r) : send(res, 404, { error: 'inconnu' }, cors);
    }
    else if (p === '/hs/lookup') {
      // recherche directe chez Blizzard (5 appels) : 10 par heure et par adresse, 300 par heure en tout
      const ip = clientIp(req), hour = Math.floor(Date.now() / 3600e3);
      if (lookups.hour !== hour) { lookups.hour = hour; lookups.n = 0; lookups.by.clear(); }
      if (lookups.n >= 300 || (lookups.by.get(ip) || 0) >= 10) { send(res, 429, { error: 'trop de recherches, réessaie dans une heure' }, cors); return true; }
      const name = String(url.searchParams.get('n') || '').slice(0, 40);
      lookups.n++; lookups.by.set(ip, (lookups.by.get(ip) || 0) + 1);
      const c = await crawl.call('lookup', regionOf(url), name).catch(() => null);
      c ? sendPublic(req, res, c, 300) : send(res, 404, { error: 'introuvable' }, cors);
    }
    else if (p === '/hs/rank') {
      const pg = Math.max(1, Math.min(10000, Math.floor(+url.searchParams.get('pg') || 1)));
      const r = await hsCached('/hs/rank?' + regionOf(url) + '&' + pg, 60, () => crawl.call('rank', regionOf(url), pg, 50), 'rank');
      sendPublic(req, res, r.body, BROWSER_TTL.rank, r, BROWSER_TTL.rank);
    }
    else send(res, 404, { error: 'inconnu' }, cors);
  } catch (err) { send(res, 503, { error: 'relevé indisponible' }, cors); }
  return true;
}, { forget: forgetChars });
}

// état public du relevé : sans le relais (adresse, sortie), visible seulement dans l'admin (/admin/health)
export function publicStatus(st) {
  if (!st) return st;
  let out = st;
  if (st.blizzard?.relay) { const { relay, ...blizzard } = st.blizzard; out = { ...out, blizzard }; }
  if (st.autopilot?.egress) out = { ...out, autopilot: { ...st.autopilot, egress: { ok: !!st.autopilot.egress.ok } } };
  if (st.hardcore) { const { hardcore, ...rest } = out; out = rest; }
  if (st.queue) { const { top, topToday, ...queue } = st.queue; out = { ...out, queue }; }   // 02/12 : adresses des demandeurs : admin seulement   // préparation Hardcore : rien de public   // adresses : admin seulement (/admin/health)
  return out;
}
