// 03/12 : agrégats des pages classe et région du site (/hs/wrapped-agg)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pctTables } from './wrapped-lib.mjs';
import { makeWrappedAgg, AGG_TOT } from './wrapped-agg.mjs';
import { makeOgRoute } from './wrapped-og.mjs';

const P = (i, o = {}) => ({ key: `eu/p-${i}`, name: 'P' + i, surname: null, level: 60, classId: 1, faction: 'HORDE', gender: 'MALE', guild: { name: 'BRO', slug: 'bro' },
  stats: { deaths: i, fish: i, kills: 1000 + i, critters: i % 7 }, ...o });
const tables = pctTables(Array.from({ length: 100 }, (_, i) => P(i)));

test('agrégats : groupes classe et région, sommes, 5 titres, 50 premiers au Score (décroissant)', () => {
  const a = makeWrappedAgg();
  for (let i = 0; i < 120; i++) a.add(P(i, i >= 100 ? { key: `us/p-${i}`, classId: 8 } : {}), tables, i);
  assert.equal(a.add(P(500, { level: 9 }), tables, 1), false, 'niveau < 10');
  assert.equal(a.add(P(501, { stats: {} }), tables, 1), false, 'sans stats');
  const r = a.result(new Date('2026-12-03T09:00:00Z'));
  assert.equal(r.updated, '2026-12-03T09:00:00.000Z');
  assert.deepEqual(Object.keys(r.groups), ['class:1', 'class:8', 'region:eu', 'region:us']);
  const g = r.groups['class:1'];
  assert.equal(g.n, 100); assert.deepEqual(Object.keys(g.tot), AGG_TOT);
  assert.equal(g.tot.kills, Array.from({ length: 100 }, (_, i) => 1000 + i).reduce((x, y) => x + y)); assert.equal(g.tot.quests, 0);
  assert.ok(g.titles.length >= 1 && g.titles.length <= 5 && g.titles.every(t => t.length === 3 && typeof t[2] === 'number'));
  assert.equal(g.titles.reduce((x, t) => x + t[2], 0) <= 100, true);
  assert.equal(g.top.length, 50); assert.equal(g.top[0].sc, 99); assert.equal(g.top[49].sc, 50);
  assert.deepEqual(Object.keys(g.top[0]), ['k', 'n', 's', 'c', 'l', 'gn', 'sc', 'ti']);
  assert.equal(r.groups['region:us'].n, 20); assert.equal(r.groups['region:us'].top[0].k, 'us/p-119');
  assert.ok(JSON.stringify(r).length < 100e3, 'quelques dizaines de Ko');
});

test('agrégats : sans Score, absent du top mais compté', () => {
  const a = makeWrappedAgg(); a.add(P(99), tables, null);
  const g = a.result().groups['class:1']; assert.equal(g.n, 1); assert.equal(g.top.length, 0);
});

test('route /hs/wrapped-agg : 503 avant le premier calcul, puis le fichier', async () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'agg-')), aggFile = join(dir, 'wrapped-agg.json'), sent = [];
  const route = makeOgRoute({ getCrawl: () => null, send: (res, s) => sent.push(s), cors: {}, validKey: () => true, renderer: { png: async () => Buffer.from('x') }, cacheDir: dir, fs, aggFile });
  const res = () => { const r = { head: null, h: null, body: null, writeHead(s, h) { r.head = s; r.h = h; }, end(b) { r.body = b == null ? b : String(b); } }; return r; };
  await route({ method: 'GET' }, res(), new URL('http://x/hs/wrapped-agg')); assert.deepEqual(sent, [503]);
  fs.writeFileSync(aggFile, JSON.stringify({ updated: 'x', groups: {} }));
  const a = res(); await route({ method: 'GET' }, a, new URL('http://x/hs/wrapped-agg'));
  assert.equal(a.head, 200); assert.equal(a.h['Content-Type'], 'application/json; charset=utf-8'); assert.deepEqual(JSON.parse(a.body).groups, {});
  fs.rmSync(dir, { recursive: true, force: true });
});
