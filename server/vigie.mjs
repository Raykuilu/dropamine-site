// 15/12 (ADMIN 2.0, admin-vigie/DONNEES.md) : GET /admin/vigie, admin seulement, lecture seule.
// Régions : tirées du statut du relevé (waitingBy, déjà compté par le job « counts ») ; known et read par région ne sont pas
// encore comptés (nouvelles lectures en base, à mesurer sur une copie de la prod avant) : null, l'admin affiche « — ».
// Impulsions : les événements « char » de l'anneau du fil du relevé (200 derniers, en mémoire), 60 s au plus, 200 au plus.
// grp (groupe de royaumes) : null tant que la table royaume → groupe n'existe pas.
export const VIGIE = { TTL: 30e3, WINDOW: 60e3, MAX: 200 };

const regionOf = key => { const r = String(key ?? '').split('/')[0]; return r || null; };

export function vigieRegions(status) {
  const w = status?.waitingBy ?? {};
  return Object.keys(w).sort().map(region => ({ region, known: null, read: null, waiting: Number(w[region]) || 0 }));
}

// since : dernier id reçu par l'admin (0 au départ) ; cursor : le plus grand id vu dans l'anneau (l'admin le renvoie ensuite)
export function vigiePulses(feed, since = 0, now = Date.now(), { window = VIGIE.WINDOW, max = VIGIE.MAX } = {}) {
  const list = Array.isArray(feed) ? feed : [];
  let cursor = Math.max(0, Math.floor(+since || 0));
  for (const e of list) if (e?.id > cursor) cursor = e.id;
  const pulses = list
    .filter(e => e && e.type === 'char' && e.id > since && now - e.t <= window)
    .slice(-max)
    .map(e => ({ id: e.id, t: e.t, region: regionOf(e.key), grp: null, first: e.first === true }));
  return { pulses, cursor };
}

// getFeed(since) → { status, events } (crawl.call('feed', since), comme /hs/feed) : un seul appel au fil du relevé ;
// les régions sont recalculées depuis status au plus toutes les TTL
export function makeVigie({ getFeed, ttl = VIGIE.TTL, now = () => Date.now() }) {
  let regions = [], at = -Infinity;
  return async (since = 0) => {
    const s = Math.max(0, Math.floor(+since || 0));
    const f = await Promise.resolve().then(() => getFeed(s)).catch(() => null);
    if (f?.status && now() - at >= ttl) { regions = vigieRegions(f.status); at = now(); }
    const { pulses, cursor } = vigiePulses(f?.events, s, now());
    return { at: new Date(now()).toISOString(), regions, pulses, cursor };
  };
}
