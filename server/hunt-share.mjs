// 08/12 (partage de chasse v1, décision du 08/12 « trois piliers ») : lien court /h/<code> vers un objet de la liste de chasse
// (« Wanted items ») d'un personnage, ou vers toute sa liste. La page porte les balises Open Graph (carte d'aperçu Discord,
// maquette 3B : petite vignette) et renvoie une personne vers la fiche du site, section Wanted items.
// Données sur parole (fichier de l'addon) : la mention « Dropamine · on trust » reste partout.
//
// Code (calculé à l'identique par l'addon, le site et le serveur, sans appel ni stockage) :
//   personnage : FNV-1a 32 bits des octets UTF-8 de la clé du site (« eu/ray-kuilu », en minuscules), écrit en base 36
//   objet      : identifiant de l'objet en base 36
//   /h/<personnage>-<objet> pour un objet, /h/<personnage> pour toute la liste (site : données de la liste des inscrits)
//   /h/<objet>.<essais>[.<personnage>] (addon, essais en base 36, portés par le lien : l'addon ne parle jamais au site) ;
//   sans personnage, ou personnage inconnu du site : carte anonyme (« Hunting … ») et renvoi vers « Trouver un groupe »
// 09/12 (go du user du 08/12) : format court, un seul bloc, base 32 de Crockford en minuscules (sans i, l, o, u ; à la lecture :
//   majuscules acceptées, o → 0, i et l → 1). Personnage = FNV-1a sur 7 caractères fixes (zéros à gauche), objet = 4 au plus.
//   /h/<perso7><objet> (8 à 11 caractères), /h/<perso7> (7 : toute la liste), /h/<objet> (1 à 4 : carte anonyme).
//   Essais et malchance lus dans les données du personnage (jamais dans le lien) ; anonyme : ni l'un ni l'autre.
//   Les formats ci-dessus (avec « - » ou « . ») restent valables. Un ancien lien de liste sans séparateur (/h/<base 36>) ne l'est plus.

