import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { openCrawlDb, saveChar, metaStamp } from './crawl.mjs';
import { rankList, guildSkillList } from './hs-index.mjs';
import { writeRanksGz, lightP, rankSkills } from './ranks-export.mjs';
import { hsRoutes } from './hs-routes.mjs';

const P = (key, o = {}) => ({ key, region: key.split('/')[0], slug: key.split('/')[1], name: key.split('/')[1].split('-')[0], surname: 'zed', classId: 1, raceId: 1,
  faction: 'ALLIANCE', guild: { name: 'Les Gens', slug: 'les-gens', id: 9 }, rulesetId: 1, level: 60, total: 1000, defense: 300, history: [{ d: '2026-11-20', t: 1 }],
  weaponList: [{ id: 'swords', rank: 300, est: true, extra: 1 }], professions: [{ id: 186, skill: 150, max: 300, name: 'x' }], parts: { professions: 150 },
  stats: { hk: 30, pvpDeaths: 10, duelsWon: 2, other: 5 }, complete: true, loots: [1, 2, 3], dropamine: { collection: { x: 1, y: 2, list: [1] }, pvp: { honorWeek: 4, x: 1 } }, ...o });

test('fiche allégée : seulement les champs convenus avec DEV SITE', () => {
  const p = lightP(P('eu/a-b'));
  assert.equal(p.history, undefined); assert.equal(p.loots, undefined); assert.equal(p.defense, undefined);
  assert.deepEqual(p.guild, { name: 'Les Gens', slug: 'les-gens' });
  assert.deepEqual(p.weaponList, [{ id: 'swords', rank: 300, est: true }]);
  assert.deepEqual(p.professions, [{ id: 186, skill: 150, max: 300 }]);
  assert.deepEqual(p.stats, { hk: 30, pvpDeaths: 10, duelsWon: 2 });
  assert.deepEqual(p.dropamine, { collection: { x: 1, y: 2 }, pvp: { honorWeek: 4 } });
  assert.equal(p.key, 'eu/a-b'); assert.equal(p.complete, true);
});

test('ranks.gz : mêmes lignes que /hs/rank, vrai total, at = meta ranksAt', async () => {
  const db = openCrawlDb(':memory:'), today = 20785;
  for (let i = 0; i < 7; i++) saveChar(db, P(`eu/n${i}-x`, { total: 1000 + i * 10 }), today);
  saveChar(db, P('us/g-h', { total: 2400, rulesetId: 2 }), today);
  metaStamp(db, 'ranksAt', Date.parse('2026-12-03T12:50:00Z'));
  const dir = mkdtempSync(join(tmpdir(), 'ranks-')), file = join(dir, 'ranks.gz');
  const r = await writeRanksGz(db, file, { top: 5 });
  assert.equal(r.at, '2026-12-03T12:50:00.000Z');
  assert.ok(!existsSync(file + '.tmp'));
  const j = JSON.parse(gunzipSync(readFileSync(file)).toString());
  assert.equal(j.v, 1); assert.equal(j.at, r.at); assert.equal(j.top, 5); assert.equal(j.def.eu, 1);
  const tot = j.rank.find(x => x.r === 'eu' && x.rs === 1 && x.skill === 'total');
  assert.equal(tot.total, 7); assert.equal(tot.rows.length, 5);
  const api = rankList(db, { region: 'eu', rs: 1, skill: 'total', per: 5 });
  assert.deepEqual(tot.rows.map(x => [x.r, x.v, x.at, x.pre, x.g1, x.g7, x.p.key]), api.rows.map(x => [x.r, x.v, x.at, x.pre, x.g1, x.g7, x.p.key]));
  assert.equal(tot.rows[0].p.history, undefined);
  assert.ok(j.rank.every(x => !x.skill.startsWith('~')), 'jamais les estimées');
  assert.deepEqual(new Set(j.rank.filter(x => x.r === 'eu' && x.rs === 1).map(x => x.skill)), new Set(rankSkills(db, 'eu', 1)));
  assert.ok(Array.isArray(j.guilds) && j.guilds.some(x => x.m === 'avg'));
  const gs = j.guildSkills.find(x => x.r === 'eu' && x.rs === 1 && x.skill === 'total');
  assert.deepEqual(gs.rows, guildSkillList(db, { region: 'eu', rs: 1, skill: 'total', per: 5 }).rows);
});

test('/hs/ranks.gz : 404 sans fichier, sinon le fichier tel quel avec ETag', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ranks-')), file = join(dir, 'ranks.gz');
  const sent = [];
  const route = hsRoutes({ getCrawl: () => ({ call: async () => null }), send: (res, code, body) => sent.push({ code, body }), cors: {}, validKey: () => true, regions: ['eu', 'us'], ranksFile: file });
  const mkRes = () => { const r = { head: null, chunks: [], writeHead(c, h) { this.head = { c, h }; }, write(b) { this.chunks.push(b); return true; }, end(b) { if (b) this.chunks.push(b); this.done?.(); },
    on() { return this; }, once() { return this; }, emit() { return true; }, removeListener() { return this; }, destroy() {} }; return r; };
  await route({ method: 'GET', headers: {} }, mkRes(), new URL('http://x/hs/ranks.gz'));
  assert.equal(sent[0].code, 404);
  writeFileSync(file, Buffer.from('abc'));
  const res = mkRes(); const ended = new Promise(r => { res.done = r; });
  await route({ method: 'GET', headers: {} }, res, new URL('http://x/hs/ranks.gz'));
  await ended;
  assert.equal(res.head.c, 200); assert.equal(res.head.h['Content-Type'], 'application/gzip'); assert.equal(res.head.h['Content-Length'], 3);
  assert.equal(Buffer.concat(res.chunks).toString(), 'abc');
  const res2 = mkRes();
  await route({ method: 'GET', headers: { 'if-none-match': res.head.h.ETag } }, res2, new URL('http://x/hs/ranks.gz'));
  assert.equal(res2.head.c, 304);
});
