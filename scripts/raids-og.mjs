// Aperçu de lien de la page Raids (09/12, option C « grand chiffre » choisie par le user ; maquettes : notes du CHEF, maquettes-raids-og).
// Écrit par le relevé (scripts/build.mjs), jamais versionné :
//   site/raids.html     → dropamine.app/raids (200 sur GitHub Pages), anglais
//   site/fr/raids.html  → dropamine.app/fr/raids, français
//   site/img/og-raids-en.png, og-raids-fr.png : 1200 × 630, tirées de /hs/raids (EU + US) et /hs/live
// Les pages portent leurs balises Open Graph et Twitter, puis ouvrent la page Raids du site (script ; jamais de meta refresh,
// que certains robots suivent). L'adresse de l'image change avec l'état (?v=<boss tombés>-<lives>-<AAAAMMJJHH>) : les messageries
// (WhatsApp, Discord, X) gardent l'image en cache, une nouvelle adresse les force à la relire.
// Rendu : resvg-wasm et polices du dossier server/vendor (les mêmes que l'aperçu Wrapped), sans police système ni réseau.
import { readFileSync } from 'node:fs';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { dpsPublic, TXT as SPES, SITE as SPES_SITE } from './spes-page.mjs';

export const SITE = 'https://dropamine.app', API = 'https://api.dropamine.app', OG_W = 1200, OG_H = 630;
const C = { bg: '#110d09', glow: '#2a1f14', pill: '#1c150e', l1: '#3c2f1e', gold: '#e8c88a', rim: '#c49a5c', cream: '#efe2c6', mu: '#a8946f', kick: '#f0a050', red: '#e0261e' };
const SC = 'Cormorant SC', GA = 'Cormorant Garamond';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// textes : titre et description fixes (LISEZMOI des maquettes, conseillés : ils restent vrais tant que la page ne change pas)
export const TXT = {
  en: { title: 'Forever Raid Race — live first kills · Dropamine',
    desc: 'Onyxia, Barrow Deeps, Hyjal Summit: 22 bosses, every server first tracked live, top guilds and Twitch streams.',
    alt: 'Forever Raid Race: {n}/{t} bosses down', kick: 'Forever Raid Race', down: 'bosses down', open: 'the race is open', soon: 'the race opens soon', pre: 'Opens 9 Dec, 3pm PST · midnight EU',
    latest: 'latest', live: n => `${n} live`, path: '/raids', go: '/?p=raids', link: 'Open the Forever Raid Race' },
  fr: { title: 'Course aux raids Forever — premiers kills en direct · Dropamine',
    desc: 'Onyxia, Barrow Deeps, Hyjal Summit : 22 boss, chaque premier kill suivi en direct, top guildes et lives Twitch.',
    alt: 'Course aux raids Forever : {n}/{t} boss tombés', kick: 'Course aux raids Forever', down: 'boss tombés', open: 'la course est ouverte', soon: 'la course ouvre bientôt', pre: 'Ouverture ce soir 00:00',
    latest: 'dernier', live: n => `${n} ${n > 1 ? 'lives' : 'live'}`, path: '/fr/raids', go: '/?p=raids&lang=fr', link: 'Ouvrir la course aux raids Forever' },
};

// état de la course, EU + US, comme la page Raids du site (site/app.js, pageB) : le premier kill le plus ancien par boss gagne
// ouverture officielle (Blizzard) : 09/12 23:00 UTC, toutes régions ; avant, open de l'API est ignoré (il renvoie open:true à tort ;
// même règle que le compte à rebours du site, RAID_OPEN dans site/app.js)
export const RAID_OPEN_S = 1796857200;
export function raidsState(eu, us, live, now = Date.now()) {
  const pre = now < RAID_OPEN_S * 1e3;
  const base = eu?.raids?.length ? eu : us;
  const raids = (base?.raids || []).filter(r => (r.bosses || []).length && r.id !== 'other').sort((a, b) => a.order - b.order);
  const all = [...(eu?.firsts || []).map(f => ({ ...f, reg: 'eu' })), ...(us?.firsts || []).map(f => ({ ...f, reg: 'us' }))];
  const first = new Map(); for (const f of all) { const x = first.get(f.e); if (Number.isFinite(f.t) && (!x || f.t < x.t)) first.set(f.e, f); }
  const boss = new Map(raids.flatMap(r => r.bosses.map(b => [b.e, b])));
  const rows = raids.map(r => ({ name: r.name || {}, n: r.bosses.filter(b => first.has(b.e)).length, t: r.bosses.length }));
  const last = [...first.values()].filter(f => boss.has(f.e)).sort((a, b) => b.t - a.t)[0] || null;
  return { raids: rows, down: rows.reduce((s, r) => s + r.n, 0), total: rows.reduce((s, r) => s + r.t, 0), open: !pre && !!(eu?.open || us?.open), pre,
    latest: last ? { boss: boss.get(last.e).name || {}, guild: String(last.guild || ''), reg: last.reg } : null,
    live: Array.isArray(live?.live) ? live.live.length : null };
}

