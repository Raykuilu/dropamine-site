// Accueil allégé (01/12, « on veut un site rapide ») : home.json ne porte plus des dizaines de milliers de joueurs.
// La mise à jour calcule ici, sur tous les joueurs de l'accueil, ce qui dépend de tous (défi commun, effectifs, rangs des
// inscrits, guildes qui montent, compétence de la semaine) et retient seulement les joueurs que l'accueil peut afficher
// (podiums, frise, champions passés, fil, trouvailles). Le calcul de la semaine est le bloc <week> de site/app.js, évalué
// tel quel (comme scripts/week.test.mjs) : pas de copie, le site et la mise à jour donnent les mêmes résultats.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// le bloc <week>, et le gain sur 7 jours des guildes qui montent (gain7, histDiff), tels que le site les calcule ;
// lus au premier appel seulement (le serveur importe build.mjs sans avoir besoin de site/app.js)
let SITE = null;
export function siteWeek() {
  if (SITE) return SITE;
  const APP = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const fnSrc = name => { const a = APP.indexOf(`function ${name}(`); let d = 0, i = APP.indexOf('{', a); for (; i < APP.length; i++) { if (APP[i] === '{') d++; else if (APP[i] === '}' && !--d) break; } return APP.slice(a, i + 1); };
  const WEEK = vm.runInNewContext(APP.slice(APP.indexOf('// <week>'), APP.indexOf('// </week>')) + '\nWEEK');
  const { gain7 } = vm.runInNewContext(`${fnSrc('histDiff')}\n${fnSrc('gain7')}\n({ gain7 })`);
  return SITE = { WEEK, gain7 };
}

export const HOME_RS = [0, 1, 2, 3, 15];             // 0 : tous les types (aucun choix)
export const FEED_KEEP = 40, LOOTS_KEEP = 10, TOP_KEEP = 3;
const keyOf = p => p.key || `${p.region || 'eu'}/${p.slug}`;
// même filtre que inRegion() du site
export const inCombo = (region, rs) => p => (p.region || 'eu') === region && (!rs || !p.rulesetId || p.rulesetId === rs);

// portrait de l'armurerie sans ce qui se répète : « forever-eu/character/6940/168/4775336 » (le site remet le reste, wkPast)
const AV = /^https:\/\/render\.worldofwarcraft\.com\/([\w-]+)\/character\/([\d/]+)-avatar\.jpg$/;
export const shortAvatar = u => { const m = AV.exec(u || ''); return m ? `${m[1]}/${m[2]}` : u || ''; };

// événements du fil (liveFeed du site, sans le texte) : gains d'un jour sur l'autre et trouvailles des 7 derniers jours
function feedEvents(players, now) {
  const out = [], today = new Date(now).setHours(0, 0, 0, 0), week = 7 * 864e5;
  for (const p of players) {
    const h = p.history || [];
    for (let i = h.length - 1; i > 0 && today - new Date(h[i].d) <= week; i--) {
      const a = h[i - 1], b = h[i]; if (!a.s || !b.s || new Date(b.d) - new Date(a.d) > 1.5 * 864e5) continue;
      for (const k of Object.keys(b.s)) if (k[0] !== 'w' && a.s[k] != null && b.s[k] > a.s[k]) out.push({ at: new Date(b.d).getTime(), p, gain: b.s[k] - a.s[k] });
    }
    for (const [, d] of p.loots || []) { const at = Date.parse(d); if (today - at <= week) out.push({ at, p, item: 1 }); }
  }
  return out.sort((a, b) => b.at - a.at || (b.item ? 1 : 0) - (a.item ? 1 : 0) || (b.gain || 0) - (a.gain || 0));
}