export function fnv1a(s) {
  let h = 0x811c9dc5;
  for (const b of Buffer.from(String(s), 'utf8')) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
export const B32 = '0123456789abcdefghjkmnpqrstvwxyz';
export function b32(n, width = 0) { let v = Math.floor(Number(n)), o = ''; do { o = B32[v % 32] + o; v = Math.floor(v / 32); } while (v > 0); return o.padStart(width, '0'); }
export function unb32(str) {
  let v = 0;
  for (const ch of String(str).toLowerCase().replace(/o/g, '0').replace(/[il]/g, '1')) { const d = B32.indexOf(ch); if (d < 0) return null; v = v * 32 + d; }
  return v;
}
export const charCode32 = key => b32(fnv1a(String(key).toLowerCase()), 7);
export const ITEM32_MAX = 32 ** 4 - 1;
// lien court : personnage (facultatif) puis objet (facultatif) ; au moins l'un des deux
export const shortCode = (key = null, itemId = null) => (key ? charCode32(key) : '') + (itemId != null ? b32(itemId) : '');
export const charCode = key => fnv1a(String(key).toLowerCase()).toString(36);
export const shareCode = (key, itemId = null) => charCode(key) + (itemId != null ? '-' + Number(itemId).toString(36) : '');
export const addonCode = (itemId, tries, key = null) => Number(itemId).toString(36) + '.' + Math.max(0, Math.floor(Number(tries) || 0)).toString(36) + (key ? '.' + charCode(key) : '');
export const ADDON_TRIES_MAX = 36 ** 4 - 1;
const ADDON_RE = /^([0-9a-z]{1,6})\.([0-9a-z]{1,4})(?:\.([0-9a-z]{1,7}))?$/;
export function parseShareCode(code) {
  const raw = String(code ?? '');
  if (/^[0-9a-z]{1,11}$/i.test(raw)) {   // format court (aucun séparateur)
    const n = raw.length;
    if (n === 5 || n === 6) return null;
    const ch = n >= 7 ? unb32(raw.slice(0, 7)) : null, it = n === 7 ? null : unb32(n >= 7 ? raw.slice(7) : raw);
    if ((n >= 7 && ch == null) || (n !== 7 && !(it > 0 && it <= ITEM32_MAX))) return null;
    return { form: 'short', char: ch, item: it };
  }
  const a = ADDON_RE.exec(String(code ?? '').toLowerCase());
  if (a) { const item = parseInt(a[1], 36); return item > 0 ? { form: 'addon', item, tries: parseInt(a[2], 36), char: a[3] != null ? parseInt(a[3], 36) : null } : null; }
  const m = /^([0-9a-z]{1,7})(?:-([0-9a-z]{1,6}))?$/.exec(String(code ?? '').toLowerCase());
  if (!m) return null;
  const item = m[2] != null ? parseInt(m[2], 36) : null;
  return { form: 'site', char: parseInt(m[1], 36), item: item != null && item > 0 ? item : m[2] != null ? undefined : null };
}
// « plus malchanceux que X % » : part des chasseurs qui l'auraient déjà eu en n essais au taux p (en %), 1 - (1 - p)^n,
// arrondie vers le bas (jamais « 100 % ») ; null sans taux, sans essai ou sous 1 %
export function unluckyPct(ratePct, tries) {
  const p = Number(ratePct) / 100, n = Math.floor(Number(tries) || 0);
  if (!(p > 0) || p > 1 || n < 1) return null;
  const v = Math.floor((1 - Math.pow(1 - p, n)) * 100 + 1e-9);   // bruit du flottant (10 % en 1 essai : 9,999…)
  return v >= 1 ? Math.min(v, 99) : null;
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = s => esc(s).replace(/'/g, '&#39;');
const QCOL = { POOR: '#9d9d9d', COMMON: '#ffffff', UNCOMMON: '#1eff00', RARE: '#0070dd', EPIC: '#a335ee', LEGENDARY: '#ff8000' };
const NO_DROP = /^keys$|quest rewards|\((horde|alliance) quest\)|^aq opening$|^tier \d sets$|heirlooms/i;   // comme le site (noDrop)
const TRASH = /^(Trash|Ennemis)/i;

// objets (nom, icône, qualité) et meilleure source connue (boss, donjon, taux), depuis les fichiers publiés du site,
// relus au plus une fois par heure ; en secours, ceux du dépôt (dossier site/data)
export function makeHuntData({ fetchImpl = fetch, siteUrl = 'https://dropamine.app', readLocal = null, now = Date.now, ttl = 3600e3 } = {}) {
  let cur = null, at = 0, pending = null;
  const get = async name => {
    try { const r = await fetchImpl(`${siteUrl}/data/${name}`, { signal: AbortSignal.timeout(8e3) }); if (r.ok) return await r.json(); } catch { /* secours local */ }
    try { return readLocal ? JSON.parse(readLocal(name)) : null; } catch { return null; }
  };
  const load = async () => {
    const [items, loot, dn] = await Promise.all([get('items.json'), get('loot.json'), get('dnames.json')]);   // dnames : noms officiels (Journal Blizzard)
    if (!items || !loot?.dungeons) return cur;
    const best = new Map();
    for (const d of loot.dungeons) for (const b of d.bosses || []) {
      if (NO_DROP.test(b.n?.[0] || '')) continue;
      for (const it of b.i || []) {
        const [id, rate] = Array.isArray(it) ? it : [it, null], was = best.get(id);
        if (!was || (rate || 0) > (was.rate || 0)) best.set(id, { rate: rate ?? null, boss: TRASH.test(b.n?.[0] || '') ? ['trash', 'trash'] : b.n, dungeon: [dn?.[d.key]?.[0] || d.name, dn?.[d.key]?.[1] || loot.names?.[d.key]?.[1] || d.name] });
      }
    }
    return { items, best };
  };
  return {
    async get() {
      if (cur && now() - at < ttl) return cur;
      pending ??= load().then(v => { if (v) { cur = v; at = now(); } return cur; }).finally(() => { pending = null; });
      return pending;
    },
  };
}

// partage venu de l'addon : essais portés par le lien (sur parole, plafonnés), personnage facultatif (seulement son nom)
export const huntShareAddon = (p, itemId, tries, data, lang = 'en') =>
  huntShare({ key: p?.key ?? null, name: p?.name, surname: p?.surname, dropamine: { hunt: [{ id: itemId, tries: Math.min(Math.max(0, Math.floor(Number(tries) || 0)), ADDON_TRIES_MAX) }] } }, itemId, data, lang);
// lien court : objet hors de la liste publiée, ou personnage inconnu (anonyme) → carte avec le seul nom de l'objet (essais inconnus)
export function huntShareBare(p, itemId, data, lang = 'en') {
  const s = huntShare({ key: p?.key ?? null, name: p?.name, surname: p?.surname, dropamine: { hunt: [{ id: itemId }] } }, itemId, data, lang);
  return s && { ...s, tries: null, drops: 0, unlucky: null };
}
// fiche d'un partage : le personnage, l'objet (ou la liste), tout ce que la carte affiche
export function huntShare(p, itemId, data, lang = 'en') {
  const hunt = Array.isArray(p?.dropamine?.hunt) ? p.dropamine.hunt : [];
  const fr = lang === 'fr', L = fr ? 1 : 0;
  const who = p?.key ? [p.name, p.surname].filter(Boolean).join(' ') || String(p.key).split('/')[1] : null;   // null : partage anonyme (addon)
  const info = id => { const x = data?.items?.[id], h = hunt.find(y => Number(y.id) === Number(id)), s = data?.best?.get(Number(id)) ?? null;
    return { id: Number(id), name: x?.n?.[L] || x?.n?.[0] || h?.name || '#' + id, q: x?.q || null, icon: x?.ic ? 'https://render.worldofwarcraft.com/' + x.ic : null,
      tries: Math.max(0, Math.floor(Number(h?.tries) || 0)), drops: Math.max(0, Math.floor(Number(h?.drops) || 0)), rate: s?.rate ?? null,
      boss: s ? (s.boss[0] === 'trash' ? (fr ? 'ennemis' : 'trash') : s.boss[L] || s.boss[0]) : null, dungeon: s ? s.dungeon[L] || s.dungeon[0] : null }; };
  if (itemId == null) {
    const open = hunt.filter(h => !(Number(h.drops) > 0));
    if (!p?.key) return null;
    return { kind: 'list', key: p.key, who, n: hunt.length, open: open.length, tries: hunt.reduce((n, h) => n + (Math.floor(Number(h.tries) || 0)), 0),
      items: open.slice(0, 3).map(h => info(h.id)) };
  }
  if (!hunt.some(h => Number(h.id) === Number(itemId))) return null;
  const it = info(itemId);
  return { kind: 'item', key: p?.key ?? null, who, ...it, unlucky: it.drops ? null : unluckyPct(it.rate, it.tries) };
}

const T = {
  en: { hunting: (w, i) => (w ? `${w} is hunting ${i}` : `Hunting ${i}`), found: (w, i) => `${w} found ${i}`, list: (w, n) => `${w} is hunting ${n} item${n > 1 ? 's' : ''}`,
    tries: n => `${n.toLocaleString('en-US')} ${n === 1 ? 'try' : 'tries'}`, toTry: 'not tried yet', unlucky: x => `unluckier than ${x}% of hunters`, after: n => `after ${n.toLocaleString('en-US')} ${n === 1 ? 'try' : 'tries'}`,
    still: 'still not found', trust: 'Dropamine · on trust', see: 'See the wanted items', gone: 'This item is no longer in this wanted list.', kick: 'Wanted' },
  fr: { hunting: (w, i) => (w ? `${w} chasse ${i}` : `À la chasse : ${i}`), found: (w, i) => `${w} a trouvé ${i}`, list: (w, n) => `${w} chasse ${n} objet${n > 1 ? 's' : ''}`,
    tries: n => `${n.toLocaleString('en-US').replace(/,/g, ' ')} essai${n > 1 ? 's' : ''}`, toTry: 'pas encore tenté', unlucky: x => `plus malchanceux que ${x} % des chasseurs`, after: n => `après ${n.toLocaleString('en-US').replace(/,/g, ' ')} essai${n > 1 ? 's' : ''}`,
    still: 'toujours pas trouvé', trust: 'Dropamine · sur parole', see: 'Voir les objets recherchés', gone: 'Cet objet n’est plus dans cette liste de chasse.', kick: 'Recherché' },
};
export function shareTexts(s, lang = 'en') {
  const t = T[lang === 'fr' ? 'fr' : 'en'];
  if (s.kind === 'list') return { title: t.list(s.who, s.n), desc: [s.open ? s.items.map(i => i.name).join(', ') + (s.open > s.items.length ? '…' : '') : null, s.tries ? t.tries(s.tries) : null, t.trust].filter(Boolean).join(' · ') };
  const line = s.tries == null ? '' : s.drops ? t.after(s.tries) : [s.tries ? t.tries(s.tries) : t.toTry, s.unlucky ? t.unlucky(s.unlucky) : null].filter(Boolean).join(' · ');
  return { title: (s.drops ? t.found : t.hunting)(s.who, s.name), line, desc: [line, [s.boss, s.dungeon].filter(Boolean).join(' · ') || null, t.trust].filter(Boolean).join(' · ') };
}

// image d'aperçu carrée (vignette de la carte Discord, maquette 3B) : la goutte, l'icône de l'objet, le nom, essais et malchance
export const HS_W = 630, HS_H = 630;
export function huntShareSvg(s, { lang = 'en', logo = null, icon = null } = {}) {
  const t = T[lang === 'fr' ? 'fr' : 'en'], x = shareTexts(s, lang), gold = '#e8c88a', mu = '#a8946f', cream = '#efe2c6';
  const SC = 'Cormorant SC', GA = 'Cormorant Garamond';
  const cut = (v, n) => (v.length > n ? v.slice(0, n - 1) + '…' : v);
  const name = s.kind === 'list' ? t.list(s.who, s.n) : s.name, nameCol = s.kind === 'item' ? QCOL[s.q] || cream : cream;
  const sub = s.kind === 'list' ? (s.tries ? t.tries(s.tries) : t.toTry) : s.tries == null ? '' : s.drops ? t.after(s.tries) : (s.tries ? t.tries(s.tries) : t.toTry);
  const sub2 = s.kind === 'item' && !s.drops && s.tries != null ? (s.unlucky ? t.unlucky(s.unlucky) : t.still) : '';   // essais inconnus : nom seul
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${HS_W}" height="${HS_H}" viewBox="0 0 ${HS_W} ${HS_H}">
<defs><radialGradient id="g" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="#241a10"/><stop offset="1" stop-color="#110d09"/></radialGradient></defs>
<rect width="${HS_W}" height="${HS_H}" fill="url(#g)"/>
<text x="315" y="52" font-family="${SC}" font-size="20" font-weight="700" letter-spacing="5" text-anchor="middle" fill="${'#c49a5c'}">${esc(cut(s.who ? `${t.kick} · ${s.who}` : t.kick, 34))}</text>
${logo ? `<image x="165" y="78" width="300" height="300" xlink:href="${logo}"/>` : ''}
${icon ? `<rect x="352" y="262" width="136" height="136" rx="14" fill="#0b0806" stroke="${s.kind === 'item' ? QCOL[s.q] || gold : gold}" stroke-width="6"/><image x="358" y="268" width="124" height="124" xlink:href="${icon}"/>` : ''}
<text x="315" y="452" font-family="${GA}" font-size="${name.length > 26 ? 34 : 42}" font-weight="700" text-anchor="middle" fill="${nameCol}">${esc(cut(name, 36))}</text>
<text x="315" y="500" font-family="${GA}" font-size="32" font-weight="600" text-anchor="middle" fill="${cream}">${esc(sub)}</text>
${sub2 ? `<text x="315" y="540" font-family="${GA}" font-size="26" font-style="italic" text-anchor="middle" fill="${gold}">${esc(sub2)}</text>` : ''}
<text x="315" y="602" font-family="${SC}" font-size="18" font-weight="700" letter-spacing="3" text-anchor="middle" fill="${mu}">${esc(t.trust)} · dropamine.app</text>
</svg>`;
}

// page de partage : balises Open Graph pour les robots, renvoi immédiat d'une personne vers la fiche (section Wanted items)
export function huntSharePage(s, { code, key, lang = 'en', siteUrl, publicUrl, img = null, pinned = true }) {
  // pinned : langue imposée par ?l= (reportée dans le renvoi) ; sinon le site suit le navigateur
  const fr = lang === 'fr', t = T[fr ? 'fr' : 'en'], x = s ? shareTexts(s, lang) : null, lq = fr && pinned;
  const self = `${publicUrl}/h/${code}${lq ? '?l=fr' : ''}`;
  // sans personnage connu : « Trouver un groupe » avec l'objet (h=)
  const card = key ? `${siteUrl}/?p=char&c=${encodeURIComponent(key)}${s?.kind === 'item' ? '&h=' + s.id : ''}${lq ? '&l=fr' : ''}#sec-hunt`
    : s?.kind === 'item' ? `${siteUrl}/?p=runs&h=${s.id}${lq ? '&l=fr' : ''}` : siteUrl + '/';
  const title = x ? x.title : 'Dropamine';
  return `<!doctype html><html lang="${fr ? 'fr' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Dropamine</title><meta name="robots" content="noindex"><link rel="canonical" href="${attr(self)}">
<meta http-equiv="refresh" content="0;url=${attr(card)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Dropamine"><meta property="og:url" content="${attr(self)}"><meta property="og:locale" content="${fr ? 'fr_FR' : 'en_US'}">
<meta property="og:title" content="${attr(title)}">${x ? `<meta property="og:description" content="${attr(x.desc)}"><meta name="description" content="${attr(x.desc)}">` : ''}
${s && img ? `<meta property="og:image" content="${attr(img)}"><meta property="og:image:width" content="${HS_W}"><meta property="og:image:height" content="${HS_H}"><meta property="og:image:type" content="image/png"><meta property="og:image:alt" content="${attr(title)}">
<meta name="twitter:image" content="${attr(img)}">` : ''}<meta name="twitter:card" content="summary"><meta name="theme-color" content="#e8c88a">
<link rel="icon" href="${attr(siteUrl)}/favicon.ico" sizes="48x48"></head>
<body style="background:#110d09;color:#efe2c6;font:18px/1.5 Georgia,serif;text-align:center;padding:48px 16px">
<p>${x ? esc(title) : esc(t.gone)}</p>${x ? `<p>${esc(x.desc)}</p>` : ''}<p><a style="color:#e8c88a" href="${attr(card)}">${esc(t.see)}</a></p>
<script>location.replace(${JSON.stringify(card).replace(/</g, '\\u003c')})</script></body></html>`;
}

// icône de l'objet : seulement chez Blizzard (https, *.worldofwarcraft.com / *.blizzard.com), 5 s, 1 Mo, PNG ou JPEG
export const iconAllowed = u => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)(worldofwarcraft\.com|blizzard\.com)$/.test(x.hostname); } catch { return false; } };
export async function iconData(url, fetchImpl = fetch) {
  if (!url || !iconAllowed(url)) return null;
  try {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(5e3) });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > 1e6) return null;
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'data:image/png;base64,' + b.toString('base64');
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'data:image/jpeg;base64,' + b.toString('base64');
    return null;
  } catch { return null; }
}

