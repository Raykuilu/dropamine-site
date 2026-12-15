// 15/12 : réponses gardées par clé de personnage (ttl), assemblées pour une liste ; les plus anciennes sortent au-delà de max.
// Une valeur null (personnage inconnu) n'est jamais gardée : une fiche lue ensuite doit apparaître tout de suite.
export function makeKeyMemo({ ttl, max = 2000, now = Date.now }) {
  const m = new Map();
  return {
    many(keys, compute) {
      const out = {};
      for (const k of keys) {
        const e = m.get(k);
        if (e && now() - e.at < ttl) { out[k] = e.v; continue; }
        const v = compute(k) ?? null; out[k] = v;
        m.delete(k); if (v !== null) { m.set(k, { v, at: now() }); if (m.size > max) m.delete(m.keys().next().value); }
      }
      return out;
    },
    forget(keys) { let n = 0; for (const k of keys) if (m.delete(String(k).toLowerCase())) n++; return n; },
    size: () => m.size,
  };
}
