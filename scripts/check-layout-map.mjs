// check-layout --changed : quelles pages contrôler pour un diff donné (git diff <base>...  + fichiers non validés).
// Prudence d'abord : tout ce qui n'est pas rattaché avec certitude à une page déclenche TOUTES les pages (« * »).
//
//   site/app.js    découpé en déclarations de premier niveau (function, const, let, Object.assign(I18N…), instructions).
//                  Une déclaration « racine » donne sa page (renderChar → fiche, Wrapped → Wrapped…) ; une autre prend les
//                  pages de celles qui l'utilisent (graphe d'appels, par le nom). Instruction de premier niveau, nom sans
//                  usage, ou utilisé par plus de MAX_USERS déclarations → toutes les pages. Textes I18N : les pages qui
//                  utilisent la clé ('clé' écrite en toutes lettres), sinon toutes.
//   site/style.css règles qui changent vraiment (sélecteur + contexte @media + corps) ; sélecteur → ses classes et ids →
//                  là où app.js / index.html / 404.html les écrivent. Sélecteur sans classe ni id (body, :root, h2…),
//                  @font-face → toutes. @keyframes → les règles qui s'en servent.
//   site/index.html la section <section class="view" id="…"> qui contient la ligne (hors section : toutes ; les seuls
//                  « ?v=… » qui changent ne comptent pas).
//   autres fichiers de site/ : là où leur nom est écrit (app.js, index.html, style.css) ; nulle part → toutes.
//   scripts/check-layout*.mjs : toutes (l'outil lui-même a changé).  Hors de site/ : rien.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';

export const ALL = '*';
const MAX_USERS = 30;

// ---------- groupes de pages (clés de PAGES dans check-layout.mjs) ----------
export function groupOf(pg) {
  if (pg.startsWith('noel-')) return 'noel';   // pages Noël statiques (scripts/noel-pages.mjs)
  if (pg.startsWith('wr-')) return 'wrapped-land';   // pages /wrapped/ statiques (scripts/wrapped-pages.mjs)
  if (pg.startsWith('wrapped')) return 'wrapped';
  if (pg.startsWith('guilds')) return 'guilds';
  if (pg.startsWith('guild')) return 'guild';
  if (pg.startsWith('home')) return 'home';
  if (pg.startsWith('rank') || pg === 'acct-menu' || pg === 'header-zoom') return 'rank';
  if (pg.startsWith('char')) return 'char';
  if (pg.startsWith('codex')) return 'codex';
  if (pg.startsWith('raids')) return 'raids';
  if (pg === 'dps' || pg === 'dps2' || pg.startsWith('dps-')) return 'dps';   // dps2 : ancien lien de la v2, même page
  if (pg === 'join' || pg === 'join-lost' || pg.startsWith('sync-')) return 'join';
  return pg;   // runs, news, get, privacy, about, notfound
}
// vues du site (index.html, VIEWS d'app.js) → groupes
const VIEW = { home: ['home'], rank: ['rank'], char: ['char'], guild: ['guilds', 'guild'], runs: ['runs'], news: ['news'], stats: ['codex'],
  get: ['get'], join: ['join'], privacy: ['privacy'], about: ['about'], app: ['app'], raids: ['raids'], dps: ['dps'] };
// déclarations racines d'app.js : la page qu'elles dessinent (l'appelant, render/go, n'est pas suivi)
const ROOT = {
  renderHome: ['home'], renderDash: ['home'], renderDashNow: ['home'], dash2: ['home'], renderLive: ['home'], liveFeed: ['home'], renderWeek: ['home'],
  renderWeekNow: ['home', 'guild'], homeFan: ['home'], homeKpis: ['home'], homeNums: ['home'], startCard: ['home'], a2Show: ['home'],
  renderRank: ['rank'], renderPending: ['rank'], renderChar: ['char'], charPv: ['char'], HsImage: ['char'], Refresh: ['char'], Wrapped: ['wrapped'],
  renderGuildList: ['guilds'], renderGuildListNew: ['guilds'], renderGuild: ['guild'], renderRuns: ['runs'], renderNews: ['news'],
  renderCodex: ['codex'], renderStats: ['codex'], Raids: ['raids'], renderRaids: ['raids'], Dps: ['dps'], DPS_SPEC: ['dps'], Dps2: ['dps'], privacyPv: ['privacy'],
  // en-tête, navigation, compte, aiguillage, langue : partout
  render: [ALL], go: [ALL], Bnet: [ALL], bnBack: [ALL], applyStatic: [ALL], setMeta: [ALL], markNav: [ALL], fitNav: [ALL], placeTools: [ALL], readUrl: [ALL],
  writeUrl: [ALL], Ribbon: [ALL], setLang: [ALL], loadLang: [ALL], applyBlocks: [ALL], animate: [ALL], Pause: [ALL], hsSubTabs: [ALL], I18N: [ALL],
};

