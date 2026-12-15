// 15/12 (CHEF, « infinite loading » de l'accueil connecté) : journal léger des routes lues par les visiteurs. Par route : durée, code,
// heure, abandon par le navigateur. Rien d'autre (ni joueur, ni adresse, ni paramètre). Fenêtre glissante, résumé dans /hs/status.
export const LOGGED_ROUTES = ['/me', '/hs/me-dash', '/hs/char', '/hs/search', '/hs/noel'];
export function makeRouteLog({ routes = LOGGED_ROUTES, windowMs = 30 * 60e3, max = 3000, now = Date.now } = {}) {
  const by = new Map(routes.map(r => [r, []]));
  const prune = (list, t) => { while (list.length && (t - list[0].at > windowMs || list.length > max)) list.shift(); };
  const pct = (sorted, p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : null;
  return {
    has: route => by.has(route),
    add(route, ms, code) {
      const list = by.get(route); if (!list) return;
      const t = now(); list.push({ at: t, ms: Math.round(ms), code }); prune(list, t);
    },
    all() { const t = now(), out = []; for (const list of by.values()) { prune(list, t); out.push(...list); } return out; },   // 15/12 : /admin/live (toutes routes)
    summary() {
      const t = now(), out = {};
      for (const [route, list] of by) {
        prune(list, t);
        const ms = list.map(x => x.ms).sort((a, b) => a - b), codes = {};
        for (const x of list) codes[x.code] = (codes[x.code] ?? 0) + 1;
        out[route] = { n: list.length, p50: pct(ms, 0.5), p95: pct(ms, 0.95), max: ms.at(-1) ?? null, codes,
          last: list.slice(-8).map(x => ({ at: new Date(x.at).toISOString().slice(11, 19), ms: x.ms, code: x.code })) };
      }
      return { minutes: Math.round(windowMs / 60e3), routes: out };
    },
  };
}
