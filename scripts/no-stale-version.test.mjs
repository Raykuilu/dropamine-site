// Accueil (09/12) : plus de pastille « nouveau 3.11 » (9 versions de retard). Aucun numéro de version figé dans une pastille
// de l'accueil, dans aucune langue ; la version courante s'affiche ailleurs, lue dans les données (addonLatest, [data-meta]).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('accueil : aucune pastille de version figée (index.html et les 5 autres langues)', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.ok(!/<span class="new">\s*\d+\.\d+/.test(html));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const j = readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8');
    assert.ok(!/<span class=\\"new\\">\s*\d+\.\d+/.test(j), l);
  }
});