const add = (s, xs) => { for (const x of xs) s.add(x); return s; };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- app.js : déclarations de premier niveau ----------
function jsDecls(lines) {
  const ds = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!/^[A-Za-z_$(!]/.test(l)) continue;   // début de déclaration : colonne 0, ni fermeture, ni commentaire, ni suite de gabarit
    let m, d = { start: i + 1, names: [], kind: 'code' };
    if ((m = l.match(/^Object\.assign\(I18N\b/)) || /^const I18N\b/.test(l)) d.kind = 'i18n', d.names = ['I18N'];
    else if ((m = l.match(/^(?:async\s+)?function\*?\s+([\w$]+)/))) d.names = [m[1]];
    else if ((m = l.match(/^(?:const|let|var|class)\s+([\w$]+)/))) { d.names = [m[1]]; for (const x of l.matchAll(/,\s*([\w$]+)\s*=(?!=)/g)) if (!/\(|=>/.test(l.slice(0, x.index).split('=').slice(-1)[0] || '')) d.names.push(x[1]); }
    else d.kind = 'stmt';
    ds.push(d);
  }
  ds.forEach((d, i) => { d.end = i + 1 < ds.length ? ds[i + 1].start - 1 : lines.length; d.text = lines.slice(d.start - 1, d.end).join('\n'); });
  return ds;
}
const declAt = (ds, n) => { let lo = 0, hi = ds.length - 1, r = null; while (lo <= hi) { const m = (lo + hi) >> 1; if (ds[m].start <= n) { r = ds[m]; lo = m + 1; } else hi = m - 1; } return r; };

function jsModel(lines) {
  const ds = jsDecls(lines), memo = new Map();
  const users = d => { const re = new RegExp('(?<![\\w$.])(?:' + d.names.map(esc).join('|') + ')(?![\\w$])'); return ds.filter(u => u !== d && u.kind !== 'i18n' && re.test(u.text)); };
  function pagesOf(d, why, stack = new Set()) {
    if (memo.has(d)) return memo.get(d);
    // instruction de premier niveau (gestionnaire d'événements, démarrage) : les pages des fonctions de rendu qu'elle appelle ;
    // aucune (démarrage, code commun) → toutes
    if (d.kind === 'stmt') {
      const out = new Set(); for (const n of Object.keys(ROOT)) if (new RegExp('(?<![\\w$.])' + esc(n) + '(?![\\w$])').test(d.text)) add(out, ROOT[n]);
      if (!out.size) { out.add(ALL); why?.push(`instruction de premier niveau (ligne ${d.start}) sans fonction de rendu → toutes`); }
      memo.set(d, out); return out;
    }
    const root = d.names.find(n => ROOT[n]); if (root) return new Set(ROOT[root]);
    if (stack.has(d)) return new Set();
    stack.add(d);
    const us = users(d); let out;
    if (!us.length) { out = new Set([ALL]); why?.push(`${d.names[0]} : aucun usage trouvé → toutes`); }
    else if (us.length > MAX_USERS) { out = new Set([ALL]); why?.push(`${d.names[0]} : ${us.length} usages → toutes`); }
    else { out = new Set(); for (const u of us) add(out, pagesOf(u, why, stack)); if (!out.size) out.add(ALL); }
    stack.delete(d);
    if (stack.size === 0) memo.set(d, out);
    return out;
  }
  // une chaîne écrite en toutes lettres ('clé', "clé", `clé`, ou mot dans une classe) : les pages des déclarations qui la contiennent
  function pagesOfLiteral(re) {
    const out = new Set(); let hit = 0;
    for (const d of ds) if (d.kind !== 'i18n' && re.test(d.text)) { hit++; add(out, pagesOf(d)); }
    return hit ? out : null;
  }
  return { ds, pagesOf, pagesOfLiteral };
}

// ---------- index.html / 404.html ----------
function htmlViewAt(lines, n) {   // la vue <section class="view…" id="x"> qui contient la ligne n, sinon null
  let cur = null;
  for (let i = 0; i < Math.min(n, lines.length); i++) {
    const m = lines[i].match(/<section\b[^>]*\bclass="view\b[^"]*"[^>]*\bid="([\w-]+)"|<section\b[^>]*\bid="([\w-]+)"[^>]*\bclass="view\b/);
    if (m) cur = m[1] || m[2];
    if (/^<\/section>/.test(lines[i]) && i < n - 1) cur = null;
  }
  return cur;
}
const viewPages = v => v && VIEW[v] ? VIEW[v] : [ALL];

