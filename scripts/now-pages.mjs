// /now/ (16/12, user via CHEF : « Do it ») : l'actualité des raids en texte HTML statique, pour Gemini (Android Auto) et les moteurs.
//   dropamine.app/now/     anglais
//   dropamine.app/now/fr/  français
// Écrite à chaque relevé avec les guides (writeGuides, scripts/guides-pages.mjs), comme la page Noël : dans le plan du site, jamais
// versionnée, hors du menu. Aucun JavaScript n'est nécessaire pour lire le contenu (en-tête et pied du site autour).
// Phrases courtes, faites pour être lues à voix haute :
//   1) les 5 derniers premiers kills de région (boss, guilde, région, il y a X h) ;
//   2) la course de chaque raid à plusieurs boss (Barrow Deeps, Sommet d'Hyjal) : meilleure guilde EU et US, N boss sur M ;
//   3) la spé en tête au DPS sur Hyjal (moyenne du top 100, EU et US à poids égal), seulement s'il y a de vraies lignes ;
//   4) « Data from HH:MM UTC ».
// Pas de nom de joueur, aucun cadeau, rien d'admin : les guildes sont déjà publiques sur la page Raids.
// Données : /hs/raids?r=eu|us et /hs/dps?zone=hyjal au moment du relevé. Une source vide ou en panne : sa section est omise.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { gdPage, SITE } from './guides-pages.mjs';

export const API = 'https://api.dropamine.app';
export const NOW_PATH = { en: '/now/', fr: '/now/fr/' };
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nm = (o, lang) => (o && typeof o === 'object' ? o[lang] || o.en : o) || '';
const num = (n, lang) => Math.round(n).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US');

export const NOW_TXT = {
  en: { title: 'Dropamine now — WoW Forever raid news', h1: 'WoW Forever raid news', other: 'En français', raids: 'Raid race',
    firsts: 'Latest first kills', race: 'The race', dps: 'Top DPS', none: 'No raid news right now. Check back soon.',
    reg: { eu: 'Europe', us: 'the US' },
    first: (f, ago) => `${f.guild} got the first ${f.boss} kill in ${f.reg}, ${ago}.`,
    lead: (reg, g, n, t) => n >= t ? `In ${reg}, ${g} cleared all ${t} bosses first.` : `In ${reg}, ${g} leads with ${n} of ${t} bosses.`,
    noLead: reg => `In ${reg}, no guild has a kill yet.`,
    top: (raid, spec, v) => `The top DPS spec on ${raid} is ${spec}, at ${v} damage per second on average in the top 100.`,
    spec: (s, c) => `${s} ${c}`,
    at: hm => `Data from ${hm} UTC.`,
    ago: (s) => s < 3600 ? (s < 120 ? 'just now' : `${Math.floor(s / 60)} minutes ago`) : s < 7200 ? '1 hour ago' : s < 172800 ? `${Math.floor(s / 3600)} hours ago` : `${Math.floor(s / 86400)} days ago` },
  fr: { title: 'Dropamine now — l’actualité des raids de WoW Forever', h1: 'L’actualité des raids de WoW Forever', other: 'In English', raids: 'Course aux raids',
    firsts: 'Derniers premiers kills', race: 'La course', dps: 'Meilleur DPS', none: 'Pas d’actualité des raids pour l’instant. Repasse bientôt.',
    reg: { eu: 'Europe', us: 'Amérique du Nord' },
    first: (f, ago) => `${f.guild} a fait le premier kill de ${f.boss} en ${f.reg}, ${ago}.`,
    lead: (reg, g, n, t) => n >= t ? `En ${reg}, ${g} a tué les ${t} boss en premier.` : `En ${reg}, ${g} mène avec ${n} boss sur ${t}.`,
    noLead: reg => `En ${reg}, aucune guilde n’a encore de kill.`,
    top: (raid, spec, v) => `La meilleure spé DPS du ${raid} est ${spec}, avec ${v} dégâts par seconde en moyenne dans le top 100.`,
    spec: (s, c) => `${c} ${s.toLowerCase()}`,
    at: hm => `Données de ${hm} UTC.`,
    ago: (s) => s < 3600 ? (s < 120 ? 'à l’instant' : `il y a ${Math.floor(s / 60)} minutes`) : s < 7200 ? 'il y a 1 heure' : s < 172800 ? `il y a ${Math.floor(s / 3600)} heures` : `il y a ${Math.floor(s / 86400)} jours` },
};
// « en Europe », « en Amérique du Nord » : préposition déjà dans les phrases ; en anglais « in Europe », « in the US »

