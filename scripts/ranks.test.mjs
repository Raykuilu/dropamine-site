// Rang officiel (validé par le user) : le seul rang affiché hors de la page Hiscores est celui du Score global (unique).
// Les classements par compétence (niveau total, armes, métiers, stats) restent sur la page Hiscores, quand on choisit une compétence.
// Ce test échoue si un rang de compétence réapparaît ailleurs (accueil, tableau de bord, fiche, Codex, image Hiscores).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(dir, 'app.js'), 'utf8'), share = readFileSync(join(dir, 'share.js'), 'utf8');

test('app.js : aucun rang du niveau total ni d\'une compétence hors de la page Hiscores', () => {
  const banned = [
    [/ranks\??\.total\??\.r\b/, 'rang du niveau total (ranks.total.r)'],
    [/\bR\.total\.r\b/, 'rang du niveau total (R.total.r)'],
    [/\bR\.(defense|quests|flights|kills|hk)\??\.r\b/, 'rang d\'une stat dans l\'en-tête de la fiche'],
    [/t\('tipPlace'/, 'rang dans l\'infobulle d\'une compétence'],
    [/t\('hTies(Min)?'/, '« X ex æquo au sommet »'],
    [/skill=total[^`'"]*&pg=1&per=10/, 'accueil classé au niveau total'],
    [/<span class="spl">/, 'colonne de rang des lignes Combat et Métiers'],
  ];
  for (const [re, what] of banned) assert.ok(!re.test(app), `réapparu : ${what}`);
});

test('accueil et Codex : classés au Score global', () => {
  assert.match(app, /skill=score\$\{state\.rs \? '&rs=' \+ state\.rs : ''\}&pg=1&per=10/);
  assert.match(app, /cxTopSub', \{ r: ord\(R\.score\.r\) \}/);
});

test('image Hiscores : plus de colonne RANK par compétence, le rang du Score global seulement', () => {
  assert.ok(!/rankText/.test(share), 'rang par compétence dans l\'image');
  assert.ok(!/L\.cols\[1\]/.test(share), 'en-tête RANK dans l\'image');
  assert.match(share, /B\.score\.rank/);
});
