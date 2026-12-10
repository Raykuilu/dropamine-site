// 03/12 (12:07-12:18, file saturée après le redémarrage) : un appel au fil de lecture dont l'appelant a déjà abandonné (until dépassé,
// 30 s) n'est plus exécuté. Avant, il tournait quand même et retardait toute la file (boule de neige : 503 sur les pages de guilde et /w/)
export function handleCall(m, reads, post, now = Date.now) {
  if (m?.type !== 'call') return;
  if (m.until && now() > m.until) { post({ type: 'res', id: m.id, err: 'expiré' }); return; }
  // 10/12 : une lecture peut rendre une promesse (travail par tranches qui rend la main aux autres lectures) : réponse à sa fin
  try {
    const r = reads[m.fn](...(m.args ?? []));
    if (r && typeof r.then === 'function') r.then(v => post({ type: 'res', id: m.id, r: v }), err => post({ type: 'res', id: m.id, err: err?.message ?? String(err) }));
    else post({ type: 'res', id: m.id, r });
  }
  catch (err) { post({ type: 'res', id: m.id, err: err.message }); }
}
