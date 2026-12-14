// Lignes reçues de l'appli, en attente de publication (14/12, palier 1 de client-architecture.md) : .state/uploads.db.
// - /client/upload écrit ici et répond ; un regroupement (uploads-worker.mjs) envoie tout à GitHub toutes les 30 min.
// - Ordre d'arrivée respecté, comme si chaque ligne avait été écrite tout de suite : une ligne plus récente remplace celle qui
//   attend, mais collections et raids s'additionnent (deux PC). Une écriture du site (ligne collée, chasse) reprend d'abord
//   ce qui attend, puis passe par-dessus. Un retrait efface ce qui attend et gagne toujours.
// - hold : personnage en cours d'écriture par le site ; le regroupement le saute. Il relit cette base APRÈS GitHub à chaque essai :
//   si le site a écrit entre-temps, GitHub refuse sa version et il recommence avec la base à jour.
import { chmodSync, existsSync, renameSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { mergeEntry } from './upload.mjs';

const SCHEMA = `CREATE TABLE IF NOT EXISTS lines (key TEXT PRIMARY KEY, h TEXT, at INTEGER NOT NULL, firstAt INTEGER NOT NULL, owner TEXT NOT NULL, entry TEXT, seq INTEGER NOT NULL, pending INTEGER NOT NULL, hold INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS lines_pending ON lines (pending) WHERE pending = 1;
CREATE TABLE IF NOT EXISTS out (key TEXT PRIMARY KEY, clean INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER);`;
function open(file) {
  const go = () => {
    const db = new DatabaseSync(file);
    try { db.exec('PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;' + SCHEMA); } catch (err) { db.close(); throw err; }
    return db;
  };
  try { return go(); } catch (err) {
    if (!existsSync(file) || !/not a database|malformed/i.test(err.message)) throw err;
    for (const x of ['', '-wal', '-shm']) try { renameSync(file + x, file + '.illisible' + x); } catch { /* absent */ }
    console.warn('lignes de l’appli : base illisible, mise de côté');
    return go();
  }
}
// lectures du regroupement (autre connexion, lecture seule)
export const pendingRows = db => db.prepare('SELECT key, owner, entry, seq FROM lines WHERE pending = 1 AND hold = 0 ORDER BY seq').all();
export const cleanKeys = db => db.prepare('SELECT key FROM out WHERE clean = 1').all().map(r => r.key);

export function makeUploadQueue(file, { now = Date.now } = {}) {
  const db = open(file); try { chmodSync(file, 0o600); } catch { /* Windows */ }
  db.exec('UPDATE lines SET hold = 0 WHERE hold <> 0');   // écriture du site coupée par un arrêt
  const q = {
    get: db.prepare('SELECT * FROM lines WHERE key = ?'), del: db.prepare('DELETE FROM lines WHERE key = ?'), hold: db.prepare('UPDATE lines SET hold = max(0, hold + ?) WHERE key = ?'),
    put: db.prepare(`INSERT INTO lines (key, h, at, firstAt, owner, entry, seq, pending) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT (key) DO UPDATE SET h = excluded.h, at = excluded.at, firstAt = CASE WHEN pending = 1 THEN firstAt ELSE excluded.at END,
        owner = excluded.owner, entry = excluded.entry, seq = excluded.seq, pending = 1`),
    sent: db.prepare('UPDATE lines SET pending = 0, entry = NULL WHERE key = ? AND seq = ?'),
    isOut: db.prepare('SELECT 1 x FROM out WHERE key = ?'), delOut: db.prepare('DELETE FROM out WHERE key = ?'), cleaned: db.prepare('UPDATE out SET clean = 0 WHERE key = ?'),
    addOut: db.prepare('INSERT INTO out (key, clean) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET clean = max(clean, excluded.clean)'), allOut: db.prepare('SELECT key FROM out'),
    meta: db.prepare('SELECT v FROM meta WHERE k = ?'), setMeta: db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v'),
    wait: db.prepare('SELECT count(*) n, min(firstAt) t FROM lines WHERE pending = 1'), clean: db.prepare('SELECT count(*) n FROM out WHERE clean = 1'),
  };
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (err) { db.exec('ROLLBACK'); throw err; } };
  const meta = k => q.meta.get(k)?.v ?? null;
  let seq = Math.max(meta('seq') ?? 0, db.prepare('SELECT max(seq) m FROM lines').get().m ?? 0), outV = 0, flushing = false;
  const held = new Map();   // personnage → nombre d'écritures du site en cours (une ligne reçue pendant ce temps attend aussi)
  // une erreur de cette base ne bloque jamais le site
  const safe = f => { try { f(); } catch (err) { console.warn('lignes de l’appli :', err.message); } };

  function syncOut(list) {
    const want = new Set(list.map(k => String(k).toLowerCase())), have = new Set(q.allOut.all().map(r => r.key));
    const add = [...want].filter(k => !have.has(k)), del = [...have].filter(k => !want.has(k));
    if (add.length || del.length) tx(() => { for (const k of add) q.addOut.run(k, 0); for (const k of del) q.delOut.run(k); });
  }
  return {
    put({ key, h, owner, entry }) {
      tx(() => {
        const old = q.get.get(key), t = now(), e = old?.pending ? mergeEntry({ [key]: JSON.parse(old.entry) }, key, entry).registry[key] : entry;
        q.put.run(key, h, t, t, owner, JSON.stringify(e), ++seq); q.setMeta.run('seq', seq);
        if (!old && held.get(key)) q.hold.run(held.get(key), key);
      });
    },
    lineOf: key => { const r = q.get.get(key); return r ? { h: r.h, at: r.at } : null; },
    isOut: key => !!q.isOut.get(key),
    // écriture du site : fn(absorb) ; absorb(uploads, key) ajoute ce qui attend avant l'écriture du site.
    // mode : 'line' (ligne collée), 'hunt' (chasse), 'claim' (inscription), 'out' (retrait) ; done(r) : personnages vraiment traités
    async guard(keys, mode, fn, done = () => keys) {
      const rows = new Map();
      for (const k of keys) held.set(k, (held.get(k) ?? 0) + 1);
      safe(() => tx(() => { for (const k of keys) { const r = q.get.get(k); if (r?.pending) rows.set(k, r); q.hold.run(1, k); } }));
      let ok = [];
      try {
        const r = await fn((u, k) => { const w = rows.get(k); return w ? mergeEntry(u, k, JSON.parse(w.entry)).registry : u; });
        if (!r?.error) ok = done(r) ?? [];
        return r;
      } finally {
        for (const k of keys) { const n = held.get(k) - 1; if (n > 0) held.set(k, n); else held.delete(k); }
        if (ok.length) outV++;
        safe(() => tx(() => {
          for (const k of keys) q.hold.run(-1, k);
          for (const k of ok) {
            if (mode === 'out') { q.del.run(k); q.addOut.run(k, flushing ? 1 : 0); continue; }   // retrait pendant un regroupement : le suivant vérifie que la ligne n'est pas revenue
            q.delOut.run(k);
            const cur = q.get.get(k), was = rows.get(k);
            if (mode === 'hunt' && was) q.sent.run(k, was.seq);
            if (mode === 'line' && cur && (!cur.pending || cur.seq === was?.seq)) q.del.run(k);   // ligne collée plus récente ; une ligne reçue depuis reste en attente
          }
        }));
      }
    },
    // ---- regroupement
    begin: () => { flushing = true; return outV; },
    end: () => { flushing = false; },
    // résultat du fil, noté par petits paquets pour ne pas bloquer le serveur ; v : version des retraits au début du regroupement
    async settle({ done = [], refused = [], cleaned = [], optout = null }, v) {
      const each = async (list, f) => { for (let i = 0; i < list.length; i += 200) { tx(() => { for (const x of list.slice(i, i + 200)) f(x); }); await new Promise(r => setImmediate(r)); } };
      await each(done, x => q.sent.run(x.key, x.seq));
      await each(cleaned, k => q.cleaned.run(k));
      if (v !== outV) return;   // inscription ou retrait entre-temps : le prochain regroupement décidera
      await each(refused, x => { if (q.get.get(x.key)?.seq === x.seq) q.del.run(x.key); });
      if (optout && v === outV) syncOut(optout);
    },
    syncOut,   // liste des retraits du registre (base locale neuve, ou registre modifié ailleurs)
    waiting: () => { const r = q.wait.get(); return { pending: r.n, oldest: r.t, clean: q.clean.get().n }; },
    meta, setMeta: (k, v) => q.setMeta.run(k, v), close: () => db.close(),
  };
}

