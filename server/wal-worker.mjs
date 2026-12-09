// 08/12 (chantier « écritures du relevé », go du user) : recopie du WAL dans la base (checkpoint PASSIVE) toutes les EVERY ms, dans
// un fil à part lancé par le fil du relevé (startWalWorker, crawl.mjs). Avant, c'est le fil du relevé qui la faisait lui-même dès que
// le WAL dépassait 10 000 pages (≈ toutes les 10 à 80 s selon le débit) : plusieurs secondes de gel à chaque fois sur le disque réseau.
// PASSIVE n'attend personne et ne bloque aucune écriture ; la troncature du fichier reste au fil des statistiques (toutes les 5 min),
// sauf après un gros arriéré (truncateAt pages, tout recopié). 08/12 (soir) : toutes les 5 s (WAL_EVERY), réglage walWorker.
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';

const { file, every = 30e3, truncateAt = 25600 } = workerData;
const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout = 0; PRAGMA cache_size = -2000; PRAGMA journal_size_limit = 67108864');
const tick = () => {
  try {
    const a = performance.now(), r = db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get() ?? {};
    // 08/12 (soir) : tout est recopié mais le fichier est gros (après un lecteur long) : on le vide, sans attendre personne
    // (busy_timeout 0 : refusé tout de suite si le relevé écrit ou si un lecteur lit encore le WAL)
    let truncated = false;
    if (!r.busy && r.log >= truncateAt && r.log === r.checkpointed) { const t = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get() ?? {}; truncated = !t.busy; }
    parentPort?.postMessage({ type: 'wal', at: Date.now(), log: r.log ?? null, done: r.checkpointed ?? null, busy: r.busy ?? null, truncated, ms: Math.round(performance.now() - a) });
  } catch (err) { parentPort?.postMessage({ type: 'wal', at: Date.now(), error: err.message }); }
};
setInterval(tick, every);
parentPort?.on('message', m => { if (m === 'now') tick(); if (m === 'stop') { try { db.close(); } catch { /* fermée */ } process.exit(0); } });
