// 15/12 (user, admin, page Raids : « Vexillum EU first kill of… » sans lien) : chaque mention d'une guilde sur la page Raids (et le bloc
// Raids de l'accueil) mène à sa page guilde, section #raids ; admins d'abord (texte seul pour les visiteurs, comme avant)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const raids = app.slice(app.indexOf('const Raids = (() => {'), app.indexOf('const RGuild = (() => {'));

test('inventaire : aucun nom de guilde affiché en texte brut sur la page Raids (hors attribut title)', () => {
  // toute interpolation ${esc(… guild …)} hors title="…" est un nom de guilde sans lien
  const bare = [...raids.matchAll(/(title="|)\$\{esc\(([^)]*guild[^)]*)\)\}/gi)].filter(m => !m[1]).map(m => m[2]);
  assert.deepEqual(bare, [], 'nom de guilde sans RGuild.link : ' + bare.join(' | '));
  const viaLink = (raids.match(/RGuild\.link\(/g) || []).length;
  assert.ok(viaLink >= 11, `mentions reliées : ${viaLink}`);   // classement (liste, podium, suite), first kills (cellules, Latest first kills),
  // dernier kill par raid, firsts par boss, flux des kills, encadré du streamer, ma guilde, pied du bloc de l'accueil
  for (const k of ["e.guild ? RGuild.link(e.guild, e.reg || state.region) : esc(e.char || '')", "RGuild.link(f.guild, f.reg || state.region)",
    "<div><p><b>${RGuild.link(f.guild || '', f.reg)}</b>${rbRegChip(f.reg)}", "RGuild.link(main.guild.name, main.guild.region || state.region)",
    "RGuild.link(p.guild.name, p.region || 'eu')"]) assert.ok(raids.includes(k), 'manque : ' + k);
});

test('lien : pour tous depuis le 15/12 (« Top validé push public »), page guilde #raids, jamais de lien vide', () => {
  const html = new Function('Bnet', 'DEMO', 'state', 'esc', 'slug',
    app.slice(app.indexOf('  const link = (name, reg = state.region) =>'), app.indexOf('\n', app.indexOf('  const link = (name, reg = state.region) =>'))) + '\nreturn link;');
  const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), sl = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const admin = html({ admin: () => true }, '', { region: 'eu' }, e, sl), visitor = html({ admin: () => false }, '', { region: 'eu' }, e, sl);
  assert.equal(admin('Vexillum', 'eu'), '<a href="?p=guild&r=eu&g=vexillum#raids" data-rg="Vexillum" data-rgr="eu">Vexillum</a>');
  assert.equal(admin('Vexillum'), '<a href="?p=guild&r=eu&g=vexillum#raids" data-rg="Vexillum" data-rgr="eu">Vexillum</a>', 'région absente : celle de la page');
  assert.equal(visitor('Vexillum', 'eu'), admin('Vexillum', 'eu'), 'visiteurs : le même lien'); assert.equal(admin('', 'eu'), '');
});
