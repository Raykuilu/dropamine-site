// 15/12 (DEV PERF, VITESSE-2026-12-15) : polices sans doublon, images webp, préchargements, plafond du cache localStorage, accueil d'une seule région
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
const R = f => readFileSync(new URL('../site/' + f, import.meta.url), 'utf8');
const app = R('app.js'), css = R('style.css'), html = R('index.html');

test('n° 6 : une @font-face par fichier (les paires identiques en plage de graisses)', () => {
  const urls = [...css.matchAll(/@font-face\{[^}]*src:url\((fonts\/[^)]+)\)/g)].map(m => m[1]);
  assert.equal(new Set(urls).size, urls.length);
  for (const f of ['eb-garamond-500', 'cormorant-garamond-700', 'cormorant-garamond-600i']) assert.ok(!urls.some(u => u.includes(f + '-')), 'doublon encore appelé : ' + f);
  for (const w of ['400 500', '600 700', '500 600']) assert.equal((css.match(new RegExp(`font-weight:${w};`, 'g')) || []).length, 2, 'plage ' + w);
});

test('n° 7 et 8 : images webp (logo, goutte, captures) et préchargements', () => {
  for (const [f, max] of [['img/logo-64.webp', 5e3], ['img/drop-frame.webp', 2e4], ['img/grid.webp', 1e5], ['img/hunt.webp', 1e5]]) {
    const u = new URL('../site/' + f, import.meta.url); assert.ok(existsSync(u), f); assert.ok(statSync(u).size < max, f + ' trop lourd');
  }
  assert.match(html, /<link rel="preload" as="image" href="img\/drop-frame\.webp" type="image\/webp" fetchpriority="high">/);
  assert.match(html, /p=stats\(&\|\$\)\/\.test\(location\.search\)\) document\.write\('<link rel="preload" as="image" href="img\/codex\/couverture\.jpg" fetchpriority="high">'\)/);
  assert.match(app, /img\/codex\/couverture\.jpg/, 'la couverture préchargée est bien celle du Codex');
  assert.doesNotMatch(html + app, /(src|href)="img\/drop-frame\.png"|src="img\/(grid|hunt)\.jpg"|src="Dropamine-Logo\.png"/);
});

test('n° 11 : HsKeep plafonné (250 Ko par entrée, 1,2 Mo au total, 30 entrées), anciennes copies effacées', () => {
  const src = app.slice(app.indexOf('const HsKeep = (() => {'), app.indexOf('// « Données de hh:mm »'));
  const store = new Map(), localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); } };
  const K = new Function('localStorage', src + '\nreturn HsKeep;')(localStorage);
  const big = n => 'x'.repeat(n);
  K.put('/hs/a', big(2e5)); K.put('/hs/b', big(2e5)); assert.ok(K.get('/hs/a') && K.get('/hs/b'));
  K.put('/hs/c', big(3e5)); assert.equal(K.get('/hs/c'), null, 'trop gros : pas gardé');
  for (let i = 0; i < 6; i++) K.put('/hs/n' + i, big(2e5));   // 8 × 200 Ko > 1,2 Mo : les plus anciennes partent
  const total = [...store].filter(([k]) => k.startsWith('dropHs:')).reduce((n, [, v]) => n + v.length, 0);
  assert.ok(total <= 12e5, 'total ' + total); assert.equal(K.get('/hs/a'), null, 'la plus ancienne est partie'); assert.ok(K.get('/hs/n5'));
  store.set('dropHsIx', JSON.stringify(['/hs/n5'])); K.put('/hs/z', big(10));   // ancien index (liste d'adresses) relu
  assert.ok(JSON.parse(store.get('dropHsIx')).every(y => Array.isArray(y)));
  assert.match(app, /const HOME_C = 'dropHomeC', HOME_MAX = 12e5;/); assert.match(app, /if \(txt\.length > HOME_MAX\) localStorage\.removeItem\(HOME_C\)/);
});

test('n° 9 : le bloc Raids de l\'accueil ne lit que la région affichée', () => {
  assert.match(app, /const \[j, lv\] = await Promise\.all\(\[get\(reg\), lives\(\)\]\), jo = null;/);
});
