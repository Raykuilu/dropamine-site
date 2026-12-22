// Aperçu de lien de la page Raids (09/12, option C) : scripts/raids-og.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, copyFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { raidsState, raidsOgSvg, raidsPageHtml, ogVersion, writeRaidsOg, TXT, RAID_OPEN_S } from './raids-og.mjs';
const AFTER = RAID_OPEN_S * 1e3 + 1;

const raid = (id, order, n, en, fr) => ({ id, order, name: { en, fr }, bosses: Array.from({ length: n }, (_, i) => ({ e: order * 100 + i, order: i + 1, name: { en: `${en} boss ${i + 1}`, fr: `${fr} boss ${i + 1}` } })) });
const RAIDS = [raid('ony', 1, 1, "Onyxia's Lair", "Repaire d'Onyxia"), raid('barrow', 2, 8, 'Barrow Deeps', 'Barrow Deeps'), raid('hyjal', 3, 13, 'Hyjal Summit', "Sommet d'Hyjal"), { id: 'other', order: 9, name: {}, bosses: [{ e: 1 }] }];
const EU = { open: true, raids: RAIDS, firsts: [{ e: 100, t: 1000, guild: 'Les Veilleurs' }, { e: 200, t: 3000, guild: 'Exodus EU' }] };
const US = { open: true, raids: RAIDS, firsts: [{ e: 100, t: 900, guild: 'Exodus' }, { e: 201, t: 2000, guild: 'Echo' }] };

test('état : EU + US, le premier kill le plus ancien par boss, raids triés, « other » ignoré', () => {
  const st = raidsState(EU, US, { live: [{}, {}, {}] });
  assert.equal(st.total, 22);
  assert.equal(st.down, 3);
  assert.deepEqual(st.raids.map(r => [r.name.en, r.n, r.t]), [["Onyxia's Lair", 1, 1], ['Barrow Deeps', 2, 8], ['Hyjal Summit', 0, 13]]);
  assert.deepEqual(st.latest, { boss: { en: 'Barrow Deeps boss 1', fr: 'Barrow Deeps boss 1' }, guild: 'Exodus EU', reg: 'eu' });
  assert.equal(st.live, 3);
  const none = raidsState({ open: true, raids: RAIDS, firsts: [] }, null, null);
  assert.equal(none.down, 0); assert.equal(none.latest, null); assert.equal(none.live, null);
});

