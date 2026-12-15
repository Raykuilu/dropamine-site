// Garde-fou de check-layout (15/12, règle ferme du user : le processeur du PC ne dépasse jamais 80 % ; « 3 tests max : mobile, PC
// et grand écran »). Écrit dans le script pour ne plus dépendre de la mémoire de chacun :
//  - un seul navigateur à la fois (--jobs plafonné à 1, quelle que soit la valeur demandée) ;
//  - largeurs par défaut 390 (mobile), 1440 (PC) et 3440 (grand écran) ;
//  - priorité basse d'office (--priority=normal n'a plus d'effet) ;
//  - refus de démarrer si plus de 4 navigateurs Edge sans fenêtre tournent déjà, ou si le processeur dépasse 80 % ;
//  - contrôle de toutes les pages (--full, ou toutes les pages touchées) refusé sans la variable AVEC_FULL=1.
import { spawnSync } from 'node:child_process';

export const WIDTHS_DEFAULT = [390, 1440, 3440];
export const JOBS_MAX = 1;
export const EDGE_MAX = 4;     // navigateurs Edge sans fenêtre déjà lancés (processus principaux, sans --type=)
export const CPU_MAX = 80;     // %

export function widths(arg) { return (arg || WIDTHS_DEFAULT.join(',')).split(',').map(Number); }
export function jobs(arg, max = Infinity) {
  const asked = Math.max(1, +(arg || 1) || 1);
  return { jobs: Math.max(1, Math.min(asked, JOBS_MAX, max)), asked, capped: asked > JOBS_MAX };
}

// toutes les pages : --full, ou la sélection « pages touchées » qui retombe sur toutes (fichier commun, ou git illisible)
export function refusFull({ full, pages, all, env = process.env }) {
  const tout = full || (all > 0 && pages >= all);
  if (!tout || env.AVEC_FULL === '1') return null;
  return `REFUS : contrôle de toutes les pages (${pages} pages) demandé${full ? ' par --full' : ' (fichier commun modifié)'}. `
    + `Règle du user : jamais sans l'accord du CHEF. Avec son accord : AVEC_FULL=1 node scripts/check-layout.mjs … ; sinon --pages=a,b.`;
}

export function refusCharge({ edge, cpu }) {
  const why = [];
  if (edge != null && edge > EDGE_MAX) why.push(`${edge} navigateurs Edge sans fenêtre tournent déjà (${EDGE_MAX} au plus)`);
  if (cpu != null && cpu > CPU_MAX) why.push(`le processeur est à ${cpu} % (${CPU_MAX} % au plus)`);
  return why.length ? `REFUS : ${why.join(' et ')}. Règle du user : le processeur ne dépasse jamais 80 %. Attendre que les autres contrôles finissent, puis relancer.` : null;
}

// mesure (Windows) : Edge sans fenêtre (processus principaux) et charge moyenne du processeur ; null si inconnu (autre système)
export function mesureCharge() {
  if (process.platform !== 'win32') return { edge: null, cpu: null };
  const ps = "$e=@(Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*--headless*' -and $_.CommandLine -notlike '*--type=*' }).Count;"
    + "$c=(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average; \"$e $c\"";
  try {
    const out = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 30e3 }).stdout.trim().split(/\s+/);
    const n = x => (x === '' || x == null || isNaN(+x) ? null : Math.round(+x));
    return { edge: n(out[0]), cpu: n(out[1]) };
  } catch { return { edge: null, cpu: null }; }
}
