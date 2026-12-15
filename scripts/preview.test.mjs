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
import { detailKeep, recentGain } from './preview.mjs';
test('10/12 : plafond des aperçus (inscrits, top, plus gros gains) ; fiches data/c : inscrits et top seulement', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const mk = (i, o = {}) => ({ key: 'eu/q-' + i, region: 'eu', slug: 'q-' + i, total: 100, preview: true, score: { v: -5 }, history: [{ d: '2026-11-01', t: 100 }], ...o });
  const ps = [mk(0, { preview: undefined }), mk(1, { score: { v: 50 } })];
  for (let i = 2; i < 12; i++) ps.push(mk(i, { history: [{ d: '2026-11-20', t: 100 }, { d: '2026-12-08', t: 100 + i }] }));   // gain i
  ps.push(mk(12, { history: [{ d: '2026-12-01', t: 100, hk: 0 }, { d: '2026-12-09', t: 100, hk: 9 }] }));                   // victoires seulement
  const k = previewKeep(ps, { now, cap: 6, top: 1 });
  assert.equal(k.size, 6);
  for (const x of [0, 1, 11, 10, 9, 8]) assert.ok(k.has('eu/q-' + x), 'gardé : ' + x);
  assert.ok(!k.has('eu/q-2') && !k.has('eu/q-12'));
  assert.equal(previewKeep(ps, { now, cap: 1, top: 1 }).size, 2, 'inscrits et top jamais retirés par le plafond');
  assert.ok(previewKeep(ps, { now, cap: 100, top: 1 }).has('eu/q-12'));
  const d = detailKeep(ps, { top: 1 });
  assert.deepEqual([...d].sort(), ['eu/q-0', 'eu/q-1']);
  assert.deepEqual(recentGain(mk(1), '2026-12-03'), { t: 0, hk: 0 });
  assert.deepEqual(recentGain(ps[5], '2026-12-03'), { t: 5, hk: 0 });
});
test('10/12 : build publie data/c pour detailKeep et les aperçus pour previewKeep', () => {
  const src = readFileSync(new URL('./build.mjs', import.meta.url), 'utf8');
  for (const x of ['for (const p of detailPlayers) {', 'sitemapUrls(shownPlayers)', 'writePreviews(ROOT, players, shown)']) assert.ok(src.includes(x), x);
});

test('404 : un lien d\'aperçu sans page mène à la fiche ou à la guilde', () => {
  const html = readFileSync(new URL('../site/404.html', import.meta.url), 'utf8');
  assert.ok(html.includes('([cg])') && html.includes('(eu|us|tw|kr)'), 'redirection des aperçus absents');
  assert.match(html, /'char&c=' \+ encodeURIComponent/);
});

