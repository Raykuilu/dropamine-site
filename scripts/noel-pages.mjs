// Noël : anciennes adresses (/secret-stranger/, /fr/illustre-inconnu/) devenues de simples redirections vers ?p=christmas (15/12, voir plus bas).
// Textes pris dans site/app.js (mêmes phrases que ?p=noel, une seule source) et objets dans site/data/noel.json.
// Écrite par le relevé avec les guides (writeGuides, scripts/guides-pages.mjs), donc dans le plan du site ; jamais versionnée.
// Données structurées : fil d'Ariane et questions affichées. Pas d'« Event » : Google demande un lieu, il n'y en a pas.
// Après le 2 janvier la page reste en ligne avec ses dates ; seuls les liens du site s'en vont (noelLive, site/app.js).
// 15/12 (user : « un nombre à jour dans l'aperçu du lien Noël ») : à chaque relevé (toutes les heures), le compteur de /hs/noel entre dans
// og:title, og:description et une image 1200 × 630 (site/img/og-noel-<langue>.png?v=<cadeaux>-<personnages>, nouvelle adresse à chaque
// changement : les messageries gardent l'image en cache). Nombres seulement, jamais de nom. Compteur fermé, nul ou en erreur : balises
// sans nombre et image générique du site. <title> et la description pour les moteurs ne changent pas.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { SITE } from './site-chrome.mjs';
import { renderPng, textW, OG_W, OG_H } from './raids-og.mjs';

