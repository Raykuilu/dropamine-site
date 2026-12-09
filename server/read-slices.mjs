// 08/12 (CHEF, étape b) : lectures longues du fil des statistiques découpées en tranches courtes. Une requête qui lit des millions
// de lignes garde une vue de la base pendant toute sa durée (minutes à froid en prod) : aucune recopie du WAL ne passe pendant ce temps,
// puis le fil du relevé recopie l'arriéré d'un coup (gels de 16 à 42 s). Ici chaque tranche est une requête à part (quelques dixièmes
// de seconde) ; les résultats partiels sont fusionnés en JS, rendus dans l'ordre exact de SQLite (mêmes résultats qu'avant).
export let READ_SPAN = 50000;   // lignes de chars par tranche (plage de rowid)
export const setReadSpan = n => { READ_SPAN = n; };

// plages [lo, hi[ de rowid couvrant la table (rowid croissant : lecture du fichier dans l'ordre)
export function* rowidRanges(db, table = 'chars', span = READ_SPAN) {
  const r = db.prepare(`SELECT MIN(rowid) AS a, MAX(rowid) AS b FROM ${table}`).get();
  if (r?.a == null) return;
  for (let lo = r.a; lo <= r.b; lo += span) yield [lo, lo + span];
}
// ordre de SQLite (collation BINARY) : NULL < nombres < texte (octets UTF-8) < blob
const rank = v => (v == null ? 0 : typeof v === 'number' || typeof v === 'bigint' ? 1 : typeof v === 'string' ? 2 : 3);
export function cmpSql(a, b) {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 1) return a < b ? -1 : a > b ? 1 : 0;
  if (ra === 2) return a === b ? 0 : Buffer.compare(Buffer.from(a), Buffer.from(b));
  if (ra === 3) return Buffer.compare(a, b);
  return 0;
}
export const maxSql = (a, b) => (a == null ? b : b == null ? a : cmpSql(a, b) >= 0 ? a : b);

// GROUP BY découpé : sql contient {R} (remplacé par « rowid >= ? AND rowid < ? », ses deux valeurs passent avant args) ;
// group : colonnes regroupées (dans l'ordre du GROUP BY) ; sum : comptes à additionner ; max : MAX() à fusionner.
// Lignes rendues triées comme le GROUP BY de SQLite.
export function groupSliced(db, sql, args, { group, sum = [], max = [], table = 'chars', span = READ_SPAN }) {
  const st = db.prepare(sql.replace('{R}', 'rowid >= ? AND rowid < ?')), m = new Map();
  for (const [lo, hi] of rowidRanges(db, table, span)) {
    for (const r of st.all(lo, hi, ...args)) {
      const k = JSON.stringify(group.map(g => r[g])), o = m.get(k);
      if (!o) { m.set(k, { ...r }); continue; }
      for (const s of sum) o[s] += r[s];
      for (const x of max) o[x] = maxSql(o[x], r[x]);
    }
  }
  return [...m.values()].sort((a, b) => { for (const g of group) { const c = cmpSql(a[g], b[g]); if (c) return c; } return 0; });
}
// lignes d'une requête découpée (sans regroupement), tranche après tranche, dans l'ordre des rowid
export function* rowsSliced(db, sql, args = [], { table = 'chars', span = READ_SPAN } = {}) {
  const st = db.prepare(sql.replace('{R}', 'rowid >= ? AND rowid < ?'));
  for (const [lo, hi] of rowidRanges(db, table, span)) yield* st.all(lo, hi, ...args);
}
