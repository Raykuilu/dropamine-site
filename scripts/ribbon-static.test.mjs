// Vagues tricolores des pages statiques (/wrapped/, classes, régions, /w/) : figées tant que seul app.js animait le ruban (03/12, user).
// Le chrome les anime maintenant comme le site : mêmes bandes et vitesses, houle à l'arrivée, repos après 6 s, rien en mouvement réduit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RIBBON_BANDS, ribbonD, chromeRibbon, CHROME_JS, siteHeader } from './site-chrome.mjs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const rib = app.slice(app.indexOf('const Ribbon = (() => {'), app.indexOf("$('.brand-logo').addEventListener"));

function dom({ reduce = false } = {}) {
  const paths = Array.from({ length: 6 }, () => ({ d: '', setAttribute(k, v) { this[k] = v; } }));
  const host = { kids: [], querySelector: () => ({ querySelectorAll: () => paths }), appendChild(n) { this.kids.push(n); } };
  const q = [], ev = {}, logo = { on: {}, addEventListener(k, f) { this.on[k] = f; } };
  let now = 0;
  Object.assign(globalThis, {
    window: { matchMedia: true }, matchMedia: () => ({ matches: reduce }), performance: { now: () => now },
    requestAnimationFrame: f => q.push(f), setTimeout: () => 0,
    document: { hidden: false, addEventListener: (k, f) => { ev[k] = f; }, querySelector: () => logo, createElement: () => ({ style: {}, remove() {} }) },
  });
  const step = (n = 1) => { for (let i = 0; i < n && q.length; i++) { now += 1000 / 60; q.shift()(now); } };
  return { paths, host, q, ev, logo, step };
}

test('ruban statique : mêmes bandes, périodes, vitesses et phases que Ribbon (app.js)', () => {
  for (const [fill, hi, per, speed, ph] of RIBBON_BANDS) assert.ok(rib.includes(`{ fill: '${fill}', hi: '${hi}', per: ${per}, speed: ${String(speed).replace(/^0./, ".")}, ph: ${ph} }`), fill);
  assert.ok(rib.includes('const SURGE_W = 170, SURGE_SPEED = 1100;') && rib.includes('const IDLE_S = 6;'));
  assert.ok(rib.includes('th = 2.6 + 9 * e;') && rib.includes('k * th + th * (.22 + .28 * e) * Math.sin(2 * Math.PI * x / b.per + b.ph + (b.run || 0)) * (k / 3 + .4)'));
  assert.ok(chromeRibbon.toString().includes('SW = 170, SS = 1100, IDLE = 6'));
});

test('ruban statique : dessiné au repos dans le HTML, animé par CHROME_JS (sérialisé, sans dépendance)', () => {
  const h = siteHeader({ lang: 'fr' });
  const [[f0, e0]] = ribbonD(RIBBON_BANDS, [0, 0, 0], () => 0);
  assert.ok(h.includes(`<path fill="#b85a46" d="${f0}"/>`) && h.includes(`d="${e0}"/>`));
  assert.ok(CHROME_JS.includes("(d.querySelector('.ribbon')," + JSON.stringify(RIBBON_BANDS) + ','));
  assert.doesNotThrow(() => new Function(CHROME_JS));
});

test('ruban statique : houle à l\'arrivée, les tracés bougent, repos après 6 s, survol du logo, retour d\'onglet', () => {
  const t = dom();
  const r = chromeRibbon(t.host, RIBBON_BANDS, ribbonD);
  assert.ok(r); assert.equal(t.host.kids.length, 5, '5 bulles comme swell(1)');
  t.step(); const a = t.paths[0].d; t.step(10);
  assert.ok(a && t.paths[0].d !== a, 'les tracés changent d\'une image à l\'autre');
  t.step(60 * 30); assert.equal(t.q.length, 0, 'se pose après la houle et 6 s de calme (pas de boucle sans fin)');
  t.logo.on.mouseenter(); assert.equal(t.q.length, 1, 'survol du logo : petite houle');
  t.step(60 * 30); assert.equal(t.q.length, 0);
  t.ev.visibilitychange(); assert.equal(t.q.length, 1, 'retour sur l\'onglet : ondule de nouveau');
  document.hidden = true; t.step(2); assert.equal(t.q.length, 0, 'onglet caché : arrêt');
});

test('ruban statique : prefers-reduced-motion respecté (aucune image, aucune bulle)', () => {
  const t = dom({ reduce: true });
  assert.equal(chromeRibbon(t.host, RIBBON_BANDS, ribbonD), null);
  assert.equal(t.q.length, 0); assert.equal(t.host.kids.length, 0);
});

// 14/12 : en-tête des pages statiques
test('en-tête statique sans JavaScript : réglages et recherche cachés, compte et téléchargement gardés', () => {
  const m = siteHeader({ lang: 'fr' }).match(/<noscript><style>(.*?)<\/style><\/noscript>/);
  assert.ok(m, 'règle sans JavaScript présente');
  for (const c of ['.prefs-btn', '.prefs', '.search-btn', '.search']) assert.ok(m[1].includes(c), c);
  assert.ok(!/acct|gold/.test(m[1]));
});
test('en-tête statique : les menus de réglages comptent dans la place mesurée ; logo serré sur petit téléphone', () => {
  assert.ok(CHROME_JS.includes("'.prefs>*,.tools>*'") && CHROME_JS.includes("'rows2'") && CHROME_JS.includes("'hdr-tight'"));
  assert.doesNotThrow(() => new Function(CHROME_JS));
});
