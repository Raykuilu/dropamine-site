// 10/12 (CHEF) : « TypeError: Failed to fetch » persistant sur la page Raids d'un téléphone. Hs.get dit quelle requête a échoué,
// à quelle étape et après combien de ms ; sur une TypeError, le second essai part en cache 'no-store', sans signal, corps lu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('let HS_429 = 0;'), src.indexOf('return { get, peek, seed, find };\n})();') + 40);

function make(fetch) {
  const ctx = { fetch, API: 'https://x', tmo: ms => ({ signal: 'S' + ms }), rkMeta: () => Promise.resolve(null), rkStatic: () => null,
    setTimeout: f => f(), clearTimeout: () => {}, queueMicrotask, document: { getElementById: () => null }, Promise, JSON, TypeError, Date: { now: () => 0 }, Map, Math, String };
  vm.createContext(ctx);
  vm.runInContext(block + '\nthis.Hs = Hs;', ctx);
  return ctx.Hs;
}
const ok = j => ({ ok: true, status: 200, json: () => Promise.resolve(j) });

test('TypeError : second essai en no-store, sans signal, corps lu', async () => {
  const calls = [];
  const Hs = make((u, o) => { calls.push([u, o]); return calls.length === 1 ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(ok({ raids: [1] })); });
  const j = await Hs.get('/hs/raids?r=eu');
  assert.deepEqual(j, { raids: [1] });
  assert.equal(calls.length, 2);
  assert.equal(calls[0][1].signal, 'S12000');
  assert.deepEqual({ ...calls[1][1] }, { cache: 'no-store' });
});

test('échec des deux essais : chemin, étape et ms des deux essais', async () => {
  let n = 0;
  const Hs = make(() => ++n === 1 ? Promise.reject(new TypeError('Failed to fetch'))
    : Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new TypeError('network error')) }));
  const e = await Hs.get('/hs/raids?r=eu').then(() => null, x => x);
  assert.ok(e instanceof TypeError);
  assert.equal(e.hs.path, '/hs/raids?r=eu');
  assert.equal(e.hs.step, '2e essai no-store, corps');
  assert.equal(e.hs.ms, 0);
  assert.equal(e.hs1.step, 'en-têtes');
});

test('délai dépassé (pas une TypeError) : second essai comme avant, avec signal', async () => {
  const calls = [];
  const Hs = make((u, o) => { calls.push(o); return calls.length === 1 ? Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' })) : Promise.resolve(ok({})); });
  await Hs.get('/hs/raids?r=us');
  assert.equal(calls[1].signal, 'S12000');
});

test('404 : pas de second essai', async () => {
  let n = 0;
  const Hs = make(() => (n++, Promise.resolve({ ok: false, status: 404 })));
  assert.equal(await Hs.get('/hs/raids?r=eu').catch(x => x), 404);
  assert.equal(n, 1);
});

test('page Raids : diagnostic avec chemin, essais et sonde qui rejoue la requête de la page', () => {
  assert.match(src, /e\.hs1 \? ` · 1er essai : \$\{hsWhy\(e\.hs1\)\}`/);
  assert.match(src, /await fetch\(`\$\{u\}\$\{qx\}`, tmo\(12e3\)\)\.then\(r => r\.json\(\)/);
  assert.match(src, /rejeu en-têtes/);
});

test('copie gardée : dernière réponse par région, page dessinée avec elle si les deux essais échouent', () => {
  assert.match(src, /\.then\(j => \{ o\.at = Date\.now\(\); o\.j = j; return rdSave\(r, j\); \}\)/);   // 16/12 : lecture directe (raids-frais.test)
  assert.match(src, /localStorage\.setItem\(rdKey\(r\), JSON\.stringify\(\{ at: Date\.now\(\), j \}\)\)/);
  assert.match(src, /if \(qx \|\| !j \|\| rdSaved\[r\] === j\) return j;/);   // jamais les données de démo
  // 15/12 : 4 s pour l'API, puis la copie gardée (sinon les raids du site) ; l'API arrivée plus tard redessine
  assert.match(src, /const c = rdCopy\(state\.region\); if \(c\) \{ stale = \{ at: c\.at, e: x === LATE \? null : x \}; return c\.j; \}/);
  // 15/12 (sonde : 4,2 s hors ligne) : copie gardée → tout de suite ; sinon 0,6 s ; chaque réponse en retard redessine
  assert.match(src, /late\(main, LATE, rdCopy\(state\.region\) && !cached \? 0 : 600\)\.catch\(e => e\)/);
  assert.match(src, /setTimeout\(\(\) => \{ if \(!done\) slow\.push\(q\); r\(v\); \}, ms\)/);
  assert.match(src, /slow\.forEach\(q => Promise\.resolve\(q\)\.then\(redraw, redraw\)\)/);
  assert.match(src, /rdStale: \['Data from \{h\}, trying again…', 'Données de \{h\}, nouvel essai en cours'\]/);
  assert.match(src, /class="rd-stale" role="status"><p class="snote">\$\{h \? esc\(t\('rdStale', \{ h \}\)\) : ''\}\$\{waitDot\('raids'\)\}<\/p>/);
  // nouvel essai tout seul : visibilitychange, online et toutes les 60 s
  assert.match(src, /\$\('#raids-panel \[data-rdretry\], #raids-panel \.rd-stale'\) \|\| rdAge\(state\.region\) >= FRESH\)\) render\(\); \};/);
  assert.match(src, /if \(state\.view === 'raids' && !document\.hidden && !\$\('#raids-panel \.rb-scr iframe'\)\) render\(\); \}, 61e3\);/);   // 16/12 : relu toutes les 60 s, copie ou pas
});
