// Page de partage de « Spés » (18/12, CHEF) : /spes (anglais) et /fr/spes (français), GitHub Pages sert site/spes.html et site/fr/spes.html.
// GitHub Pages renvoyait les balises de l'accueil pour /?p=dps : ces pages portent leurs propres titre, description, canonical, Open Graph
// et Twitter, puis ouvrent la page Spés du site (script ; jamais de meta refresh sur cette page, que certains robots suivent).
// Tant que DPS_PUBLIC est false dans site/app.js, la page est « noindex » (rien de public ne change) ; à true, elle devient indexable
// et c'est elle que le sitemap et l'ancien /raids visent (raids-og.mjs).
// Fichiers versionnés, régénérés par : node scripts/spes-page.mjs   (un test vérifie qu'ils sont à jour)
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';

export const SITE = 'https://dropamine.app';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const TXT = {
  en: { title: 'Spec ranking · Dropamine', desc: 'Which spec performs best in raids? The ranking by role (damage, healing, tanking), measured on ranked parses.',
    alt: 'Dropamine spec ranking', path: '/spes', go: '/?p=dps', link: 'Open the spec ranking', img: '/img/og-en.jpg', loc: 'en_US' },
  fr: { title: 'Classement des spés · Dropamine', desc: 'Quelle spé joue le mieux en raid ? Le classement par rôle (dégâts, soins, tanking), mesuré sur les parses classés.',
    alt: 'Classement des spés Dropamine', path: '/fr/spes', go: '/?p=dps&lang=fr', link: 'Ouvrir le classement des spés', img: '/img/og.jpg', loc: 'fr_FR' },
};
// lit le drapeau unique de la page (site/app.js) : jamais dupliqué ici
export const dpsPublic = (root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')) => /^const DPS_PUBLIC = true;/m.test(readFileSync(join(root, 'site/app.js'), 'utf8'));

export function spesPageHtml(lang, { pub = false } = {}) {
  const T = TXT[lang] || TXT.en, o = lang === 'fr' ? TXT.en : TXT.fr, url = SITE + T.path, img = SITE + T.img;
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(T.title)}</title>
<meta name="description" content="${esc(T.desc)}">
${pub ? '' : '<meta name="robots" content="noindex">\n'}<link rel="canonical" href="${esc(url)}">
<link rel="alternate" hreflang="${lang}" href="${esc(url)}"><link rel="alternate" hreflang="${lang === 'fr' ? 'en' : 'fr'}" href="${esc(SITE + o.path)}"><link rel="alternate" hreflang="x-default" href="${esc(SITE + TXT.en.path)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Dropamine">
<meta property="og:locale" content="${T.loc}">
<meta property="og:title" content="${esc(T.title)}">
<meta property="og:description" content="${esc(T.desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:alt" content="${esc(T.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(T.title)}">
<meta name="twitter:description" content="${esc(T.desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="twitter:image:alt" content="${esc(T.alt)}">
<meta name="theme-color" content="#110d09">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192">
<script>location.replace(${JSON.stringify(T.go)});</script>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#110d09;color:#efe2c6;font:18px Georgia,serif}a{color:#e8c88a}</style>
</head><body><a href="${esc(T.go)}">${esc(T.link)}</a></body></html>
`;
}

export async function writeSpesPages(root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')) {
  const pub = dpsPublic(root);
  for (const lang of ['en', 'fr']) { const f = join(root, 'site', TXT[lang].path.slice(1) + '.html'); await mkdir(dirname(f), { recursive: true }); await writeFile(f, spesPageHtml(lang, { pub })); }
  return { pub, urls: ['en', 'fr'].map(l => SITE + TXT[l].path) };
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) writeSpesPages().then(r => console.log(`spés : ${r.urls.join(', ')} · ${r.pub ? 'public' : 'noindex (DPS_PUBLIC=false)'}`));
