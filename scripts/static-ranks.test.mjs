// Classements statiques (03/12) : découpage de /hs/ranks.gz en pages de 50 (top 1000), lignes allégées, build jamais bloqué
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { splitRanks, slimPlayer, writeStaticRanks, RK } from './static-ranks.mjs';

const P = i => ({ key: `eu/p${i}-x`, region: 'eu', slug: `p${i}-x`, name: 'P' + i, surname: 'X', classId: 11, raceId: 4, gender: 'MALE', faction: 'HORDE',
  guild: { name: 'G', slug: 'g', id: 9 }, level: 60, rulesetId: 1, total: 2000, max: 2460, parts: { level: 60, combat: 900, professions: 1040 },
  professions: [{ id: 165, name: 'LW', skill: 300, max: 300, recipes: 99 }, { id: 393, skill: 280, max: 300 }],
  stats: { hk: 10, pvpDeaths: 5, duelsWon: 3, duelsLost: 1, fish: 200 }, weaponList: [{ id: 'swords', rank: 300 }], history: [{ d: '2026-12-01' }] });
const AT = new Date(Date.now() - 3600e3).toISOString();   // il y a une heure : « moins d'un jour »
const SRC = { v: 1, at: AT, guildsAt: AT, top: 1000, def: { eu: 1, us: 2 },
  rank: [
    { r: 'eu', rs: 1, skill: 'score', total: 92913, rows: Array.from({ length: 1000 }, (_, i) => ({ r: i + 1, v: 99 - i / 100, p: P(i) })) },
    { r: 'eu', rs: 1, skill: 'p165', total: 120, rows: Array.from({ length: 120 }, (_, i) => ({ r: i + 1, v: 300, p: P(i) })) },
    { r: 'eu', rs: 1, skill: '../x', total: 1, rows: [] },
    { r: 'xx', rs: 1, skill: 'score', total: 1, rows: [] },
  ],
  guilds: [{ r: 'us', rs: 2, m: 'avg', total: 70, rows: Array.from({ length: 70 }, (_, i) => ({ r: i + 1, v: 50, g: { name: 'G' + i } })) }],
  guildSkills: [{ r: 'eu', rs: 1, skill: 'defense', total: 30, rows: Array.from({ length: 30 }, (_, i) => ({ r: i + 1, v: 290, g: { name: 'G' + i } })) },
    { r: 'eu', rs: 1, m: 'avg', total: 1, rows: [] }] };

test('découpage : pages de 50 jusqu’à 1000, vrai total et nombre de pages, en-tête de l’API', () => {
  const { files, meta } = splitRanks(SRC);
  assert.equal(files.size, 20 + 3 + 2 + 1);
  const p1 = JSON.parse(files.get('c/eu/1/score/1.json')), p20 = JSON.parse(files.get('c/eu/1/score/20.json'));
  assert.equal(p1.rows.length, 50); assert.equal(p1.rows[0].r, 1); assert.equal(p20.rows.at(-1).r, 1000);
  assert.deepEqual([p1.region, p1.rs, p1.skill, p1.total, p1.page, p1.per, p1.pages, p1.me, p1.st], ['eu', 1, 'score', 92913, 1, 50, 1859, null, AT]);
  assert.equal(JSON.parse(files.get('c/eu/1/p165/3.json')).rows.length, 20);
  assert.equal(JSON.parse(files.get('g/us/2/m-avg/2.json')).rows.length, 20);
  assert.deepEqual(meta.lists, { 'c/eu/1/score': 20, 'c/eu/1/p165': 3, 'g/us/2/m-avg': 2, 'g/eu/1/defense': 1 }, 'noms et régions douteux écartés');
  assert.deepEqual(meta.def, { eu: 1, us: 2 });
  assert.equal(meta.at, AT);
});

test('lignes allégées : ni historique ni recettes ni stats inutiles ; ce que la compétence affiche', () => {
  const s = slimPlayer(P(1), 'score');
  assert.equal(s._s, 1); assert.deepEqual(s.guild, { name: 'G', slug: 'g' });
  for (const k of ['history', 'professions', 'stats', 'weaponList', 'parts', 'slug', 'rulesetId', 'class', 'fetched']) assert.equal(s[k], undefined, k);
  assert.deepEqual(slimPlayer(P(1), 'p165').professions, [{ id: 165, skill: 300, max: 300 }]);
  assert.deepEqual(slimPlayer(P(1), 'kd').stats, { hk: 10, pvpDeaths: 5 });
  assert.deepEqual(slimPlayer(P(1), 'duels').stats, { duelsWon: 3, duelsLost: 1 });
  assert.deepEqual(slimPlayer(P(1), 'total').parts, P(1).parts);
  const full = JSON.stringify(P(1)).length, slim = JSON.stringify(s).length;
  assert.ok(slim < full / 2.5, `${slim} contre ${full}`);
});

test('ranks.gz sans « at » : refusé', () => {
  assert.throws(() => splitRanks({ rank: [] }), /at/);
});

const fakeFetch = (routes) => async url => {
  const k = Object.keys(routes).find(x => url.endsWith(x)); const v = k && routes[k];
  if (v == null) return { ok: false, status: 404 };
  return { ok: true, json: async () => v, arrayBuffer: async () => v };
};

