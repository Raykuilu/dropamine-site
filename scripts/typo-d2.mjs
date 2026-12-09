// Charte typo D2 (04/12, user : « Tous les texte petit », option D2 validée, pour tous) : génère un bloc CSS
// à la fin de site/style.css à partir des règles existantes (mêmes sélecteurs, donc même spécificité ; placé après, il l'emporte). Seulement les 3 polices de la charte
// (Cormorant SC, Cormorant Garamond, EB Garamond), graisses déjà livrées ; la lisibilité vient de la taille, de la graisse
// et du contraste. Relancer après un changement de style.css : node scripts/typo-d2.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'style.css');
const BEGIN = '/* ==== Charte typo D2 : généré par scripts/typo-d2.mjs, ne pas modifier à la main ==== */';
const END = '/* ==== fin charte typo D2 ==== */';
const SCOPE = ':root';

// rôles : variables globales, une seule source à changer
const VARS = `${SCOPE}{--muted:#cdb98f;--faint:#cbb891;--t-body-size:15px;--t-body-w:500;--t-sub-size:14px;--t-sub-w:500;--t-empty-size:17px;--t-empty-w:600;
  --t-label-w:600;--t-label-track:.1em;--t-label-color:#d9b679;--t-pill-w:700;--t-pill-track:.04em;--t-num-min:14px;--t-num-w:700;
  --t-floor:14px;--t-sc-min:15px}
@media (max-width:600px){${SCOPE}{--t-body-size:16px}}
/* petites capitales (04/12, user sur PC : « sous-titres trop petits ») : 16 px au moins sur grand écran */
@media (min-width:1024px){${SCOPE}{--t-sc-min:16px}}
/* podium de la semaine (390 px) : « Démoniste … » tronqué, la ligne passe à la ligne */
.wk-p .wk-who small{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;line-height:1.25}
/* % de l'anneau : pastille or, lisible sur le portrait */
.a2-pc{left:50%;right:auto;transform:translateX(-50%);bottom:-10px;padding:0 10px;border-radius:999px;background:var(--gold);color:#1a120a;font-family:var(--num);font-weight:700;font-size:17px;line-height:1.3;white-space:nowrap}`;

const isPill = s => /chip|btn|tab|seg|pill|toggle|lang|sel\b|opt\b/i.test(s);
const isEmpty = s => /empty|none|vide|nada/i.test(s);
const GREYS = /#a8946f|#8c7a5c/i;

export function generate(css) {
  const src = css.includes(BEGIN) ? css.slice(0, css.indexOf(BEGIN)) : css;
  const out = [], sized = new Set();
  let pass = 0; FAMS = new Map();
  // parcours simple : règles de premier niveau et règles dans @media (un niveau) ; passe 0 : familles, passe 1 : règles
  const walk = (text, wrap) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i); if (open < 0) break;
      const head = text.slice(i, open).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      let depth = 1, j = open + 1;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(body, head);
      else if (!head.startsWith('@') && pass === 0) { const f = familyOf(head, decls(body)); if (f && !FAMS.has(head)) FAMS.set(head, f); }
      else if (!head.startsWith('@')) {
        let r = rule(head, body);
        // taille posée plus loin pour un sélecteur déjà agrandi (souvent plus grande, dans un @media) : reprise telle quelle, dans le
        // même ordre, pour que le bloc (placé en dernier) ne l'écrase pas
        const d = decls(body), size = d['font-size'] || shorthand(d.font)?.[3];
        if (!r && size && sized.has(head)) r = `${head}{font-size:${size}}`;
        if (r) { if (/font-size:/.test(r)) sized.add(head); out.push(wrap ? `${wrap}{${r}}` : r); }
      }
      i = j;
    }
  };
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, '');
  walk(clean, null); pass = 1; walk(clean, null);
  return `${BEGIN}\n${VARS}\n${out.join('\n')}\n${generateB(clean)}\n${END}\n`;
}

