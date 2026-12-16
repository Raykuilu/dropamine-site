// 03/12 (SEO du Wrapped, go du user) : robots.txt de api.dropamine.app et plan du site des pages /w/<région>/<slug>.
// Le plan est construit par le fil des statistiques (il lit déjà toutes les fiches à chaque recalcul) : aucune requête de plus,
// rien dans le fil du relevé. Seulement les fiches lues de niveau 10 et plus, lastmod = jour de la dernière lecture.
import { isoDay } from './crawl-lib.mjs';

// adresse publique d'une page /w/ (anglais par défaut, ?l=fr en français)
export const wPageUrl = (publicUrl, key, lang) => { const i = key.indexOf('/'); return `${publicUrl}/w/${key.slice(0, i)}/${encodeURIComponent(key.slice(i + 1))}${lang === 'fr' ? '?l=fr' : ''}`; };
export const SITEMAP_MAX = 45000;   // 50 000 au plus par fichier (protocole) ; 45 000 pour la marge, comme le site
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// 16/12 (CHEF, E3) : robots d'IA refusés partout (ClaudeBot martelait /w/, ~2 000 refus par heure) ; bloc * inchangé
export const AI_BOTS = ['ClaudeBot', 'GPTBot', 'CCBot', 'Google-Extended', 'Bytespider', 'Amazonbot', 'Meta-ExternalAgent'];
export function robotsTxt(publicUrl) {
  return [...AI_BOTS.map(b => 'User-agent: ' + b), 'Disallow: /', '','User-agent: *', 'Allow: /w/', 'Allow: /wrapped/', 'Allow: /sitemap', 'Disallow: /', '', `Sitemap: ${publicUrl}/sitemap.xml`, ''].join('\n');
}
// fiche (allPlayers) → [clé, numéro de jour] si elle a une page Wrapped utile, sinon null
export const sitemapEntry = p => (p?.key && p.level >= 10 && p.stats && typeof p.stats === 'object' && Object.keys(p.stats).length ? [p.key, Number.isFinite(p.fetched) ? p.fetched : null] : null);
// entrées → { index, parts } : un index (toujours) et des fichiers de 50 000 adresses au plus, triés par clé (stables d'un calcul à l'autre)
export function sitemapFiles(entries, publicUrl) {
  const list = [...entries].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)), parts = [];
  for (let i = 0; i === 0 || i < list.length; i += SITEMAP_MAX) {   // au moins un fichier (vide s'il le faut)
    const chunk = list.slice(i, i + SITEMAP_MAX);
    parts.push('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + chunk.map(([k, d]) => `<url><loc>${xml(wPageUrl(publicUrl, k, 'en'))}</loc>${d != null ? `<lastmod>${isoDay(d)}</lastmod>` : ''}</url>`).join('\n')
      + '\n</urlset>\n');
  }
  const last = list.reduce((m, [, d]) => (d != null && d > m ? d : m), -1);
  const index = '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + parts.map((_, i) => `<sitemap><loc>${xml(`${publicUrl}/sitemap-w-${i + 1}.xml`)}</loc>${last >= 0 ? `<lastmod>${isoDay(last)}</lastmod>` : ''}</sitemap>`).join('\n')
    + '\n</sitemapindex>\n';
  return { index, parts };
}
// écrit le plan dans dir (fichiers temporaires puis renommage) ; anciens fichiers en trop retirés
export function writeSitemap(fs, dir, files) {
  fs.mkdirSync(dir, { recursive: true });
  const put = (name, text) => { fs.writeFileSync(`${dir}/${name}.tmp`, text); fs.renameSync(`${dir}/${name}.tmp`, `${dir}/${name}`); };
  files.parts.forEach((t, i) => put(`w-${i + 1}.xml`, t));
  put('index.xml', files.index);
  for (const f of fs.readdirSync(dir)) { const m = /^w-(\d+)\.xml$/.exec(f); if (m && +m[1] > files.parts.length) fs.rmSync(`${dir}/${f}`, { force: true }); }
}
