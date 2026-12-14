// Dropamine Client (14/12) : liaison d'un PC à un compte Battle.net, clés de l'appli et envois (contrat : client-v1-contrat.md).
// - L'appli demande un code (start), le joueur l'approuve sur le site (approve, cookie et Origin du site), l'appli reçoit sa clé (token).
// - La clé (32 octets) n'est jamais gardée : seulement son SHA-256, dans .state/clients.json. Elle n'ouvre que /client/upload et
//   /client/logout : ce module est le seul du serveur à lire l'en-tête Authorization (test), et il ne crée jamais de session.
// - Codes et secrets en attente : en mémoire seulement (10 min, usage unique), le secret aussi sous forme d'empreinte.
// - Aucun code, secret ni clé dans les journaux, les erreurs ou les adresses (tout passe par le corps ou l'en-tête).
// - Tant que le réglage clientOn vaut 0 : 404 sur toutes les routes, les clés gardées ne servent à rien.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { lineHash, readLine } from './upload.mjs';
import { readBody } from './ratelimit.mjs';

export const CLIENT = { CODE_MS: 10 * 60e3, EVERY_S: 3, DAYS: 180, PER_ACCOUNT: 10, PENDING_MAX: 5000, START_IP: 10, APPROVE_TRIES: 10, WINDOW_MS: 10 * 60e3,
  CHAR_MS: 10 * 60e3, HOUR_MAX: 120, LINE_MAX: 128000, REFRESH_MS: 30 * 60e3, BUSY_S: 30 };
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // sans I, L, O, 0, 1
const sha = v => createHash('sha256').update(String(v)).digest('base64url');
export const newCode = () => { const s = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); return `${s.slice(0, 4)}-${s.slice(4)}`; };
export const normCode = v => { const s = String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4)}` : null; };
const cleanName = v => String(v ?? '').replace(/[^\p{L}\p{N} ._'()-]/gu, '').trim().slice(0, 40) || 'PC';

// compteur à fenêtre fixe par clé : true = encore permis
function windowLimit(max, ms, now) {
  const m = new Map();
  return k => { const t = now(); if (m.size > 5000) for (const [x, e] of m) if (t - e.t >= ms) m.delete(x); let e = m.get(k); if (!e || t - e.t >= ms) m.set(k, e = { t, n: 0 }); return ++e.n <= max; };
}

// clés et dernières lignes reçues. clients : [{ id, hash, owner, battletag, name, createdAt, lastAt, exp }] ; lines : { personnage: { h, at } }
export function makeClientStore(file, { now = Date.now } = {}) {
  let data = { clients: [], lines: {} };
  try { const j = JSON.parse(readFileSync(file, 'utf8')); data = { clients: j.clients ?? [], lines: j.lines ?? {} }; }
  catch (err) { if (err.code !== 'ENOENT') { try { renameSync(file, file + '.illisible'); } catch { /* disque */ } console.warn('clés de l’appli : fichier illisible, mis de côté (les PC devront être reliés de nouveau)'); } }
  // écriture d'abord, mémoire ensuite : une clé révoquée l'est aussi après un redémarrage, sinon l'appel échoue
  const commit = next => { writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 }); renameSync(file + '.tmp', file); data = next; };
  const alive = c => c.exp > now();
  return {
    create({ owner, battletag, name }) {
      const token = randomBytes(32).toString('base64url'), t = now();
      const c = { id: randomBytes(9).toString('base64url'), hash: sha(token), owner, battletag, name: cleanName(name), createdAt: t, lastAt: null, exp: t + CLIENT.DAYS * 864e5 };
      const live = data.clients.filter(alive), mine = live.filter(x => x.owner === owner).sort((a, b) => (b.lastAt ?? b.createdAt) - (a.lastAt ?? a.createdAt));
      const drop = new Set(mine.slice(CLIENT.PER_ACCOUNT - 1).map(x => x.id));
      commit({ ...data, clients: [...live.filter(x => !drop.has(x.id)), c] });
      return { token, id: c.id };
    },
    byToken: token => { if (!/^[A-Za-z0-9_-]{43}$/.test(String(token ?? ''))) return null; const h = sha(token); return data.clients.find(c => c.hash === h && alive(c)) ?? null; },
    list: owner => data.clients.filter(c => c.owner === owner && alive(c)).map(({ id, name, createdAt, lastAt }) => ({ id, name, createdAt, lastAt })),
    remove(id, owner) { const left = data.clients.filter(c => !(c.id === id && c.owner === owner)); if (left.length === data.clients.length) return false; commit({ ...data, clients: left }); return true; },
    // usage : date et validité prolongée ; écrit au plus une fois par heure hors envoi (line)
    used(id, line = null) {
      const t = now(), c = data.clients.find(x => x.id === id); if (!c && !line) return;
      if (c && !line && c.lastAt && t - c.lastAt < 3600e3) return;
      commit({ clients: data.clients.map(x => (x.id === id ? { ...x, lastAt: t, exp: t + CLIENT.DAYS * 864e5 } : x)), lines: line ? { ...data.lines, [line.key]: { h: line.h, at: t } } : data.lines });
    },
    lineOf: key => (Object.hasOwn(data.lines, key) ? data.lines[key] : null),
    // personnage retiré du site ou ligne collée à la main : la prochaine ligne de l'appli doit être écrite, même identique
    forget(keys) { const lines = { ...data.lines }; let n = 0; for (const k of keys) if (Object.hasOwn(lines, k)) { delete lines[k]; n++; } if (n) commit({ ...data, lines }); },
  };
}

// refresh borné : au plus un par REFRESH_MS ; les demandes entre-temps en préparent un seul, à la fin du délai
export function throttleRefresh(fn, ms = CLIENT.REFRESH_MS, { now = Date.now, setTimer = setTimeout } = {}) {
  let last = -Infinity, timer = null;
  const run = () => { timer = null; last = now(); fn(); };
  return () => { if (timer) return; const left = last + ms - now(); if (left <= 0) return run(); timer = setTimer(run, left); timer?.unref?.(); };
}

const ROUTES = { '/client/start': 'POST', '/client/approve': 'POST', '/client/list': 'GET', '/client/revoke': 'POST', '/client/token': 'POST', '/client/upload': 'POST', '/client/logout': 'POST' };
export function makeClientRoute({ store, isOn, session, ownerOf, charactersOf, uploadLine, clientIp, send, cors, origins, onApprove = () => {}, log = () => {}, now = Date.now }) {
  const pending = new Map();   // empreinte du secret → { code, exp, approved: { owner, battletag, name } | null }
  const startOk = windowLimit(CLIENT.START_IP, CLIENT.WINDOW_MS, now), tryOk = windowLimit(CLIENT.APPROVE_TRIES, CLIENT.WINDOW_MS, now);
  const busy = new Set(); let writes = [];   // personnages en cours d'écriture ; heures des envois écrits (tous les PC)
  const prune = () => { const t = now(); for (const [k, p] of pending) if (p.exp <= t) pending.delete(k); };
  const bearer = req => store.byToken(/^Bearer ([A-Za-z0-9_-]{43})$/.exec(String(req.headers.authorization ?? ''))?.[1]);
  const ns = { ...cors, 'Cache-Control': 'no-store' };

  return async function clientRoute(req, res, url) {
    const p = url.pathname; if (!p.startsWith('/client/')) return false;
    const done = (status, body, h = {}) => { send(res, status, body, { ...ns, ...h }); return true; };
    const rate = s => done(429, { error: 'rate', retryAfter: s }, { 'Retry-After': String(s) });
    if (!isOn() || !Object.hasOwn(ROUTES, p)) return done(404, { error: 'introuvable' });
    if (req.method !== ROUTES[p]) return done(405, { error: 'méthode' });

    // ---- routes du site : cookie de session ; écritures : Origin du site obligatoire
    if (p === '/client/approve' || p === '/client/list' || p === '/client/revoke') {
      if (req.method === 'POST' && !origins.includes(req.headers.origin)) return done(403, { error: 'origine refusée' });
      const s = session(req); if (!s?.bnetId || s.bnetId === 'admin-link') return done(401, { error: 'non connecté' });
      const owner = ownerOf(s);
      if (p === '/client/list') return done(200, { clients: store.list(owner) });
      const body = await readBody(req);
      if (p === '/client/revoke') {
        if (!store.remove(String(body?.id ?? ''), owner)) return done(404, { error: 'id' });
        log('client-revoke', s.battletag, 'PC délié'); return done(200, { ok: true });
      }
      if (!tryOk(owner)) return rate(CLIENT.WINDOW_MS / 1e3);
      prune();
      const code = normCode(body?.code), e = code && [...pending.values()].find(x => x.code === code && !x.approved);
      if (!e) return done(404, { error: 'code' });
      onApprove(s, owner);
      e.approved = { owner, battletag: s.battletag, name: cleanName(body?.name) };
      log('client-link', s.battletag, 'PC relié'); return done(200, { ok: true });
    }

    // ---- routes de l'appli
    if (p === '/client/start') {
      prune();
      if (!startOk(clientIp(req))) return rate(CLIENT.WINDOW_MS / 1e3);
      if (pending.size >= CLIENT.PENDING_MAX) return rate(60);
      const used = new Set([...pending.values()].map(x => x.code)); let code; do code = newCode(); while (used.has(code));
      const secret = randomBytes(32).toString('base64url');
      pending.set(sha(secret), { code, exp: now() + CLIENT.CODE_MS, approved: null });
      return done(200, { code, secret, expiresIn: CLIENT.CODE_MS / 1e3, every: CLIENT.EVERY_S });
    }
    if (p === '/client/token') {
      const body = await readBody(req), h = sha(body?.secret ?? ''); prune();
      const e = pending.get(h); if (!e) return done(410, { error: 'expired' });
      if (!e.approved) return done(202, { pending: true });
      pending.delete(h);   // usage unique, avant de créer la clé
      const { token } = store.create(e.approved);
      return done(200, { token, battletag: e.approved.battletag });
    }
    const c = bearer(req); if (!c) return done(401, { error: 'token' });
    if (p === '/client/logout') { store.remove(c.id, c.owner); log('client-revoke', c.battletag, 'PC délié (appli)'); return done(200, { ok: true }); }

    // ---- /client/upload
    const line = (await readBody(req, CLIENT.LINE_MAX * 2))?.line;
    if (typeof line !== 'string' || line.length > CLIENT.LINE_MAX) return done(400, { error: 'format' });
    if (!store.byToken(/^Bearer (.+)$/.exec(req.headers.authorization)[1])) return done(401, { error: 'token' });   // révoquée pendant la lecture du corps
    const characters = charactersOf(c.owner), read = readLine(line, characters);
    if (read.error) return done(400, { error: read.error });
    const key = read.c.key, h = lineHash(read.p), last = store.lineOf(key), t = now();
    if (last?.h === h) { store.used(c.id); return done(200, { key, same: true }); }
    if (busy.has(key)) return rate(CLIENT.BUSY_S);
    if (last && t - last.at < CLIENT.CHAR_MS) return rate(Math.ceil((last.at + CLIENT.CHAR_MS - t) / 1e3));
    writes = writes.filter(x => t - x < 3600e3);
    if (writes.length >= CLIENT.HOUR_MAX) return rate(Math.ceil((writes[0] + 3600e3 - t) / 1e3));
    busy.add(key); writes.push(t);   // réservé avant l'écriture ; un échec GitHub compte dans le plafond horaire (il protège GitHub)
    try {
      const r = await uploadLine(line, { characters, owner: c.owner, battletag: c.battletag, auto: true, read });
      if (r.error) return done(400, { error: r.error });
      store.used(c.id, { key, h });
      return done(200, r);
    } finally { busy.delete(key); }
  };
}
