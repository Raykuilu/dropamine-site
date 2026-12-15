// Page guilde de la course aux raids (09/12, maquette A « fiche de course » validée par le user ; aperçu de partage 2 « grand chiffre
// et dernier kill » ; maquettes : notes du CHEF, maquettes-page-guilde). Admins seulement jusqu'à validation.
// Écrit par le relevé (scripts/build.mjs), jamais versionné :
//   site/raids/guild/<région>/<slug>.html     → dropamine.app/raids/guild/eu/les-veilleurs (anglais)
//   site/fr/raids/guild/<région>/<slug>.html  → la même en français
//   site/img/rg/<région>/<slug>-{en,fr}.png   : 1200 × 630, tirées de /hs/raids/guild (format : DEV SERVEUR, raid-guild/FORMAT.md)
//   site/img/rg/index.json                    : version de chaque image ; une image n'est redessinée que si sa version change
// Guildes : celles de guilds[] de /hs/raids?r=eu|us (au moins un kill). Pages sans indexation ; elles ouvrent la page guilde du site
// pour un admin (dropAdm), la page Raids pour les autres. Adresse de l'image versionnée par l'état (kills, dernier kill) : cache des
// messageries. Rendu : celui de l'aperçu de /raids (resvg-wasm, polices de server/vendor).
import { readFileSync } from 'node:fs';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { SITE, API, OG_W, OG_H, textW, renderPng } from './raids-og.mjs';

const C = { bg: '#110d09', glow: '#2a1f14', pill: '#1c150e', l1: '#3c2f1e', gold: '#e8c88a', rim: '#c49a5c', cream: '#efe2c6', mu: '#cdb98f', ink: '#1a120a' };
const SC = 'Cormorant SC', GA = 'Cormorant Garamond';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// adresse de la page : nom en minuscules, sans accents, mots reliés par des tirets (« Les Veilleurs » → les-veilleurs) ; l'API
// reçoit le nom lui-même (clé sans casse), écrit dans la page
export const guildSlug = name => String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'guild';

// heures : celles de la région (EU : heure de Paris, US : heure du Pacifique), comme la page
export const TZ = { eu: ['Europe/Paris', 'CET'], us: ['America/Los_Angeles', 'PT'] };
export const fmtKill = (t, region, lang) => new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: (TZ[region] || TZ.eu)[0] })
  .format(new Date(t * 1e3)).replace(',', '').replace(' à ', ' ');

export const TXT = {
  en: { brand: 'Forever Raid Race', world: 'world', firsts: n => `${n} world first${n > 1 ? 's' : ''}`, rfirsts: (n, r) => `${n} ${r} first${n > 1 ? 's' : ''}`,
    latest: 'Latest', none: 'No kill yet', title: (g, d, t) => `${g} — ${d}/${t} · Forever Raid Race · Dropamine`,
    desc: (st, lang) => [st.realmName || st.region.toUpperCase(), st.rank.world ? `#${st.rank.world} world` : '', st.firsts.world ? TXT.en.firsts(st.firsts.world) : st.firsts.region ? TXT.en.rfirsts(st.firsts.region, st.region.toUpperCase()) : '']
      .filter(Boolean).join(' · ') + (st.last ? `. Latest kill: ${st.last.name}, ${fmtKill(st.last.t, st.region, lang)}.` : '.'),
    alt: (g, d, t) => `${g}: ${d}/${t} bosses down`, link: 'Open the guild page', root: '' },
  fr: { brand: 'Course aux raids Forever', world: 'mondial', firsts: n => `${n} premier${n > 1 ? 's' : ''} kill${n > 1 ? 's' : ''} mondia${n > 1 ? 'ux' : 'l'}`,
    rfirsts: (n, r) => `${n} premier${n > 1 ? 's' : ''} kill${n > 1 ? 's' : ''} ${r}`,
    latest: 'Dernier', none: 'Pas encore de kill', title: (g, d, t) => `${g} — ${d}/${t} · Course aux raids Forever · Dropamine`,
    desc: (st, lang) => [st.realmName || st.region.toUpperCase(), st.rank.world ? `${st.rank.world}${st.rank.world === 1 ? 'er' : 'e'} mondial` : '', st.firsts.world ? TXT.fr.firsts(st.firsts.world) : st.firsts.region ? TXT.fr.rfirsts(st.firsts.region, st.region.toUpperCase()) : '']
      .filter(Boolean).join(' · ') + (st.last ? `. Dernier kill : ${st.last.name}, ${fmtKill(st.last.t, st.region, lang)}.` : '.'),
    alt: (g, d, t) => `${g} : ${d}/${t} boss tombés`, link: 'Ouvrir la page de la guilde', root: '/fr' },
};

