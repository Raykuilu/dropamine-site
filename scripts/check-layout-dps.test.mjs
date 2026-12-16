// Pages « dps » de check-layout (classement DPS, admins seulement) : vérifiées sur le texte du script, sans lancer de navigateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupOf } from './check-layout-map.mjs';

const src = readFileSync(new URL('./check-layout.mjs', import.meta.url), 'utf8');

test('pages dps, dps-heal et dps-cl déclarées avec leur adresse', () => {
  assert.match(src, /dps: \['\/\?p=dps', dpWait\(\)\]/);
  assert.match(src, /'dps-heal': \['\/\?p=dps', dpWait\(".*\[data-dprl=\\"heal\\"\].*click\(\);"\)\]/);
  assert.match(src, /'dps-cl': \['\/\?p=dps&cl=8', dpWait\(\)\]/);
});

test('attente : première ligne #dps-panel .dp-row puis 1,6 s ; le script d\'attente est du JavaScript valide', () => {
  const m = src.match(/const dpWait = \(then = ''\) => ([\s\S]*?);\n/);
  assert.ok(m, 'dpWait introuvable');
  const dpWait = new Function('then', 'return ' + m[1]);
  for (const s of [dpWait(''), dpWait("document.querySelector('#dps-panel [data-dprl=\"heal\"]')?.click();")]) {
    assert.ok(s.startsWith('js:'));
    assert.doesNotThrow(() => new Function('return ' + s.slice(3)), s);
    assert.match(s, /#dps-panel \.dp-row/);
    assert.match(s, /1600/);
    assert.match(s, /__dpFail/);
  }
  assert.match(src, /if \(window\.__dpFail\) out\.push\(/, 'faute relevée si aucune ligne');
});

test('pages dps contrôlées en modes admin seulement', () => {
  const m = src.match(/const adminOnly = pg => (\/.*?\/)\.test\(pg\)/);
  assert.ok(m); const re = eval(m[1]);
  for (const p of ['dps', 'dps-heal', 'dps-cl']) assert.ok(re.test(p), p);
  for (const p of ['home', 'raids', 'dpsx', 'char']) assert.ok(!re.test(p), p);
  assert.match(src, /\(!adminOnly\(pg\) \|\| mode\.startsWith\('admin-'\)\)\) queue\.push/);
});

test('fichiers touchés → groupe dps (contrôle des pages touchées)', () => {
  for (const p of ['dps', 'dps-heal', 'dps-cl']) assert.equal(groupOf(p), 'dps');
  const map = readFileSync(new URL('./check-layout-map.mjs', import.meta.url), 'utf8');
  assert.match(map, /dps: \['dps'\] \};/);
  assert.match(map, /Dps: \['dps'\]/);
});