// Lisibilité, option B (09/12, user, retours de Zach et Joey ; maquettes de la session GRAPHISTE) : texte courant à 16 px au moins
// (17 sur téléphone), EB Garamond 500, plus d'italique sous 20 px, gris éclaircis ; tout le petit texte en Cormorant (Cormorant SC
// sous 20 px, Cormorant Garamond sous 18 px) passe en EB Garamond 500. Cormorant reste pour les titres et les grands chiffres.
// Aucune nouvelle police. D'abord pour les admins (LX = '.lx' : classe lx sur <html>, posée par index.html et Bnet) ; public depuis le 09/12
// (« push nouveau ui texte », user) : LX = ''. Remettre '.lx' et relancer le script la réserve de nouveau aux admins.
export const LX = '';
// taille 2 (09/12, user : « go B ») : texte courant et libellés
export const RUN = 20, LAB = 16;
const B_BEGIN = `/* ---- Lisibilité B : ${LX ? 'réservée aux admins (LX = « .lx »)' : 'pour tous (LX vide)'} ---- */`;
export function generateB(clean) {
  const out = [], size = new Map(), fam = new Map();
  // échelle --fs-12 … --fs-60 (:root) : tailles en variable comptées à leur valeur
  const fsv = Object.fromEntries([...clean.matchAll(/(--fs-\d+):\s*([\d.]+)px/g)].map(m => [m[1], +m[2]]));
  const px = v => { const k = /^var\((--fs-\d+)(?:,\s*[\d.]+px)?\)(?:\s*!important)?$/.exec(v || ''); if (k) return fsv[k[1]] ?? null; const m = /^([\d.]+)px(?:\s*!important)?$/.exec(v || ''); if (m) return +m[1]; const c = /^clamp\(\s*[\d.]+px\s*,[^,]+,\s*([\d.]+)px\s*\)/.exec(v || ''); if (c) return +c[1];
    // clamp(var(--fs-28),3.2vw,var(--fs-40)) : compté à son maximum (titres)
    const cv = /^clamp\(.*,\s*var\((--fs-\d+)(?:,\s*[\d.]+px)?\)\s*\)$/.exec(v || ''); return cv ? fsv[cv[1]] ?? null : null; };
  const walk = (text, wrap, pass) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i); if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(body, head, pass);
      else if (!head.startsWith('@')) {
        const d = decls(body), sh = shorthand(d.font), s = px(d['font-size'] || sh?.[3]), f = d['font-family'] || sh?.[4];
        if (pass === 0) for (const x of parts(head)) { if (s) size.set(x, Math.max(size.get(x) || 0, s)); if (f && !fam.has(x)) fam.set(x, f); }
        else { const r = ruleB(head, d, sh, s, f, size, fam); if (r) out.push(wrap ? `${wrap}{${r}}` : r); }
      }
      i = j;
    }
  };
  walk(clean, null, 0); walk(clean, null, 1);
  const root = LX ? `html${LX}` : ':root';
  return `${B_BEGIN}\n${root}{--muted:#e2d5b8;--faint:#e2d5b8;--lx-min:${RUN}px;--lx-lab:${LAB}px}\n`
    // em, i et small des navigateurs (sans règle du site ; :where : toute règle du site l'emporte) : romain, small à 18 px au moins
    + `${root} body{font-weight:500}\n:where(${root}) :is(em,i){font-style:normal}\n:where(${root}) small{font-size:max(.83em,var(--lx-min))}\n${out.join('\n')}`;
}
// commandes (boutons, liens, onglets, compte) : casse telle qu'écrite, pas de capitales (plus larges, l'en-tête du téléphone déborderait)
const isCtl = s => isPill(s) || /acct|share|back|button|secnav|link|more|-go\b|(^|[\s>])a(:[\w-]+)?$|label|rk-kpi\b/i.test(parts(s)[0]);   // tuiles de chiffres (rk-kpi) : libellé tel qu'écrit, en capitales il élargissait la tuile à 360 px
// sélecteurs d'une liste, virgules de premier niveau seulement (« .tabs :is(button,a) » reste entier)
const parts = sel => { const r = []; let d = 0, cur = ''; for (const c of sel) { if (c === '(') d++; else if (c === ')') d--; if (c === ',' && !d) { r.push(cur.trim()); cur = ''; } else cur += c; } r.push(cur.trim()); return r.filter(Boolean); };
const scope = sel => parts(sel).filter(s => !/^:root\b/.test(s))
  .map(s => !LX ? s : /^html\b/.test(s) ? s.replace(/^html/, `html${LX}`) : `${LX} ${s}`).join(',');
