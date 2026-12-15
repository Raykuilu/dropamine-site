// 03/12 : le fil de lecture saute les appels dont l'appelant a déjà abandonné (file saturée après un redémarrage)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleCall } from './reader-call.mjs';

test('fil de lecture : appel expiré sauté sans exécuter la lecture ; à temps → exécuté ; erreur → err', () => {
  let ran = 0; const out = [];
  const reads = { a: x => { ran++; return x * 2; }, boom: () => { throw new Error('KO'); } };
  const post = r => out.push(r), now = () => 1000;
  handleCall({ type: 'call', id: 1, fn: 'a', args: [21], until: 999 }, reads, post, now);
  assert.equal(ran, 0); assert.deepEqual(out.pop(), { type: 'res', id: 1, err: 'expiré' });
  handleCall({ type: 'call', id: 2, fn: 'a', args: [21], until: 1000 }, reads, post, now);
  assert.equal(ran, 1); assert.deepEqual(out.pop(), { type: 'res', id: 2, r: 42, ms: 0 });
  handleCall({ type: 'call', id: 3, fn: 'a', args: [1] }, reads, post, now);   // sans until (ancien appelant) : exécuté
  assert.deepEqual(out.pop(), { type: 'res', id: 3, r: 2, ms: 0 });
  handleCall({ type: 'call', id: 4, fn: 'boom', until: 2000 }, reads, post, now);
  assert.deepEqual(out.pop(), { type: 'res', id: 4, err: 'KO', ms: 0 });
  handleCall({ type: 'other' }, reads, post, now); assert.equal(out.length, 0);
});

test('fil de lecture : le fil principal envoie until = maintenant + 30 s (même délai que son abandon)', () => {
  const s = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(s, /rej\(new Error\('délai dépassé'\)\); \}, LONG_READS\.has\(fn\) \? LONG_READ_MS : 30e3\);\s+calls\.set\(id, \{ res, rej, t \}\); w\.postMessage\(\{ type: 'call', id, fn, args, until: Date\.now\(\) \+ 30e3 \}\)/);
  assert.match(readFileSync(new URL('./hs-reader.mjs', import.meta.url), 'utf8'), /handleCall\(m, READS/);
});
