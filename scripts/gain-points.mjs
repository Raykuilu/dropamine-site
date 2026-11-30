// Points d'historique qui comptent pour un gain (30/11, gains suspects : rattrapages après des points recopiés, fiche ancienne
// à la découverte). Règle unique, partagée par le serveur (hs-index, hs-stats) et la mise à jour du site (build.mjs, homeIndex) :
// ne pas la dupliquer. Aucune dépendance.
//
// Point d'historique : { d: 'AAAA-MM-JJ' | jour (nombre), t, s, hk?, r?, ll? }
//   r : 1 = lecture complète, 0 = lecture légère (recopie de la fiche), absent = point ancien (avant les marqueurs)
//   ll : dernière connexion du joueur (ms) au moment de la lecture
// - point récent (r renseigné) : valable seulement si r === 1
// - point ancien (r absent) : transition, valable s'il n'est ni le premier de l'historique ni identique au précédent
// - gain du jour : entre les deux derniers points valables, si le dernier point de l'historique est lui-même valable,
//   à GAIN_SPAN (36 h) au plus du précédent, et connexions (ll) à 36 h au plus quand les deux sont connues
// - gain sur 7 jours : depuis le dernier point valable d'au moins 7 jours avant, sinon le premier point valable
export const GAIN_SPAN = 1.5 * 864e5;
const dayMs = d => (typeof d === 'number' ? d * 864e5 : Date.parse(d));
export const samePoint = (a, b) => a.t === b.t && (a.hk ?? null) === (b.hk ?? null) && JSON.stringify(a.s) === JSON.stringify(b.s);
export function gainPoints(hist) {
  if (!Array.isArray(hist)) return [];
  return hist.filter((h, i) => (h.r != null ? h.r === 1 : i > 0 && !samePoint(hist[i - 1], h)));
}
// deux points valables consécutifs forment-ils un gain « d'un jour » ?
export const dayPair = (a, b) => dayMs(b.d) - dayMs(a.d) <= GAIN_SPAN && !(a.ll && b.ll && b.ll - a.ll > GAIN_SPAN);
// départ du gain sur 7 jours (v = gainPoints(hist), b = le dernier point valable)
export function weekBase(v, b) { const cut = dayMs(b.d) - 7 * 864e5; return [...v].reverse().find(x => dayMs(x.d) <= cut) || v[0]; }
// paires utiles d'un historique : { day: [a, b] | null, week: [a, b] | null } ; à chacun de calculer sa différence (total, compétence, HK)
export function gainPairs(hist) {
  const v = gainPoints(hist), last = Array.isArray(hist) ? hist[hist.length - 1] : null;
  if (v.length < 2) return { day: null, week: null };
  const b = v[v.length - 1], a = v[v.length - 2];
  return { day: b === last && dayPair(a, b) ? [a, b] : null, week: [weekBase(v, b), b] };
}
