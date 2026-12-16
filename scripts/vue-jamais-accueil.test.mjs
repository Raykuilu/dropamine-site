// 16/12 (user : « Clic sur raid amené à l'accueil », « N'importe ») : après un clic sur un onglet, la page demandée reste affichée
// et l'adresse suit, même si une étape du dessin plante (données, script, déploiement en cours) ou si l'image suivante ne vient pas
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const fn = name => { const a = app.indexOf(`\nfunction ${name}(`) + 1; return app.slice(a, app.indexOf('\n}\n', a) + 2); };
const render = fn('render'), go = fn('go');

test('go : l’adresse change au clic, avant le dessin ; le dessin vient à l’image suivante ou après 300 ms (onglet en arrière-plan), une seule fois', () => {
  assert.match(go, /tryStep\(\(\) => writeUrl\(true\)\); tryStep\(markNav\); box\.innerHTML = pageSkel\(\);/);
  assert.match(go, /let ran = false; const run = \(\) => \{ if \(ran \|\| n !== goN\) return; ran = true; render\(false\); \};/, 'render(false) : une seule entrée d’historique par clic');
  assert.match(go, /requestAnimationFrame\(\(\) => setTimeout\(run, 0\)\); setTimeout\(run, 300\);/);
  assert.doesNotMatch(go, /requestAnimationFrame\(\(\) => setTimeout\(\(\) => \{ if \(n === goN\) render\(true\)/);
  assert.match(go, /tryStep\(\(\) => QPop\.hide\(\)\)/, 'une fenêtre qui plante n’empêche pas la navigation');
});

test('render : la page affichée (markNav) et l’adresse (writeUrl) passent toujours, quelle que soit l’étape qui plante, pour toutes les vues', () => {
  assert.match(app, /const tryStep = f => \{ try \{ f\(\); \} catch \(e\) \{ console\.error\(e\); \} \};/);
  assert.match(render, /try \{ \(RENDER\[state\.view\] \|\| \(\(\) => \{\}\)\)\(\); \} catch \(e\) \{[^}]*box\.innerHTML = oops\(state\.view\); \}/, 'la page qui plante : son message à sa place');
  assert.match(render, /tryStep\(markNav\);\n  try \{\n/);
  assert.match(render, /\} catch \(e\) \{ console\.error\(e\); \}\n  tryStep\(\(\) => writeUrl\(push\)\);\n  tryStep\(hit\);\n\}$/);
  assert.ok(render.indexOf('tryStep(markNav)') < render.indexOf('Pause.check()') && render.indexOf('Pause.check()') < render.indexOf('writeUrl(push)'));
  // aucune étape non gardée hors du bloc try entre markNav et writeUrl
  const body = render.slice(render.indexOf('tryStep(markNav);'), render.indexOf('tryStep(() => writeUrl(push))'));
  assert.equal((body.match(/^  try \{$/gm) || []).length, 1);
});

test('Raids : un échec des données laisse la page Raids avec l’attente et sa relance (AutoRetry), jamais l’accueil', () => {
  const R = app.slice(app.indexOf('async function render() {\n    const box = $(\'#raids-panel\')'), app.indexOf('async function diag('));
  assert.match(R, /box\.innerHTML = waitBox\('raids'\);/);
  assert.doesNotMatch(R, /view: 'home'|state\.view = 'home'/);
  // seules les pages réservées (dps, noel) renvoient à l'accueil, et pas à cause d'un échec de données
  assert.deepEqual([...app.matchAll(/state\.view = 'home'/g)].length, 2);
});
