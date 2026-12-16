// Pages « dps » de check-layout (classement DPS, admins seulement) : vérifiées sur le texte du script, sans lancer de navigateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupOf } from './check-layout-map.mjs';

const src = readFileSync(new URL('./check-layout.mjs', import.meta.url), 'utf8');

test('pages dps, dps-heal et dps-cl déclarées avec leur adresse', () => {
  assert.match(src, /dps: \['\/\?p=dps', dpWait\(\)\]/);
  assert.match(src, /'dps-heal': \['\/\?p=dps', dpWait\(".*#dps2-panel \[data-dv=\\"rl\\"\]\[data-v=\\"heal\\"\].*click\(\);"\)\]/);
  assert.match(src, /'dps-cl': \['\/\?p=dps&cl=8', dpWait\(\)\]/);
  assert.match(src, /dps2: \['\/\?p=dps2', dpWait\(\)\]/, 'ancien lien ?p=dps2 : même attente');
  assert.doesNotMatch(src, /dv2Wait|__dv2Fail/);
});

test('attente : première ligne #dps2-panel .dv-r (v2, qui remplace l\'ancien) puis 1,6 s ; le script d\'attente est du JavaScript valide', () => {
  const m = src.match(/const dpWait = \(then = ''\) => ([\s\S]*?);\n/);
  assert.ok(m, 'dpWait introuvable');
  const dpWait = new Function('then', 'return ' + m[1]);
  for (const s of [dpWait(''), dpWait("document.querySelector('#dps2-panel [data-dv=\"rl\"][data-v=\"heal\"]')?.click();")]) {
    assert.ok(s.startsWith('js:'));
    assert.doesNotThrow(() => new Function('return ' + s.slice(3)), s);
    assert.match(s, /#dps2-panel \.dv-r/); assert.doesNotMatch(s, /dp-row|#dps-panel/); assert.match(s, /!== 'dps'\)/);
    assert.match(s, /1600/);
    assert.match(s, /__dpFail/);
  }
  assert.match(src, /if \(window\.__dpFail\) out\.push\(/, 'faute relevée si aucune ligne');
});

test('pages dps contrôlées en modes admin seulement', () => {
  const m = src.match(/const adminOnly = pg => (\/.*?\/)\.test\(pg\)/);
  assert.ok(m); const re = eval(m[1]);
  for (const p of ['dps', 'dps-heal', 'dps-cl', 'dps2']) assert.ok(re.test(p), p);
  for (const p of ['home', 'raids', 'dpsx', 'char']) assert.ok(!re.test(p), p);
  assert.match(src, /\(!adminOnly\(pg\) \|\| mode\.startsWith\('admin-'\)\)\) queue\.push/);
});

test('fichiers touchés → groupe dps (contrôle des pages touchées)', () => {
  for (const p of ['dps', 'dps-heal', 'dps-cl', 'dps2']) assert.equal(groupOf(p), 'dps');
  const map = readFileSync(new URL('./check-layout-map.mjs', import.meta.url), 'utf8');
  assert.match(map, /dps: \['dps'\] \};/);
  assert.match(map, /Dps2: \['dps'\]/);
  assert.match(map, /Dps: \['dps'\]/);
});

test('dps au-delà de 2200 px : élargissement hors de main.wrap accepté, pour #dps seulement et dans l\'écran', () => {
  const m = src.match(/\n(\s*)if \((W > 2200 && a\.matches\('main\.wrap'\) && e\.closest\('#dps'\) && r\.left >= -0\.5 && r\.right <= W \+ 0\.5)\) break;/);
  assert.ok(m, 'exception introuvable');
  const ok = new Function('W', 'a', 'e', 'r', 'return !!(' + m[2] + ')');
  const main = { matches: s => s === 'main.wrap' }, panel = { matches: s => s === '.panel' };
  const inDps = { closest: s => (s === '#dps' ? {} : null) }, ailleurs = { closest: () => null };
  assert.equal(ok(3440, main, inDps, { left: 0, right: 3300 }), true);
  assert.equal(ok(2200, main, inDps, { left: 0, right: 2150 }), false, '2200 px et moins : faute comme avant');
  assert.equal(ok(3440, main, ailleurs, { left: 0, right: 3300 }), false, 'autre page : faute comme avant');
  assert.equal(ok(3440, panel, inDps, { left: 0, right: 3300 }), false, 'dépasse d\'une carte de la page dps : faute comme avant');
  assert.equal(ok(3440, main, inDps, { left: 0, right: 3500 }), false, 'sort de l\'écran : faute');
  // placée avant le calcul de la faute, dans la boucle des cartes
  assert.ok(src.indexOf(m[0]) < src.indexOf("kind: 'dépasse de sa carte'"));
});