// Planification : un regroupement à la fois, au plus un par période (gardée au redémarrage) ; échec : on garde tout, nouvel essai 5 min après
export function makeFlusher({ queue, run, isOn, everyMin, publish, afterRegistry = () => {}, now = Date.now, RETRY_MS = 5 * 60e3 }) {
  let running = null, retryAt = 0;
  const n = { received: 0, refused: 0, same: 0, since: new Date(now()).toISOString() };
  let last = null;
  async function flush() {
    const t0 = now(), note = (characters, ok) => { last = { at: new Date(t0).toISOString(), ms: now() - t0, characters, ok }; };
    try {
      const v = queue.begin(), r = await run();
      if (r.registry) afterRegistry();
      if (r.registry || r.uploads) publish();
      queue.setMeta('flushAt', t0);
      await queue.settle(r, v);
      retryAt = 0; note(r.done.length, true);
    } catch (err) {
      retryAt = now() + RETRY_MS; if (err.registry) afterRegistry();
      note(0, false);
      console.warn(new Date(now()).toISOString(), 'lignes de l’appli : regroupement raté, tout est gardé :', err.message);
    } finally { queue.end(); }
  }
  return {
    count: k => { n[k]++; },
    tick() {
      if (running || !isOn()) return running;
      const w = queue.waiting(); if (!w.pending && !w.clean) return null;
      if (now() < Math.max(retryAt, (queue.meta('flushAt') ?? 0) + everyMin() * 60e3)) return null;
      return (running = flush().finally(() => { running = null; }));
    },
    // /hs/status : nombres seulement
    status() { const w = queue.waiting(); return { ...n, pending: w.pending, oldestMin: w.oldest ? Math.max(0, Math.round((now() - w.oldest) / 60e3)) : 0, flush: last }; },
  };
}
