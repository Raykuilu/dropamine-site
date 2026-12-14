// Relevé continu de tout le serveur (fonctions pures, testées dans crawl-lib.test.mjs).
// Le moteur (base SQLite, appels Blizzard, boucle) est dans crawl.mjs.
import { score, pickStats, skillSnapshot } from '../scripts/build.mjs';

export const DAY = 864e5;
export const CRAWL = {
  RATE: 5,              // appels Blizzard par seconde (≈ 18 000 / h) : loin de la limite Blizzard (36 000 / h) ; 28/11 : 9/s a mené à un blocage
  WORKERS: 4,
  DISC_WORKERS: 4,      // 30/11 : lecteurs de la voie découverte (inconnus seulement) ; 2 → 4 (2 ne remplissaient plus 4,2 / s), en vol toujours ≤ GUARD.INFLIGHT
  SOFT_RATE: 2,         // reprise en douceur après un blocage : 2 appels / s pendant 2 h           // lecteurs en parallèle (28/11 : 12 faisaient des rafales)
  RATE_MAX: 5,          // plafond du réglage admin = plafond dur GUARD.PER_SEC (29/11)
  CALLS_CHAR: 4,        // découverte (30/11) : profil, métiers, équipement, statistiques de hauts faits (Défense estimée, /statistics à la 1re relecture complète)
  MIN_LEVEL: 10,        // l'armurerie ne montre rien en dessous
  // relectures selon l'intérêt (30/11, validé par le user) : voir nextVisit
  REFRESH_KEEN: 1,      // inscrits, vus sur le site, top 1 000 d'un classement, Hardcore : tous les jours
  REFRESH_ACTIVE_60: 3, // actifs niveau 60
  REFRESH_ACTIVE: 7,    // autres actifs
  REFRESH_IDLE: 14,     // inactifs (bien avant les 30 jours de Blizzard)
  // 03/12 (CHEF) : relecture adaptative (2 j / 2 sem. / 3 sem.) retirée de ce lot, en attente du choix du user : règles du 30/11 inchangées
  TOP: 1000,            // « top » : les TOP premiers de chaque classement (région, type, compétence)
  SEEN_DAYS: 14,        // « vu sur le site » : fiche ouverte ces 14 derniers jours
  SEEN_DAY_MAX: 5000,   // au plus 5 000 nouveaux « vus » par jour (un robot ne peut pas faire tout relire chaque jour)
  ACTIVE_DAYS: 14,      // « actif » : a progressé ces 14 derniers jours
  ROSTER_IDLE: 28,      // membre sous 60 dont le niveau ne bouge pas (liste de guilde) : relu 28 jours après sa lecture
  ROSTER_DAYS: 1,       // jours entre deux lectures de la liste d'une guilde (30/11 : 3 → 7 ; 01/12 : 7 → 1, Codex en deux couches : population du jour)
  FRESH_MIN_LEVEL: 60,  // 01/12 : découverte des non-lus limitée aux 60 (après inscrits, scout et sonde de guilde) ; les autres sont comptés, pas lus
  KEEP_DAYS: 30,        // conditions Blizzard : rien de plus vieux que 30 jours
  GONE_RETRY: 30,       // un personnage introuvable n'est retenté qu'après 30 jours
};
export const SRC_PRIO = { reg: 0, scout: 1, follow: 2, site: 3, guild: 4 };
export const dayOf = (t = Date.now()) => Math.floor(t / DAY);
export const isoDay = d => new Date(d * DAY).toISOString().slice(0, 10);

