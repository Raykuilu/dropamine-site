// Limite de débit, par adresse IP, fenêtre fixe de 60 s. Trois compteurs séparés :
// - « fréquent » (120 / min) : lectures du site appelées souvent (classements, recherche, flux, visites) ;
// - « admin » (120 / min, depuis le 28/11) : /me, /admin/* et les états lus par l'admin (/hs/status, /hs/stats, /hs/codex) ;
//   l'admin v3 fait ~20 requêtes par chargement, deux chargements dans la minute dépassaient l'ancien plafond de 40 ;
// - « normal » (40 / min) : tout le reste.
// Le code statique de l'admin (la page et ses modules, sans données) n'est pas compté.
// 02/12 : /health (sonde de vie du site : un 429 y était lu « serveur muet » / « Battle.net indisponible ») et les requêtes
// OPTIONS (pré-vols CORS, sans travail) ne sont pas comptés non plus. Au premier refus, les chemins les plus demandés de la
// minute sont rendus (journal), pour savoir ce qui a rempli le compteur.
const FREQUENT = new Set(['/runs', '/hs/search', '/hs/feed', '/hit', '/hs/rank', '/hs/guilds', '/hs/movers', '/hs/me-dash', '/hs/rsinfo', '/hs/char',
  '/hs/guild', '/hs/wall', '/hs/weekskill', '/hs/quantiles', '/hs/compare', '/hs/pending']);
const ADMIN = new Set(['/me', '/hs/status', '/hs/stats', '/hs/codex']);
export const LIMITS = { f: 120, a: 120, n: 40 };

// null : pas compté ; sinon { bucket, max }
export function bucketOf(path, method = 'GET') {
  if (method === 'OPTIONS' || path === '/health' || /^\/admin\/(bundle\.js|sw\.js|app\.webmanifest)$/.test(path)) return null;
  if (path === '/admin' || path === '/admin/' || path === '/admin/admin.js' || /^\/admin\/m\/[a-z0-9-]{1,40}\.js$/.test(path)) return null;
  if (FREQUENT.has(path)) return { bucket: 'f', max: LIMITS.f };
  if (ADMIN.has(path) || path.startsWith('/admin/')) return { bucket: 'a', max: LIMITS.a };
  return { bucket: 'n', max: LIMITS.n };
}

// compteur : hit(ip, path) → { limited, first } ; first = premier refus de cette minute pour ce compteur (pour le journal)
export function createLimiter({ now = () => Date.now() } = {}) {
  const hits = new Map();
  const hit = (ip, path, method = 'GET') => {
    const b = bucketOf(path, method);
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
