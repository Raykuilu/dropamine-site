// Forever Wrapped 2026 : titre de personnalité (« Gue Rrier, Fléau des Lapins »). Table du GRAPHIC DESIGNER
// (wrapped-2026/final/titres.md), partagée par le serveur (image d'aperçu) et le site : ne pas la dupliquer. Aucune dépendance.
//
// Règle : pour chaque ligne, pct = stats[stat].pctClass, sinon pctAll ; ligne retenue si sens haut et pct ≥ seuil, ou sens bas et
// pct ≤ seuil avec niveau 60 ; rareté = pct (haut) ou 100 − pct (bas) ; la plus rare gagne, égalité → la plus haute du tableau ;
// aucune → titre par défaut. Genre (MALE / FEMALE) : colonne française ; anglais identique pour tous.
export const WRAPPED_TITLES = [
  ['critters', 'up', 90, 'Fléau des Lapins', 'Fléau des Lapins', 'Bane of Bunnies'],
  ['cheers', 'up', 90, "l'Acclamateur", "l'Acclamatrice", 'the Cheerleader'],
  ['fish', 'up', 90, 'le Pêcheur contemplatif', 'la Pêcheuse contemplative', 'the Patient Angler'],
  ['deaths', 'down', 10, "l'Immortel", "l'Immortelle", 'the Undying'],
  ['fallDeaths', 'up', 90, 'le Kamikaze', 'la Kamikaze', 'the Freefaller'],
  ['fatigueDeaths', 'up', 90, 'le Nageur des abysses', 'la Nageuse des abysses', 'the Deep-Sea Swimmer'],
  ['deaths', 'up', 95, "l'Habitué du cimetière", "l'Habituée du cimetière", 'the Graveyard Regular'],
  ['dungeonDeaths', 'up', 90, 'Paillasson des donjons', 'Paillasson des donjons', 'the Dungeon Doormat'],
  ['pvpDeaths', 'up', 90, 'la Cible préférée', 'la Cible préférée', 'the Favourite Target'],
  ['hk', 'up', 90, 'le Chasseur de primes', 'la Chasseuse de primes', 'the Bounty Hunter'],
  ['duelsWon', 'up', 90, 'le Duelliste', 'la Duelliste', 'the Duelist'],
  ['duelsLost', 'up', 90, 'le Perdant magnifique', 'la Perdante magnifique', 'the Glorious Loser'],
  ['quests', 'up', 90, "l'Infatigable", "l'Infatigable", 'the Tireless'],
  ['questsAbandoned', 'up', 90, 'le Procrastinateur', 'la Procrastinatrice', 'the Procrastinator'],
  ['dungeons', 'up', 90, 'le Fouilleur de cryptes', 'la Fouilleuse de cryptes', 'the Crypt Crawler'],
  ['bossKills', 'up', 90, 'le Pourfendeur', 'la Pourfendeuse', 'the Slayer'],
  ['flights', 'up', 90, 'le Voyageur des cieux', 'la Voyageuse des cieux', 'the Sky Wanderer'],
  ['hearth', 'up', 90, 'le Casanier', 'la Casanière', 'the Homebody'],
  ['food', 'up', 90, 'le Gourmand', 'la Gourmande', 'the Glutton'],
  ['drinks', 'up', 90, 'Pilier de taverne', 'Pilier de taverne', 'the Tavern Regular'],
  ['healthPotions', 'up', 90, 'le Buveur de potions', 'la Buveuse de potions', 'the Potion Chugger'],
  ['manaPotions', 'up', 90, "l'Assoiffé d'arcanes", "l'Assoiffée d'arcanes", 'the Mana Junkie'],
  ['mounts', 'up', 90, 'le Collectionneur', 'la Collectionneuse', 'the Collector'],
  ['kills', 'up', 95, 'le Massacreur', 'la Massacreuse', 'the Butcher'],
  ['killingBlows', 'up', 90, 'Coup de grâce', 'Coup de grâce', 'the Finisher'],
];
export const DEFAULT_TITLE = ["l'Aventurier", "l'Aventurière", 'the Adventurer'];
// w : réponse de /hs/wrapped ; lang 'fr' | 'en' → { title, stat, dir, pct } (stat null pour le titre par défaut)
export function wrappedTitle(w, lang = 'fr') {
  const fem = w?.gender === 'FEMALE', pick = row => (lang === 'en' ? row[5] : fem ? row[4] : row[3]);
  let best = null;
  WRAPPED_TITLES.forEach((row, i) => {
    const [stat, dir, cut] = row, s = w?.stats?.[stat]; if (!s) return;
    const pct = s.pctClass ?? s.pctAll; if (!Number.isFinite(pct)) return;
    const ok = dir === 'up' ? pct >= cut : pct <= cut && w.level >= 60;
    if (!ok) return;
    const rarity = dir === 'up' ? pct : 100 - pct;
    if (!best || rarity > best.rarity) best = { rarity, i, stat, dir, pct, title: pick(row) };
  });
  if (!best) return { title: lang === 'en' ? DEFAULT_TITLE[2] : fem ? DEFAULT_TITLE[1] : DEFAULT_TITLE[0], stat: null, dir: null, pct: null };
  return { title: best.title, stat: best.stat, dir: best.dir, pct: best.pct };
}
// « Prénom Nom, Titre » (le titre garde son article : « Gue Rrier, le Kamikaze »)
export const wrappedName = (w, title) => `${[w?.name, w?.surname].filter(Boolean).join(' ')}, ${title}`;
