// Garde-fou de check-layout (règle du user, 15/12) : testé sur les options seules, sans lancer de navigateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { widths, jobs, refusFull, refusCharge, WIDTHS_DEFAULT, JOBS_MAX, EDGE_MAX, CPU_MAX } from './check-layout-garde.mjs';

test('largeurs par défaut : 390, 1440, 3440 (mobile, PC, grand écran) ; --widths reste possible', () => {
  assert.deepEqual(WIDTHS_DEFAULT, [390, 1440, 3440]);
  assert.deepEqual(widths(undefined), [390, 1440, 3440]);
  assert.deepEqual(widths('360,768'), [360, 768]);
});

test('--jobs plafonné à 1, quelle que soit la valeur demandée', () => {
  assert.equal(JOBS_MAX, 1);
  for (const a of [undefined, '1', '2', '8', '64', '0', '-3', 'abc']) assert.equal(jobs(a, 40).jobs, 1, `--jobs=${a}`);
  assert.equal(jobs('8', 40).capped, true);
  assert.equal(jobs('1', 40).capped, false);
  assert.equal(jobs(undefined, 40).capped, false);
});

test('toutes les pages refusées sans AVEC_FULL=1 ; une sélection partielle passe', () => {
  assert.match(refusFull({ full: true, pages: 70, all: 70, env: {} }), /REFUS.*--full.*AVEC_FULL=1/);
  assert.match(refusFull({ full: false, pages: 70, all: 70, env: {} }), /REFUS.*fichier commun/);   // pages touchées = toutes
  assert.equal(refusFull({ full: true, pages: 70, all: 70, env: { AVEC_FULL: '1' } }), null);
  assert.equal(refusFull({ full: true, pages: 70, all: 70, env: { AVEC_FULL: 'oui' } }) !== null, true);
  assert.equal(refusFull({ full: false, pages: 3, all: 70, env: {} }), null);
});

test('refus de démarrer : plus de 4 Edge sans fenêtre ou processeur au-dessus de 80 %', () => {
  assert.equal(EDGE_MAX, 4); assert.equal(CPU_MAX, 80);
  assert.equal(refusCharge({ edge: 4, cpu: 80 }), null);
  assert.equal(refusCharge({ edge: null, cpu: null }), null);    // mesure impossible (autre système) : pas de blocage
  assert.match(refusCharge({ edge: 5, cpu: 10 }), /REFUS : 5 navigateurs Edge sans fenêtre/);
  assert.match(refusCharge({ edge: 0, cpu: 81 }), /REFUS : le processeur est à 81 %/);
  assert.match(refusCharge({ edge: 9, cpu: 95 }), /Edge.* et le processeur/);
});

test('check-layout.mjs branche le garde-fou : largeurs, jobs, priorité basse d\'office, refus avant tout navigateur', () => {
  const src = readFileSync(new URL('./check-layout.mjs', import.meta.url), 'utf8');
  assert.match(src, /const WIDTHS = gardeWidths\(arg\('widths'\)\)/);
  assert.doesNotMatch(src, /360,390,768/, 'plus de liste de 16 largeurs par défaut');
  assert.match(src, /gardeJobs\(arg\('jobs'\)/);
  assert.doesNotMatch(src, /\+\(arg\('jobs'\) \|\| 2\)/);
  assert.match(src, /setPriority\(constants\.priority\.PRIORITY_LOW\)/);
  assert.doesNotMatch(src, /arg\('priority'\) !== 'normal'/, '--priority=normal ne lève plus la priorité');
  const garde = src.indexOf('refusFull({'), lance = src.indexOf('async function worker');
  assert.ok(garde > 0 && garde < lance, 'le refus passe avant le lancement des navigateurs');
  assert.ok(src.indexOf("if (has('dry')) process.exit(0);") < garde, '--dry reste possible (aucun navigateur)');
});

test('--full sans AVEC_FULL=1 : le script refuse et sort en 2, sans navigateur', () => {
  const env = { ...process.env }; delete env.AVEC_FULL;
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./check-layout.mjs', import.meta.url)), '--full'], { encoding: 'utf8', env, timeout: 60e3 });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /REFUS : contrôle de toutes les pages/);
  assert.doesNotMatch(r.stdout, /contrôles, \d+ navigateur/);
});
