// Sessions longues et dernière liste de personnages par compte (01/12, après le bug de connexion du soir, validé par le user).
// - Sessions : gardées sur disque (.state/sessions.json, jamais versionné), donc un redémarrage ne déconnecte plus personne.
//   SESSION_DAYS (60 jours), prolongées à chaque visite (au plus une fois par SESSION_SLIDE_MS) ; on repasse rarement par Battle.net.
//   Les comptes admin gardent des sessions courtes (décidé dans server.mjs).
// - Comptes : dernière liste de personnages connue par compte (empreinte ownerOf, jamais le numéro Battle.net), pour répondre
//   quand Blizzard ou le relais échoue ou tarde au retour de connexion (liste marquée « stale »).
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

export const SESSION_DAYS = 60, SESSION_SLIDE_MS = 864e5, ACCOUNTS_MAX = 5000;
const readJson = (file, fallback) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const writeJson = (file, data) => { try { writeFileSync(file + '.tmp', JSON.stringify(data), { mode: 0o600 }); renameSync(file + '.tmp', file); } catch { /* disque */ } };

// une Map ordinaire (get / set / delete / entries), enregistrée sur disque peu après chaque changement
export class SessionMap extends Map {
  constructor(file = null, { now = Date.now, saveDelay = 5e3 } = {}) {
    super();
    this.file = file; this.now = now; this.saveDelay = saveDelay; this.timer = null; this.loading = true;
    if (file) for (const s of readJson(file, [])) if (s?.id && s.exp > now()) { const { id, characters, ...rest } = s; super.set(id, { ...rest, characters: new Map((characters ?? []).map(c => [c.key, c])) }); }
    this.loading = false;
  }
  set(k, v) { super.set(k, v); this.dirty(); return this; }
  delete(k) { const r = super.delete(k); if (r) this.dirty(); return r; }
  dirty() {
    if (this.loading || !this.file || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.save(); }, this.saveDelay); this.timer.unref?.();
  }
  save() {
    if (!this.file) return;
    const now = this.now();
    writeJson(this.file, [...this].filter(([, s]) => s.exp > now).map(([id, s]) => ({ id, ...s, characters: [...(s.characters?.values() ?? [])] })));
  }
  // prolongation : une session longue revient à SESSION_DAYS pleins, au plus une fois par jour ; true = renvoyer le cookie
  touch(s, days = SESSION_DAYS) {
    if (!s?.long) return false;
    const now = this.now(), full = now + days * 864e5;
    if (full - s.exp < SESSION_SLIDE_MS) return false;
    s.exp = full; this.dirty(); return true;
  }
  prune() { const now = this.now(); for (const [k, s] of this) if (s.exp < now) this.delete(k); }
}

// dernière liste de personnages par compte (clé : empreinte du compte)
export function makeAccountChars(file = null, { now = Date.now, max = ACCOUNTS_MAX } = {}) {
  const data = file ? readJson(file, {}) : {};
  return {
    get: owner => data[owner] ?? null,
    put(owner, chars) {
      if (!owner || !Array.isArray(chars) || !chars.length) return;
      data[owner] = { at: now(), chars };
      const keys = Object.keys(data);
      if (keys.length > max) for (const k of keys.sort((a, b) => data[a].at - data[b].at).slice(0, keys.length - max)) delete data[k];
      if (file) writeJson(file, data);
    },
    size: () => Object.keys(data).length,
  };
}
// promesse bornée : la valeur, ou `fallback` après ms (la promesse continue de son côté)
export const within = (p, ms, fallback = null) => Promise.race([Promise.resolve(p).catch(() => fallback), new Promise(r => setTimeout(r, ms, fallback).unref?.())]);

// 04/12 (note de DEV SITE) : session admin ouverte par clé d'accès ou par lien de secours. Avant : session sans personnage (/me en
// 200 avec une liste vide) et son cookie dsid écrasait celui d'une session Battle.net déjà ouverte.
// - une session valide du même compte (même BattleTag) est déjà là → { reuse: true } : on la garde, pas de nouveau cookie ;
// - sinon nouvelle session courte, avec la dernière liste de personnages connue du compte (ACCOUNT_CHARS, marquée « stale »).
// owner : empreinte du compte (ownerOf), null si le compte est inconnu (lien de secours sans clé d'accès enregistrée).
export function adminLoginSession({ current = null, battletag, bnetId, owner = null, accountChars, now = Date.now(), hours, extra = {} }) {
  const tag = String(battletag ?? '').toLowerCase();
  if (current && current.exp > now && tag && String(current.battletag ?? '').toLowerCase() === tag) return { reuse: true };
  const known = owner ? accountChars?.get(owner) : null, chars = known?.chars ?? [];
  return { reuse: false, session: { exp: now + hours * 3600e3, bnetId, battletag, loginAt: now, characters: new Map(chars.map(c => [c.key, c])),
    // aucune liste connue mais compte connu : /me se rabat sur le registre (personnages inscrits de ce compte), comme Blizzard injoignable
    ...(chars.length ? { charsStale: true, charsAt: known.at } : owner ? { charsBlocked: true } : {}), ...extra } };
}
