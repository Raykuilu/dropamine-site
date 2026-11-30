// 30/11 : un push ne lit jamais Blizzard ; un seul run à la fois ; débit lissé ; pause alignée sur celle du relais.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blizzardOff, pace, _resetPace, BUILD_PACE, token, get, BLIZZARD_CALLS } from './build.mjs';
import { pauseAfter429, RELAY_STOP_429 } from '../server/lib.mjs';

test('BLIZZARD=off : aucun appel, ni jeton ni lecture', async () => {
  assert.equal(blizzardOff({ BLIZZARD: 'off' }), true);
  assert.equal(blizzardOff({ BLIZZARD: 'OFF' }), true);
  assert.equal(blizzardOff({ BLIZZARD: 'on' }), false);
  assert.equal(blizzardOff({}), false, 'en local, sans variable : comme avant');
  const keep = { BLIZZARD: process.env.BLIZZARD, BNET_CLIENT_ID: process.env.BNET_CLIENT_ID, BNET_CLIENT_SECRET: process.env.BNET_CLIENT_SECRET }, n = BLIZZARD_CALLS.n;
  process.env.BLIZZARD = 'off'; delete process.env.BNET_CLIENT_ID; delete process.env.BNET_CLIENT_SECRET;   // comme la CI : sans identifiants
  try {
    await assert.rejects(token(), /BLIZZARD=off/);
    await assert.rejects(get('t', 'eu', '/x'), /BLIZZARD=off/);
    assert.equal(BLIZZARD_CALLS.n, n, 'rien compté, rien parti');
  } finally { for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
});

test('débit lissé : un appel tous les 1/PER_SEC, jamais de rafale', async () => {
  _resetPace();
  let t = 1000; const waits = [];
  const now = () => t, sleep = async ms => { waits.push(ms); };
  for (let i = 0; i < 5; i++) await pace(now, sleep);   // 5 appels au même instant
  const gap = 1000 / BUILD_PACE.PER_SEC;
  assert.deepEqual(waits, [gap, 2 * gap, 3 * gap, 4 * gap]);
  assert.ok(BUILD_PACE.PER_SEC <= 4, 'bas');
  t += 10 * gap; waits.length = 0; await pace(now, sleep);
  assert.deepEqual(waits, [], 'après un temps calme : pas d’attente');
  _resetPace();
});

test('workflow : aucun appel Blizzard depuis GitHub, un seul run, réglages sans run', () => {
  const y = readFileSync(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8');
  assert.match(y, /^concurrency:\s*\n\s+group: update-hiscores\s*\n\s+cancel-in-progress: \$\{\{ github\.event_name == 'push' \}\}/m);
  assert.match(y, /BLIZZARD: "off"/);
  assert.doesNotMatch(y, /BNET_CLIENT|check\.mjs|BLIZZARD: \$\{\{/, 'ni identifiants, ni vérification légère, ni lecture conditionnelle');
  const paths = y.match(/paths: \[(.*)\]/)[1];
  assert.doesNotMatch(paths, /settings\.json/, 'un réglage enregistré ne lance plus de run');
  assert.match(paths, /scripts\/\*\*/);
  const items = readFileSync(new URL('./items.mjs', import.meta.url), 'utf8');
  assert.match(items, /await pace\(\)/, 'objets : même rythme');
});

test('429 relayé : notre pause dure au moins les 15 min du relais', () => {
  assert.equal(RELAY_STOP_429, 15 * 60e3);
  assert.equal(pauseAfter429('relay', 60e3), RELAY_STOP_429);
  assert.equal(pauseAfter429('relay', 20 * 60e3), 20 * 60e3, 'Retry-After plus long : gardé');
  assert.equal(pauseAfter429('direct', 60e3), 60e3, 'sans relais : inchangé');
  const c = readFileSync(new URL('../server/crawl.mjs', import.meta.url), 'utf8');
  assert.equal((c.match(/res\.status === 429 \? pauseAfter429\(bnet\.via\)/g) ?? []).length, 2, 'lectures et jeton');
});
