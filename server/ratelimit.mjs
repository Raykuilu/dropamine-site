import { ADMIN_ICONS } from './admin-icons.mjs';
// 16/12 (DEV PERF) : seules les icônes de la liste fermée échappent au compteur ; tout autre nom sous /admin/icons/ reste compté
const ADMIN_ICON_PATHS = new Set(Object.keys(ADMIN_ICONS).map(n => '/admin/icons/' + n));
// Limite de débit, par adresse IP, fenêtre fixe de 60 s. Trois compteurs séparés :
// - « fréquent » (120 / min) : lectures du site appelées souvent (classements, recherche, flux, visites) ;
// - « admin » (120 / min, depuis le 28/11) : /me, /admin/* et les états lus par l'admin (/hs/status, /hs/stats, /hs/codex) ;
//   l'admin v3 fait ~20 requêtes par chargement, deux chargements dans la minute dépassaient l'ancien plafond de 40 ;
// - « normal » (40 / min) : tout le reste.
// Le code statique de l'admin (la page et ses modules, sans données) n'est pas compté.
// 02/12 : /health (sonde de vie du site : un 429 y était lu « serveur muet » / « Battle.net indisponible ») et les requêtes
// OPTIONS (pré-vols CORS, sans travail) ne sont pas comptés non plus. Au premier refus, les chemins les plus demandés de la
// minute sont rendus (journal), pour savoir ce qui a rempli le compteur.
import { isCloudflare, cfClient } from './cloudflare-ip.mjs';
const FREQUENT = new Set(['/runs', '/hs/search', '/hs/feed', '/hit', '/hs/rank', '/hs/guilds', '/hs/movers', '/hs/me-dash', '/hs/rsinfo', '/hs/char',
  '/hs/guild', '/hs/wall', '/hs/weekskill', '/hs/quantiles', '/hs/compare', '/hs/pending', '/hs/wrapped-latest',
  '/config/env.js']);   // 10/12 (audit) : env.js est chargé par chaque page du site (40 / min touchait les captures multi-résolutions et les box partagées)
const ADMIN = new Set(['/me', '/hs/status', '/hs/stats', '/hs/codex']);
// 03/12 (revue de sécurité) : « coûteux » (60 / min) : lectures lentes du fil de lecture ou rendu d'image, une par adresse et par
// paramètres différents (le cache ne protège pas d'une boucle sur des clés variées) : page guilde complète, Wrapped, fiche avec
// rangs, en attente d'armurerie, recherche chez Blizzard, image d'aperçu
export const LIMITS = { f: 120, a: 120, n: 40, h: 60, c: 60 };   // h : 60 (CHEF : amis derrière une même box ou un NAT mobile)
// c (14/12) : /client/* à part : l'appli interroge /client/token toutes les 3 s pendant la liaison (20 / min sur les 40 de toute la box)
const heavy = (path, search) => path === '/hs/wrapped' || path === '/hs/pending' || path === '/hs/lookup' || path === '/hs/guildphoto' || /^\/wrapped\/(eu|us|tw)\/[^/]+\.png$/.test(path)
  || (path === '/hs/guild' && search?.get?.('full') === '1') || (path === '/hs/char' && search?.get?.('ranks') === '1');