// noms de classes et de spés en français : ceux du site (CLASS et DPS_SPEC de site/app.js, une seule source) ; à défaut, l'anglais
export function nowNames(app = '') {
  const pick = re => { try { const m = re.exec(app); return m ? new Function(`return (${m[1]})`)() : {}; } catch { return {}; } };
  const cls = pick(/^const CLASS = (\{[\s\S]*?\});/m), spec = pick(/^const DPS_SPEC = (\{[\s\S]*?\});/m);
  const clsFr = {}; for (const v of Object.values(cls)) if (Array.isArray(v)) clsFr[v[0]] = v[1];
  return { cls: c => clsFr[c] || c, spec: (s, lang) => { const v = spec[String(s).toLowerCase()]; return v ? v[lang === 'fr' ? 1 : 0] : String(s).replace(/([a-z])([A-Z])/g, '$1 $2'); } };
}

// état de la page à partir des réponses de l'API (null ou mal formées : section omise)
export function nowState(eu, us, dps) {
  const R = { eu: eu && Array.isArray(eu.raids) ? eu : null, us: us && Array.isArray(us.raids) ? us : null };
  const base = R.eu?.raids?.length ? R.eu : R.us;
  const raids = (base?.raids || []).filter(r => r && r.id !== 'other' && Array.isArray(r.bosses) && r.bosses.length).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const boss = new Map(raids.flatMap(r => r.bosses.map(b => [b.e, b])));
  // 1) premiers kills de région, les plus récents d'abord
  const firsts = ['eu', 'us'].flatMap(reg => (Array.isArray(R[reg]?.firsts) ? R[reg].firsts : []).map(f => ({ ...f, reg })))
    .filter(f => boss.has(f.e) && Number.isFinite(f.t) && f.guild).sort((a, b) => b.t - a.t).slice(0, 5)
    .map(f => ({ boss: boss.get(f.e).name, guild: String(f.guild), reg: f.reg, t: f.t }));
  // 2) course des raids à plusieurs boss : la guilde avec le plus de boss du raid, à égalité celle qui y est arrivée la première
  const race = raids.filter(r => r.bosses.length > 1).map(r => {
    const ids = new Set(r.bosses.map(b => b.e)), lead = {};
    for (const reg of ['eu', 'us']) {
      if (!R[reg]) continue;
      const best = (Array.isArray(R[reg].guilds) ? R[reg].guilds : []).filter(g => g && g.guild)
        .map(g => ({ guild: String(g.guild), n: (Array.isArray(g.killed) ? g.killed : []).filter(e => ids.has(e)).length, last: g.last || Infinity }))
        .sort((a, b) => b.n - a.n || a.last - b.last)[0];
      lead[reg] = best && best.n > 0 ? { guild: best.guild, n: best.n } : null;
    }
    return { id: r.id, name: r.name, total: r.bosses.length, lead };
  }).filter(r => 'eu' in r.lead || 'us' in r.lead);
  // 3) spé en tête au DPS : vraies lignes « dps » seulement (pas d'échantillon trop petit), chaque région compte pareil
  let top = null;
  if (dps && Array.isArray(dps.rows)) {
    const by = new Map();
    for (const x of dps.rows) {
      if (!x || x.role !== 'dps' || x.low || !(x.avg > 0) || !(x.n > 0) || !x.class || !x.spec) continue;
      const k = x.class + '/' + x.spec, o = by.get(k) || { cls: x.class, spec: x.spec, s: 0, c: 0 }; o.s += x.avg; o.c++; by.set(k, o);
    }
    const best = [...by.values()].map(o => ({ cls: o.cls, spec: o.spec, avg: o.s / o.c })).sort((a, b) => b.avg - a.avg)[0];
    const raid = raids.find(r => r.id === (dps.raid || 'hyjal'));
    if (best && raid) top = { ...best, raid: raid.name };
  }
  // heure des données : la plus récente des réponses lues
  const ts = [R.eu?.at, R.us?.at].filter(Number.isFinite);
  const dAt = Date.parse(dps?.at || ''); if (top && Number.isFinite(dAt)) ts.push(Math.floor(dAt / 1000));
  return { firsts, race, top, at: ts.length ? Math.max(...ts) : null };
}

