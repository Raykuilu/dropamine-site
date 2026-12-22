// Budget de publication (11/12, note du CHEF, tâche 4) : GitHub Pages refuse un artefact trop gros, et deploy-pages plafonne de fait
// à 10 min, où seul le nombre de fichiers compte (10/12 : 113 Mo → 26 Mo une fois les pages plafonnées). Avant l'envoi de site/,
// on compte : au-delà de SITE_BUDGET.files fichiers ou SITE_BUDGET.mb Mo, la publication est bloquée (le job build échoue, le
// job deploy ne part pas, les fichiers en ligne restent) et le journal dit quels dossiers pèsent le plus.
import { readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE_BUDGET = { files: 80000, mb: 300 };   // 15/12 (CHEF, option A) : 60 000 → 80 000, cartes d'aperçu en deux langues (~74 400 fichiers)

// { files, bytes, top: [{ dir, files, bytes }] } (dossiers du premier niveau, les plus lourds d'abord)
export async function siteSize(root) {
  const by = new Map(); let files = 0, bytes = 0;
  const walk = async dir => {
    // entrées lues en parallèle (22/12) : ~75 000 fichiers, un stat à la fois coûtait plusieurs secondes par publication
    await Promise.all((await readdir(dir, { withFileTypes: true })).map(async e => {
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.isFile()) {
        const s = (await stat(p)).size, top = relative(root, p).split(sep)[0] || '.';
        const t = by.get(top) ?? { dir: top, files: 0, bytes: 0 }; t.files++; t.bytes += s; by.set(top, t);
        files++; bytes += s;
      }
    }));
  };
  await walk(root);
  return { files, bytes, top: [...by.values()].sort((a, b) => b.files - a.files || b.bytes - a.bytes) };
}
// raison du blocage, ou null si la publication peut partir
export function budgetVerdict({ files, bytes }, budget = SITE_BUDGET) {
  const mb = bytes / 2 ** 20, why = [];
  if (files > budget.files) why.push(`${files} fichiers (plafond ${budget.files})`);
  if (mb > budget.mb) why.push(`${mb.toFixed(1)} Mo (plafond ${budget.mb} Mo)`);
  return why.length ? `site/ trop gros pour la publication : ${why.join(', ')} : rien n'est publié, les fichiers en ligne restent` : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ?? fileURLToPath(new URL('../site', import.meta.url));
  const s = await siteSize(root), why = budgetVerdict(s);
  console.log(`site/ : ${s.files} fichiers, ${(s.bytes / 2 ** 20).toFixed(1)} Mo (budget : ${SITE_BUDGET.files} fichiers, ${SITE_BUDGET.mb} Mo)`);
  for (const t of s.top.slice(0, 8)) console.log(`  ${t.dir} : ${t.files} fichiers, ${(t.bytes / 2 ** 20).toFixed(1)} Mo`);
  if (why) { console.error('ÉCHEC :', why); process.exit(1); }
}
