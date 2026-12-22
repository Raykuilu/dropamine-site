// Dropamine Hiscores — récupère les personnages inscrits via l'API Blizzard (WoW Forever),
// calcule leur niveau total à la façon de Dropamine et écrit les données du site.
//
// Entrée  : data/registry.json   personnages inscrits, « région/prénom-nom » (région par défaut : eu)
//           data/uploads.json    armes envoyées par les joueurs (fichier Dropamine), par clé « région/slug »
// Sorties : site/data/hiscores.json    classement + fiches, lu par le site
//           site/data/changelog.json   dernières versions de l'addon (CHANGELOG de Dropamine)
//           data/history/{région}/{slug}.json  un point par jour, pour les courbes (versionné)
//
// Secrets : BNET_CLIENT_ID / BNET_CLIENT_SECRET (variables d'environnement, jamais écrites).
// Node 20+ (fetch natif), aucune dépendance.

import { readFile, writeFile, mkdir, rename, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { homeAgg } from './home-agg.mjs';
import { parseNdjsonBuf } from '../server/export-format.mjs';   // P1 (11/12) : module sans import, partagé avec le serveur

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const REGIONS = ['eu', 'us', 'tw'];
const LOCALE = { eu: 'fr_FR', us: 'en_US', tw: 'zh_TW' };
const WEAPON_CLASS = 2;          // item_class « Arme »
const TOTAL_MAX = 2460;          // niveau total maximum de Dropamine
// mêmes règles que l'addon (Core.lua : ResolveCombatTiles, SECOND_SLOT_BY_CLASS)
const RANGED_ONLY = new Set(['bows', 'guns', 'crossbows', 'thrown']);
const RANGED_KINDS = new Set([...RANGED_ONLY, 'wands']);
const MELEE_KINDS = new Set(['axes', 'axes2h', 'maces', 'maces2h', 'swords', 'swords2h', 'polearms', 'staves', 'fist', 'daggers', 'unarmed']);
const SECOND_BY_CLASS = { 9: 'wands', 8: 'wands', 5: 'wands', 11: 'feral', 3: 'ranged', 1: 'ranged', 4: 'ranged' };   // paladin, chaman : aucune
const SECONDARY_PROFS = new Set([185, 356, 129]);   // Cuisine, Pêche, Secourisme
// sous-classe d'arme Blizzard → identifiant de compétence de l'addon (Catalog.lua de Dropamine)
const WEAPON_ID = { 0: 'axes', 1: 'axes2h', 2: 'bows', 3: 'guns', 4: 'maces', 5: 'maces2h', 6: 'polearms', 7: 'swords',
  8: 'swords2h', 10: 'staves', 13: 'fist', 15: 'daggers', 16: 'thrown', 18: 'crossbows', 19: 'wands' };
const HISTORY_DAYS = 30;         // points gardés par personnage (conditions Blizzard : 30 jours maximum)
const CHANGELOG_URL = 'https://raw.githubusercontent.com/Raykuilu/Dropamine/main/CHANGELOG.md';
const CHANGELOG_FR_URL = 'https://raw.githubusercontent.com/Raykuilu/Dropamine/main/CHANGELOG.fr.md';   // traduction (versions récentes)

// ---------------------------------------------------------------------------
export async function token() {
  if (blizzardOff()) throw new Error('BLIZZARD=off : aucun appel Blizzard');   // d'abord : la CI n'a pas d'identifiants
  const id = process.env.BNET_CLIENT_ID, secret = process.env.BNET_CLIENT_SECRET;
  if (!id || !secret) throw new Error('BNET_CLIENT_ID / BNET_CLIENT_SECRET manquants');
  await pace();
  BLIZZARD_CALLS.n++;
  const res = await fetch('https://oauth.battle.net/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64') },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });
  if (!res.ok) throw new Error(`jeton refusé (${res.status})`);
  return (await res.json()).access_token;
}

// appels réellement envoyés à Blizzard pendant ce build (jeton et réessais compris) : queue.runs[].calls (Admin 4.0)
export const BLIZZARD_CALLS = { n: 0 };
// 30/11 : les 429 tombaient pendant les runs de mise à jour (rafales depuis GitHub, même client que le serveur).
// Tout appel Blizzard du build passe par pace() : au plus BUILD_PACE.PER_SEC départs par seconde, régulièrement espacés
// (pas de rafale au démarrage) ; BLIZZARD=off (push, lancements du serveur) : aucun appel du tout.
export const BUILD_PACE = { PER_SEC: 4 };
export const blizzardOff = (env = process.env) => String(env.BLIZZARD ?? '').toLowerCase() === 'off';
let paceNext = 0;
export async function pace(now = () => Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms))) {
  const gap = 1000 / BUILD_PACE.PER_SEC, t = now(), at = Math.max(t, paceNext);
  paceNext = at + gap;
  if (at > t) await sleep(at - t);
}
export const _resetPace = () => { paceNext = 0; };
// allLocales : noms dans toutes les langues (objet { en_US, fr_FR, … }) au lieu d'une seule
export async function get(tok, region, path, allLocales = false) {
  const sep = path.includes('?') ? '&' : '?';
  const url = `https://${region}.api.blizzard.com${path}${sep}namespace=profile-forever-${region}${allLocales ? '' : `&locale=${LOCALE[region] || 'en_US'}`}`;
  if (blizzardOff()) throw new Error('BLIZZARD=off : aucun appel Blizzard');
  for (let attempt = 0; attempt < 3; attempt++) {
    await pace();
    BLIZZARD_CALLS.n++;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
    if (res.status === 404) return null;                       // personnage < niveau 10, ou pas encore visible
    if (res.status === 429) { await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); continue; }
    if (!res.ok) throw new Error(`${region}${path} → ${res.status}`);
    return res.json();
  }
  throw new Error(`${region}${path} → trop de requêtes`);
}

// « Ray Kuilu », « ray-kuilu », « EU/Ray-Kuilu » → { region, slug }
export function parseEntry(raw, fallbackRegion = 'eu') {
  let s = String(raw ?? '').trim();
  let region = fallbackRegion;
  const m = s.match(/^([a-z]{2})\s*[/:]\s*(.+)$/i);
  if (m && REGIONS.includes(m[1].toLowerCase())) { region = m[1].toLowerCase(); s = m[2]; }
  const slug = s.toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return slug.includes('-') ? { region, slug, key: `${region}/${slug}` } : null;
}