const hm = s => new Date(s * 1000).toISOString().slice(11, 16);
// phrases de la page, dans l'ordre (la première sert aussi de description)
export function nowLines(st, lang, app = '', now = Date.now()) {
  const T = NOW_TXT[lang], N = nowNames(app), ref = st.at || Math.floor(now / 1000);
  const firsts = st.firsts.map(f => T.first({ guild: f.guild, boss: nm(f.boss, lang), reg: T.reg[f.reg] }, T.ago(Math.max(0, ref - f.t))));
  const race = st.race.map(r => ({ name: nm(r.name, lang), lines: ['eu', 'us'].filter(reg => reg in r.lead)
    .map(reg => (r.lead[reg] ? T.lead(T.reg[reg], r.lead[reg].guild, r.lead[reg].n, r.total) : T.noLead(T.reg[reg]))) }));
  const top = st.top ? T.top(nm(st.top.raid, lang), T.spec(N.spec(st.top.spec, lang), lang === 'fr' ? N.cls(st.top.cls) : st.top.cls), num(st.top.avg, lang)) : null;
  return { firsts, race, top, at: T.at(hm(ref)) };
}

export function nowPage(lang, st, app = '', now = Date.now()) {
  const T = NOW_TXT[lang], L = nowLines(st, lang, app, now), alt = NOW_PATH[lang === 'fr' ? 'en' : 'fr'];
  const firstLine = L.firsts[0] || L.race[0]?.lines[0] || L.top || T.none;
  const sec = (h, ps) => `<section class="nw-s"><h2>${esc(h)}</h2>\n${ps.map(p => `<p>${esc(p)}</p>`).join('\n')}\n</section>`;
  const parts = [];
  if (L.firsts.length) parts.push(sec(T.firsts, L.firsts));
  for (const r of L.race) if (r.lines.length) parts.push(sec(`${T.race} · ${r.name}`, r.lines));
  if (L.top) parts.push(sec(T.dps, [L.top]));
  if (!parts.length) parts.push(`<p>${esc(T.none)}</p>`);
  const raidsHref = lang === 'fr' ? '/?p=raids&lang=fr' : '/?p=raids';
  const body = `<nav class="gd-crumbs" aria-label="${lang === 'fr' ? 'Fil d’Ariane' : 'Breadcrumb'}"><a href="${raidsHref}">${esc(T.raids)}</a><a class="gd-lang" href="${alt}" hreflang="${lang === 'fr' ? 'en' : 'fr'}">${esc(T.other)}</a></nav>
<article class="gd-art nw">
<h1>${esc(T.h1)}</h1>
${parts.join('\n')}
<p class="gd-meta nw-at">${esc(L.at)}</p>
</article>`;
  return gdPage({ lang, path: NOW_PATH[lang], alt, title: T.title, desc: firstLine, body, json: [] });
}

const getJ = (fetchFn, u) => fetchFn(u, { signal: AbortSignal.timeout(20e3) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
// relevé : lit l'API, écrit les deux pages, rend les adresses du plan du site
export async function writeNow(root, { fetchFn = fetch, now = Date.now() } = {}) {
  const [eu, us, dps] = await Promise.all([getJ(fetchFn, `${API}/hs/raids?r=eu`), getJ(fetchFn, `${API}/hs/raids?r=us`), getJ(fetchFn, `${API}/hs/dps?zone=hyjal`)]);
  let app = ''; try { app = readFileSync(join(root, 'site/app.js'), 'utf8'); } catch { /* noms anglais */ }
  const st = nowState(eu, us, dps), day = new Date(now).toISOString().slice(0, 10);
  for (const lang of ['en', 'fr']) { const f = join(root, 'site', NOW_PATH[lang], 'index.html'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, nowPage(lang, st, app, now)); }
  return ['en', 'fr'].map(lang => ({ loc: SITE + NOW_PATH[lang], lastmod: day }));
}
