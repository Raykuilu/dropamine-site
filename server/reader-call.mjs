// 03/12 (12:07-12:18, file saturée après le redémarrage) : un appel au fil de lecture dont l'appelant a déjà abandonné (until dépassé,
// 30 s) n'est plus exécuté. Avant, il tournait quand même et retardait toute la file (boule de neige : 503 sur les pages de guilde et /w/)
// 15/12 : ms = durée de la lecture (journal des lectures longues, /hs/status)
export function handleCall(m, reads, post, now = Date.now) {
  if (m?.type !== 'call') return;
  if (m.until && now() > m.until) { post({ type: 'res', id: m.id, err: 'expiré' }); return; }
  // 10/12 : une lecture peut rendre une promesse (travail par tranches qui rend la main aux autres lectures) : réponse à sa fin
  const t0 = now(), ms = () => now() - t0;
  try {
    const r = reads[m.fn](...(m.args ?? []));
    if (r && typeof r.then === 'function') r.then(v => post({ type: 'res', id: m.id, r: v, ms: ms() }), err => post({ type: 'res', id: m.id, err: err?.message ?? String(err), ms: ms() }));
    else post({ type: 'res', id: m.id, r, ms: ms() });
  }
  catch (err) { post({ type: 'res', id: m.id, err: err.message, ms: ms() }); }
}
