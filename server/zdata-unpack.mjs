// Retour arrière des fiches compressées (03/12) : remet en texte JSON toutes les fiches de chars.data et ov.data écrites
// compressées (zdata.mjs, réglage dataZ = 1), pour pouvoir ensuite revenir à un code antérieur à zdata.mjs.
// Procédure complète : allegement-serveur/zlib-retour-arriere.md (notes du projet).
//
// - À lancer avec CE code (celui qui sait lire les fiches compressées), réglage dataZ déjà remis à 0 (sinon le relevé
//   recompresse ce qu'il relit pendant ce temps).
// - Par lots courts (une transaction par lot, busy_timeout), avec une pause entre deux lots : le relevé peut tourner en même
//   temps, il passe entre deux lots. Reprend où il en est si on l'arrête (il ne cherche que les BLOB qui restent).
// - Chaque fiche est vérifiée avant écriture : texte décompressé = JSON valide ; la ligne n'est réécrite que si elle n'a pas
//   changé depuis la lecture (même BLOB), sinon elle est laissée au lot suivant.
//
//   node server/zdata-unpack.mjs <crawl.db> [--check] [--batch=200] [--pause=200]
//     --check : compte seulement (BLOB restants dans chars et ov), n'écrit rien
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { unpackData } from './zdata.mjs';

export function countPacked(db) {
  const n = t => db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE typeof(data) = 'blob'`).get().n;
  return { chars: n('chars'), ov: n('ov') };
}
// remet en texte les BLOB d'une table, par lots ; onBatch(info) après chaque lot ; renvoie { done, skipped, worstMs }
export async function unpackTable(db, table, { batch = 200, pause = 200, onBatch = () => {}, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const pick = db.prepare(`SELECT rowid AS id, data FROM ${table} WHERE rowid > ? AND typeof(data) = 'blob' ORDER BY rowid LIMIT ?`);
  const put = db.prepare(`UPDATE ${table} SET data = ? WHERE rowid = ? AND data = ?`);
  let last = -1, done = 0, skipped = 0, worstMs = 0;
  for (let rows = pick.all(last, batch); rows.length; rows = pick.all(last, batch)) {
    const texts = rows.map(r => { const t = unpackData(r.data); JSON.parse(t); return t; });   // tout le lot vérifié avant d'écrire
    const a = performance.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      rows.forEach((r, i) => { if (put.run(texts[i], r.id, r.data).changes) done++; else skipped++; });
      db.exec('COMMIT');
    } catch (err) { db.exec('ROLLBACK'); throw err; }
    worstMs = Math.max(worstMs, performance.now() - a); last = rows[rows.length - 1].id;
    onBatch({ table, done, skipped, last });
    if (pause > 0) await sleep(pause);
  }
  return { done, skipped, worstMs: Math.round(worstMs) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), file = args.find(a => !a.startsWith('--'));
  const opt = k => { const a = args.find(x => x.startsWith(`--${k}=`)); return a ? Number(a.split('=')[1]) : undefined; };
  if (!file) { console.error('usage : node server/zdata-unpack.mjs <crawl.db> [--check] [--batch=200] [--pause=200]'); process.exit(1); }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 5000');
  console.log('fiches compressées restantes :', JSON.stringify(countPacked(db)));
  if (!args.includes('--check')) {
    for (const t of ['ov', 'chars']) {
      let shown = 0;
      const r = await unpackTable(db, t, { batch: opt('batch') ?? 200, pause: opt('pause') ?? 200,
        onBatch: i => { if (i.done - shown >= 10000) { shown = i.done; console.log(`${t} : ${i.done} remises en texte`); } } });
      console.log(`${t} : ${r.done} remises en texte, ${r.skipped} changées entre-temps (relancer), lot le plus long ${r.worstMs} ms`);
    }
    const left = countPacked(db);
    console.log('restantes :', JSON.stringify(left), left.chars + left.ov === 0 ? '→ retour au code ancien possible' : '→ relancer le script');
  }
  db.close();
}
