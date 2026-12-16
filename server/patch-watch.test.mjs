import test from 'node:test';
import assert from 'node:assert/strict';
import { makePatchWatch, htmlLines, detect, PATCH_WATCH } from './patch-watch.mjs';
import { makeWclDps } from './wcl-dps.mjs';

const TUNING = '<p>With scheduled weekly maintenance next week, we’re looking to improve the healing of three classes.</p><h2>Classes</h2><h3>Paladin</h3><ul><li>Holy Shock base healing increased by 100%.</li><li>Holy: Flash of Light bonus increased by 100%.</li></ul><h3>Priest</h3><ul><li>Shadow Priest damage increased by 5%.</li></ul><h3>Shaman</h3><ul><li>Chain Heal healing increased by 20%.</li></ul>';
const list = topics => ({ topic_list: { topics } });
function fakeFetch(map) { const calls = []; return { calls, fn: async url => { calls.push(url); const v = map[url]; if (v === undefined) return { ok: false, status: 404 }; return { ok: true, json: async () => v }; } }; }

test('patch-watch : détection des classes et des spés (sans deviner une spé dans « Holy Shock »)', () => {
  const d = detect(htmlLines(TUNING));
  assert.deepEqual(Object.keys(d).sort(), ['Paladin', 'Priest', 'Shaman']);
  assert.deepEqual([...d.Paladin.specs], ['Holy'], '« Holy: » en tête de ligne, pas « Holy Shock »');
  assert.deepEqual([...d.Priest.specs], ['Shadow']); assert.deepEqual([...d.Shaman.specs], []);
  assert.ok(d.Paladin.lines.some(l => l.includes('100%')));
});

test('patch-watch : seuls les sujets du staff donnent des propositions « à valider » ; chaque sujet lu une fois', async () => {
  const T = PATCH_WATCH.TOPIC;
  const f = fakeFetch({ [PATCH_WATCH.LIST]: list([{ id: 1, created_at: '2026-12-12T10:00:00Z', title: 'Class Tuning' }, { id: 2, created_at: '2026-12-15T10:00:00Z', title: 'Hunters are in an awful place' }]),
    [T + '1.json']: { title: 'WoW Forever Class Tuning Incoming - December 15', created_at: '2026-12-12T10:00:00Z', post_stream: { posts: [{ staff: true, cooked: TUNING }] } },
    [T + '2.json']: { title: 'x', post_stream: { posts: [{ staff: false, cooked: '<p>Hunter Survival is bad, nerf Mage 50%</p>' }] } } });
  let saved = null; const w = makePatchWatch({ fetchImpl: f.fn, save: s => { saved = JSON.parse(JSON.stringify(s)); } });
  await w.run();
  const items = w.list().items;
  assert.deepEqual(items.map(i => i.id).sort(), ['1-Paladin-Holy', '1-Priest-Shadow', '1-Shaman']);
  assert.ok(items.every(i => i.status === 'pending' && i.pct === null && i.patchDate === '2026-12-12'));
  assert.deepEqual(w.estimates(), [], 'rien de public sans validation');
  const n = f.calls.length; await w.run(); assert.equal(f.calls.length, n + 1, 'seule la liste est relue'); assert.ok(saved.seen.includes(2));
});

test('patch-watch : valider avec un % (et la spé si absente), rejeter ; estimations publiques avec measuredPct', async () => {
  const T = PATCH_WATCH.TOPIC;
  const f = fakeFetch({ [PATCH_WATCH.LIST]: list([{ id: 1, created_at: '2026-12-12' }]), [T + '1.json']: { title: 't', created_at: '2026-12-12', post_stream: { posts: [{ staff: true, cooked: TUNING }] } } });
  const w = makePatchWatch({ fetchImpl: f.fn }); await w.run();
  assert.deepEqual(w.decide('1-Shaman', { action: 'validate', pct: 8 }), { error: 'spec' });
  assert.deepEqual(w.decide('1-Shaman', { action: 'validate', pct: 8, spec: 'Mage' }), { error: 'spec' });
  assert.equal(w.decide('1-Shaman', { action: 'validate', pct: 8, spec: 'Restoration' }).item.status, 'validated');
  assert.deepEqual(w.decide('1-Priest-Shadow', { action: 'validate', pct: 'x' }), { error: 'pct' });
  assert.equal(w.decide('1-Paladin-Holy', { action: 'reject' }).item.status, 'rejected');
  assert.deepEqual(w.decide('zzz', { action: 'reject' }), { error: 'inconnue' });
  assert.deepEqual(w.estimates(() => 6.5), [{ class: 'Shaman', spec: 'Restoration', pct: 8, patchDate: '2026-12-12', source: T + '1', measuredPct: 6.5 }]);
});

test('patch-watch : forum en erreur → noté, sans exception', async () => {
  const w = makePatchWatch({ fetchImpl: async () => ({ ok: false, status: 503 }) }); await w.run(); assert.match(w.list().err, /HTTP 503/);
});

test('wcl-dps : measured() compare le dernier jour avant le patch à un jour au moins 2 jours après', () => {
  const hist = { '2026-12-10': { hyjal: { EU: { 'Shaman/Restoration': 100 }, US: { 'Shaman/Restoration': 100 } } }, '2026-12-13': { hyjal: { EU: { 'Shaman/Restoration': 120 } } }, '2026-12-15': { hyjal: { EU: { 'Shaman/Restoration': 110 }, US: { 'Shaman/Restoration': 106 } } } };
  const d = makeWclDps({ client: { gql: async () => ({}) }, load: () => ({ v: 2, hist }) });
  assert.equal(d.measured({ class: 'Shaman', spec: 'Restoration', patchDate: '2026-12-12' }), 8);
  assert.equal(d.measured({ class: 'Shaman', spec: 'Restoration', patchDate: '2026-12-14' }), null, 'pas encore 2 jours de logs après');
});

test('server.mjs : veilleur branché, routes admin protégées (401 / 403), /hs/dps n’expose que les estimations validées', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /'\/admin\/streamers', '\/admin\/patches', '\/admin\/patches\/decide'\]\.includes/);
  for (const p of ['/admin/patches\' && req.method === \'GET\'', '/admin/patches/decide\' && req.method === \'POST\'']) {
    const i = src.indexOf(p); assert.ok(i > 0, p); const blk = src.slice(i, i + 400);
    assert.match(blk, /if \(!s\) return send\(res, 401/); assert.match(blk, /if \(!isAdmin\(s\)\) return send\(res, 403/);
  }
  assert.match(src, /estimates: PATCHW\.estimates\(x => WCLD\.measured\(x\)\)/);
});
