// Accueil 2 (14/12) : ligne d'actu par règles, admins d'abord, images déjà faites, textes en 7 langues, rien de perdu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
const read = f => readFileSync(new URL('../site/' + f, import.meta.url), 'utf8');
const app = read('app.js'), html = read('index.html'), css = read('style.css');
const cut = (a, b) => { const i = app.indexOf(a), j = app.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return app.slice(i, j); };
const homeNews = new Function(cut('const EVENTS = ', 'const Home2 = ') + '; return homeNews;')();
const at = (d, h = 12) => new Date(...d.split('-').map((x, i) => i === 1 ? x - 1 : +x), h);
const F = (o = {}) => ({ n: 19, tot: 22, up: ['A', 'B', 'C'], last: null, ...o });

test("actu : l'événement, la veille, le premier jour, pendant, le dernier jour, après", () => {
  const k = d => homeNews(at(d), null, null, null).k;
  assert.equal(k('2026-12-13'), 'h2nBase'); assert.equal(k('2026-12-14'), 'h2nTom'); assert.equal(k('2026-12-15'), 'h2nFirst');
  assert.equal(k('2026-12-25'), 'h2nOn'); assert.equal(k('2027-01-02'), 'h2nEnd'); assert.equal(k('2027-01-03'), 'h2nBase');
  assert.equal(homeNews(at('2026-12-14', 23), null, null, null).k, 'h2nTom');
});
test('actu : un boss tombé depuis moins de 48 h passe devant un événement en cours, pas devant son premier jour', () => {
  const kill = (d, h) => ({ b: 'X', g: 'G', t: at(d).getTime() / 1e3 - h * 3600 });
  assert.equal(homeNews(at('2026-12-20'), F({ last: kill('2026-12-20', 47) }), null, null).k, 'h2nKill');
  assert.equal(homeNews(at('2026-12-20'), F({ last: kill('2026-12-20', 49) }), null, null).k, 'h2nOn');
  assert.equal(homeNews(at('2026-12-15'), F({ last: kill('2026-12-15', 1) }), null, null).k, 'h2nFirst');
});
test('actu : boss debout, dernier boss, défi, fiches lues, secours ; jamais de chiffre absent', () => {
  const d = at('2027-02-01'), old = { b: 'X', g: 'G', t: 1 };
  assert.deepEqual(homeNews(d, F(), null, null).o, { x: 3, t: 22 });
  assert.equal(homeNews(d, F({ up: ['A'] }), null, null).k, 'h2nUp1');
  assert.equal(homeNews(d, F({ up: [], last: old }), null, null).k, 'h2nLast');
  assert.equal(homeNews(d, F({ n: 0, up: ['A'] }), null, null).k, 'h2nBase');   // aucun boss tombé : « un seul debout » serait trompeur
  assert.equal(homeNews(d, null, { common: 5, goal: 10 }, null).k, 'h2nWeek');
  assert.equal(homeNews(d, null, { common: 0, goal: 10 }, { read: 9 }).k, 'h2nStat');
  assert.equal(homeNews(d, null, null, null).k, 'h2nBase');
});
test("ouvert à tous : aucun lien Noël hors de la règle commune", () => {
  assert.match(app, /^const HOME2_OPEN = true;/m);
  assert.match(app, /const noelOk = \(\) => noelLive\(\) && \(NOEL_OPEN \|\| !!Bnet\.admin\?\.\(\)\);/);
  assert.match(css, /html:not\(\.h2\) #h2v\{display:none\}/);
});
test('textes : chaque clé utilisée existe dans les 7 langues, blocs fixes compris', () => {
  const keys = [...new Set([...app.matchAll(/'(h2[a-z]?[A-Z]\w*)'/g)].map(m => m[1]))].filter(k => k !== 'h2X');
  assert.ok(keys.length > 40, String(keys.length));
  const own = cut('Object.assign(I18N, {', 'const EVENTS');
  for (const k of keys) assert.match(own, new RegExp(`\\b${k}: \\[`), k);
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) {
    const j = JSON.parse(read(`data/i18n/${l}.json`));
    for (const k of keys) assert.ok(j.ui[k], l + ' ' + k);
    for (const b of ['b20', 'b21', 'b22']) assert.ok(j.html[b], l + ' ' + b);
  }
});
test('images de guilde : présentes, légères, dimensions réservées', () => {
  for (const g of ['everybody-knows-v4', 'decor-alliance', 'decor-horde']) {
    assert.ok(statSync(new URL(`../site/img/gph/${g}.webp`, import.meta.url)).size < 130e3, g);
    assert.ok(statSync(new URL(`../site/img/gph/${g}-m.webp`, import.meta.url)).size < 80e3, g);
  }
  assert.match(css, /\.h2-ph\{--ph:min\(51\.5625vw/);
});
test("rien de perdu : présentation, vidéo, étapes et FAQ restent dans la page et vont sur Télécharger", () => {
  for (const c of ['intro', 'howit', 'feature', 'also', 'startfaq', 'trio']) { assert.match(html, new RegExp(`class="(panel )?${c}\\b`), c); assert.match(app, new RegExp(`#home > \\.${c}\\b`), c); }
  assert.match(html, /id="get-more"/); assert.match(html, /data-yt="/);
  assert.match(app, /if \(state\.view === 'get'\) (Home2\.place\(\)|tryStep\('Home2\.place', \(\) => Home2\.place\(\)\));/);
});
test('connecté : replis sans rien retirer, jamais de grand zéro, la synchro et la semaine sur quelques lignes', () => {
  const dash = cut('if (Home2.on()) return `${banner}', 'prochaines actions : une toutes');
  for (const x of ['raid', 'hunt', 'coll', 'groups', 'feed', 'guild', 'sync']) assert.match(dash, new RegExp(`\\b${x}\\b`), x);
  const me = cut('function hero(p, {', '// ---------- la photo de SA guilde');
  assert.match(me, /d7 > 0 \? fig\(/); assert.doesNotMatch(me, /: '0'/);
  assert.match(app, /if \(me && !\(Home2\.on\(\) && !\(WEEK\.maxed/);
  assert.match(app, /if \(mode\(\) !== 'me'\) return '';/);   // l'accueil d'avant garde sa semaine telle quelle
  assert.match(css, /html\.h2 #home\.logged>#wrban\{display:none\}/);
});
test('« Tout le reste » : ni les pages du menu, ni ce qui est déjà plus haut', () => {
  const L = cut("const L = [['+where'", 'const key');
  for (const v of ["['rank'", "['stats'", "['runs'", "['join'"]) assert.ok(!L.includes(v), v);
  assert.match(L, /fact\(\)\.view !== 'noel'/);
});

// bannières Secret Stranger et Forever Wrapped (14/12) : admins d'abord, vrai texte en 7 langues, images légères, chacune a sa fin
test('bannières de l’accueil : texte hors de l’image, 7 langues, plus de doublon, chacune se retire seule', async () => {
  const { readFileSync, statSync } = await import('node:fs'), rd = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8'), a = rd('app.js');
  assert.match(a, /const BAN_OPEN = (true|false), BAN_AT = /);
  assert.match(a, /noelOk\(\) && \['secret-stranger'/); assert.match(a, /wrSeason\(\) && \['forever-wrapped'/);
  assert.match(a, /const wrap = \(\) => !wrSeason\(\) \|\| ban\(\) \?/); assert.match(a, /el\.hidden = x\.view === 'noel' && noelOk\(\) && ban\(\)/);
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) { const u = JSON.parse(rd(`data/i18n/${l}.json`)).ui; for (const k of ['h2bN', 'h2bW', 'xnTitle']) assert.ok(u[k], l + ' ' + k); }
  for (const f of ['secret-stranger', 'forever-wrapped']) assert.ok(statSync(new URL(`../site/img/ban/${f}-v1.webp`, import.meta.url)).size < 20000, f);
});

// place réservée dès le premier rendu : index.html écrit la même bannière que Home2.banHtml, avant app.js
test('bannières de l’accueil : index.html et app.js disent la même chose (textes, dates, ouverture)', async () => {
  const { readFileSync } = await import('node:fs'), rd = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8'), a = rd('app.js'), h = rd('index.html');
  const T = JSON.parse(h.match(/window\.BAN_T = (\{.*\});/)[1]), K = ['xnTitle', 'h2bN', 'h2bW'];
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) { const u = JSON.parse(rd(`data/i18n/${l}.json`)).ui; assert.deepEqual(T[l], K.map(k => u[k]), l); }
  K.forEach((k, i) => { const p = a.match(new RegExp(`\\b${k}: \\[(["'])(.*?)\\1, (["'])(.*?)\\3\\]`)); assert.deepEqual([T.en[i], T.fr[i]], [p[2], p[4]], k); });
  for (const s of ['new Date(2027, 0, 3)', "Date.parse('2027-01-01T00:00:00+01:00')", 'width="660" height="228" decoding="async"><b>', `'secret-stranger', '?p=christmas', ' data-view-link="noel"'`]) assert.ok(h.includes(s) && a.includes(s), s);
  assert.equal(/const BAN_OPEN = false/.test(a), /localStorage\.getItem\('dropAdm'\) !== '1' \|\| d\.dataset\.boot/.test(h), 'ouvrir à tous : BAN_OPEN (app.js) et la condition dropAdm (index.html) ensemble');
});
