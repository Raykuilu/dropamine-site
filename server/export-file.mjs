// 15/12 (mémoire : l'export coûtait ≈ +650 Mo de rss, dont ≈ 100 Mo gardés dans le fil des statistiques et autant dans le fil principal) :
// all.gz écrit en flux. build(sink) appelle sink(buffer) pour chaque membre gzip et rend le nombre d'octets écrits ; tout va dans
// <file>.part, renommé en <file> à la fin. En erreur ou vide : .part supprimé, l'ancien fichier reste.
import { openSync, writeSync, closeSync, unlinkSync, renameSync } from 'node:fs';
export function writeExportFile(file, build) {
  const part = file + '.part', fd = openSync(part, 'w'); let bytes = 0, ok = false;
  try { bytes = build(b => { let o = 0; while (o < b.length) o += writeSync(fd, b, o, b.length - o); }); ok = true; }
  finally { closeSync(fd); if (!ok || !bytes) { try { unlinkSync(part); } catch { /* déjà absent */ } } }
  if (!bytes) throw new Error('export vide');
  renameSync(part, file); return bytes;
}
