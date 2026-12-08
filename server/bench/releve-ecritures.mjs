// Mesure (08/12, chantier « écritures du relevé ») : ce que coûtent les écritures et les choix du relevé sur une COPIE de la base.
//   node server/bench/releve-ecritures.mjs <dossier du code (contient server/)> <copie.db> [n=3000] [tranche=0]
// - Mêmes réglages que le fil du relevé (startCrawl) : cache 64 Mo, WAL, wal_autocheckpoint 10 000.
// - n écritures de fiches comme le relevé : 60 % relectures sans changement (304 / pas connecté : saveChar full=false),
//   30 % relectures complètes (même fiche, connexion récente), 10 % premières lectures (personnage jamais lu).
//   tranche : échantillon de clés différent (rowid % 97 = tranche) pour comparer deux codes sur des fiches jamais réécrites.
// - Puis 200 choix pickFresh (par région, avec la sonde de guilde) et 200 choix pickWork.
// Pour chaque genre : durée p50 / p99 / max, et lectures disque (appels de lecture du processus, process.resourceUsage().fsRead :
// pages que SQLite n'avait pas en cache) et écritures par opération. En prod (disque réseau), une lecture ≈ 3 ms à froid.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const [code, file, nArg, sliceArg] = process.argv.slice(2);
const N = +(nArg ?? 3000), SLICE = +(sliceArg ?? 0);
const imp = f => import(pathToFileURL(join(code, 'server', f)).href);
const crawl = await imp('crawl.mjs'), { openCrawlDb, saveChar, pickFresh, pickWork, makeGuildProbe } = crawl;
const { parseData } = await imp('zdata.mjs');
const { dayOf } = await imp('crawl-lib.mjs');
const tOpen = performance.now(), db = openCrawlDb(file), openMs = Math.round(performance.now() - tOpen);   // index manquants créés ici (1re ouverture)
// réglages du code mesuré : recopie automatique dans ce fil (10 000 pages avant le 08/12), ou fil de recopie à part (WAL_SAFETY).
// Ce banc écrit ≈ 50 fois plus vite que le relevé (5 fiches/s) : la recopie à part toutes les 30 s y devient toutes les 0,6 s
// (même nombre de pages par recopie).
db.exec(`PRAGMA cache_size = -65536; PRAGMA journal_size_limit = 67108864; PRAGMA wal_autocheckpoint = ${crawl.WAL_SAFETY ?? 10000}; PRAGMA busy_timeout = 2000`);
const wal = crawl.startWalWorker ? crawl.startWalWorker(file, { every: 600, log: { warn: () => {} } }) : null;
const today = dayOf(), io = () => { const u = process.resourceUsage(); return [u.fsRead, u.fsWrite]; };

const read = db.prepare(`SELECT key, data FROM chars WHERE data IS NOT NULL AND gone = 0 AND rowid % 97 = ? LIMIT ?`).all(SLICE, Math.ceil(N * 0.9) + 10);
const fresh = db.prepare(`SELECT key, region, slug, level, name FROM chars WHERE fetched IS NULL AND gone = 0 AND rowid % 97 = ? AND level >= 10 LIMIT ?`).all(SLICE, Math.ceil(N * 0.1) + 10);
const tpl = parseData(read[0].data);
const ops = [];
for (let i = 0; i < N; i++) {
  const k = i % 10;
  if (k === 9 && fresh.length) { const f = fresh.pop(); ops.push(['première', () => ({ ...structuredClone(tpl), key: f.key, region: f.region, slug: f.slug, name: f.name ?? f.slug, level: f.level || tpl.level, guild: null })]); continue; }
  const r = read.pop(); if (!r) break;
  if (k < 6) ops.push(['inchangée', () => parseData(r.data), { full: false }]);
  else ops.push(['complète', () => ({ ...parseData(r.data), lastLogin: Date.now() })]);
}
const stats = {};
const add = (kind, ms, rd, wr) => { const s = stats[kind] ??= { ms: [], rd: 0, wr: 0, slow: 0 }; s.ms.push(ms); s.rd += rd; s.wr += wr; if (ms > 100) s.slow++; };
const t0 = performance.now();
let i = 0;
for (const [kind, mk, opt] of ops) {
  if (++i % 20 === 0) await new Promise(r => setImmediate(r));   // le fil rend la main (comme le relevé) : messages du fil de recopie
  const p = mk(), [r0, w0] = io(), a = performance.now();
  saveChar(db, p, today, Date.now(), opt ?? {});
  const [r1, w1] = io(); add(kind, performance.now() - a, r1 - r0, w1 - w0);
}
const writeS = (performance.now() - t0) / 1000;
const probes = { eu: makeGuildProbe(db, 'eu'), us: makeGuildProbe(db, 'us') }, skip = new Set();
for (let i = 0; i < 200; i++) {
  const r = i % 2 ? 'us' : 'eu', [r0, w0] = io(), a = performance.now();
  const x = pickFresh(db, skip, [r], s => probes[r].next(s));
  const [r1, w1] = io(); add('pickFresh', performance.now() - a, r1 - r0, w1 - w0); if (x) skip.add(x.key);
}
for (let i = 0; i < 200; i++) {
  const [r0, w0] = io(), a = performance.now();
  for (const x of pickWork(db, 5, skip, today, [i % 2 ? 'us' : 'eu'])) skip.add(x.key);
  const [r1, w1] = io(); add('pickWork', performance.now() - a, r1 - r0, w1 - w0);
}
const q = (a, p) => Math.round(a[Math.min(a.length - 1, Math.floor(p * a.length))] * 10) / 10;
const out = { code, ouvertureMs: openMs, écrituresParSeconde: Math.round(ops.length / writeS) };
for (const [k, s] of Object.entries(stats)) {
  s.ms.sort((x, y) => x - y);
  out[k] = { n: s.ms.length, p50: q(s.ms, 0.5), p99: q(s.ms, 0.99), max: q(s.ms, 1), lecturesParOp: Math.round(s.rd / s.ms.length * 10) / 10, écrituresParOp: Math.round(s.wr / s.ms.length * 10) / 10, plusDe100ms: s.slow };
}
if (wal) out.recopiesWal = wal.info();
wal?.stop();
console.log(JSON.stringify(out));
db.close();