export const NOEL_PATH = { en: '/secret-stranger/', fr: '/fr/illustre-inconnu/' };
// toutes les adresses qui mènent à ?p=christmas (15/12 : « dropamine.app/christmas » tapé à la main donnait une 404)
export const NOEL_REDIRECTS = [['/secret-stranger/', 'en'], ['/christmas/', 'en'], ['/fr/illustre-inconnu/', 'fr'], ['/fr/christmas/', 'fr'], ['/noel/', 'fr'], ['/fr/noel/', 'fr']];
export const NOEL_DATE = '2026-12-14';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const M = {
  en: { title: 'Secret Stranger: the WoW Forever Winter Veil gift event', other: 'En français', home: 'Home', crumb: 'Breadcrumb',
    desc: 'Got a letter from a secret stranger on WoW Forever? It’s a Winter Veil gift event between players, like a secret Santa, from 15 December to 2 January.',
    intro: 'A secret Santa of sorts for WoW Forever, run by players. One difference: the mail shows who sent it.',
    prof: { 129: 'First Aid', 197: 'Tailoring', 164: 'Blacksmithing', 165: 'Leatherworking', 171: 'Alchemy', 333: 'Enchanting', 202: 'Engineering', 185: 'Cooking' } },
  fr: { title: 'L’Illustre Inconnu : l’événement de Noël sur WoW Forever', other: 'In English', home: 'Accueil', crumb: 'Fil d’Ariane',
    desc: 'Une lettre d’un inconnu sur WoW Forever ? C’est L’Illustre Inconnu, un père Noël secret entre joueurs pour le Voile d’hiver, du 15 décembre au 2 janvier.',
    intro: 'Une sorte de père Noël secret pour WoW Forever, entre joueurs. Une différence : le courrier montre qui l’a envoyé.',
    prof: { 129: 'Secourisme', 197: 'Couture', 164: 'Forge', 165: 'Travail du cuir', 171: 'Alchimie', 333: 'Enchantement', 202: 'Ingénierie', 185: 'Cuisine' } },
};
export const NOEL_META = M;
// phrases xn* et lettre, telles qu'écrites dans site/app.js
export function noelTexts(app) {
  const T = {}; for (const m of app.matchAll(/^ {2}(xn\w+): (\[".*"\]),/gm)) T[m[1]] = JSON.parse(m[2]);
  const mail = JSON.parse(/^const NOEL_MAIL = (\[.*\]);$/m.exec(app)[1]);
  return { T, mail, trial: /^const NOEL_TRIAL = true;/m.test(app) };   // 3.22 pas encore publique : même phrase que sur ?p=noel
}
export const NOEL_API = 'https://api.dropamine.app/hs/noel';
// le compteur, sans rien d'autre (les noms du classement restent sur la page) ; null s'il n'y a rien de sûr à montrer
export const noelCount = j => { const ok = x => Number.isSafeInteger(x) && x > 0; return j?.open === true && ok(j.gifts) && ok(j.givers) ? { gifts: j.gifts, givers: j.givers } : null; };
const plural = (s, n, lang) => s.split('|')[new Intl.PluralRules(lang).select(n) === 'one' ? 0 : 1];
const num = (n, lang) => n.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US');
// textes de l'aperçu : mêmes phrases que le bloc « Les lutins » de ?p=noel (xnElG, xnElB)
export function noelOg(lang, app, c) {
  const fr = lang === 'fr', { T } = noelTexts(app), x = M[lang], title = T.xnTitle[fr ? 1 : 0];
  if (!c) return { title: x.title, desc: x.desc, alt: title };
  const n = num(c.gifts, lang), g = plural(T.xnElG[fr ? 1 : 0], c.gifts, lang), b = plural(T.xnElB[fr ? 1 : 0], c.givers, lang).replace('{n}', num(c.givers, lang));
  return { title: `${title}${fr ? ' :' : ':'} ${n} ${g} ${fr ? 'sur' : 'on'} WoW Forever`, desc: `${n} ${g} ${b} ${x.desc}`, alt: `${title}${fr ? ' :' : ':'} ${n} ${g} ${b}`,
    kick: fr ? 'Voile d’hiver sur WoW Forever' : 'Winter Veil on WoW Forever', g, b, n };
}
// image d'aperçu : le grand chiffre, comme celle de la page Raids (resvg et polices de server/vendor)
export function noelOgSvg(lang, app, c, logo = null) {
  const o = noelOg(lang, app, c), C = { bg: '#110d09', glow: '#2a1f14', gold: '#e8c88a', cream: '#efe2c6', mu: '#a8946f', kick: '#f0a050' }, SC = 'Cormorant SC', GA = 'Cormorant Garamond';
  const e = s => esc(s), head = `Dropamine · ${noelTexts(app).T.xnTitle[lang === 'fr' ? 1 : 0]}`, bsz = Math.min(36, Math.floor(36 * 1040 / Math.max(1, textW(o.b, 36))));
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
<defs><radialGradient id="g" cx="0.12" cy="0" r="1.1"><stop offset="0" stop-color="${C.glow}"/><stop offset="0.6" stop-color="${C.bg}" stop-opacity="0"/></radialGradient></defs>
<rect width="${OG_W}" height="${OG_H}" fill="${C.bg}"/><rect width="${OG_W}" height="${OG_H}" fill="url(#g)"/>
<path d="M0 562 C 300 548 520 552 700 556 S 1040 560 1200 548 L1200 630 L0 630Z" fill="#b85a46"/><path d="M0 584 C 280 572 540 578 720 580 S 1040 584 1200 572 L1200 630 L0 630Z" fill="#6a88c0"/><path d="M0 606 C 300 596 560 600 740 602 S 1060 604 1200 596 L1200 630 L0 630Z" fill="#5f9a4a"/>
${logo ? `<image x="58" y="40" width="64" height="64" xlink:href="${logo}"/>` : ''}<text x="${logo ? 136 : 64}" y="84" font-family="${SC}" font-weight="600" font-size="31" letter-spacing="3.5" fill="${C.gold}">${e(head)}</text>
<text x="600" y="160" text-anchor="middle" font-family="${SC}" font-weight="600" font-size="27" letter-spacing="5" fill="${C.kick}">${e(o.kick)}</text>
<text x="600" y="322" text-anchor="middle" font-family="${GA}" font-weight="600" font-size="170" fill="${C.cream}">${e(o.n)}</text>
<text x="600" y="436" text-anchor="middle" font-family="${SC}" font-weight="600" font-size="46" letter-spacing="2.5" fill="${C.gold}">${e(o.g)}</text>
<text x="600" y="496" text-anchor="middle" font-family="${GA}" font-size="${bsz}" fill="${C.mu}">${e(o.b)}</text>
</svg>`;
}
// 15/12 (user : « redirige tout vers christmas », « ne laisse pas de pages anciennes ») : une seule page Noël, la vue de l'app
// ?p=christmas (?p=christmas&lang=fr en français). Les anciennes adresses (/secret-stranger/, lien du post Reddit, et
// /fr/illustre-inconnu/) ne gardent qu'une redirection immédiate, sans contenu : refresh + location.replace + canonical.
// Elles gardent title, description et balises de partage (le compteur dans l'aperçu du lien) ; hors du plan du site.
export const NOEL_TARGET = { en: '/?p=christmas&lang=en', fr: '/?p=christmas&lang=fr' };   // langue toujours précisée (15/12 : un navigateur déjà en FR voyait la page en français)
export function noelPage(lang, app, gifts = null, count = null, ogImg = null) {
  const fr = lang === 'fr', x = M[lang], to = NOEL_TARGET[lang], url = SITE + to, img = ogImg || SITE + (fr ? '/img/og.jpg' : '/img/og-en.jpg'), og = noelOg(lang, app, count);
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(x.title)}</title>
<meta name="description" content="${esc(x.desc)}">
<link rel="canonical" href="${esc(url)}">
<meta http-equiv="refresh" content="0;url=${esc(to)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Dropamine"><meta property="og:locale" content="${fr ? 'fr_FR' : 'en_US'}">
<meta property="og:url" content="${esc(url)}"><meta property="og:title" content="${esc(og.title)}"><meta property="og:description" content="${esc(og.desc)}">
<meta property="og:image" content="${esc(img)}">${ogImg ? `<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="${OG_W}"><meta property="og:image:height" content="${OG_H}"><meta property="og:image:alt" content="${esc(og.alt)}">` : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(og.title)}"><meta name="twitter:description" content="${esc(og.desc)}"><meta name="twitter:image" content="${esc(img)}">
<script>location.replace(${JSON.stringify(to)} + location.hash)</script>
</head><body></body></html>
`;
}
// dernier état connu du compteur, pour la vue ?p=christmas (site/data/noel-live.json) : lu d'abord, puis remplacé par /hs/noel.
// Seuls les champs affichés, noms de ceux qui ont choisi de se montrer (déjà publics sur la page).
export const noelLive = j => j && typeof j === 'object' && typeof j.open === 'boolean' ? { open: j.open, gifts: j.gifts, givers: j.givers,
  top: (Array.isArray(j.top) ? j.top : []).filter(x => x && typeof x.name === 'string').slice(0, 10).map(({ name, cls, d }) => ({ name, cls: cls ?? null, d })), at: j.at || null } : null;
