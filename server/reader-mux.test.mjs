import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FAST_FNS, makeSlowLog, readerMux } from './reader-mux.mjs';
import { handleCall } from './reader-call.mjs';
import { readFileSync } from 'node:fs';

const fil = nom => ({ call: async fn => `${nom}:${fn}` });
test('deux fils : lectures du visiteur sur le rapide, agrégats sur l’autre ; repli si un fil manque', async () => {
  const m = readerMux(fil('r'), fil('l'));
  assert.equal(await m.call('char', 'eu/x'), 'r:char'); assert.equal(await m.call('meDash', []), 'r:meDash'); assert.equal(await m.call('search', 'a'), 'r:search');
  assert.equal(await m.call('marks', {}), 'l:marks'); assert.equal(await m.call('movers', {}), 'l:movers'); assert.equal(await m.call('guildStats', 'k'), 'l:guildStats');
  assert.equal(await readerMux(null, fil('l')).call('char'), 'l:char'); assert.equal(await readerMux(fil('r'), null).call('marks'), 'r:marks');
  assert.equal(readerMux(null, null), null);
  const src = readFileSync(new URL('./hs-reader.mjs', import.meta.url), 'utf8');
  for (const f of FAST_FNS) assert.match(src, new RegExp(`\\n  ${f}: `), f);
});
test('durée de chaque lecture renvoyée par le fil ; journal des lectures longues', () => {
  let t = 0; const out = []; handleCall({ type: 'call', id: 1, fn: 'x', args: [] }, { x: () => { t += 1500; return 1; } }, r => out.push(r), () => t);
  assert.deepEqual(out[0], { type: 'res', id: 1, r: 1, ms: 1500 });
  const s = makeSlowLog(1000, 2, () => 0); s.add('a', 'marks', 999); s.add('a', 'marks', 2000); s.add('b', 'x', 3000); s.add('b', 'y', 4000);
  assert.deepEqual(s.list.map(x => x.fn), ['x', 'y']);
});
