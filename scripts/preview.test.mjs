import test from 'node:test';
import assert from 'node:assert/strict';
import { previewHtml, previewPath } from './preview.mjs';

test('aperçu de lien : titre, résumé, buste et renvoi vers la fiche', () => {
  const p = { region: 'eu', slug: 'ray-kuilu', name: 'Ray', surname: 'Kuilu', race: 'Elfe de la nuit', class: 'Druide', level: 36, total: 1366, max: 2460,
    guild: { name: 'Everybody Knows' }, professions: [{ id: 393, name: 'Skinning', skill: 223 }, { id: 165, name: 'Leatherworking', skill: 139 }, { id: 185, name: 'Cooking', skill: 161 }],
    inset: 'https://render.worldofwarcraft.com/x-inset.jpg' };
  const h = previewHtml({ ...p, score: { v: 87.456, r: 4, of: 1234 } });
  assert.match(h, /<meta property="og:title" content="Ray Kuilu · 1 366 \/ 2 460 · Dropamine Hiscores">/);
  assert.match(h, /Druide elfe de la nuit · niveau 36 · Everybody Knows · Score global 87,46 \/ 100 · 4ᵉ sur 1[\s\u202f\u00a0]?234 · Dépeçage 223 · Cuisine 161/);
  assert.ok(!/niveau total/.test(h), 'plus de rang au niveau total');
  assert.ok(!/Score global/.test(previewHtml(p)), 'sans Score global : pas de rang du tout');
  assert.match(previewHtml({ ...p, score: { v: 99, r: 1, of: 5 } }), /1ᵉʳ sur 5/);
  assert.match(h, /og:image" content="https:\/\/render\.worldofwarcraft\.com\/x-inset\.jpg"/);
  assert.match(h, /url=https:\/\/dropamine\.app\/\?p=char&amp;c=eu%2Fray-kuilu/);
  assert.equal(previewPath({ region: 'eu', slug: 'patience-disciplïne' }), '/c/eu/patience-discipline/');
  assert.ok(!previewHtml({ ...p, name: '<b>' }).includes('<b>'), 'texte échappé');
});

import { guildPreviewHtml, guildPath, writePreviews } from './preview.mjs';
test('aperçu de guilde : nom, membres, rang, carte Guilde et renvoi vers la guilde', () => {
  const m = [{ name: 'Ray', surname: 'Kuilu', total: 1366, level: 36 }, { name: 'Fra', surname: 'Mb', total: 2300, level: 60 }];
  const h = guildPreviewHtml({ name: 'Everybody Knows', slug: 'everybody-knows', region: 'eu', members: m, total: 3666 }, 2);
  assert.match(h, /og:title" content="Everybody Knows · guilde EU · 2 membres · Dropamine"/);
  assert.match(h, /2e guilde au niveau total \(3 666\) · 1 au niveau 60 · meilleur : Fra Mb \(2 300\)/);
  assert.match(h, /og-guild\.png/);
  assert.match(h, /summary_large_image/);
  assert.match(h, /url=https:\/\/dropamine\.app\/\?p=guild&amp;g=everybody-knows/);
  assert.equal(guildPath('eu', 'L’Ordre du Pain'), '/g/eu/lordre-du-pain/'.replace('lordre-du-pain', 'lordredupain'));
});
