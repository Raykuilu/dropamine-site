import test from 'node:test';
import { readFileSync } from 'node:fs';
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

import { previewKeep, PREVIEW_TOP } from './preview.mjs';
test('pages d\'aperçu : inscrits, classés au Score global et actifs de la semaine seulement', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const mk = (i, o = {}) => ({ key: 'eu/p-' + i, region: 'eu', slug: 'p-' + i, total: i, preview: true, score: { v: i / 100 }, history: [{ d: '2026-11-01', t: i }], ...o });
  const ps = Array.from({ length: PREVIEW_TOP + 50 }, (_, i) => mk(i));
  ps[0] = mk(0, { preview: undefined });                                                                  // inscrit, en bas du classement
  ps[1] = mk(1, { history: [{ d: '2026-11-27', t: 1 }, { d: '2026-11-30', t: 5 }] });                       // actif cette semaine
  ps[2] = mk(2, { history: [{ d: '2026-11-10', t: 1 }, { d: '2026-11-12', t: 5 }] });                       // actif il y a trois semaines
  const k = previewKeep(ps, { now });
  assert.ok(k.has('eu/p-0') && k.has('eu/p-1'));
  assert.ok(!k.has('eu/p-2') && !k.has('eu/p-3'), 'ni classé ni actif : pas de page');
  assert.ok(k.has('eu/p-' + (PREVIEW_TOP + 49)) && k.has('eu/p-50'));
  assert.equal(k.size, PREVIEW_TOP + 2);
});

test('404 : un lien d\'aperçu sans page mène à la fiche ou à la guilde', () => {
  const html = readFileSync(new URL('../site/404.html', import.meta.url), 'utf8');
  assert.ok(html.includes('([cg])') && html.includes('(eu|us|tw|kr)'), 'redirection des aperçus absents');
  assert.match(html, /'char&c=' \+ encodeURIComponent/);
});