function ruleB(sel, d, sh, s, f, size, fam) {
  if (/nav-brand|logo|wordmark/.test(sel)) return null;   // nom du site (logo texte), même petit : Cormorant, comme les titres
  const ps = parts(sel);
  const ff = f || ps.map(x => fam.get(x) || HINT[x]).find(Boolean) || '';
  const big = s ?? (Math.max(0, ...ps.map(x => size.get(x) || 0)) || null);   // taille de la règle, sinon la plus grande posée pour ce sélecteur
  const it = (d['font-style'] || (sh?.[1] ? 'italic' : '')) === 'italic';
  const kind = /--display|Cormorant SC/.test(ff) || (!ff && isPill(sel) && (s || d['letter-spacing'])) ? 'sc' : /--num|Cormorant Garamond/.test(ff) ? 'cg'
    : /--serif|EB Garamond|inherit|--body/.test(ff) || (!ff && s) ? 'eb' : null;
  // phrases vides en italique (la charte D2 les met en Cormorant Garamond 17 px) : EB Garamond 500, en romain
  if (it && isEmpty(sel) && !(big >= 20) && scope(sel)) return `${scope(sel)}{font-family:var(--serif);font-weight:500;font-style:normal}`;
  // italique sans police ni taille propres (hérite du texte autour) : en romain aussi
  if (!kind) return it && !(big >= 20) && !/Arial|monospace/.test(ff) && scope(sel) ? `${scope(sel)}{font-style:normal}` : null;
  const o = [], imp = /!important/.test(d['font-size'] || '') ? '!important' : '';
  const raise = (v, k = 'lx-min') => o.push(`font-size:max(${v.replace(/\s*!important/, '')},var(--${k}))${imp}`);
  const sz = d['font-size'] || sh?.[3];
  // taille 2, option B (09/12, user) : texte courant à 18 px au moins (--lx-min) ; libellés, puces et boutons à 15 px au moins (--lx-lab),
  // en casse normale. Sous le seuil : taille fixe, ou taille fluide dont le minimum est sous le seuil
  const under = n => !!(sz && s && (s < n || +(/^clamp\(\s*([\d.]+)px/.exec(sz)?.[1] ?? 99) < n));
  const low = under(RUN);
  // taille que le script ne sait pas lire (calc(var(--fs)*var(--u)), em, cqw : grands chiffres du Wrapped) : pas du petit texte, laissée telle quelle
  const unk = sz && s == null && !/^clamp/.test(sz);
  if (unk && !it) return null;
  // libellé : commande (bouton, puce, onglet, lien), petites capitales ou capitales sous 14,5 px, ou règle en capitales
  const lab = isCtl(sel) || (kind === 'sc' && (big != null ? big < 14.5 : !sz)) || d['text-transform'] === 'uppercase' || /small-caps/.test(d['font-variant'] || d['font-variant-caps'] || '');
  if ((kind === 'sc' || kind === 'cg' || kind === 'eb') && lab && !(big >= 20)) {
    // libellés, puces, boutons : EB Garamond 500 en casse normale, 15 px au moins (plus de petites capitales ni de capitales espacées)
    o.push('font-family:var(--serif)', 'font-weight:500', 'font-style:normal', 'font-variant-caps:normal', 'letter-spacing:normal', 'text-transform:none');
    if (under(LAB)) raise(sz, 'lx-lab');
  } else if (kind === 'sc' && !(big >= 20)) {
    // noms et intertitres en petites capitales (14,5 à 20 px : noms du podium, en-têtes de cartes) : Cormorant SC gardé, 18 px au moins
    if (it) o.push('font-style:normal');
    if (low) raise(sz);
  } else if (kind === 'cg' && (!(big >= 18) || low)) {
    // petit texte en Cormorant Garamond : EB Garamond 500, 18 px au moins
    o.push('font-family:var(--serif)', 'font-weight:500', 'font-style:normal');
    if (low) raise(sz);
  } else if (kind === 'eb') {
    if (it && !(big >= 20)) o.push('font-style:normal');
    if (low) { raise(sz); if (!/^(6|7|8|9)00|bold/.test(d['font-weight'] || '')) o.push('font-weight:500'); }
  } else if (it && !(big >= 20)) o.push('font-style:normal');
  if (!o.length) return null;
  const sc = scope(sel);
  return sc ? `${sc}{${o.join(';')}}` : null;
}

// déclarations d'une règle ; « !important » retiré de la valeur et retenu à part
const decls = body => Object.fromEntries(body.split(';').map(x => x.trim()).filter(x => x.includes(':')).map(x => [x.slice(0, x.indexOf(':')).trim(), x.slice(x.indexOf(':') + 1).trim()]));
const shorthand = v => /^(italic\s+)?(?:(\d{3}|bold|normal)\s+)?([\d.]+px|clamp\([^)]*\))(?:\/[\d.]+(?:px)?)?\s+(.+)$/.exec(v || '');
// famille déclarée par sélecteur (toutes les règles) : une règle qui ne change que la taille (souvent dans un @media) garde la famille de sa règle de base
let FAMS = new Map();
// sélecteur sans règle de base à son nom, dont la famille vient du HTML : sous-titre du logo (« HISCORES · FOREVER EU », p de .brand)
const HINT = { '#sub': 'var(--display)', '.brand .sub': 'var(--display)' };
const famHint = sel => FAMS.get(sel) || sel.split(',').map(x => x.trim()).map(x => FAMS.get(x) || HINT[x]).find(Boolean) || '';
const familyOf = (sel, d) => { const sh = shorthand(d.font); return d['font-family'] || sh?.[4] || ''; };
function rule(sel, body) {
  const d = decls(body), imp = /!important/.test(d['font-size'] || '') ? '!important' : '';
  if (imp) d['font-size'] = d['font-size'].replace(/\s*!important/, '');
  // raccourci « font: [italic] [graisse] 12px[/13px] famille » : repris en propriétés séparées
  const sh = shorthand(d.font);
  if (sh) { if (sh[1]) d['font-style'] ??= 'italic'; d['font-size'] ??= sh[3]; d['font-family'] ??= sh[4]; }
  // taille fluide clamp(min, préféré, max) : comptée à sa taille maximale
  const cl = /^clamp\(\s*([\d.]+)px\s*,[^,]+,\s*([\d.]+)px\s*\)$/.exec(d['font-size'] || '');
  const m = /^([\d.]+)px$/.exec(d['font-size'] || ''), it = d['font-style'] === 'italic';
  if (!m && !cl && !(it && isEmpty(sel))) return null;      // phrases vides en italique sans taille propre : traitées quand même
  const fs = m ? +m[1] : cl ? +cl[2] : 16, ff = d['font-family'] || famHint(sel);
  // bouton ou pilule sans police propre : celle du .btn / .chip (petites capitales)
  const fam = /--display|Cormorant SC/.test(ff) || (!ff && isPill(sel)) ? 'sc' : /--num|Cormorant Garamond/.test(ff) ? 'cg' : (!ff || /--serif|EB Garamond|inherit|--body/.test(ff)) ? 'eb' : null;
  // Arial Narrow (compteurs du jeu), monospace, etc. : police inchangée, seulement le plancher de 14 px
  if (!fam) return m && fs < 14 ? emit(sel, [`font-size:var(--t-floor)${imp}`]) : null;
  const ls = /^([\d.]+)em$/.exec(d['letter-spacing'] || '')?.[1];
  const o = [];
  // petites capitales (environ 25 % plus petites qu'un texte courant à taille égale) : plancher 15 px sur téléphone, 16 px dès 1024 px
  if (fam === 'sc' && fs < 16) {
    o.push(`font-size:max(${d['font-size']},var(--t-sc-min))${imp}`);
    if (isPill(sel)) { o.push('font-weight:var(--t-pill-w)'); if (ls && +ls > .04) o.push('letter-spacing:var(--t-pill-track)'); }
    else { o.push('font-weight:var(--t-label-w)'); if (ls && +ls > .1) o.push('letter-spacing:var(--t-label-track)'); if (/--rim\)/.test(d.color || '')) o.push('color:var(--t-label-color)'); }
  } else if (cl) return null;                          // taille fluide hors petites capitales : inchangée
  else if (fam === 'cg' && fs <= 15 && !it) {
    if (fs < 14) o.push(`font-size:var(--t-num-min)${imp}`); o.push('font-weight:var(--t-num-w)', 'font-variant-numeric:lining-nums tabular-nums');
  } else if (fam === 'eb' || fam === 'cg') {
    if (it && fs <= 14 && !isEmpty(sel)) o.push('font-style:normal', 'font-family:var(--serif)', `font-size:var(--t-sub-size)${imp}`, 'font-weight:var(--t-sub-w)');
    else if (it && fs <= 17 && isEmpty(sel)) o.push('font-family:var(--num)', `font-size:var(--t-empty-size)${imp}`, 'font-weight:var(--t-empty-w)');
    else if (!it && fs <= 14 && fam === 'eb') o.push(fs < 13 ? `font-size:var(--t-sub-size)${imp}` : `font-size:var(--t-body-size)${imp}`, 'font-weight:var(--t-body-w)');
    else if (fs < 14) o.push(`font-size:var(--t-floor)${imp}`);   // italique Cormorant sous 14 px, etc. : le plancher
  }
  if (GREYS.test(d.color || '')) o.push('color:' + (/#8c7a5c/i.test(d.color) ? 'var(--faint)' : 'var(--muted)'));
  return o.length ? emit(sel, o) : null;
}
function emit(sel, o) {
  const scoped = sel.split(',').map(s => s.trim()).filter(Boolean).map(s => /^(html|body|:root)\b/.test(s) ? null : s).filter(Boolean);
  return scoped.length ? `${scoped.join(',')}{${o.join(';')}}` : null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const css = readFileSync(FILE, 'utf8'), base = css.includes(BEGIN) ? css.slice(0, css.indexOf(BEGIN)) : css.replace(/\n*$/, '\n');
  const block = generate(css);
  writeFileSync(FILE, base + block + (css.includes(END) ? css.slice(css.indexOf(END) + END.length + 1) : ''));
  console.log('règles D2 :', block.split('\n').length - 4);
}
