'use strict';
// The all-time leaderboard, kept in one small file on the PC that runs the server.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MOST = 2000; // entries kept; the lowest go first
const SAVE_MS = 10000;
// Only a fingerprint of a player's private code is stored, so the file can't be used to pose as them.
const keyFor = (code) => crypto.createHash('sha256').update(String(code)).digest('hex').slice(0, 32);
const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

function createScores(file) {
  let entries = new Map(), timer = null, changed = false;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(data.players)) throw new Error('not a score list');
    for (const p of data.players) if (p && typeof p.key === 'string') entries.set(p.key, { key: p.key, name: String(p.name).slice(0, 16), best: whole(p.best), total: whole(p.total), kills: whole(p.kills) });
  } catch (err) {
    if (err.code !== 'ENOENT') { // damaged: keep it for a look, and start afresh
      const aside = `${file}.damaged-${Date.now()}`;
      try { fs.renameSync(file, aside); } catch { /* nothing more to do */ }
      console.warn(`Tank Frontier scores could not be read (${err.message}). The old file is now ${path.basename(aside)}.`);
    }
  }
  const ranked = () => [...entries.values()].sort((a, b) => b.best - a.best || b.total - a.total);
  function save() {
    clearTimeout(timer); timer = null;
    if (!changed) return;
    changed = false;
    if (entries.size > MOST) entries = new Map(ranked().slice(0, MOST).map((e) => [e.key, e]));
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.new`, JSON.stringify({ players: [...entries.values()] }, null, 1));
      fs.renameSync(`${file}.new`, file); // swapped in whole, so a crash can't leave half a file
    } catch (err) { changed = true; console.warn(`Tank Frontier scores could not be saved: ${err.message}`); }
  }
  function update(key, name, change) {
    let e = entries.get(key);
    if (!e) entries.set(key, e = { key, name, best: 0, total: 0, kills: 0 });
    e.name = name;
    change(e);
    changed = true;
    if (!timer) { timer = setTimeout(save, SAVE_MS); timer.unref(); }
  }
  return {
    save,
    points: (key, name, points, match) => update(key, name, (e) => { e.total += points; e.best = Math.max(e.best, match); }),
    kill: (key, name) => update(key, name, (e) => { e.kills++; }),
    top: (n = 20) => ranked().slice(0, n).map((e) => ({ name: e.name, best: Math.round(e.best), total: Math.round(e.total), kills: e.kills })),
  };
}
module.exports = { createScores, keyFor };
