// Hardcore (préparation, 30/11, validée par le user) : rien de visible pour le public, aucun appel Blizzard en plus.
// Voir l'étude : side-session-notes/…/hardcore/api-etude.md.
// - Signaux du profil : style de jeu (ruleset), fantôme (is_ghost), Self-Found (is_self_found), morts (statistique 60).
// - Veille : un style de jeu inconnu ou un nouveau champ du profil déclenche une alerte admin (une seule fois chacun).
// - Détection de mort : fonctions pures, de la plus fiable (fantôme) à la moins fiable (404 = « disparu », jamais « mort »).
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// champs du profil qu'on attend déjà ; les autres sont appris pendant BASELINE lectures, puis signalés
export const KNOWN_PROFILE_KEYS = ['_links', 'id', 'name', 'surname', 'gender', 'faction', 'race', 'character_class', 'active_spec', 'realm', 'guild', 'level',
  'experience', 'achievement_points', 'achievements', 'titles', 'pvp_summary', 'encounters', 'media', 'last_login_timestamp', 'average_item_level',
  'equipped_item_level', 'specializations', 'statistics', 'mythic_keystone_profile', 'equipment', 'appearance', 'collections', 'reputations', 'quests',
  'achievements_statistics', 'professions', 'covenant_progress', 'name_search', 'ruleset', 'is_ghost', 'is_self_found', 'title', 'active_title', 'avatar'];
export const BASELINE = 200;

// signaux d'un profil Blizzard (aucun appel : c'est le profil déjà lu)
export function profileSignals(profile) {
  if (!profile || typeof profile !== 'object') return null;
  const bool = v => (typeof v === 'boolean' ? v : null);
  return { rulesetId: Number.isInteger(profile.ruleset?.id) ? profile.ruleset.id : null, rulesetName: profile.ruleset?.name ?? null,
    isGhost: bool(profile.is_ghost), isSelfFound: bool(profile.is_self_found), keys: Object.keys(profile) };
}

// veille : styles et champs connus, nouveautés à signaler (persistée dans .state/hc-watch.json)
export function makeHcWatch(file, { known = KNOWN_PROFILE_KEYS, baseline = BASELINE, now = () => Date.now() } = {}) {
  let d = { seen: 0, keys: [...known], rulesets: {}, alerts: [] };
  try { const j = JSON.parse(readFileSync(file, 'utf8')); d = { seen: j.seen ?? 0, keys: [...new Set([...known, ...(j.keys ?? [])])], rulesets: j.rulesets ?? {}, alerts: j.alerts ?? [] }; } catch { /* rien encore */ }
  const keys = new Set(d.keys);
  let dirty = false;
  const save = () => { if (!dirty || !file) return; try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file + '.tmp', JSON.stringify({ ...d, keys: [...keys] })); renameSync(file + '.tmp', file); dirty = false; } catch { /* disque */ } };
  return {
    // une lecture de profil : renvoie les nouveautés à signaler ([{ kind: 'ruleset' | 'field', … }])
    observe(sig, knownRulesets, charKey = null) {
      if (!sig) return [];
      const out = [], t = new Date(now()).toISOString();
      d.seen++; dirty = true;
      for (const k of sig.keys) if (!keys.has(k)) {
        keys.add(k);
        if (d.seen > baseline) { const a = { kind: 'field', field: k, key: charKey, at: t }; d.alerts.push(a); out.push(a); }
      }
      if (sig.rulesetId != null && !knownRulesets.includes(sig.rulesetId) && !d.rulesets[sig.rulesetId]) {
        d.rulesets[sig.rulesetId] = { name: sig.rulesetName, firstKey: charKey, at: t };
        const a = { kind: 'ruleset', id: sig.rulesetId, name: sig.rulesetName, key: charKey, at: t }; d.alerts.push(a); out.push(a);
      }
      if (d.alerts.length > 50) d.alerts = d.alerts.slice(-50);
      if (out.length || d.seen % 100 === 0) save();
      return out;
    },
    state: () => ({ seen: d.seen, unknownRulesets: d.rulesets, alerts: d.alerts.slice(-20) }),
    flush: () => save(),
  };
}

