// Aperçus de liens : personnages site/c/<région>/<slug>/, guildes site/g/<région>/<slug>/, sections (/classements/…)
// Une page minuscule avec ses balises Open Graph (titre, résumé, buste 3D) pour WhatsApp, Discord, etc.,
// qui renvoie aussitôt vers la fiche du personnage. Générées à chaque relevé, jamais versionnées.
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const SITE = 'https://dropamine.app';
// 15/12 (user : « une carte par langue ») : chaque page existe en anglais (/c/…, /g/…, /rankings/…) et en français (/fr/c/…, /fr/g/…,
// /classements/… : adresses d'avant gardées). La page renvoie vers le site dans sa langue (&lang=). Les autres langues du site
// prennent la carte anglaise. Images génériques : og-en.jpg et og-guild-en.jpg en anglais, og.jpg et og-guild.png en français.
export const LANGS_PV = ['en', 'fr'];
const isFr = lang => lang === 'fr';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const numFr = n => Math.round(n).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');
const numOf = lang => (isFr(lang) ? numFr : n => Math.round(n).toLocaleString('en-US'));
const num = numFr;
// métiers en français (identifiants de l'API) ; en anglais : le nom de l'API
const PROF_FR = { 164: 'Forge', 165: 'Travail du cuir', 171: 'Alchimie', 182: 'Herboristerie', 185: 'Cuisine', 186: 'Minage', 197: 'Couture', 202: 'Ingénierie', 333: 'Enchantement', 356: 'Pêche', 393: 'Dépeçage', 129: 'Secourisme' };
const PROF_EN = { 164: 'Blacksmithing', 165: 'Leatherworking', 171: 'Alchemy', 182: 'Herbalism', 185: 'Cooking', 186: 'Mining', 197: 'Tailoring', 202: 'Engineering', 333: 'Enchanting', 356: 'Fishing', 393: 'Skinning', 129: 'First Aid' };
// classe et race en anglais (identifiants Blizzard) ; en français : les noms de l'export (déjà en français)
const CLASS_EN = { 1: 'Warrior', 2: 'Paladin', 3: 'Hunter', 4: 'Rogue', 5: 'Priest', 7: 'Shaman', 8: 'Mage', 9: 'Warlock', 11: 'Druid' };
const RACE_EN = { 1: 'Human', 2: 'Orc', 3: 'Dwarf', 4: 'Night Elf', 5: 'Undead', 6: 'Tauren', 7: 'Gnome', 8: 'Troll' };
// dossier sans accents (« disciplïne » → « discipline ») : adresse sûre partout
export const previewSlug = slug => String(slug).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const pre = lang => (isFr(lang) ? '/fr' : '');
export const previewPath = (p, lang = 'en') => `${pre(lang)}/c/${p.region || 'eu'}/${previewSlug(p.slug)}/`;
const ogImg = (lang, kind = '') => `${SITE}/img/${kind === 'guild' ? (isFr(lang) ? 'og-guild.png' : 'og-guild-en.jpg') : (isFr(lang) ? 'og.jpg' : 'og-en.jpg')}`;

