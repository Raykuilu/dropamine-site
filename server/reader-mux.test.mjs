import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FAST_FNS, MID_FNS, makeSlowLog, readerMux } from './reader-mux.mjs';
import { handleCall } from './reader-call.mjs';
import { readFileSync } from 'node:fs';

const fil = nom => ({ call: async fn => `${nom}:${fn}` });
test('trois fils : lectures légères du visiteur sur le rapide, accueil et rangs à part, agrégats sur le normal ; repli si un fil manque', async () => {
  const m = readerMux(fil('r'), fil('l'), fil('a'));
  assert.equal(await m.call('char', 'eu/x'), 'r:char'); assert.equal(await m.call('meDash', []), 'a:meDash'); assert.equal(await m.call('ranks', 'k'), 'a:ranks');
  assert.equal(await readerMux(fil('r'), fil('l')).call('meDash'), 'l:meDash'); assert.equal(await readerMux(fil('r'), null, null).call('ranks'), 'r:ranks');
  assert.equal(await readerMux(null, null, fil('a')).call('marks'), 'a:marks'); assert.equal(await m.call('search', 'a'), 'r:search');
  assert.equal(await m.call('marks', {}), 'l:marks'); assert.equal(await m.call('movers', {}), 'l:movers'); assert.equal(await m.call('guildStats', 'k'), 'l:guildStats');
  assert.equal(await readerMux(null, fil('l')).call('char'), 'l:char'); assert.equal(await readerMux(fil('r'), null).call('marks'), 'r:marks');
  assert.equal(readerMux(null, null), null);
  const src = readFileSync(new URL('./hs-reader.mjs', import.meta.url), 'utf8');
  for (const f of [...FAST_FNS, ...MID_FNS]) assert.match(src, new RegExp(`\\n  ${f}: `), f);
});
test('durée de chaque lecture renvoyée par le fil ; journal des lectures longues', () => {
  let t = 0; const out = []; handleCall({ type: 'call', id: 1, fn: 'x', args: [] }, { x: () => { t += 1500; return 1; } }, r => out.push(r), () => t);
  assert.deepEqual(out[0], { type: 'res', id: 1, r: 1, ms: 1500 });
  const s = makeSlowLog(1000, 2, () => 0); s.add('a', 'marks', 999); s.add('a', 'marks', 2000); s.add('b', 'x', 3000); s.add('b', 'y', 4000);
  assert.deepEqual(s.list.map(x => x.fn), ['x', 'y']);
});

test('mémoire (15/12, garde dépassée) : fils rapide et accueil plafonnés à 64 Mo de tas ; cache de l’historique de l’export gardé à 160 Mo', async () => {
  const s = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(s, /const READER_SMALL = \{ maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 8 \}/);
  assert.equal((s.match(/\{ cacheKb: 4096, fast: true \}, READER_SMALL\)/g) ?? []).length, 2);
  const { EXPORT_HIST_CACHE_KB } = await import('./stats-build.mjs'); assert.equal(EXPORT_HIST_CACHE_KB, 160 * 1024);   // 64 Mo : aucun gain mesuré
});
