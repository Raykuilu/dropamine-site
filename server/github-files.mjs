// Fichiers de données gardés sur GitHub (14/12 : sorti de server.mjs, commun au serveur et au fil de regroupement uploads-worker.mjs).
import { openRegistry, openSecret, sealRegistry, sealSecret } from './lib.mjs';

export function makeGithubFiles({ gh, dataKey, sleep = ms => new Promise(ok => setTimeout(ok, ms)) }) {
  function openStored(path, data) {
    if (path === 'data/registry.json') return openRegistry(dataKey, data);
    if (path === 'data/runs.json' && data?.enc) { const t = openSecret(dataKey, data.enc); return t ? JSON.parse(t) : { runs: [] }; }
    return data;
  }
  function sealStored(path, data) {
    if (path === 'data/registry.json') return sealRegistry(dataKey, data);
    if (path === 'data/runs.json') return { _comment: 'Sauvegarde chiffrée des sorties : seul api.dropamine.app peut la lire.', enc: sealSecret(dataKey, JSON.stringify(data)) };
    return data;
  }
  async function readFile(path, fallback) {
    const res = await gh(`/contents/${path}?ref=main`);
    if (res.status === 404 && fallback !== undefined) return { data: fallback, sha: undefined };
    if (!res.ok) throw new Error(`lecture de ${path} (${res.status})`);
    const j = await res.json();
    let text;
    if (j.content) text = Buffer.from(j.content, 'base64').toString('utf8');
    else {   // 14/12 : au-delà de 1 Mo, GitHub ne donne que l'empreinte (contenu vide) : on lit le contenu par elle, donc bien la même version
      const b = await gh(`/git/blobs/${j.sha}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
      if (!b.ok) throw new Error(`lecture de ${path} (${b.status})`);
      text = await b.text();
    }
    return { data: openStored(path, JSON.parse(text)), sha: j.sha };
  }
  async function writeFile(path, data, sha, message) {
    const res = await gh(`/contents/${path}`, { method: 'PUT', body: JSON.stringify({
      message, sha, branch: 'main',
      content: Buffer.from(JSON.stringify(sealStored(path, data), null, 2) + '\n').toString('base64'),
      committer: { name: 'dropamine-api', email: '41898282+github-actions[bot]@users.noreply.github.com' },
    }) });
    // 409 / 422 : quelqu'un a écrit entre-temps (ou la branche n'est pas encore à jour juste après un commit) ;
    // 5xx : incident passager chez GitHub. Dans ces cas on relit et on recommence.
    if (res.status === 409 || res.status === 422 || res.status >= 500) {
      console.warn(new Date().toISOString(), `écriture de ${path} : ${res.status}, nouvel essai`);
      return false;
    }
    if (!res.ok) throw new Error(`écriture de ${path} (${res.status})`);
    return true;
  }
  // lecture → modification → écriture, recommencée si quelqu'un a écrit entre-temps
  async function updateFile(path, fallback, fn, message) {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt) await sleep(800 * attempt);   // 0,8 s, 1,6 s, 2,4 s, 3,2 s
      let got;
      try { got = await readFile(path, fallback); } catch (err) { if (attempt === 4) throw err; continue; }   // lecture ratée : on réessaie aussi
      const { data, sha } = got;
      const r = fn(data);
      if (!r.changed) return r;
      if (await writeFile(path, r.registry, sha, message)) return r;
    }
    throw new Error(`${path} occupé, réessaie dans un instant`);
  }
  return { readFile, writeFile, updateFile };
}
