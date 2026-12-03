import { DatabaseSync } from 'node:sqlite';
import { appendFileSync } from 'node:fs';
const OUT = process.env.SQL_CAPTURE, seen = new Set();
const note = sql => { if (typeof sql !== 'string' || seen.has(sql)) return; seen.add(sql); try { appendFileSync(OUT, JSON.stringify(sql) + '\n'); } catch {} };
const p = DatabaseSync.prototype.prepare; DatabaseSync.prototype.prepare = function (sql, ...a) { note(sql); return p.call(this, sql, ...a); };
const e = DatabaseSync.prototype.exec; DatabaseSync.prototype.exec = function (sql, ...a) { note(sql); return e.call(this, sql, ...a); };