test('build : découpe, garde le découpage si « at » n’a pas changé, ne lève jamais', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rk-'));
  try {
    const gz = gzipSync(JSON.stringify(SRC));
    const ok = await writeStaticRanks(root, { fetchImpl: fakeFetch({ '/hs/status': { ranks: { at: AT } }, '/hs/ranks.gz': gz }), log: () => {} });
    assert.match(ok, /26 page/);
    const meta = JSON.parse(await readFile(join(root, RK.dir, 'meta.json'), 'utf8'));
    assert.equal(meta.at, AT);
    // même at : pas de téléchargement
    let asked = false;
    const same = await writeStaticRanks(root, { fetchImpl: async url => { if (url.endsWith('ranks.gz')) asked = true; return fakeFetch({ '/hs/status': { ranks: { at: AT } } })(url); }, log: () => {} });
    assert.match(same, /inchangés/); assert.equal(asked, false);
    // serveur muet ou export cassé : rien ne lève ; ceux d'il y a moins d'un jour restent
    assert.match(await writeStaticRanks(root, { fetchImpl: async () => { throw new Error('réseau'); }, log: () => {} }), /restent|API/);
    assert.match(await writeStaticRanks(root, { fetchImpl: fakeFetch({ '/hs/status': { ranks: { at: new Date().toISOString() } }, '/hs/ranks.gz': Buffer.from('pas du gzip') }), log: () => {} }), /erreur/);
    assert.ok(existsSync(join(root, RK.dir, 'c/eu/1/score/1.json')), 'une erreur ne détruit pas le découpage publié');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('build : /hs/status.ranks.at nul (avant le premier calcul) → pas de téléchargement, pas de fichier', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rk-'));
  try {
    let asked = false;
    const msg = await writeStaticRanks(root, { fetchImpl: async url => { if (url.endsWith('ranks.gz')) asked = true; return fakeFetch({ '/hs/status': { ranks: { at: null } }, '/hs/ranks.gz': gzipSync(JSON.stringify(SRC)) })(url); }, log: () => {} });
    assert.match(msg, /API/); assert.equal(asked, false); assert.ok(!existsSync(join(root, RK.dir, 'meta.json')));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('build : découpage de plus d’un jour et serveur absent → retiré (le site lit l’API)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rk-'));
  try {
    await mkdir(join(root, RK.dir), { recursive: true });
    await writeFile(join(root, RK.dir, 'meta.json'), JSON.stringify({ at: '2026-11-30T00:50:00Z', lists: {} }));
    assert.match(await writeStaticRanks(root, { fetchImpl: fakeFetch({}), log: () => {} }), /API/);
    assert.ok(!existsSync(join(root, RK.dir)));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('build.mjs et le workflow : appel protégé, cache Actions, fichiers jamais versionnés', () => {
  const b = readFileSync(new URL('./build.mjs', import.meta.url), 'utf8'), w = readFileSync(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8');
  assert.ok(b.includes("try { const { writeStaticRanks } = await import('./static-ranks.mjs'); console.log(await writeStaticRanks(ROOT)); }"));
  assert.ok(w.includes('actions/cache/restore@v4') && w.includes('actions/cache/save@v4') && w.includes('restore-keys: rk-'));
  assert.ok(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8').includes('site/data/rk/'));
});

test('site : fichier statique d’abord pour une page simple du top 1000, l’API pour tout le reste', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const src = app.slice(app.indexOf('function rkStatic(path, m) {'), app.indexOf('\n}\n', app.indexOf('function rkStatic(path, m) {')) + 2);
  const rkStatic = new Function(src + 'return rkStatic;')();
  const { meta } = splitRanks(SRC);
  assert.equal(rkStatic('/hs/rank?r=eu&skill=score&rs=1&pg=1&per=50', meta), 'data/rk/c/eu/1/score/1.json');
  assert.equal(rkStatic('/hs/rank?r=eu&skill=score&pg=20&per=50', meta), 'data/rk/c/eu/1/score/20.json', 'sans type : celui que le serveur choisit (def)');
  assert.equal(rkStatic('/hs/guilds?r=us&rs=2&m=avg&pg=2&per=50', meta), 'data/rk/g/us/2/m-avg/2.json');
  for (const p of ['/hs/rank?r=eu&skill=score&rs=1&pg=21&per=50', '/hs/rank?r=eu&skill=score&rs=1&cls=11&pg=1&per=50', '/hs/rank?r=eu&skill=score&rs=1&sort=g1&pg=1&per=50',
    '/hs/rank?r=eu&skill=score&rs=1&pg=1&per=50&k=eu%2Fa-b', '/hs/rank?r=eu&skill=score&rs=1&pg=1&per=10', '/hs/rank?r=eu&skill=kd&rs=1&pg=1&per=50',
    '/hs/rank?r=eu&skill=wswords&rs=1&pg=1&per=50&est=1', '/hs/guilds?r=us&rs=2&m=avg&fac=HORDE&pg=1&per=50', '/hs/char?k=eu%2Fa-b'])
    assert.equal(rkStatic(p, meta), null, p);
  assert.equal(rkStatic('/hs/rank?r=eu&skill=score&rs=1&pg=1&per=50', null), null, 'sans meta.json : API');
  assert.ok(app.includes('.catch(api) : api(); })'), 'fichier manquant ou illisible : l’API');
  assert.ok(app.includes("|| p._s) continue;"), 'lignes allégées jamais mêlées aux fiches');
  assert.ok(app.includes("${t('rkBandSub')}${rkUpd(j)}") && app.includes("rkUpd: ['Rankings updated at {h}', 'Classement mis à jour à {h}']"));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) assert.ok(JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui.rkUpd?.includes('{h}'), l);
});