// ---------------------------------------------------------------------------
// Calcul : niveau + métiers + Défense (API) + armes (fichier Dropamine, sinon estimées)
// Une compétence d'arme ne baisse jamais en jeu : chaque arme de la ligne Dropamine garde au moins son meilleur rang
// vu dans l'historique (une ligne fausse, ex. combat farouche à 1 avec Dropamine 3.12.1, ne fait plus rien baisser)
export function weaponFloor(upload, hist = []) {
  if (!upload || !Array.isArray(upload.weaponList)) return upload;
  const best = {};
  for (const h of hist) for (const [k, v] of Object.entries(h.s ?? {})) if (k[0] === 'w' && Number.isFinite(v)) best[k.slice(1)] = Math.max(best[k.slice(1)] ?? 0, v);
  const weaponList = upload.weaponList.map(w => ({ ...w, rank: Math.max(+w.rank || 0, best[String(w.id)] ?? 0) }));
  return { ...upload, weaponList, weapons: weaponList.reduce((n, w) => n + (+w.rank || 0), 0) };
}
// 04/12 (règle validée par le user, « fix oui ») : canne à pêche en main (sous-classe 20, absente de WEAPON_ID) : on compte la
// dernière arme de mêlée portée avant la canne, pas « mains nues ». Ordre : ligne Dropamine plus récente que la dernière mêlée vue
// (equipped écrit par l'addon), sinon la mêlée gardée de la fiche précédente, sinon la meilleure mêlée de la liste d'armes (comme l'addon).
// Même règle côté serveur (mergeWith, server/hs-index.mjs) et build (score, withServer). Rien en main sans canne : « unarmed », inchangé.
const FISHING_POLE = 20;
export const holdsPole = equipment => (equipment?.equipped_items ?? []).some(i => i.slot?.type === 'MAIN_HAND' && i.item_class?.id === WEAPON_CLASS && i.item_subclass?.id === FISHING_POLE);
const realMelee = id => id != null && id !== 'unarmed' && MELEE_KINDS.has(String(id));
// eq : armes portées (mêlée gardée éventuelle + 2e case) ; list : [{ id, rank, est? }] ; drop : equipped de la ligne Dropamine, si plus récente
export function poleEquipped(eq, list, drop = null) {
  const second = (eq ?? []).filter(id => !MELEE_KINDS.has(String(id)));
  const bestMelee = (list ?? []).filter(w => !w.est && realMelee(w.id) && +w.rank > 0).sort((a, b) => b.rank - a.rank)[0]?.id;
  const melee = (drop ?? []).find(realMelee) ?? (eq ?? []).find(realMelee) ?? (bestMelee != null ? String(bestMelee) : null);
  return [melee, ...second].filter(Boolean);
}
// la ligne Dropamine (at) est-elle plus récente que la dernière mêlée vue sur l'armurerie (meleeAt) ?
// la ligne n'a qu'un jour (at = AAAA-MM-JJ) : le même jour compte (avant la canne, eq= est la mêlée en main ; après, celle d'avant la canne)
export const dropNewer = (at, meleeAt) => { const a = String(at ?? '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(a) && !(String(meleeAt ?? '').slice(0, 10) > a); };
export function score({ profile, professions, equipment, statistics }, upload, { prev = null, now = () => new Date().toISOString() } = {}) {
  const level = profile.level ?? 0;
  const profs = [];
  for (const kind of ['primaries', 'secondaries']) {
    for (const p of professions?.[kind] ?? []) {
      const t = p.tiers?.[0];
      if (t) profs.push({ id: p.profession.id, name: p.profession.name, skill: t.skill_points, max: t.max_skill_points, recipes: t.known_recipes?.length ?? 0 });
    }
  }
  // comme l'addon : les 2 meilleurs métiers principaux + Cuisine, Pêche, Secourisme (la Monte n'entre pas)
  const primaries = profs.filter(p => !SECONDARY_PROFS.has(p.id) && (professions?.primaries ?? []).some(x => x.profession.id === p.id))
    .sort((a, b) => b.skill - a.skill).slice(0, 2);
  const profTotal = [...primaries, ...profs.filter(p => SECONDARY_PROFS.has(p.id))].reduce((s, p) => s + p.skill, 0);
  const defense = statistics?.defense?.base ?? 0;

  // comme l'addon : 3 cases de combat = l'arme de mêlée en main + une 2e compétence selon la classe + Défense
  const items = (equipment?.equipped_items ?? []).filter(i => i.item_class?.id === WEAPON_CLASS)
    .map(i => ({ slot: i.slot?.type, kind: WEAPON_ID[i.item_subclass?.id] })).filter(i => i.kind);
  const mh = items.find(i => i.slot === 'MAIN_HAND') ?? items.find(i => !i.slot && !RANGED_KINDS.has(i.kind));
  const rg = items.find(i => i.slot === 'RANGED') ?? items.find(i => !i.slot && RANGED_KINDS.has(i.kind));
  const mode = SECOND_BY_CLASS[profile.character_class?.id];
  const uploaded = upload && Number.isFinite(upload.weapons);
  const list = uploaded && Array.isArray(upload.weaponList)
    ? upload.weaponList.map(w => ({ id: String(w.id), rank: Math.min(+w.rank || 0, 5 * level) })).filter(w => w.rank > 0) : [];
  const rankOf = id => list.find(w => w.id === id)?.rank ?? 0;
  const best = ids => list.filter(w => ids.has(w.id)).sort((a, b) => b.rank - a.rank)[0]?.id ?? null;
  // canne en main : mêlée gardée de la fiche précédente ; meleeAt = moment où la canne a remplacé cette mêlée (repris tant que la canne reste)
  const pole = holdsPole(equipment);
  const kept = pole ? (prev?.equipped ?? []).find(realMelee) ?? null : null;
  const meleeAt = pole ? (prev?.fishingPole ? prev.meleeAt ?? null : kept ? now() : null) : null;
  const meleeId = pole ? poleEquipped(kept ? [kept] : [], list, uploaded && dropNewer(upload.at, meleeAt) ? upload.equipped : null)[0] ?? null
    : mh && !RANGED_KINDS.has(mh.kind) ? mh.kind : items.length ? best(MELEE_KINDS) : 'unarmed';
  const secondId = mode === 'feral' ? 'feral' : mode === 'wands' ? 'wands'
    : mode === 'ranged' ? (rg && RANGED_ONLY.has(rg.kind) && (!uploaded || rankOf(rg.kind)) ? rg.kind : uploaded ? best(RANGED_ONLY) : null) : null;
  const equipped = [meleeId, secondId].filter(Boolean);

  let weapons, weaponsSource, weaponList;
  if (uploaded) {
    // ligne « /drop hiscores » : chaque arme plafonnée à 5 × le niveau actuel ; seules les 2 cases de combat comptent
    weaponList = list;
    weapons = list.length ? rankOf(meleeId) + (secondId ? rankOf(secondId) : 0) : Math.min(upload.weapons, 2 * 5 * level);
    weaponsSource = 'dropamine';
  } else {
    // estimation : l'arme de mêlée et l'arme à distance (ou baguette) équipées, comptées au maximum (5 × niveau) ;
    // pour un druide, le Combat farouche (sa 2e compétence, sans objet) aussi, comme dans l'addon
    const kinds = [pole ? meleeId : mh && !RANGED_KINDS.has(mh.kind) ? mh.kind : null, rg && secondId === rg.kind ? rg.kind : mode === 'wands' && rg?.kind === 'wands' ? 'wands' : mode === 'feral' ? 'feral' : null].filter(Boolean);
    weaponList = kinds.map(id => ({ id, rank: 5 * level, est: true }));
    weapons = kinds.length * 5 * level; weaponsSource = 'estimate';
  }
  const total = level + defense + weapons + profTotal;
  return {
    level, defense, weapons, weaponsSource, weaponList, equipped, professions: profs,
    parts: { level, combat: defense + weapons, professions: profTotal },
    total, max: TOTAL_MAX, complete: weaponsSource === 'dropamine',
    ...(pole ? { fishingPole: true, meleeAt } : {}),
    // équipement porté (emplacement, objet) : base des suggestions de « Ma chasse »
    gear: (equipment?.equipped_items ?? []).filter(i => i.slot?.type && i.item?.id).map(i => [i.slot.type, i.item.id]),
  };
}

// derniers loots datés : ce qui apparaît dans le carnet (ou devient « trouvé » dans la chasse) depuis l'export précédent.
// Le premier export d'un joueur ne compte pas (tout serait « nouveau »). Rien de plus vieux que 30 jours.
export function newLoots(prev, up, today) {
  const old = prev?.loots ?? [], fresh = [];
  const before = prev?.dropamine?.collection?.items;
  if (Array.isArray(up?.collection?.items) && Array.isArray(before) && before.length) {
    const b = new Set(before);
    for (const id of up.collection.items) if (!b.has(id)) fresh.push(id);
  }
  if (Array.isArray(prev?.dropamine?.hunt)) {
    const was = new Set(prev.dropamine.hunt.filter(h => h.drops > 0).map(h => h.id));
    for (const h of up?.hunt ?? []) if (h.drops > 0 && !was.has(h.id) && !fresh.includes(h.id)) fresh.push(h.id);
  }
  const day = String(up?.at ?? today).slice(0, 10) || today;
  const cutoff = new Date(Date.parse(today) - 29 * 864e5).toISOString().slice(0, 10);
  const seen = new Set(old.map(x => x[0]));
  return [...fresh.filter(id => !seen.has(id)).map(id => [id, day]), ...old].filter(x => x[1] >= cutoff).slice(0, 30);
}

// valeurs du jour, en clés courtes : l = niveau, d = Défense, p{id} = métier, w{arme} = arme (sauf estimations)
export function skillSnapshot(s) {
  const o = { l: s.level, ...(s.defenseEst ? {} : { d: s.defense }) };   // Défense estimée (relevé, 30/11) : hors des gains
  for (const p of s.professions ?? []) o['p' + p.id] = p.skill;
  for (const w of s.weaponList ?? []) if (!w.est) o['w' + w.id] = w.rank;
  return o;
}

// chasse vérifiée par l'armurerie : un objet de la liste de chasse compte le jour où on le voit porté, s'il était encore
// cherché au relevé précédent (hq = objets cherchés et pas encore portés ; hf = trouvés ce jour-là, cumulés sur la journée).
// Premier relevé : seulement la base (rien ne compte). Un objet déjà porté quand il entre dans la liste ne compte pas.
export function huntCheck(last, today, huntIds, gearIds) {
  const want = [...new Set((huntIds ?? []).filter(Number.isFinite))];
  if (!want.length && !last?.hq) return {};
  const worn = new Set(gearIds ?? []);
  const hq = want.filter(id => !worn.has(id));
  const was = new Set(last?.hq ?? []);
  const found = last?.hq ? want.filter(id => worn.has(id) && was.has(id)) : [];
  const hf = [...new Set([...(last?.d === today ? last.hf ?? [] : []), ...found])];
  return { hq, ...(hf.length ? { hf } : {}) };
}

// statistiques de l'armurerie, par identifiant (stables quelle que soit la langue)
export const STAT_IDS = { 107: 'kills', 98: 'quests', 60: 'deaths', 349: 'flights', 932: 'dungeons',
  588: 'hk', 1487: 'killingBlows', 1501: 'pvpDeaths', 318: 'factionDeaths', 319: 'duelsWon', 320: 'duelsLost',
  108: 'critters', 94: 'questsAbandoned', 918: 'dungeonDeaths', 114: 'fallDeaths', 113: 'fatigueDeaths',
  353: 'hearth', 1518: 'fish', 339: 'mounts', 345: 'healthPotions', 922: 'manaPotions', 347: 'food', 346: 'drinks', 1045: 'cheers' };
// réputations : [{ id, n: [en, fr], t: palier 0-7, s: [en, fr], v, m }] de la plus avancée à la moins avancée
export function pickReps(reps) {
  return (reps?.reputations ?? []).filter(r => r.faction?.id && r.standing)
    .map(r => ({ id: r.faction.id, n: [r.faction.name?.en_US ?? '', r.faction.name?.fr_FR ?? r.faction.name?.en_US ?? ''],
      t: r.standing.tier ?? 3, s: [r.standing.name?.en_US ?? '', r.standing.name?.fr_FR ?? ''], v: r.standing.value ?? 0, m: r.standing.max ?? 0, raw: r.standing.raw ?? 0 }))
    .sort((a, b) => b.raw - a.raw).map(({ raw, ...r }) => r);
}
export function pickStats(achStats) {
  // repli sur les noms (fr_FR / en_US) si un identifiant manquait
  const want = { 'Créatures tuées': 'kills', 'Creatures killed': 'kills', 'Quêtes achevées': 'quests', 'Quests completed': 'quests',
    'Nombre total de morts': 'deaths', 'Total deaths': 'deaths', 'Trajets aériens empruntés': 'flights', 'Flight paths taken': 'flights' };
  const out = {};
  const walk = (cats, boss) => cats?.forEach(c => {
    const inBoss = boss || /^boss/i.test(c.name ?? '');
    if (inBoss) c.statistics?.forEach(s => { if (s.quantity > 0) { out.bosses = (out.bosses || 0) + 1; out.bossKills = (out.bossKills || 0) + Math.round(s.quantity); } });
    else c.statistics?.forEach(s => { const k = STAT_IDS[s.id] || want[s.name]; if (k && out[k] == null) out[k] = Math.round(s.quantity); });
    walk(c.sub_categories, inBoss);
  });
  walk(achStats?.categories);
  return out;
}

// Une fiche complète (utilisée aussi par l'inscription pour vérifier qu'un personnage existe)
export async function fetchCharacter(tok, region, slug) {
  const base = `/profile/wow/character/${encodeURIComponent(slug)}`;
  const profile = await get(tok, region, base);
  if (!profile) return null;
  const [professions, equipment, statistics, achStats, media, pvp, reputations] = await Promise.all([
    get(tok, region, `${base}/professions`), get(tok, region, `${base}/equipment`),
    get(tok, region, `${base}/statistics`), get(tok, region, `${base}/achievements/statistics`),
    get(tok, region, `${base}/character-media`).catch(() => null),   // rendu 3D : absent quelques heures après la création
    get(tok, region, `${base}/pvp-summary`).catch(() => null),       // victoires honorables (à vie) et rang JcJ
    get(tok, region, `${base}/reputations`, true).catch(() => null),  // réputations, noms en anglais et en français
  ]);
  return { profile, professions, equipment, statistics, achStats, media, pvp, reputations };
}

// ---------------------------------------------------------------------------
// CHANGELOG de l'addon (Markdown) → versions { version, sections: [{ title, items }] }
export function parseChangelog(md, keep = 6) {
  const versions = [];
  let v = null, sec = null;
  const inline = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  for (const line of md.split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^##\s+(.+)/)) && !line.startsWith('###')) { v = { version: m[1].trim(), sections: [] }; versions.push(v); sec = null; }
    else if (v && !sec && (m = line.match(/^>\s+(.+)/))) { v.title = inline(m[1]).trim(); }   // titre court de la version (« > Titre » sous « ## X.Y.Z »)
    else if (v && (m = line.match(/^###\s+(.+)/))) { sec = { title: m[1].trim(), items: [] }; v.sections.push(sec); }
    else if (v && (m = line.match(/^-\s+(.+)/))) { if (!sec) { sec = { title: '', items: [] }; v.sections.push(sec); } sec.items.push(inline(m[1])); }
    else if (v && sec && (m = line.match(/^\s{2,}-\s+(.+)/))) { sec.items[sec.items.length - 1] += ' — ' + inline(m[1]); }
  }
  return versions.slice(0, keep);
}

// ---------------------------------------------------------------------------
async function readJson(file, fallback) {
  return existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : fallback;
}

// (avant la file d'attente) Guildes suivies (data/guilds.json) → personnages à montrer en aperçu : niveau 10+, ni inscrits, ni retirés
export function previewEntries(rosters, registered, optout) {
  const out = new Map();
  for (const { region, roster } of rosters) {
    for (const m of roster?.members ?? []) {
      const c = m.character, slug = c?.slug?.toLowerCase();
      if (!slug || !slug.includes('-') || (c.level ?? 0) < 10) continue;
      const key = `${region}/${slug}`;
      if (registered.has(key) || optout.has(key) || out.has(key)) continue;
      out.set(key, { region, slug, key, preview: true });
    }
  }
  return [...out.values()];
}

// Scout (data/scouted.json) → aperçus : vus depuis moins de 30 jours, niveau 10+, ni inscrits, ni retirés, ni déjà montrés ;
// les plus récents d'abord, SCOUT_LIMIT au plus par relevé (appels Blizzard)
export const SCOUT_LIMIT = 400;
// guildes suivies relues au plus par mise à jour quand le serveur est arrêté (appels Blizzard)
export const FOLLOW_MAX = 1500;
export function scoutEntries(scouted, taken, optout, day = Math.floor(Date.now() / 864e5)) {
  return Object.entries(scouted?.players ?? {})
    .filter(([key, v]) => (v.d ?? 0) >= day - 30 && (v.l ?? 0) >= 10 && !taken.has(key) && !optout.has(key) && /^(eu|us|tw)\/[^/]+-[^/]+$/.test(key))
    .sort((a, b) => (b[1].d ?? 0) - (a[1].d ?? 0) || (b[1].l ?? 0) - (a[1].l ?? 0))
    .slice(0, SCOUT_LIMIT)
    .map(([key, v]) => { const [region, slug] = key.split('/'); return { region, slug, key, preview: true, scout: v.dun ? { dun: v.dun, d: v.d } : { d: v.d } }; });
}

// ---------------------------------------------------------------------------
// File d'attente des aperçus (data/queue.json) : le site se remplit tout seul, au rythme que l'API supporte.
// Sources : Scout (repérés en jeu), guildes suivies (data/guilds.json), puis les membres des guildes de ces joueurs
// et des inscrits (un seul niveau : un membre ajouté par sa guilde n'ouvre pas la sienne).
// À chaque relevé : NEW nouveaux vérifiés, REFRESH aperçus relus (les plus anciens ; une fois par jour au plus), les autres
// gardent leur dernière fiche. Un aperçu pas relu depuis STALE jours est retiré (conditions Blizzard : 30 jours au plus).
export const QUEUE = { NEW: 150, REFRESH: 500, GUILDS: 10, GUILD_EVERY: 7, MAX_PREVIEWS: 3000, MAX_QUEUE: 20000, STALE: 25, GONE_DAYS: 30 };
const PRIO = { scout: 0, follow: 1, guild: 2 };
const KEY_RE = /^(eu|us|tw)\/[^/]+-[^/]+$/;
// mode de la mise à jour selon le relevé du serveur : off (il ne tourne pas : ancienne file d'attente),
// all (il tourne : on publie tout ce qu'il a lu, sans plafond, plus les aperçus déjà publiés qu'il n'a pas encore relus)
export function serverMode(srv) {
  const st = srv?.status;
  return st && st.target > 0 && Array.isArray(srv.players) ? 'all' : 'off';
}
// export du relevé serveur (/hs/all.gz) : sa première construction après un redémarrage peut prendre ~55 s, et le proxy peut
// répondre une erreur avant (03/12) : 120 s par essai.
// 16/12 (runs 49714771790 et 49715718944) : 3 essais à 30 s ne suffisaient pas, le serveur répondait 404 le temps de son
// redémarrage et de la reconstruction de l'export. Désormais 8 essais, délais croissants (15 s → 75 s, 6 min d'attente en tout),
// et un message « serveur en redémarrage » ; toujours rien de publié si l'export manque à la fin (publishGuard).
export const EXPORT_TRY = { timeout: 120e3, retries: 7, waits: [15e3, 30e3, 45e3, 60e3, 60e3, 75e3, 75e3] };
// réponse typique d'un serveur qui redémarre : 404 (export pas encore reconstruit), 502/503/504 (proxy sans serveur), pas de réponse
// (réseau, délai dépassé) ; un export reçu mais illisible (err.bad) n'en est pas une
export const restarting = err => !!err && !err.bad && (err.status == null || [404, 502, 503, 504].includes(err.status));
// 10/12 (soir) : l'export décompressé (454 Mo de texte pour 59 Mo de .gz le 09/12, environ 7,65 fois) approchait la taille maximale
// d'une chaîne V8 (536 870 888 caractères) : toString levait une erreur, le .catch la changeait en « export absent » et plus rien
// n'était publié. Lu désormais à partir du Buffer, valeur par valeur : les fiches de players une à une, jamais de chaîne de la taille
// de l'export. Même résultat que JSON.parse du texte entier (mêmes clés, même ordre) ; JSON invalide → erreur, comme JSON.parse.
const WS = new Set([0x20, 0x09, 0x0a, 0x0d]);
const skipWs = (b, i) => { while (i < b.length && WS.has(b[i])) i++; return i; };
// fin (exclue) de la valeur JSON qui commence en i : chaîne, objet ou tableau (profondeur, chaînes et échappements suivis), ou valeur simple
function valueEnd(b, i) {
  const c = b[i];
  if (c === 0x22) { for (let j = i + 1; j < b.length; j++) { if (b[j] === 0x5c) j++; else if (b[j] === 0x22) return j + 1; } throw new SyntaxError('export : chaîne non terminée'); }
  if (c === 0x7b || c === 0x5b) {
    let depth = 0;
    for (let j = i; j < b.length; j++) {
      const x = b[j];
      if (x === 0x22) { for (j++; j < b.length && b[j] !== 0x22; j++) if (b[j] === 0x5c) j++; }
      else if (x === 0x7b || x === 0x5b) depth++;
      else if ((x === 0x7d || x === 0x5d) && --depth === 0) return j + 1;
    }
    throw new SyntaxError('export : objet ou tableau non terminé');
  }
  let j = i; while (j < b.length && !WS.has(b[j]) && b[j] !== 0x2c && b[j] !== 0x7d && b[j] !== 0x5d) j++;
  if (j === i) throw new SyntaxError(`export : valeur attendue à l'octet ${i}`);
  return j;
}
// maxString : plus longue chaîne permise (tests) ; par défaut aucune limite autre que celle de V8, jamais atteinte fiche par fiche
export function parseExportBuf(b, { maxString = Infinity, split = 'players' } = {}) {
  const str = (s, e) => { if (e - s > maxString) throw new RangeError(`export : morceau de ${e - s} octets (limite ${maxString})`); return b.toString('utf8', s, e); };
  const parse = (s, e) => JSON.parse(str(s, e));
  let i = skipWs(b, 0);
  if (b[i] !== 0x7b) return parse(0, b.length);   // pas un objet (jamais le cas du serveur) : lu en entier, comme avant
  const out = {}, put = (k, v) => Object.defineProperty(out, k, { value: v, writable: true, enumerable: true, configurable: true });
  i = skipWs(b, i + 1);
  if (b[i] === 0x7d) i++;
  else for (;;) {
    if (b[i] !== 0x22) throw new SyntaxError(`export : clé attendue à l'octet ${i}`);
    const ke = valueEnd(b, i), k = parse(i, ke);
    i = skipWs(b, ke); if (b[i] !== 0x3a) throw new SyntaxError(`export : « : » attendu à l'octet ${i}`);
    i = skipWs(b, i + 1);
    const ve = valueEnd(b, i);
    if (k === split && b[i] === 0x5b) {
      const arr = [];
      let j = skipWs(b, i + 1);
      if (b[j] !== 0x5d) for (;;) {
        const e = valueEnd(b, j); arr.push(parse(j, e));
        j = skipWs(b, e);
        if (b[j] === 0x2c) { j = skipWs(b, j + 1); continue; }
        if (b[j] === 0x5d) break;
        throw new SyntaxError(`export : « , » ou « ] » attendu à l'octet ${j}`);
      }
      put(k, arr);
    } else put(k, parse(i, ve));
    i = skipWs(b, ve);
    if (b[i] === 0x2c) { i = skipWs(b, i + 1); continue; }
    if (b[i] === 0x7d) { i++; break; }
    throw new SyntaxError(`export : « , » ou « } » attendu à l'octet ${i}`);
  }
  if (skipWs(b, i) !== b.length) throw new SyntaxError(`export : texte en trop après l'octet ${i}`);
  return out;
}
// une réponse → données, ou une erreur qui dit la vraie cause (journalisée par fetchExport avant de réessayer)
export async function readExport(r) {
  if (!r.ok) { const e = new Error(`HTTP ${r.status ?? '?'}`); e.status = r.status ?? 0; throw e; }
  let raw, b;
  const bad = m => Object.assign(new Error(m), { bad: true });
  try { raw = Buffer.from(await r.arrayBuffer()); } catch (err) { throw new Error(`lecture de la réponse échouée : ${err.message}`); }
  try { b = gunzipSync(raw); } catch (err) { throw bad(`gunzip échoué (${raw.length} octets reçus) : ${err.message}`); }
  try { return parseExportBuf(b); } catch (err) { throw bad(`export illisible (${Math.round(b.length / 1e6)} Mo de texte) : ${err.message}`); }
}
// P1 (11/12) : export allégé /hs/all.ndjson.gz (server/export-format.mjs : 1re ligne { v: 2, at, status }, une fiche par ligne,
// dernière ligne { end: n }). Essayé d'abord ; absent (404 : serveur pas encore à jour), illisible ou incomplet (pas de ligne de fin,
// nombre de fiches différent) → /hs/all.gz, comme avant. Même résultat pour la suite : { at, status, players } (+ format).
export async function readNdjsonExport(r) {
  if (!r.ok) { const e = new Error(`HTTP ${r.status ?? '?'}`); e.status = r.status; throw e; }
  let raw, b;
  try { raw = Buffer.from(await r.arrayBuffer()); } catch (err) { throw new Error(`lecture de la réponse échouée : ${err.message}`); }
  try { b = gunzipSync(raw); } catch (err) { throw new Error(`gunzip échoué (${raw.length} octets reçus) : ${err.message}`); }
  const j = parseNdjsonBuf(b);
  return { at: j.at, status: j.status, players: j.players, format: 'ndjson' };
}
export async function fetchExport({ fetchImpl = fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), log = console.log, url = 'https://api.dropamine.app/hs/all.gz',
  ndjsonUrl = 'https://api.dropamine.app/hs/all.ndjson.gz' } = {}) {
  let tryNd = !!ndjsonUrl, last = null;
  const n = EXPORT_TRY.retries + 1;
  for (let i = 0; i <= EXPORT_TRY.retries; i++) {
    if (i) {
      const w = EXPORT_TRY.waits[i - 1] ?? EXPORT_TRY.waits.at(-1);
      log(restarting(last)
        ? `serveur en redémarrage (export en reconstruction, ${last?.message ?? 'pas de réponse'}) : nouvel essai dans ${w / 1e3} s (${i}/${EXPORT_TRY.retries})`
        : `export du serveur pas encore prêt : nouvel essai dans ${w / 1e3} s (${i}/${EXPORT_TRY.retries})`);
      await sleep(w);
    }
    if (tryNd) {
      const j = await fetchImpl(ndjsonUrl, { signal: AbortSignal.timeout(EXPORT_TRY.timeout) }).then(readNdjsonExport)
        .catch(err => {
          if (err?.status === 404) { tryNd = false; log('export allégé (ndjson) absent du serveur : lecture de /hs/all.gz'); }
          else log(`export allégé (ndjson) : essai ${i + 1}/${n} refusé : ${err?.message ?? err} ; lecture de /hs/all.gz`);
          return null;
        });
      if (j) { log(`export du serveur : format ndjson, ${j.players.length} fiches`); return j; }
    }
    const j = await fetchImpl(url, { signal: AbortSignal.timeout(EXPORT_TRY.timeout) }).then(readExport)
      .catch(err => { last = err; log(`export du serveur : essai ${i + 1}/${n} échoué : ${err?.message ?? err}`); return null; });
    if (j) return j;
    // /hs/all.gz aussi en 404 : c'est le serveur entier qui redémarre, le ndjson sera redemandé à l'essai suivant
    if (last?.status === 404 && ndjsonUrl) tryNd = true;
  }
  const wait = EXPORT_TRY.waits.reduce((a, b) => a + b, 0) / 60e3;
  log(`export du serveur toujours absent après ${n} essais (environ ${Math.round(wait)} min d'attente)${restarting(last) ? ' : serveur en redémarrage ou arrêté' : ''}`);
  return null;
}
// Garde-fou de publication (incident du 01/12, 13:22 UTC : l'export /hs/all.gz manquait, la mise à jour est passée en mode
// « off » et a publié un home.json de 14 joueurs). On ne publie jamais sans l'export du serveur, ni quand le nombre de joueurs
// chute de plus de 20 % par rapport à la version en ligne : la mise à jour échoue avant d'écrire, la publication (update.yml,
// deploy : needs.build.result == 'success') n'a pas lieu et les fichiers en ligne restent. PUBLISH_FORCE=1 : publication voulue.
export const PUBLISH_MAX_DROP = 0.2, PUBLISH_MIN_PREV = 50;
export const publishForced = (env = process.env) => String(env.PUBLISH_FORCE ?? '') === '1';
export function publishGuard({ srv, prevCount = 0, count = null, maxDrop = PUBLISH_MAX_DROP, force = false } = {}) {
  if (force) return null;
  if (serverMode(srv) !== 'all') return 'export du serveur absent ou vide (/hs/all.gz) : rien n\'est publié, les fichiers en ligne restent';
  if (count != null && prevCount >= PUBLISH_MIN_PREV && count < prevCount * (1 - maxDrop))
    return `chute du nombre de joueurs : ${count} contre ${prevCount} en ligne (plus de ${Math.round(maxDrop * 100)} %) : rien n'est publié, les fichiers en ligne restent`;
  return null;
}
export const validEntryKey = k =>typeof k === 'string' && KEY_RE.test(k);
export function emptyQueue() { return { players: {}, guilds: {}, gone: {}, runs: [] }; }
// ajoute des candidats { key, via, l } : ni inscrits, ni retirés, ni déjà montrés, ni introuvables récemment ; garde la meilleure source
export function enqueue(queue, items, taken, optout, day) {
  let added = 0;
  for (const it of items) {
    const key = String(it.key ?? '').toLowerCase();
    if (!KEY_RE.test(key) || taken.has(key) || optout.has(key)) continue;
    if (queue.gone[key] != null && queue.gone[key] >= day - QUEUE.GONE_DAYS) continue;
    const cur = queue.players[key];
    if (!cur) { if (Object.keys(queue.players).length >= QUEUE.MAX_QUEUE) continue; added++; }
    queue.players[key] = { via: cur && PRIO[cur.via] <= PRIO[it.via] ? cur.via : it.via, l: Math.max(it.l ?? 0, cur?.l ?? 0), a: cur?.a ?? day };
  }
  return added;
}
// les n suivants : source d'abord (Scout, guildes suivies, membres de guilde), puis les plus hauts niveaux, puis les plus anciens
export function nextFromQueue(queue, n) {
  return Object.entries(queue.players)
    .sort((a, b) => PRIO[a[1].via] - PRIO[b[1].via] || (b[1].l ?? 0) - (a[1].l ?? 0) || (a[1].a ?? 0) - (b[1].a ?? 0) || a[0].localeCompare(b[0]))
    .slice(0, Math.max(0, n))
    .map(([key, v]) => { const [region, slug] = key.split('/'); return { region, slug, key, preview: true, via: v.via, queued: true }; });
}
// aperçus du relevé précédent : à relire (jamais relus aujourd'hui, les plus anciens d'abord, REFRESH au plus) ou gardés tels quels
export function planPreviews(prev, taken, optout, day) {
  const live = prev.filter(p => p.preview && !taken.has(p.key) && !optout.has(p.key) && (p.fetched ?? day) >= day - QUEUE.STALE);
  const due = live.filter(p => (p.fetched ?? 0) < day).sort((a, b) => (a.fetched ?? 0) - (b.fetched ?? 0)).slice(0, QUEUE.REFRESH);
  const dueKeys = new Set(due.map(p => p.key));
  return { refresh: due.map(p => ({ region: p.region, slug: p.slug, key: p.key, preview: true, via: p.via ?? 'follow' })),
    keep: live.filter(p => !dueKeys.has(p.key)), count: live.length };
}
// guildes à lire : celles des inscrits et des aperçus venus de Scout ou des guildes suivies, pas lues depuis GUILD_EVERY jours
export function guildsToRead(players, queue, day, n = QUEUE.GUILDS) {
  const seen = new Map();
  for (const p of players) {
    if (!p.guild?.slug || (p.preview && p.via === 'guild')) continue;
    const k = `${p.region}/${p.guild.slug}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return [...seen.entries()].filter(([k]) => (queue.guilds[k] ?? -1e9) < day - QUEUE.GUILD_EVERY)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);
}

// ---------------------------------------------------------------------------
// Données du site en deux niveaux (le site reste rapide quand le nombre de personnages grandit) :
//  - site/data/hiscores.json : l'index léger, chargé par toutes les pages (classements, recherche, accueil, groupes) ;
//  - site/data/c/<région>/<slug>.json : la fiche complète, chargée à la demande (fiche, image Hiscores, page Moi).
// Statistiques gardées dans l'index : celles des classements (le reste n'est montré que sur la fiche)
export const RANK_STATS = ['killingBlows', 'kills', 'quests', 'dungeons', 'flights', 'hk', 'pvpDeaths', 'duelsWon', 'duelsLost'];
// Victoires honorables (30/11, « Fighter of the week » : +2 470 pour un prêtre 49) : la statistique 588 de Blizzard
// fait parfois des sauts sans rapport avec le jeu (relevés du 28/11 : 69 de plus en moyenne le lendemain contre 7 à 18
// les autres jours, jusqu'à +3 142 en un jour). Un saut au-delà de HK_JUMP n'est pas un gain : la série repart de ce
// point (les valeurs d'avant sont retirées de l'historique servi, la base de données n'est pas modifiée).
// Seuil : le plus gros gain constaté un jour ordinaire est d'environ 1 100 ; 1 200 le 1er jour, +300 par jour suivant.
// FROM (B, validé par le user le 30/11) : les victoires honorables des relevés du 28/11 ou d'avant ne servent jamais de base
// (rattrapage massif de la statistique juste après) ; seules comptent celles relevées à partir du 29/11.
export const HK_JUMP = { BASE: 1200, PER_DAY: 300, FROM: '2026-11-29' };
export function sanitizeHk(hist, { base = HK_JUMP.BASE, perDay = HK_JUMP.PER_DAY, from = HK_JUMP.FROM } = {}) {
  if (!Array.isArray(hist)) return hist;
  if (from && hist.some(h => h?.hk != null && h.d < from)) hist = hist.map(h => { if (h?.hk == null || !(h.d < from)) return h; const { hk, ...rest } = h; return rest; });
  if (hist.length < 2) return hist;
  let cut = -1, prev = -1;
  for (let i = 0; i < hist.length; i++) {
    if (!Number.isFinite(hist[i]?.hk)) continue;
    if (prev >= 0) {
      const days = Math.max(1, Math.round((Date.parse(hist[i].d) - Date.parse(hist[prev].d)) / 864e5));
      if (hist[i].hk - hist[prev].hk > base + perDay * (days - 1)) cut = i;   // saut impossible : repartir d'ici
    }
    prev = i;
  }
  if (cut < 0) return hist;
  return hist.map((h, i) => { if (i >= cut || h.hk == null) return h; const { hk, ...rest } = h; return rest; });
}
// historique compact : seuls les points où une valeur change (le dernier d'une série et le premier de la suivante),
// plus le premier et le dernier. Les gains (jour, semaine, défis) donnent le même résultat : entre deux points gardés, rien n'a bougé.
export function compactHistory(hist) {
  const h = sanitizeHk((hist ?? []).map(({ hq, ...x }) => x));   // hq ne sert qu'au relevé (fichiers data/history) ; sauts de victoires honorables retirés
  const key = x => JSON.stringify([x.t, x.s, x.hk, x.pw, x.hf]);
  return h.filter((x, i) => i === 0 || i === h.length - 1 || key(x) !== key(h[i - 1]) || key(x) !== key(h[i + 1]));
}
export function indexPlayer(p) {
  const { reps, gear, render, inset, stats, history, professions, ...rest } = p;
  const st = {};
  for (const k of RANK_STATS) if (stats?.[k] != null) st[k] = stats[k];
  return { ...rest, ...(Object.keys(st).length ? { stats: st } : {}), ...(professions ? { professions: professions.map(({ recipes, ...x }) => x) } : {}),
    history: compactHistory(history) };
}
// Accueil léger (site/data/home.json) : l'accueil n'a besoin que des inscrits, de ceux qui ont bougé (semaine, direct),
// du top 5 de chaque région et de quelques totaux ; l'index complet n'est chargé qu'en ouvrant une autre page.
export const HOME_TOP = 5;
// hiscores.json réduit (01/12, « on veut un site rapide » ; 172,8 Mo avec 145 785 personnages) : le site ne le lit qu'en
// secours (home.json absent), le serveur ne le lit plus (DEV SERVEUR, 8b478826). Il garde les inscrits complets et les clés
// des aperçus publiés, de quoi refaire la liste précédente à la mise à jour suivante (aperçus pas encore relus, garde-fou).
export function slimIndex(players, updated) {
  return { updated, players: players.filter(p => !p.preview).map(indexPlayer), previewKeys: players.filter(p => p.preview).map(p => p.key) };
}
// liste précédente : l'index réduit (inscrits + talons des aperçus) ou l'ancien index complet
// ce que la ligne Dropamine (data/uploads.json) apporte à la fiche d'un inscrit ; huntSite : liste modifiée sur le site (pas encore dans le jeu)
// 05/12 (user : « encore des chiffres différents ici », 1 609 sur le PC, 1 553 sur le téléphone) : la dernière ligne de l'addon,
// rendue avec la fiche (p.line) pour que tous les appareils l'affichent « en attente de l'armurerie », pas seulement le navigateur
// qui l'a envoyée. Format lu par le site (pendingOf, site/app.js) : { at, level, defense, prof: { id Blizzard: rang }, w: { arme: rang } } ;
// codes de métier de la ligne traduits comme PROF_OF du site (la monte n'est pas un métier compté) ; armes estimées et rangs nuls omis
export const LINE_PROF = { alchemy: 171, blacksmithing: 164, enchanting: 333, engineering: 202, herbalism: 182, leatherworking: 165, mining: 186,
  skinning: 393, tailoring: 197, cooking: 185, fishing: 356, firstaid: 129 };
export function lineOf(up) {
  if (!up || !up.at || !(up.level > 0)) return null;
  const prof = {}, w = {};
  for (const x of Array.isArray(up.professions) ? up.professions : []) if (LINE_PROF[x?.id] && x.rank > 0) prof[LINE_PROF[x.id]] = +x.rank;
  for (const x of Array.isArray(up.weaponList) ? up.weaponList : []) if (x?.id && !x.est && x.rank > 0) w[x.id] = +x.rank;
  return { at: up.at, level: +up.level, defense: +up.defense || 0, prof, w };
}
export function upFields(up) {
  if (!up) return {};
  const line = lineOf(up);
  return { ...(up.played > 0 ? { played: up.played, playedAt: up.at ?? null } : {}), ...(line ? { line } : {}),
    dropamine: Object.fromEntries(['collection', 'achievements', 'records', 'hunt', 'huntSite', 'pvp', 'lc', 'version', 'equipped'].filter(k => up[k]).map(k => [k, up[k]])), dropamineAt: up.at ?? null };
}
// 04/12 (bug eu/ray-kuilu : total 1 753 du 25/11 sur le site, 1 506 dans l'API) : fiche d'inscrit reprise sans relecture (BLIZZARD=off),
// mais niveau, Défense, métiers et armes portées pris dans le relevé du serveur (export /hs/all.gz, données brutes de l'armurerie).
// Armes du fichier Dropamine : seules les armes portées comptent (règle du user, « compter toujours l'arme portée »), au rang du
// fichier, plafonné à 5 × le niveau, comme mergeWith côté serveur (server/hs-index.mjs) ; sinon le total du relevé tel quel
export const SRV_FRESH = ['level', 'defense', 'defenseEst', 'equipped', 'professions', 'stats', 'guild', 'faction', 'lastLogin'];
export function withServer(old, srv) {
  if (!old || !srv || !Number.isFinite(srv.level)) return old;
  const p = { ...old };
  for (const k of SRV_FRESH) if (srv[k] !== undefined) p[k] = srv[k];
  // 04/12 : canne à pêche en main, marqueurs du relevé (retirés quand la canne n'est plus en main)
  for (const k of ['fishingPole', 'meleeAt']) { if (srv.fishingPole) p[k] = srv[k] ?? null; else delete p[k]; }
  if (old.weaponsSource === 'dropamine' && Array.isArray(old.weaponList)) {
    const professions = srv.parts?.professions ?? old.parts?.professions ?? 0, defense = srv.defense ?? 0, level = srv.level;
    let eq = Array.isArray(srv.equipped) && srv.equipped.length ? srv.equipped : Array.isArray(old.equipped) ? old.equipped : [];
    if (srv.fishingPole) eq = poleEquipped(eq, old.weaponList, dropNewer(old.dropamineAt, srv.meleeAt) ? old.dropamine?.equipped : null);
    const rankOf = id => Math.min(+(old.weaponList.find(w => String(w.id) === String(id) && !w.est)?.rank) || 0, 5 * level);
    p.weapons = [...new Set(eq)].reduce((n, id) => n + rankOf(id), 0); p.equipped = eq;
    p.parts = { level, combat: defense + p.weapons, professions };
    p.total = level + defense + p.weapons + professions;
  } else {
    for (const k of ['weapons', 'weaponsSource', 'weaponList', 'parts', 'total']) if (srv[k] !== undefined) p[k] = srv[k];
  }
  return p;
}
// fiche reprise sans relecture (BLIZZARD=off) : la ligne Dropamine du moment remplace l'ancienne
export function withUpload(old, up) {
  if (!up) return old;
  const { played, playedAt, dropamine, dropamineAt, ...rest } = old;
  return { ...rest, ...(played > 0 && !(up.played > 0) ? { played, playedAt } : {}), ...upFields(up) };
}
export function prevPlayersOf(idx) {
  const out = Array.isArray(idx?.players) ? [...idx.players] : [];
  for (const key of idx?.previewKeys ?? []) { const [region, slug] = String(key).split('/'); if (slug) out.push({ key, region, slug, preview: true, stub: true }); }
  return out;
}
export function regIndex(players, updated) {
  return { updated, players: players.filter(p => !p.preview).map(({ history, reps, ...p }) => p) };
}
export function homeIndex(players, updated) {
  const keep = new Set(), byRegion = new Map();
  for (const p of players) {
    if (!p.preview || (p.history?.length ?? 0) > 1) keep.add(p);   // inscrits, et ceux qui ont progressé
    const r = p.region || 'eu'; (byRegion.get(r) ?? byRegion.set(r, []).get(r)).push(p);
  }
  for (const list of byRegion.values()) [...list].sort((a, b) => b.total - a.total).slice(0, HOME_TOP).forEach(p => keep.add(p));
  const guilds = new Set(players.filter(p => p.guild?.slug).map(p => (p.region || 'eu') + '/' + p.guild.slug));
  const counts = { players: players.length, guilds: guilds.size, found: players.reduce((n, p) => n + (p.dropamine?.collection?.x || 0), 0) };
  const sel = players.filter(p => keep.has(p)).map(p => homePlayer(indexPlayer(p)));
  // accueil allégé (scripts/home-agg.mjs) : agrégats calculés ici sur toute la sélection, et seulement les joueurs affichables,
  // les inscrits et le top de chaque région ; le site recalcule le reste sur ces joueurs (les agrégats priment)
  const top = new Set([...byRegion.values()].flatMap(list => [...list].sort((a, b) => b.total - a.total).slice(0, HOME_TOP).map(p => p.key)));
  const agg = homeAgg(sel, { now: Date.parse(updated) || Date.now() });
  return { updated, partial: true, counts, week: agg.week, rising: agg.rising,
    players: sel.filter(p => !p.preview || top.has(p.key) || agg.keep.has(p.key)) };
}
// home.json allégé (option A, 26,6 → 15 Mo) : sans ce que le site ne lit jamais depuis l'accueil (la fiche et les classements
// relisent la fiche complète ou l'API) : stats, armes détaillées, textes de classe, race et royaume (le site part des identifiants),
// genre, dernière connexion, origine, noms des métiers (le site a les siens, par identifiant)
export const HOME_DROP = ['stats', 'weaponList', 'weaponsSource', 'equipped', 'class', 'race', 'ruleset', 'gender', 'lastLogin', 'via'];
export function homePlayer(p) {
  const o = { ...p };
  for (const k of HOME_DROP) delete o[k];
  if (o.professions) o.professions = o.professions.map(({ name, ...x }) => x);
  return o;
}
export function detailPlayer(p) {
  const { history, ...rest } = p;
  return { ...rest, history: (history ?? []).map(({ hq, ...x }) => x) };
}
export const detailPath = p => `data/c/${p.region}/${p.slug}.json`;

// n tâches en parallèle au plus (limite d'appels Blizzard : 36 000 par heure)
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

// Plan du site pour les moteurs de recherche : les pages fixes, puis une fiche par personnage et par guilde
const xmlEsc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function sitemap(players, day) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
    + sitemapUrls(players).map(u => `  <url><loc>${xmlEsc(u)}</loc><lastmod>${day}</lastmod></url>`).join('\n') + '\n</urlset>\n';
}
// 03/12 : le plan publié est un index (sitemap.xml) de fichiers sitemap-N.xml de SITEMAP_MAX adresses au plus ; avant, un seul
// fichier de 67 063 adresses, au-delà de la limite de 50 000 de sitemaps.org (Google ignorait le reste)
export const SITEMAP_MAX = 45000;
export function sitemapFiles(urls, day, site = 'https://dropamine.app/') {
  const files = {}, names = [];
  for (let i = 0; i < urls.length; i += SITEMAP_MAX) {
    const name = `sitemap-${names.length + 1}.xml`; names.push(name);
    files[name] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
      + urls.slice(i, i + SITEMAP_MAX).map(u => `  <url><loc>${xmlEsc(u.loc)}</loc>${u.lastmod === false ? '' : `<lastmod>${u.lastmod || day}</lastmod>`}</url>`).join('\n') + '\n</urlset>\n';
  }
  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
    + names.map(n => `  <sitemap><loc>${site}${n}</loc><lastmod>${day}</lastmod></sitemap>`).join('\n') + '\n</sitemapindex>\n';
  return files;
}
// 04/12 (go du user, « monter le site sur Google ») : pages publiques du site, sous l'adresse canonique que le site leur donne
// (setMeta de site/app.js : p, puis r hors EU). Pages de données (classements, guildes, Codex, raids, groupes) : lastmod du jour ;
// pages fixes (nouveautés, téléchargement, inscription, confidentialité, à propos) : sans lastmod (false) plutôt qu'une date fausse.
// Pas de ?cl= (classe) : le site ne la met pas dans l'adresse canonique.
export const SITE_DATA_PAGES = ['', 'rank', 'guild', 'stats', 'runs'], SITE_FIXED_PAGES = ['news', 'get', 'join', 'privacy', 'about'];
export function sitemapPages(day, spesOpen = false) {
  const SITE = 'https://dropamine.app/', q = (p, r) => { const s = [p && 'p=' + p, r && 'r=' + r].filter(Boolean).join('&'); return SITE + (s ? '?' + s : ''); };
  return [...SITE_DATA_PAGES.flatMap(p => [{ loc: q(p), lastmod: day }, { loc: q(p, 'us'), lastmod: day }]),
    ...(spesOpen ? [{ loc: SITE + 'spes', lastmod: day }, { loc: SITE + 'fr/spes', lastmod: day }] : []),   // Spés ouverte (DPS_PUBLIC) : pages de partage /spes et /fr/spes ; Raids retiré (redirige vers /spes)
    ...SITE_FIXED_PAGES.map(p => ({ loc: q(p), lastmod: false }))];
}
export function sitemapUrls(players) {
  const SITE = 'https://dropamine.app/';
  const urls = [];
  for (const p of players) urls.push(`${SITE}?p=char&c=${encodeURIComponent(p.key)}`);
  const guilds = new Set(players.filter(p => p.guild?.slug).map(p => `${p.region !== 'eu' ? `r=${p.region}&` : ''}g=${encodeURIComponent(p.guild.slug)}`));
  for (const g of guilds) urls.push(`${SITE}?p=guild&${g}`);
  return urls;
}

// Un navigateur ne doit jamais mélanger une page neuve avec un vieux app.js / style.css en cache :
// index.html les appelle avec l'empreinte de leur contenu (app.js?v=xxxxxxxx).
// service worker : BUILD = empreinte du site (app.js, share.js, style.css et sw.js lui-même), ASSETS = ses fichiers à empreinte.
// Il ne change qu'avec le site : un relevé horaire ne relance pas une installation (ni le rechargement d'un onglet en arrière-plan).
export function stampSw(src, hashes) {
  const bare = src.replace(/^const BUILD = '[^']*';/m, "const BUILD = 'dev';").replace(/^const ASSETS = \[[^\]]*\];/m, 'const ASSETS = [];');
  const build = createHash('sha256').update(Object.values(hashes).join('') + bare).digest('hex').slice(0, 10);
  const assets = Object.entries(hashes).map(([f, h]) => `'${f}?v=${h}'`).join(', ');
  return bare.replace(/^const BUILD = 'dev';/m, `const BUILD = '${build}';`).replace(/^const ASSETS = \[\];/m, `const ASSETS = [${assets}];`);
}
export function stampHtml(html, hashes) {
  return html.replace(/(src|href)="(app\.js|share\.js|style\.css)(\?v=[0-9a-f]+)?"/g, (_, attr, file) => `${attr}="${file}?v=${hashes[file]}"`);
}
// 22/12 (opti) : en CI seulement (jamais sur les sources d'un poste), app.js et style.css sont allégés de leurs commentaires avant l'empreinte (scripts/slim.mjs) ;
// rien ne change pour le navigateur : environ 70 Ko compressés de moins au premier chargement
async function slimAssets() {
  if (process.env.GITHUB_ACTIONS !== 'true') return;
  const { stripJsComments, stripCss } = await import('./slim.mjs');
  for (const [f, fn] of [['app.js', stripJsComments], ['style.css', stripCss]]) {
    const p = join(ROOT, 'site', f), src = await readFile(p, 'utf8'), out = fn(src);
    await writeFile(p, out); console.log(`allégé : ${f} ${src.length} → ${out.length} caractères`);
  }
}
async function stampAssets() {
  const hashes = {};
  for (const f of ['app.js', 'share.js', 'style.css']) hashes[f] = createHash('sha256').update(await readFile(join(ROOT, 'site', f))).digest('hex').slice(0, 8);
  const file = join(ROOT, 'site/index.html');
  await writeFile(file, stampHtml(await readFile(file, 'utf8'), hashes));
  const sw = join(ROOT, 'site/sw.js'); await writeFile(sw, stampSw(await readFile(sw, 'utf8'), hashes));
  console.log(`empreintes : ${Object.entries(hashes).map(([f, h]) => f + ' ' + h).join(', ')}`);
}

async function main() {
  const registry = await readJson(join(ROOT, 'data/registry.json'), { characters: [] });
  const uploads = await readJson(join(ROOT, 'data/uploads.json'), {});
  const guilds = (await readJson(join(ROOT, 'data/guilds.json'), { guilds: [] })).guilds ?? [];
  const OFFLINE = blizzardOff();   // push ou lancement du serveur : construire et publier sans lire Blizzard
  if (OFFLINE) console.log('BLIZZARD=off : aucun appel Blizzard (fiches et historiques repris tels quels)');
  const tok = OFFLINE ? null : await token();
  const today = new Date().toISOString().slice(0, 10);
  const players = [];

  const entries = [];
  for (const raw of registry.characters) {
    const e = parseEntry(raw);
    if (e) entries.push(e); else console.warn(`· entrée ignorée : ${raw}`);
  }
  const optout = new Set((registry.optout ?? []).map(k => String(k).toLowerCase()));
  const regKeys = new Set(entries.map(e => e.key));
  const day = Math.floor(Date.now() / 864e5);
  // relevé précédent : celui du site en ligne (le fichier du dépôt n'est pas versionné), sinon la copie locale
  let prevList = null;
  try { const r = await fetch(`https://dropamine.app/data/hiscores.json?nc=${Date.now()}`); if (r.ok) prevList = prevPlayersOf(await r.json()); } catch { /* hors ligne */ }
  if (!Array.isArray(prevList)) prevList = prevPlayersOf(await readJson(join(ROOT, 'site/data/hiscores.json'), { players: [] }));
  // relevé du serveur (api.dropamine.app, server/crawl.mjs) : quand il tourne, c'est lui qui lit les aperçus chez Blizzard,
  // la mise à jour ne relit plus que les inscrits (la limite Blizzard de 36 000 appels / h est partagée)
  // export déjà compressé (/hs/all.gz : ≈ 200 octets par personnage au lieu de 1,3 Ko)
  const srv = await fetchExport();
  const mode = serverMode(srv), force = publishForced();
  console.log(`relevé serveur : ${mode}${srv?.status ? ` (${srv.status.read} lus, ${srv.status.active} actifs, ${srv.status.waiting} à découvrir)` : ''}`);
  // garde-fou : sans l'export du serveur, on s'arrête ici, avant toute écriture
  { const why = publishGuard({ srv, force }); if (why) throw new Error(why); }
  if (force) console.warn('PUBLISH_FORCE=1 : garde-fou de publication désactivé');
  // file d'attente (mode « off ») : guildes suivies et Scout y entrent ; puis les guildes des joueurs connus (un seul niveau)
  const queue = { ...emptyQueue(), ...(await readJson(join(ROOT, 'data/queue.json'), emptyQueue())) };
  let plan, fresh = [], qAdd = 0, run, srvPlayers = [];
  if (mode === 'off' && OFFLINE) {
    const keep = prevList.filter(p => p.preview && !regKeys.has(p.key) && !optout.has(p.key));
    plan = { keep, refresh: [], count: keep.length };
    run = { t: new Date().toISOString(), mode, offline: true, added: 0, refreshed: 0, kept: keep.length, fresh: 0, previews: plan.count };
  } else if (mode === 'off') {
    plan = planPreviews(prevList, regKeys, optout, day);
    const shown = new Set([...regKeys, ...plan.keep.map(p => p.key), ...plan.refresh.map(e => e.key)]);
    const rosterItems = async (gkey, via) => {
      const [region, slug] = gkey.split('/');
      const roster = await get(tok, region, `/data/wow/guild/${encodeURIComponent(slug)}/roster`).catch(err => { console.warn(`· guilde ${gkey} : ${err.message}`); return null; });
      queue.guilds[gkey] = day;
      return (roster?.members ?? []).map(m => m.character).filter(c => c?.slug && (c.level ?? 0) >= 10)
        .map(c => ({ key: `${region}/${c.slug.toLowerCase()}`, via, l: c.level }));
    };
    // guildes suivies : celles pas relues depuis QUEUE.GUILD_EVERY jours, FOLLOW_MAX par mise à jour (la liste en compte des dizaines de milliers)
    const dueFollow = guilds.map(g => String(g).toLowerCase()).filter(g => (queue.guilds[g] ?? -1e9) < day - QUEUE.GUILD_EVERY).slice(0, FOLLOW_MAX);
    for (const g of dueFollow) qAdd += enqueue(queue, await rosterItems(g, 'follow'), shown, optout, day);
    const scouted = await readJson(join(ROOT, 'data/scouted.json'), { players: {} });
    qAdd += enqueue(queue, Object.entries(scouted.players ?? {}).filter(([, v]) => (v.d ?? 0) >= day - 30 && (v.l ?? 0) >= 10)
      .map(([key, v]) => ({ key, via: 'scout', l: v.l })), shown, optout, day);
    for (const g of guildsToRead([...prevList.filter(p => regKeys.has(p.key)), ...plan.keep, ...prevList.filter(p => plan.refresh.some(e => e.key === p.key))], queue, day))
      qAdd += enqueue(queue, await rosterItems(g, 'guild'), shown, optout, day);
    for (const k of shown) delete queue.players[k];
    // réglages de la page admin (data/settings.json), sinon les valeurs par défaut
    const settings = await readJson(join(ROOT, 'data/settings.json'), {});
    const NEW = Number.isInteger(settings.newPerRun) ? settings.newPerRun : QUEUE.NEW;
    const MAX = Number.isInteger(settings.maxPreviews) ? settings.maxPreviews : QUEUE.MAX_PREVIEWS;
    const room = Math.max(0, MAX - plan.count);
    fresh = nextFromQueue(queue, Math.min(NEW, room));
    run = { t: new Date().toISOString(), added: qAdd, refreshed: plan.refresh.length, kept: plan.keep.length, fresh: fresh.length, previews: plan.count };
    console.log(`file : ${Object.keys(queue.players).length} en attente (+${qAdd}) · aperçus : ${plan.count} (${plan.refresh.length} relus, ${plan.keep.length} gardés) · nouveaux : ${fresh.length}`);
    for (const e of [...plan.refresh, ...fresh]) entries.push(e);
    for (const e of fresh) delete queue.players[e.key];
  } else {
    const out = k => regKeys.has(k) || optout.has(k);
    srvPlayers = srv.players.filter(p => validEntryKey(p.key) && !out(p.key));                       // tout ce que le relevé a lu
    const read = new Set(srvPlayers.map(p => p.key));
    const keep = prevList.filter(p => p.preview && !out(p.key) && !read.has(p.key));                 // pas encore relus : gardés tels quels
    plan = { keep, refresh: [], count: keep.length + srvPlayers.length };
    run = { t: new Date().toISOString(), mode, added: 0, refreshed: 0, kept: keep.length, fresh: srvPlayers.length, previews: plan.count };
    console.log(`aperçus : ${plan.count} (${srvPlayers.length} du relevé serveur, ${keep.length} gardés en attendant leur relecture)`);
  }
  // un personnage retiré ne garde pas d'historique
  for (const k of optout) { const [r, s] = k.split('/'); await rm(join(ROOT, 'data/history', r, `${s}.json`), { force: true }); }

  // relevé précédent : pour dater les nouveaux loots
  const prevPlayers = new Map(prevList.map(p => [p.key, p]));
  const srvByKey = new Map((srv?.players ?? []).map(p => [p.key, p]));
  await pool(entries, 6, async e => {
    // sans Blizzard : la dernière fiche publiée, sinon (nouvel inscrit) celle du relevé serveur s'il l'a déjà lue
    // 03/12 (bug : chasse « 0 / 0 » après un Join) : la fiche est reprise, mais la ligne Dropamine du jour (chasse, journal,
    // hauts faits, records, /played) vient toujours de data/uploads.json ; avant, une ligne envoyée après le 30/11 n'arrivait jamais sur le site
    // 04/12 : niveau, Défense, métiers, armes portées et total refaits avec le relevé du serveur (withServer)
    if (OFFLINE) { const old = withServer(prevPlayers.get(e.key), srvByKey.get(e.key)) ?? srvByKey.get(e.key), up = uploads[e.key] ?? uploads[e.slug]; if (old) players.push(withUpload(old, up)); return; }
    // une erreur passagère de l'API (500, délai) ne fait plus échouer tout le relevé : on garde la dernière fiche,
    // ou le nouveau retourne dans la file pour le relevé suivant
    let c;
    try { c = await fetchCharacter(tok, e.region, e.slug); }
    catch (err) {
      console.warn(`· ${e.key} : API indisponible (${err.message}), gardé pour le prochain relevé`);
      const old = prevPlayers.get(e.key);
      if (old) players.push(old);
      else if (e.queued) queue.players[e.key] = { via: e.via, l: 0, a: day };
      return;
    }
    if (!c) {
      // conditions Blizzard : un personnage qui n'existe plus n'est ni affiché ni conservé
      await rm(join(ROOT, 'data/history', e.region, `${e.slug}.json`), { force: true });
      console.warn(`· ${e.key} : introuvable (niveau < 10, pas encore visible ou supprimé)`);
      if (e.preview) queue.gone[e.key] = day;
      return;
    }
    const upRaw = uploads[e.key] ?? uploads[e.slug];
    const up = weaponFloor(upRaw, await readJson(join(ROOT, 'data/history', e.region, `${e.slug}.json`), []));
    const s = score(c, up, { prev: prevPlayers.get(e.key) });
    const asset = key => c.media?.assets?.find(a => a.key === key)?.value ?? null;

    // historique : un point par jour (ancien emplacement data/history/{slug}.json repris une fois)
    const hdir = join(ROOT, 'data/history', e.region), hfile = join(hdir, `${e.slug}.json`), old = join(ROOT, 'data/history', `${e.slug}.json`);
    await mkdir(hdir, { recursive: true });
    if (!existsSync(hfile) && e.region === 'eu' && existsSync(old)) await rename(old, hfile);
    // conditions Blizzard : rien de plus vieux que 30 jours (par date, pas par nombre de points)
    const cutoff = new Date(Date.now() - (HISTORY_DAYS - 1) * 864e5).toISOString().slice(0, 10);
    const hist = (await readJson(hfile, [])).filter(h => h.d >= cutoff);
    const last = hist[hist.length - 1];
    // chaque compétence du jour aussi (gain sur 7 jours par ligne de l'image Hiscores)
    const snap = skillSnapshot(s);
    const hkNow = pickStats(c.achStats)?.hk ?? c.pvp?.honorable_kills ?? null;   // armurerie : référence des victoires honorables
    // semaine JcJ de l'addon (honneur, victoires), seulement si la ligne a moins de 2 jours : saison semaine par semaine
    const pw = up?.pvp && up.at && Date.now() - Date.parse(up.at) < 2 * 864e5 ? [up.pvp.honorWeek ?? 0, up.pvp.hkWeek ?? 0] : null;
    // chasse confirmée par l'équipement porté (étape 2 des défis de la semaine)
    const hc = huntCheck(last, today, (up?.hunt ?? []).map(h => h.id), s.gear.map(g => g[1]));
    if (last?.d === today) { last.t = s.total; last.s = snap; if (hkNow != null) last.hk = hkNow; if (pw) last.pw = pw; delete last.hq; delete last.hf; Object.assign(last, hc); }
    else hist.push({ d: today, t: s.total, s: snap, ...(hkNow != null ? { hk: hkNow } : {}), ...(pw ? { pw } : {}), ...hc });
    await writeFile(hfile, JSON.stringify(hist));

    const p = c.profile;
    players.push({
      key: e.key, region: e.region, slug: e.slug, name: p.name, surname: p.surname,
      class: p.character_class?.name, classId: p.character_class?.id ?? null, race: p.race?.name, raceId: p.race?.id ?? null,
      gender: p.gender?.type ?? null, faction: p.faction?.type,
      guild: p.guild ? { name: p.guild.name, slug: p.guild.slug } : null,
      ruleset: p.ruleset?.name ?? null, rulesetId: p.ruleset?.id ?? null,
      ...s, stats: pickStats(c.achStats), reps: e.preview ? pickReps(c.reputations).slice(0, 5) : pickReps(c.reputations), history: hist,
      render: asset('main-raw'), avatar: asset('avatar'), inset: asset('inset'),   // buste : image des aperçus de liens
      ...(e.preview ? { preview: true, via: e.via ?? 'follow' } : {}), fetched: day,
      // /played : seulement si le joueur l'a laissé dans sa ligne Dropamine (case cochée dans l'addon)
      ...(up?.played > 0 ? { played: up.played, playedAt: up.at ?? null } : {}),
      // JcJ de l'armurerie (pour tous) ; le reste vient de la ligne Dropamine, groupe par groupe (cases de l'addon)
      ...(c.pvp ? { pvpArmory: { hk: c.pvp.honorable_kills ?? 0, rank: c.pvp.pvp_rank ?? 0 } } : {}),
      ...(() => { const l = newLoots(prevPlayers.get(e.key), up, today); return l.length ? { loots: l } : {}; })(),
      ...upFields(up),
    });
    console.log(`✓ ${e.key} : ${s.total}${s.complete ? '' : ' (estimé)'}${e.preview ? ' [aperçu]' : ''}`);
  });

  for (const p of srvPlayers) players.push(p);   // pas de push(...) : 145 000 arguments font déborder la pile (« Maximum call stack size exceeded », 01/12)
  const done = new Set(players.map(p => p.key));
  // aperçus gardés tels quels : leur fiche complète vient du site en ligne (l'index n'a plus tout)
  await pool(plan.keep.filter(p => !done.has(p.key)), 16, async p => {
    let full = null;
    try {
      const r = await fetch(`https://dropamine.app/${detailPath(p).split('/').map(encodeURIComponent).join('/')}?v=${day}`);
      if (r.ok) full = await r.json();
    } catch { /* hors ligne */ }
    if (full && full.key === p.key) players.push(full); else if (!p.stub) players.push(p);   // talon sans fiche : pas publié à moitié
  });
  // garde-fou : chute du nombre de joueurs par rapport à la version en ligne (avant d'écrire la file, l'index, l'accueil et les fiches)
  { const why = publishGuard({ srv, prevCount: prevList.length, count: players.length, force }); if (why) throw new Error(why); }
  for (const [k, d] of Object.entries(queue.gone)) if (d < day - QUEUE.GONE_DAYS) delete queue.gone[k];
  for (const [k, d] of Object.entries(queue.guilds)) if (d < day - 60) delete queue.guilds[k];
  run.waiting = Object.keys(queue.players).length; run.published = players.length;
  run.notFound = Object.values(queue.gone).filter(d => d === day).length;
  run.calls = BLIZZARD_CALLS.n;
  queue.runs = [run, ...(queue.runs ?? [])].slice(0, 20);
  await writeFile(join(ROOT, 'data/queue.json'), JSON.stringify({ _comment: 'File d\'attente des aperçus (scripts/build.mjs, QUEUE) : écrite par le relevé.', ...queue }));
  players.sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
  await mkdir(join(ROOT, 'site/data'), { recursive: true });
  const updated = new Date().toISOString(), index = JSON.stringify(slimIndex(players, updated));
  await writeFile(join(ROOT, 'site/data/hiscores.json'), index);
  const home = JSON.stringify(homeIndex(players, updated));
  await writeFile(join(ROOT, 'site/data/home.json'), home);
  // inscrits, avec ce que l'armurerie n'a pas (ligne Dropamine, vraies armes, /played) : repris par l'API (server/hs-index.mjs, table ov)
  await writeFile(join(ROOT, 'site/data/reg.json'), JSON.stringify(regIndex(players, updated)));
  // fiches statiques (secours de /hs/char), pages d'aperçu et plan du site : pour les personnages qu'on partage et qu'on visite
  // 10/12 (CHEF, artefact Pages trop gros) : fiches data/c pour les inscrits et le top de chaque région (detailKeep) ; pages d'aperçu
  // et plan du site plafonnés à PREVIEW_CAP (previewKeep : inscrits, top, plus gros gains) ; les autres fiches viennent de l'API
  const { writePreviews, previewKeep, detailKeep, PREVIEW_CAP } = await import('./preview.mjs');
  const shown = previewKeep(players), shownPlayers = players.filter(p => shown.has(p.key));
  const detailed = detailKeep(players), detailPlayers = players.filter(p => detailed.has(p.key));
  await rm(join(ROOT, 'site/data/c'), { recursive: true, force: true });
  for (const p of detailPlayers) {
    const f = join(ROOT, 'site', detailPath(p));
    await mkdir(dirname(f), { recursive: true });
    await writeFile(f, JSON.stringify(detailPlayer(p)));
  }
  console.log(`${players.length} personnage(s) : index ${(index.length / 1e6).toFixed(2)} Mo (site/data/hiscores.json), ${detailPlayers.length} fiches dans site/data/c/, ${shownPlayers.length} aperçus (plafond ${PREVIEW_CAP})`);

  // plan du site : index + fichiers de 45 000 adresses au plus (sitemaps.org : 50 000) ; les anciens fichiers découpés sont retirés
  for (const f of await readdir(join(ROOT, 'site'))) if (/^sitemap-\d+\.xml$/.test(f)) await rm(join(ROOT, 'site', f));
  // Forever Wrapped 2026 (03/12) : accueil /wrapped/, 9 classes, 2 régions, en anglais et en français (scripts/wrapped-pages.mjs) ;
  // chiffres de /hs/wrapped-agg (absent, 503 avant le premier calcul : pages sans chiffres) ; une erreur ici ne bloque pas le relevé
  let wrUrls = [];
  try {
    const agg = await fetch('https://api.dropamine.app/hs/wrapped-agg', { signal: AbortSignal.timeout(60e3) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const { writeWrapped } = await import('./wrapped-pages.mjs');
    wrUrls = await writeWrapped(ROOT, agg?.groups ? agg : null, today);
    console.log(`Forever Wrapped : ${wrUrls.length} page(s)${agg?.groups ? '' : ' (agrégats du serveur absents : pages sans chiffres)'}`);
  } catch (err) { console.warn(`· Forever Wrapped : ${err.message}`); }
  // guides (04/12) : pages statiques /guides/ et /fr/guides/, tirées de docs/guides/*.md (scripts/guides-pages.mjs) ; ne bloque pas le relevé
  let gdUrls = [];
  try { const { writeGuides } = await import('./guides-pages.mjs'); gdUrls = await writeGuides(ROOT); console.log(`guides : ${gdUrls.length} page(s)`); }
  catch (err) { console.warn(`· guides : ${err.message}`); }
  // Raids (09/12) : aperçu de lien de /raids et /fr/raids, image 1200 × 630 tirée de /hs/raids et /hs/live (scripts/raids-og.mjs, DEV SITE) ;
  // ne bloque pas le relevé
  try { const { writeRaidsOg } = await import('./raids-og.mjs'); const r = await writeRaidsOg(ROOT); console.log(`raids : ${r.urls.length} page(s), image v=${r.v || '(aucune)'}`); }
  catch (err) { console.warn(`· raids : ${err.message}`); }
  // Spés (21/12) : pages de partage /spes et /fr/spes (scripts/spes-page.mjs, DEV SITE) ; indexables quand DPS_PUBLIC est true ; ne bloque pas le relevé
  let spesOpen = false;
  try { const { writeSpesPages } = await import('./spes-page.mjs'); const r = await writeSpesPages(ROOT); spesOpen = r.pub; console.log(`spés : ${r.urls.join(', ')} · ${r.pub ? 'public' : 'noindex'}`); }
  catch (err) { console.warn(`· spés : ${err.message}`); }
  // classements statiques (03/12) : top 1000 de chaque liste, redécoupé quand le serveur a recalculé (scripts/static-ranks.mjs) ;
  // ne fait jamais échouer la publication
  try { const { writeStaticRanks } = await import('./static-ranks.mjs'); console.log(await writeStaticRanks(ROOT)); }
  catch (err) { console.warn(`· classements statiques : ${err.message}`); }
  for (const [name, x] of Object.entries(sitemapFiles([...sitemapPages(today, spesOpen), ...sitemapUrls(shownPlayers).map(loc => ({ loc, lastmod: today })), ...wrUrls, ...gdUrls], today))) await writeFile(join(ROOT, 'site', name), x);
  // aperçus de liens par personnage (WhatsApp, Discord…) : site/c/<région>/<slug>/
  console.log(`aperçus de liens : ${await writePreviews(ROOT, players, shown)} page(s) (inscrits, classés, plus gros gains)`);
  await slimAssets().catch(err => console.warn(`· allègement : ${err.message}`));
  await stampAssets();

  // Nouveautés : le CHANGELOG public de l'addon (une erreur ici ne bloque pas le classement)
  try {
    const res = await fetch(CHANGELOG_URL);
    if (!res.ok) throw new Error(res.status);
    const versions = parseChangelog(await res.text());
    const fr = await fetch(CHANGELOG_FR_URL).then(r => r.ok ? r.text() : '').catch(() => '');
    const versionsFr = fr ? parseChangelog(fr) : [];
    await writeFile(join(ROOT, 'site/data/changelog.json'), JSON.stringify({ updated: new Date().toISOString(), versions, versionsFr }, null, 1));
    console.log(`changelog : ${versions.length} version(s)`);
  } catch (err) { console.warn(`· changelog non mis à jour (${err.message})`); }

  // Objets du collection log (noms, icônes, infobulles) : cache mis à jour par petites portions (une erreur ne bloque rien)
  try {
    const { updateItems } = await import('./items.mjs');
    const { updateArt } = await import('./items.mjs');
    if (!OFFLINE) { await updateItems(tok, players, 200); await updateArt(tok); }   // lissé par pace() ; 200 objets par run au plus
  } catch (err) { console.warn(`· objets non mis à jour (${err.message})`); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error('ÉCHEC :', e.message); process.exit(1); });
}