// ---------- style.css : règles (contexte @…, sélecteur, corps, ligne) ----------
export function cssRules(src) {
  const out = [], stack = []; let line = 1, buf = '', bufLine = 1, i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2), end = e < 0 ? src.length : e + 2; line += (src.slice(i, end).match(/\n/g) || []).length; i = end; continue; }
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < src.length && src[j] !== ch) { if (src[j] === '\\') j++; j++; } buf += src.slice(i, j + 1); i = j + 1; continue; }
    if (ch === '\n') line++;
    if (ch === '{') { stack.push({ pre: buf.trim(), line: bufLine, body: '' }); buf = ''; bufLine = line; i++; continue; }
    if (ch === '}') {
      const b = stack.pop(); if (!b) { i++; continue; }
      const body = buf.trim(); buf = ''; bufLine = line;
      if (!b.nested) out.push({ ctx: stack.map(s => s.pre).join(' | '), sel: b.pre, body, line: b.line });
      if (stack.length) stack[stack.length - 1].nested = true;
      i++; continue;
    }
    if (!buf.trim()) bufLine = line;
    buf += ch; i++;
    if (ch === ';' && !stack.length) { buf = ''; }   // @import, @charset
  }
  return out;
}
const ruleKey = r => r.ctx + '\u0000' + r.sel + '\u0000' + r.body.replace(/\s+/g, ' ');

// ---------- diff ----------
function git(root, ...a) { return execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 256 << 20 }); }
function hunks(root, base, path, head) {   // lignes retirées (ancien fichier) et ajoutées (nouveau), numéros 1-based
  const d = git(root, 'diff', '-U0', '--no-color', '--no-ext-diff', base, ...(head ? [head] : []), '--', path), del = [], ins = [];
  for (const m of d.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    const a = +m[1], b = m[2] == null ? 1 : +m[2], c = +m[3], e = m[4] == null ? 1 : +m[4];
    for (let k = 0; k < b; k++) del.push(a + k);
    for (let k = 0; k < e; k++) ins.push(c + k);
  }
  return { del, ins };
}
const oldText = (root, base, path) => { try { return git(root, 'show', `${base}:${path}`); } catch { return ''; } };
const newText = (root, path, head) => head ? oldText(root, head, path) : existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : '';
const isCommentLine = s => { const t = s.trim(); return !t || t.startsWith('//') || t.startsWith('/*') || t.startsWith('*'); };