// players : les joueurs que l'accueil aurait reçus (avec leur historique) ; renvoie les clés à garder et les agrégats
export function homeAgg(players, { now = Date.now() } = {}) {
  const { WEEK, gain7 } = siteWeek();
  const keep = new Set(), week = {}, rising = {};
  // semaines passées (frise « Progrès relevés ») : le top 3 de chaque jour, sans envoyer l'historique de ces joueurs (+62 Ko, contre +15).
  // week.who : [clé, prénom, nom, classe, portrait abrégé] ; week[combo].days : { jour: [[rang dans who, gain, niveau ce jour-là, durée si > 1]] }
  const who = [], whoAt = new Map();
  const whoIdx = p => { const k = keyOf(p); if (!whoAt.has(k)) { whoAt.set(k, who.length); who.push([k, p.name ?? '', p.surname ?? '', p.classId ?? 0, shortAvatar(p.avatar)]); } return whoAt.get(k); };
  const dayTop = d => d.top.slice(0, TOP_KEEP).map(r => [whoIdx(r.p), r.v, r.p.history.find(x => x.d === d.d)?.s?.l ?? r.p.level, ...(r.g.span > 1 ? [r.g.span] : [])]);
  const regions = [...new Set(players.map(p => p.region || 'eu'))];
  const add = r => { if (r?.p) keep.add(keyOf(r.p)); };
  for (const region of regions) for (const rs of HOME_RS) {
    const combo = `${region}|${rs}`, all = players.filter(inCombo(region, rs)), wp = all.filter(p => p.history?.length);
    // 1) la semaine (renderWeekNow) : podiums et frise (top 3), champions passés (premiers), et ce qui dépend de tous
    const last = wp.reduce((d, p) => { const x = p.history[p.history.length - 1].d; return x > d ? x : d; }, '');
    if (last) {
      const m = WEEK.monday(last), b = WEEK.board(wp, m, last), past = WEEK.past(wp, m);
      b.skiller.forEach(x => x.slice(0, TOP_KEEP).forEach(add));
      for (const x of [b.hunter, b.skillTop, b.fighter]) x.slice(0, TOP_KEEP).forEach(add);
      b.days.forEach(d => d.top.slice(0, TOP_KEEP).forEach(add));
      for (const w of past) { w.skiller.forEach(x => add(x[0])); add(w.hunter[0]); add(w.skillTop[0]); add(w.fighter[0]); }
      // rang des inscrits (« toi cette semaine ») et défi de leur guilde
      const pos = {}, guilds = {};
      for (const r of b.rows) {
        if (r.p.preview) continue;
        const br = WEEK.bracketOf(r.p.level), hunt = WEEK.maxed(r.p);
        pos[keyOf(r.p)] = hunt ? b.hunter.findIndex(x => x.p === r.p) + 1 : br >= 0 ? b.skiller[br].findIndex(x => x.p === r.p) + 1 : 0;
        if (r.p.guild?.slug) { const gk = `${r.p.region || 'eu'}/${r.p.guild.slug}`; if (!guilds[gk]) guilds[gk] = WEEK.guild(wp, m, gk); }
      }
      week[combo] = { m, last, skill: b.skill, pastSkills: Object.fromEntries(past.map(w => [w.m, w.skill])),
        common: b.common, lastCommon: b.lastCommon, goal: b.goal, active: b.active, helpers: b.helpers, hunters: b.hunters,
        days: Object.fromEntries(past.flatMap(w => w.days).filter(d => d.top.length).map(d => [d.d, dayTop(d)])),
        commonToday: b.commonToday, n: b.skiller.map(x => x.length), pos, guilds };
    }
    // 2) le fil, les trouvailles et les guildes qui montent (renderLive)
    feedEvents(all, now).slice(0, FEED_KEEP).forEach(add);
    all.flatMap(p => (p.loots || []).map(([, d]) => ({ p, at: Date.parse(d) }))).sort((a, b) => b.at - a.at).slice(0, LOOTS_KEEP).forEach(add);
    const gmap = new Map();
    for (const p of all) { if (!p.guild) continue; const g7 = gain7(p); if (!(g7 > 0)) continue;
      const g = gmap.get(p.guild.slug) || { g: { slug: p.guild.slug, name: p.guild.name }, n: 0, m: 0 }; g.n += g7; g.m++; gmap.set(p.guild.slug, g); }
    rising[combo] = [...gmap.values()].sort((a, b) => b.n - a.n).slice(0, 3);
  }
  if (who.length) week.who = who;
  return { keep, week, rising };
}
