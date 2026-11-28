// Codex (ancienne page Stats) : données en plus de /hs/stats, toutes précalculées par le fil des statistiques
// (stats-worker.mjs), sans aucun appel Blizzard. /hs/codex rassemble tout en une seule réponse, servie depuis le cache.
// - niveaux 1 à 60, niveau par niveau, pour TOUS les personnages connus (lus ou non) : type de royaume de la fiche si
//   elle est lue, sinon celui de la guilde (colonne prs, « en attente d'armurerie »), sinon « inconnu » ;
// - personnages connus par type de royaume (mêmes sources) ;
// - médianes par classe (stats-lib.mjs, classMed) ; détenteurs de records avec leur avatar s'il est connu (stats-lib.mjs).
import { fromExtras } from './hs-stats.mjs';

export const MED_KEYS = ['level', 'total', 'defense', 'hk', 'killingBlows', 'kills', 'quests', 'dungeons', 'flights', 'deaths', 'bossKills', 'duelsWon'];
const valOf = (p, k) => (k === 'level' || k === 'total' || k === 'defense' ? p[k] : p.stats?.[k]) ?? 0;
const median = vs => { if (!vs.length) return null; vs.sort((a, b) => a - b); const m = vs.length >> 1; return vs.length % 2 ? vs[m] : (vs[m - 1] + vs[m]) / 2; };

// médianes par classe : tous niveaux (10+, comme le reste des stats) et niveau 60 seulement
export function classMedians(ps) {
  const acc = {};
  for (const p of ps) {
    const a = acc[p.classId ?? 0] ??= { all: Object.fromEntries(MED_KEYS.map(k => [k, []])), l60: Object.fromEntries(MED_KEYS.map(k => [k, []])), n: 0, n60: 0 };
    a.n++; for (const k of MED_KEYS) a.all[k].push(valOf(p, k));
    if (p.level >= 60) { a.n60++; for (const k of MED_KEYS) a.l60[k].push(valOf(p, k)); }
  }
  return Object.fromEntries(Object.entries(acc).map(([c, a]) => [c, {
    n: a.n, med: Object.fromEntries(MED_KEYS.map(k => [k, median(a.all[k])])),
    n60: a.n60, med60: a.n60 ? Object.fromEntries(MED_KEYS.map(k => [k, median(a.l60[k])])) : null,
  }]));
}

// niveaux 1 à 60 (index = niveau, la case 0 reste à 0) par type de royaume, et « inconnu » ; plus les comptes par type
export function levelCounts(db, players, region) {
  const arr = () => Array(61).fill(0), byRs = {}, unknown = arr(), read = {};
  const put = (rs, lv, n = 1) => { if (!(lv >= 1 && lv <= 60)) return; (rs == null ? unknown : (byRs[rs] ??= arr()))[lv] += n; };
  for (const p of players) if ((p.region || 'eu') === region) { put(p.rulesetId ?? null, p.level); if (p.rulesetId != null) read[p.rulesetId] = (read[p.rulesetId] ?? 0) + 1; }
  // personnages pas encore lus : type venu de la guilde (prs) s'il existe ; la colonne manque sur une base très ancienne
  let rows;
  try { rows = db.prepare('SELECT level, prs, COUNT(*) AS n FROM chars WHERE region = ? AND data IS NULL AND gone = 0 GROUP BY level, prs').all(region); }
  catch { rows = db.prepare('SELECT level, NULL AS prs, COUNT(*) AS n FROM chars WHERE region = ? AND data IS NULL AND gone = 0 GROUP BY level').all(region); }
  for (const r of rows) put(r.prs, r.level, r.n);
  const sum = a => a.reduce((s, v) => s + v, 0);
  const known = { total: 0, unknown: sum(unknown), byRs: {} };
  for (const [rs, a] of Object.entries(byRs)) known.byRs[rs] = { n: sum(a), read: read[rs] ?? 0 };
  known.total = known.unknown + Object.values(known.byRs).reduce((s, x) => s + x.n, 0);
  return { levels: { byRs, unknown }, known };
}

// avatars des inscrits (table ov, publiée chaque jour par la mise à jour du site) pour les fiches qui n'en ont pas :
// l'armurerie ne donne les médias que des personnages actifs ; les inscrits ont souvent le leur
export function addOverlayAvatars(db, players) {
  let rows; try { rows = db.prepare("SELECT key, json_extract(data, '$.avatar') AS a FROM ov WHERE json_extract(data, '$.avatar') IS NOT NULL").all(); } catch { return 0; }
  const av = new Map(rows.map(r => [r.key, r.a])); let n = 0;
  for (const p of players) if (!p.avatar && av.has(p.key)) { p.avatar = av.get(p.key); n++; }
  return n;
}

// réponse de /hs/codex pour une région et un type (jamais mélangés) ; null tant que le premier calcul n'est pas fini
export function codexOf(cache, region, rs) {
  if (!cache) return null;
  const x = cache.x, c = cache.codex?.[region];
  if (rs == null) rs = x?.def?.[region] ?? +Object.entries(c?.known?.byRs ?? {}).sort((a, b) => b[1].n - a[1].n)[0]?.[0] ?? null;
  if (rs == null) return null;
  const stats = cache.by?.[region + '/' + rs] ?? { rs, n: 0, empty: true };
  const ex = fn => (x ? fromExtras(x, fn, { region, rs }) ?? null : null);
  return {
    region, rs, at: new Date(cache.at).toISOString(),
    stats,
    levels: c ? (c.levels.byRs[rs] ?? Array(61).fill(0)) : null,
    levelsUnknown: c ? c.levels.unknown : null,
    known: c ? c.known : null,
    wall: ex('wall'), week: ex('weekSkill'), quantiles: ex('quantiles'), compare: ex('compare'),
  };
}
