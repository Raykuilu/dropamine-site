// P1 (11/12) : export allégé ndjson (server/export-format.mjs) : 1re ligne { v: 2, at, status }, une fiche par ligne, dernière { end: n }
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { EXPORT_V, EXPORT_HIST_DAYS, headerLine, endLine, playerLine, slimPlayer, cutHistory, parseNdjsonBuf } from './export-format.mjs';

const NOW = Date.parse('2026-12-11T06:05:00Z');
const day = n => new Date(NOW - n * 864e5).toISOString().slice(0, 10);
const P = i => ({ key: `eu/n${i}`, name: 'a\nb "c" ]}', total: 100 + i, gear: [[1, 2]], history: [{ d: day(40), t: 1 }, { d: day(29), t: 2 }, { d: day(0), t: 3 }] });
const file = (players, { end = players.length, head = { at: '2026-12-11T06:05:00.000Z', status: { read: 3 } } } = {}) =>
  Buffer.from([headerLine(head), ...players.map(p => playerLine(p, { now: NOW })), ...(end == null ? [] : [endLine(end)])].join('\n') + '\n', 'utf8');

test('ndjson : aller-retour (fiches, en-tête, statut), « \\n » dans les valeurs échappé, historique coupé à EXPORT_HIST_DAYS jours', () => {
  const players = Array.from({ length: 25 }, (_, i) => P(i));
  const r = parseNdjsonBuf(file(players));
  assert.equal(r.v, EXPORT_V); assert.equal(r.at, '2026-12-11T06:05:00.000Z'); assert.deepEqual(r.status, { read: 3 });
  assert.equal(r.players.length, 25);
  assert.equal(r.players[3].name, 'a\nb "c" ]}');
  assert.deepEqual(r.players[0].history.map(h => h.t), [2, 3]);   // 40 jours : retiré ; 29 et 0 : gardés (30 jours, bornes comprises)
  assert.equal(EXPORT_HIST_DAYS, 30);
  // l'objet d'origine n'est pas modifié
  const p = P(1); slimPlayer(p, { now: NOW }); assert.equal(p.history.length, 3);
});

test('ndjson : refusé s\'il est incomplet, d\'une autre version, ou s\'il reste des lignes après la fin', () => {
  const players = [P(1), P(2)];
  assert.throws(() => parseNdjsonBuf(file(players, { end: null })), /incomplet \(pas de ligne de fin/);
  assert.throws(() => parseNdjsonBuf(file(players, { end: 3 })), /2 fiches lues, 3 annoncées/);
  assert.throws(() => parseNdjsonBuf(Buffer.from('{"v":1,"at":"x"}\n{"end":0}\n')), /version 1/);
  assert.throws(() => parseNdjsonBuf(Buffer.from('{"at":"x","players":[]}')), /version absente/);
  assert.throws(() => parseNdjsonBuf(Buffer.from('')), /vide/);
  assert.throws(() => parseNdjsonBuf(Buffer.concat([file(players), Buffer.from('{"key":"eu/x"}\n')])), /après la ligne de fin/);
  assert.throws(() => parseNdjsonBuf(Buffer.from(headerLine({ at: 'x' }) + '\n{"key":\n{"end":1}\n')), /ligne 2 illisible/);
  // coupé en plein milieu (téléchargement interrompu) : la fin manque
  const whole = file(players); assert.throws(() => parseNdjsonBuf(whole.subarray(0, whole.length - 15)));
});

test('ndjson : « \\r\\n » et lignes vides tolérés ; jamais de chaîne plus longue qu\'une ligne', () => {
  const txt = [headerLine({ at: 'x' }), '', playerLine(P(1), { now: NOW }), '', endLine(1)].join('\r\n');
  assert.equal(parseNdjsonBuf(Buffer.from(txt)).players.length, 1);
  const players = Array.from({ length: 200 }, (_, i) => P(i)), b = file(players);
  const longest = Math.max(...b.toString('utf8').split('\n').map(l => Buffer.byteLength(l)));
  assert.equal(parseNdjsonBuf(b, { maxLine: longest }).players.length, 200);
  assert.throws(() => parseNdjsonBuf(b, { maxLine: longest - 1 }), RangeError);
});

test('ndjson : gzip en plusieurs membres (blocs écrits un à un par le serveur), lu d\'un trait', () => {
  const players = Array.from({ length: 50 }, (_, i) => P(i));
  const lines = [headerLine({ at: 'x' }), ...players.map(p => playerLine(p, { now: NOW })), endLine(50)].map(l => l + '\n');
  const gz = Buffer.concat([gzipSync(lines.slice(0, 10).join('')), gzipSync(lines.slice(10, 30).join('')), gzipSync(lines.slice(30).join(''))]);
  assert.equal(parseNdjsonBuf(gunzipSync(gz)).players.length, 50);
});

test('champs choisis : key toujours gardée, champs absents ignorés', () => {
  assert.deepEqual(slimPlayer({ key: 'eu/a', a: 1, b: 2, history: [] }, { fields: ['a', 'zz'], now: NOW }), { key: 'eu/a', a: 1 });
  assert.deepEqual(cutHistory(null), null);
  assert.deepEqual(cutHistory([{ d: day(2) }, { x: 1 }], { histDays: 7, now: NOW }), [{ d: day(2) }]);
});

test('module sans import (le build l\'importe depuis ../server/export-format.mjs, sans dépendance du serveur)', () => {
  const src = readFileSync(new URL('./export-format.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\bimport\(/);
});
