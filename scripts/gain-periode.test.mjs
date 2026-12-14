// 14/12 : « depuis hier » n'est écrit que si les deux lectures sont d'hier et d'aujourd'hui ; sinon la vraie période
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const cut = (a, b) => { const i = app.indexOf(a), j = app.indexOf(b, i); assert.ok(i > 0 && j > i, a); return app.slice(i, j); };
const src = cut('function histDiff(p, a, b)', '// Bulle : la période du gain');
const LOC = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', it: 'it-IT', pt: 'pt-BR', ru: 'ru-RU' };
const own = k => { const m = app.match(new RegExp(`${k}: \\['([^']+)', '([^']+)'\\]`)); return { en: m[1], fr: m[2] }; };
const load = L => { const str = k => own(k)[L] ?? JSON.parse(readFileSync(new URL(`../site/data/i18n/${L}.json`, import.meta.url))).ui[k];
  return new Function('LANG', 'locale', 't', src + '\nreturn { lastGain, gainPeriod, dayGain };')(L, () => LOC[L], (k, o = {}) => str(k).replace(/\{(\w+)\}/g, (_, x) => o[x])); };
const now = Date.parse('2026-12-14T09:00:00Z'), pt = (d, t, r) => ({ d, t, r });

test('période du gain : depuis hier, ou les deux dates de lecture, dans les 7 langues', () => {
  for (const L of Object.keys(LOC)) {
    const { gainPeriod } = load(L), y = gainPeriod('2026-12-13', '2026-12-14', now), g = gainPeriod('2026-12-10', '2026-12-13', now), m = gainPeriod('2026-11-30', '2026-12-02', now);
    assert.ok(!/\d|undefined/.test(y), y); assert.notEqual(gainPeriod('2026-12-12', '2026-12-13', now), y, 'deux jours de suite, mais pas hier et aujourd’hui');
    assert.match(g, /10.*13/); assert.match(m, /30.*2/); assert.ok(!/undefined|\{/.test(g + m), g + m);
  }
  const fr = load('fr').gainPeriod, plain = x => x.replace(/\s/g, ' ');
  assert.equal(plain(fr('2026-12-10', '2026-12-13', now)), 'entre le 10 et le 13 déc.');
  assert.equal(plain(fr('2026-11-30', '2026-12-01', now)), 'entre le 30 nov. et le 1ᵉʳ déc.');
});

test('dernier gain : entre deux lectures complètes, les recopies ne comptent pas', () => {
  const { lastGain } = load('fr');
  assert.deepEqual(lastGain({ history: [pt('2026-12-09', 100, 1), pt('2026-12-13', 140, 1)] }), { n: 40, a: '2026-12-09', b: '2026-12-13' });
  assert.deepEqual(lastGain({ history: [pt('2026-12-10', 100, 1), pt('2026-12-12', 100, 0), pt('2026-12-13', 140, 1), pt('2026-12-14', 140, 0)] }), { n: 40, a: '2026-12-10', b: '2026-12-13' });
  assert.equal(lastGain({ history: [pt('2026-11-25', 100), pt('2026-11-29', 900)] }), null, 'anciens points espacés : rattrapage possible, rien');
  assert.equal(lastGain({ history: [pt('2026-12-13', 5, 1)] }), null); assert.equal(lastGain({}), null);
});
