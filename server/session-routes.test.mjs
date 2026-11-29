// Routes de session : chaque route traitée dans le bloc « routes de session » de server.mjs doit figurer dans sa liste
// d'entrée, sinon elle répond 404 (incident du 29/11 : /admin/addon, page Addon vide en Admin 4.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');

test('chaque route du bloc de session est dans la liste d’entrée', () => {
  const start = src.indexOf('// routes de session');
  assert.ok(start > 0, 'bloc des routes de session introuvable');
  const head = src.slice(start).match(/if \(\[([^\]]+)\]\.includes\(url\.pathname\)\) \{/);
  assert.ok(head, 'liste des routes de session introuvable');
  const listed = new Set([...head[1].matchAll(/'([^']+)'/g)].map(m => m[1]));
  const bodyStart = start + head.index + head[0].length;
  const bodyEnd = src.indexOf('\n    }\n', bodyStart);
  assert.ok(bodyEnd > bodyStart, 'fin du bloc introuvable');
  const body = src.slice(bodyStart, bodyEnd);
  const handled = new Set([...body.matchAll(/url\.pathname === '([^']+)'/g)].map(m => m[1]));
  assert.ok(handled.size >= 10, 'trop peu de routes trouvées : le découpage du bloc a changé');
  for (const r of handled) assert.ok(listed.has(r), `${r} est traitée dans le bloc mais absente de la liste (répondrait 404)`);
  assert.ok(listed.has('/admin/addon'));
});
