// 03/12 (bloc « Derniers Wrapped » de /wrapped/, maquette A validée par le user) : derniers Wrapped consultés.
// Une entrée par réponse réussie de /hs/wrapped (jamais l'image .png, demandée par les robots d'aperçu) ; 50 au plus, sans doublon
// (une clé revue remonte en tête). Chaque entrée est un instantané pris à la consultation (nom, classe, titre…) : la lecture
// ne fait ni appel Blizzard ni lecture du relevé. Aucune adresse, aucun compte. Fichier JSON réécrit toutes les 10 min s'il y a du neuf.
import { readFileSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import { wrappedTitle } from '../scripts/wrapped-titles.mjs';

export const LATEST_MAX = 50, LATEST_OUT = 12, LATEST_MIN_LEVEL = 10;
const regionOfKey = k => String(k).split('/')[0];

// w : réponse de /hs/wrapped (wrappedOf), avec render (portrait de la fiche) ajouté par le service ; null si à exclure
export function latestEntry(key, w, at) {
  if (!w || !w.name || !(w.level >= LATEST_MIN_LEVEL)) return null;
  const fr = wrappedTitle(w, 'fr').title, en = wrappedTitle(w, 'en').title;
  return { key, name: w.name, surname: w.surname ?? null, classId: w.classId ?? null, raceId: w.raceId ?? null, level: w.level,
    gender: w.gender ?? null, title: { fr, en }, render: httpsOrNull(w.render), at };
}

const httpsOrNull = u => (typeof u === 'string' && /^https:\/\//.test(u) ? u : null);
export const RENDER_RETRY_MS = 10 * 60e3;
// 03/12 (eu/juana-balatro : média lu quelques secondes après l'entrée, repris 10 min plus tard) : essais rapprochés pour une clé neuve,
// 45 s puis 2 min, ensuite toutes les 10 min
export const RENDER_RETRY_STEPS = [45e3, 120e3];
const retryAfter = n => RENDER_RETRY_STEPS[n - 1] ?? RENDER_RETRY_MS;

export function makeWrappedLatest({ max = LATEST_MAX, file = null, now = Date.now } = {}) {
  let list = [], dirty = false;   // la plus récente en tête
  const tried = new Map();   // 03/12 : clé → { at, n } : dernier essai et nombre d'essais pour compléter le portrait (pending)
  return {
    seen(key, w) {
      const e = latestEntry(key, w, now());
      const i = list.findIndex(x => x.key === key);
      // 03/12 (bug : icône de classe malgré un portrait) : /hs/wrapped est gardé 1 h en cache, parfois d'avant la lecture du média ;
      // un portrait déjà connu n'est jamais remplacé par null
      if (e && !e.render && i >= 0 && list[i].render) e.render = list[i].render;
      if (i >= 0) list.splice(i, 1);
      if (e) list.unshift(e);
      if (list.length > max) list.length = max;
      if (e || i >= 0) dirty = true;
      return !!e;   // 03/12 (compteur) : compté seulement si gardé (niveau ≥ 10, nom connu)
    },
    // r : 'eu' | 'us' | 'all' ; hidden : clés masquées par leur joueur (registre, optout), retirées pour de bon
    list(r = 'all', n = LATEST_OUT, hidden = null) {
      if (hidden?.size) { const before = list.length; list = list.filter(x => !hidden.has(x.key)); if (list.length !== before) dirty = true; }
      return list.filter(x => r === 'all' || regionOfKey(x.key) === r).slice(0, n);
    },
    // 03/12 : clés sans portrait, les plus récentes d'abord, au plus n ; premier essai tout de suite, puis 45 s, 2 min, 10 min…
    pending(n = 4) {
      const t = now(), out = [];
      for (const x of list) {
        if (out.length >= n) break;
        const tr = tried.get(x.key);
        if (x.render || (tr && t - tr.at < retryAfter(tr.n))) continue;
        tried.set(x.key, { at: t, n: (tr?.n ?? 0) + 1 }); out.push(x.key);
      }
      if (tried.size > max * 4) for (const k of tried.keys()) { if (!list.some(x => x.key === k)) tried.delete(k); }
      return out;
    },
    // 03/12 : délai avant le prochain essai utile (ms), null si aucune entrée n'attend de portrait
    nextTry() {
      const t = now(); let best = null;
      for (const x of list) {
        if (x.render) continue;
        const tr = tried.get(x.key), d = tr ? Math.max(0, tr.at + retryAfter(tr.n) - t) : 0;
        if (best === null || d < best) best = d;
      }
      return best;
    },
    // 03/12 : portrait connu de la bande (complété en fond), pour /hs/wrapped gardé 1 h en cache
    renderOf: key => list.find(x => x.key === key)?.render ?? null,
    // 03/12 : portrait arrivé après l'entrée (cache média de la fiche) ; https seulement ; réécrit sur disque au prochain save
    setRender(key, url) {
      const u = httpsOrNull(url), x = list.find(y => y.key === key);
      if (!u || !x || x.render === u) return false;
      x.render = u; dirty = true; tried.delete(key);
      return true;
    },
    size: () => list.length,
    async save(force = false) {
      if (!file || (!dirty && !force)) return 0;
      dirty = false;
      await writeFile(file + '.tmp', JSON.stringify(list)); await rename(file + '.tmp', file);
      return list.length;
    },
    load() {
      if (!file) return 0;
      let a; try { a = JSON.parse(readFileSync(file, 'utf8')); } catch { return 0; }
      if (!Array.isArray(a)) return 0;
      const seen = new Set();
      list = a.filter(x => x && typeof x.key === 'string' && x.name && x.level >= LATEST_MIN_LEVEL && !seen.has(x.key) && seen.add(x.key)).slice(0, max);
      dirty = false;
      return list.length;
    },
  };
}

// 03/12 (compteur de Wrapped, go du user) : personnages différents dont un Wrapped a été servi, mêmes exclusions que la bande
// (niveau < 10 et inconnus : jamais ajoutés ; masqués par leur joueur : retirés pour de bon). Clés publiques seulement (région/slug),
// en mémoire (quelques milliers au plus), fichier JSON réécrit en bloc s'il y a du neuf (au plus une fois par minute, voir hs-routes)
export function makeWrappedCount({ file = null } = {}) {
  let keys = new Set(), dirty = false;
  return {
    add(key) { if (typeof key !== 'string' || keys.has(key)) return false; keys.add(key); dirty = true; return true; },
    total(hidden = null) {
      if (hidden?.size) for (const k of hidden) { if (keys.delete(k)) dirty = true; }
      return keys.size;
    },
    async save() {
      if (!file || !dirty) return 0;
      dirty = false;
      await writeFile(file + '.tmp', JSON.stringify([...keys])); await rename(file + '.tmp', file);
      return keys.size;
    },
    load() {
      if (!file) return 0;
      let a; try { a = JSON.parse(readFileSync(file, 'utf8')); } catch { return 0; }
      if (Array.isArray(a)) keys = new Set(a.filter(k => typeof k === 'string' && /^(eu|us|tw)\//.test(k)));
      dirty = false;
      return keys.size;
    },
  };
}