// 15/12 (user : « une carte par langue ») : /c/, /g/, /rankings/… en anglais ; /fr/c/, /fr/g/, /classements/… en français
import { sectionHtml, SECTIONS, LANGS_PV } from './preview.mjs';
test('cartes en deux langues : texte, image, adresse et renvoi dans la langue du lien', () => {
  const p = { region: 'eu', slug: 'ray-kuilu', name: 'Ray', surname: 'Kuilu', race: 'Elfe de la nuit', raceId: 4, class: 'Druide', classId: 11, level: 36, total: 1366, max: 2460,
    guild: { name: 'Everybody Knows' }, professions: [{ id: 393, name: 'Skinning', skill: 223 }, { id: 185, name: 'Cooking', skill: 161 }], score: { v: 87.456, r: 2, of: 1234 } };
  const en = previewHtml(p, 'en'), fr = previewHtml(p, 'fr');
  assert.match(en, /<html lang="en">[\s\S]*og:locale" content="en_US"[\s\S]*og:title" content="Ray Kuilu · 1,366 \/ 2,460 · Dropamine Hiscores"/);
  assert.match(en, /Night Elf Druid · level 36 · Everybody Knows · Overall score 87\.46 \/ 100 · 2nd of 1,234 · Skinning 223 · Cooking 161/);
  assert.match(en, /og:image" content="https:\/\/dropamine\.app\/img\/og-en\.jpg"/); assert.match(fr, /og:image" content="https:\/\/dropamine\.app\/img\/og\.jpg"/);
  assert.match(en, /url=https:\/\/dropamine\.app\/\?p=char&amp;c=eu%2Fray-kuilu&amp;lang=en"/); assert.match(fr, /c=eu%2Fray-kuilu&amp;lang=fr"/);
  assert.match(en, /og:url" content="https:\/\/dropamine\.app\/c\/eu\/ray-kuilu\/"/); assert.match(fr, /og:url" content="https:\/\/dropamine\.app\/fr\/c\/eu\/ray-kuilu\/"/);
  assert.deepEqual(LANGS_PV, ['en', 'fr']);
  const g = { name: 'Everybody Knows', slug: 'everybody-knows', region: 'us', members: [{ name: 'Fra', surname: 'Mb', total: 2300, level: 60 }], total: 2300 };
  const ge = guildPreviewHtml(g, 3, 'en'), gf = guildPreviewHtml(g, 3, 'fr');
  assert.match(ge, /og:title" content="Everybody Knows · US guild · 1 member · Dropamine"[\s\S]*3rd guild by total level \(2,300\) · 1 at level 60 · best: Fra Mb \(2,300\)/);
  assert.match(ge, /og-guild-en\.jpg/); assert.match(gf, /og-guild\.png/); assert.match(ge, /\?p=guild&amp;r=us&amp;g=everybody-knows&amp;lang=en"/);
  assert.equal(guildPath('eu', 'x', 'fr'), '/fr/g/eu/x/'); assert.equal(previewPath(p, 'en'), '/c/eu/ray-kuilu/');
  assert.deepEqual(SECTIONS.map(s => [s.fr.dir, s.en.dir]), [['classements', 'rankings'], ['guildes', 'guilds'], ['groupes', 'groups'], ['nouveautes', 'news']]);
  const se = sectionHtml(SECTIONS[0], { players: 12345, guilds: 1 }, 'en'), sf = sectionHtml(SECTIONS[0], { players: 12345, guilds: 1 }, 'fr');
  assert.match(se, /12,345 WoW Forever characters ranked[\s\S]*og-en\.jpg[\s\S]*og:url" content="https:\/\/dropamine\.app\/rankings\/"[\s\S]*\?p=rank&amp;lang=en/);
  assert.match(sf, /12 345 personnages[\s\S]*og\.jpg[\s\S]*og:url" content="https:\/\/dropamine\.app\/classements\/"[\s\S]*\?p=rank&amp;lang=fr/);
  assert.match(sectionHtml(SECTIONS[1], { players: 1, guilds: 9 }, 'en'), /og-guild-en\.jpg/);
});

test('cartes en deux langues : le relevé écrit les deux, ne touche pas au reste de site/fr', async () => {
  const { mkdtemp, readFile, writeFile: wf, mkdir: md, rm: rmd, access } = await import('node:fs/promises'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const root = await mkdtemp(join(tmpdir(), 'pv-')); try {
    await md(join(root, 'site/fr/wrapped'), { recursive: true }); await wf(join(root, 'site/fr/wrapped/index.html'), 'garde');
    await md(join(root, 'site/fr/c/eu/vieux'), { recursive: true }); await wf(join(root, 'site/fr/c/eu/vieux/index.html'), 'retiré');
    const ps = [{ key: 'eu/a', region: 'eu', slug: 'a', name: 'A', total: 10, level: 10, guild: { name: 'G', slug: 'g' } }, { key: 'eu/b', region: 'eu', slug: 'b', name: 'B', total: 5, level: 5 }];
    const n = await writePreviews(root, ps);
    assert.equal(n, 2 * 2 + 2 * 1 + 2 * SECTIONS.length);
    for (const f of ['c/eu/a', 'fr/c/eu/a', 'c/eu/b', 'fr/c/eu/b', 'g/eu/g', 'fr/g/eu/g', 'rankings', 'classements', 'guilds', 'guildes', 'groups', 'groupes', 'news', 'nouveautes'])
      await access(join(root, 'site', f, 'index.html'));
    assert.match(await readFile(join(root, 'site/fr/c/eu/a/index.html'), 'utf8'), /<html lang="fr">/); assert.match(await readFile(join(root, 'site/c/eu/a/index.html'), 'utf8'), /<html lang="en">/);
    assert.equal(await readFile(join(root, 'site/fr/wrapped/index.html'), 'utf8'), 'garde');
    await assert.rejects(access(join(root, 'site/fr/c/eu/vieux/index.html')));
  } finally { await rmd(root, { recursive: true, force: true }); }
});

test('404 et Partager : /fr/c/ et /fr/g/ mènent à la fiche en français, /c/ et /g/ en anglais ; le bouton suit la langue du site', () => {
  const html = readFileSync(new URL('../site/404.html', import.meta.url), 'utf8'), app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.ok(html.includes("/^\\/(fr\\/)?([cg])\\/(eu|us|tw|kr)\\/([^\\/]+)\\/?$/i") && html.includes("'&lang=' + (cg[1] ? 'fr' : 'en')"));
  assert.ok(app.includes("url = `https://dropamine.app${LANG === 'fr' ? '/fr' : ''}/g/${state.region}/${slug(g.slug)}/`;"));
  assert.ok(app.includes("`https://dropamine.app${LANG === 'fr' ? '/fr' : ''}/c/${p.region || 'eu'}/${slug(p.slug)}/`"));
});

// 15/12 (CHEF) : la carte /g/ d'une guilde classée reprend le rang par type de royaume et le total du classement des guildes
test('carte /g/ : rang par type de royaume et total du classement des guildes (data/rk), sans nombre de membres contradictoire', async () => {
  const { guildPreviewHtml, guildRows } = await import('./preview.mjs');
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const root = mkdtempSync(join(tmpdir(), 'gcard-'));
  try {
    mkdirSync(join(root, 'site/data/rk/g/us/2/m-total'), { recursive: true });
    writeFileSync(join(root, 'site/data/rk/meta.json'), JSON.stringify({ lists: { 'g/us/2/m-total': 1, 'c/us/2/total': 1 } }));
    writeFileSync(join(root, 'site/data/rk/g/us/2/m-total/1.json'), JSON.stringify({ rows: [{ key: 'us/olympus-black', name: 'OLYMPUS BLACK', rs: 2, r: 5, total: 291684, n: 153, l60: 153 }] }));
    const rows = await guildRows(root), row = rows.get('us/olympus-black');
    assert.equal(row.r, 5);
    const g = { name: 'OLYMPUS BLACK', slug: 'olympus-black', region: 'us', members: Array.from({ length: 149 }, () => ({ name: 'A', total: 1900, level: 60 })) };
    const en = guildPreviewHtml(g, 25, 'en', row), fr = guildPreviewHtml(g, 25, 'fr', row);
    assert.match(en, /og:description" content="5th guild in Normal by total level \(291,684\)/); assert.doesNotMatch(en, /149|25th/);
    assert.match(fr, /og:description" content="5e guilde en Normal au niveau total \(291 684\)/);
    assert.match(guildPreviewHtml(g, 25, 'en'), /25th guild by total level/);   // hors classement : comme avant
    assert.equal((await guildRows(join(root, 'absent'))).size, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