// 03/12 (revue de sécurité : 45 requêtes à adresses inventées passaient toutes, plafond 40) : la 1re entrée de X-Forwarded-For vient
// du client et peut être inventée ; la bonne est celle ajoutée par le proxy d'Infomaniak, à droite. Adresses privées (sauts internes)
// sautées. Faute de pouvoir lire l'en-tête complet en prod avant le déploiement (CHEF : « si le dernier est un proxy, tout le site
// tombe en 429 »), le choix se fait sur le trafic réel : un visiteur ordinaire n'envoie pas l'en-tête, donc une seule entrée
// publique ; si presque toutes les requêtes (≥ 90 %) en ont deux ou plus, le proxy ajoute un saut public à lui → on prend celle
// d'avant. Un attaquant ne peut pas fausser cette part (elle porte sur tout le trafic). Avant les SAMPLE premières requêtes : la 1re
// entrée, comme avant (jamais pire qu'aujourd'hui). Recalculé sur chaque fenêtre de WINDOW requêtes ; onMode à chaque changement.
const PRIVATE = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:|fe80:|::ffff:(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/i;
export function makeClientIp({ sample = 50, window = 1000, share = 0.9, onMode = null } = {}) {
  let mode = 'first', n = 0, multi = 0, decided = false;
  const ip = req => {
    const parts = String(req?.headers?.['x-forwarded-for'] ?? '').split(',').map(s => s.trim()).filter(Boolean);
    const pub = parts.filter(p => !PRIVATE.test(p));
    // 04/12 (Cloudflare) : pair = l'entrée ajoutée par le proxy d'Infomaniak (la dernière ; l'avant-dernière en mode « hop »),
    // ou la socket sans en-tête. Pair dans les plages Cloudflare : CF-Connecting-IP, hors des statistiques du mode (sinon ce
    // trafic à 2 entrées publiques ferait passer en « hop » et laisserait choisir une entrée inventée aux requêtes directes)
    const peer = pub.length ? pub[mode === 'hop' && pub.length >= 2 ? pub.length - 2 : pub.length - 1] : parts.length ? null : req?.socket?.remoteAddress;
    if (peer && isCloudflare(peer)) { const cf = cfClient(req); if (cf) return cf.slice(0, 64); }
    n++; if (pub.length >= 2) multi++;
    if ((!decided && n >= sample) || n >= window) {
      const next = multi / n >= share ? 'hop' : 'last', was = mode;
      mode = next; decided = true;
      if (next !== was) onMode?.({ mode: next, was, n, multi });
      n = 0; multi = 0;
    }
    const pick = !pub.length ? null : mode === 'first' ? pub[0] : mode === 'hop' && pub.length >= 2 ? pub[pub.length - 2] : mode === 'hop' ? pub[0] : pub[pub.length - 1];
    return (pick ?? parts[0])?.slice(0, 64) || req?.socket?.remoteAddress || '?';
  };
  ip.mode = () => mode;
  return ip;
}
// instance du service (server.mjs, hs-routes.mjs) ; server.mjs règle onMode (journal)
let onModeHook = null;
export const setClientIpHook = fn => { onModeHook = fn; };
export const clientIp = makeClientIp({ onMode: m => onModeHook?.(m) });

// null : pas compté ; sinon { bucket, max } ; search : URLSearchParams (compteur « coûteux »)
export function bucketOf(path, method = 'GET', search = null) {
  if (method === 'OPTIONS' || path === '/health' || /^\/admin\/(bundle\.js|sw\.js|app\.webmanifest)$/.test(path) || ADMIN_ICON_PATHS.has(path)) return null;
  if (path === '/admin' || path === '/admin/' || path === '/admin/admin.js' || /^\/admin\/m\/[a-z0-9-]{1,40}\.js$/.test(path)) return null;
  if (heavy(path, search)) return { bucket: 'h', max: LIMITS.h };
  if (path.startsWith('/client/')) return { bucket: 'c', max: LIMITS.c };
  if (FREQUENT.has(path)) return { bucket: 'f', max: LIMITS.f };
  if (ADMIN.has(path) || path.startsWith('/admin/')) return { bucket: 'a', max: LIMITS.a };
  return { bucket: 'n', max: LIMITS.n };
}

// compteur : hit(ip, path) → { limited, first } ; first = premier refus de cette minute pour ce compteur (pour le journal)
export function createLimiter({ now = () => Date.now() } = {}) {
  const hits = new Map();
  const hit = (ip, path, method = 'GET', search = null) => {
    const b = bucketOf(path, method, search);
    if (!b) return { limited: false, first: false, bucket: null };
    const k = ip + '|' + b.bucket, t = now(), h = hits.get(k) ?? { n: 0, t, logged: false };
    if (t - h.t > 60e3) { h.n = 0; h.t = t; h.logged = false; h.paths = null; }
    h.n++; hits.set(k, h);
    h.paths ??= new Map(); if (h.paths.size < 50 || h.paths.has(path)) h.paths.set(path, (h.paths.get(path) ?? 0) + 1);
    const limited = h.n > b.max, first = limited && !h.logged;
    if (first) h.logged = true;
    const top = first ? [...h.paths].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p, n]) => `${p} ×${n}`).join(', ') : undefined;
    return { limited, first, bucket: b.bucket, max: b.max, ...(first ? { top } : {}) };
  };
  return { hit, clear: () => hits.clear(), size: () => hits.size };
}

// 03/12 (revue de sécurité) : en-têtes de base sur toutes les réponses de l'API (types MIME non devinés, pas d'affichage dans un
// cadre d'un autre site, HTTPS imposé, référent réduit) ; l'admin (private/) pose les siens, plus stricts
export const SECURITY_HEADERS = [['X-Content-Type-Options', 'nosniff'], ['X-Frame-Options', 'SAMEORIGIN'], ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Strict-Transport-Security', 'max-age=31536000']];

// 03/12 (revue de sécurité) : corps JSON d'une requête ; trop gros → 413, illisible → 400 (avant : 500 noté comme erreur du service,
// déclenchable sans compte sur les routes de connexion par clé d'accès)
export async function readBody(req, max = 16e3) {   // max : 16 Ko par défaut ; la ligne Scout a droit à plus
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw Object.assign(new Error('requête trop grosse'), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw Object.assign(new Error('requête illisible'), { status: 400 }); }
}
