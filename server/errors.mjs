// Journal des erreurs du serveur (Admin v3, étape 2) : chaque erreur est nettoyée (jetons, cookies, IP, e-mails…),
// regroupée par empreinte (source + message normalisé + première ligne de pile de notre code) et écrite dans
// .state/errors.jsonl (jamais versionné). Gardé 30 jours ou 5 Mo. Les groupes « vus » sont notés à part.
// Si l'écriture échoue, on passe par console.error, sans jamais relancer (pas de boucle).
import { appendFileSync, readFileSync, writeFileSync, renameSync, statSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const LEVELS = { warn: 1, error: 2, fatal: 3 };
export const SOURCES = ['process', 'http', 'crawl', 'blizzard', 'github', 'push', 'site', 'stats'];
const KEEP_MS = 30 * 864e5, MAX_BYTES = 5 * 1024 * 1024;

// nettoyage : rien de secret ni de personnel dans le journal
export function scrub(s) {
  return String(s ?? '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer …')
    .replace(/(authorization|cookie|set-cookie)\s*[:=]\s*[^\n,;]+/gi, '$1: …')
    .replace(/([?&](?:code|state|token|access_token|client_secret|t)=)[^&\s"']+/gi, '$1…')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '…ip…')
    .replace(/\b[0-9a-f]{1,4}(?::[0-9a-f]{0,4}){4,7}\b/gi, '…ip…')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '…@…')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '…');
}
// message normalisé pour le regroupement : nombres, clés de personnages, identifiants longs
export function normalize(msg) {
  return scrub(msg).replace(/\b(eu|us|tw)\/[^\s/"']+(?:\/[^\s"']+)?/g, '$1/…').replace(/\b[0-9a-f]{8,}\b/gi, '…').replace(/\d+/g, '#').slice(0, 300);
}
const firstOwnLine = stack => (String(stack ?? '').split('\n').find(l => /server[\\/]/.test(l) && !/node_modules/.test(l)) ?? '').trim().replace(/:\d+:\d+\)?$/, '');
export const fingerprint = (source, msg, stack) => createHash('sha1').update(source + '|' + normalize(msg) + '|' + firstOwnLine(stack)).digest('hex').slice(0, 12);
const cleanStack = (stack, root) => String(stack ?? '').split('\n').slice(0, 15).map(l => scrub(l.split(root).join(''))).join('\n') || null;
const cleanContext = ctx => {
  if (!ctx || typeof ctx !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(ctx)) if (v == null || ['string', 'number', 'boolean'].includes(typeof v)) out[k] = typeof v === 'string' ? scrub(v).slice(0, 200) : v;
  const text = JSON.stringify(out);
  return text.length > 500 ? { note: scrub(text).slice(0, 480) + '…' } : out;
};
const parseSince = (s, now) => {
  const m = /^(\d+)([hd])$/.exec(String(s ?? ''));
  if (m) return now - Number(m[1]) * (m[2] === 'h' ? 3600e3 : 864e5);
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : now - 7 * 864e5;
};

export function createErrorLog({ dir, root = '', now = () => Date.now() } = {}) {
  const FILE = join(dir, 'errors.jsonl'), SEEN = join(dir, 'errors-seen.json');
  let items = [], seen = {};
  try { mkdirSync(dir, { recursive: true }); } catch { /* déjà là */ }
  try { seen = JSON.parse(readFileSync(SEEN, 'utf8')) || {}; } catch { seen = {}; }
  try {
    const cut = now() - KEEP_MS;
    items = readFileSync(FILE, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } })
      .filter(e => e && Date.parse(e.at) >= cut);
  } catch { items = []; }
  function rewrite() {
    try { writeFileSync(FILE + '.tmp', items.map(e => JSON.stringify(e)).join('\n') + (items.length ? '\n' : '')); renameSync(FILE + '.tmp', FILE); }
    catch (err) { console.error('journal des erreurs :', err.message); }
  }
  // rotation : plus de 30 jours, ou au-delà de 5 Mo (les plus anciennes partent)
  function rotate() {
    const cut = now() - KEEP_MS, before = items.length;
    items = items.filter(e => Date.parse(e.at) >= cut);
    let size = 0; try { size = statSync(FILE).size; } catch { /* pas encore de fichier */ }
    if (size > MAX_BYTES) items = items.slice(Math.floor(items.length / 3));
    if (items.length !== before || size > MAX_BYTES) rewrite();
  }
  rotate();
  const saveSeen = () => { try { writeFileSync(SEEN, JSON.stringify(seen)); } catch (err) { console.error('journal des erreurs :', err.message); } };

  function record(level, source, err, context) {
    try {
      if (!LEVELS[level]) level = 'error';
      if (!SOURCES.includes(source)) source = 'process';
      const message = scrub(err instanceof Error ? err.message : err).slice(0, 500);
      const stack = err instanceof Error ? cleanStack(err.stack, root) : null;
      const e = { at: new Date(now()).toISOString(), level, source, fp: fingerprint(source, message, err?.stack), message, stack, context: cleanContext(context) };
      items.push(e);
      appendFileSync(FILE, JSON.stringify(e) + '\n');
      if (items.length % 200 === 0) rotate();
      return e.fp;
    } catch (e2) { try { console.error('journal des erreurs :', e2.message); } catch { /* rien */ } return null; }
  }

  function groups() {
    const by = new Map();
    for (const e of items) {
      const g = by.get(e.fp) ?? by.set(e.fp, { fp: e.fp, level: e.level, source: e.source, message: normalize(e.message), count: 0, firstAt: e.at, lastAt: e.at, items: [] }).get(e.fp);
      g.count++; g.lastAt = e.at; g.items.push(e);
      if (LEVELS[e.level] > LEVELS[g.level]) g.level = e.level;
    }
    for (const g of by.values()) g.seen = !!seen[g.fp] && Date.parse(seen[g.fp]) >= Date.parse(g.lastAt);
    return [...by.values()];
  }
  function hourly(g, t) {
    const h = new Array(24).fill(0);
    for (const e of g.items) { const k = Math.floor((t - Date.parse(e.at)) / 3600e3); if (k >= 0 && k < 24) h[23 - k]++; }
    return h;
  }

  function list({ level = 'warn', source = null, since = '7d', q = '', seen: seenF = null, limit = 50, before = null } = {}) {
    const t = now(), from = parseSince(since, t), min = LEVELS[level] ?? 1, qq = String(q ?? '').toLowerCase().trim();
    const all = groups().filter(g => Date.parse(g.lastAt) >= from && LEVELS[g.level] >= min && (!source || g.source === source));
    const counts = { fatal: 0, error: 0, warn: 0 };
    for (const g of all) counts[g.level] += g.count;
    let sel = all.filter(g => (seenF == null || g.seen === (seenF === '1' || seenF === true))
      && (!qq || g.message.toLowerCase().includes(qq) || g.items.some(e => e.message.toLowerCase().includes(qq) || JSON.stringify(e.context ?? '').toLowerCase().includes(qq))));
    sel.sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0));
    if (before) sel = sel.filter(g => g.lastAt < before);
    const n = Math.max(1, Math.min(200, Number(limit) || 50)), page = sel.slice(0, n);
    return { at: new Date(t).toISOString(), total: all.length, unseen: all.filter(g => !g.seen).length, counts,
      groups: page.map(g => ({ fp: g.fp, level: g.level, source: g.source, message: g.message, count: g.count, firstAt: g.firstAt, lastAt: g.lastAt, seen: g.seen,
        hourly: hourly(g, t), last: g.items.slice(-5).reverse().map(e => ({ at: e.at, message: e.message, stack: e.stack, context: e.context })) })),
      next: sel.length > n ? page[page.length - 1].lastAt : null };
  }
  function markSeen({ fp = null, all = false } = {}) {
    const t = new Date(now()).toISOString();
    for (const g of groups()) if (all || g.fp === fp) seen[g.fp] = t;
    saveSeen();
    return groups().filter(g => !g.seen).length;
  }
  // résumé pour /admin/health
  function last24h() {
    const t = now(), cut = t - 864e5, recent = items.filter(e => Date.parse(e.at) >= cut);
    return { last24h: recent.length, errors24h: recent.filter(e => LEVELS[e.level] >= 2).length, fatal24h: recent.filter(e => e.level === 'fatal').length,
      unseen: groups().filter(g => !g.seen).length };
  }
  return { record, list, markSeen, last24h, rotate, _items: () => items };
}

// état d'un check et état global (le pire : down > warn > paused > unknown > ok)
const RANK = { ok: 0, unknown: 1, paused: 2, warn: 3, down: 4 };
export const worst = states => states.reduce((a, s) => (RANK[s] > RANK[a] ? s : a), 'ok');
