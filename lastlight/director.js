'use strict';
// Paces each map: quiet, then signs of what is coming, then the horde. It eases off or presses harder with how the defenders are doing.
const { S, KINDS, clamp } = require('./public/shared');

function createDirector(g) {
  const D = { pressure: 1, alarms: [], left: 0, wave: -1 }, H = g.horde; let nextAt = 0, cueAt = 6, dirs = [], spawned = 0, relief = 0, called = [];
  const n = () => g.living().length, cap = () => Math.max(24, Math.round(g.level.most * S.crowd(n()))); D.cap = cap;
  const cue = (what, o = {}) => g.emit('cue', { what, ...o }); D.cue = cue;
  // Which zombies may come at this point of the map, and how likely each is.
  function pick() {
    const at = g.stage + Math.max(0, D.wave) * 0.34, k = g.level.special; if (g.rnd() > clamp(0.07 * k * (1 + 0.45 * at), 0, 0.34)) return 'runner';
    const have = (x) => H.list.filter((q) => q.kind === x).length, big = Math.max(1, Math.round((0.5 + n() / 5) * k)), l = [['climber', 3], ['riot', 2.5]]; if (at >= 0.3) l.push(['bloater', 2], ['spitter', 1.8]); if (at >= 0.9 && have('screamer') < 1 + (k > 1 ? 1 : 0)) l.push(['screamer', 1]); if (at >= 0.65 && have('hurler') < big) l.push(['hurler', 0.9]); if (at >= 1.2 && have('brute') < big) l.push(['brute', 0.9]);
    let s = g.rnd() * l.reduce((a, b) => a + b[1], 0); for (const [x, v] of l) if ((s -= v) < 0) return x; return 'runner';
  } D.pick = pick;
  const roads = () => (dirs.length ? dirs : g.holdout().roads), anyRoad = () => { const l = roads(); return l[Math.floor(g.rnd() * l.length)]; };
  function one(back = g.rnd() * 6, kind = pick()) { const s = g.holdout().spills, chance = g.phase === 'escape' || g.phase === 'boss' ? 0.4 : [0.12, 0.25, 0.38][Math.max(0, D.wave)] || 0.3; if (s.length && back < 7 && g.rnd() < chance && !['brute', 'hurler'].includes(kind)) H.fromSpill(kind, s[Math.floor(g.rnd() * s.length)]); else H.fromRoad(kind, anyRoad(), back); spawned++; }
  // The way in for each wave: one side first, then more, then all of them.
  D.startWave = (i) => { D.wave = i; const all = g.holdout().roads.slice(); for (let k = all.length - 1; k > 0; k--) { const j = Math.floor(g.rnd() * (k + 1)); [all[k], all[j]] = [all[j], all[k]]; } dirs = all.slice(0, Math.min(all.length, i + 1)); const total = Math.round(g.level.most * S.crowd(n()) * S.waves[i] * g.level.waves * S.stages[g.stage]); D.left = total; D.total = total; const first = Math.min(D.left, Math.round(cap() * 0.55)); for (let k = 0; k < first; k++) one(g.rnd() * 26); D.left -= first; nextAt = g.time + 6; if (i === 2 && g.stage > 0) one(4, g.stage > 1 ? 'brute' : 'hurler'); return dirs.map((r) => [r.x, r.z]); };
  D.endless = (share) => { dirs = []; D.share = share; }; D.calm = () => { D.share = 0; D.left = 0; D.wave = -1; dirs = []; };
  D.more = (q, many) => { called.push({ many, near: q }); }; // a screamer's call
  D.step = (dt) => {
    const t = g.time, l = g.living(); if (!l.length) return;
    // How hard things are going: health, ammunition and losses.
    const hp = l.reduce((a, h) => a + h.hp, 0) / l.length / S.health, lost = 1 - l.length / Math.max(l.length, g.everyone().length), low = l.filter((h) => { const u = h.guns.main; return u && u.spare === 0 && u.mag < 5; }).length / l.length, want = clamp(0.55 + hp * 0.65 - lost * 0.25 - low * 0.2, 0.55, 1.25); D.pressure += (want - D.pressure) * Math.min(1, dt * 0.2);
    for (const c of called.splice(0)) for (let i = 0; i < c.many && H.list.length < cap() * 1.25; i++) one(g.rnd() * 10, 'runner');
    if (t < nextAt) return; nextAt = t + 0.25;
    if (g.phase === 'hold' && D.left > 0) { const room = cap() - H.list.length, many = Math.min(D.left, room, Math.max(1, Math.round(cap() * 0.045 * D.pressure))); for (let i = 0; i < many; i++) one(); D.left -= Math.max(0, many); }
    if (D.share) { const room = Math.round(cap() * D.share) - H.list.length; for (let i = 0; i < Math.min(room, Math.ceil(cap() * 0.025 * D.pressure)); i++) one(); }
    // Small frights while nothing is happening.
    if ((g.phase === 'move' || g.phase === 'setup') && t > cueAt) { cueAt = t + 9 + g.rnd() * 14; const a = g.rnd() * 6.28; cue(['howl', 'clatter', 'flicker', 'moan', 'dog'][Math.floor(g.rnd() * 5)], { x: Math.round(l[0].x + Math.sin(a) * 45), z: Math.round(l[0].z + Math.cos(a) * 45) }); }
  };
  D.dread = () => { const r = g.holdout().roads, d = S.dread; cue('hush'); const at = (s, f) => g.wait(s, f); at(2.5, () => cue('howl', { x: r[0].x, z: r[0].z, big: 1 })); at(5, () => cue('birds')); at(6, () => cue('rumble', { s: d - 4 })); for (let i = 0; i < 6; i++) at(6.5 + i * 1.1, () => cue('lampout', { i })); at(d - 3.5, () => cue('roar', { x: r[0].x, z: r[0].z })); };
  void relief; void spawned; void KINDS; return D;
}
module.exports = { createDirector };
