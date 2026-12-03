// Compteur de Wrapped sur /wrapped/ (03/12, user) : « From the community · 1,234 Wrapped opened » dans l'en-tête de la bande,
// 7 langues, chiffre au format de la langue, masqué si /hs/wrapped-latest ne donne pas le champ (ni « 0 » ni erreur).
// Le vrai script de la page (wlLatest) tourne ici dans un faux DOM minimal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landingPage, LW_TOT, TOT_KEY } from './wrapped-pages.mjs';

const items = Array.from({ length: 6 }, (_, i) => ({ key: 'eu/p' + i, name: 'P' + i, classId: 11, raceId: 4, level: 60, title: { en: 'the X', fr: 'le X' }, at: Date.now() }));
async function run(lang, data, { stored = null, reduce = true } = {}) {
  const html = landingPage(lang), src = html.slice(html.indexOf('(function wlLatest('), html.lastIndexOf('</script>'));
  const el = () => ({ hidden: false, innerHTML: '', style: {}, scrollLeft: 0, scrollWidth: 0, classList: { add() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const tot = el(), sc = el(), tr = el(), ex = el(); tot.hidden = true;
  const box = { ...el(), hidden: true, querySelector: s => ({ '.wl-lw-s': sc, '.wl-lw-t': tr, '.wl-lw-tot': tot })[s] || null };
  const g = {
    document: { hidden: false, getElementById: id => ({ 'wl-lw': box, 'wl-ex': ex })[id] || null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
    location: { hostname: 'dropamine.app' }, localStorage: { getItem: k => (k === 'lang' ? stored : null) },
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(data) }), matchMedia: () => ({ matches: reduce }),
    setInterval: () => 0, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, AbortController,
  };
  g.window = g;
  new Function(...Object.keys(g), src)(...Object.values(g));
  await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
  return { box, tot };
}

test('compteur : dans l’en-tête de la bande, masqué au départ, champ de DEV SERVEUR', () => {
  for (const l of ['en', 'fr']) assert.match(landingPage(l), /<p class="wl-k">[^<]+<span class="wl-lw-tot" hidden><\/span><\/p><h2 id="wl-lw-h">/);
  assert.equal(TOT_KEY, 'total');
  assert.deepEqual(Object.keys(LW_TOT).sort(), ['de', 'en', 'es', 'fr', 'it', 'pt', 'ru']);
  for (const [k, [txt, loc]] of Object.entries(LW_TOT)) { assert.ok(txt.includes('{n}'), k); assert.ok(new Intl.NumberFormat(loc).format(1), k); }
});

test('compteur : valeur au format de la langue (EN, FR, et la langue choisie dans le menu sur la page anglaise)', async () => {
  let r = await run('en', { items, total: 12345 });
  assert.equal(r.box.hidden, false); assert.equal(r.tot.hidden, false);
  assert.equal(r.tot.innerHTML, ' · <b class="wl-lw-num">12,345</b> Wrapped opened');
  r = await run('fr', { items, total: 12345 });
  assert.equal(r.tot.innerHTML, ' · <b class="wl-lw-num">12 345</b> Wrapped ouverts');
  r = await run('en', { items, total: 12345 }, { stored: 'de' });
  assert.equal(r.tot.innerHTML, ' · <b class="wl-lw-num">12.345</b> Wrapped geöffnet');
  r = await run('en', { items, total: 12345 }, { stored: 'ru' });
  assert.match(r.tot.innerHTML, /^ · Открыто Wrapped: <b class="wl-lw-num">12\s345<\/b>$/);
});

test('compteur : champ absent, nul, texte ou liste seule : ligne masquée, la bande reste', async () => {
  for (const d of [{ items }, { items, total: 0 }, { items, total: '12' }, { items, total: null }, items]) {
    const r = await run('en', d);
    assert.equal(r.box.hidden, false, 'bande affichée'); assert.equal(r.tot.hidden, true, JSON.stringify(d).slice(-30)); assert.equal(r.tot.innerHTML, '');
  }
});

test('compteur : monte de 0 à la valeur au premier affichage (sans mouvement réduit), une seule fois', () => {
  const src = landingPage('en');
  assert.ok(src.includes('totOn = true; put(0);') && src.includes('put(n * (1 - Math.pow(1 - p, 3)))'), 'de 0 à n en 1,4 s');
  assert.ok(src.includes('IntersectionObserver'), 'quand la ligne devient visible');
  assert.ok(src.includes('if (totOn || still || !window.requestAnimationFrame) { totOn = true; put(n); return; }'), 'mouvement réduit et mises à jour : directement la valeur');
});
