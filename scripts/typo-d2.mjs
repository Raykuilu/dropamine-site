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
  return `${BEGIN}\n${VARS}\n${out.join('\n')}\n${END}\n`;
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