// clé « région/slug » valide (le slug Forever est « prénom-nom »)
export const charKey = (region, slug) => `${region}/${String(slug).toLowerCase()}`;
// « Prénom Nom » tapé dans la recherche → slug de l'armurerie Forever (« prénom-nom », accents gardés) ; null si ce n'est pas un nom complet
export function lookupSlug(text) {
  const w = String(text ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (w.length !== 2 || !w.every(x => /^\p{L}{2,16}$/u.test(x))) return null;
  return w.join('-');
}
export const validCharKey = k => typeof k === 'string' && /^(eu|us|tw)\/[^/\s]+-[^/\s]+$/.test(k) && k.length <= 80;

// prochain passage d'un personnage déjà lu : souvent s'il bouge, une fois par semaine sinon (toujours bien avant 30 jours)
// it : { keen (inscrit, vu sur le site, top, Hardcore), level } ; première lecture : rythme des actifs (on ne sait pas encore)
export function nextVisit(today, activeDay, first = false, it = {}) {
  if (it.keen) return today + CRAWL.REFRESH_KEEN;
  const active = first || (activeDay != null && today - activeDay <= CRAWL.ACTIVE_DAYS);
  if (!active) return today + CRAWL.REFRESH_IDLE;
  return today + ((it.level ?? 0) >= 60 ? CRAWL.REFRESH_ACTIVE_60 : CRAWL.REFRESH_ACTIVE);
}

// 03/12 (décision du user) : classements (Score global, guildes, « en attente ») recalculés toutes les 6 h à heures fixes (UTC),
// plus en continu. Publications du site à xx:41 (chaque heure) et 05:17 (quotidienne) : créneaux à 00:50, 06:50, 12:50, 18:50,
// juste après une publication ; ménage décalé de 3 h (03:50, 09:50, 15:50, 21:50), jamais en même temps.
// STALE_MS : au-delà, le classement est jugé en retard (fil des statistiques arrêté, ou serveur resté éteint) → recalculé tout de suite.
export const SLOTS = { EVERY_MS: 6 * 3600e3, RANKS_AT_MS: 50 * 60e3, PURGE_AT_MS: (3 * 60 + 50) * 60e3, STALE_MS: 7 * 3600e3 };
// prochain créneau strictement après t (offset : décalage depuis minuit UTC)
export const nextSlot = (t, offsetMs, everyMs = SLOTS.EVERY_MS) => t - (((t - offsetMs) % everyMs) + everyMs) % everyMs + everyMs;
// fn(créneau) à chaque créneau ; jamais deux fois le même (minuterie en avance d'1 ms), minuterie relâchée (unref)
export function onSlots(fn, offsetMs, { everyMs = SLOTS.EVERY_MS, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer = null, last = -Infinity, stopped = false;
  const arm = () => {
    if (stopped) return;
    const at = nextSlot(Math.max(now(), last), offsetMs, everyMs);
    timer = setTimer(() => { last = at; try { fn(at); } finally { arm(); } }, Math.max(0, at - now()));
    timer?.unref?.();
  };
  arm();
  return { stop() { stopped = true; clearTimer(timer); }, next: () => nextSlot(Math.max(now(), last), offsetMs, everyMs) };
}

// liste d'une guilde → personnages à découvrir (niveau 10+)
export function rosterMembers(region, roster) {
  const gname = roster?.guild?.name ?? null, gfaction = roster?.guild?.faction?.type ?? null;
  return (roster?.members ?? []).map(m => m.character)
    .filter(c => c?.slug && (c.level ?? 0) >= CRAWL.MIN_LEVEL)
    .map(c => ({ key: charKey(region, c.slug), level: c.level, name: c.name ?? null, surname: c.surname ?? null,
      cls: c.playable_class?.id ?? null, race: c.playable_race?.id ?? null, faction: c.faction?.type ?? gfaction, gname }));
}

// fiche légère d'un personnage (même calcul que la mise à jour du site, sans réputations, rendu 3D ni équipement détaillé)
// Hardcore (30/11) : drapeaux du profil gardés tels quels quand Blizzard les donne (is_ghost, is_self_found)
export const hcFlags = p => ({ ...(typeof p?.is_ghost === 'boolean' ? { isGhost: p.is_ghost } : {}), ...(typeof p?.is_self_found === 'boolean' ? { isSelfFound: p.is_self_found } : {}) });
// sans /statistics (découverte, 30/11) : Défense estimée à 5 × niveau, marquée defenseEst, comptée dans le total comme les armes
// estimées, mais hors du classement Défense et hors des gains (voir skillSnapshot, skillValues)
// 02/12 (raids, règle validée par le user) : statistiques de boss de l'armurerie (catégorie « Boss » des statistiques de hauts faits) :
// { id, name, q (victoires), at (ms, last_updated_timestamp = dernier kill) }. Vérifier un kill déclaré : compteur ≥ 1 et un horodatage
// vu (maintenant ou à une lecture précédente, table boss_log) à RAID_MATCH_MS de l'heure déclarée.
export const RAID_OPEN = '2026-12-09', RAID_MATCH_MS = 10 * 60e3, RAID_WATCH = { MIN_N60: 5, DAY: 40000 };
export function bossStats(achStats) {
  const out = [];
  const walk = (cats, boss) => (cats ?? []).forEach(c => {
    const inBoss = boss || /^boss/i.test(c.name ?? '');
    if (inBoss) for (const s of c.statistics ?? []) if (Number.isInteger(s.id) && s.quantity > 0) out.push({ id: s.id, name: String(s.name ?? '').slice(0, 120), q: Math.round(s.quantity), at: Number(s.last_updated_timestamp) || null });
    walk(c.sub_categories, inBoss);
  });
  walk(achStats?.categories);
  return out;
}
// un kill déclaré (secondes Unix) est-il vérifié par un horodatage vu (ms) ?
export const killVerified = (declaredSec, seenAtMs) => Array.isArray(seenAtMs) && seenAtMs.some(a => Number.isFinite(a) && Math.abs(a - declaredSec * 1000) <= RAID_MATCH_MS);
export function crawlPlayer(region, slug, c) {
  const s = score(c, null, { prev: c.prev ?? null });
  if (c.statistics == null) { const d = 5 * (s.level ?? 0); Object.assign(s, { defense: d, defenseEst: true, total: s.total + d, parts: { ...s.parts, combat: s.parts.combat + d } }); }
  const p = c.profile;
  const { gear, ...rest } = s;
  const stats = pickStats(c.achStats);
  return {
    key: charKey(region, slug), region, slug: String(slug).toLowerCase(), name: p.name, surname: p.surname,
    class: p.character_class?.name, classId: p.character_class?.id ?? null, race: p.race?.name, raceId: p.race?.id ?? null,
    gender: p.gender?.type ?? null, faction: p.faction?.type,
    guild: p.guild ? { name: p.guild.name, slug: p.guild.slug } : null,
    ruleset: p.ruleset?.name ?? null, rulesetId: p.ruleset?.id ?? null,
    ...rest, stats, preview: true, via: 'crawl',
    lastLogin: p.last_login_timestamp ?? null,   // pour sauter une relecture complète si le joueur ne s'est pas connecté
    ...hcFlags(p),   // Hardcore (préparation) : fantôme, Self-Found, seulement s'ils sont présents dans le profil
  };
}
// Relecture légère (28/11) : le profil seul (1 appel) suffit si le personnage ne s'est pas connecté depuis la dernière
// lecture (même horodatage de connexion, même niveau) : rien d'autre n'a pu changer, les 4 autres appels sont évités.
export function unchangedSince(prev, profile) {
  if (!prev || !profile) return false;
  const t = profile.last_login_timestamp;
  return t != null && prev.lastLogin != null && Number(t) === Number(prev.lastLogin) && (profile.level ?? null) === (prev.level ?? null);
}
// la fiche gardée, rafraîchie avec ce que le profil peut changer sans connexion (guilde, faction, royaume)
export function refreshFromProfile(prev, profile) {
  const p = profile;
  return { ...prev, guild: p.guild ? { name: p.guild.name, slug: p.guild.slug } : null, faction: p.faction?.type ?? prev.faction,
    ruleset: p.ruleset?.name ?? prev.ruleset, rulesetId: p.ruleset?.id ?? prev.rulesetId, lastLogin: p.last_login_timestamp ?? prev.lastLogin, ...hcFlags(p) };
}

// point d'historique du jour (même format que data/history) et « a-t-il progressé ? »
export function histPoint(player) {
  const s = skillSnapshot(player);
  return { t: player.total, s, ...(player.stats?.hk != null ? { hk: player.stats.hk } : {}) };
}
// Joueurs qui progressent (29/11, validé par le user) : un personnage dont la lecture montre une progression depuis la
// précédente (score, niveau ou compétences) est relu en priorité, d'abord après 2 h, puis 4, 8 et 16 h s'il ne bouge plus ;
// ensuite il revient au rythme habituel (1 jour actif, 7 jours inactif). Plafonds, frein et pilote automatique inchangés.
export const HOT = { BASE: 2 * 3600e3, MAX: 16 * 3600e3 };
export function progressed(prevPlayer, player) {
  if (!prevPlayer || !player) return false;
  return (prevPlayer.level ?? 0) !== (player.level ?? 0) || moved(histPoint(prevPlayer), histPoint(player));
}
// prochaine relecture rapprochée : { at (ms) | null, n } ; n = relectures sans progression depuis la dernière
export function hotNext(isProgress, prev = { at: null, n: 0 }, now = Date.now()) {
  if (isProgress) return { at: now + HOT.BASE, n: 0 };
  if (prev?.at == null) return { at: null, n: 0 };
  const n = (prev.n ?? 0) + 1, delay = HOT.BASE * 2 ** n;
  return delay > HOT.MAX ? { at: null, n: 0 } : { at: now + delay, n };
}
// sauts de victoires honorables impossibles : voir scripts/build.mjs (partagé avec la mise à jour du site)
export { sanitizeHk, HK_JUMP } from '../scripts/build.mjs';
export function moved(prev, cur) {
  if (!prev) return false;                                   // premier passage : rien à comparer
  // Défense estimée d'un côté seulement (30/11) : sa vraie lecture n'est pas une progression ; on compare le reste
  if ((prev.s?.d == null) !== (cur.s?.d == null)) {
    const strip = s => { const { d, ...o } = s ?? {}; return JSON.stringify(o); };
    return (prev.hk ?? 0) !== (cur.hk ?? 0) || strip(prev.s) !== strip(cur.s);
  }
  return prev.t !== cur.t || (prev.hk ?? 0) !== (cur.hk ?? 0) || JSON.stringify(prev.s) !== JSON.stringify(cur.s);
}

// file de découverte : d'abord les sources sûres (Scout, guildes suivies), puis les plus hauts niveaux
export function discoverOrder(a, b) {
  return (SRC_PRIO[a.src] ?? 9) - (SRC_PRIO[b.src] ?? 9) || (b.level ?? 0) - (a.level ?? 0) || a.key.localeCompare(b.key);
}

// Régulateur du débit, recalculé chaque minute (comme la difficulté de Bitcoin, en très simple) :
// un refus de Blizzard divise le débit par deux, chaque minute sans refus le remonte d'un demi-cran jusqu'au réglage ;
// au-delà de HOUR_CAP appels sur l'heure glissante, le relevé de fond s'arrête (les visiteurs gardent leur marge jusqu'à HOUR_MAX).
// 30/11 (décision du user) : plafonds Blizzard (36 000 / h, 100 / s, pas de limite par jour publiée) moins une marge d'environ 30 %.
export const HOUR_CAP = 31000, HOUR_MAX = 32000;   // 30/11 : paliers jusqu'à 9 / s, plafond ≈ 32 000 / h (Blizzard : 36 000)   // relevé de fond / budget total visé (relevé + manuel), deux régions comprises
// Garde-fous durs (29/11, après le blocage du 28/11 : voir blizzard-blocage.md). Appliqués par le code, aucun réglage ne les dépasse.
//   PER_SEC     : appels par seconde au plus, toutes régions (Blizzard : 100 / s)
//   HOUR / DAY  : appels par heure glissante et par jour UTC, toutes régions, visiteurs compris
//   INFLIGHT    : requêtes Blizzard en cours au même moment
//   JITTER      : aléa de 0 à +40 % sur l'écart entre deux appels (régulier, jamais en rafale, jamais plus vite que PER_SEC)
//   TOKEN_GAP   : au plus une demande de jeton par heure ; le jeton (24 h) est gardé sur disque et réutilisé après un redémarrage
//   LOOKUP_*    : recherches de visiteurs inconnues (5 appels chacune) par minute et par heure ; un nom introuvable n'est pas redemandé avant 24 h
//   HARD / HARD_RESUME : garde dure, tout compris (30 000 / h, 6 000 de marge sous Blizzard) ; reprise sous 28 000
//   PER_SEC     : total des deux voies du relevé (principale ≤ MAIN_MAX + découverte ≤ DISC_MAX), borné à 7 / s
//   DAY         : plafond dur par jour UTC ; le réglage dayCap ne peut que le baisser
export const GUARD = { PER_SEC: 7, MAIN_MAX: 5, DISC_MAX: 3, DISC_SHARE: 0.6, DISC_BOOST_MAX: 6, MAIN_TIER_MAX: 6.5, HOUR: HOUR_MAX, HARD: 34000, HARD_RESUME: 33000, DAY: 720000, INFLIGHT: 4, JITTER: 0.4, TOKEN_GAP: 3600e3, LOOKUP_MIN: 6, LOOKUP_HOUR: 60, LOOKUP_MISS_TTL: 24 * 3600e3 };
// écart entre deux appels d'une voie pour un rythme donné (borné par le plafond de la voie) : jamais moins de 1/rate s, plus un aléa de 0 à +40 %
export function paceGap(rate, rnd = Math.random, max = GUARD.MAIN_MAX) {
  const r = Math.min(max, GUARD.PER_SEC, rate); if (!(r > 0)) return Infinity;
  return Math.round(1000 / r * (1 + GUARD.JITTER * rnd()));
}
// 10/12 (audit, GO du CHEF) : file unique (scheduler = 1) : un seul créneau pour tout le relevé. paceGap le bornait à PER_SEC (7)
// avec un aléa de 0 à +40 % (moyenne +20 %) : 5,8 / s réels, palier 9 jamais atteint. Ici l'aléa est centré (±20 %) et la borne est
// le palier courant (TIER, 7 à 9), sans dépasser SCHED_MAX (32 000 / h). Après un 429 récent, l'appelant revient à paceGap.
export const SCHED_MAX = HOUR_MAX / 3600, SCHED_429_MS = 3600e3;   // 429 dans l’heure : retour à l’ancien rythme (7 / s, aléa +20 %)
export const BLIZZARD_LIMIT = { PER_SEC: 100, HOUR: 36000 };   // limite publiée par Blizzard (référence de l'admin, jamais visée)
export function schedGap(rate, tierLevel = TIER.MIN, rnd = Math.random) {
  const r = Math.min(rate, Math.max(GUARD.PER_SEC, Math.min(tierLevel || 0, TIER.MAX)), SCHED_MAX); if (!(r > 0)) return Infinity;
  return Math.round(1000 / r * (1 + GUARD.JITTER * (rnd() - 0.5)));
}
// plafond par jour effectif : réglage dayCap (0 à DAY), DAY sinon
export const dayCapOf = v => (Number.isInteger(v) && v >= 0 ? Math.min(GUARD.DAY, v) : GUARD.DAY);
// budget : peut-on faire n appels de plus ? total = heure glissante tout compris, bg = relevé de fond seul, day = jour UTC.
// Le fond s'arrête à HOUR_CAP (son budget fin est réglé par le frein) ; tout s'arrête à la garde dure (hard).
export function budgetAllows({ hour, bg = hour, day, dayCap = GUARD.DAY, hard = false }, n = 1, manual = false) {
  if (day + n > dayCapOf(dayCap)) return 'jour';
  if (hard || hour + n > GUARD.HARD) return 'garde';
  if (!manual && bg + n > HOUR_CAP) return 'heure';
  return null;
}
// rythmes des deux voies : la découverte prend ce que la principale laisse sous PER_SEC
// discovering (30/11) : tant qu'il reste des inconnus, la voie découverte prend au moins DISC_SHARE du total (réglages inchangés :
// le total main + disc reste celui de l'admin, seul le partage bouge) ; plus rien à découvrir → partage de l'admin
// tier (30/11, paliers) : quand le total réglé atteint GUARD.PER_SEC (7), il est porté au palier courant (8 ou 9), même partage
export function laneRates(main, disc, discovering = false, tier = null) {
  let m = Math.max(0, Math.min(GUARD.MAIN_MAX, main || 0));
  let d = Math.max(0, Math.min(GUARD.DISC_MAX, disc || 0, GUARD.PER_SEC - m));
  if (tier > GUARD.PER_SEC && m + d >= GUARD.PER_SEC - 1e-9) { const k = Math.min(tier, TIER.MAX) / (m + d); m = Math.min(GUARD.MAIN_TIER_MAX, m * k); d = Math.min(GUARD.DISC_BOOST_MAX, d * k); }
  if (!discovering || !(d > 0)) return { main: Math.round(m * 100) / 100, disc: Math.round(d * 100) / 100 };
  const total = m + d, dd = Math.min(GUARD.DISC_BOOST_MAX, Math.max(d, total * GUARD.DISC_SHARE));
  return { main: Math.round((total - dd) * 100) / 100, disc: Math.round(dd * 100) / 100 };
}
// Paliers automatiques (30/11, validé par le user) : 7 / s, puis 8 après 24 h sans aucun 429, puis 9 après 24 h de plus ;
// au premier 429, retour au palier précédent (l'horloge repart). Jamais au-dessus de 9.
export const TIER = { MIN: 7, MAX: 9, STEP_MS: 24 * 3600e3 };
export function tierTick(t, { now = Date.now(), last429 = 0 } = {}) {
  const cur = t && Number.isFinite(t.level) && Number.isFinite(t.at) ? { level: Math.max(TIER.MIN, Math.min(TIER.MAX, t.level)), at: t.at } : { level: TIER.MIN, at: now };
  if (last429 && last429 > cur.at) return { level: Math.max(TIER.MIN, cur.level - 1), at: last429, changed: cur.level > TIER.MIN ? 'down' : null };
  if (cur.level < TIER.MAX && now - cur.at >= TIER.STEP_MS) return { level: cur.level + 1, at: now, changed: 'up' };
  return { ...cur, changed: null };
}
export const tierNextAt = t => (t && t.level < TIER.MAX ? t.at + TIER.STEP_MS : null);
// Reprise après une panne réseau (30/11) : le relais répond (/health) et une sonde légère passe (404 ou 401 de la passerelle,
// sans refus du relais) → reprise douce tout de suite, sans attendre la fin de l'attente progressive
export const gatewayUp = st => st === 404 || st === 401;
export function netRecoverDecision({ open, kind, healthOk, probeStatus, relayRefused = false }) {
  if (!open || kind !== 'net') return 'none';
  return healthOk && !relayRefused && gatewayUp(probeStatus) ? 'resume' : 'wait';
}
// Secours en sortie directe (30/11, validé par le user) : seulement si le relais est injoignable (panne réseau, /health muet),
// jamais sur un refus (403, 429) ; la sonde directe doit répondre 404 ou 401 ; un 403 en direct coupe le secours 24 h.
export const FALLBACK = { RATE: 3, OFF_MS: 24 * 3600e3 };
export function fallbackDecision({ enabled, relayWanted, active, offUntil = 0, now = Date.now(), kind, open, relayHealthOk, relayProbe, directProbe }) {
  if (active) {
    if (!enabled || !relayWanted) return 'back';                       // secours coupé ou relais plus demandé
    if (relayHealthOk && gatewayUp(relayProbe)) return 'back';          // le relais répond de nouveau
    return 'stay';
  }
  if (!enabled || !relayWanted || now < offUntil) return 'none';
  if (!open || kind !== 'net' || relayHealthOk) return 'none';         // seulement relais injoignable, jamais sur un refus
  return gatewayUp(directProbe) ? 'switch' : 'none';
}
// Frein adaptatif (30/11, demande du user) : le relevé laisse toujours de la place au manuel (recherches des visiteurs,
// connexions Battle.net, sondes, jeton). Réévalué chaque minute :
//   réserve = max(RESERVE_MIN, 0,5 × manuel des 15 dernières minutes ramené à l'heure)
//   budget du relevé = HOUR_MAX − manuel de la dernière heure − réserve ; rythme voulu = budget / 3 600 s, partagé 5:2
//   le facteur suit en douceur (au plus −25 % ou +10 % par minute), plancher FLOOR / s tant que la garde dure n'est pas atteinte
//   garde dure : total ≥ HARD → relevé à 0 et manuel en attente ; reprise progressive sous HARD_RESUME
export const BRAKE = { RESERVE_MIN: 2000, RESERVE_X: 0.5, DOWN: 0.75, UP: 1.1, UP_MIN: 0.02, FLOOR: 0.5 };
export function brakeStep(st, { manualHour, manual15, total, nominal }) {
  const reserve = Math.max(BRAKE.RESERVE_MIN, Math.round(BRAKE.RESERVE_X * manual15 * 4));
  const budget = Math.max(0, HOUR_MAX - manualHour - reserve);
  let hard = !!st?.hard;
  if (hard && total < GUARD.HARD_RESUME) hard = false; else if (!hard && total >= GUARD.HARD) hard = true;
  const floorF = nominal > 0 ? Math.min(1, BRAKE.FLOOR / nominal) : 0;
  const want = nominal > 0 ? Math.max(floorF, Math.min(1, budget / 3600 / nominal)) : 1;
  let f = Number.isFinite(st?.factor) ? st.factor : 1;
  if (st?.hard && !hard) f = floorF;                                    // sortie de la garde dure : on repart du plancher
  f = want < f ? Math.max(want, f * BRAKE.DOWN) : Math.min(want, Math.max(f * BRAKE.UP, f + BRAKE.UP_MIN));
  f = Math.max(floorF, Math.min(1, f));
  const factor = hard ? 0 : Math.round(f * 1000) / 1000;
  const level = nominal > 0 ? Math.round((1 - factor) * 100) : 0;
  const reason = hard ? `garde dure : ${total} appels sur l'heure (≥ ${GUARD.HARD})`
    : level > 0 ? `manuel ${manualHour} / h, réserve ${reserve} : budget du relevé ${budget} / h` : null;
  return { factor, hard, reserve, budget, level, reason, factorRaw: hard ? f : factor };
}
// recherches de visiteurs : fenêtre glissante de dates (ms) ; renvoie la raison du refus ou null
// 02/12 (bouton « Rafraîchir », validé par le user) : 1 rafraîchissement par personnage sur 24 h glissantes (introuvables compris) ;
// plafond global REFRESH_MIN / REFRESH_HOUR (≈ 5 appels chacun : 300 / h ≈ 1 500 appels, moins de 5 % du budget horaire)
export const REFRESH = { PER_CHAR_MS: 24 * 3600e3, MIN: 20, HOUR: 300, IP_DAY: 20 };
export function refreshAllowed(times, now = Date.now()) {
  const m = times.filter(t => now - t < 60e3).length, h = times.filter(t => now - t < 3600e3).length;
  return m >= REFRESH.MIN ? 'minute' : h >= REFRESH.HOUR ? 'heure' : null;
}
export function lookupAllowed(times, now = Date.now()) {
  const m = times.filter(t => now - t < 60e3).length, h = times.filter(t => now - t < 3600e3).length;
  return m >= GUARD.LOOKUP_MIN ? 'minute' : h >= GUARD.LOOKUP_HOUR ? 'heure' : null;
}
// jeton : réutilisé tant qu'il est valable ; nouvelle demande seulement s'il a expiré et que la dernière date d'au moins TOKEN_GAP
// 14/12 (relevé arrêté 1 h) : renew = jeton bien reçu puis mort avant l'heure (TOKEN_BAD réponses 401 de suite, ou durée très courte) :
// UNE demande de plus est permise sans attendre l'heure, une seule par heure (extraAt) ; jamais après un refus de Blizzard (tokWait)
export const TOKEN_BAD = 3;
export function tokenDecision({ tok, exp, lastReq, renew = false, extraAt = null }, now = Date.now()) {
  if (tok && now < exp) return 'reuse';
  if (!Number.isFinite(lastReq) || now - lastReq >= GUARD.TOKEN_GAP) return 'request';
  return renew && !(Number.isFinite(extraAt) && now - extraAt < GUARD.TOKEN_GAP) ? 'extra' : 'wait';
}
// durée d'usage d'un jeton reçu (ms) : 5 min de marge, sauf s'il est presque fini (10 s, utilisé jusqu'au bout)
export const tokenLife = expiresIn => { const s = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 86400; return (s > 900 ? s - 300 : Math.max(1, s - 10)) * 1000; };
// aucune lecture depuis STALL_MS alors que le relevé devrait tourner : texte de l'alerte, sinon null
export const STALL_MS = 10 * 60e3;
export function stallVerdict(st, now = Date.now()) {
  if (!st || !((st.target ?? 0) > 0) || ['paused', 'cap'].includes(st.autopilot?.mode) || !(((st.waiting ?? 0) + (st.due ?? 0)) > 0)) return null;
  const ready = Date.parse(st.boot?.readyAt ?? ''), last = Math.max(Date.parse(st.lastReadAt ?? '') || 0, ready || 0);
  if (!ready || now - last < STALL_MS) return null;
  const why = st.block?.why ?? (/jeton|garde-fou|relais|Blizzard en pause/i.exec(st.lastErr ?? '') ? String(st.lastErr).replace(/^\S+ /, '') : 'cause inconnue');
  return `aucune lecture depuis ${Math.floor((now - last) / 60e3)} min : ${why}`;
}
export const slowDown = rate => Math.max(1, rate / 2);
export const speedUp = (rate, target, since429) => (since429 > 60e3 && rate < target ? Math.min(target, rate + 0.5) : Math.min(rate, target));
export function regMode({ rate, target, hourCalls, manualLastMin }) {
  if (hourCalls >= GUARD.HARD) return 'pause';
  if (rate < target) return 'ralenti';
  if (manualLastMin > rate * 60 * 0.2) return 'afflux';
  return 'normal';
}

// estimations pour l'admin : débit réel et temps restant pour découvrir ce qui attend
export function crawlEta(waiting, callsPerHour, callsPerChar = CRAWL.CALLS_CHAR) {
  const perHour = callsPerHour / callsPerChar;
  return perHour > 0 ? Math.ceil(waiting / perHour) : null;   // en heures
}

// Disjoncteur (28/11, blocage Blizzard) : après THRESHOLD échecs d'affilée (403, 5xx, réseau, jeton refusé), plus aucun
// appel pendant 15 min, puis UN seul essai ; s'il échoue, la pause double (jusqu'à 2 h). Un succès remet tout à zéro.
// `blocked` : Blizzard refuse en 403 (adresse ou clé bloquée) — c'est ce qu'on surveille pour l'alerte de déblocage.
// Attente progressive après des erreurs de Blizzard (403 de blocage, 429, 5xx, délais dépassés) — demande du user, 28/11 :
// 5 min après le 1er échec, puis 10, 20, 40… jusqu'à 6 h au plus, avec ±10 % d'aléa pour ne pas tomber pile ; un
// Retry-After de Blizzard est toujours respecté (s'il est plus long) ; tout repart à zéro dès qu'une requête réussit.
export const BACKOFF = { BASE: 5 * 60e3, MAX: 6 * 3600e3, JITTER: 0.1 };
export function backoffDelay(n, { base = BACKOFF.BASE, max = BACKOFF.MAX, jitter = BACKOFF.JITTER, rnd = Math.random } = {}) {
  const d = Math.min(max, base * 2 ** Math.max(0, n - 1));
  return Math.round(Math.min(max, d * (1 + jitter * (2 * rnd() - 1))));
}
// en-tête Retry-After : secondes, ou date HTTP ; 0 s'il est absent ou illisible
export function retryAfterMs(h, now = Date.now()) {
  if (h == null || h === '') return 0;
  const n = Number(h); if (Number.isFinite(n)) return Math.max(0, n * 1000);
  const t = Date.parse(h); return Number.isFinite(t) ? Math.max(0, t - now) : 0;
}
// 02/12 (soir, relevé arrêté 2 h sur nos propres délais dépassés) : une erreur locale (statut 0, délai dépassé, réseau, fil
// saturé) n'est jamais un refus de Blizzard : nouvel essai rapide (30 s, 1 min, 2 min, puis 5 min au plus). Le recul long reste
// réservé aux refus explicites (401, 403, 429) et respecte Retry-After.
export const LOCAL_RETRY = [30e3, 60e3, 120e3, 300e3];
export const localRetryDelay = n => LOCAL_RETRY[Math.max(0, Math.min(n, LOCAL_RETRY.length) - 1)];
export const isLocalFail = st => st == null || st === 0 || st === 'réseau' || st === 'jeton' || (typeof st === 'number' && st >= 500);
export const isRefusal = st => st === 401 || st === 403 || st === 429;
export function makeBackoff(opts = {}) {
  const b = { fails: 0, until: 0, lastStatus: null, lastAt: null };
  b.allow = (now = Date.now()) => now >= b.until;
  b.fail = (status, now = Date.now(), retryAfter = 0) => {
    b.fails++; b.lastStatus = status; b.lastAt = now;
    b.until = now + Math.max(isRefusal(status) ? backoffDelay(b.fails, opts) : localRetryDelay(b.fails), retryAfter || 0);
    return b.until;
  };
  b.ok = () => { b.fails = 0; b.until = 0; b.lastStatus = null; };
  b.state = (now = Date.now()) => ({ fails: b.fails, nextAt: b.until > now ? new Date(b.until).toISOString() : null,
    waitS: b.until > now ? Math.round((b.until - now) / 1000) : 0, lastStatus: b.lastStatus });
  return b;
}
// relevé mis en pause dans l'admin (crawlRate = 0) : une seule sonde légère 6 h après la mise en pause,
// puis toutes les 12 h après la précédente ; jamais de rafale, la reprise du relevé reste au choix de l'admin
export const PAUSE_PROBE = { FIRST: 6 * 3600e3, EVERY: 12 * 3600e3 };
export function pausedProbeAt({ since, lastProbe } = {}) {
  if (!Number.isFinite(since)) return null;
  return Number.isFinite(lastProbe) && lastProbe >= since ? lastProbe + PAUSE_PROBE.EVERY : since + PAUSE_PROBE.FIRST;
}
// Pause et reprise automatique (états purs, gardés dans .state/pause.json) :
//   paused   : rythme 0, sondes à 6 h puis 12 h (pausedProbeAt)
//   resuming : sonde réussie et reprise permise → 25 % du rythme d'avant, +25 % par heure sans refus
//   running  : rythme d'avant atteint (le réglage de l'admin reste à 0 : la reprise le remplace tant qu'il n'a pas changé)
// Au premier refus de Blizzard pendant resuming ou running : retour en pause, nouvelle sonde 6 h plus tard.
export const RESUME = { SHARE: 0.25, STEP: 3600e3 };
const iso = t => (Number.isFinite(t) ? new Date(t).toISOString() : null);
export function pauseStart(now, full, prev = null) {
  return { phase: 'paused', since: now, lastProbe: null, lastStatus: null, reopenedAt: null, resumedAt: null,
    full: full > 0 ? full : null, step: 0, nextStepAt: null, refusedAt: prev?.refusedAt ?? null, refusedStatus: prev?.refusedStatus ?? null, cycles: (prev?.cycles ?? 0) };
}
export function pauseNextProbe(st) { return st?.phase === 'paused' ? pausedProbeAt(st) : null; }
export function pauseProbed(st, { ok, status, now, auto }) {
  const s = { ...st, lastProbe: now, lastStatus: status };
  if (!ok) return s;
  s.reopenedAt = iso(now);
  if (!auto || !(s.full > 0)) return s;   // accès rouvert, mais la reprise attend l'admin
  return { ...s, phase: 'resuming', resumedAt: iso(now), step: 1, nextStepAt: now + RESUME.STEP };
}
export function pauseRate(st) {
  if (!st || st.phase === 'paused') return 0;
  if (st.phase === 'running') return st.full;
  return Math.min(st.full, Math.round(st.full * RESUME.SHARE * st.step * 100) / 100);
}
export function pauseTick(st, now) {
  if (st?.phase !== 'resuming') return st;
  const s = { ...st };
  while (s.phase === 'resuming' && now >= s.nextStepAt) { s.step++; s.nextStepAt += RESUME.STEP; if (pauseRate(s) >= s.full) { s.phase = 'running'; s.nextStepAt = null; } }
  return s;
}
export function pauseRefused(st, { now, status }) {
  if (st?.phase !== 'resuming' && st?.phase !== 'running') return st;
  return pauseStart(now, st.full, { refusedAt: iso(now), refusedStatus: status, cycles: (st.cycles ?? 0) + 1 });
}

// Disjoncteur du relevé : au bout de `threshold` échecs d'affilée, pause progressive (même règle que ci-dessus) ;
// un seul essai à la fois ensuite (demi-ouvert). Un Retry-After ouvre la pause tout de suite, pour sa durée au moins.
// 30/11 (pilote automatique) : une panne réseau ou du relais (5xx, 502/504, délai, relais injoignable) n'attend jamais plus de
// NET_MAX ; un vrai refus (403/429 de Blizzard, refus du relais) garde l'attente longue (jusqu'à 6 h). kind = 'net' | 'refus'.
export const BREAKER_NET_MAX = 5 * 60e3;   // 02/12 (soir) : 30 → 5 min ; panne locale : 30 s, 1, 2, 5 min (LOCAL_RETRY)
export function makeBreaker({ threshold = 3, ...opts } = {}) {
  const b = { fails: 0, trips: 0, until: 0, blocked: false, blockedSince: null, probing: false, kind: null, tripTimes: [], blizz: false };   // blizz (10/12) : la dernière série d'échecs contient une réponse de Blizzard (403 / 429 / 5xx)
  b.allow = (now = Date.now()) => {
    if (now < b.until) return false;
    if (b.fails >= threshold) { if (b.probing) return false; b.probing = true; }   // demi-ouvert : un seul essai à la fois
    return true;
  };
  b.ok = () => { b.fails = 0; b.trips = 0; b.until = 0; b.probing = false; b.blocked = false; b.blockedSince = null; b.kind = null; };
  b.tripsLastHour = (now = Date.now()) => b.tripTimes.filter(t => now - t < 3600e3).length;
  b.fail = (status, now = Date.now(), retryAfter = 0) => {
    b.fails++; b.probing = false;
    b.blizz = (b.fails > 1 && b.blizz) || status === 403 || status === 429 || status >= 500;
    const refus = status === 403 || status === 429;
    if (refus || b.kind == null || b.fails === 1) b.kind = refus ? 'refus' : (b.kind === 'refus' && b.fails > 1 ? 'refus' : 'net');
    const dopts = b.kind === 'net' ? { ...opts, max: Math.min(opts.max ?? BACKOFF.MAX, BREAKER_NET_MAX) } : opts;
    if (status === 403 && !b.blocked) { b.blocked = true; b.blockedSince = now; }
    if ((status === 403 || status === 429) && b.fails < threshold) b.fails = threshold;   // 29/11 : arrêt net au premier 403 ou 429
    if (now < b.until && b.fails > threshold) { if (retryAfter > 0) b.until = Math.max(b.until, now + retryAfter); return true; }   // déjà ouvert : les réponses encore en route ne doublent pas l'attente
    if (b.fails >= threshold) { b.trips++; b.tripTimes = [...b.tripTimes.filter(t => now - t < 3600e3), now]; b.until = now + Math.max(b.kind === 'net' ? localRetryDelay(b.trips) : backoffDelay(b.trips, dopts), retryAfter || 0); return true; }   // disjoncte
    if (retryAfter > 0) { b.until = Math.max(b.until, now + retryAfter); return true; }
    return false;
  };
  b.state = (now = Date.now()) => ({ open: now < b.until, until: b.until > now ? new Date(b.until).toISOString() : null, fails: b.fails, trips: b.trips, kind: b.kind, tripsLastHour: b.tripsLastHour(now),
    blocked: b.blocked, blockedSince: b.blockedSince ? new Date(b.blockedSince).toISOString() : null });
  return b;
}

// ---------------------------------------------------------------- pilote automatique (30/11, demande du user)
// Reprise douce après un disjoncteur : 50 % du rythme (25 % après 3 ouvertures ou plus en une heure), +25 % toutes les 15 min
// sans incident, jusqu'à 100 % (null = plus de limitation). S'applique aux deux voies, en plus du frein.
export const RECOVERY = { START: 0.5, START_REPEAT: 0.25, REPEAT: 3, STEP: 0.25, EVERY: 15 * 60e3 };
export function recoveryStart(tripsLastHour, now) {
  return { factor: tripsLastHour >= RECOVERY.REPEAT ? RECOVERY.START_REPEAT : RECOVERY.START, nextStepAt: now + RECOVERY.EVERY };
}
export function recoveryTick(r, now) {
  if (!r) return null;
  const s = { ...r };
  while (now >= s.nextStepAt) { s.factor = Math.min(1, s.factor + RECOVERY.STEP); s.nextStepAt += RECOVERY.EVERY; }
  return s.factor >= 1 ? null : s;
}
// Sortie du relais (adresse vue par Blizzard, lue sur /health du relais). L'adresse bloquée du serveur n'est jamais acceptée.
export const BLOCKED_EGRESS = '185.125.27.72';
export const isIPv4 = v => typeof v === 'string' && /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(v);
// 'ok' | 'stop' (sortie inattendue ou bloquée) | 'learn' (pas d'attendue : on note celle-ci) | 'unknown' (relais muet ou réponse illisible)
export function egressDecision({ seen, expected }) {
  if (!isIPv4(seen)) return 'unknown';
  if (seen === BLOCKED_EGRESS) return 'stop';
  if (!isIPv4(expected)) return 'learn';
  return seen === expected ? 'ok' : 'stop';
}
// journal des décisions du pilote : les plus récentes d'abord, MAX entrées
export function makeAutoLog(max = 30) {
  const log = [];
  return {
    add(e, now = Date.now()) { const x = { at: new Date(now).toISOString(), action: e.action, reason: e.reason ?? null, next: e.next ?? null, alert: !!e.alert }; log.unshift(x); if (log.length > max) log.length = max; return x; },
    list: () => log.slice(),
  };
}

// compteurs sur 24 h glissantes (30/11) : 24 cases d'une heure ; total() = somme des 24 dernières heures, par clé
export function makeCounter24(now = () => Date.now()) {
  const slots = Array(24).fill(null);
  return {
    add(k, n = 1) { const h = Math.floor(now() / 3600e3), i = h % 24; if (slots[i]?.h !== h) slots[i] = { h, c: {} }; slots[i].c[k] = (slots[i].c[k] ?? 0) + n; },
    total() { const h = Math.floor(now() / 3600e3), out = {}; for (const s of slots) if (s && h - s.h < 24) for (const [k, v] of Object.entries(s.c)) out[k] = (out[k] ?? 0) + v; return out; },
  };
}
// type d'un appel Blizzard d'après son chemin
const CHAR_PARTS = { '': 'profile', '/professions': 'professions', '/equipment': 'equipment', '/statistics': 'statistics', '/achievements/statistics': 'achStats',
  '/character-media': 'media', '/pvp-summary': 'pvp', '/reputations': 'reputations' };
export function callKind(path) {
  const p = String(path).split('?')[0];
  if (/^\/data\/wow\/guild\/[^/]+\/roster$/.test(p)) return 'roster';
  const m = p.match(/^\/profile\/wow\/character\/[^/]+(\/.*)?$/);
  if (m) return CHAR_PARTS[m[1] ?? ''] ?? 'other';
  return 'other';
}

// temps des tâches synchrones du fil du relevé (30/11, chasse au p99 de la boucle) : fenêtres de 10 min ; snapshot = la fenêtre
// courante et la précédente, par tâche { n, avg, max, total } en ms, triées par max (les plus longues d'abord)
export const TASK_WINDOW = 10 * 60e3;
export function makeTaskTimes(now = () => Date.now()) {
  let cur = { at: now(), t: {} }, prev = null;
  const roll = () => { if (now() - cur.at >= TASK_WINDOW) { prev = cur; cur = { at: now(), t: {} }; } };
  const view = w => Object.fromEntries(Object.entries(w?.t ?? {}).sort((a, b) => b[1].max - a[1].max).slice(0, 15)
    .map(([k, v]) => [k, { n: v.n, avg: Math.round(v.total / v.n * 10) / 10, max: Math.round(v.max * 10) / 10, total: Math.round(v.total) }]));
  return {
    add(name, ms) { roll(); const e = cur.t[name] ??= { n: 0, total: 0, max: 0 }; e.n++; e.total += ms; if (ms > e.max) e.max = ms; },
    snapshot() { roll(); return { since: new Date(cur.at).toISOString(), now: view(cur), prev: prev ? view(prev) : null }; },
  };
}
