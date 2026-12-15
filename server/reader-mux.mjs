// 15/12 (trafic Reddit : fiche, recherche et /hs/noel bloquées ~90 s derrière « marks ») : trois fils de lecture sur la même base,
// en lecture seule. Le fil rapide ne sert que les lectures d'un visiteur par clé qui coûtent quelques ms (fiche, recherche, Noël) ;
// le fil « accueil » sert les lectures d'un visiteur plus lourdes (accueil connecté, rangs d'une fiche : 0,4 à 1,5 s mesurés) ;
// les agrégats (seuils, classements, mur, guildes entières) passent par le fil normal et ne peuvent plus mettre les autres en file.
// Un fil arrêté : un autre le remplace (accueil → normal → rapide). Aucun : null (l'appelant se replie comme avant).
export const FAST_FNS = new Set(['mem', 'char', 'charLocal', 'charsBrief', 'charsByNames', 'guildRoster', 'search', 'scoreParts', 'guildRank', 'guildTop', 'ovKeys', 'rsinfo']);
export const MID_FNS = new Set(['meDash', 'meForget', 'ranks']);
export function readerMux(fast, slow, mid = null) {
  if (!fast && !slow && !mid) return null;
  const pick = fn => FAST_FNS.has(fn) ? fast ?? slow ?? mid : MID_FNS.has(fn) ? mid ?? slow ?? fast : slow ?? mid ?? fast;
  return { call: (fn, ...args) => pick(fn).call(fn, ...args) };
}
// lectures longues (au-delà de ms), les 20 dernières, pour /hs/status
export function makeSlowLog(ms = 1000, max = 20, now = Date.now) {
  const list = [];
  return { list, add(label, fn, took) { if (!(took >= ms)) return; list.push({ thread: label, fn, ms: Math.round(took), at: new Date(now()).toISOString() }); if (list.length > max) list.shift(); } };
}
