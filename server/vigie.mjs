// 15/12 (ADMIN 2.0, admin-vigie/DONNEES.md) : GET /admin/vigie, admin seulement, lecture seule.
// Régions : tirées du statut du relevé (waitingBy, knownBy, readBy, comptés par le job « counts » du fil des statistiques) ;
// known = fiches non effacées, read = fiches lues non effacées ; null si le statut ne les a pas encore (l'admin affiche « — »).
// Impulsions : les événements « char » de l'anneau du fil du relevé (200 derniers, en mémoire), 60 s au plus, 200 au plus.
// grp (groupe de royaumes) : null tant que la table royaume → groupe n'existe pas.
export const VIGIE = { TTL: 30e3, WINDOW: 60e3, MAX: 200 };

const regionOf = key => { const r = String(key ?? '').split('/')[0]; return r || null; };

export function vigieRegions(status) {
  const w = status?.waitingBy ?? {}, k = status?.knownBy, r = status?.readBy;
  const num = (o, x) => o && typeof o === 'object' ? Number(o[x]) || 0 : null;
  return [...new Set([...Object.keys(w), ...Object.keys(k ?? {})])].sort().map(region => ({ region, known: num(k, region), read: num(r, region), waiting: Number(w[region]) || 0 }));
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

// getFeed(since, withStatus) → { status?, events } : withStatus seulement quand les régions ont plus de TTL (DEV PERF, 15/12 :
// status() complet à chaque lecture coûtait ~25 s de fil du relevé par heure à 5 onglets) ; sinon events seuls
export function makeVigie({ getFeed, ttl = VIGIE.TTL, now = () => Date.now() }) {
  let regions = [], at = -Infinity;
  return async (since = 0) => {
    const s = Math.max(0, Math.floor(+since || 0)), stale = now() - at >= ttl;
    const f = await Promise.resolve().then(() => getFeed(s, stale)).catch(() => null);
    if (f?.status && stale) { regions = vigieRegions(f.status); at = now(); }
    const { pulses, cursor } = vigiePulses(f?.events, s, now());
    return { at: new Date(now()).toISOString(), regions, pulses, cursor };
  };
}
