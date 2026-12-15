// Classements et guildes (03/12, user : « affiche un loader au lieu de mettre indisponible ») : 40 s d'attente (l'API a mis 30 s), un second essai,
// « Chargement plus long que d'habitude… » après 3 s ; « Données indisponibles » (avec Réessayer) seulement après les 2 essais
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const hsSrc = 'const Stale = { use() {}, uses: () => false, mark() {}, clear() {}, reset() {} }, HsKeep = { get: () => null, put() {} };\n' + app.slice(app.indexOf('const Hs = (() => {'), app.indexOf('\n})();\n', app.indexOf('const Hs = (() => {')) + 6);
const makeHs = fetchImpl => {
  const times = [];
  const Hs = new Function('fetch', 'API', 'tmo', 'rkMeta', 'rkStatic', 'setTimeout', hsSrc + 'return Hs;')(fetchImpl, 'https://api.x', ms => { times.push(ms); return {}; }, async () => null, () => null, (fn, ms) => { times.push('pause ' + ms); fn(); });
  return { Hs, times };
};
const ok = body => ({ ok: true, json: async () => body }), ko = status => ({ ok: false, status });

test('classement : 40 s d’attente (l’API a mis 30 s), un second essai après une erreur réseau, un délai ou un 5xx', async () => {
  let n = 0;
  const { Hs, times } = makeHs(async () => (++n === 1 ? Promise.reject(new Error('délai')) : ok({ rows: [] })));
  assert.deepEqual(await Hs.get('/hs/guilds?r=eu&m=avg&pg=1&per=50'), { rows: [] });
  assert.equal(n, 2); assert.deepEqual(times, [40e3, 'pause 0', 40e3], 'délai ou réseau : second essai aussitôt');
  let m = 0;
  const b = makeHs(async () => (++m === 1 ? ko(502) : ok({ rows: [1] })));
  assert.deepEqual(await b.Hs.get('/hs/rank?r=eu&skill=score&rs=1&pg=1&per=50'), { rows: [1] });
  assert.equal(m, 2);
  assert.ok(b.times.includes('pause 3000'), '502 : 3 s avant le second essai');
});

test('deux échecs : erreur (le site affiche alors « indisponible » et Réessayer) ; 404 : pas de second essai ; autres routes : 12 s, un essai', async () => {
  let n = 0;
  const { Hs } = makeHs(async () => { n++; return ko(503); });
  await assert.rejects(Hs.get('/hs/rank?r=eu&skill=score&rs=1&pg=1&per=50'));
  assert.equal(n, 2);
  let k = 0;
  const b = makeHs(async () => { k++; return ko(404); });
  await assert.rejects(b.Hs.get('/hs/rank?r=eu&skill=zz&rs=1&pg=1&per=50'));
  assert.equal(k, 1);
  let c = 0;
  const d = makeHs(async () => { c++; return ko(500); });
  await assert.rejects(d.Hs.get('/hs/char?k=eu%2Fa-b'));
  assert.equal(c, 1); assert.deepEqual(d.times, [12e3]);
});

test('squelette puis anneau discret après 3 s ; échec : anneau et relance automatique, aucun texte d’erreur (15/12)', () => {
  assert.ok(app.includes("box.innerHTML = pageSkel('rank');\n    slowNote(box);") && app.includes("box.innerHTML = pageSkel('guild');\n    slowNote(box);"), 'aussi quand le squelette était déjà posé');
  assert.ok(!app.includes("panel.innerHTML = head + pageSkel('guild');"), 'page d’une guilde : plus de squelette (15/12)');
  assert.ok(app.includes("box.innerHTML = failed(true); });   // après 2 essais"));
  assert.equal((app.match(/failed\(true\)/g) || []).length, 2, 'classements, guildes (la page d’une guilde ne bloque plus)');
  assert.ok(app.includes("const failed = () => waitBox('list');") && app.includes("ldWait: ['Loading…', 'Chargement…']") && !app.includes('Taking longer than usual'));
  assert.match(app, /const STEPS = \[2e3, 4e3, 8e3, 16e3\]/); assert.match(app, /setTimeout\(fire, limited\(\) \? 60e3 : STEPS\[n\+\+\] \?\? 30e3\)/);
});

test('slowNote : la ligne apparaît après 3 s si le squelette est encore là, une seule fois ; liste arrivée : rien', () => {
  const s = app.indexOf('function slowNote(box) {'), src = app.slice(s, app.indexOf('\n}\n', s) + 2);
  const timers = [];
  const slowNote = new Function('setTimeout', 't', src + 'return slowNote;')((fn, ms) => { timers.push([fn, ms]); return timers.length; }, k => k);
  const box = (skel) => ({ html: '', skel, querySelector(q) { return q === '.ld-slow' ? (this.html.includes('ld-slow') || null) : q.includes('gpv-head') ? null : (this.skel || null); }, insertAdjacentHTML(_, h) { this.html = h + this.html; } });
  const a = box(true);
  slowNote(a); slowNote(a);
  assert.equal(timers.length, 1, 'une seule attente par boîte'); assert.equal(timers[0][1], 3e3);
  timers[0][0]();
  assert.ok(a.html.includes('class="ld-slow"') && a.html.includes('aria-label="ldWait"') && !a.html.includes('ldSlow'));
  const b = box(false);
  slowNote(b); timers[1][0]();
  assert.equal(b.html, '', 'liste déjà arrivée : pas de ligne');
});

test('page d’une guilde : /hs/guild a la même attente (40 s, second essai) ; en-tête connu par la liste tout de suite', async () => {
  let n = 0;
  const { Hs, times } = makeHs(async () => (++n === 1 ? ko(503) : ok({ name: 'Banished' })));
  assert.deepEqual(await Hs.get('/hs/guild?k=eu%2Fbanished&full=1'), { name: 'Banished' });
  assert.deepEqual(times, [40e3, 'pause 3000', 40e3]);
  assert.ok(app.includes('Hs.get(gpath).then(j => { GWAIT.delete(gpath);'));
  // guildPreHead : la ligne de la liste par total d'abord (rang), sinon une autre liste (sans rang)
  const s = app.indexOf('function guildPreHead(gk) {'), src = app.slice(s, app.indexOf('\n}\n', s) + 2);
  const mk = lists => new Function('Hs', 'state', 't', 'esc', 'fmt', 'ord', 'rsLabel', src + 'return guildPreHead;')(
    { find: ok => { for (const l of lists) for (const row of l.rows) if (ok(row, l)) return { row, list: l }; return null; } },
    { region: 'eu', g: 'banished' }, k => k, x => String(x), x => String(x), x => '#' + x, x => 'rs' + x);
  const row = { key: 'eu/banished', slug: 'banished', name: 'Banished', faction: 'HORDE', n: 120, l60: 80, total: 456789, r: 7 };
  const h = mk([{ m: 'avg', rs: 1, rows: [{ ...row, r: 2 }] }, { m: 'total', rs: 1, rows: [row] }])('eu/banished');
  assert.ok(h.includes('<h2>Banished</h2>') && h.includes('Horde') && h.includes('456789') && h.includes('#7') && h.includes('120') && h.includes('80'));
  const h2 = mk([{ skill: 'score', rs: 1, rows: [{ key: 'eu/banished', slug: 'banished', name: 'banished', faction: null, members: null, n: 30, v: 91 }] }])('eu/banished');
  assert.ok(h2.includes('<h2>banished</h2>') && !h2.includes('#') && !h2.includes('Horde') && h2.includes('30'));
  assert.equal(mk([])('eu/banished'), '', 'rien de connu : squelette seul');
});
