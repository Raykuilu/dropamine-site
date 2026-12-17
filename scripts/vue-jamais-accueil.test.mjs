// 16/12 (user : « Clic sur raid amené à l'accueil », « N'importe ») : après un clic sur un onglet, la page demandée reste affichée
// et l'adresse suit, même si une étape du dessin plante (données, script, déploiement en cours) ou si l'image suivante ne vient pas
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const fn = name => { const a = app.indexOf(`\nfunction ${name}(`) + 1; return app.slice(a, app.indexOf('\n}\n', a) + 2); };
const render = fn('render'), go = fn('go');

test('go : l’adresse change au clic, avant le dessin ; le dessin vient à l’image suivante ou après 300 ms (onglet en arrière-plan), une seule fois', () => {
  assert.match(go, /tryStep\('writeUrl', \(\) => writeUrl\(true\)\); tryStep\('markNav', markNav\); box\.innerHTML = pageSkel\(\);/);
  assert.match(go, /let ran = false; const run = \(\) => \{ if \(ran \|\| n !== goN\) return; ran = true; render\(false\); \};/, 'render(false) : une seule entrée d’historique par clic');
  assert.match(go, /requestAnimationFrame\(\(\) => setTimeout\(run, 0\)\); setTimeout\(run, 300\);/);
  assert.doesNotMatch(go, /requestAnimationFrame\(\(\) => setTimeout\(\(\) => \{ if \(n === goN\) render\(true\)/);
  assert.match(go, /tryStep\('QPop\.hide', \(\) => QPop\.hide\(\)\)/, 'une fenêtre qui plante n’empêche pas la navigation');
});

test('render : chaque étape est gardée et journalisée avec son nom (console.warn) ; la page affichée (markNav) et l’adresse (writeUrl) passent toujours, pour toutes les vues', () => {
  assert.match(app, /const tryStep = \(name, f\) => \{ try \{ f\(\); \} catch \(e\) \{ console\.warn\('\[dropamine\] étape du dessin en échec :', name, state\.view, e\); \} \};/);
  assert.match(render, /catch \(e\) \{ console\.warn\('\[dropamine\] étape du dessin en échec :', 'RENDER\.' \+ state\.view, state\.view, e\); const box = [^}]*box\.innerHTML = oops\(state\.view\); \}/, 'la page qui plante : son message à sa place');
  assert.match(render, /tryStep\('writeUrl', \(\) => writeUrl\(push\)\);\n  tryStep\('hit', hit\);\n\}$/);
  // entre le dessin de la page et l'adresse : chaque instruction est une étape gardée (ou une ligne sans risque)
  const body = render.slice(render.indexOf("tryStep('markNav', markNav);"), render.indexOf("tryStep('writeUrl'"));
  const lines = body.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//'));
  for (const l of lines) assert.ok(/^(tryStep\('|requestAnimationFrame\(\(\) => tryStep\('|if \(state\.view === 'privacy'\) tryStep\('|document\.body\.classList\.add\('pv'\);)/.test(l), 'étape non gardée : ' + l);
  const names = [...body.matchAll(/tryStep\('([^']+)'/g)].map(m => m[1]);
  assert.equal(new Set(names).size, names.length, 'noms uniques');
  assert.ok(names.includes('Pause.check') && names.includes('Bnet.header') && names.includes('animate'));
});

test('Raids : un échec des données laisse la page Raids avec l’attente et sa relance (AutoRetry), jamais l’accueil', () => {
  const R = app.slice(app.indexOf('async function render() {\n    const box = $(\'#raids-panel\')'), app.indexOf('async function diag('));
  assert.match(R, /box\.innerHTML = waitBox\('raids'\);/);
  assert.doesNotMatch(R, /view: 'home'|state\.view = 'home'/);
  // seule la page réservée noel renvoie à l'accueil, et pas à cause d'un échec de données (dps : « Page réservée aux admins » depuis le 17/12)
  assert.deepEqual([...app.matchAll(/state\.view = 'home'/g)].length, 1);
});
