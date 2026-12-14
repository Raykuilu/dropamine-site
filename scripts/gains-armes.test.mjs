// 14/12 : le gain affiché par le site ne compte jamais les armes, avec ou sans l'addon (cas eu/ray-kuilu, armes estimées dans le total)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteWeek } from './home-agg.mjs';

test('gain sur 7 jours : même chiffre avec l’addon, sans l’addon, et quel que soit le PC qui a envoyé les rangs', () => {
  const { gain7 } = siteWeek(), s = (l, d, w) => ({ l, d, p165: 162, ...w });
  const h = (w1, w2) => [{ d: '2026-12-07', t: 1715, s: s(43, 208, w1) }, { d: '2026-12-14', t: 1829, s: s(48, 234, w2) }];
  for (const complete of [true, false]) for (const w of [[{}, {}], [{ wmaces2h: 128 }, { wmaces2h: 170 }], [{ wmaces2h: 170 }, { wmaces2h: 128 }], [{}, { wmaces2h: 170 }]])
    assert.equal(gain7({ complete, history: h(...w) }), 31);   // 5 niveaux + 26 en Défense ; l'ancien calcul donnait 114 avec l'addon
});
