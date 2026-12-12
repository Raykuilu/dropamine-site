// 12/12 (rg19) : écriture de /hs/all.ndjson.gz (format : export-format.mjs) pendant la construction de /hs/all.gz, en une seule lecture de
// la base. Écrit sur le disque bloc par bloc (membres gzip mis bout à bout), jamais en mémoire ; fichier temporaire, puis renommé.
// Une erreur ici (disque plein…) n'arrête jamais all.gz : l'ancien fichier reste, puis la route répond 404 quand il est trop vieux.
import { closeSync, openSync, renameSync, rmSync, writeSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { endLine, headerLine, leanPlayer, playerLine, wantsFull } from './export-format.mjs';

export const ND_CHUNK = 8 * 2 ** 20;
export function makeNdjsonWriter(file, { at, status = null, now = Date.now(), chunk = ND_CHUNK, warn = console.warn } = {}) {
  const tmp = file + '.tmp', st = { n: 0, full: 0, raw: 0, bytes: 0, ms: 0, ok: false };
  let fd = null, dead = false, buf = [], size = 0;
  const abort = () => { dead = true; buf = []; if (fd != null) { try { closeSync(fd); } catch { /* déjà fermé */ } fd = null; } try { rmSync(tmp, { force: true }); } catch { /* disque */ } };
  const guard = fn => { if (dead) return; const a = performance.now(); try { fn(); } catch (err) { abort(); warn('export allégé :', err.message); } st.ms += performance.now() - a; };
  const flush = () => {
    if (!buf.length) return;
    const gz = gzipSync(buf.join(''), { level: 6 }); buf = []; size = 0;
    for (let o = 0; o < gz.length;) o += writeSync(fd, gz, o);
    st.bytes += gz.length;
  };
  const put = line => { buf.push(line + '\n'); size += line.length + 1; st.raw += line.length + 1; if (size >= chunk) flush(); };
  guard(() => { fd = openSync(tmp, 'w'); put(headerLine({ at, status })); });
  return {
    stats: st,
    add(p, prio) { guard(() => { const full = wantsFull(prio, p.score); put(playerLine(full ? p : leanPlayer(p), { now })); st.n++; if (full) st.full++; }); },
    finish() { guard(() => { put(endLine(st.n)); flush(); closeSync(fd); fd = null; renameSync(tmp, file); st.ok = true; dead = true; }); st.ms = Math.round(st.ms); return st; },
    abort() { if (!dead) abort(); },
  };
}
