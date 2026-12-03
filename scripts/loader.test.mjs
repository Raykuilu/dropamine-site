// Classements et guildes (03/12, user : « affiche un loader au lieu de mettre indisponible ») : 40 s d'attente (l'API a mis 30 s), un second essai,
// « Chargement plus long que d'habitude… » après 3 s ; « Données indisponibles » (avec Réessayer) seulement après les 2 essais
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const hsSrc = app.slice(app.indexOf('const Hs = (() => {'), app.indexOf('\n})();\n', app.indexOf('const Hs = (() => {')) + 6);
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

test('squelette avec « chargement plus long que d’habitude… » après 3 s ; « indisponible » avec Réessayer, en 7 langues', () => {
  assert.ok(app.includes("box.innerHTML = pageSkel('rank');\n    slowNote(box);") && app.includes("box.innerHTML = pageSkel('guild');\n    slowNote(box);"), 'aussi quand le squelette était déjà posé');
  assert.ok(app.includes("box.innerHTML = failed(true); });   // après 2 essais"));
  assert.equal((app.match(/failed\(true\)/g) || []).length, 2, 'classements et guildes');
  assert.ok(app.includes('data-retry="list"') && app.includes("ldSlow: ['Taking longer than usual…', 'Chargement plus long que d’habitude…']"));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) assert.ok(JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui.ldSlow, l);
});

test('slowNote : la ligne apparaît après 3 s si le squelette est encore là, une seule fois ; liste arrivée : rien', () => {
  const s = app.indexOf('function slowNote(box) {'), src = app.slice(s, app.indexOf('\n}\n', s) + 2);
  const timers = [];
  const slowNote = new Function('setTimeout', 't', src + 'return slowNote;')((fn, ms) => { timers.push([fn, ms]); return timers.length; }, k => k);
  const box = (skel) => ({ html: '', skel, querySelector(q) { return q === '.ld-slow' ? (this.html.includes('ld-slow') || null) : (this.skel || null); }, insertAdjacentHTML(_, h) { this.html = h + this.html; } });
  const a = box(true);
  slowNote(a); slowNote(a);
  assert.equal(timers.length, 1, 'une seule attente par boîte'); assert.equal(timers[0][1], 3e3);
  timers[0][0]();
  assert.ok(a.html.includes('class="ld-slow"') && a.html.includes('ldSlow'));
  const b = box(false);
  slowNote(b); timers[1][0]();
  assert.equal(b.html, '', 'liste déjà arrivée : pas de ligne');
});
