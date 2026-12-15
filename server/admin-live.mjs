// 15/12 (nuit, ADMIN 2.0 admin-4.8b/ENDPOINTS-MANQUANTS.md ; CHEF : « centre de contrôle ») : données des routes admin
// /admin/live, /admin/health (pills) et /admin/events. Tout vient de ce que le serveur a déjà en mémoire (statut du relevé lu par
// le chien de garde chaque minute, temps des routes, journal des erreurs) : aucune lecture en base, aucun appel Blizzard.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

export const LIVE = { SLOT5: 5 * 60e3, N5: 288, SLOT1H: 3600e3, N1H: 24, VISIT_MS: 5 * 60e3, EVENTS: 300, CACHE_MS: 4e3 };
const dayOf = t => new Date(t).toISOString().slice(0, 10);

// séries 24 h (fiches lues par minute toutes les 5 min, appels Blizzard par heure) et base des téléchargements du jour ;
// échantillonnées par le chien de garde (une fois par minute), gardées dans un petit fichier pour survivre aux redémarrages
export function makeSeries({ file = null, now = () => Date.now() } = {}) {
  let s = { r5: {}, c1h: {}, dl: null };
  if (file) try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && typeof j === 'object') s = { r5: j.r5 ?? {}, c1h: j.c1h ?? {}, dl: j.dl ?? null }; } catch { /* premier démarrage */ }
  let dirty = false, savedAt = 0;
  const trim = (o, slot, n, t) => { const min = Math.floor(t / slot) - n + 1; for (const k of Object.keys(o)) if (+k < min) delete o[k]; };
  const list = (o, slot, n, t) => { const last = Math.floor(t / slot), out = []; for (let i = last - n + 1; i <= last; i++) out.push({ t: new Date(i * slot).toISOString(), v: o[i] ?? null }); return out; };
  return {
    sample(st, downloads = null) {
      const t = now();
      if (st) {
        const rpm = readPerMin(st); if (rpm != null) s.r5[Math.floor(t / LIVE.SLOT5)] = rpm;
        if (Number.isFinite(st.callsLastHour)) { const h = Math.floor(t / LIVE.SLOT1H); s.c1h[h] = Math.max(s.c1h[h] ?? 0, st.callsLastHour); }
        trim(s.r5, LIVE.SLOT5, LIVE.N5, t); trim(s.c1h, LIVE.SLOT1H, LIVE.N1H, t); dirty = true;
      }
      if (Number.isFinite(downloads)) { const d = dayOf(t); if (s.dl?.day !== d) s.dl = { day: d, base: downloads }; s.dl.last = downloads; dirty = true; }
      if (file && dirty && t - savedAt >= 5 * 60e3) this.save();
    },
    save() { if (!file) return; try { writeFileSync(file + '.tmp', JSON.stringify(s)); renameSync(file + '.tmp', file); dirty = false; savedAt = now(); } catch { /* disque : réessai au prochain échantillon */ } },
    reads5m: () => list(s.r5, LIVE.SLOT5, LIVE.N5, now()),
    calls1h: () => list(s.c1h, LIVE.SLOT1H, LIVE.N1H, now()),
    downloadsToday: total => (Number.isFinite(total) && s.dl?.day === dayOf(now()) ? Math.max(0, total - s.dl.base) : null),
  };
}

export const readPerMin = st => {
  const l = st?.lanes; if (!l) return null;
  let n = 0, any = false; for (const v of Object.values(l)) if (Number.isFinite(v?.readsPerMin)) { n += v.readsPerMin; any = true; }
  return any ? n : null;
};

// « 2026-12-15T20:21:18.588Z us/profile/… → 500 » → { at, status } ; une erreur locale (« database is locked ») n'est pas Blizzard
export function lastBlizzardError(lastErr) {
  const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z)\s.*→\s*(\d{3})\s*$/.exec(String(lastErr ?? ''));
  return m ? { at: m[1], status: +m[2] } : null;
}

export function blizzardState(b) {
  if (!b) return { state: 'unknown', since: null };
  if (b.blocked) return { state: 'blocked', since: b.blockedSince ?? null };
  if (b.open || b.pause || b.tokenPaused) return { state: 'pause', since: b.pause?.since ?? null, until: b.until ?? null };
  return { state: 'ok', since: b.unblockedAt ?? null };
}