test('image : grand chiffre, ligne « the race is open » ou dernier kill, pastilles, lives seulement s’il y en a', () => {
  const st0 = raidsState({ open: true, raids: RAIDS, firsts: [] }, null, { live: [] }, AFTER);
  const en0 = raidsOgSvg(st0, { lang: 'en' });
  assert.match(en0, /bosses down · the race is open/);
  assert.match(en0, />0<\/tspan>.*>22<\/tspan>/s);
  assert.ok(!/ live</.test(en0), 'pas de pastille « 0 live »');
  const st = raidsState(EU, US, { live: Array(12).fill({}) });
  const fr = raidsOgSvg({ ...st, latest: { ...st.latest, guild: 'Les Gardiens des Cendres d’Argent' } }, { lang: 'fr' });
  assert.match(fr, /Course aux raids Forever/);
  assert.match(fr, /12 lives/);
  assert.match(fr, /dernier : Barrow Deeps boss 1 · Les Gardiens des Cend… [(]EU[)]/, 'guilde coupée à 22 caractères');
  assert.match(fr, /Repaire d'Onyxia/);
  const rects = [...fr.matchAll(/<rect x="(-?\d+)" y="433" width="(\d+)"/g)];
  assert.equal(rects.length, 3);
  for (const m of rects) assert.ok(+m[1] >= 40 && +m[1] + +m[2] <= 1160, 'pastilles dans l’image');
});

test('version de l’image : boss tombés, lives, heure UTC', () => {
  assert.equal(ogVersion({ down: 4, live: 12 }, new Date('2026-12-09T10:16:00Z')), '4-12-2026120910');
  assert.equal(ogVersion({ down: 0, live: null }, new Date('2026-12-09T23:59:00Z')), '0-0-2026120923');
});

test('page /raids : titre, description, og:url, og:image versionnée, summary_large_image, renvoi vers la page Raids sans meta refresh', () => {
  for (const lang of ['en', 'fr']) {
    const h = raidsPageHtml(lang, `https://dropamine.app/img/og-raids-${lang}.png?v=4-12-2026120910`, { down: 4, total: 22 }, { retired: false });   // 21/12 : la page Raids est retirée (renvoi vers /spes) ; ici, son ancien gabarit
    const meta = p => h.match(new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)"`))?.[1];
    assert.equal(meta('og:title'), TXT[lang].title);
    assert.equal(meta('og:description'), TXT[lang].desc);
    assert.equal(meta('og:url'), `https://dropamine.app${lang === 'fr' ? '/fr/raids' : '/raids'}`);
    assert.equal(meta('og:image'), `https://dropamine.app/img/og-raids-${lang}.png?v=4-12-2026120910`);
    assert.equal(meta('og:image:width'), '1200'); assert.equal(meta('og:image:height'), '630');
    assert.equal(meta('twitter:card'), 'summary_large_image');
    assert.ok(TXT[lang].desc.length <= 155);
    assert.ok(!/http-equiv="refresh"/.test(h), 'pas de meta refresh : certains robots le suivent');
    assert.ok(h.includes(lang === 'fr' ? 'location.replace("/?p=raids&lang=fr")' : 'location.replace("/?p=raids")'));
  }
});

test('relevé : écrit site/raids.html, site/fr/raids.html et les deux PNG 1200 × 630 ; API muette : pages quand même', async () => {
  const root = await mkdtemp(join(tmpdir(), 'raids-og-'));
  try {
    await mkdir(join(root, 'site/img'), { recursive: true });
    await copyFile(new URL('../site/img/dropamine-logo.svg', import.meta.url), join(root, 'site/img/dropamine-logo.svg'));
    const fake = async u => ({ ok: true, json: async () => (/live/.test(u) ? { live: [{}, {}] } : /r=us/.test(u) ? US : EU) });
    const r = await writeRaidsOg(root, { fetchFn: fake, now: new Date('2026-12-09T10:16:00Z'), retired: false });
    assert.deepEqual(r.urls, ['https://dropamine.app/raids', 'https://dropamine.app/fr/raids']);
    assert.equal(r.v, '3-2-2026120910-pre');
    for (const lang of ['en', 'fr']) {
      const png = await readFile(join(root, `site/img/og-raids-${lang}.png`));
      assert.equal(png.readUInt32BE(16), 1200); assert.equal(png.readUInt32BE(20), 630);
      assert.ok(png.length < 300e3, 'image légère (WhatsApp)');
    }
    assert.match(await readFile(join(root, 'site/raids.html'), 'utf8'), /og-raids-en\.png\?v=3-2-2026120910-pre/);
    assert.match(await readFile(join(root, 'site/fr/raids.html'), 'utf8'), /og-raids-fr\.png\?v=3-2-2026120910-pre/);
    // API muette : l'image d'avant reste, avec sa version
    const r2 = await writeRaidsOg(root, { fetchFn: async () => ({ ok: false }), retired: false });
    assert.equal(r2.v, '3-2-2026120910-pre');
    // jamais d'image : l'image générique du site
    await rm(join(root, 'site/img/og-raids.v'));
    await writeRaidsOg(root, { fetchFn: async () => { throw new Error('réseau'); }, retired: false });
    assert.match(await readFile(join(root, 'site/raids.html'), 'utf8'), /property="og:image" content="https:\/\/dropamine\.app\/img\/og-en\.jpg"/);   // anglais : image générique anglaise (15/12)
    assert.match(await readFile(join(root, 'site/fr/raids.html'), 'utf8'), /property="og:image" content="https:\/\/dropamine\.app\/img\/og\.jpg"/);
    // page retirée : renvois seuls, aucun appel réseau
    let n = 0; const r3 = await writeRaidsOg(root, { fetchFn: async () => { n++; return { ok: false }; }, retired: true });
    assert.equal(n, 0); assert.equal(r3.v, '');
    for (const [f, p] of [['site/raids.html', '/spes'], ['site/fr/raids.html', '/fr/spes']]) { const h = await readFile(join(root, f), 'utf8'); assert.ok(h.includes(`<link rel="canonical" href="https://dropamine.app${p}">`) && h.includes('http-equiv="refresh"'), f); }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('pages et images générées non versionnées', () => {
  const gi = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
  for (const p of ['site/raids.html', 'site/img/og-raids-*.png', 'site/img/og-raids.v', 'site/fr/']) assert.ok(gi.split(/\r?\n/).includes(p), p);
});

test('avant l’ouverture (09/12 23:00 UTC) : open de l’API ignoré, ligne « Opens 9 Dec… » / « Ouverture ce soir 00:00 », v marqué -pre', () => {
  const api = { open: true, raids: RAIDS, firsts: [] };
  const pre = raidsState(api, api, { live: [{}] }, RAID_OPEN_S * 1e3 - 1);
  assert.equal(pre.pre, true); assert.equal(pre.open, false);
  assert.match(raidsOgSvg(pre, { lang: 'en' }), /bosses down · Opens 9 Dec, 3pm PST · midnight EU/);
  assert.match(raidsOgSvg(pre, { lang: 'fr' }), /boss tombés · Ouverture ce soir 00:00/);
  assert.ok(!/race is open/.test(raidsOgSvg(pre, { lang: 'en' })));
  assert.equal(ogVersion(pre, new Date('2026-12-09T11:00:00Z')), '0-1-2026120911-pre');
  const open = raidsState(api, api, { live: [{}] }, RAID_OPEN_S * 1e3);
  assert.equal(open.pre, false); assert.equal(open.open, true);
  assert.match(raidsOgSvg(open, { lang: 'en' }), /the race is open/);
  assert.equal(ogVersion(open, new Date('2026-12-09T23:00:00Z')), '0-1-2026120923');
});
