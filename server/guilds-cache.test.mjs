// 10/12 (prod : /hs/guilds?skill=score 26 s au 1er appel, fil de lecture bloqué) : classements de guildes par compétence depuis une
// copie en mémoire lue par tranches (makeGuildSkillCache) ; même résultat que guildSkillList, aucune tranche longue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openCrawlDb } from './crawl.mjs';
import { guildSkillList, makeGuildSkillCache, GUILD_TOP } from './hs-index.mjs';
import { handleCall } from './reader-call.mjs';

let seed = 5; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const pick = a => a[Math.floor(rnd() * a.length)];
function fixture() {
  const db = openCrawlDb(':memory:');
  const ch = db.prepare('INSERT INTO chars (key, region, slug, guild, rs, fetched, data) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const sk = db.prepare('INSERT INTO sk (region, rs, skill, v, key, cls, fac, g1, g7) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const ga = db.prepare('INSERT INTO gagg (key, region, rs, slug, name, faction, n, nf) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const guilds = { eu: [], us: [] };
  for (const region of ['eu', 'us']) for (let g = 0; g < 40; g++) {
    const key = `${region}/g${g}`; guilds[region].push(key);
    for (const rs of [1, 2]) if (rnd() < 0.8) ga.run(key, region, rs, 'g' + g, pick(['Ordre', 'Lumière', 'Ébène', 'Or']) + g, pick(['ALLIANCE', 'HORDE']), 5 + g, pick(['ordre', 'lumiere', 'ebene', 'or']) + g);
  }
  for (let i = 0; i < 1500; i++) {
    const region = rnd() < 0.6 ? 'eu' : 'us', key = `${region}/r/p${i}`, rs = rnd() < 0.7 ? 1 : 2;
    const guild = rnd() < 0.1 ? null : pick(guilds[region].slice(0, 5 + Math.floor(rnd() * 35)));
    const read = rnd() < 0.9;
    ch.run(key, region, 'r', guild, rs, read && rnd() < 0.9 ? 20800 - Math.floor(rnd() * 30) : null, read ? '{}' : null);
    for (const skill of ['score', 'total', 'p185']) if (rnd() < 0.85) {
      const v = skill === 'score' ? Math.round(rnd() * 1000) / 10 + (rnd() < 0.2 ? 0.05 : 0) : Math.floor(rnd() * 20) * 5;   // ex æquo fréquents
      sk.run(region, rs, skill, v, key, 1 + Math.floor(rnd() * 9), pick(['ALLIANCE', 'HORDE', null]), rnd() < 0.5 ? null : Math.floor(rnd() * 5), rnd() < 0.4 ? null : Math.floor(rnd() * 9) - 2);
    }
  }
  return db;
}

test('même résultat que guildSkillList : filtres, tris, recherche, pages, types de royaume', async () => {
  const db = fixture(), c = makeGuildSkillCache(db, { batch: 7 });
  let n = 0;
  for (const region of ['eu', 'us']) for (const skill of ['score', 'total', 'p185', 'absent'])
    for (const o of [{}, { cls: 3 }, { cls: 2, fac: 'HORDE' }, { fac: 'ALLIANCE' }, { fac: 'NEUTRE' }, { sort: 'g1' }, { sort: 'g7', cls: 4 }, { q: 'or' }, { q: 'é', page: 2 },
      { page: 2, per: 10 }, { page: 999 }, { rs: 2 }, { rs: 2, sort: 'g7', fac: 'HORDE' }]) {
      const want = guildSkillList(db, { region, skill, ...o }), got = await c.list({ region, skill, ...o });
      assert.deepEqual(got, want, JSON.stringify({ region, skill, ...o }));
      n++;
    }
  assert.ok(n > 100);
  assert.equal(GUILD_TOP, 10);
});

test('lecture par tranches : rend la main, lots ajustés à la durée des requêtes', async () => {
  const db = fixture();
  let t = 0, yields = 0;
  const clock = () => (t += 3);   // chaque lecture de l'horloge avance de 3 ms : au plus quelques lots par tranche
  const c = makeGuildSkillCache(db, { clock, yieldFn: async () => { yields++; }, sliceMs: 20, batch: 5 });
  const got = await c.list({ region: 'eu', skill: 'score' });
  assert.deepEqual(got, guildSkillList(db, { region: 'eu', skill: 'score' }));
  assert.ok(yields >= 5, `rendu la main ${yields} fois`);
  assert.ok(c.stats.maxSlice <= 30, `tranche max ${c.stats.maxSlice}`);
});

test('copie gardée : pas de relecture avant 10 min ; plus vieille : servie tout de suite et refaite en fond ; 12 copies au plus', async () => {
  const db = fixture();
  let now = 1e9;
  const c = makeGuildSkillCache(db, { now: () => now, max: 3 });
  await c.list({ region: 'eu', skill: 'score' });
  await c.list({ region: 'eu', skill: 'score', cls: 2, page: 2 });
  assert.equal(c.stats.builds, 1);
  db.prepare("DELETE FROM sk WHERE region = 'eu' AND skill = 'score'").run();
  now += 11 * 60e3;
  const stale = await c.list({ region: 'eu', skill: 'score' });
  assert.ok(stale.total > 0, 'ancienne copie servie');
  await new Promise(r => setTimeout(r, 50));
  assert.equal(c.stats.builds, 2, 'refaite en fond');
  assert.equal((await c.list({ region: 'eu', skill: 'score' })).total, 0, 'nouvelle copie');
  for (const s of ['total', 'p185', 'absent', 'x']) await c.list({ region: 'us', skill: s });
  assert.equal(c.size(), 3);
  // la moins récemment lue est retirée la première
  await c.list({ region: 'us', skill: 'p185' });
  await c.list({ region: 'eu', skill: 'total' });
  const b = c.stats.builds;
  await c.list({ region: 'us', skill: 'p185' });
  assert.equal(c.stats.builds, b, 'p185 lue récemment : gardée');
  await c.list({ region: 'us', skill: 'absent' });
  assert.equal(c.stats.builds, b + 1, 'absent : la plus ancienne, retirée');
});

test('fil de lecture : une lecture qui rend une promesse répond à sa fin ; branché sur /hs/guilds?skill=', async () => {
  const out = [], push = r => { const { ms, ...x } = r; assert.equal(typeof ms, 'number'); out.push(x); };   // 15/12 : durée jointe (journal des lectures longues)
  handleCall({ type: 'call', id: 1, fn: 'a', args: [2] }, { a: async x => x * 21 }, push);
  handleCall({ type: 'call', id: 2, fn: 'b', args: [] }, { b: async () => { throw new Error('non'); } }, push);
  handleCall({ type: 'call', id: 3, fn: 'c', args: [] }, { c: () => 7 }, push);
  assert.deepEqual(out, [{ type: 'res', id: 3, r: 7 }]);
  await new Promise(r => setImmediate(r));
  assert.deepEqual(out.slice(1).sort((a, b) => a.id - b.id), [{ type: 'res', id: 1, r: 42 }, { type: 'res', id: 2, err: 'non' }]);
  const src = readFileSync(new URL('./hs-reader.mjs', import.meta.url), 'utf8');
  assert.match(src, /guildSkills: o => guildSkills\(\)\.list\(o\),/);
  assert.match(src, /const guildSkills = \(\) => \(gsc \?\?= makeGuildSkillCache\(base\(\)\)\);/);
  assert.match(src, /setTimeout\(\(\) => \{ try \{ guildSkills\(\)\.warm\(\)/);
});

test('/hs/movers : 30 min en cache sur le serveur (2 min dans le navigateur)', () => {
  const src = readFileSync(new URL('./hs-routes.mjs', import.meta.url), 'utf8');
  assert.match(src, /p === '\/hs\/movers'\) await sendHs\(req, res, url, 1800, /);
  assert.match(src, /sendPublic\(req, res, r\.body, browser \|\| Math\.min\(ttl, 120\), r, browser\);/);
});
