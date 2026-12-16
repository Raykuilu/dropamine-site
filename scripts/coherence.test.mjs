// Audit de cohérence (16/12) : totaux de boss calculés, heure de Paris « 15 déc. · 18:29 », un même tampon de fraîcheur
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
test('règle 1 : aucun total de boss écrit en dur', () => {
  assert.doesNotMatch(app, /total: 2[2-9]\b/);
  assert.match(app, /total: raids\.reduce\(\(n, r\) => n \+ \(\+r\.total \|\| r\.bosses\?\.length \|\| 0\), 0\)/);
});
test('règle 2 : heure de Paris pour toutes les régions, jour et heure séparés par « · »', () => {
  assert.match(app, /const PARIS = 'Europe\/Paris';/);
  assert.match(app, /const parisAt = ms => `\$\{parisDay\(ms\)\} · \$\{parisHm\(ms\)\}`;/);
  assert.doesNotMatch(app, /America\/Los_Angeles/);
  const fake = { LANG: 'fr' }; const f = new Function('LANG', `const LOCALES = { fr: 'fr-FR', en: 'en-GB' }; const locale = () => LOCALES[LANG] || 'en-GB'; const PARIS = 'Europe/Paris';
    ${app.match(/const parisHm = [^\n]*\n/)[0]}${app.match(/const parisDay = [^\n]*\n/)[0]}${app.match(/const parisAt = [^\n]*\n/)[0]} return parisAt;`);
  assert.equal(f('fr')(Date.UTC(2026, 11, 15, 17, 29)), '15 déc. · 18:29'); assert.equal(f('en')(Date.UTC(2026, 11, 15, 17, 29)), '15 Dec · 18:29'); void fake;
});
test('règle 3 : tampon « Données de hh:mm · il y a n min · source » sur Raids et DPS ; « en direct » réservé aux lives', () => {
  assert.match(app, /frData: \['Data from', 'Données de'\]/);
  assert.match(app, /<p class="dstamp" role="status">\$\{freshHtml\(j\.at \* 1e3/);
  assert.match(app, /\$\{t\('dvLive'\)\} · \$\{freshHtml\(fr, J\.source \|\| 'Warcraft Logs'\)\}/);
  assert.match(app, /rbT: \['Raids', 'Raids'\]/);
  assert.doesNotMatch(app, /rbSub: \[[^\]]*en direct/);
});
