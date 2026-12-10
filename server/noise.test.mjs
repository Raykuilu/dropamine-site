// 10/12 (CHEF : « trop d'erreurs constamment ») : échecs passagers sans erreur, relay = 0 voulu sans alerte au démarrage, verrou 5 s
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transientErr } from './crawl.mjs';

test('échecs passagers : verrou SQLite et délai dépassé ; un vrai échec reste une erreur', () => {
  assert.ok(transientErr(new Error('database is locked')));
  assert.ok(transientErr(new Error('The operation was aborted due to timeout')));
  const t = new Error('x'); t.name = 'TimeoutError'; assert.ok(transientErr(t));
  assert.ok(!transientErr(new Error('Blizzard 404')));
  assert.ok(!transientErr(new Error('SQLITE_CORRUPT')));
});
test('relay = 0 enregistré : info au démarrage, alerte gardée sur changement ; WAL en info ; verrou 5 s', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /const quiet = first && raw === '0';/);
  assert.match(src, /if \(!on && bnet\.configured && !quiet\) decide\(/);
  assert.match(src, /PRAGMA busy_timeout = 5000/);
  assert.match(src, /if \(transientErr\(err\)\) \{/);
});
test('pause Blizzard : une alerte par épisode, les suivantes en info', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.match(src, /const first = Date\.now\(\) > brkLogUntil; brkLogUntil = brk\.until \+ 60e3; \(first \? log\.warn : log\.info \?\? log\.warn\)\(`Blizzard : /);
});
test('battement : pas de faux gel au démarrage', () => {
  const src = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('beatAt = Date.now(); timers.push(setInterval(beat, BEAT_MS));'));
});
