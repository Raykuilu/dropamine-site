// Réponse /hs/dps2 simulée au format E14 (mesure p80 + courbe des percentiles), pour check-layout --fakecurve (17/12) :
// part de la réponse réelle (spés, boss, indices), y ajoute method.pcts / refCurve, curve + box + parses sur chaque ligne et par boss,
// une spé dont les extrémités (P5, P95) ne sont pas mesurées et une spé insuffisante. Chiffres inventés, aucun nom de joueur.
export const PCTS = Array.from({ length: 21 }, (_, i) => i * 5);
const shape = p => (0.42 + 0.58 * Math.pow(p / 100, 1.25)) * (1 + 0.28 * Math.pow(p / 100, 6));
const curveOf = p80 => { const k = p80 / shape(80); return PCTS.map(p => Math.round(k * shape(p))); };
export function fakeCurve(j) {
  if (!j || typeof j !== 'object' || !j.lists) return j;
  j.method = { ...(j.method ?? {}), measure: 'p80', pct: 80, window: 14, pcts: PCTS, refCurve: {} };
  let n = 0;
  for (const sc of Object.keys(j.lists)) {
    const R = j.lists[sc]?.dps ?? [], ok = R.filter(r => Number.isFinite(+(r.val?.p80 ?? r.val?.r100)));
    const base = r => +(r.val?.p80 ?? (r.val?.r100 ?? 0) * 0.62);
    for (const r of R) { n++; r.parses = 400 + n * 53; r.cov = 5; r.low = false;
      if (!Number.isFinite(base(r)) || base(r) <= 0) { r.curve = PCTS.map(() => null); r.box = null; r.insufficient = true; continue; }
      r.curve = curveOf(base(r)); r.box = { p5: r.curve[1], p25: r.curve[5], p50: r.curve[10], p75: r.curve[15], p95: r.curve[19], mean: Math.round(r.curve.reduce((a, b) => a + b, 0) / 21), best: r.curve[20] + 30 };
      for (const b of Object.values(r.perBoss ?? {})) { const v = +(b.p80 ?? b.r100 * 0.62); if (Number.isFinite(v) && v > 0) { b.curve = curveOf(v); b.best = b.curve[20] + 20; b.parses = 30 + n; } }
      if (n === 4) { r.curve[1] = null; r.curve[19] = null; r.box = null; }   // spé peu jouée : extrémités non mesurées → « données insuffisantes », pas de boîte
    }
    j.method.refCurve[sc] = PCTS.map((_, i) => { const v = ok.map(r => r.curve?.[i]).filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; });
  }
  return j;
}
