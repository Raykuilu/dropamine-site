// Allègement des fichiers publiés (22/12) : commentaires et indentation retirés au moment de la publication seulement (CI), jamais des sources.
// style.css : découpage qui respecte les chaînes. app.js : seules les lignes entières « // … » sont retirées, et seulement quand le
// parseur confirme qu'elles sont en position de code (un « @ » à cette place doit être une erreur) : jamais dans un gabarit ni une chaîne.
import { Script } from 'node:vm';

export function stripCss(css) {
  let out = '', i = 0;
  const re = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\*[\s\S]*?\*\//g;
  for (let m; (m = re.exec(css));) { out += css.slice(i, m.index) + (m[0].startsWith('/*') ? '' : m[0]); i = re.lastIndex; }
  return (out + css.slice(i)).replace(/^[ \t]+/gm, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').replace(/^\n/, '');
}

const parses = src => { try { new Script(src); return true; } catch { return false; } };

export function stripJsComments(src) {
  const lines = src.split('\n');
  if (!parses(src)) return src;
  const drop = new Set();
  lines.forEach((l, i) => {
    if (!/^\s*\/\//.test(l)) return;
    const test = lines.slice(); test[i] = '@';
    if (!parses(test.join('\n'))) drop.add(i);
  });
  const out = lines.filter((_, i) => !drop.has(i)).join('\n');
  return parses(out) ? out : src;
}
