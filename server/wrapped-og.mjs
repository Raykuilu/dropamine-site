// Forever Wrapped 2026 : image d'aperçu de lien (1200 × 630), carte « Butin » du GRAPHIC DESIGNER (wrapped-2026/final/carte-1200x630).
// ogSvg : fonction pure (réponse de /hs/wrapped → SVG) ; makeOgRenderer : resvg-wasm (vendor), polices du dossier vendor/fonts,
// jamais de polices système ni d'appel réseau (le portrait est passé déjà lu, en octets).
import { readFileSync } from 'node:fs';
import { wrappedTitle, wrappedQuip } from '../scripts/wrapped-titles.mjs';
import { wPageUrl, robotsTxt } from './wrapped-seo.mjs';

export const OG_W = 1200, OG_H = 630;
const C = { bg: '#110d09', glow: '#241a10', tip: '#100b07', l1: '#2e2418', l2: '#3c2f1e', gold: '#e8c88a', rim: '#c49a5c', cream: '#efe2c6', mu: '#a8946f', up: '#94d07a', ep: '#b464f0' };
const SC = 'Cormorant SC', GA = 'Cormorant Garamond';

// classes et races de Forever (ids Blizzard) ; français : [masculin, féminin, pluriel]
const CLASSES = { 1: [['Guerrier', 'Guerrière', 'Guerriers'], ['Warrior', 'Warriors']], 2: [['Paladin', 'Paladin', 'Paladins'], ['Paladin', 'Paladins']],
  3: [['Chasseur', 'Chasseresse', 'Chasseurs'], ['Hunter', 'Hunters']], 4: [['Voleur', 'Voleuse', 'Voleurs'], ['Rogue', 'Rogues']],
  5: [['Prêtre', 'Prêtresse', 'Prêtres'], ['Priest', 'Priests']], 7: [['Chaman', 'Chamane', 'Chamans'], ['Shaman', 'Shamans']],
  8: [['Mage', 'Mage', 'Mages'], ['Mage', 'Mages']], 9: [['Démoniste', 'Démoniste', 'Démonistes'], ['Warlock', 'Warlocks']],
  11: [['Druide', 'Druidesse', 'Druides'], ['Druid', 'Druids']] };
const RACES = { 1: [['Humain', 'Humaine'], 'Human'], 2: [['Orc', 'Orque'], 'Orc'], 3: [['Nain', 'Naine'], 'Dwarf'], 4: [['Elfe de la nuit', 'Elfe de la nuit'], 'Night Elf'],
  5: [['Mort-vivant', 'Morte-vivante'], 'Undead'], 6: [['Tauren', 'Taurène'], 'Tauren'], 7: [['Gnome', 'Gnome'], 'Gnome'], 8: [['Troll', 'Trollesse'], 'Troll'] };
// « Plus de <nom> que 93 % des Guerriers » / « More <name> than 93% of Warriors »
const NOUNS = { kills: ['monstres tués', 'kills'], killingBlows: ['coups fatals', 'killing blows'], quests: ['quêtes rendues', 'quests completed'],
  questsAbandoned: ['quêtes abandonnées', 'quests abandoned'], deaths: ['morts', 'deaths'], fallDeaths: ['chutes mortelles', 'fatal falls'],
  fatigueDeaths: ['morts d’épuisement', 'deaths from fatigue'], dungeonDeaths: ['morts en donjon', 'dungeon deaths'], pvpDeaths: ['morts en JcJ', 'PvP deaths'],
  factionDeaths: ['morts face à l’autre faction', 'deaths to the other faction'], dungeons: ['donjons', 'dungeons'], bosses: ['boss différents', 'different bosses'],
  bossKills: ['boss tués', 'boss kills'], hk: ['victoires honorables', 'honorable kills'], duelsWon: ['duels gagnés', 'duels won'], duelsLost: ['duels perdus', 'duels lost'],
  flights: ['vols', 'flights'], hearth: ['pierres de foyer', 'hearthstones'], fish: ['poissons', 'fish'], critters: ['bestioles', 'critters'], food: ['repas', 'meals'],
  drinks: ['boissons', 'drinks'], healthPotions: ['potions de soins', 'healing potions'], manaPotions: ['potions de mana', 'mana potions'], mounts: ['montures', 'mounts'],
  cheers: ['acclamations', 'cheers'] };
