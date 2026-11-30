// Réglages de l'admin (30/11, décision du user) : gardés sur le serveur (.state/settings.json), plus de commit GitHub
// à chaque enregistrement (chaque commit lançait un run « Update hiscores and deploy »).
// - Lecture : le fichier local fait foi. Absent (premier démarrage) : une seule lecture de data/settings.json sur GitHub
//   (bootstrap), recopiée sur le disque. GitHub injoignable : erreur, rien n'est écrit (on ne remplace jamais par du vide).
// - Écriture : une à la fois (file), fichier temporaire puis renommage. fn(copie) → { changed, registry } (comme updateFile).
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const SETTINGS_PATH = 'data/settings.json';

export function makeSettingsStore(file, { bootstrap = async () => ({}) } = {}) {
  let cache = null, loading = null, queue = Promise.resolve();
  const copy = o => JSON.parse(JSON.stringify(o));
  const persist = data => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file + '.tmp', JSON.stringify(data, null, 2) + '\n'); renameSync(file + '.tmp', file); };
  async function load() {
    if (cache) return cache;
    try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j && typeof j === 'object' && !Array.isArray(j)) return (cache = j); } catch { /* pas encore sur le disque */ }
    loading ??= (async () => {
      try {
        const g = await bootstrap();
        const data = g && typeof g === 'object' && !Array.isArray(g) ? g : {};
        persist(data); cache = data; return data;
      } finally { loading = null; }
    })();
    return loading;
  }
  return {
    get: async () => copy(await load()),
    update(fn) {
      const run = queue.then(async () => {
        const r = fn(copy(await load()));
        if (r?.changed && r.registry && typeof r.registry === 'object') { persist(r.registry); cache = copy(r.registry); }
        return r;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}
