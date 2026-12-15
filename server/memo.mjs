// 15/12 (nuit, DEV PERF VITESSE-2026-12-15 point 1) : mémoire courte d'un calcul synchrone lourd du fil principal (/hs/raids :
// 0,6 à 1,1 s de serveur bloqué à chaque appel). Une valeur par clé pendant ttl, un seul calcul en vol par clé, au plus max clés ;
// un échec n'est pas gardé (l'appel suivant recalcule).
export function makeMemo({ ttl = 60e3, max = 300, now = () => Date.now() } = {}) {
  const m = new Map();   // clé → { at, v } ou { p } (en vol)
  let hits = 0, runs = 0;
  return {
    async get(key, fn) {
      const e = m.get(key), t = now();
      if (e?.p) { hits++; return e.p; }
      if (e && t - e.at < ttl) { hits++; return e.v; }
      runs++;
      const p = Promise.resolve().then(fn).then(v => { m.delete(key); m.set(key, { at: now(), v }); while (m.size > max) m.delete(m.keys().next().value); return v; },
        err => { if (m.get(key)?.p === p) m.delete(key); throw err; });
      m.set(key, { p });
      return p;
    },
    clear() { m.clear(); },
    stats: () => ({ keys: m.size, hits, runs }),
  };
}
