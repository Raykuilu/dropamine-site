// Carnet de Noël (14/12, validé par le user) : photo quotidienne des compteurs à vie, pour mesurer ce que chacun a fait pendant le
// défi (22/12 au 2/01 inclus). L'historique (hist) ne garde que t, s et hk : il faut cette photo à part.
//
// Un fichier SQLite par jour, comme score-*.db : .state/carnet-AAAA-MM-JJ.db, écrit sous un nom provisoire (.tmp), fermé, mis sur
// disque, puis renommé. Une fois écrit, il n'est plus jamais modifié : un jour abîmé ou manquant ne touche pas les autres, et la
// photo officielle (CARNET.START) ne peut pas être écrasée. Rien n'est écrit dans crawl.db. Aucun appel Blizzard.
//
// Population : top des classements (keen), fiches ouvertes sur le site (seen), inscrits (ov) ; à partir du 22/12, ceux de la photo
// précédente y restent même s'ils sortent du top (sinon leur défi s'arrêterait). Un retardataire entre à la photo qui suit.
// Chaque ligne garde le jour de la lecture (fd) : si Blizzard était en panne, la photo prend la dernière lecture connue, datée.
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { existsSync, openSync, fsyncSync, closeSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { CRAWL, dayOf, isoDay } from './crawl-lib.mjs';
import { parseData } from './zdata.mjs';

export const CARNET = {
  START: dayOf(Date.parse('2026-12-22')),   // photo officielle de départ (état à la fin du 21/12)
  LAST: dayOf(Date.parse('2027-01-05')),    // défi fini le 2/01 au soir ; trois photos de plus pour les relectures en retard
  AFTER_MS: 25 * 60e3,                      // pas avant 00:25 UTC : après l'export de 00:05, avant les classements de 00:50
  MIN_FROM: 15, MIN_TO: 45,                 // départ seulement entre hh:15 et hh:45 (jamais pendant un export ni un classement)
  BATCH: 500,                               // fiches lues d'un coup, la main rendue entre deux lots
};
// nom du compteur → statistique de la fiche (pickStats, scripts/build.mjs) ; absente de la fiche = jamais fait = 0
// potions : remplaçante proposée de « niveaux gagnés » pour la ligue 60
export const COUNTERS = {
  fish: s => s.fish, quests: s => s.quests, dungeons: s => s.dungeons, bosses: s => s.bossKills, kills: s => s.kills, critters: s => s.critters,
  hk: s => s.hk, flights: s => s.flights, kb: s => s.killingBlows, mounts: s => s.mounts, potions: s => (s.healthPotions ?? 0) + (s.manaPotions ?? 0),
};
const NAMES = Object.keys(COUNTERS);
const COLS = ['key', 'region', 'rs', 'guild', 'fd', 'll', 'level', 'prof', ...NAMES];
const FILE_RE = /^carnet-(\d{4}-\d{2}-\d{2})\.db$/;
export const photoFile = (dir, day) => join(dir, `carnet-${isoDay(day)}.db`);
export const league = level => (level >= 60 ? 60 : level >= 40 ? 40 : level >= 10 ? 10 : null);

// jours photographiés, du plus ancien au plus récent
export function photoDays(dir) {
  let names = []; try { names = readdirSync(dir); } catch { return []; }
  return names.map(n => n.match(FILE_RE)?.[1]).filter(Boolean).map(d => dayOf(Date.parse(d))).sort((a, b) => a - b);
}
// faut-il prendre la photo maintenant ? → jour à photographier ou null
export function photoDue(dir, now = Date.now()) {
  const day = dayOf(now), min = new Date(now).getUTCMinutes();
  if (day > CARNET.LAST || now - day * 864e5 < CARNET.AFTER_MS || min < CARNET.MIN_FROM || min >= CARNET.MIN_TO) return null;
  return existsSync(photoFile(dir, day)) ? null : day;
}
// ligne de la photo, ou null si la fiche n'a pas ses statistiques (lecture incomplète : surtout pas des zéros, ils feraient de faux gains)
export function photoRow(r) {
  const p = parseData(r.data), s = p?.stats;
  if (!s || !Object.keys(s).length || !Number.isFinite(p.level)) return null;
  const prof = Object.fromEntries((p.professions ?? []).map(x => [x.id, x.skill]));
  return [r.key, r.region, r.rs ?? null, r.guild ?? null, r.fetched, Number(p.lastLogin) || null, p.level, JSON.stringify(prof), ...NAMES.map(n => COUNTERS[n](s) ?? 0)];
}
export function photoKeys(db, dir, day) {
  const keys = new Set();
  for (const r of db.prepare('SELECT key FROM keen').all()) keys.add(r.key);
  for (const r of db.prepare('SELECT key FROM seen WHERE at >= ?').all(day - CRAWL.SEEN_DAYS)) keys.add(r.key);
  for (const r of db.prepare('SELECT key FROM ov').all()) keys.add(r.key);
  const prev = photoDays(dir).filter(d => d >= CARNET.START && d < day).at(-1);
  if (prev) withPhoto(dir, prev, d => { for (const r of d.prepare('SELECT key FROM snap').all()) keys.add(r.key); });
  return keys;
}
function withPhoto(dir, day, fn) {
  const d = new DatabaseSync(photoFile(dir, day), { readOnly: true });
  try { return fn(d); } finally { d.close(); }
}
const yieldLoop = () => new Promise(r => setImmediate(r));

// prend la photo du jour ; → { day, n, asked, bare (sans statistiques), old (lues il y a plus de 2 jours), ms, worst } ou null si déjà prise
export async function takePhoto(db, dir, { day = dayOf(), pause = yieldLoop } = {}) {
  const file = photoFile(dir, day), tmp = file + '.tmp', t0 = performance.now();
  if (existsSync(file)) return null;
  let worst = 0;
  const timed = fn => { const a = performance.now(), r = fn(); worst = Math.max(worst, performance.now() - a); return r; };
  const keys = [...timed(() => photoKeys(db, dir, day))].sort();
  // clés → rowid par l'index (clés triées : pages voisines), puis fiches dans l'ordre du fichier : lecture presque suite, pas éparpillée
  const ids = [], find = db.prepare('SELECT rowid AS id FROM chars WHERE key = ?');
  for (let i = 0; i < keys.length; i += CARNET.BATCH * 4) {
    timed(() => { for (const k of keys.slice(i, i + CARNET.BATCH * 4)) { const r = find.get(k); if (r) ids.push(r.id); } });
    await pause();
  }
  ids.sort((a, b) => a - b);
  rmSync(tmp, { force: true });
  const out = new DatabaseSync(tmp);
  let n = 0, bare = 0, old = 0;
  try {
    out.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF');
    out.exec(`CREATE TABLE snap (key TEXT PRIMARY KEY, region TEXT NOT NULL, rs INTEGER, guild TEXT, fd INTEGER NOT NULL, ll INTEGER, level INTEGER NOT NULL,
      prof TEXT NOT NULL, ${NAMES.map(c => `${c} INTEGER NOT NULL`).join(', ')}) WITHOUT ROWID; CREATE TABLE info (k TEXT PRIMARY KEY, v TEXT); BEGIN`);
    const get = db.prepare('SELECT key, region, rs, guild, fetched, data FROM chars WHERE rowid = ? AND data IS NOT NULL AND fetched IS NOT NULL');
    const ins = out.prepare(`INSERT INTO snap (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})`);
    for (let i = 0; i < ids.length; i += CARNET.BATCH) {
      timed(() => { for (const id of ids.slice(i, i + CARNET.BATCH)) {
        const r = get.get(id); if (!r) continue;
        const row = photoRow(r); if (!row) { bare++; continue; }
        ins.run(...row); n++; if (day - r.fetched > 2) old++;
      } });
      await pause();
    }
    if (!n) throw new Error('aucune fiche : photo non écrite');
    const info = out.prepare('INSERT INTO info (k, v) VALUES (?, ?)');
    for (const [k, v] of Object.entries({ at: Date.now(), day, n })) info.run(k, String(v));
    out.exec('COMMIT');
    out.close();
    const fd = openSync(tmp, 'r+'); try { fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(tmp, file);
  } catch (err) { try { out.close(); } catch { /* déjà fermée */ } rmSync(tmp, { force: true }); throw err; }
  cleanPhotos(dir, day);
  return { day: isoDay(day), n, asked: keys.length, bare, old, ms: Math.round(performance.now() - t0), worst: Math.round(worst) };
}
// conditions Blizzard : rien de plus vieux que 30 jours
export function cleanPhotos(dir, today = dayOf()) {
  for (const d of photoDays(dir)) if (today - d > CRAWL.KEEP_DAYS) rmSync(photoFile(dir, d), { force: true });
}

// gains d'une ligne de photo à l'autre. Un compteur ne baisse jamais : une baisse (correction de Blizzard) compte 0.
// Métiers : métier par métier (en abandonner un n'efface pas les progrès des autres).
export function gains(a, b) {
  const g = { levels: Math.max(0, b.level - a.level), prof: 0 }, pa = JSON.parse(a.prof), pb = JSON.parse(b.prof);
  for (const [id, v] of Object.entries(pb)) g.prof += Math.max(0, v - (pa[id] ?? 0));
  for (const n of NAMES) g[n] = Math.max(0, b[n] - a[n]);
  return g;
}
// réglage des objectifs : gains entre deux photos, par ligue (niveau au départ) et par jour écoulé entre les deux lectures,
// pour ceux qui ont joué (reconnectés) ; → { ligue: { n, compteur: { zero (part sans aucun gain), p50, p75, p90 } } }
export function gainStats(dir, from, to) {
  const A = withPhoto(dir, from, d => new Map(d.prepare('SELECT * FROM snap').all().map(r => [r.key, r])));
  const rows = withPhoto(dir, to, d => d.prepare('SELECT * FROM snap').all()), by = {};
  for (const b of rows) {
    const a = A.get(b.key), days = a ? b.fd - a.fd : 0, l = a && league(a.level);
    if (!l || days < 1 || a.ll === b.ll) continue;
    const L = by[l] ??= { n: 0, v: {} }; L.n++;
    for (const [k, v] of Object.entries(gains(a, b))) (L.v[k] ??= []).push(v / days);
  }
  const q = (v, x) => Math.round(v[Math.min(v.length - 1, Math.floor(v.length * x))] * 100) / 100;
  return Object.fromEntries(Object.entries(by).map(([l, { n, v }]) => [l, { n, ...Object.fromEntries(Object.entries(v).map(([k, x]) => {
    x.sort((a, b) => a - b); return [k, { zero: Math.round(x.filter(y => !y).length / n * 100) / 100, p50: q(x, 0.5), p75: q(x, 0.75), p90: q(x, 0.9) }];
  })) }]));
}
