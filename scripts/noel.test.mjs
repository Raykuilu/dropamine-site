// Page Noël (?p=noel) : ouverte à tous (14/12 au soir) jusqu’au 2 janvier, 8 métiers, 7 langues, ni compteur ni classement
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { noelPage, noelTexts, NOEL_PATH, NOEL_META, noelCount, noelOg, noelOgSvg, writeNoel } from './noel-pages.mjs';

const read = p => readFileSync(new URL('../site/' + p, import.meta.url), 'utf8');
const app = read('app.js'), html = read('index.html'), css = read('style.css'), data = JSON.parse(read('data/noel.json'));
const mod = app.slice(app.indexOf('/* ---------- Page Noël'), app.indexOf('function renderRaids()'));
const LANGS = ['en', 'fr', 'de', 'es', 'it', 'pt', 'ru'];

test('vue branchée : VIEWS, panneau, dessin, titre', () => {
  assert.match(app, /VIEWS\.push\('noel'\)/); assert.match(app, /noel: '#noel-panel'/); assert.match(app, /noel: \(\) => Noel\.render\(\)/); assert.match(app, /noel: 'xnTitle'/);
  assert.match(html, /<section class="view" id="noel" aria-label="Christmas"><div class="panel" id="noel-panel"><\/div><\/section>/);
});

