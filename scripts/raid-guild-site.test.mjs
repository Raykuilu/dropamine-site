// Page guilde de la course et encadré « En live » côté site (09/12, admins seulement jusqu'à validation)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(site, 'app.js'), 'utf8'), html = readFileSync(join(site, 'index.html'), 'utf8'), css = readFileSync(join(site, 'style.css'), 'utf8');
const rg = app.slice(app.indexOf('const RGuild = (() => {'), app.indexOf('function renderRaids()'));
const lb = app.slice(app.indexOf('function liveBox('), app.indexOf('/* ---------- Page guilde de la course aux raids'));

test('vue rguild : déclarée, panneau, adresse ?p=rguild&r=…&g=<nom>, onglet Raids sélectionné', () => {
  assert.match(app, /VIEWS\.push\('rguild'\)/);
  assert.match(html, /<section class="view" id="rguild" aria-label="Raids"><div class="panel" id="rguild-panel"><\/div><\/section>/);
  assert.match(app, /rguild: '#rguild-panel'/);
  assert.match(app, /if \(state\.view === 'rguild' && state\.rg\) q\.set\('g', state\.rg\)/);
  assert.match(app, /state\.view === 'rguild' \? 'raids'/);
  assert.match(rg, /\/hs\/raids\/guild\?r=\$\{reg\}&g=\$\{encodeURIComponent\(g\)\}/);
});

// 15/12 (CHEF) : fusion guilde–raids ; ?p=rguild n'est plus une page : la section « Raids » de la page guilde des Hiscores (admins d'abord)
test('fusion : ?p=rguild → page guilde #raids ; section sous le bandeau, admins seulement ; liens de guilde vers la page guilde', () => {
  assert.match(rg, /    const g = state\.rg \|\| ''; if \(!g\) \{ go\(\{ view: 'raids' \}\); return; \} jump = true;[^\n]*go\(\{ view: 'guild', g: slug\(g\), rg: '' \}\); \}/);
  assert.match(app, /\$\{Bnet\.admin\?\.\(\) \? RGuild\.slot\(state\.region, g\.name\) : ''\}\n      <div class="gpv-nav">/);
  assert.match(rg, /href="\?p=guild&r=\$\{reg \|\| state\.region\}&g=\$\{encodeURIComponent\(slug\(name\)\)\}#raids"/);
  assert.match(rg, /return \{ render, link, slug, slot \};/);
  assert.ok(!rg.includes('function page(j)'), 'plus de page à part');
  // visiteurs : rien ne change (page Raids, noms sans lien), comme avant la fusion
  assert.match(rg, /if \(!Bnet\.admin\?\.\(\) && DEMO !== 'rg'\) \{ go\(\{ view: 'raids' \}\); return; \}\n    const g = state\.rg/);
  assert.match(rg, /el\.outerHTML = j\?\.guild \? section\(j\) : ''/, 'guilde sans kill : pas de section');
  assert.match(rg, /const link = \(name, reg = state\.region\) => !name \? '' : Bnet\.admin\?\.\(\) \|\| DEMO === 'rg' \?/);
  assert.equal(app.split('RGuild.link(g.guild').length - 1, 3, 'podium, suite du classement (page B), liste de l’ancienne page');
});

test('firsts World / EU / EU Normal : badge realm seulement si le royaume est connu', () => {
  assert.match(rg, /f === 'world' \? `<span class="rg-b gold">\$\{t\('rgFW'\)\}<\/span>`/);
  assert.match(rg, /: j\.guild\.realmName \? `<span class="rg-b">\$\{t\('rgFR', \{ r: esc\(j\.guild\.realmName\) \}\)\}<\/span>` : ''/);
});

test('encadré « En live » : jamais d\'iframe, liens vers twitch.tv, tri par spectateurs, « + N » au-delà de 4, carte gardée sans vignette', () => {
  assert.doesNotMatch(lb, /<iframe/);
  assert.match(lb, /https:\/\/www\.twitch\.tv\/\$\{encodeURIComponent\(s\.login\)\}/);
  assert.match(lb, /target="_blank" rel="noopener"/);
  assert.match(lb, /\.sort\(\(a, b\) => \(b\.viewers \|\| 0\) - \(a\.viewers \|\| 0\)\)/);
  assert.match(lb, /max = 4/); assert.match(lb, /lxMore/);
  assert.match(app, /const liveThumb = s => \(s\.thumb && !\/404_preview\/\.test\(s\.thumb\)/);
  assert.match(lb, /onerror="this\.remove\(\);this\.parentNode\.classList\.add\('none'\)"/);
});

test('encadré : en haut de la page guilde (tableau live de /hs/raids/guild) et sur la fiche (live de /hs/char, admins)', () => {
  assert.match(rg, /\$\{liveBox\(Array\.isArray\(j\.live\) \? j\.live\.map\(s => \(\{ \.\.\.s, live: true \}\)\) : j\.streamers\)\}<div class="rg-grid">/);
  assert.match(app, /const live = p\.live\?\.login && \(Bnet\.admin\?\.\(\) \|\| DEMO === 'rg'\) \? liveBox\(\[\{ \.\.\.p\.live, live: true, char: null, role: null \}\], \{ kick: 'lxNow' \}\) : '';/);
  assert.match(app, /return `\$\{picker\}\$\{head\}\$\{live\}\$\{secNav\(p\)\}/);
  assert.match(css, /\.lv-main\{display:grid;grid-template-columns:minmax\(0,340px\) minmax\(0,1fr\)/);
});
