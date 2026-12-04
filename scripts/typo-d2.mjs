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
  --t-label-min:14px;--t-label-w:600;--t-label-track:.1em;--t-label-color:#d9b679;--t-pill-min:14px;--t-pill-w:700;--t-pill-track:.04em;--t-num-min:14px;--t-num-w:700}
@media (max-width:600px){${SCOPE}{--t-body-size:16px}}
/* podium de la semaine (390 px) : « Démoniste … » tronqué, la ligne passe à la ligne */
.wk-p .wk-who small{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;line-height:1.25}
/* % de l'anneau : pastille or, lisible sur le portrait */
.a2-pc{left:50%;right:auto;transform:translateX(-50%);bottom:-10px;padding:0 10px;border-radius:999px;background:var(--gold);color:#1a120a;font-family:var(--num);font-weight:700;font-size:17px;line-height:1.3;white-space:nowrap}`;

const isPill = s => /chip|btn|tab|seg|pill|toggle|lang|sel\b|opt\b/i.test(s);
const isEmpty = s => /empty|none|vide|nada/i.test(s);
const GREYS = /#a8946f|#8c7a5c/i;

export function generate(css) {
  const src = css.includes(BEGIN) ? css.slice(0, css.indexOf(BEGIN)) : css;
  const out = [];
  // parcours simple : règles de premier niveau et règles dans @media (un niveau)
  const walk = (text, wrap) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i); if (open < 0) break;
      const head = text.slice(i, open).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      let depth = 1, j = open + 1;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(body, head);
      else if (!head.startsWith('@')) { const r = rule(head, body); if (r) out.push(wrap ? `${wrap}{${r}}` : r); }
      i = j;
    }
  };
  walk(src.replace(/\/\*[\s\S]*?\*\//g, ''), null);
  return `${BEGIN}\n${VARS}\n${out.join('\n')}\n${END}\n`;
}

function rule(sel, body) {
  const d = Object.fromEntries(body.split(';').map(x => x.trim()).filter(x => x.includes(':')).map(x => [x.slice(0, x.indexOf(':')).trim(), x.slice(x.indexOf(':') + 1).trim()]));
  // raccourci « font: [italic] [graisse] 12px[/1.2] famille » : repris en propriétés séparées
  const sh = /^(italic\s+)?(?:(\d{3}|bold|normal)\s+)?([\d.]+px)(?:\/[\d.]+)?\s+(.+)$/.exec(d.font || '');
  if (sh) { if (sh[1]) d['font-style'] ??= 'italic'; d['font-size'] ??= sh[3]; d['font-family'] ??= sh[4]; }
  const m = /^([\d.]+)px$/.exec(d['font-size'] || ''), it = d['font-style'] === 'italic';
  if (!m && !(it && isEmpty(sel))) return null;      // phrases vides en italique sans taille propre : traitées quand même
  const fs = m ? +m[1] : 16, ff = d['font-family'] || '';
  // bouton ou pilule sans police propre : celle du .btn / .chip (petites capitales)
  const fam = /--display|Cormorant SC/.test(ff) || (!ff && isPill(sel)) ? 'sc' : /--num|Cormorant Garamond/.test(ff) ? 'cg' : (!ff || /--serif|EB Garamond|inherit|--body/.test(ff)) ? 'eb' : null;
  if (!fam) return null;                               // Arial Narrow (badges du jeu), monospace, etc. : inchangés
  const ls = /^([\d.]+)em$/.exec(d['letter-spacing'] || '')?.[1];
  const o = [];
  if (fam === 'sc' && fs <= 15) {
    if (isPill(sel)) { if (fs < 14) o.push('font-size:var(--t-pill-min)'); o.push('font-weight:var(--t-pill-w)'); if (ls && +ls > .04) o.push('letter-spacing:var(--t-pill-track)'); }
    else { if (fs < 14) o.push('font-size:var(--t-label-min)'); o.push('font-weight:var(--t-label-w)'); if (ls && +ls > .1) o.push('letter-spacing:var(--t-label-track)'); if (/--rim\)/.test(d.color || '')) o.push('color:var(--t-label-color)'); }
  } else if (fam === 'cg' && fs <= 15 && !it) {
    if (fs < 14) o.push('font-size:var(--t-num-min)'); o.push('font-weight:var(--t-num-w)', 'font-variant-numeric:lining-nums tabular-nums');
  } else if (fam === 'eb' || fam === 'cg') {
    if (it && fs <= 14 && !isEmpty(sel)) o.push('font-style:normal', 'font-family:var(--serif)', 'font-size:var(--t-sub-size)', 'font-weight:var(--t-sub-w)');
    else if (it && fs <= 17 && isEmpty(sel)) o.push('font-family:var(--num)', 'font-size:var(--t-empty-size)', 'font-weight:var(--t-empty-w)');
    else if (!it && fs <= 14 && fam === 'eb') o.push(fs < 13 ? 'font-size:var(--t-sub-size)' : 'font-size:var(--t-body-size)', 'font-weight:var(--t-body-w)');
  }
  if (GREYS.test(d.color || '')) o.push('color:' + (/#8c7a5c/i.test(d.color) ? 'var(--faint)' : 'var(--muted)'));
  if (!o.length) return null;
  const scoped = sel.split(',').map(s => s.trim()).filter(Boolean).map(s => /^(html|body|:root)\b/.test(s) ? null : s).filter(Boolean);
  return scoped.length ? `${scoped.join(',')}{${o.join(';')}}` : null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const css = readFileSync(FILE, 'utf8'), base = css.includes(BEGIN) ? css.slice(0, css.indexOf(BEGIN)) : css.replace(/\n*$/, '\n');
  const block = generate(css);
  writeFileSync(FILE, base + block + (css.includes(END) ? css.slice(css.indexOf(END) + END.length + 1) : ''));
  console.log('règles D2 :', block.split('\n').length - 4);
}