// état d'une guilde pour l'aperçu, à partir de la réponse de /hs/raids/guild
export function guildState(j, lang = 'en') {
  const nm = o => (typeof o === 'string' ? o : o?.[lang] || o?.en || '');
  const region = j?.guild?.region || j?.region || 'eu';
  return { name: String(j?.guild?.name || ''), region, realmName: j?.guild?.realmName || null,
    down: j?.progress?.down ?? 0, total: j?.progress?.total || 22,
    rank: { world: j?.rank?.world ?? null, region: j?.rank?.region ?? null, realm: j?.rank?.realm ?? null },
    firsts: { world: j?.firsts?.world || 0, region: j?.firsts?.region || 0, realm: j?.firsts?.realm || 0 },
    last: j?.last?.t ? { name: nm(j.last.name), t: j.last.t } : null };
}
export const guildVersion = st => `${st.down}-${st.last?.t || 0}-${st.rank.world || 0}-${st.firsts.world}${st.firsts.region}${st.firsts.realm}`;

export function guildOgSvg(st, { lang = 'en', logo = null } = {}) {
  const T = TXT[lang] || TXT.en, out = [];
  out.push(`<rect width="${OG_W}" height="${OG_H}" fill="${C.bg}"/><rect width="${OG_W}" height="${OG_H}" fill="url(#g)"/>`);
  out.push(`<path d="M0 562 C 300 548 520 552 700 556 S 1040 560 1200 548 L1200 630 L0 630Z" fill="#b85a46"/>`
    + `<path d="M0 584 C 280 572 540 578 720 580 S 1040 584 1200 572 L1200 630 L0 630Z" fill="#6a88c0"/>`
    + `<path d="M0 606 C 300 596 560 600 740 602 S 1060 604 1200 596 L1200 630 L0 630Z" fill="#5f9a4a"/>`);
  if (logo) out.push(`<image x="58" y="40" width="64" height="64" xlink:href="${logo}"/>`);
  out.push(`<text x="${logo ? 136 : 64}" y="84" font-family="${SC}" font-weight="600" font-size="31" letter-spacing="3.5" fill="${C.gold}">Dropamine<tspan font-family="${GA}" letter-spacing="0" fill="${C.mu}">&#160;&#160;· ${esc(T.brand)}</tspan></text>`);
  // nom de la guilde, réduit s'il est long
  const nsz = Math.max(40, Math.min(86, Math.floor(86 * 1040 / Math.max(1, textW(st.name, 86, 2)))));
  out.push(`<text x="600" y="${150 + nsz * 0.62}" text-anchor="middle" font-family="${SC}" font-weight="600" font-size="${nsz}" letter-spacing="2" fill="${C.gold}">${esc(st.name)}</text>`);
  // le grand chiffre
  out.push(`<text x="600" y="368" text-anchor="middle" font-family="${GA}" font-weight="600" fill="${C.cream}"><tspan font-size="150">${st.down}</tspan>`
    + `<tspan font-size="104" font-weight="400" fill="${C.mu}" dx="6">/</tspan><tspan font-size="66" fill="${C.mu}" dx="2">${st.total}</tspan></text>`);
  const line = st.last ? `${T.latest}${lang === 'fr' ? ' :' : ':'} ${st.last.name} · ${fmtKill(st.last.t, st.region, lang)}` : T.none;
  const lsz = Math.min(40, Math.floor(40 * 1040 / Math.max(1, textW(line, 40, 0.5))));
  out.push(`<text x="600" y="432" text-anchor="middle" font-family="${GA}" font-weight="600" font-size="${lsz}" fill="${C.cream}">${esc(line)}</text>`);
  // pastilles : rang mondial (or), rang de la région, premiers kills
  const R = st.region.toUpperCase(), pills = [];
  if (st.rank.world) pills.push([`#${st.rank.world}  ${T.world}`, true]);
  if (st.rank.region) pills.push([`#${st.rank.region}  ${R}`, false]);
  if (st.firsts.world) pills.push([T.firsts(st.firsts.world), false]);
  else if (st.firsts.region) pills.push([T.rfirsts(st.firsts.region, R), false]);
  let fs = 32; const gap = 18, pad = 26;
  const widths = s => pills.map(([l]) => textW(l, s) + 2 * pad);
  while (fs > 20 && widths(fs).reduce((a, b) => a + b, 0) + gap * (pills.length - 1) > 1080) fs -= 1;
  const ws = widths(fs).map(Math.round); let x = Math.round(600 - (ws.reduce((a, b) => a + b, 0) + gap * Math.max(0, ws.length - 1)) / 2);
  pills.forEach(([l, gold], i) => {
    out.push(`<rect x="${x}" y="466" width="${ws[i]}" height="62" rx="31" fill="${gold ? C.gold : C.pill}" fill-opacity="${gold ? 1 : 0.9}" stroke="${gold ? C.gold : C.l1}" stroke-width="2"/>`
      + `<text x="${x + ws[i] / 2}" y="${497 + fs * 0.34}" text-anchor="middle" font-family="${GA}" font-weight="600" font-size="${fs}" fill="${gold ? C.ink : C.cream}" xml:space="preserve">${esc(l)}</text>`);
    x += ws[i] + gap;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
<defs><radialGradient id="g" cx="0.5" cy="0.1" r="0.9"><stop offset="0" stop-color="${C.glow}"/><stop offset="0.7" stop-color="${C.bg}" stop-opacity="0"/></radialGradient></defs>
${out.join('\n')}
</svg>`;
}

export const guildPath = (lang, region, slug) => `${TXT[lang].root}/raids/guild/${region}/${slug}`;
// page de lien : balises d'aperçu, puis la page guilde du site (admins) ou la page Raids (les autres, tant que la page est réservée)
export function guildPageHtml(lang, st, img) {
  const T = TXT[lang] || TXT.en, slug = guildSlug(st.name), url = SITE + guildPath(lang, st.region, slug), o = lang === 'fr' ? 'en' : 'fr';
  const title = T.title(st.name, st.down, st.total), desc = T.desc(st, lang), alt = T.alt(st.name, st.down, st.total);
  const q = `r=${st.region}&g=${encodeURIComponent(st.name)}${lang === 'fr' ? '&lang=fr' : ''}`;
  const go = `/?p=guild&r=${st.region}&g=${slug}${lang === 'fr' ? '&lang=fr' : ''}#raids`,   // 15/12 : fusion guilde–raids
    raids = `/?p=raids${lang === 'fr' ? '&lang=fr' : ''}`;
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" hreflang="${o}" href="${esc(SITE + guildPath(o, st.region, slug))}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Dropamine">
<meta property="og:locale" content="${lang === 'fr' ? 'fr_FR' : 'en_US'}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:secure_url" content="${esc(img)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="${OG_W}">
<meta property="og:image:height" content="${OG_H}">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="twitter:image:alt" content="${esc(alt)}">
<meta name="theme-color" content="#110d09">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192">
<script>var a;try{a=localStorage.getItem('dropAdm')==='1'}catch(e){}location.replace(a?${JSON.stringify(go)}:${JSON.stringify(raids)});</script>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#110d09;color:#efe2c6;font:18px Georgia,serif}a{color:#e8c88a}</style>
</head><body><a href="${esc(raids)}">${esc(T.link)}</a></body></html>
`;
}

const getJson = (u, fetchFn) => fetchFn(u, { signal: AbortSignal.timeout(30e3) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
const pause = ms => new Promise(r => setTimeout(r, ms));

// relevé : une page (EN, FR) et deux images par guilde de la course. Limite de l'API (DEV SERVEUR, 09/12) : /hs/raids/guild est dans
// le groupe « n » (40 requêtes/min par adresse, puis 429 pendant 1 min) ; guilds[] monte à 100 par région. Donc : seules les guildes
// dont « last » (dernier kill, dans guilds[] de /hs/raids) a changé depuis le relevé précédent sont relues, au plus une requête toutes
// les 2 s ; sur un 429 : attente de Retry-After (60 s au plus), la page précédente reste et la guilde sera relue au relevé suivant.
// index.json : { "<région>/<slug>": { v, last } } ; image redessinée seulement si sa version change.
export async function writeGuildOg(root, { fetchFn = fetch, limit = 200, gap = 2000, wait = pause } = {}) {
  const idxFile = join(root, 'site/img/rg/index.json');
  const idx = await readFile(idxFile, 'utf8').then(JSON.parse).catch(() => ({}));
  const list = [];
  for (const r of ['eu', 'us']) {
    const j = await getJson(`${API}/hs/raids?r=${r}`, fetchFn);
    for (const g of j?.guilds || []) if (g?.guild && !list.some(x => x.r === r && x.g.toLowerCase() === String(g.guild).toLowerCase())) list.push({ r, g: String(g.guild), last: g.last ?? null });
  }
  const logo = 'data:image/svg+xml;base64,' + readFileSync(join(root, 'site/img/dropamine-logo.svg')).toString('base64');
  const exists = f => readFile(f).then(() => true, () => false);
  let pages = 0, drawn = 0, kept = 0, limited = 0, calls = 0;
  const seen = new Set();
  for (const { r, g, last } of list.slice(0, limit)) {
    const key = `${r}/${guildSlug(g)}`;
    if (seen.has(key)) continue; seen.add(key);
    const page = join(root, 'site', guildPath('en', r, guildSlug(g)).slice(1) + '.html');
    // rien de nouveau pour cette guilde depuis le relevé précédent : page et images gardées, aucun appel
    if (idx[key]?.last === last && last != null && await exists(page)) { kept++; continue; }
    if (calls++) await wait(gap);
    let res = null;
    try { res = await fetchFn(`${API}/hs/raids/guild?r=${r}&g=${encodeURIComponent(g)}`, { signal: AbortSignal.timeout(30e3) }); } catch { res = null; }
    if (res?.status === 429) { limited++; await wait(Math.min(60, +res.headers?.get?.('retry-after') || 60) * 1e3); continue; }
    const j = res?.ok ? await res.json().catch(() => null) : null;
    if (!j?.guild) continue;
    const st = guildState(j, 'en'), slug = guildSlug(st.name), v = guildVersion(st);
    const png = lang => join(root, `site/img/rg/${st.region}/${slug}-${lang}.png`);
    const have = (idx[key]?.v ?? idx[key]) === v && await exists(png('en'));
    for (const lang of ['en', 'fr']) {
      const sl = guildState(j, lang);
      if (!have) { await mkdir(dirname(png(lang)), { recursive: true }); await writeFile(png(lang), await renderPng(guildOgSvg(sl, { lang, logo }))); }
      const f = join(root, 'site', guildPath(lang, sl.region, slug).slice(1) + '.html');
      await mkdir(dirname(f), { recursive: true });
      await writeFile(f, guildPageHtml(lang, sl, `${SITE}/img/rg/${st.region}/${slug}-${lang}.png?v=${v}`));
    }
    if (!have) drawn++;
    idx[key] = { v, last }; pages++;
  }
  if (pages) { await mkdir(dirname(idxFile), { recursive: true }); await writeFile(idxFile, JSON.stringify(idx)); }
  return { guilds: list.length, pages, drawn, kept, limited };
}


// essai à la main : node scripts/raid-guild-og.mjs [dossier]
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const root = process.argv[2] || new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
  writeGuildOg(root).then(r => console.log(`guildes de la course : ${r.guilds} listée(s), ${r.pages} page(s) relue(s), ${r.kept} gardée(s), ${r.drawn} image(s) redessinée(s), ${r.limited} limitée(s) (429)`));
}