// temps des routes (route-log, fenêtre de 30 min) : p50 / p95 de toutes les réponses, erreurs 5xx et 429
export function apiSummary(all) {
  const ms = all.map(x => x.ms).filter(Number.isFinite).sort((a, b) => a - b);
  const pct = p => (ms.length ? ms[Math.min(ms.length - 1, Math.ceil(p * ms.length) - 1)] : null);
  const err = all.filter(x => +x.code >= 500).length, r429 = all.filter(x => +x.code === 429).length;
  return { ok: all.length ? err / all.length < 0.02 : null, n: all.length, p50ms: pct(0.5), p95ms: pct(0.95), err30m: err, rate429_30m: r429, windowMin: 30 };
}

export function buildLive({ st, series, routes = [], now = Date.now(), visitorsLive = null, downloads = null, nextTask = null, relay = null }) {
  const g = st?.guard ?? {}, limit = g.hour ?? null, calls = st?.callsLastHour ?? null;
  const reads = st?.last24h?.reads ?? null;
  const read24h = reads ? Object.entries(reads).reduce((a, [k, v]) => (k === 'gone' || k === 'probe' ? a : a + (v || 0)), 0) : null;
  const e = lastBlizzardError(st?.lastErr);
  return {
    at: new Date(now).toISOString(), serverNow: now,
    readPerMin: readPerMin(st), readPerMin24h: series.reads5m(), read24h, read24hSince: st?.boot?.at ?? st?.since ?? null,
    quota: { usedPct: calls != null && limit ? Math.round(calls / limit * 1000) / 10 : null, calls, limit, day: { calls: st?.today?.calls ?? null, cap: g.dayCap ?? g.day ?? null }, perHour24h: series.calls1h() },
    api: apiSummary(routes),
    blizzard: { ...blizzardState(st?.blizzard), lastError: e, errors24h: st?.today?.fails ?? null },
    relay,
    visitorsLive, downloadsToday: series.downloadsToday(downloads),
    nextTask,
  };
}

// pastilles « salle de contrôle » depuis les vérifications de health() (même calcul, présenté en liste)
export function pills(checks, api, at = new Date().toISOString()) {
  const p = (id, c, detail) => ({ id, state: c?.state ?? 'unknown', since: c?.since ?? null, detail: detail ?? null, at });
  const sev = api?.ok == null ? 'unknown' : api.ok ? (api.p95ms > 3000 ? 'warn' : 'ok') : 'down';
  return [
    p('releve', checks?.crawl, checks?.crawl?.reason ? `en pause (${checks.crawl.reason})` : checks?.crawl?.lastReadAt ? `dernière fiche ${checks.crawl.lastReadAt.slice(11, 19)} UTC` : null),
    { id: 'api', state: sev, since: null, detail: api?.n ? `p95 ${api.p95ms} ms, ${api.err30m} erreur(s) en 30 min` : null, at },
    p('relais', checks?.relay, checks?.relay?.message ? 'le relais refuse des appels' : null),
    p('site', checks?.site, checks?.site?.lastError ?? null),
    p('curseforge', checks?.curseforge, null),
    p('sauvegardes', checks?.backup, checks?.backup?.at ? `dernière ${checks.backup.at.slice(0, 16).replace('T', ' ')} UTC` : null),
  ];
}

// journal unifié (anneau) : connexions, actions admin, alertes du pilote, erreurs ; texte court, BattleTag sans son numéro
export function makeEvents({ max = LIVE.EVENTS, now = () => Date.now() } = {}) {
  const ring = []; let id = 0;
  return {
    push(type, sev, text) {
      ring.push({ id: ++id, t: now(), type: String(type), sev: sev === 'crit' || sev === 'warn' ? sev : 'info', text: String(text ?? '').replace(/#\d{3,6}\b/g, '').slice(0, 160) });
      if (ring.length > max) ring.shift();
    },
    since(after = 0) { const a = Math.max(0, Math.floor(+after || 0)); return { at: new Date(now()).toISOString(), events: ring.filter(e => e.id > a), cursor: id }; },
  };
}
export const AUDIT_EVENTS = { login: 'info', 'login-fail': 'warn', admin: 'info', 'passkey-ajout': 'warn', 'passkey-retrait': 'warn', 'passkey-refus': 'warn', 'push-admin-on': 'info', 'push-admin-off': 'info', queue: 'info' };

// visiteurs en direct : adresses vues par /hit dans les 5 dernières minutes, gardées hachées avec un sel du processus
export function makeVisitors({ windowMs = LIVE.VISIT_MS, now = () => Date.now(), hash }) {
  const seen = new Map();
  return {
    hit(ip) { if (ip) seen.set(hash(String(ip)), now()); if (seen.size > 20000) this.count(); },
    count() { const t = now(); for (const [k, at] of seen) if (t - at > windowMs) seen.delete(k); return seen.size; },
  };
}
