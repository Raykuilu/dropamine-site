// 03/12 (12:07-12:18, file saturée après le redémarrage) : un appel au fil de lecture dont l'appelant a déjà abandonné (until dépassé,
// 30 s) n'est plus exécuté. Avant, il tournait quand même et retardait toute la file (boule de neige : 503 sur les pages de guilde et /w/)
export function handleCall(m, reads, post, now = Date.now) {
  if (m?.type !== 'call') return;
  if (m.until && now() > m.until) { post({ type: 'res', id: m.id, err: 'expiré' }); return; }
  try { post({ type: 'res', id: m.id, r: reads[m.fn](...(m.args ?? [])) }); }
  catch (err) { post({ type: 'res', id: m.id, err: err.message }); }
}
