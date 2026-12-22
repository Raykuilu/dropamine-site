import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { stripCss, stripJsComments } from './slim.mjs';
const rd = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('app.js allégé : commentaires de ligne retirés, gabarits et chaînes intacts, code qui se parse toujours', () => {
  const src = "// titre\nconst a = `\n// dans un gabarit\n`;\nconst b = 'x // y'; // en fin de ligne (gardé)\n/*\n// dans un bloc\n*/\n  // indenté\nconst c = [1,\n  // au milieu d’un tableau\n  2];\n";
  const out = stripJsComments(src);
  assert.ok(!out.includes('// titre') && !out.includes('// indenté') && !out.includes('// au milieu'));
  assert.ok(out.includes('// dans un gabarit') && out.includes("'x // y'") && out.includes('// en fin de ligne') && out.includes('// dans un bloc'));
  new Script(out);
  const before = {}, after = {}; new Function('o', src.replace(/^const (\w)/gm, 'o.$1'))(before); new Function('o', out.replace(/^const (\w)/gm, 'o.$1'))(after);
  assert.deepEqual(after, before, 'mêmes valeurs');
  assert.equal(stripJsComments('const ( // cassé'), 'const ( // cassé', 'source illisible : rendue telle quelle');
});

test('style.css allégé : mêmes règles et déclarations, chaînes intactes, sources non touchées', () => {
  assert.equal(stripCss('/* a */\n.x::after{content:"/* pas un commentaire */"}\n\n  .y { color: red } /* b */\n'), '.x::after{content:"/* pas un commentaire */"}\n.y { color: red }\n');
  const css = rd('site/style.css'), out = stripCss(css), norm = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, '');
  assert.equal(norm(out), norm(css), 'mêmes règles'); assert.ok(out.length < css.length * .96);
  assert.ok(rd('scripts/build.mjs').includes("if (process.env.GITHUB_ACTIONS !== 'true') return;"), 'jamais sur un poste : les sources gardent leurs commentaires');
});
