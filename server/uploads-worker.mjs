// Fil du regroupement (14/12) : lire, fusionner et écrire plusieurs Mo de JSON bloquerait les réponses du site. Démarré pour un seul
// regroupement puis arrêté (mémoire rendue). Base ouverte en lecture seule : c'est le serveur qui note ce qui est publié.
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { makeGithubFiles } from './github-files.mjs';
import { cleanKeys, pendingRows } from './upload-queue.mjs';
import { flushUploads } from './upload-flush.mjs';

const { file, repo, token, dataKey, base = 'https://api.github.com' } = workerData;
const gh = (path, init = {}) => fetch(`${base}/repos/${repo}${path}`, { signal: AbortSignal.timeout(60e3), ...init,
  headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'dropamine-api', ...(init.headers || {}) } });
const db = new DatabaseSync(file, { readOnly: true }); db.exec('PRAGMA busy_timeout = 5000');
try {
  const r = await flushUploads({ files: makeGithubFiles({ gh, dataKey: Buffer.from(dataKey) }), rows: () => pendingRows(db), clean: () => cleanKeys(db) });
  parentPort.postMessage({ ok: true, r });
} catch (err) { parentPort.postMessage({ ok: false, registry: !!err.registry, error: String(err.message).slice(0, 200) }); }
db.close();
