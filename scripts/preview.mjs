// Aperçus de liens : personnages site/c/<région>/<slug>/, guildes site/g/<région>/<slug>/, sections (/classements/…)
// Une page minuscule avec ses balises Open Graph (titre, résumé, buste 3D) pour WhatsApp, Discord, etc.,
// qui renvoie aussitôt vers la fiche du personnage. Générées à chaque relevé, jamais versionnées.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const SITE = 'https://dropamine.app';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = n => Math.round(n).toLocaleString('fr-FR').replace(/ | /g, ' ');
// métiers en français (identifiants de l'API)
const PROF_FR = { 164: 'Forge', 165: 'Travail du cuir', 171: 'Alchimie', 182: 'Herboristerie', 185: 'Cuisine', 186: 'Minage', 197: 'Couture', 202: 'Ingénierie', 333: 'Enchantement', 356: 'Pêche', 393: 'Dépeçage', 129: 'Secourisme' };
// dossier sans accents (« disciplïne » → « discipline ») : adresse sûre partout
export const previewSlug = slug => String(slug).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9-]/g, '');
export const previewPath = p => `/c/${p.region || 'eu'}/${previewSlug(p.slug)}/`;

// la page minuscule : balises d'aperçu, puis renvoi immédiat vers la vraie page du site
function stubHtml({ title, desc, img, path, url, type = 'website', large = false, label }) {
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Dropamine">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:url" content="${esc(SITE + path)}">
<meta name="twitter:card" content="${large ? 'summary_large_image' : 'summary'}">
<meta name="theme-color" content="#110d09">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192">
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(url)}">
<meta http-equiv="refresh" content="0; url=${esc(url)}">
<script>location.replace(${JSON.stringify(url)});</script>
</head><body><a href="${esc(url)}">${esc(label || title)}</a></body></html>
`;
}
const ordFr = n => `${n}${n === 1 ? 'er' : 'e'}`;

// ---- guildes : site/g/<région>/<slug>/
export const guildPath = (region, slug) => `/g/${region || 'eu'}/${previewSlug(slug)}/`;
export function guildPreviewHtml(g, rank) {
  const region = g.region || 'eu', m = g.members;
  const url = `${SITE}/?p=guild${region !== 'eu' ? '&r=' + region : ''}&g=${encodeURIComponent(g.slug)}`;
  const title = `${g.name} · guilde ${region.toUpperCase()} · ${m.length} membre${m.length > 1 ? 's' : ''} · Dropamine`;
  const best = [...m].sort((a, b) => b.total - a.total)[0], n60 = m.filter(p => p.level >= 60).length;
  const desc = [`${ordFr(rank)} guilde au niveau total (${num(g.total)})`, n60 ? `${n60} au niveau 60` : null,
    best ? `meilleur : ${[best.name, best.surname].filter(Boolean).join(' ')} (${num(best.total)})` : null, 'WoW Forever'].filter(Boolean).join(' · ');
  return stubHtml({ title, desc, img: `${SITE}/img/og-guild.png`, path: guildPath(region, g.slug), url, large: true, label: g.name });
}

// ---- sections du site : /classements/, /guildes/, /groupes/, /nouveautes/
export const SECTIONS = [
  { dir: 'classements', p: 'rank', img: 'og.jpg', title: 'Classements · Dropamine Hiscores', desc: n => `${num(n.players)} personnages de WoW Forever classés compétence par compétence, vérifiés par l’armurerie officielle.` },
  { dir: 'guildes', p: 'guild', img: 'og-guild.png', title: 'Classement des guildes · Dropamine', desc: n => `${num(n.guilds)} guildes de WoW Forever classées : niveau total, niveaux 60, victoires honorables, métiers.` },
  { dir: 'groupes', p: 'runs', img: 'og.jpg', title: 'LFG, groupes de donjon · Dropamine', desc: () => 'Trouve ceux qui doivent faire les mêmes donjons que toi : sorties prévues, rôles, rappels.' },
  { dir: 'nouveautes', p: 'news', img: 'og.jpg', title: 'Nouveautés de l’addon · Dropamine', desc: () => 'Les dernières versions de Dropamine, l’addon WoW Forever qui fête chaque +1.' },
];
export const sectionHtml = (sec, counts) => stubHtml({ title: sec.title, desc: sec.desc(counts), img: `${SITE}/img/${sec.img}`, path: `/${sec.dir}/`, url: `${SITE}/?p=${sec.p}`, large: true });

// rang officiel (30/11, validé par le user) : le Score global (note sur 100, « Xᵉ sur N »), fourni par l'export du relevé (p.score)
const ordSup = n => `${n}${n === 1 ? 'ᵉʳ' : 'ᵉ'}`;
export const scoreLine = s => (s && Number.isFinite(s.v) && s.r > 0 ? `Score global ${s.v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / 100 · ${ordSup(s.r)} sur ${num(s.of)}` : null);
export function previewHtml(p) {
  const name = [p.name, p.surname].filter(Boolean).join(' ');
  const url = `${SITE}/?p=char&c=${encodeURIComponent((p.region || 'eu') + '/' + p.slug)}`;
  const title = `${name} · ${num(p.total)} / ${num(p.max || 2460)} · Dropamine Hiscores`;
  const top = [...(p.professions || [])].sort((a, b) => b.skill - a.skill).slice(0, 2).map(x => `${PROF_FR[x.id] || x.name} ${x.skill}`);
  const desc = [[p.class, String(p.race || '').toLowerCase()].filter(Boolean).join(' ') + ` · niveau ${p.level}`, p.guild?.name, scoreLine(p.score), ...top]
    .filter(Boolean).join(' · ');
  const img = p.inset || p.avatar || `${SITE}/img/og.jpg`;
  return stubHtml({ title, desc, img, path: previewPath(p), url, type: 'profile', label: `${name} · Dropamine` });
}

// Pages d'aperçu (01/12, « on veut un site rapide ») : plus une page par personnage connu (175 000 pages), seulement pour
// ceux qu'on partage vraiment ; guildes : les PREVIEW_GUILDS premières de chaque région et celles des inscrits.
// Un lien vers une page absente mène à la fiche (404.html renvoie /c/<région>/<slug>/ vers ?p=char).
// 10/12 (CHEF : artefact Pages de 428 642 fichiers, déploiement expiré) : « actif = a bougé en 7 jours » gardait presque tout le
// monde depuis le relevé serveur (211 000 pages, +10 000 par jour). Désormais un plafond ferme (PREVIEW_CAP) : inscrits, puis les
// PREVIEW_TOP premiers au Score global de chaque région, puis les plus gros gains des 7 derniers jours (niveau total, puis victoires
// honorables). Les fiches statiques data/c (secours de /hs/char) : inscrits et top de chaque région seulement (detailKeep).
export const PREVIEW_TOP = 2000, PREVIEW_GUILDS = 1000, PREVIEW_ACTIVE_DAYS = 7, PREVIEW_CAP = 30000;
const byRegionOf = players => { const m = new Map(); for (const p of players) (m.get(p.region || 'eu') ?? m.set(p.region || 'eu', []).get(p.region || 'eu')).push(p); return m; };
const sc = p => (p.score && Number.isFinite(p.score.v) ? p.score.v : -1);
// inscrits + top PREVIEW_TOP de chaque région au Score global
export function detailKeep(players, { top = PREVIEW_TOP } = {}) {
  const keep = new Set();
  for (const p of players) if (!p.preview) keep.add(p.key);
  for (const list of byRegionOf(players).values()) [...list].sort((a, b) => sc(b) - sc(a) || b.total - a.total).slice(0, top).forEach(p => keep.add(p.key));
  return keep;
}
// gain depuis la date cut (AAAA-MM-JJ) : dernier point moins le dernier point d'avant cut (ou le premier connu) ; rien si pas de point récent
export function recentGain(p, cut) {
  const h = p.history || [], last = h[h.length - 1];
  if (!last || last.d < cut) return { t: 0, hk: 0 };
  let base = h[0];
  for (let i = h.length - 1; i >= 0; i--) if (h[i].d < cut) { base = h[i]; break; }
  return { t: (last.t ?? 0) - (base.t ?? 0), hk: (last.hk ?? 0) - (base.hk ?? 0) };
}
export function previewKeep(players, { now = Date.now(), cap = PREVIEW_CAP, top = PREVIEW_TOP } = {}) {
  const keep = detailKeep(players, { top }), cut = new Date(now - PREVIEW_ACTIVE_DAYS * 864e5).toISOString().slice(0, 10);
  const movers = [];
  for (const p of players) {
    if (keep.has(p.key)) continue;
    const g = recentGain(p, cut);
    if (g.t > 0 || g.hk > 0) movers.push([p.key, g]);
  }
  movers.sort((a, b) => b[1].t - a[1].t || b[1].hk - a[1].hk || (a[0] < b[0] ? -1 : 1));
  for (const [k] of movers) { if (keep.size >= cap) break; keep.add(k); }
  return keep;
}

// les pages, refaites à chaque relevé (un personnage retiré perd la sienne) ; keep : les personnages qui ont la leur
export async function writePreviews(root, players, keep = null) {
  const dir = join(root, 'site/c');
  await rm(dir, { recursive: true, force: true });
  const byRegion = new Map();
  for (const p of players) (byRegion.get(p.region || 'eu') ?? byRegion.set(p.region || 'eu', []).get(p.region || 'eu')).push(p);
  let n = 0;
  for (const list of byRegion.values()) {
    for (const p of list) {
      if (!p.slug || (keep && !keep.has(p.key))) continue;
      const d = join(dir, p.region || 'eu', previewSlug(p.slug));
      await mkdir(d, { recursive: true });
      await writeFile(join(d, 'index.html'), previewHtml(p));
      n++;
    }
  }
  // guildes (par région, même ordre que le classement des guildes du site)
  await rm(join(root, 'site/g'), { recursive: true, force: true });
  let guildCount = 0;
  for (const [region, list] of byRegion) {
    const m = new Map();
    for (const p of list) if (p.guild?.slug) (m.get(p.guild.slug) ?? m.set(p.guild.slug, { ...p.guild, region, members: [] }).get(p.guild.slug)).members.push(p);
    const gs = [...m.values()].map(g => ({ ...g, total: g.members.reduce((t, p) => t + p.total, 0) })).sort((a, b) => b.total - a.total);
    for (const [i, g] of gs.entries()) {
      guildCount++;
      if (keep && i >= PREVIEW_GUILDS && !g.members.some(p => !p.preview)) continue;   // au-delà des premières : guildes des inscrits seulement
      const d = join(root, 'site/g', region, previewSlug(g.slug));
      await mkdir(d, { recursive: true });
      await writeFile(join(d, 'index.html'), guildPreviewHtml(g, i + 1));
      n++;
    }
  }
  // sections
  for (const sec of SECTIONS) {
    const d = join(root, 'site', sec.dir);
    await mkdir(d, { recursive: true });
    await writeFile(join(d, 'index.html'), sectionHtml(sec, { players: players.length, guilds: guildCount }));
    n++;
  }
  return n;
}
