// File unique des tâches Blizzard (02/12) : classes, parts, tourniquet par demandeur, dédoublonnage et montée de classe, pause, purge
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeScheduler, SCHED, CLASSES } from './scheduler.mjs';

test('classes et réglages par défaut : p1 30 %, p2 20 %, p3 50 % ; p0 jamais en file', () => {
  assert.deepEqual(CLASSES, ['p1', 'p2', 'p3']);
  assert.deepEqual(SCHED.SHARES, { p1: 0.3, p2: 0.2, p3: 0.5 });
  const s = makeScheduler();
  assert.throws(() => s.add('k', 'p0'), /classe inconnue/);
  assert.equal(s.next(), null, 'file vide');
});

test('parts : quand les trois classes attendent, environ 30 / 20 / 50 ; une classe vide cède sa part', () => {
  const s = makeScheduler({ max: { p1: 10000, p2: 10000, p3: 10000 } });
  for (let i = 0; i < 2000; i++) { s.add('a' + i, 'p1', { owner: 'ip' + (i % 7) }); s.add('b' + i, 'p2'); s.add('c' + i, 'p3'); }
  const n = { p1: 0, p2: 0, p3: 0 };
  for (let i = 0; i < 1000; i++) { const j = s.next(); n[j.cls]++; s.done(j.key); }
  assert.ok(Math.abs(n.p1 - 300) <= 15 && Math.abs(n.p2 - 200) <= 15 && Math.abs(n.p3 - 500) <= 15, JSON.stringify(n));
  const t = makeScheduler();
  for (let i = 0; i < 20; i++) t.add('c' + i, 'p3');
  for (let i = 0; i < 20; i++) assert.equal(t.next().cls, 'p3', 'seul le fond attend : il prend tout');
});

test('manuels : tourniquet par demandeur, un gros cliqueur ne bloque pas les autres ; position et attente estimée', () => {
  const s = makeScheduler();
  for (let i = 1; i <= 5; i++) s.add('eu/a-' + i, 'p1', { owner: 'A' });
  assert.equal(s.add('eu/b-1', 'p1', { owner: 'B' }).pos, 2, 'B passe juste après le premier de A');
  assert.equal(s.add('eu/c-1', 'p1', { owner: 'C' }).pos, 3);
  const order = []; let j; while ((j = s.next())) { order.push(j.key); s.done(j.key); }
  assert.deepEqual(order, ['eu/a-1', 'eu/b-1', 'eu/c-1', 'eu/a-2', 'eu/a-3', 'eu/a-4', 'eu/a-5']);
  const t = makeScheduler(); for (let i = 1; i <= 4; i++) t.add('k' + i, 'p1', { owner: 'X' });
  assert.equal(t.eta('k4', 1), 4, 'seuls des manuels : toute la cadence pour eux');
  t.add('f1', 'p3');
  assert.equal(t.eta('k4', 1), Math.round(4 / (0.3 / 0.8)), 'avec le fond : sa part (30 / 80)');
});

test('dédoublonnage et montée : une clé une seule fois ; une demande manuelle fait monter l’entrée du fond ; tous attendent le même résultat', async () => {
  const s = makeScheduler();
  assert.equal(s.add('eu/x-y', 'p3').state, 'added');
  assert.equal(s.add('eu/x-y', 'p3').state, 'dup');
  const w1 = s.wait('eu/x-y');
  assert.deepEqual([s.add('eu/x-y', 'p1', { owner: 'ip1' }).state, s.clsOf('eu/x-y')], ['promoted', 'p1']);
  assert.equal(s.add('eu/x-y', 'p2').state, 'dup', 'jamais redescendu');
  assert.deepEqual(s.sizes(), { p1: 1, p2: 0, p3: 0 }, 'l’ancienne place ne compte plus');
  const w2 = s.wait('eu/x-y');
  const j = s.next(); assert.equal(j.key, 'eu/x-y'); assert.ok(s.running('eu/x-y')); assert.equal(s.has('eu/x-y'), false);
  assert.equal(s.next(), null, 'l’ancienne place p3, périmée, est ignorée');
  s.done('eu/x-y', { state: 'done' });
  assert.deepEqual(await Promise.all([w1, w2]), [{ state: 'done' }, { state: 'done' }]);
  assert.equal(s.wait('eu/x-y'), null);
});

test('taille maximale, pause et reprise, purge, réglages, plus gros demandeurs', async () => {
  const s = makeScheduler({ max: { p1: 2, p2: 5, p3: 5 } });
  s.add('a', 'p1', { owner: 'A' }); s.add('b', 'p1', { owner: 'A' });
  assert.equal(s.add('c', 'p1', { owner: 'B' }).state, 'full');
  assert.deepEqual(s.topOwners(), [{ owner: 'A', n: 2 }]);
  s.add('f', 'p3'); s.pause('p1');
  assert.equal(s.next().key, 'f', 'p1 en pause : le fond passe'); s.done('f');
  assert.equal(s.add('d', 'p1', { owner: 'C' }).state, 'paused');
  assert.equal(s.next(), null); s.resume('p1');
  const w = s.wait('a');
  assert.equal(s.purge('p1'), 2); assert.deepEqual(await w, { state: 'purged' }); assert.equal(s.next(), null);
  assert.deepEqual(s.configure({ shares: { p1: 0.5 }, max: { p3: 300 } }), { shares: { p1: 0.5, p2: 0.2, p3: 0.5 }, max: { p1: 2, p2: 5, p3: 300 } });
  assert.equal(s.needsFill('p3'), true);
});

test('fond et inscrits : position par numéro d’arrivée (sans parcours), qui avance quand la tête sort ; 40 000 tâches en moins d’une seconde', () => {
  const s = makeScheduler({ max: { p1: 10, p2: 100000, p3: 100000 } });
  for (let i = 1; i <= 10; i++) s.add('r' + i, 'p2');
  assert.equal(s.pos('r10'), 10);
  s.done(s.next().key); s.done(s.next().key);
  assert.equal(s.pos('r10'), 8); assert.equal(s.pos('r3'), 1);
  const t = Date.now(), b = makeScheduler({ max: { p1: 10, p2: 1e5, p3: 1e5 } });
  for (let i = 0; i < 20000; i++) { b.add('b' + i, 'p2'); b.add('c' + i, 'p3'); }
  for (let i = 0; i < 20000; i++) b.done(b.next().key);
  assert.ok(Date.now() - t < 1000, `${Date.now() - t} ms`);
  assert.equal(b.sizes().p2 + b.sizes().p3, 20000);
});
