// 15/12 (trafic Reddit : fiche, recherche et /hs/noel bloquées ~90 s derrière « marks ») : deux fils de lecture sur la même base,
// en lecture seule. Le fil rapide ne sert que les lectures d'un visiteur par clé (fiche, accueil connecté, recherche, rangs) ;
// les agrégats (seuils, classements, mur, guildes entières) passent par l'autre et ne peuvent plus les mettre en file.
// Un des deux arrêté : l'autre sert tout. Aucun : null (l'appelant se replie comme avant).
export const FAST_FNS = new Set(['mem', 'char', 'charLocal', 'charsBrief', 'charsByNames', 'guildRoster', 'search', 'meDash', 'ranks', 'scoreParts', 'guildRank', 'guildTop', 'ovKeys', 'rsinfo']);
export function readerMux(fast, slow) {
  if (!fast && !slow) return null;
  return { call: (fn, ...args) => ((FAST_FNS.has(fn) ? fast ?? slow : slow ?? fast).call(fn, ...args)) };
}
// lectures longues (au-delà de ms), les 20 dernières, pour /hs/status
export function makeSlowLog(ms = 1000, max = 20, now = Date.now) {
  const list = [];
  return { list, add(label, fn, took) { if (!(took >= ms)) return; list.push({ thread: label, fn, ms: Math.round(took), at: new Date(now()).toISOString() }); if (list.length > max) list.shift(); } };
}
