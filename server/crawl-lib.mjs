// Relevé continu de tout le serveur (fonctions pures, testées dans crawl-lib.test.mjs).
// Le moteur (base SQLite, appels Blizzard, boucle) est dans crawl.mjs.
import { score, pickStats, skillSnapshot } from '../scripts/build.mjs';

export const DAY = 864e5;
export const CRAWL = {
  RATE: 5,              // appels Blizzard par seconde (≈ 18 000 / h) : loin de la limite Blizzard (36 000 / h) ; 28/11 : 9/s a mené à un blocage
  WORKERS: 4,
  SOFT_RATE: 2,         // reprise en douceur après un blocage : 2 appels / s pendant 2 h           // lecteurs en parallèle (28/11 : 12 faisaient des rafales)
  RATE_MAX: 5,          // plafond du réglage admin = plafond dur GUARD.PER_SEC (29/11)
  CALLS_CHAR: 5,        // profil, métiers, équipement, statistiques, statistiques de hauts faits
  MIN_LEVEL: 10,        // l'armurerie ne montre rien en dessous
  REFRESH_ACTIVE: 1,    // jours entre deux relectures d'un personnage actif
  REFRESH_IDLE: 7,      // … d'un personnage qui ne bouge plus
  ACTIVE_DAYS: 14,      // « actif » : a progressé ces 14 derniers jours
  ROSTER_DAYS: 3,       // jours entre deux lectures de la liste d'une guilde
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
export function nextVisit(today, activeDay, first = false) {
  if (first) return today + CRAWL.REFRESH_ACTIVE;
  const active = activeDay != null && today - activeDay <= CRAWL.ACTIVE_DAYS;
  return today + (active ? CRAWL.REFRESH_ACTIVE : CRAWL.REFRESH_IDLE);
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
export function crawlPlayer(region, slug, c) {
  const s = score(c, null);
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
    ruleset: p.ruleset?.name ?? prev.ruleset, rulesetId: p.ruleset?.id ?? prev.rulesetId, lastLogin: p.last_login_timestamp ?? prev.lastLogin };
}

// point d'historique du jour (même format que data/history) et « a-t-il progressé ? »
export function histPoint(player) {
  const s = skillSnapshot(player);
  return { t: player.total, s, ...(player.stats?.hk != null ? { hk: player.stats.hk } : {}) };
}
export function moved(prev, cur) {
  if (!prev) return false;                                   // premier passage : rien à comparer
  return prev.t !== cur.t || (prev.hk ?? 0) !== (cur.hk ?? 0) || JSON.stringify(prev.s) !== JSON.stringify(cur.s);
}

// file de découverte : d'abord les sources sûres (Scout, guildes suivies), puis les plus hauts niveaux
export function discoverOrder(a, b) {
  return (SRC_PRIO[a.src] ?? 9) - (SRC_PRIO[b.src] ?? 9) || (b.level ?? 0) - (a.level ?? 0) || a.key.localeCompare(b.key);
}

// Régulateur du débit, recalculé chaque minute (comme la difficulté de Bitcoin, en très simple) :
// un refus de Blizzard divise le débit par deux, chaque minute sans refus le remonte d'un demi-cran jusqu'au réglage ;
// au-delà de HOUR_CAP appels sur l'heure glissante, le relevé de fond s'arrête (les visiteurs gardent leur marge jusqu'à HOUR_MAX).
export const HOUR_CAP = 14000, HOUR_MAX = 15000;   // 29/11 : relevé de fond / total avec les visiteurs, deux régions comprises (Blizzard : 36 000 / h)
// Garde-fous durs (29/11, après le blocage du 28/11 : voir blizzard-blocage.md). Appliqués par le code, aucun réglage ne les dépasse.
//   PER_SEC     : appels par seconde au plus, toutes régions (Blizzard : 100 / s)
//   HOUR / DAY  : appels par heure glissante et par jour UTC, toutes régions, visiteurs compris
//   INFLIGHT    : requêtes Blizzard en cours au même moment
//   JITTER      : aléa de 0 à +40 % sur l'écart entre deux appels (régulier, jamais en rafale, jamais plus vite que PER_SEC)
//   TOKEN_GAP   : au plus une demande de jeton par heure ; le jeton (24 h) est gardé sur disque et réutilisé après un redémarrage
//   LOOKUP_*    : recherches de visiteurs inconnues (5 appels chacune) par minute et par heure ; un nom introuvable n'est pas redemandé avant 24 h
export const GUARD = { PER_SEC: 5, HOUR: HOUR_MAX, DAY: 200000, INFLIGHT: 4, JITTER: 0.4, TOKEN_GAP: 3600e3, LOOKUP_MIN: 6, LOOKUP_HOUR: 60, LOOKUP_MISS_TTL: 24 * 3600e3 };
// écart entre deux appels pour un rythme donné (borné par PER_SEC) : jamais moins de 1/rate s, plus un aléa de 0 à +40 %
export function paceGap(rate, rnd = Math.random) {
  const r = Math.min(GUARD.PER_SEC, rate); if (!(r > 0)) return Infinity;
  return Math.round(1000 / r * (1 + GUARD.JITTER * rnd()));
}
// budget : peut-on faire n appels de plus ? (heure glissante, jour UTC) — le fond s'arrête à HOUR_CAP, les visiteurs à HOUR
export function budgetAllows({ hour, day }, n = 1, manual = false) {
  if (day + n > GUARD.DAY) return 'jour';
  if (hour + n > (manual ? GUARD.HOUR : HOUR_CAP)) return 'heure';
  return null;
}
// recherches de visiteurs : fenêtre glissante de dates (ms) ; renvoie la raison du refus ou null
export function lookupAllowed(times, now = Date.now()) {
  const m = times.filter(t => now - t < 60e3).length, h = times.filter(t => now - t < 3600e3).length;
  return m >= GUARD.LOOKUP_MIN ? 'minute' : h >= GUARD.LOOKUP_HOUR ? 'heure' : null;
}
// jeton : réutilisé tant qu'il est valable ; nouvelle demande seulement s'il a expiré et que la dernière date d'au moins TOKEN_GAP
export function tokenDecision({ tok, exp, lastReq }, now = Date.now()) {
  if (tok && now < exp) return 'reuse';
  if (Number.isFinite(lastReq) && now - lastReq < GUARD.TOKEN_GAP) return 'wait';
  return 'request';
}
export const slowDown = rate => Math.max(1, rate / 2);
export const speedUp = (rate, target, since429) => (since429 > 60e3 && rate < target ? Math.min(target, rate + 0.5) : Math.min(rate, target));
export function regMode({ rate, target, hourCalls, manualLastMin }) {
  if (hourCalls >= HOUR_CAP) return 'pause';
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
export function makeBackoff(opts = {}) {
  const b = { fails: 0, until: 0, lastStatus: null, lastAt: null };
  b.allow = (now = Date.now()) => now >= b.until;
  b.fail = (status, now = Date.now(), retryAfter = 0) => {
    b.fails++; b.lastStatus = status; b.lastAt = now;
    b.until = now + Math.max(backoffDelay(b.fails, opts), retryAfter || 0);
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
export function makeBreaker({ threshold = 3, ...opts } = {}) {
  const b = { fails: 0, trips: 0, until: 0, blocked: false, blockedSince: null, probing: false };
  b.allow = (now = Date.now()) => {
    if (now < b.until) return false;
    if (b.fails >= threshold) { if (b.probing) return false; b.probing = true; }   // demi-ouvert : un seul essai à la fois
    return true;
  };
  b.ok = () => { b.fails = 0; b.trips = 0; b.until = 0; b.probing = false; b.blocked = false; b.blockedSince = null; };
  b.fail = (status, now = Date.now(), retryAfter = 0) => {
    b.fails++; b.probing = false;
    if (status === 403 && !b.blocked) { b.blocked = true; b.blockedSince = now; }
    if ((status === 403 || status === 429) && b.fails < threshold) b.fails = threshold;   // 29/11 : arrêt net au premier 403 ou 429
    if (now < b.until && b.fails > threshold) { if (retryAfter > 0) b.until = Math.max(b.until, now + retryAfter); return true; }   // déjà ouvert : les réponses encore en route ne doublent pas l'attente
    if (b.fails >= threshold) { b.trips++; b.until = now + Math.max(backoffDelay(b.trips, opts), retryAfter || 0); return true; }   // disjoncte
    if (retryAfter > 0) { b.until = Math.max(b.until, now + retryAfter); return true; }
    return false;
  };
  b.state = (now = Date.now()) => ({ open: now < b.until, until: b.until > now ? new Date(b.until).toISOString() : null, fails: b.fails, trips: b.trips,
    blocked: b.blocked, blockedSince: b.blockedSince ? new Date(b.blockedSince).toISOString() : null });
  return b;
}
