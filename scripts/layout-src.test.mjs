// Règles de mise en page vérifiées dans le code (cas passagers ou dépendants du PC, difficiles à attraper au vol)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(dir, 'app.js'), 'utf8'), css = readFileSync(join(dir, 'style.css'), 'utf8');

test('bulles du ruban : jamais au-delà du bord droit (défilement horizontal passager de 3 à 7 px)', () => {
  assert.match(css, /\.ribbon\{[^}]*overflow-x:clip/);
  assert.match(app, /left:calc\(\$\{x\.toFixed\(2\)\}% - \$\{\(size \* x \/ 100\)\.toFixed\(2\)\}px\)/);
  // x = 100 % : bord droit = 100 % − taille + taille = 100 %
  for (const x of [0, 50, 99.9, 100]) for (const size of [3, 7]) assert.ok(x / 100 * 1425 - size * x / 100 + size <= 1425 + 1e-9);
});

test('en-tête : les outils ne montent que s’ils tiennent (mesure réelle, pas seulement la largeur d’écran)', () => {
  assert.match(app, /function placeTools\(\)/);
  assert.match(app, /wide = !rs\.length \|\| \(textRight \+ 16 <= left && right <= /);
});
