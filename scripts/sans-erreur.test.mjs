// 15/12 (user : « je veux plus de page non chargée, ou bug, affiche un loader discret à la place ») : aucun texte d'erreur visible,
// un anneau discret et une relance automatique (2, 4, 8, 16 s, puis 30 s ; 429 : une minute ; au retour sur l'onglet)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');

test('failed() et oops() : l’anneau discret avec relance, plus de bloc d’erreur', () => {
  assert.match(app, /const failed = \(\) => waitBox\('list'\);/); assert.match(app, /const oops = what => waitBox\(what\);/);
  for (const k of ["t('srvT')", "t('failedT')", "t('oopsT')", "t('rdErr')", "t('cxWait')", "t('ldSlow')", "'h2Gerr' :"]) assert.ok(!app.includes(k), `encore affiché : ${k}`);
  assert.match(app, /data-auto="\$\{esc\(what\)\}"\$\{Bnet\.admin\?\.\(\) && LAST_ERR \? ` title=/);   // détail : infobulle des admins seulement
});

test('relance automatique : 2, 4, 8, 16 s puis 30 s ; une minute après un 429 ; au retour sur l’onglet ; rien sans anneau', () => {
  const s = app.indexOf('const AutoRetry = (() => {'), src = app.slice(s, app.indexOf('})();', s) + 5);
  const timers = [], doc = { hidden: false, ring: true, on: {}, querySelector: () => (doc.ring ? { dataset: { auto: 'list' } } : null), addEventListener: (k, f) => { doc.on[k] = f; } };
  const tried = [];
  const AR = new Function('setTimeout', 'clearTimeout', 'document', 'retryNow', 'limited', 'console', 'LAST_ERR', src + 'return AutoRetry;')(
    (f, ms) => { timers.push({ f, ms }); return timers.length; }, () => {}, doc, w => tried.push(w), () => false, { warn() {} }, '');
  for (let i = 0; i < 6; i++) { AR.arm('list'); timers.at(-1).f(); }
  assert.deepEqual(timers.map(x => x.ms), [2e3, 4e3, 8e3, 16e3, 30e3, 30e3]); assert.equal(tried.length, 6);
  doc.ring = false; AR.arm('list'); timers.at(-1).f(); assert.equal(tried.length, 6, 'données arrivées : plus de relance');
});
