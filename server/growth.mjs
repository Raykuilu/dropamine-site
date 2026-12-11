// Alertes de croissance (/hs/status growth), sans import : lu par le fil principal.
// 11/12 (CHEF) : alertes de croissance de l'export, d'après le dernier export:prof
export const GROWTH = { EXPORT_RAW: 450e6, V8_MAX: 536870888, EXPORT_MS: 15 * 60e3 };
export function growthAlerts(phases) {
  const p = phases?.at?.(-1), out = [];
  if (!p) return out;
  if (p.raw >= GROWTH.EXPORT_RAW) out.push({ k: 'export.raw', v: p.raw, max: GROWTH.V8_MAX, msg: `export décompressé ${Math.round(p.raw / 1e6)} Mo (alerte à ${GROWTH.EXPORT_RAW / 1e6} Mo, plafond V8 ${Math.round(GROWTH.V8_MAX / 1e6)} M caractères)` });
  if (p.ms >= GROWTH.EXPORT_MS) out.push({ k: 'export.ms', v: p.ms, max: GROWTH.EXPORT_MS, msg: `export en ${Math.round(p.ms / 60e3)} min (alerte à ${GROWTH.EXPORT_MS / 60e3} min)` });
  return out;
}
