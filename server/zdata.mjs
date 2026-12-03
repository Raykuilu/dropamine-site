// Fiches compressées (03/12, allègement du serveur) : chars.data et ov.data passent TOUJOURS par ce module, en lecture comme en écriture.
// Deux formats lus côte à côte, pour une migration progressive (aucune réécriture d'ensemble) :
// - texte JSON (avant) ;
// - BLOB : octet de tête = version, puis deflate brut avec le dictionnaire de cette version (v1 : zdict-v1.txt, figé pour toujours ;
//   fiche moyenne ≈ 1 250 → 220 octets, mesuré sur 21 700 fiches réelles).
// Écriture compressée seulement si le réglage dataZ vaut 1 (data/settings.json, 0 par défaut) : chaque fiche relue par le relevé est
// alors réécrite compressée, les autres restent en texte jusqu'à leur prochaine lecture. Retour arrière : dataZ = 0 (les fiches
// compressées restent lisibles par ce module). SQL : unz(data) rend le texte JSON (json_extract(unz(data), '$.x')), enregistrée par withUnz.
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const DICTS = { 1: readFileSync(new URL('./zdict-v1.txt', import.meta.url)) };
const WRITE_VERSION = 1;
let WRITE = process.env.DATA_Z === '1';   // DATA_Z=1 : forcé (tests : toute la suite tourne aussi avec les fiches compressées)
export const setDataZ = on => { WRITE = process.env.DATA_Z === '1' || !!on; };
export const dataZOn = () => WRITE;

// texte JSON → BLOB versionné
export function pack(json) {
  const z = deflateRawSync(json, { level: 6, dictionary: DICTS[WRITE_VERSION] }), out = Buffer.allocUnsafe(z.length + 1);
  out[0] = WRITE_VERSION; z.copy(out, 1); return out;
}
// valeur à écrire dans la colonne data : texte JSON (objet sérialisé ici, ou texte déjà prêt), compressée si dataZ
export const packData = v => { const json = typeof v === 'string' ? v : JSON.stringify(v); return WRITE ? pack(json) : json; };
// valeur lue (texte, BLOB ou null) → texte JSON
export function unpackData(v) {
  if (v == null || typeof v === 'string') return v;
  const dict = DICTS[v[0]];
  if (!dict) throw new Error(`fiche compressée de version inconnue (${v[0]})`);
  return inflateRawSync(v.subarray(1), { dictionary: dict }).toString('utf8');
}
export const parseData = v => (v == null ? v : JSON.parse(unpackData(v)));
// connexion SQLite : unz(data) pour les requêtes qui lisent dans le JSON (json_extract)
export function withUnz(db) { db.function('unz', { deterministic: true }, v => unpackData(v) ?? null); return db; }
