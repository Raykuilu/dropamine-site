// Podium des classements (14/12, user) : 1er le plus haut, 2e puis 3e plus bas, bas alignés, contenu calé en haut ; une colonne au téléphone, inchangée
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../site/' + f, import.meta.url), 'utf8');
test('podium : même rangée remplie, le haut de la 2e puis de la 3e carte descend, seulement au-dessus de 640 px', () => {
  const m = read('style.css').match(/@media \(min-width:641px\)\{\.rk-podium\{align-items:stretch\}\.rk-pod\.first\{padding-top:14px\}\.rk-pod:not\(\.g\)\.first \.ava\{width:88px;height:88px\}\.rk-pod:nth-child\(1\)\{margin-top:(\d+)px\}\.rk-pod:nth-child\(3\)\{margin-top:(\d+)px\}\}/);
  assert.ok(m, 'règle du podium'); assert.ok(+m[1] >= 16 && +m[2] - m[1] >= 16, m[1] + ' ' + m[2]);
  assert.equal(read('app.js').split('[podium[1], podium[0], podium[2]].map(pod)').length, 3, 'ordre 2e, 1er, 3e : personnages et guildes');
});
