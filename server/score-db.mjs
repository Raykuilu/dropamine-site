// 03/12 (option 6, feu vert du CHEF ; « calcul à part puis échange » validé par le user) : le Score global n'est plus écrit dans
// sk (crawl.db) mais dans un petit fichier SQLite à part, refait d'un bloc par le fil des statistiques :
//   .state/score-<horodatage>.db  (tables sk et scp, mêmes colonnes et mêmes index que dans crawl.db, Score seulement)
//   .state/score.json             (pointeur : { file, at, n }, écrit après le fichier, par renommage)
// Le fichier est écrit sous un nom provisoire (.tmp), fermé, mis sur disque, renommé, puis seulement le pointeur change :
// aucune lecture ne voit un fichier à moitié écrit. Chaque connexion (relevé, fil de lecture, fil des statistiques) l'ouvre en
// plus de crawl.db (ATTACH … AS sc) et relit le pointeur au plus toutes les 2 s : après un échange, elle détache l'ancien
// fichier et attache le nouveau. Pointeur absent, fichier illisible ou connexion en mémoire : le Score se lit dans sk, comme
// avant (retour arrière : supprimer score.json, ou réglage scoreDb = 0).
// Plus aucune écriture de Score dans le WAL de crawl.db (≈ 2 Go par passage, mesuré le 03/12) : les autres lectures du site
// ne sont plus ralenties pendant le recalcul.
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { openSync, fsyncSync, closeSync, renameSync, rmSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';

export const SCORE_PTR = 'score.json';
const NAME_RE = /^score-(\d+)\.db$/;
const AT_NONE = 999999;   // = hs-index.mjs AT_NONE (date d'arrivée inconnue ; le Score n'en a jamais)
const fsyncFile = f => { const fd = openSync(f, 'r+'); try { fsyncSync(fd); } finally { closeSync(fd); } };

// écrit le fichier puis le pointeur ; garde le fichier précédent (encore ouvert par des lecteurs pendant au plus quelques
// secondes), retire les plus anciens et les restes d'écritures interrompues. → { file, n, ms }
export function buildScoreDb(dir, { rows, parts }, { now = Date.now } = {}) {
  const t0 = performance.now(), at = now();
  let name = `score-${at}.db`;
  for (let i = 1; existsQuiet(join(dir, name)); i++) name = `score-${at + i}.db`;
  const file = join(dir, name), tmp = file + '.tmp';
  rmSync(tmp, { force: true });
  const d = new DatabaseSync(tmp);
  try {
    d.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -16384');
    d.exec(`CREATE TABLE sk (region TEXT NOT NULL, rs INTEGER NOT NULL, skill TEXT NOT NULL, v REAL NOT NULL, key TEXT NOT NULL,
        cls INTEGER, fac TEXT, g1 REAL, g7 REAL, at INTEGER NOT NULL DEFAULT ${AT_NONE}, pre INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (region, rs, skill, v DESC, key)) WITHOUT ROWID;
      CREATE TABLE scp (key TEXT PRIMARY KEY, c TEXT NOT NULL);
      CREATE TABLE info (k TEXT PRIMARY KEY, v TEXT);`);
    // dans l'ordre de la clé primaire : pages remplies l'une après l'autre (fichier compact, écriture rapide)
    const sorted = rows.slice().sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1] || b[2] - a[2] || (a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0)));
    const ins = d.prepare("INSERT OR REPLACE INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES (?, ?, 'score', ?, ?, ?, ?, 0, 0)");
    const ip = d.prepare('INSERT OR REPLACE INTO scp (key, c) VALUES (?, ?)');
    d.exec('BEGIN');
    for (const r of sorted) ins.run(r[0], r[1], r[2], r[3], r[4] ?? null, r[5] ?? null);
    for (const [k, c] of [...parts].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) ip.run(k, c);
    d.prepare("INSERT INTO info (k, v) VALUES ('at', ?), ('n', ?)").run(String(at), String(rows.length));
    d.exec('COMMIT');
    d.exec(`CREATE INDEX sk_key ON sk (key);
      CREATE INDEX sk_cls ON sk (region, rs, skill, cls, v DESC, key);
      CREATE INDEX sk_rank ON sk (region, rs, skill, v DESC, at, key);`);
    const n = d.prepare('SELECT COUNT(*) AS n FROM sk').get().n;
    if (n !== new Set(rows.map(r => r[3])).size) throw new Error(`fichier du Score incomplet (${n} lignes pour ${rows.length})`);
  } catch (err) { try { d.close(); } catch { /* déjà fermée */ } rmSync(tmp, { force: true }); throw err; }
  d.close();
  fsyncFile(tmp);
  renameSync(tmp, file);
  writePointer(dir, { file: name, at, n: rows.length });
  cleanup(dir, name);
  return { file: name, n: rows.length, ms: Math.round(performance.now() - t0) };
}
function existsQuiet(f) { try { statSync(f); return true; } catch { return false; } }
function writePointer(dir, p) {
  const f = join(dir, SCORE_PTR), tmp = f + '.tmp';
  writeFileSync(tmp, JSON.stringify(p)); fsyncFile(tmp); renameSync(tmp, f);
}
export function readPointer(dir) {
  try { const p = JSON.parse(readFileSync(join(dir, SCORE_PTR), 'utf8')); return p && NAME_RE.test(p.file) ? p : null; } catch { return null; }
}
// retour au Score dans sk : les connexions détachent le fichier à leur prochaine vérification (≤ 2 s)
export function dropScorePointer(dir) { rmSync(join(dir, SCORE_PTR), { force: true }); }
// garde le fichier courant et le précédent ; un fichier encore ouvert ailleurs (Windows) sera retiré à l'échange suivant
function cleanup(dir, keep) {
  let names = [];
  try { names = readdirSync(dir); } catch { return; }
  const olds = names.filter(n => NAME_RE.test(n) && n !== keep).sort((a, b) => Number(b.match(NAME_RE)[1]) - Number(a.match(NAME_RE)[1]));
  for (const n of olds.slice(1)) { try { rmSync(join(dir, n), { force: true }); } catch { /* encore ouvert */ } }
  for (const n of names) if (/^score-\d+\.db\.tmp$/.test(n) && n !== keep + '.tmp') { try { rmSync(join(dir, n), { force: true }); } catch { /* encore ouvert */ } }
}