// la page minuscule : balises d'aperçu, puis renvoi immédiat vers la vraie page du site
function stubHtml({ title, desc, img, path, url, type = 'website', large = false, label, lang = 'en' }) {
  return `<!doctype html>
<html lang="${isFr(lang) ? 'fr' : 'en'}"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Dropamine">
<meta property="og:locale" content="${isFr(lang) ? 'fr_FR' : 'en_US'}">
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
const ordEn = n => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th'}`;
const langQ = lang => `&lang=${isFr(lang) ? 'fr' : 'en'}`;

// ---- guildes : site/g/<région>/<slug>/ (anglais), site/fr/g/<région>/<slug>/ (français)
export const guildPath = (region, slug, lang = 'en') => `${pre(lang)}/g/${region || 'eu'}/${previewSlug(slug)}/`;
// 15/12 (CHEF : la carte d'Olympus Black disait « 149 members · 25th », la page « 5th in Normal », 291 684) : quand la guilde figure
// au classement des guildes (data/rk/g/…/m-total, la liste Hiscores › Guilds et le rang de la page), rang PAR TYPE DE ROYAUME et
// total viennent de là ; on n'écrit plus de nombre de membres ni de niveaux 60 (la page en compte d'autres : membres connus du relevé)
export const RS_NAMES = { 1: ['PvP', 'JcJ'], 2: ['Normal', 'Normal'], 3: ['RP', 'Jeu de rôle'], 15: ['RP-PvP', 'Jeu de rôle JcJ'] };
export async function guildRows(root) {
  const rows = new Map();
  try {
    const m = JSON.parse(await readFile(join(root, 'site/data/rk/meta.json'), 'utf8'));
    for (const [id, pages] of Object.entries(m?.lists || {})) {
      if (!/^g\/(eu|us)\/\d+\/m-total$/.test(id)) continue;
      for (let pg = 1; pg <= Math.min(+pages || 0, 40); pg++) {
        const j = await readFile(join(root, 'site/data/rk', id, pg + '.json'), 'utf8').then(JSON.parse).catch(() => null);
        for (const r of j?.rows || []) if (r?.key && Number.isInteger(r.r) && !rows.has(r.key)) rows.set(r.key, r);
      }
    }
  } catch { /* pas de classement statique : cartes à l'ancienne */ }
  return rows;
}
export function guildPreviewHtml(g, rank, lang = 'fr', row = null) {
  const fr = isFr(lang), n = numOf(lang), region = g.region || 'eu', m = g.members;
  if (row?.r && RS_NAMES[row.rs]) {
    const url = `${SITE}/?p=guild${region !== 'eu' ? '&r=' + region : ''}&g=${encodeURIComponent(g.slug)}${langQ(lang)}`, rs = RS_NAMES[row.rs][fr ? 1 : 0];
    const best = [...m].sort((a, b) => b.total - a.total)[0], bn = best ? [best.name, best.surname].filter(Boolean).join(' ') : '';
    const title = fr ? `${row.name || g.name} · guilde ${region.toUpperCase()} · Dropamine` : `${row.name || g.name} · ${region.toUpperCase()} guild · Dropamine`;
    const desc = (fr ? [`${ordFr(row.r)} guilde en ${rs} au niveau total (${n(row.total)})`, best ? `meilleur : ${bn} (${n(best.total)})` : null, 'WoW Forever']
      : [`${ordEn(row.r)} guild in ${rs} by total level (${n(row.total)})`, best ? `best: ${bn} (${n(best.total)})` : null, 'WoW Forever']).filter(Boolean).join(' · ');
    return stubHtml({ title, desc, img: ogImg(lang, 'guild'), path: guildPath(region, g.slug, lang), url, large: true, label: row.name || g.name, lang });
  }
  const url = `${SITE}/?p=guild${region !== 'eu' ? '&r=' + region : ''}&g=${encodeURIComponent(g.slug)}${langQ(lang)}`;
  const title = fr ? `${g.name} · guilde ${region.toUpperCase()} · ${m.length} membre${m.length > 1 ? 's' : ''} · Dropamine`
    : `${g.name} · ${region.toUpperCase()} guild · ${m.length} member${m.length > 1 ? 's' : ''} · Dropamine`;
  const best = [...m].sort((a, b) => b.total - a.total)[0], n60 = m.filter(p => p.level >= 60).length, bn = best ? [best.name, best.surname].filter(Boolean).join(' ') : '';
  const desc = (fr ? [`${ordFr(rank)} guilde au niveau total (${n(g.total)})`, n60 ? `${n60} au niveau 60` : null, best ? `meilleur : ${bn} (${n(best.total)})` : null, 'WoW Forever']
    : [`${ordEn(rank)} guild by total level (${n(g.total)})`, n60 ? `${n60} at level 60` : null, best ? `best: ${bn} (${n(best.total)})` : null, 'WoW Forever']).filter(Boolean).join(' · ');
  return stubHtml({ title, desc, img: ogImg(lang, 'guild'), path: guildPath(region, g.slug, lang), url, large: true, label: g.name, lang });
}

// ---- sections du site : /classements/, /guildes/, /groupes/, /nouveautes/ (français, adresses d'avant) ; /rankings/, /guilds/, /groups/, /news/ (anglais)
export const SECTIONS = [
  { p: 'rank', img: '', fr: { dir: 'classements', title: 'Classements · Dropamine Hiscores', desc: n => `${num(n.players)} personnages de WoW Forever classés compétence par compétence, vérifiés par l’armurerie officielle.` },
    en: { dir: 'rankings', title: 'Rankings · Dropamine Hiscores', desc: n => `${numOf('en')(n.players)} WoW Forever characters ranked skill by skill, checked against the official armory.` } },
  { p: 'guild', img: 'guild', fr: { dir: 'guildes', title: 'Classement des guildes · Dropamine', desc: n => `${num(n.guilds)} guildes de WoW Forever classées : niveau total, niveaux 60, victoires honorables, métiers.` },
    en: { dir: 'guilds', title: 'Guild rankings · Dropamine', desc: n => `${numOf('en')(n.guilds)} WoW Forever guilds ranked: total level, level 60s, honorable kills, professions.` } },
  { p: 'runs', img: '', fr: { dir: 'groupes', title: 'LFG, groupes de donjon · Dropamine', desc: () => 'Trouve ceux qui doivent faire les mêmes donjons que toi : sorties prévues, rôles, rappels.' },
    en: { dir: 'groups', title: 'LFG, dungeon groups · Dropamine', desc: () => 'Find the players who need the same dungeons as you: planned runs, roles, reminders.' } },
  { p: 'news', img: '', fr: { dir: 'nouveautes', title: 'Nouveautés de l’addon · Dropamine', desc: () => 'Les dernières versions de Dropamine, l’addon WoW Forever qui fête chaque +1.' },
    en: { dir: 'news', title: 'Addon news · Dropamine', desc: () => 'The latest versions of Dropamine, the WoW Forever addon that celebrates every +1.' } },
];
export const sectionHtml = (sec, counts, lang = 'fr') => { const x = sec[isFr(lang) ? 'fr' : 'en'];
  return stubHtml({ title: x.title, desc: x.desc(counts), img: ogImg(lang, sec.img), path: `/${x.dir}/`, url: `${SITE}/?p=${sec.p}${langQ(lang)}`, large: true, lang }); };

// rang officiel (30/11, validé par le user) : le Score global (note sur 100, « Xᵉ sur N »), fourni par l'export du relevé (p.score)
const ordSup = n => `${n}${n === 1 ? 'ᵉʳ' : 'ᵉ'}`;
export const scoreLine = (s, lang = 'fr') => (s && Number.isFinite(s.v) && s.r > 0 ? (isFr(lang)
  ? `Score global ${s.v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / 100 · ${ordSup(s.r)} sur ${num(s.of)}`
  : `Overall score ${s.v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / 100 · ${ordEn(s.r)} of ${numOf('en')(s.of)}`) : null);
export function previewHtml(p, lang = 'fr') {
  const fr = isFr(lang), n = numOf(lang), name = [p.name, p.surname].filter(Boolean).join(' ');
  const url = `${SITE}/?p=char&c=${encodeURIComponent((p.region || 'eu') + '/' + p.slug)}${langQ(lang)}`;
  const title = `${name} · ${n(p.total)} / ${n(p.max || 2460)} · Dropamine Hiscores`;
  const top = [...(p.professions || [])].sort((a, b) => b.skill - a.skill).slice(0, 2).map(x => `${(fr ? PROF_FR : PROF_EN)[x.id] || x.name} ${x.skill}`);
  const who = fr ? [p.class, String(p.race || '').toLowerCase()].filter(Boolean).join(' ') : [RACE_EN[p.raceId] || p.race, CLASS_EN[p.classId] || p.class].filter(Boolean).join(' ');
  const desc = [who + (fr ? ` · niveau ${p.level}` : ` · level ${p.level}`), p.guild?.name, scoreLine(p.score, lang), ...top].filter(Boolean).join(' · ');
  const img = p.inset || p.avatar || ogImg(lang);
  return stubHtml({ title, desc, img, path: previewPath(p, lang), url, type: 'profile', label: `${name} · Dropamine`, lang });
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
  // anglais : site/c, site/g ; français : site/fr/c, site/fr/g (site/fr porte aussi d'autres pages : on ne retire que c et g)
  for (const d of ['site/c', 'site/g', 'site/fr/c', 'site/fr/g']) await rm(join(root, d), { recursive: true, force: true });
  const byRegion = new Map();
  for (const p of players) (byRegion.get(p.region || 'eu') ?? byRegion.set(p.region || 'eu', []).get(p.region || 'eu')).push(p);
  let n = 0;
  for (const list of byRegion.values()) {
    for (const p of list) {
      if (!p.slug || (keep && !keep.has(p.key))) continue;
      for (const lang of LANGS_PV) {
        const d = join(root, 'site', previewPath(p, lang));
        await mkdir(d, { recursive: true });
        await writeFile(join(d, 'index.html'), previewHtml(p, lang));
        n++;
      }
    }
  }
  // guildes (par région, même ordre que le classement des guildes du site)
  let guildCount = 0;
  const gRows = await guildRows(root);
  for (const [region, list] of byRegion) {
    const m = new Map();
    for (const p of list) if (p.guild?.slug) (m.get(p.guild.slug) ?? m.set(p.guild.slug, { ...p.guild, region, members: [] }).get(p.guild.slug)).members.push(p);
    const gs = [...m.values()].map(g => ({ ...g, total: g.members.reduce((t, p) => t + p.total, 0) })).sort((a, b) => b.total - a.total);
    for (const [i, g] of gs.entries()) {
      guildCount++;
      if (keep && i >= PREVIEW_GUILDS && !g.members.some(p => !p.preview)) continue;   // au-delà des premières : guildes des inscrits seulement
      for (const lang of LANGS_PV) {
        const d = join(root, 'site', guildPath(region, g.slug, lang));
        await mkdir(d, { recursive: true });
        await writeFile(join(d, 'index.html'), guildPreviewHtml(g, i + 1, lang, gRows.get(`${region}/${g.slug}`)));
        n++;
      }
    }
  }
  // sections
  for (const sec of SECTIONS) for (const lang of LANGS_PV) {
    const d = join(root, 'site', sec[lang].dir);
    await mkdir(d, { recursive: true });
    await writeFile(join(d, 'index.html'), sectionHtml(sec, { players: players.length, guilds: guildCount }, lang));
    n++;
  }
  return n;
}