test('ouverte à tous jusqu’au 2 janvier compris, lien depuis l’accueil (visiteur et connecté), minuit sans recharger', () => {
  assert.match(mod, /const NOEL_OPEN = true;/); assert.match(mod, /const NOEL_TRIAL = false;/);
  assert.match(mod, /if \(!noelLive\(\)\) return home\(\);\s+if \(!NOEL_OPEN\) \{[\s\S]*?if \(!Bnet\.admin\?\.\(\)\) return home\(\);/);
  const live = new Function('now', app.match(/const noelLive = \(now = new Date\(\)\) => ([^;]+);/)[1].replace(/^/, 'return '));
  assert.equal(live(new Date(2026, 11, 14, 23, 59)), true); assert.equal(live(new Date(2027, 0, 2, 23, 59)), true); assert.equal(live(new Date(2027, 0, 3)), false);
  assert.match(app, /noelOk\(\) && fact\(\)\.view !== 'noel' && \['noel', t\('xnTitle'\)/); assert.match(app, /mode\(\) === 'me' && noelOk\(\) && !ban\(\) \? `<a href="\$\{noelPath\(\)\}"/);
  assert.match(app, /if \(d === today\) return; today = d; if \(state\.view === 'home'\) news\(\);/);
});

test('phrase « 3.22 en essai » : une seule constante, sous les deux boutons, aussi dans les pages sans JavaScript', () => {
  assert.equal(mod.split("${NOEL_TRIAL ? `<p class=\"xn-note\">${t('xnTrial')}</p>` : ''}").length - 1, 2); assert.match(mod, /xnDates'\)\}<\/span><\/div>\$\{NOEL_TRIAL/);
  for (const [v, n] of [['true', 2], ['false', 0]]) for (const l of ['en', 'fr']) assert.equal(noelPage(l, app.replace(/const NOEL_TRIAL = \w+;/, `const NOEL_TRIAL = ${v};`), data).split('3.22').length - 1, n, l + v);
  const other = [...mod.matchAll(/^ {2}(xn\w+): \[(.*)\],$/gm)].filter(m => m[1] !== 'xnTrial' && /3\.22/.test(m[2]));
  assert.equal(other.length, 0, '3.22 citée ailleurs');
});

test('textes : toutes les clés dans les 7 langues, mêmes variables', () => {
  const keys = [...mod.matchAll(/^ {2}(xn\w+): \[/gm)].map(m => m[1]); assert.equal(keys.length, 43);
  for (const l of LANGS.slice(2)) { const ui = JSON.parse(read(`data/i18n/${l}.json`)).ui;
    for (const k of keys) assert.ok(ui[k]?.trim(), `${l} ${k}`);
    assert.match(ui.xnRange, /\{a\}.*\{b\}/, l); }
});

test('colis : 8 métiers, objets nommés dans les 7 langues, niveaux de 1 à 300 dans l’ordre', () => {
  assert.deepEqual(data.langs, LANGS); assert.deepEqual(data.p.map(x => x[0]).sort(), [129, 164, 165, 171, 185, 197, 202, 333].sort());
  for (const [id, items] of data.p) { assert.ok(items.length >= 5, id);
    for (const [item, a, b, ic, names] of items) { assert.ok(item > 0 && a >= 1 && a < b && b <= 300, `${id} ${item} ${a}-${b}`); assert.match(ic, /^\w+$/);
      assert.equal(names.length, 7); for (const n of names) assert.ok(n && !/[[\]]/.test(n), `${item} ${n}`); } }
});

test('clavier et lecteur d’écran : onglets complets, focus visible ; tailles de l’échelle', () => {
  for (const s of ['role="tablist"', 'role="tab"', 'role="tabpanel"', 'aria-selected=', 'aria-controls="xn-give"', 'ArrowDown', 'Home: 0']) assert.ok(mod.includes(s), s);
  assert.match(css, /\.xn-tabs button:focus-visible/);
  const own = css.slice(css.indexOf('/* ---------- Page Noël'), css.indexOf('/* ==== Échelle typo'));
  for (const m of own.matchAll(/font-size:([^;}]+)/g)) assert.match(m[1], /^var\(--fs-/);
});

test('textes accordés à l’addon 3.22 : rien d’anonyme, rien de promis, aucun prix, case jamais cochée d’avance ; plus aucun fichier d’essai', () => {
  const bad = /anonym|anónim|anonim|аноним|\bprice|\bprix\b|\bpreis|\bprecio|\bprezzo|\bpreço|\bцен[аы]|guarant|garanti/i;
  for (const l of LANGS) { const ui = l === 'en' || l === 'fr' ? null : JSON.parse(read(`data/i18n/${l}.json`)).ui;
    for (const m of mod.matchAll(/^ {2}(xn\w+): (\[.*\]),/gm)) { const x = ui ? ui[m[1]] : JSON.parse(m[2])[l === 'fr' ? 1 : 0]; assert.doesNotMatch(x, bad, l + ' ' + m[1]); } }
  assert.match(mod, /jamais cochée d’avance/); assert.match(mod, /Des ressources seulement/); assert.match(mod, /une étoffe ou un ingrédient de cuisine/);
  assert.ok(!existsSync(new URL('../site/essai', import.meta.url)));
});

test('lettre du jeu : en anglais, mot pour mot, dans toutes les langues', () => {
  const { mail } = noelTexts(app);
  assert.deepEqual(mail, ["Merry Christmas!", "Merry Christmas from a player of your faction! Here are some materials to help you level up your professions.", "Happy Winter Veil! Pass it on: be someone's secret stranger too!"]);
  assert.equal(mod.split('lang="en-GB">${esc(NOEL_MAIL[').length, 3);
});

test('pages lisibles sans JavaScript : un h1, title et description propres, canonical, hreflang, questions affichées = données structurées', () => {
  const out = (h) => h.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  for (const l of ['en', 'fr']) { const h = noelPage(l, app, data), body = out(h.slice(h.indexOf('<main'), h.indexOf('</main>')));
    assert.equal(h.split('<h1').length, 2); assert.ok(out(h).includes('<title>' + NOEL_META[l].title + '</title>')); assert.ok(NOEL_META[l].title.length <= 60 && NOEL_META[l].desc.length >= 120 && NOEL_META[l].desc.length <= 160);
    assert.ok(h.includes('<link rel="canonical" href="https://dropamine.app' + NOEL_PATH[l] + '">'));
    for (const [k, p] of [['en', NOEL_PATH.en], ['fr', NOEL_PATH.fr], ['x-default', NOEL_PATH.en]]) assert.ok(h.includes('hreflang="' + k + '" href="https://dropamine.app' + p + '"'), k);
    const json = [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(m => JSON.parse(m[1])), faq = json.find(j => j['@type'] === 'FAQPage');
    assert.equal(faq.mainEntity.length, 4); for (const q of faq.mainEntity) { assert.ok(body.includes('<h3>' + q.name + '</h3><p>' + q.acceptedAnswer.text + '</p>'), q.name); }
    assert.ok(!json.some(j => j['@type'] === 'Event' || j.offers || j.location));
    assert.doesNotMatch(body, /undefined|anonym|\bprice|\bprix\b/i); assert.match(body, l === 'en' ? /secret stranger[\s\S]*Santa|Santa[\s\S]*secret stranger/i : /père Noël secret/); }
  assert.notEqual(NOEL_META.en.title, NOEL_META.fr.title);
  assert.match(app, /state\.view === 'noel' \? noelPath\(\)/);
  assert.match(readFileSync(new URL('./guides-pages.mjs', import.meta.url), 'utf8'), /noel = await writeNoel\(root\);[\s\S]*\.\.\.noel\];/);
});

// bloc « Les lutins » : la vraie fonction du site, avec de fausses réponses du serveur
const elves = (lang = 'fr') => { const a = mod.indexOf('  let elves = null'), b = mod.indexOf('  const putElves'), { T: X } = noelTexts(app);
  const ui = lang === 'en' || lang === 'fr' ? null : JSON.parse(read(`data/i18n/${lang}.json`)).ui;
  const t = (k, o = {}) => (ui ? ui[k] : X[k][lang === 'fr' ? 1 : 0]).replace(/\{(\w+)\}/g, (m, v) => o[v] ?? m), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  return new Function('t', 'fmt', 'LANG', 'esc', 'CLASS_COL', 'NOEL_MIN', mod.slice(a, b) + '; return { elvesHtml, pl };')(t, String, lang, esc, { 1: '#c79c6e' }, 100); };
const board = (o = {}) => ({ open: true, gifts: 137, givers: 21, top: [{ name: 'Ray Mox', cls: 1, d: 14 }, { name: 'Титхи Джиббериш', cls: null, d: 1 }], ...o });

test('lutins : ouverts à tous ; rien à montrer, adresse fermée ou en erreur = pas de bloc', () => {
  assert.match(mod, /const NOEL_ELVES_OPEN = true;/); assert.match(mod, /const NOEL_MIN = 1;/);
  assert.match(mod, /if \(!NOEL_ELVES_OPEN\) \{ if \(!Bnet\.ready\?\.\(\)\) await Bnet\.whenReady\?\.\(\); if \(!Bnet\.admin\?\.\(\)\) \{ elves = null; return putElves\(\); \} \}/);
  assert.match(mod, /elves = r\.ok \? await r\.json\(\) : null; \} catch \{ elves = null; \}/); assert.match(mod, /id="xn-elves" hidden/);
  const { elvesHtml } = elves(); for (const j of [null, {}, { error: 'inconnu' }, board({ open: false }), board({ top: [] }), board({ top: 'x' }), board({ top: [{ name: 'A', cls: 1, d: 0 }, { name: '', d: 3 }, null] })]) assert.equal(elvesHtml(j), '', JSON.stringify(j));
});

test('lutins : total dès 100 cadeaux seulement, jamais de 0, noms échappés, couleur de classe, dix au plus', () => {
  const { elvesHtml } = elves(), h = elvesHtml(board());
  assert.match(h, /xn-big">137<.*cadeaux offerts.*par 21 personnages, depuis le 15 décembre\./); assert.match(h, /<b style="color:#c79c6e">Ray Mox<\/b><span>14</); assert.match(h, /<b>Титхи Джиббериш<\/b><span>1<span class="sr"> personnage</);
  assert.match(elvesHtml(board({ gifts: 100 })), /xn-big">100</); for (const o of [{ gifts: 99 }, { gifts: 0 }, { gifts: 'x' }, { givers: 0 }]) { const x = elvesHtml(board(o)); assert.doesNotMatch(x, /xn-big|cadeau/); assert.match(x, /<h2>Les lutins<\/h2>/); }
  assert.doesNotMatch(elvesHtml(board({ top: [{ name: '<img src=x onerror=alert(1)>', cls: 1, d: 2 }] })), /<img/);
  assert.equal(elvesHtml(board({ top: Array.from({ length: 14 }, (_, i) => ({ name: 'N' + i, cls: 1, d: 20 - i })) })).split('<li>').length, 11);
});

test('lutins : singulier et pluriel dans les 7 langues, autant de formes que la langue en demande', () => {
  for (const l of LANGS) { const { pl } = elves(l); for (const k of ['xnElG', 'xnElB', 'xnElU']) for (const n of [1, 2, 5, 21, 1284, 2000000]) { const x = pl(k, n); assert.ok(x && !/[|{}]|undefined/.test(x), `${l} ${k} ${n} ${x}`); } }
  assert.equal(elves('fr').pl('xnElG', 1), 'cadeau offert'); assert.equal(elves('fr').pl('xnElB', 1), 'par 1 personnage, depuis le 15 décembre.'); assert.equal(elves('en').pl('xnElU', 1), 'character');
  const ru = elves('ru').pl; assert.deepEqual([1, 3, 5, 21].map(n => ru('xnElU', n)), ['персонаж', 'персонажа', 'персонажей', 'персонаж']);
});

// aperçu de lien (15/12) : le compteur de /hs/noel dans og:title, og:description et l'image ; jamais de nom, rien si le compteur est en erreur
test('aperçu du lien Noël : nombres seulement, singulier et pluriel, rien si le compteur est fermé, nul ou en erreur', () => {
  const j = { open: true, gifts: 5, givers: 2, top: [{ name: 'Dé Monique', cls: 9, d: 3 }] };
  assert.deepEqual(noelCount(j), { gifts: 5, givers: 2 });
  for (const x of [null, {}, { error: 'indisponible' }, { ...j, open: false }, { ...j, gifts: 0 }, { ...j, givers: 0 }, { ...j, gifts: '5' }, { ...j, gifts: 1.5 }]) assert.equal(noelCount(x), null, JSON.stringify(x));
  assert.deepEqual([noelOg('en', app, { gifts: 5, givers: 2 }).title, noelOg('fr', app, { gifts: 5, givers: 2 }).title], ['Secret Stranger: 5 gifts given on WoW Forever', 'L’Illustre Inconnu : 5 cadeaux offerts sur WoW Forever']);
  assert.equal(noelOg('fr', app, { gifts: 1, givers: 1 }).desc.slice(0, 57), '1 cadeau offert par 1 personnage, depuis le 15 décembre. ');
  assert.equal(noelOg('en', app, { gifts: 12480, givers: 1312 }).desc.slice(0, 57), '12,480 gifts given by 1,312 characters, since 15 December');
  for (const l of ['en', 'fr']) {
    const h = noelPage(l, app, data, noelCount(j), `https://dropamine.app/img/og-noel-${l}.png?v=5-2`), og = h.slice(h.indexOf('<meta property="og:'), h.indexOf('<meta name="theme-color"'));
    assert.doesNotMatch(og + noelOgSvg(l, app, noelCount(j)), /Monique/); assert.match(og, /og:title" content="[^"]*5 /); assert.match(og, /twitter:description" content="5 /);
    assert.match(og, new RegExp(`og:image" content="https://dropamine.app/img/og-noel-${l}.png\\?v=5-2"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`));
    const none = noelPage(l, app, data); assert.ok(none.includes(`og:title" content="${NOEL_META[l].title.replace(/&/g, '&amp;')}"`)); assert.ok(none.includes(`og:image" content="https://dropamine.app/img/${l === 'fr' ? 'og.jpg' : 'og-en.jpg'}">\n`), 'image générique dans la langue de la page');
    assert.ok(h.includes('<title>' + NOEL_META[l].title + '</title>') && h.includes(`<meta name="description" content="${NOEL_META[l].desc}">`), 'title et description des moteurs : inchangés');
  }
});

test('aperçu du lien Noël : compteur en erreur = pages écrites sans nombre et sans image', async () => {
  const { mkdtempSync, mkdirSync, copyFileSync, existsSync: ex, readFileSync: rd, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const d = mkdtempSync(join(tmpdir(), 'noel-og-')); try {
    for (const f of ['app.js', 'data/noel.json']) { mkdirSync(join(d, 'site', f, '..'), { recursive: true }); copyFileSync(new URL('../site/' + f, import.meta.url), join(d, 'site', f)); }
    const u = await writeNoel(d, { fetchFn: async () => ({ ok: false, status: 503 }) }); assert.equal(u.length, 2);
    for (const l of ['en', 'fr']) { const h = rd(join(d, 'site', NOEL_PATH[l], 'index.html'), 'utf8'); assert.ok(h.includes(`og:image" content="https://dropamine.app/img/${l === 'fr' ? 'og.jpg' : 'og-en.jpg'}"`)); assert.ok(!ex(join(d, 'site/img/og-noel-' + l + '.png'))); }
  } finally { rmSync(d, { recursive: true, force: true }); }
});