const getJ = (fetchFn, u) => fetchFn(u, { signal: AbortSignal.timeout(15e3) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
// écrit les redirections (et leurs images d'aperçu si le compteur répond) et le dernier compteur connu ; rien pour le plan du site.
// /hs/noel en panne pendant le relevé : le compteur déjà publié (dropamine.app/data/noel-live.json) est repris tel quel.
export async function writeNoel(root, { fetchFn = fetch } = {}) {
  const app = readFileSync(join(root, 'site/app.js'), 'utf8');
  const j = noelLive(await getJ(fetchFn, NOEL_API)) || noelLive(await getJ(fetchFn, SITE + '/data/noel-live.json')), c = noelCount(j), img = {};
  if (j) { mkdirSync(join(root, 'site/data'), { recursive: true }); writeFileSync(join(root, 'site/data/noel-live.json'), JSON.stringify(j)); }
  if (c) try {
    const logo = 'data:image/svg+xml;base64,' + readFileSync(join(root, 'site/img/dropamine-logo.svg')).toString('base64');
    mkdirSync(join(root, 'site/img'), { recursive: true });
    for (const lang of ['en', 'fr']) { await writeFile(join(root, `site/img/og-noel-${lang}.png`), await renderPng(noelOgSvg(lang, app, c, logo))); img[lang] = `${SITE}/img/og-noel-${lang}.png?v=${c.gifts}-${c.givers}`; }
  } catch (err) { console.warn(`· aperçu de Noël : ${err.message}`); for (const k in img) delete img[k]; }   // texte avec le nombre, image générique
  for (const [path, lang] of NOEL_REDIRECTS) { const f = join(root, 'site', path, 'index.html'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, noelPage(lang, app, null, c, img[lang])); }
  return [];
}