// réglages (data/settings.json) : rulesets = styles classés, hcRulesets = ceux qui sont Hardcore
export const DEFAULT_RULESETS = [1, 2, 3, 15];
export function normRulesetList(v, fallback) {
  if (!Array.isArray(v)) return fallback;
  const out = [...new Set(v.filter(n => Number.isInteger(n) && n > 0 && n < 10000))].slice(0, 20);
  return out;
}

// état Hardcore d'un personnage, d'après la fiche précédente et la nouvelle lecture
//   prev / cur : { hc, isGhost, isSelfFound, deaths, rulesetId } ; cur = null → profil introuvable (404)
//   hcRulesets : styles Hardcore (réglage) ; renvoie { hc, mode, state, signal, death }
//   state : alive | dead | left (sorti du Hardcore sans signe de mort) | gone (404) ; signal : ghost | ruleset | stat | 404
export function hcState(prev, cur, hcRulesets = []) {
  const isHc = s => !!s && (s.hc === true || (s.rulesetId != null && hcRulesets.includes(s.rulesetId)));
  const mode = s => (s?.isSelfFound ? 'sf' : null);
  if (!cur) return isHc(prev) && prev.state !== 'dead' ? { hc: true, mode: prev.mode ?? null, state: 'gone', signal: '404', death: false } : null;
  const wasHc = isHc(prev), nowHc = isHc(cur);
  if (!wasHc && !nowHc) return null;
  const alreadyDead = prev?.state === 'dead';
  // 1. fantôme sur un Hardcore : mort quasi certaine
  if (nowHc && cur.isGhost === true) return { hc: true, mode: mode(cur) ?? prev?.mode ?? null, state: 'dead', signal: 'ghost', death: !alreadyDead };
  // 2. était Hardcore vivant, ne l'est plus : mort puis transfert (ou sortie du mode) ; mort seulement si les morts ont augmenté
  if (wasHc && !nowHc) {
    const died = Number.isFinite(cur.deaths) && Number.isFinite(prev?.deaths) && cur.deaths > prev.deaths;
    return { hc: true, mode: prev?.mode ?? null, state: died || alreadyDead ? 'dead' : 'left', signal: 'ruleset', death: died && !alreadyDead };
  }
  // 3. statistique de morts qui monte chez un Hardcore lu vivant avant (une 1re lecture avec des morts ne prouve rien)
  if (nowHc && prev && Number.isFinite(cur.deaths) && Number.isFinite(prev.deaths) && cur.deaths > prev.deaths && !alreadyDead)
    return { hc: true, mode: mode(cur) ?? prev.mode ?? null, state: 'dead', signal: 'stat', death: true };
  if (alreadyDead) return { hc: true, mode: prev.mode ?? null, state: 'dead', signal: prev.signal ?? null, death: false };
  // renoncement au Self-Found : reste Hardcore, mode retiré
  return { hc: true, mode: mode(cur), state: 'alive', signal: null, death: false };
}

// mort remontée par l'addon Dropamine (préparé, pas encore envoyé par l'addon) : champs attendus, nettoyés
export function addonDeath(x) {
  if (!x || typeof x !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
  const at = Number.isFinite(x.at) ? Math.round(x.at) : (typeof x.at === 'string' && Number.isFinite(Date.parse(x.at)) ? Date.parse(x.at) : null);
  const level = Number.isInteger(x.level) && x.level >= 1 && x.level <= 60 ? x.level : null;
  const name = str(x.name, 40);
  if (!name || !level || !at) return null;
  return { name, level, zone: str(x.zone, 60), cause: str(x.cause, 80), at, mode: ['sf', 'gf', 'grf'].includes(x.mode) ? x.mode : null, source: 'addon' };
}