// ---------------------------------------------------------------------------------------------- lecture
const CONN = new WeakMap();   // connexion → { dir, file (attaché ou null), checked }
export const SCORE_CHECK_MS = 2000;
// vérifie le pointeur (au plus toutes les SCORE_CHECK_MS) et attache / détache ; jamais pendant une transaction ouverte
export function syncScoreDb(db, { force = false, now = Date.now } = {}) {
  let s = CONN.get(db);
  if (!s) {
    let loc = null; try { loc = db.location(); } catch { /* fermée */ }
    CONN.set(db, s = { dir: loc ? dirname(loc) : null, file: null, checked: 0 });
  }
  if (!s.dir) return null;
  const t = now();
  if (!force && t - s.checked < SCORE_CHECK_MS) return s.file;
  if (db.isTransaction) return s.file;
  s.checked = t;
  const want = readPointer(s.dir)?.file ?? null;
  if (want === s.file) return s.file;
  if (s.file) { try { db.exec('DETACH DATABASE sc'); s.file = null; } catch { return s.file; } }   // requête encore ouverte : plus tard
  if (want) {
    try {
      db.prepare('ATTACH DATABASE ? AS sc').run(join(s.dir, want));
      db.prepare("SELECT 1 FROM sc.sk WHERE region = '' LIMIT 1").get(); db.prepare("SELECT 1 FROM sc.scp WHERE key = '' LIMIT 1").get();
      s.file = want;
    } catch (err) {
      try { db.exec('DETACH DATABASE sc'); } catch { /* pas attaché */ }
      if (!s.warned) { s.warned = true; console.warn(`Score : ${want} illisible (${err.message}), lu dans sk`); }
    }
  }
  return s.file;
}
// table à lire pour une compétence : sc.sk pour le Score quand le fichier est attaché, sinon sk
export const skFor = (db, skill) => (skill === 'score' && syncScoreDb(db) ? 'sc.sk' : 'sk');
export const scpFor = db => (syncScoreDb(db) ? 'sc.scp' : 'scp');
// liste de compétences lue dans sk : le Score y est (re)mis selon la source réelle (fichier ou sk)
export function withScore(db, skills, has) {
  if (!syncScoreDb(db)) return skills;
  const out = skills.filter(s => s !== 'score');
  if (has()) out.push('score');
  return out;
}
export const scoreSource = db => syncScoreDb(db) ?? 'sk';
