// Limite de débit, par adresse IP, fenêtre fixe de 60 s. Trois compteurs séparés :
// - « fréquent » (120 / min) : lectures du site appelées souvent (classements, recherche, flux, visites) ;
// - « admin » (120 / min, depuis le 28/11) : /me, /admin/* et les états lus par l'admin (/hs/status, /hs/stats, /hs/codex) ;
//   l'admin v3 fait ~20 requêtes par chargement, deux chargements dans la minute dépassaient l'ancien plafond de 40 ;
// - « normal » (40 / min) : tout le reste.
// Le code statique de l'admin (la page et ses modules, sans données) n'est pas compté.
const FREQUENT = new Set(['/runs', '/hs/search', '/hs/feed', '/hit', '/hs/rank', '/hs/guilds', '/hs/movers', '/hs/me-dash', '/hs/rsinfo', '/hs/char',
  '/hs/guild', '/hs/wall', '/hs/weekskill', '/hs/quantiles', '/hs/compare', '/hs/pending']);
const ADMIN = new Set(['/me', '/hs/status', '/hs/stats', '/hs/codex']);
export const LIMITS = { f: 120, a: 120, n: 40 };

// null : pas compté ; sinon { bucket, max }
export function bucketOf(path) {
  if (path === '/admin' || path === '/admin/' || path === '/admin/admin.js' || /^\/admin\/m\/[a-z0-9-]{1,40}\.js$/.test(path)) return null;
  if (FREQUENT.has(path)) return { bucket: 'f', max: LIMITS.f };
  if (ADMIN.has(path) || path.startsWith('/admin/')) return { bucket: 'a', max: LIMITS.a };
  return { bucket: 'n', max: LIMITS.n };
}

// compteur : hit(ip, path) → { limited, first } ; first = premier refus de cette minute pour ce compteur (pour le journal)
export function createLimiter({ now = () => Date.now() } = {}) {
  const hits = new Map();
  const hit = (ip, path) => {
    const b = bucketOf(path);
    if (!b) return { limited: false, first: false, bucket: null };
    const k = ip + '|' + b.bucket, t = now(), h = hits.get(k) ?? { n: 0, t, logged: false };
    if (t - h.t > 60e3) { h.n = 0; h.t = t; h.logged = false; }
    h.n++; hits.set(k, h);
    const limited = h.n > b.max, first = limited && !h.logged;
    if (first) h.logged = true;
    return { limited, first, bucket: b.bucket, max: b.max };
  };
  return { hit, clear: () => hits.clear(), size: () => hits.size };
}