const USES = [['fish', 'pêche {n} poissons', 'caught {n} fish'], ['quests', 'rend {n} quêtes', 'completed {n} quests'], ['kills', 'tue {n} monstres', 'killed {n} monsters'],
  ['hk', 'remporte {n} victoires honorables', 'won {n} honorable kills']];
const REGION = { eu: ['d’Europe', 'in Europe'], us: ['d’Amérique', 'in the Americas'], tw: ['de Taïwan', 'in Taiwan'] };

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const fmt = (n, lang) => (lang === 'en' ? Math.round(n).toLocaleString('en-US') : Math.round(n).toLocaleString('en-US').replace(/,/g, ' '));
const ord = (n, lang) => (lang === 'en' ? fmt(n, 'en') + ([, 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th') : null);
// coupe un texte en lignes d'au plus max caractères (approximation de largeur : polices Garamond, ≈ 0,45 em par caractère)
export function wrap(text, max) {
  const out = []; let line = '';
  for (const w of String(text).split(' ')) { if (line && (line + ' ' + w).length > max) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; }
  if (line) out.push(line);
  return out;
}

// w : réponse de /hs/wrapped ; opts : lang 'fr' | 'en', portrait (data URI PNG ou null), logo (data URI SVG ou null), demo (badge « Démo »)
export function ogSvg(w, { lang = 'fr', portrait = null, logo = null, demo = false } = {}) {
  const en = lang === 'en', fem = w?.gender === 'FEMALE', region = String(w?.key ?? '').split('/')[0];
  const tt = wrappedTitle(w, lang), title = tt.title, full = [w?.name, w?.surname].filter(Boolean).join(' ') || '?';
  const cls = CLASSES[w?.classId], race = RACES[w?.raceId];
  const clsName = cls ? (en ? cls[1][0] : cls[0][fem ? 1 : 0]) : '', raceName = race ? (en ? race[1] : race[0][fem ? 1 : 0]) : '';
  const tipX = 470, tipR = OG_W - 48, tipW = tipR - tipX, inX = tipX + 32, maxCh = Math.floor((tipW - 64) / 9.6);
  const rows = [];   // [y-avancée, svg]
  const line = (txt, { size = 21, fill = C.cream, family = GA, weight = 400, italic = false, ls = 0, gap = 30, anchor = null } = {}) =>
    rows.push([gap, y => `<text x="${anchor === 'end' ? tipR - 32 : inX}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}"${italic ? ' font-style="italic"' : ''}${ls ? ` letter-spacing="${ls}"` : ''}${anchor ? ` text-anchor="${anchor}"` : ''} fill="${fill}">${txt}</text>`]);
  // nom et titre (violet épique), sur deux lignes
  line(esc(full) + ',', { size: 40, fill: C.ep, weight: 600, gap: 0 });
  for (const [i, l] of wrap(title, Math.floor(maxCh * 0.55)).entries()) line(esc(l), { size: 40, fill: C.ep, weight: 600, gap: i ? 40 : 42 });
  line(esc(en ? 'Item of the Year · Forever 2026' : 'Objet de l’année · Forever 2026'), { size: 16, fill: C.gold, family: SC, weight: 600, ls: 2.2, gap: 32 });
  if (w?.guild) line(esc((en ? 'Soulbound to ' : 'Lié à ') + w.guild), { gap: 32 });
  if (clsName || raceName) {
    line(esc(clsName), { gap: w?.guild ? 30 : 32 });
    if (raceName) rows.push([0, y => `<text x="${tipR - 32}" y="${y}" font-family="${GA}" font-size="21" text-anchor="end" fill="${C.cream}">${esc(raceName)}</text>`]);
  }
  if (Number.isFinite(w?.total)) line(`+${fmt(w.total, lang)} ${en ? 'Total Level' : 'Niveau total'}`, { gap: 30 });
  rows.push([16, y => `<line x1="${inX}" y1="${y}" x2="${tipR - 32}" y2="${y}" stroke="${C.l1}" stroke-width="1"/>`]);
  let firstGreen = true;
  const green = txt => { for (const l of wrap(txt, maxCh)) { line(esc(l), { fill: C.up, gap: firstGreen ? 36 : 30 }); firstGreen = false; } };
  if (w?.score?.r && w?.score?.of) {
    const top = Math.max(1, Math.ceil((w.score.r / w.score.of) * 100)), reg = REGION[region] ?? ['', ''];
    green(en ? `Equip: ${ord(w.score.r, 'en')} ${reg[1]} for total level (top ${top}%).` : `Équipé : ${fmt(w.score.r, 'fr')}e ${reg[0]} au niveau total (top ${top} %).`);
  }
  const uses = USES.filter(([k]) => w?.stats?.[k]?.v > 0).slice(0, 2).map(([k, fr, enT]) => (en ? enT : fr).replace('{n}', fmt(w.stats[k].v, lang)));
  if (uses.length) green((en ? 'Use: ' : 'Utiliser : ') + uses.join(en ? ' and ' : ' et ') + '.');
  // citation : la stat du titre (sens bas : « Moins de … que 100 − pct % ») et sa chute ; sans titre : highlights[0], sans chute
  const h = tt.stat ? { stat: tt.stat, dir: tt.dir, pct: Math.round(tt.dir === 'down' ? 100 - tt.pct : tt.pct) }
    : w?.highlights?.[0] ? { stat: w.highlights[0].stat, dir: null, pct: w.highlights[0].pctClass } : null;
  if (h && NOUNS[h.stat] && cls) {
    const quip = h.dir ? wrappedQuip(h.stat, h.dir, lang) : null, less = h.dir === 'down';
    const q = en ? `“${less ? 'Fewer' : 'More'} ${NOUNS[h.stat][1]} than ${h.pct}% of ${cls[1][1]}.${quip ? ' ' + quip : ''}”`
      : `« ${less ? 'Moins' : 'Plus'} de ${NOUNS[h.stat][0]} que ${h.pct} % des ${cls[0][2]}.${quip ? ' ' + quip : ''} »`;
    // italique plus étroite (≈ 8 px par caractère) ; trop long : la chute passe seule sur la ligne suivante
    const maxIt = Math.floor((tipW - 64) / 8), cut = q.indexOf('. ') + 1;
    const lines = q.length <= maxIt || !quip ? wrap(q, maxIt) : [...wrap(q.slice(0, cut), maxIt), ...wrap(q.slice(cut + 1), maxIt)];
    for (const [i, l] of lines.entries()) line(esc(l), { fill: C.gold, italic: true, gap: i ? 30 : 38 });
  }
  // hauteur de l'infobulle : somme des avancées + marges
  let y = 44 + 26 + 34; const parts = [];
  for (const [gap, draw] of rows) { y += gap; parts.push(draw(y)); }
  const tipH = Math.min(y - 44 + 26, OG_H - 44 - 90);
  // superscript « e » (français) : petit décalage vers le haut
  const body = parts.join('\n').replace(/(\d)e (d’|de )/, '$1<tspan font-size="13" dy="-8">e</tspan><tspan dy="8"> </tspan>$2');
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">
<defs><radialGradient id="g" cx="24%" cy="50%" r="60%"><stop offset="0" stop-color="${C.glow}"/><stop offset="1" stop-color="${C.bg}"/></radialGradient></defs>
<rect width="${OG_W}" height="${OG_H}" fill="url(#g)"/>
${portrait ? `<svg x="60" y="40" width="353" height="520" viewBox="0 0 353 520" overflow="hidden"><image x="-380" y="-224" width="1215" height="911.25" xlink:href="${portrait}"/></svg>`
    : `<text x="236" y="350" font-family="${SC}" font-size="150" font-weight="600" text-anchor="middle" fill="${C.l2}">2026</text>`}
<text x="48" y="40" font-family="${SC}" font-size="16" font-weight="700" letter-spacing="5.4" fill="${C.rim}">Forever Wrapped · 2026</text>
<rect x="${tipX}" y="44" width="${tipW}" height="${tipH}" rx="10" fill="${C.tip}" fill-opacity="0.96" stroke="${C.l2}" stroke-width="1"/>
${body}
${logo ? `<image x="${tipX}" y="566" width="34" height="34" xlink:href="${logo}"/>` : ''}
<text x="${tipX + (logo ? 44 : 0)}" y="592" font-family="${SC}" font-size="22" font-weight="700" letter-spacing="1.1" fill="${C.gold}">Dropamine</text>
<text x="${tipR}" y="590" font-family="${SC}" font-size="18" font-weight="600" letter-spacing="2.5" text-anchor="end" fill="${C.mu}">dropamine.app</text>
${demo ? `<rect x="48" y="582" width="74" height="24" rx="4" fill="#0b0806" fill-opacity="0.85" stroke="${C.gold}" stroke-dasharray="3 2"/><text x="85" y="599" font-family="${SC}" font-size="12" font-weight="700" letter-spacing="2.4" text-anchor="middle" fill="${C.gold}">${en ? 'DEMO' : 'DÉMO'}</text>` : ''}
</svg>`;
}

// moteur : une seule initialisation ; polices du dossier vendor seulement
export function makeOgRenderer({ vendor = new URL('./vendor/', import.meta.url) } = {}) {
  let ready = null, Resvg = null;
  const fonts = ['CormorantSC-SemiBold.ttf', 'CormorantGaramond-Regular.ttf', 'CormorantGaramond-Italic.ttf', 'CormorantGaramond-SemiBold.ttf', 'CormorantGaramond-Bold.ttf']
    .map(f => readFileSync(new URL('fonts/' + f, vendor)));
  const init = () => (ready ??= (async () => {
    const m = await import(new URL('resvg-wasm/index.mjs', vendor).href);
    await m.initWasm(readFileSync(new URL('resvg-wasm/index_bg.wasm', vendor)));
    Resvg = m.Resvg;
  })());
  return {
    async png(svg) {
      await init();
      const r = new Resvg(svg, { font: { fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: GA, serifFamily: GA } });
      try { return Buffer.from(r.render().asPng()); } finally { r.free(); }
    },
  };
}

// GET /wrapped/<région>/<slug>.png[?l=en] : image d'aperçu de lien. Cache disque 6 h (cacheDir), une image rendue à la fois,
// HOUR_MAX rendus par heure au plus (au-delà : 503 + Retry-After, l'ancienne image servie si elle existe).
// Portrait : rendu 3D de la fiche (render), lu seulement chez Blizzard (https, *.worldofwarcraft.com / *.blizzard.com), 5 s, 3 Mo, PNG.
export const OG_TTL_MS = 6 * 3600e3, OG_HOUR_MAX = 120;
export const portraitAllowed = u => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)(worldofwarcraft\.com|blizzard\.com)$/.test(x.hostname); } catch { return false; } };
// /w/<région>/<slug>[?l=en] : page de partage. Les robots (X, Discord, WhatsApp…) lisent les balises Open Graph (image ci-dessus) ;
// une personne est renvoyée tout de suite vers la carte du site (?p=char&c=<clé>&w=1).
const attr = s => esc(s).replace(/'/g, '&#39;');
// 03/12 (SEO, go du user) : page /w/<région>/<slug> indexable, lisible sans JS. Anglais par défaut, ?l=fr en français ;
// canonical sur elle-même, hreflang en / fr / x-default ; plus de redirection automatique (lien vers la carte animée du site).
const STAT_FACTS = ['kills', 'quests', 'deaths', 'dungeons', 'bossKills', 'hk', 'fish', 'flights'];
export const CURSEFORGE = 'https://www.curseforge.com/wow/addons/dropamine';
// faits du texte : faits marquants (valeur et centile de classe), complétés par les grandes valeurs jusqu'à 3, 5 au plus
export function wrappedFacts(w, lang = 'en') {
  const en = lang === 'en', cls = CLASSES[w?.classId], plural = cls ? (en ? cls[1][1] : cls[0][2]) : (en ? 'characters' : 'personnages');
  const out = [], seen = new Set();
  for (const h of w?.highlights ?? []) {
    if (out.length >= 5 || !NOUNS[h.stat]) continue; seen.add(h.stat);
    out.push(en ? `${fmt(h.v, 'en')} ${NOUNS[h.stat][1]}: more than ${h.pctClass}% of ${plural}.`
      : `${fmt(h.v, 'fr')} ${NOUNS[h.stat][0]} : plus que ${h.pctClass} % des ${plural}.`);
  }
  for (const k of STAT_FACTS) {
    if (out.length >= 3) break;
    const v = w?.stats?.[k]?.v; if (seen.has(k) || !(v > 0)) continue;
    out.push(en ? `${fmt(v, 'en')} ${NOUNS[k][1]}.` : `${fmt(v, 'fr')} ${NOUNS[k][0]}.`);
  }
  if (w?.score?.r && w?.score?.of && out.length < 5) {
    const reg = REGION[String(w.key ?? '').split('/')[0]] ?? ['', ''], top = Math.max(1, Math.ceil((w.score.r / w.score.of) * 100));
    out.push(en ? `Overall Score ${w.score.v}: ${ord(w.score.r, 'en')} of ${fmt(w.score.of, 'en')} ${reg[1]} (top ${top}%).`
      : `Score global ${String(w.score.v).replace('.', ',')} : ${fmt(w.score.r, 'fr')}e sur ${fmt(w.score.of, 'fr')} ${reg[0]} (top ${top} %).`);
  }
  return out;
}
export function sharePage(w, { key, lang = 'en', siteUrl, publicUrl }) {
  const en = lang !== 'fr', L = en ? 'en' : 'fr', slug = key.slice(key.indexOf('/') + 1), region = key.slice(0, key.indexOf('/'));
  const self = wPageUrl(publicUrl, key, L), base = wPageUrl(publicUrl, key, 'en'), frUrl = wPageUrl(publicUrl, key, 'fr');
  const card = `${siteUrl}/?p=char&c=${encodeURIComponent(key)}&w=1${en ? '' : '&l=fr'}`, img = `${publicUrl}/wrapped/${region}/${encodeURIComponent(slug)}.png${en ? '?l=en' : ''}`;
  const full = w ? [w.name, w.surname].filter(Boolean).join(' ') : '', fem = w?.gender === 'FEMALE';
  const name = w ? `${full}, ${wrappedTitle(w, L).title}` : 'Forever Wrapped 2026';
  const cls = CLASSES[w?.classId], race = RACES[w?.raceId];
  const who = w ? [cls ? (en ? cls[1][0] : cls[0][fem ? 1 : 0]) : null, race ? (en ? race[1] : race[0][fem ? 1 : 0]) : null,
    w.level ? (en ? 'level ' : 'niveau ') + w.level : null, w.guild ? '<' + w.guild + '>' : null].filter(Boolean).join(' · ') : '';
  const facts = w ? wrappedFacts(w, L) : [];
  const desc = w ? (`${name} · ${who}. ${facts.slice(0, 2).join(' ')}`).slice(0, 300)
    : (en ? 'Forever Wrapped 2026: the year of a World of Warcraft Classic Forever character, on Dropamine.' : 'Forever Wrapped 2026 : l’année d’un personnage de World of Warcraft Classic Forever, sur Dropamine.');
  const T = en ? { see: 'See the animated card on Dropamine', get: 'Get the Dropamine addon on CurseForge', none: 'This character has no Wrapped yet.' }
    : { see: 'Voir la carte animée sur Dropamine', get: 'Installer l’addon Dropamine sur CurseForge', none: 'Ce personnage n’a pas encore de Wrapped.' };
  return `<!doctype html><html lang="${L}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${w ? esc(name) + ' · ' : ''}Forever Wrapped 2026</title><meta name="description" content="${attr(desc)}">
${w ? '' : '<meta name="robots" content="noindex">\n'}<link rel="canonical" href="${attr(self)}"><link rel="alternate" hreflang="en" href="${attr(base)}"><link rel="alternate" hreflang="fr" href="${attr(frUrl)}"><link rel="alternate" hreflang="x-default" href="${attr(base)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Dropamine"><meta property="og:url" content="${attr(self)}"><meta property="og:locale" content="${en ? 'en_US' : 'fr_FR'}">
<meta property="og:title" content="${attr((w ? name + ' · ' : '') + 'Forever Wrapped 2026')}"><meta property="og:description" content="${attr(desc)}">
${w ? `<meta property="og:image" content="${attr(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/png"><meta property="og:image:alt" content="${attr(name)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${attr(img)}">` : '<meta name="twitter:card" content="summary">'}
<style>body{background:#110d09;color:#efe2c6;font-family:Georgia,serif;max-width:720px;margin:2rem auto;padding:0 1rem;line-height:1.5}h1{color:#b464f0;font-size:1.6rem}a{color:#e8c88a}.who{color:#a8946f}img{max-width:100%;height:auto;border-radius:8px}</style></head>
<body><main><h1>${w ? esc(name) + ' · ' : ''}Forever Wrapped 2026</h1>
${w ? `<p class="who">${esc(who)}</p>
<img src="${attr(img)}" width="1200" height="630" alt="${attr(name)}">
${facts.length ? `<ul>${facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}` : `<p>${esc(T.none)}</p>`}
<p><a href="${attr(card)}">${esc(T.see)}</a> · <a href="${CURSEFORGE}">${esc(T.get)}</a></p>
<p><a href="${attr(en ? frUrl : base)}" hreflang="${en ? 'fr' : 'en'}">${en ? 'Version française' : 'English version'}</a></p></main></body></html>`;
}
export function makeOgRoute({ getCrawl, send, cors, validKey, renderer, cacheDir, logo = null, fetchImpl = fetch, now = Date.now, fs, siteUrl = 'https://dropamine.app', publicUrl = 'https://api.dropamine.app', sitemapDir = null, aggFile = null }) {
  let chain = Promise.resolve(), hour = 0, n = 0;
  const fileOf = (k, lang) => `${cacheDir}/${k.replace(/[^a-z0-9-]/g, '_')}.${lang}.png`;
  const portraitOf = async url => {
    if (!url || !portraitAllowed(url)) return null;
    try {
      const r = await fetchImpl(url, { signal: AbortSignal.timeout(5e3) });
      if (!r.ok) return null;
      const b = Buffer.from(await r.arrayBuffer());
      return b.length < 3e6 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'data:image/png;base64,' + b.toString('base64') : null;
    } catch { return null; }
  };
  const sendPng = (res, buf) => { res.writeHead(200, { ...cors, 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=21600', 'Content-Length': buf.length }); res.end(buf); };
  return async function ogRoute(req, res, url) {
    // 03/12 (SEO) : robots.txt (seules les pages /w/ et leurs images sont ouvertes aux moteurs) et plan du site (fichiers du fil des statistiques)
    if (req.method === 'GET' || req.method === 'HEAD') {
      const head = req.method === 'HEAD';
      if (url.pathname === '/robots.txt') {
        const t = robotsTxt(publicUrl);
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400', 'Content-Length': Buffer.byteLength(t) }); res.end(head ? undefined : t);
        return true;
      }
      // 03/12 : agrégats des pages classe et région du site (fichier du fil des statistiques)
      if (url.pathname === '/hs/wrapped-agg' && aggFile) {
        let b = null; try { b = await fs.promises.readFile(aggFile); } catch { /* pas encore écrit */ }
        if (!b) { send(res, 503, { error: 'agrégats en préparation' }, { ...cors, 'Retry-After': '600' }); return true; }
        res.writeHead(200, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600', 'Content-Length': b.length }); res.end(head ? undefined : b);
        return true;
      }
      const part = /^\/sitemap-w-([1-9]\d{0,3})\.xml$/.exec(url.pathname), sm = url.pathname === '/sitemap.xml' ? 'index.xml' : part ? `w-${part[1]}.xml` : null;
      if (sm && sitemapDir) {
        let b = null; try { b = await fs.promises.readFile(`${sitemapDir}/${sm}`); } catch { /* pas encore écrit */ }
        if (!b) { send(res, sm === 'index.xml' ? 503 : 404, { error: sm === 'index.xml' ? 'plan du site en préparation' : 'inconnu' }, { 'Retry-After': '600' }); return true; }
        res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Content-Length': b.length }); res.end(head ? undefined : b);
        return true;
      }
    }
    const wp = /^\/w\/(eu|us|tw)\/([^/]{3,70})\/?$/.exec(url.pathname);
    if (wp && (req.method === 'GET' || req.method === 'HEAD')) {
      const key = `${wp[1]}/${decodeURIComponent(wp[2]).toLowerCase()}`, lang = url.searchParams.get('l') === 'fr' ? 'fr' : 'en';   // 03/12 : anglais par défaut
      const crawl = getCrawl(), w = validKey(key) && crawl ? await crawl.call('wrapped', key).catch(() => null) : null;
      res.writeHead(w ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
      res.end(sharePage(w, { key, lang, siteUrl, publicUrl }));
      return true;
    }
    const m = /^\/wrapped\/(eu|us|tw)\/([^/]{3,70})\.png$/.exec(url.pathname);
    if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
    const key = `${m[1]}/${decodeURIComponent(m[2]).toLowerCase()}`, lang = url.searchParams.get('l') === 'en' ? 'en' : 'fr';
    if (!validKey(key)) { send(res, 404, { error: 'inconnu' }, cors); return true; }
    const file = fileOf(key, lang);
    let old = null; try { const st = fs.statSync(file); old = fs.readFileSync(file); if (now() - st.mtimeMs < OG_TTL_MS) { sendPng(res, old); return true; } } catch { /* pas encore rendue */ }
    const h = Math.floor(now() / 3600e3); if (h !== hour) { hour = h; n = 0; }
    if (n >= OG_HOUR_MAX) { if (old) sendPng(res, old); else send(res, 503, { error: 'réessaie plus tard' }, { ...cors, 'Retry-After': '600' }); return true; }
    const crawl = getCrawl();
    if (!crawl) { if (old) sendPng(res, old); else send(res, 503, { error: 'relevé indisponible' }, cors); return true; }
    const job = chain.then(async () => {
      const [w, c] = await Promise.all([crawl.call('wrapped', key), crawl.call('char', key).catch(() => null)]);
      if (!w) return null;
      n++;
      const png = await renderer.png(ogSvg(w, { lang, portrait: await portraitOf(c?.render), logo }));
      try { fs.writeFileSync(file + '.tmp', png); fs.renameSync(file + '.tmp', file); } catch { /* disque */ }
      return png;
    });
    chain = job.catch(() => null);
    const png = await job.catch(() => null);
    if (png) sendPng(res, png); else if (old) sendPng(res, old); else send(res, 404, { error: 'inconnu' }, cors);
    return true;
  };
}