// GET /h/<code>[?l=fr] (page) et /h/<code>.png[?l=fr] (image, cache disque 1 h, une à la fois, HOUR_MAX rendus par heure)
// Le code donne le personnage par sa clé : liste des inscrits (ov) relue au plus toutes les 10 min (1 min après un code inconnu)
export const HS_TTL_MS = 3600e3, HS_HOUR_MAX = 120;
// langue de la carte : première langue d'Accept-Language (fr… → français), sinon anglais
export const langOf = h => (/^\s*fr\b/i.test(String(h || '').split(',').map(x => x.trim()).sort((a, b) => (parseFloat(b.split('q=')[1] ?? 1) - parseFloat(a.split('q=')[1] ?? 1)))[0] || '') ? 'fr' : 'en');
export function makeHuntShareRoute({ getCrawl, send, cors, renderer, cacheDir, fs, data, logo = null, fetchImpl = fetch, now = Date.now,
  siteUrl = 'https://dropamine.app', publicUrl = 'https://api.dropamine.app' }) {
  let keys = null, keysAt = 0, keysMiss = 0, chain = Promise.resolve(), hour = 0, n = 0;
  const keyOf = async c => {
    const crawl = getCrawl(); if (!crawl) throw new Error('relevé indisponible');
    const stale = !keys || now() - keysAt > 600e3, miss = keys && !keys.has(c) && now() - keysMiss > 60e3;
    if (stale || miss) {
      const list = await crawl.call('ovKeys');
      keys = new Map(); for (const k of list || []) { const h = fnv1a(String(k).toLowerCase()); keys.set(h, [...(keys.get(h) || []), k]); }   // par valeur : base 36 (anciens liens) ou 32
      keysAt = now(); if (miss) keysMiss = now();
    }
    return keys.get(c) || [];
  };
  // personnage et partage ; plusieurs clés au même code (collision) : celle qui chasse l'objet
  const resolve = async (code, lang) => {
    const pc = parseShareCode(code); if (!pc || pc.item === undefined) return { s: null, key: null };
    const crawl = getCrawl(), d = await data.get();
    if (pc.form === 'short') {
      if (pc.char == null) return { s: huntShareBare(null, pc.item, d, lang), key: null };   // objet seul : anonyme
      let first = null;
      for (const key of await keyOf(pc.char)) {
        const p = await crawl.call('char', key); if (!p) continue;
        const s = huntShare({ ...p, key }, pc.item, d, lang); if (s) return { s, key };
        first ??= { p: { ...p, key }, key };
      }
      if (pc.item == null) return { s: null, key: null };   // liste d'un personnage inconnu
      return first ? { s: huntShareBare(first.p, pc.item, d, lang), key: first.key } : { s: huntShareBare(null, pc.item, d, lang), key: null };
    }
    if (pc.form === 'addon') {
      for (const key of pc.char ? await keyOf(pc.char) : []) { const p = await crawl.call('char', key); if (p) return { s: huntShareAddon({ ...p, key }, pc.item, pc.tries, d, lang), key }; }
      return { s: huntShareAddon(null, pc.item, pc.tries, d, lang), key: null };   // anonyme : toujours une carte
    }
    for (const key of await keyOf(pc.char)) {
      const p = await crawl.call('char', key);
      if (!p) continue;
      const s = huntShare({ ...p, key }, pc.item, d, lang);
      if (s) return { s, key };
    }
    return { s: null, key: null };
  };
  const fileOf = (code, lang) => `${cacheDir}/h-${code.replace(/[^a-z0-9-]/g, '_')}.${lang}.png`;
  const sendPng = (res, buf, age) => { res.writeHead(200, { ...cors, 'Content-Type': 'image/png', 'Cache-Control': `public, max-age=${age}`, 'Content-Length': buf.length }); res.end(buf); };
  return async function huntShareRoute(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    // « .png » retiré d'abord : un code de l'addon contient lui-même des points (/h/6sx.6g.png)
    const isPng = /\.png$/i.test(url.pathname), path = isPng ? url.pathname.slice(0, -4) : url.pathname.replace(/\/$/, '');
    const c = /^\/h\/([0-9a-z.-]{1,24})$/i.exec(path);
    if (!c || !parseShareCode(c[1])) return false;
    const m = [null, c[1], isPng];
    // code court : forme canonique (minuscules, o → 0, i et l → 1) ; langue : ?l=, sinon Accept-Language, sinon anglais
    const code = /[.-]/.test(m[1]) ? m[1].toLowerCase() : m[1].toLowerCase().replace(/o/g, '0').replace(/[il]/g, '1');
    const lq = url.searchParams.get('l'), pinned = lq === 'fr' || lq === 'en', lang = pinned ? lq : langOf(req.headers?.['accept-language']), head = req.method === 'HEAD';
    if (!m[2]) {
      let r = { s: null, key: null }, retry = false;
      try { r = await resolve(code, lang); } catch { retry = true; }
      const img = `${publicUrl}/h/${code}.png?l=${lang}`;   // langue toujours écrite : le robot qui lit l'image n'envoie pas forcément la même
      res.writeHead(r.s ? 200 : retry ? 503 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': r.s ? 'public, max-age=600' : 'no-store', Vary: 'Accept-Language', ...(retry ? { 'Retry-After': '10' } : {}) });
      res.end(head ? undefined : huntSharePage(r.s, { code, key: r.key, lang, siteUrl, publicUrl, img, pinned }));
      return true;
    }
    const file = fileOf(code, lang);
    let old = null; try { const st = fs.statSync(file); old = fs.readFileSync(file); if (now() - st.mtimeMs < HS_TTL_MS) { sendPng(res, old, 3600); return true; } } catch { /* pas encore rendue */ }
    const h = Math.floor(now() / 3600e3); if (h !== hour) { hour = h; n = 0; }
    if (n >= HS_HOUR_MAX) { if (old) sendPng(res, old, 300); else send(res, 503, { error: 'réessaie plus tard' }, { ...cors, 'Retry-After': '600' }); return true; }
    const job = chain.then(async () => {
      const { s } = await resolve(code, lang);
      if (!s) return null;
      n++;
      const iconUrl = s.kind === 'item' ? s.icon : s.items[0]?.icon;
      const png = await renderer.png(huntShareSvg(s, { lang, logo, icon: await iconData(iconUrl, fetchImpl) }));
      try { fs.writeFileSync(file + '.tmp', png); fs.renameSync(file + '.tmp', file); } catch { /* disque */ }
      return png;
    });
    chain = job.catch(() => null);
    let failed = false; const png = await job.catch(() => { failed = true; return null; });
    if (png) sendPng(res, png, 3600); else if (old) sendPng(res, old, 300);
    else if (failed) send(res, 503, { error: 'réessaie dans un instant' }, { ...cors, 'Retry-After': '10' });
    else send(res, 404, { error: 'inconnu' }, cors);
    return true;
  };
}
