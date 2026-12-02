// Routes publiques /hs/* (lectures du relevé : classements, guildes, gains, fiches, stats, recherche).
// Partagées par le service (server.mjs) et l'API locale de développement (dev-api.mjs).
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { within } from './session-store.mjs';

// 02/12 (/hs/status muet pendant les calculs d'un bloc du relevé, 14:59 et 15:35) : statusWaitMs au plus, sinon le dernier état connu
// (stale: true, staleAt), sinon 503 ; le relevé occupé ne fait plus attendre la page d'état.
export const STATUS_WAIT_MS = 5e3;
export function hsRoutes({ getCrawl, send, cors, validKey, regions, statusWaitMs = STATUS_WAIT_MS }) {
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
// cache des réponses les plus demandées (classements, guildes, gains) : 500 entrées au plus, durée courte (≤ 10 min),
// donc jamais plus vieux que les règles Blizzard ; une même requête en cours n'est jamais relancée
const HS_CACHE = new Map(), HS_MAX = 500;
function hsCached(key, ttl, fn) {
  const hit = HS_CACHE.get(key);
  if (hit && Date.now() - hit.at < ttl * 1000) { HS_CACHE.delete(key); HS_CACHE.set(key, hit); return hit.p; }
  const p = Promise.resolve().then(fn).then(body => { const text = JSON.stringify(body); return { body, text, etag: etagOf(text), gz: gzipSync(text) }; });
  HS_CACHE.set(key, { at: Date.now(), p });
  p.catch(() => HS_CACHE.delete(key));
  while (HS_CACHE.size > HS_MAX) HS_CACHE.delete(HS_CACHE.keys().next().value);
  return p;
}
const intParam = (url, k, def, min, max) => { const v = Math.floor(+url.searchParams.get(k)); return url.searchParams.has(k) && Number.isFinite(v) && v >= min ? Math.min(v, max) : def; };
const rsParam = url => { const v = +url.searchParams.get('rs'); return [1, 2, 3, 15].includes(v) ? v : null; };
const facParam = url => { const f = url.searchParams.get('fac'); return f === 'ALLIANCE' || f === 'HORDE' ? f : null; };
const SKILL_RE = /^(score|total|level|defense|hk|kd|duels|hpk|pvprank|killingBlows|kills|quests|dungeons|flights|clog|ach|played|rsession|rday|rhour|rcombo|w[a-z0-9]{2,12}|p\d{2,4})$/;
// browser : durée de cache du navigateur (BROWSER_TTL) ; sans elle, au plus 120 s comme avant. ttl : cache interne (HS_CACHE), inchangé
async function sendHs(req, res, url, ttl, fn, browser = 0) {
  const r = await hsCached(url.pathname + '?' + [...url.searchParams].sort().map(([k, v]) => k + '=' + v).join('&'), ttl, fn);
  sendPublic(req, res, r.body, browser || Math.min(ttl, 120), r, browser);
}
const lookups = { hour: 0, n: 0, by: new Map() };   // quotas de la recherche directe chez Blizzard
const regionOf = url => REGIONS.includes(url.searchParams.get('r')) ? url.searchParams.get('r') : 'eu';
return async function crawlRoute(req, res, url) {
  // 02/12 (bouton « Rafraîchir », ouvert à tous) : POST /hs/refresh?k=<région>/<nom>-<nom de famille>
  if (url.pathname === '/hs/refresh' && req.method === 'POST') {
    const crawl = getCrawl();
    if (!crawl) { send(res, 503, { state: 'unavailable' }, cors); return true; }
    const k = String(url.searchParams.get('k') || '').toLowerCase();
    if (!validKey(k)) { send(res, 400, { state: 'notfound', error: 'clé' }, cors); return true; }
    const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket?.remoteAddress || '?';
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
  if (!url.pathname.startsWith('/hs/') || req.method !== 'GET') return false;
  const crawl = getCrawl();
  if (!crawl) { send(res, 503, { error: 'relevé indisponible' }, cors); return true; }
  const p = url.pathname;
  try {
    if (p === '/hs/status') {
      const fresh = crawl.call('status').then(st => { if (st) lastStatus = { st, at: Date.now() }; return st; });
      const st = await within(fresh, statusWaitMs, null);
      if (st) sendPublic(req, res, publicStatus(st), 30);
      else if (lastStatus) sendPublic(req, res, { ...publicStatus(lastStatus.st), stale: true, staleAt: new Date(lastStatus.at).toISOString() }, 5);
      else send(res, 503, { error: 'relevé occupé, réessayer dans un instant' }, { ...cors, 'Cache-Control': 'no-store' });
    }
    else if (p === '/hs/feed') { const f = await crawl.call('feed', Math.max(0, Math.floor(+url.searchParams.get('since') || 0))); sendPublic(req, res, { ...f, status: publicStatus(f?.status) }, 0); }
    else if (p === '/hs/all.gz') {
      // le fichier compressé tel quel (le proxy d'Infomaniak retire la compression HTTP « Content-Encoding »)
      const gz = Buffer.from(await crawl.call('allGz'));
      res.writeHead(200, { ...cors, 'Content-Type': 'application/gzip', 'Content-Length': gz.length, 'Cache-Control': 'public, max-age=300' }); res.end(gz);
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
      const c = await crawl.call('codex', url.searchParams.get('r') === 'all' ? 'all' : regionOf(url), rsq === '0' ? 0 : rsq === 'all' ? 'all' : rsParam(url));
      c ? sendPublic(req, res, c, BROWSER_TTL.codex, null, BROWSER_TTL.codex) : send(res, 503, { error: 'statistiques en préparation' }, { ...cors, 'Retry-After': '120' });
    }
    else if (p === '/hs/search') sendPublic(req, res, { results: await crawl.call('search', String(url.searchParams.get('q') || '').slice(0, 40), 20, rsParam(url)) }, 60);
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
      q: String(url.searchParams.get('q') || '').slice(0, 40), page: intParam(url, 'pg', 1, 1, 100000), per: intParam(url, 'per', 50, 10, 100) }), BROWSER_TTL.pending);
    else if (p === '/hs/compare') await sendHs(req, res, url, 600, () => crawl.call('compare', { region: regionOf(url) }));
    // 02/12 (accueil 2.0) : valeur du 10e, du 100e et du 1 000e par compétence ; 10 min en cache interne, 3 h dans le navigateur
    else if (p === '/hs/marks') await sendHs(req, res, url, 600, () => crawl.call('marks', { region: regionOf(url), rs: rsParam(url) }), BROWSER_TTL.rank);
    else if (p === '/hs/movers') await sendHs(req, res, url, 300, () => crawl.call('movers', { region: regionOf(url), rs: rsParam(url), n: intParam(url, 'n', 10, 1, 30) }));
    else if (p === '/hs/me-dash') {
      const keys = [...new Set(String(url.searchParams.get('k') || '').toLowerCase().split(',').map(s => s.trim()).filter(validKey))].slice(0, 10);
      if (!keys.length) { send(res, 400, { error: 'clé' }, cors); return true; }
      await sendHs(req, res, url, 60, async () => ({ chars: await crawl.call('meDash', keys) }));
    }
    else if (p === '/hs/guild') {
      const k = String(url.searchParams.get('k') || '').toLowerCase();
      if (!/^(eu|us|tw)\/[\p{L}\p{N}' -]{1,60}$/u.test(k)) { send(res, 400, { error: 'clé' }, cors); return true; }
      // full=1 : fiches complètes des membres lus (onglets Membres, Stats et Semaine de la page guilde) et rang de la guilde
      if (url.searchParams.get('full') === '1') await sendHs(req, res, url, 120, async () => ({ ...(await crawl.call('guild', k)), ...(await crawl.call('guildFull', k)) }));
      else sendPublic(req, res, await crawl.call('guild', k), 300);
    }
    // 02/12 (Forever Wrapped 2026) : carte de l'année d'un personnage ; 1 h en cache interne, 6 h dans le navigateur ; aucun appel Blizzard
    else if (p === '/hs/wrapped') {
      const k = String(url.searchParams.get('k') || '').toLowerCase();
      if (!validKey(k)) { send(res, 400, { error: 'clé' }, cors); return true; }
      const w = await hsCached('wrapped:' + k, 3600, () => crawl.call('wrapped', k));
      w.body ? sendPublic(req, res, w.body, BROWSER_TTL.wrapped, w, BROWSER_TTL.wrapped) : send(res, 404, { error: 'inconnu' }, cors);
    }
    else if (p === '/hs/char') {
      const k = String(url.searchParams.get('k') || '').toLowerCase();
      const c = validKey(k) ? await crawl.call('char', k) : null;
      if (c && url.searchParams.get('ranks') === '1') { c.ranks = await crawl.call('ranks', k); c.scoreParts = await crawl.call('scoreParts', k); }   // + détail du Score global   // rang dans chaque classement, dans son type
      if (c) crawl.call('seen', k).catch(() => {});   // 30/11 : fiche vue sur le site → relue chaque jour (sans attendre)
      c ? sendPublic(req, res, c, 300) : send(res, 404, { error: 'inconnu' }, cors);
    }
    else if (p === '/hs/lookup') {
      // recherche directe chez Blizzard (5 appels) : 10 par heure et par adresse, 300 par heure en tout
      const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || '?', hour = Math.floor(Date.now() / 3600e3);
      if (lookups.hour !== hour) { lookups.hour = hour; lookups.n = 0; lookups.by.clear(); }
      if (lookups.n >= 300 || (lookups.by.get(ip) || 0) >= 10) { send(res, 429, { error: 'trop de recherches, réessaie dans une heure' }, cors); return true; }
      const name = String(url.searchParams.get('n') || '').slice(0, 40);
      lookups.n++; lookups.by.set(ip, (lookups.by.get(ip) || 0) + 1);
      const c = await crawl.call('lookup', regionOf(url), name).catch(() => null);
      c ? sendPublic(req, res, c, 300) : send(res, 404, { error: 'introuvable' }, cors);
    }
    else if (p === '/hs/rank') {
      const pg = Math.max(1, Math.min(10000, Math.floor(+url.searchParams.get('pg') || 1)));
      sendPublic(req, res, await crawl.call('rank', regionOf(url), pg, 50), BROWSER_TTL.rank, null, BROWSER_TTL.rank);
    }
    else send(res, 404, { error: 'inconnu' }, cors);
  } catch (err) { send(res, 503, { error: 'relevé indisponible' }, cors); }
  return true;
}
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
