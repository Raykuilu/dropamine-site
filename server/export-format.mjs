// Export allégé du relevé (P1, 11/12) : /hs/all.ndjson.gz, une fiche par ligne. Module partagé par le serveur (écriture) et par
// scripts/build.mjs (lecture) : AUCUN import, rien que des fonctions pures (le build l'importe depuis ../server/export-format.mjs).
//
// Pourquoi : l'export /hs/all.gz ({ at, status, players: [...] }, toutes les clés de chaque fiche et tout l'historique) prenait déjà
// 11,8 min le 11/12 (créneau de 04:05) pour une attente de 15 min côté build, et son texte approche le plafond d'une chaîne V8.
// Format, ligne par ligne (UTF-8, « \n ») :
//   1re ligne  : { "v": 2, "at": "<ISO>", "status": { ... } }
//   puis       : une fiche par ligne (champs EXPORT_FIELDS seulement, historique des EXPORT_HIST_DAYS derniers jours)
//   dernière   : { "end": <nombre de fiches> }   — sans elle, le fichier est incomplet : le build le refuse
// /hs/all.gz reste servi pendant la transition ; le build essaie le ndjson d'abord, puis all.gz.

export const EXPORT_V = 2;
// historique gardé par fiche : conditions Blizzard (30 jours au plus) et HISTORY_DAYS du build ; un point par changement de valeur
export const EXPORT_HIST_DAYS = 30;
// champs gardés par fiche (null : tous, en attendant l'inventaire des champs lus par le build) ; `key` est toujours gardé
export const EXPORT_FIELDS = null;

const DAY = 864e5;
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);

// première ligne
export function headerLine({ at, status = null }) {
  return JSON.stringify({ v: EXPORT_V, at: typeof at === 'string' ? at : new Date(at ?? Date.now()).toISOString(), status });
}
// dernière ligne
export const endLine = n => JSON.stringify({ end: n });

// historique : points des histDays derniers jours (bornes comprises, par date et non par nombre de points)
export function cutHistory(history, { histDays = EXPORT_HIST_DAYS, now = Date.now() } = {}) {
  if (!Array.isArray(history)) return history;
  const from = isoDay(now - (histDays - 1) * DAY);
  return history.filter(h => typeof h?.d === 'string' && h.d >= from);
}
// une fiche allégée : champs choisis (key toujours), historique coupé ; l'objet d'origine n'est pas modifié
export function slimPlayer(p, { fields = EXPORT_FIELDS, histDays = EXPORT_HIST_DAYS, now = Date.now() } = {}) {
  let out;
  if (fields) { out = { key: p.key }; for (const k of fields) if (k !== 'key' && p[k] !== undefined) out[k] = p[k]; }
  else out = { ...p };
  if (out.history !== undefined) out.history = cutHistory(out.history, { histDays, now });
  return out;
}
// une ligne de fiche (le JSON d'une fiche ne contient jamais de « \n » brut : JSON.stringify l'échappe)
export const playerLine = (p, opts) => JSON.stringify(slimPlayer(p, opts));

// 12/12 (rg19) : fiche courte. Le build ne publie en entier (data/c) que les inscrits et le haut du classement ; les autres passent par
// indexPlayer/homePlayer, qui retirent de toute façon LEAN_DROP, les noms et recettes de métiers et les points d'historique sans changement.
// Mêmes fichiers publiés (vérifié sur un export réel). Ajouter ici un champ lu par le build pour tous = le retirer de LEAN_DROP d'abord.
export const LEAN_DROP = new Set(['stats', 'weaponList', 'weaponsSource', 'equipped', 'ruleset', 'gender', 'lastLogin', 'via', 'render']);
// fiche entière : inscrit (prio 0), sans Score, ou parmi les FULL_TOP premiers de sa liste (le build en garde 2 000 par région, toutes
// listes confondues : les 2 000 d'une région sont chacun dans les 2 000 de leur liste ; la marge couvre les ex aequo de l'arrondi)
export const FULL_TOP = 2500;
export const wantsFull = (prio, score) => prio === 0 || !score || !(score.r > FULL_TOP);
// points où une valeur change, plus le premier et le dernier : même règle que compactHistory du build (r et ll ne comptent pas)
export function compactPoints(h) {
  if (!Array.isArray(h) || h.length < 3) return h;
  const k = h.map(x => JSON.stringify([x.t, x.s, x.hk, x.pw, x.hf]));
  return h.filter((x, i) => i === 0 || i === h.length - 1 || k[i] !== k[i - 1] || k[i] !== k[i + 1]);
}
export function leanPlayer(p) {
  const o = {};
  for (const k in p) if (!LEAN_DROP.has(k)) o[k] = p[k];
  if (Array.isArray(p.professions)) o.professions = p.professions.map(({ name, recipes, ...x }) => x);
  if (p.history) o.history = compactPoints(p.history);
  return o;
}

// Lecture (build) : Buffer décompressé → { v, at, status, players }. Jamais de chaîne de la taille du fichier : une ligne à la fois.
// Refuse : pas de 1re ligne { v: 2 } (version inconnue), pas de dernière ligne { end: n }, ou n différent du nombre de fiches lues.
export function parseNdjsonBuf(b, { maxLine = Infinity } = {}) {
  const players = [];
  let head = null, end = null, i = 0, n = 0;
  while (i < b.length) {
    let j = b.indexOf(0x0a, i); if (j < 0) j = b.length;
    let e = j; if (e > i && b[e - 1] === 0x0d) e--;   // « \r\n » toléré
    if (e > i) {
      if (end) throw new SyntaxError(`export ndjson : ligne après la ligne de fin (ligne ${n + 1})`);
      if (e - i > maxLine) throw new RangeError(`export ndjson : ligne ${n + 1} de ${e - i} octets (limite ${maxLine})`);
      let o;
      try { o = JSON.parse(b.toString('utf8', i, e)); } catch (err) { throw new SyntaxError(`export ndjson : ligne ${n + 1} illisible (${err.message})`); }
      if (!head) {
        if (!o || typeof o !== 'object' || o.v !== EXPORT_V) throw new Error(`export ndjson : version ${o?.v ?? 'absente'} (attendu ${EXPORT_V})`);
        head = o;
      } else if (o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === 1 && Number.isInteger(o.end)) end = o;
      else players.push(o);
      n++;
    }
    i = j + 1;
  }
  if (!head) throw new Error('export ndjson : vide');
  if (!end) throw new Error(`export ndjson : incomplet (pas de ligne de fin, ${players.length} fiches lues)`);
  if (end.end !== players.length) throw new Error(`export ndjson : incomplet (${players.length} fiches lues, ${end.end} annoncées)`);
  return { v: head.v, at: head.at, status: head.status ?? null, players };
}