// largeur approchée d'un texte en Cormorant SC (capitales ≈ 0,62 em, petites capitales ≈ 0,48 em, chiffres ≈ 0,46 em ; relevé sur le rendu) :
// sert à dimensionner les pastilles et à réduire une ligne trop longue
export function textW(s, size, ls = 0) {
  let w = 0;
  for (const ch of String(s)) w += /[A-Z]/.test(ch) ? 0.62 : /[a-zà-ÿ]/.test(ch) ? 0.48 : /\d/.test(ch) ? 0.46 : ch === ' ' ? 0.22 : /[·'’:/]/.test(ch) ? 0.26 : 0.5;
  return w * size + ls * [...String(s)].length;
}
const cut = (s, max) => ([...s].length > max ? [...s].slice(0, max - 1).join('').trimEnd() + '…' : s);
export const ogVersion = (st, now = new Date()) => `${st.down}-${st.live ?? 0}-${now.toISOString().slice(0, 13).replace(/\D/g, '')}${st.pre ? '-pre' : ''}`;   // -pre : l'adresse change à l'ouverture (cache des messageries)

export function raidsOgSvg(st, { lang = 'en', logo = null } = {}) {
  const T = TXT[lang] || TXT.en, nm = o => o?.[lang] || o?.en || '';
  const out = [];
  // fond, halo, ruban tricolore du site en bas
  out.push(`<rect width="${OG_W}" height="${OG_H}" fill="${C.bg}"/><rect width="${OG_W}" height="${OG_H}" fill="url(#g)"/>`);
  out.push(`<path d="M0 562 C 300 548 520 552 700 556 S 1040 560 1200 548 L1200 630 L0 630Z" fill="#b85a46"/>`
    + `<path d="M0 584 C 280 572 540 578 720 580 S 1040 584 1200 572 L1200 630 L0 630Z" fill="#6a88c0"/>`
    + `<path d="M0 606 C 300 596 560 600 740 602 S 1060 604 1200 596 L1200 630 L0 630Z" fill="#5f9a4a"/>`);
  // marque
  if (logo) out.push(`<image x="58" y="40" width="64" height="64" xlink:href="${logo}"/>`);
  out.push(`<text x="${logo ? 136 : 64}" y="84" font-family="${SC}" font-weight="600" font-size="31" letter-spacing="3.5" fill="${C.gold}">Dropamine<tspan fill="${C.mu}">&#160;· Raids</tspan></text>`);
  // lives en cours (le nombre seulement s'il y en a)
  if (st.live > 0) {
    const lt = T.live(st.live), w = Math.round(textW(lt, 28, 1.5) + 80), x = OG_W - 48 - w;
    out.push(`<rect x="${x}" y="36" width="${w}" height="64" rx="32" fill="${C.pill}" stroke="${C.l1}" stroke-width="2"/>`
      + `<circle cx="${x + 32}" cy="68" r="15" fill="${C.red}" fill-opacity=".28"/><circle cx="${x + 32}" cy="68" r="9" fill="${C.red}"/>`
      + `<text x="${x + 56}" y="78" font-family="${SC}" font-weight="600" font-size="28" letter-spacing="1.5" fill="${C.cream}">${esc(lt)}</text>`);
  }
  out.push(`<text x="600" y="146" text-anchor="middle" font-family="${SC}" font-weight="600" font-size="27" letter-spacing="5" fill="${C.kick}">${esc(T.kick)}</text>`);
  // le grand chiffre
  out.push(`<text x="600" y="318" text-anchor="middle" font-family="${GA}" font-weight="600" fill="${C.cream}"><tspan font-size="150">${st.down}</tspan>`
    + `<tspan font-size="104" font-weight="400" fill="${C.mu}" dx="6">/</tspan><tspan font-size="66" fill="${C.mu}" dx="2">${st.total}</tspan></text>`);
  // la ligne : dernier premier kill, sinon « boss tombés · la course est ouverte »
  const line = st.latest
    ? `${T.latest}${lang === 'fr' ? ' :' : ':'} ${nm(st.latest.boss)} · ${cut(st.latest.guild, 22)}${st.latest.reg ? ` (${st.latest.reg.toUpperCase()})` : ''}`
    : `${T.down} · ${st.pre ? T.pre : st.open ? T.open : T.soon}`;
  const lsz = Math.min(40, Math.floor(40 * 1040 / Math.max(1, textW(line, 40, 2.5))));
  out.push(`<text x="600" y="386" text-anchor="middle" font-family="${SC}" font-weight="600" font-size="${lsz}" letter-spacing="${st.latest ? 1.5 : 2.5}" fill="${C.gold}">${esc(line)}</text>`);
  // une pastille par raid, centrées ; réduites ensemble si elles débordent
  const lab = r => `${nm(r.name)}  ${r.n}/${r.t}`;
  let fs = 32; const gap = 20, pad = 28;
  const widths = s => st.raids.map(r => textW(lab(r), s) + 2 * pad);
  while (fs > 20 && widths(fs).reduce((a, b) => a + b, 0) + gap * (st.raids.length - 1) > 1080) fs -= 1;
  const ws = widths(fs).map(Math.round); let x = Math.round(600 - (ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1)) / 2);
  st.raids.forEach((r, i) => {
    out.push(`<rect x="${x}" y="433" width="${ws[i]}" height="62" rx="10" fill="${C.pill}" fill-opacity=".85" stroke="${r.n ? C.rim : C.l1}" stroke-width="2"/>`
      + `<text x="${x + ws[i] / 2}" y="${464 + fs * 0.34}" text-anchor="middle" font-family="${SC}" font-weight="600" font-size="${fs}" fill="${C.cream}" xml:space="preserve">${esc(lab(r))}</text>`);
    x += ws[i] + gap;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
<defs><radialGradient id="g" cx="0.12" cy="0" r="1.1"><stop offset="0" stop-color="${C.glow}"/><stop offset="0.6" stop-color="${C.bg}" stop-opacity="0"/></radialGradient></defs>
${out.join('\n')}
</svg>`;
}

// la page de /raids : balises d'aperçu, puis la page Raids du site
export function raidsPageHtml(lang, img, st, { retired = dpsPublic() } = {}) {
  if (retired) {   // 18/12 : DPS_PUBLIC = true, la page Raids est remplacée par Spés : l'ancienne adresse renvoie vers /spes (canonical + meta refresh), aucun lien partagé ne casse
    const S = SPES[lang] || SPES.en, to = SPES_SITE + S.path;
    return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(S.title)}</title>
<link rel="canonical" href="${esc(to)}">
<meta http-equiv="refresh" content="0;url=${esc(to)}">
<meta name="robots" content="noindex">
<script>location.replace(${JSON.stringify(S.path)});</script>
</head><body><a href="${esc(S.path)}">${esc(S.link)}</a></body></html>
`;
  }
  const T = TXT[lang] || TXT.en, url = SITE + T.path, go = T.go, other = lang === 'fr' ? TXT.en : TXT.fr;
  const alt = T.alt.replace('{n}', st?.down ?? 0).replace('{t}', st?.total || 22);
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(T.title)}</title>
<meta name="description" content="${esc(T.desc)}">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" hreflang="${lang}" href="${esc(url)}"><link rel="alternate" hreflang="${lang === 'fr' ? 'en' : 'fr'}" href="${esc(SITE + other.path)}"><link rel="alternate" hreflang="x-default" href="${esc(SITE + TXT.en.path)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Dropamine">
<meta property="og:locale" content="${lang === 'fr' ? 'fr_FR' : 'en_US'}">
<meta property="og:title" content="${esc(T.title)}">
<meta property="og:description" content="${esc(T.desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:secure_url" content="${esc(img)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="${OG_W}">
<meta property="og:image:height" content="${OG_H}">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(T.title)}">
<meta name="twitter:description" content="${esc(T.desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="twitter:image:alt" content="${esc(alt)}">
<meta name="theme-color" content="#110d09">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192">
<script>location.replace(${JSON.stringify(go)});</script>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#110d09;color:#efe2c6;font:18px Georgia,serif}a{color:#e8c88a}</style>
</head><body><a href="${esc(go)}">${esc(T.link)}</a></body></html>
`;
}

// rendu PNG : resvg-wasm du dossier server/vendor (initialisé une fois)
let rv = null;
export async function renderPng(svg) {
  const vendor = new URL('../server/vendor/', import.meta.url);
  if (!rv) {
    const m = await import(new URL('resvg-wasm/index.mjs', vendor).href);
    await m.initWasm(readFileSync(new URL('resvg-wasm/index_bg.wasm', vendor)));
    const fonts = ['CormorantGaramond-Regular.ttf', 'CormorantGaramond-SemiBold.ttf', 'CormorantGaramond-Bold.ttf', 'CormorantSC-SemiBold.ttf'].map(f => readFileSync(new URL('fonts/' + f, vendor)));
    rv = { Resvg: m.Resvg, fonts };
  }
  const r = new rv.Resvg(svg, { font: { fontBuffers: rv.fonts, loadSystemFonts: false, defaultFontFamily: GA, serifFamily: GA } });
  return r.render().asPng();
}

const getJson = (u, fetchFn) => fetchFn(u, { signal: AbortSignal.timeout(30e3) }).then(r => (r.ok ? r.json() : null)).catch(() => null);

// relevé : lit l'API, écrit les deux images et les deux pages ; renvoie les adresses des pages. Sans données de l'API :
// la dernière image écrite reste (si elle existe), sinon l'image générique du site ; les pages sont toujours écrites.
export async function writeRaidsOg(root, { fetchFn = fetch, now = new Date(), retired = dpsPublic() } = {}) {
  // 22/12 (opti) : page Raids retirée (Spés ouverte) : seuls les renvois restent, sans appel à l'API ni rendu d'image
  if (retired) {
    const urls = [];
    for (const lang of ['en', 'fr']) { const f = join(root, 'site', TXT[lang].path.slice(1) + '.html'); await mkdir(dirname(f), { recursive: true }); await writeFile(f, raidsPageHtml(lang, '', null, { retired })); urls.push(SITE + TXT[lang].path); }
    return { urls, state: null, v: '' };
  }
  const [eu, us, live] = await Promise.all([getJson(`${API}/hs/raids?r=eu`, fetchFn), getJson(`${API}/hs/raids?r=us`, fetchFn), getJson(`${API}/hs/live`, fetchFn)]);
  const st = eu?.raids?.length || us?.raids?.length ? raidsState(eu, us, live, now.getTime()) : null;
  const vFile = join(root, 'site/img/og-raids.v');
  let v = st ? ogVersion(st, now) : await readFile(vFile, 'utf8').then(s => s.trim()).catch(() => '');
  if (st) {
    const logo = 'data:image/svg+xml;base64,' + readFileSync(join(root, 'site/img/dropamine-logo.svg')).toString('base64');
    await mkdir(join(root, 'site/img'), { recursive: true });
    for (const lang of ['en', 'fr']) await writeFile(join(root, `site/img/og-raids-${lang}.png`), await renderPng(raidsOgSvg(st, { lang, logo })));
    await writeFile(vFile, v);
  }
  const urls = [];
  for (const lang of ['en', 'fr']) {
    const img = v ? `${SITE}/img/og-raids-${lang}.png?v=${v}` : `${SITE}/img/${lang === 'fr' ? 'og.jpg' : 'og-en.jpg'}`;   // image générique dans la langue de la page
    const f = join(root, 'site', TXT[lang].path.slice(1) + '.html');
    await mkdir(dirname(f), { recursive: true });
    await writeFile(f, raidsPageHtml(lang, img, st, { retired }));
    urls.push(SITE + TXT[lang].path);
  }
  return { urls, state: st, v };
}

// essai à la main : node scripts/raids-og.mjs [dossier]  (écrit dans <dossier>/site/…, par défaut la racine du dépôt)
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const root = process.argv[2] || new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
  writeRaidsOg(root).then(r => console.log(`raids : ${r.urls.join(', ')} · image v=${r.v || '(aucune)'}${r.state ? ` · ${r.state.down}/${r.state.total}, ${r.state.live ?? '?'} live` : ' · API muette'}`));
}
