// IndexNow (Bing, Yandex…) : après la publication du jour, signale les pages Wrapped changées depuis la veille (03/12, mission SEO).
// Lit le plan du site publié (sitemap.xml → sitemap-N.xml), garde les adresses /wrapped/ dont lastmod >= hier, 10 000 au plus.
// La clé est publique par nature : site/<clé>.txt. Une erreur ici ne bloque jamais la publication.
export const HOST = 'dropamine.app', KEY = 'a7dd99ed087d66c2b18ee2b60b0206c9', MAX = 10000;

export function pickUrls(xmls, since) {
  const out = [];
  for (const x of xmls) for (const m of x.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g))
    if (m[1].includes('/wrapped/') && m[2] >= since) out.push(m[1].replace(/&amp;/g, '&'));
  return out.slice(0, MAX);
}

export async function main({ fetchImpl = fetch, now = Date.now() } = {}) {
  const since = new Date(now - 864e5).toISOString().slice(0, 10);
  const index = await fetchImpl(`https://${HOST}/sitemap.xml?nc=${now}`).then(r => r.text());
  const files = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const xmls = await Promise.all(files.map(f => fetchImpl(`${f}?nc=${now}`).then(r => (r.ok ? r.text() : '')).catch(() => '')));
  const urlList = pickUrls(xmls, since);
  if (!urlList.length) { console.log('IndexNow : aucune page Wrapped changée'); return 0; }
  const r = await fetchImpl('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }) });
  console.log(`IndexNow : ${urlList.length} adresse(s) signalée(s), réponse ${r.status}`);
  return urlList.length;
}

if (process.argv[1]?.endsWith('indexnow.mjs')) main().catch(e => console.warn('IndexNow :', e.message));
