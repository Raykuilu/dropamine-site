// 18/12 (CHEF) : page de partage /spes et /fr/spes, redirection de l'ancien /raids, note Soins/Tanking
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spesPageHtml, TXT, SITE, dpsPublic } from './spes-page.mjs';
import { raidsPageHtml } from './raids-og.mjs';
const rd = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const app = rd('site/app.js');

test('pages /spes et /fr/spes versionnées = générateur (node scripts/spes-page.mjs), balises propres', () => {
  const pub = dpsPublic();
  assert.equal(pub, false, 'DPS_PUBLIC reste false : rien de public ne change');
  for (const [lang, f] of [['en', 'site/spes.html'], ['fr', 'site/fr/spes.html']]) {
    let h = spesPageHtml(lang, { pub }); if (lang === 'en') assert.equal(rd(f), h, f + ' à régénérer'); else if (existsSync(new URL('../' + f, import.meta.url))) assert.equal(rd(f), h, f + ' à régénérer');   // site/fr/ n'est pas versionné : écrit par le relevé (writeSpesPages)
    const T = TXT[lang];
    for (const s of [`<title>${T.title}</title>`, `<link rel="canonical" href="${SITE + T.path}">`, `<meta property="og:title" content="${T.title}">`, `<meta property="og:url" content="${SITE + T.path}">`, '<meta property="og:image" content="https://dropamine.app/img/', '<meta name="twitter:card" content="summary_large_image">', `<meta name="twitter:title" content="${T.title}">`, `<html lang="${lang}">`]) assert.ok(h.includes(s), s);
    assert.ok(h.includes('<meta name="robots" content="noindex">'), 'noindex tant que DPS_PUBLIC est false');
    assert.ok(!/http-equiv="refresh"/.test(h), 'jamais de meta refresh sur la page de partage');
    assert.ok(h.includes('location.replace(' + JSON.stringify(T.go) + ')'));
    assert.doesNotMatch(h, /WCL|Warcraft|admin/i);
  }
  assert.equal(TXT.fr.title, 'Classement des spés · Dropamine'); assert.match(TXT.en.title, /Spec ranking/);
  assert.ok(!spesPageHtml('fr', { pub: true }).includes('noindex'), 'public : indexable');
});
test('DPS_PUBLIC = true : l’ancien /raids renvoie vers /spes (canonical + meta refresh) ; false : page Raids inchangée', () => {
  const R = raidsPageHtml('en', 'https://dropamine.app/img/og-raids-en.png?v=1', { down: 4, total: 22 }, { retired: false });
  assert.ok(R.includes('og:title') && !/http-equiv="refresh"/.test(R), 'inchangée');
  assert.equal(raidsPageHtml('en', 'x', { down: 4 }), raidsPageHtml('en', 'x', { down: 4 }, { retired: false }), 'drapeau false = défaut inchangé');
  for (const [lang, path] of [['en', '/spes'], ['fr', '/fr/spes']]) { const h = raidsPageHtml(lang, 'x', null, { retired: true });
    assert.ok(h.includes(`<link rel="canonical" href="${SITE + path}">`) && h.includes(`<meta http-equiv="refresh" content="0;url=${SITE + path}">`) && h.includes(`location.replace("${path}")`), lang); }
});
test('Soins et Tanking : note « rangs mondiaux, pas un 80e percentile, ne se compare pas aux dégâts » (FR/EN, sans jargon)', () => {
  assert.ok(app.includes("dvRoleNote: ['Healing and tanking: the figures are world ranks ({k}, {k2} and {k3} best), not an 80th percentile. They cannot be compared with damage.', 'Soins et tanking : les valeurs sont des rangs mondiaux ({k}, {k2} et {k3} meilleur), pas un 80e percentile. Elles ne se comparent pas aux dégâts.']"));
  assert.ok(app.includes("${p.rl !== 'dps' ? `<p class=\"dv-note dv-rolen\" role=\"note\">${t('dvRoleNote',"), 'affichée pour Soins et Tanking seulement');
});
