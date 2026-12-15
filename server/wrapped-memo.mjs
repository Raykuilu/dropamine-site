// 15/12 (lenteur des aperçus Discord : /w/ en 6 à 30 s) : un Wrapped coûte 6 à 8 s au fil de lecture (rangs, guilde).
// /hs/wrapped le gardait 1 h, mais /w/ et l'image .png le recalculaient à chaque appel. Mémoire commune aux trois :
// - résultat gardé ttl (1 h), « pas de Wrapped » (null) gardé 5 min, erreur jamais gardée ;
// - deux demandes du même personnage pendant le calcul : un seul calcul ;
// - au plus max entrées (les plus anciennes sortent).
export function makeWrappedMemo(fn, { ttl = 3600e3, nullTtl = 300e3, max = 5000, now = Date.now } = {}) {
  const done = new Map(), flying = new Map();
  return function get(k) {
    const d = done.get(k);
    if (d && now() - d.at < (d.v == null ? nullTtl : ttl)) return Promise.resolve(d.v);
    if (flying.has(k)) return flying.get(k);
    const p = Promise.resolve().then(() => fn(k)).then(v => {
      done.delete(k); done.set(k, { at: now(), v });
      while (done.size > max) done.delete(done.keys().next().value);
      return v;
    }).finally(() => flying.delete(k));
    flying.set(k, p);
    return p;
  };
}
