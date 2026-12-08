// 08/12 (chantier « écritures du relevé », go du user) : recopie du WAL dans la base (checkpoint PASSIVE) toutes les EVERY ms, dans
// un fil à part lancé par le fil du relevé (startWalWorker, crawl.mjs). Avant, c'est le fil du relevé qui la faisait lui-même dès que
// le WAL dépassait 10 000 pages (≈ toutes les 10 à 80 s selon le débit) : plusieurs secondes de gel à chaque fois sur le disque réseau.
// PASSIVE n'attend personne et ne bloque aucune écriture ; la troncature du fichier reste au fil des statistiques (toutes les 5 min).
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';

const { file, every = 30e3 } = workerData;
const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout = 0; PRAGMA cache_size = -2000');
const tick = () => {
  try {
    const a = performance.now(), r = db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get() ?? {};
    parentPort?.postMessage({ type: 'wal', at: Date.now(), log: r.log ?? null, done: r.checkpointed ?? null, busy: r.busy ?? null, ms: Math.round(performance.now() - a) });
  } catch (err) { parentPort?.postMessage({ type: 'wal', at: Date.now(), error: err.message }); }
};
setInterval(tick, every);
parentPort?.on('message', m => { if (m === 'now') tick(); if (m === 'stop') { try { db.close(); } catch { /* fermée */ } process.exit(0); } });
