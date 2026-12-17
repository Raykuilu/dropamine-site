import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
test('Codex : « Mis à jour le 17/12 à 06:00 » lu dans stats.at (repli j.at), à l’heure de Paris ; champ absent : aucune ligne (17/12, CHEF)', () => {
  assert.match(app, /up = cxStamp\(j\.stats\?\.at \?\? j\.at\)/);
  assert.match(app, /\$\{up \? `<span>\$\{t\('cxUpdated', \{ d: up \}\)\}<\/span>` : ''\}/);
  const src = app.match(/const cxStamp = v => \{[\s\S]*?return t\('cxUpdAt', \{ d: dd, h \}\); \};/)[0];
  const mk = lang => new Function('LANG', 't', `${src}; return cxStamp;`)(lang, (k, o) => lang === 'fr' ? `${o.d} à ${o.h}` : `${o.d}, ${o.h}`);
  assert.equal(mk('fr')('2026-12-17T05:00:00Z'), '17/12 à 06:00');
  assert.equal(mk('en')('2026-12-17T05:00:00Z'), 'Dec 17, 06:00');
  assert.equal(mk('fr')('2026-06-17T04:00:00Z'), '17/06 à 06:00');   // heure d’été
  for (const v of [undefined, null, '', 'n’importe quoi']) assert.equal(mk('fr')(v), '');
});