// Résultat : { groups: Set (ALL possible), files: [{ path, groups, why[] }], base }
// head : un commit à la place de l'arbre de travail (évaluation sur l'historique)
export function changedGroups(root, baseRef = 'origin/main', head = null, known = null) {   // known : clés de PAGES
  let base;
  try { base = git(root, 'merge-base', head || 'HEAD', baseRef).trim(); } catch { return { error: `base introuvable : ${baseRef}` }; }
  const names = git(root, 'diff', '--name-only', '--no-renames', base, ...(head ? [head] : [])).split('\n').filter(Boolean);
  if (!head) for (const f of git(root, 'ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean)) if (!names.includes(f)) names.push(f);
  const groups = new Set(), files = [];
  // modèles du nouvel état (pour les usages) et de l'ancien (lignes retirées)
  const NEW = { js: newText(root, 'site/app.js', head).split('\n'), html: newText(root, 'site/index.html', head).split('\n'), h404: newText(root, 'site/404.html', head).split('\n'), css: newText(root, 'site/style.css', head) };
  const jsNew = jsModel(NEW.js); let jsOld = null;
  const cssNew = cssRules(NEW.css);
  // pages d'une classe ou d'un id : app.js (déclarations), index.html (vue), 404.html (notfound)
  const tokMemo = new Map();
  function pagesOfToken(tok) {
    if (tokMemo.has(tok)) return tokMemo.get(tok);
    const re = new RegExp('(?<![\\w-])' + esc(tok) + '(?![\\w-])'); const out = new Set(); let hit = false;
    const js = jsNew.pagesOfLiteral(re); if (js) { hit = true; add(out, js); }
    NEW.html.forEach((l, i) => { if (re.test(l)) { hit = true; add(out, viewPages(htmlViewAt(NEW.html, i + 1))); } });
    if (NEW.h404.some(l => re.test(l))) { hit = true; out.add('notfound'); }
    const r = hit ? out : new Set([ALL]); tokMemo.set(tok, r); return r;
  }
  function pagesOfSelector(sel, why) {
    const out = new Set();
    for (const part0 of sel.split(/,(?![^(]*\))/)) {
      const part = part0.replace(/:(?:not|where)\((?:[^()]|\([^()]*\))*\)/g, '').replace(/\[[^\]]*\]/g, '');
      const toks = [...part.matchAll(/[.#]([\w-]+)/g)].map(m => m[1]);
      if (!toks.length) { why.push(`« ${part0.trim().slice(0, 60)} » : sans classe ni id → toutes`); return new Set([ALL]); }
      let best = null; for (const t of toks) { const p = pagesOfToken(t); if (!best || (best.has(ALL) && !p.has(ALL)) || (!p.has(ALL) && p.size < best.size)) best = p; }
      add(out, best);
    }
    return out;
  }
  function pagesOfRule(r, rules, why) {
    const kf = (r.ctx.match(/@(?:-webkit-)?keyframes\s+([\w-]+)/) || [])[1];
    if (kf) { const out = new Set(); const re = new RegExp('(?<![\\w-])' + esc(kf) + '(?![\\w-])'); for (const u of rules) if (!/keyframes/.test(u.ctx) && re.test(u.body)) add(out, pagesOfSelector(u.sel, why)); if (!out.size) out.add(ALL); return out; }
    if (r.sel.startsWith('@')) { why.push(`${r.sel.split(/\s/)[0]} → toutes`); return new Set([ALL]); }
    return pagesOfSelector(r.sel, why);
  }

  for (const path of names) {
    const why = [], g = new Set(), put = (xs, w) => { add(g, xs); if (w) why.push(w); };
    if (path === 'scripts/check-layout.mjs') {
      // pages ajoutées ou changées dans PAGES, fausses données d'une page : ces pages ; le contrôle lui-même (CHECK, boucle) : toutes
      const { del, ins } = hunks(root, base, path, head), nl = newText(root, path, head).split('\n'), ol = oldText(root, base, path).split('\n');
      const look = (lines, n) => {
        if (isCommentLine(lines[n - 1] || '')) return;
        const d = declAt(jsDecls(lines), n), nm = d?.names[0];
        if (nm === 'PAGES') { const ks = [...(lines[n - 1] || '').matchAll(/(?:^|[{,\s])'?([a-z][\w-]*)'?\s*:\s*[[']/g)].map(m => m[1]); if (/wrapped/.test(lines[n - 1])) ks.push('wrapped');
          if (known) for (let k = ks.length - 1; k >= 0; k--) if (!known.includes(ks[k]) && ks[k] !== 'wrapped') ks.splice(k, 1);
          return ks.length ? put(ks.map(groupOf), `PAGES : ${ks.join(', ')}`) : put([ALL], `PAGES, ligne ${n} sans clé lisible → toutes`); }
        const T = { fakeWrapped: 'wrapped', WR_WAIT: 'wrapped', WR_NONE: 'wrapped', fakeRaids: 'raids', fakeRaidsBase: 'raids', fakeMeRaids: 'raids', RD_OPEN: 'raids', rdWait: 'raids', RD_WAIT: 'raids', dpWait: 'dps', fakeCodex: 'codex', SYNC_LUA: 'join', WRAPPED_PAGES: 'wrapped-land', WRDIR: 'wrapped-land', fakeWrappedAgg: 'wrapped-land' };
        if (T[nm]) return put([T[nm]], `${nm} → ${T[nm]}`);
        // fausse API : la route touchée dit la page
        if (nm === 'api') { const l = lines[n - 1] || '', r = /codex/i.test(l) ? 'codex' : /raids/i.test(l) ? 'raids' : /wrapped/i.test(l) ? 'wrapped' : /refresh/.test(l) ? 'char' : null; if (r) return put([r], `API locale (${r}) → ${r}`); }
        put([ALL], `outil : ${nm || 'ligne ' + n} → toutes`);
      };
      for (const n of ins) look(nl, n);
      for (const n of del) look(ol, n);
    }
    else if (/^scripts\/check-layout-/.test(path)) why.push('outillage du contrôle : aucune page');
    else if (path === 'scripts/wrapped-pages.mjs' || path.startsWith('site/wrapped/')) put(['wrapped-land'], 'pages /wrapped/ statiques → wrapped-land');
    else if (path === 'scripts/noel-pages.mjs') put(['noel'], 'pages Noël statiques → noel');
    else if (!path.startsWith('site/')) { /* hors du site : aucune page */ }
    else if (path.startsWith('site/data/i18n/') && !/\/(en|fr)\.json$/.test(path)) why.push('langue jamais affichée par le contrôle (FR et EN seulement)');
    else if (path === 'site/app.js') {
      const { del, ins } = hunks(root, base, path, head);
      const oldL = oldText(root, base, path).split('\n'); if (del.length) jsOld ??= jsModel(oldL);
      const look = (model, lines, n) => {
        if (isCommentLine(lines[n - 1] || '')) return;
        const d = declAt(model.ds, n); if (!d) return put([ALL], `ligne ${n} : avant toute déclaration`);
        if (d.kind === 'i18n') {
          const keys = [...(lines[n - 1] || '').matchAll(/(?:^|[{,\s])(?:'([^']+)'|"([^"]+)"|([\w$][\w$.]*))\s*:\s*\[/g)].map(m => m[1] || m[2] || m[3]);
          if (!keys.length) return put([ALL], `textes, ligne ${n} sans clé lisible → toutes`);
          for (const k of keys) { const p = jsNew.pagesOfLiteral(new RegExp(`['"\`]${esc(k)}['"\`]`)); put(p || [ALL], p ? `texte ${k} → ${[...p].join(', ')}` : `texte ${k} : clé jamais écrite en toutes lettres → toutes`); }
          return;
        }
        const pg = (model === jsNew ? jsNew : model).pagesOf(d, why);
        // une déclaration retirée de l'ancien fichier : ses usages dans le nouveau (s'il en reste) comptent aussi
        put(pg, `${d.kind === 'stmt' ? 'instruction de premier niveau (ligne ' + d.start + ')' : d.names[0]} → ${[...pg].join(', ')}`);
      };
      for (const n of ins) look(jsNew, NEW.js, n);
      for (const n of del) look(jsOld, oldL, n);
    } else if (path === 'site/style.css') {
      const { del, ins } = hunks(root, base, path, head);
      const oldRules = cssRules(oldText(root, base, path));
      const ms = rs => { const m = new Map(); for (const r of rs) m.set(ruleKey(r), (m.get(ruleKey(r)) || 0) + 1); return m; };
      const mOld = ms(oldRules), mNew = ms(cssNew);
      // règles posées sur une ligne modifiée (une ligne peut porter plusieurs règles) ; ne comptent que celles qui changent vraiment
      const onLines = (rules, set) => rules.filter(r => { const n = r.line; return set.has(n); });
      const insS = new Set(ins), delS = new Set(del);
      const touchedNew = onLines(cssNew, insS), touchedOld = onLines(oldRules, delS);
      // une règle sur plusieurs lignes : sa ligne de départ n'est pas forcément dans le diff ; on prend aussi celles qui couvrent une ligne modifiée
      const cover = (rules, set, src) => { const lines = src.split('\n'); const out = []; for (let k = 0; k < rules.length; k++) { const a = rules[k].line, b = k + 1 < rules.length ? rules[k + 1].line : lines.length; for (const n of set) if (n > a && n < b && !isCommentLine(lines[n - 1] || '')) { out.push(rules[k]); break; } } return out; };
      const candNew = [...new Set([...touchedNew, ...cover(cssNew, insS, NEW.css)])], candOld = [...new Set([...touchedOld, ...cover(oldRules, delS, oldText(root, base, path))])];
      let changed = [...candNew.filter(r => !mOld.has(ruleKey(r))), ...candOld.filter(r => !mNew.has(ruleKey(r)))];
      if (!changed.length) changed = [...candNew, ...candOld];   // règles déplacées (ordre de la cascade) : on les contrôle aussi
      const seen = new Set();
      for (const r of changed) { const k = r.ctx + '|' + r.sel; if (seen.has(k)) continue; seen.add(k); const p = pagesOfRule(r, cssNew, why); put(p, `${r.ctx ? r.ctx + ' › ' : ''}${r.sel.slice(0, 70)} → ${[...p].join(', ')}`); }
    } else if (path === 'site/index.html') {
      const { del, ins } = hunks(root, base, path, head);
      const oldL = oldText(root, base, path).split('\n'), norm = s => s.replace(/\?v=[0-9a-f]+/g, '?v=');
      const a = del.map(n => norm(oldL[n - 1] || '')).sort().join('\n'), b = ins.map(n => norm(NEW.html[n - 1] || '')).sort().join('\n');
      if (a === b) why.push('seuls les « ?v=… » changent');
      else { for (const n of ins) put(viewPages(htmlViewAt(NEW.html, n)), null); for (const n of del) put(viewPages(htmlViewAt(oldL, n)), null); why.push(`vues : ${[...g].join(', ')}`); }
    } else if (path === 'site/404.html') put(['notfound'], '404.html');
    else if (path === 'site/sw.js' || /^site\/(robots\.txt|sitemap\.xml|manifest\.webmanifest)$/.test(path)) why.push('sans effet sur la mise en page');
    else if (path === 'site/share.js') { const p = jsNew.pagesOfLiteral(/DropShare/) || new Set([ALL]); put(p, `DropShare → ${[...p].join(', ')}`); }
    else {   // données, images, polices, i18n… : là où leur nom est écrit
      const b = basename(path), re = new RegExp('(?<![\\w-])' + esc(b) + '(?![\\w-])'), out = new Set(); let hit = false;
      const js = jsNew.pagesOfLiteral(re); if (js) { hit = true; add(out, js); }
      NEW.html.forEach((l, i) => { if (re.test(l)) { hit = true; add(out, viewPages(htmlViewAt(NEW.html, i + 1))); } });
      for (const r of cssNew) if (re.test(r.body)) { hit = true; add(out, pagesOfSelector(r.sel, why)); }
      put(hit ? out : [ALL], hit ? `${b} → ${[...out].join(', ')}` : `${b} : nom introuvable dans le site → toutes`);
    }
    add(groups, g);
    files.push({ path, groups: g, why });
  }
  return { base, groups, files };
}

// pages à contrôler parmi toutes celles de PAGES
export const pagesFor = (allPages, groups) => groups.has(ALL) ? allPages : allPages.filter(p => groups.has(groupOf(p)));
