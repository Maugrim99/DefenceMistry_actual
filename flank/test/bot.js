'use strict';
// Scripted players, for the tests only and never for the real game. They see what a player sees.
const { S, STEEL, WATER, BRICK, DX, DY, STILL, T, wallAt } = require('../public/shared');

function createBrain(id, side, rnd = Math.random, role = null) {
  const b = { id, side, dir: STILL, fire: false, repair: false }; let thinkAt = 0, field = null, fieldAt = 0, stuck = 0, was = null, swerve = 0;
  role ||= rnd() < 0.65 ? 'attack' : 'defend';
  // steps to the goal from every place a tank can be, in brick cells
  function map(w, goals, me) {
    const W = w.w - 1, H = w.h - 1, cost = new Float32Array(W * H).fill(1e9), buckets = [goals.map(([x, y]) => y * W + x)];
    for (const i of buckets[0]) cost[i] = 0;
    const cell = (i) => { const k = w.base[i]; return k === WATER ? (me.ult === 'ghost' ? 0 : 1e6) : !w.mask[i] ? 0 : k === STEEL ? (me.stars >= 3 || me.ult === 'ghost' ? 5 : 1e6) : me.ult ? 0 : 3; };
    const at = (x, y) => (w.stores.some((s) => x * 8 < s.x + s.size && x * 8 + T > s.x && y * 8 < s.y + s.size && y * 8 + T > s.y) ? 1e6 : 1 + cell(y * w.w + x) + cell(y * w.w + x + 1) + cell((y + 1) * w.w + x) + cell((y + 1) * w.w + x + 1));
    for (let c = 0; c < buckets.length; c++) for (const i of buckets[c] || []) {
      if (cost[i] < c) continue;
      const x = i % W, y = (i - x) / W;
      for (let d = 0; d < 4; d++) { const nx = x + DX[d], ny = y + DY[d]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = c + at(nx, ny), j = ny * W + nx; if (n < cost[j] && n < 5000) { cost[j] = n; (buckets[n] ||= []).push(j); } }
    }
    return cost;
  }
  // what a shell would meet first
  function sight(w, me, d) {
    let x = me.x + 8, y = me.y + 8;
    for (let far = 0; far < 60; far++) { x += DX[d] * 4; y += DY[d] * 4; if (x < 0 || y < 0 || x >= w.wide || y >= w.high) return { k: 'edge', far }; const k = wallAt(w, x >> 2, y >> 2); if (k) return { k: k === BRICK ? 'brick' : 'steel', far }; const s = w.stores.find((q) => !q.gone && x >= q.x && x < q.x + q.size && y >= q.y && y < q.y + q.size); if (s) return { k: 'store', far, s }; }
    return { k: 'far', far: 60 };
  }
  // sees: {time, me: {x, y, dir, stars, ult}, tanks: [{x, y, side, shield}], w}. The stores in w know whether they are up.
  b.think = (sees) => {
    const { time, me, w } = sees;
    if (time < thinkAt) return b;
    thinkAt = time + 0.08 + rnd() * 0.05;
    const own = w.stores[side], foes = sees.tanks.filter((t) => t.side !== side), goals = w.stores.filter((s) => s.side !== side && !s.gone);
    stuck = was && was.x === me.x && was.y === me.y && b.dir !== STILL ? stuck + 1 : 0; was = { x: me.x, y: me.y };
    b.repair = false; b.fire = false;
    for (const t of foes) { // somebody in line
      const dx = t.x - me.x, dy = t.y - me.y, far = Math.abs(dx) + Math.abs(dy);
      if (far > (S.range + 1) * T || (Math.abs(dx) > 9 && Math.abs(dy) > 9) || t.hidden) continue;
      const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0, look = sight(w, me, d);
      if (look.k === 'steel' || (look.k === 'store' && look.far * 4 < far) || (look.k === 'brick' && look.far * 4 < far && far > 60)) continue;
      if (rnd() < 0.75) { b.dir = me.dir === d ? (rnd() < 0.5 ? STILL : d) : d; b.fire = true; return b; }
    }
    const mark = goals.filter((s) => s.up).sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0] || goals[0];
    if (mark && mark.up) for (let d = 0; d < 4; d++) { // the store in line: keep shooting
      const cx = me.x + 8, cy = me.y + 8, on = DX[d] ? cy > mark.y + 2 && cy < mark.y + mark.size - 2 && (mark.x - cx) * DX[d] > 0 : cx > mark.x + 2 && cx < mark.x + mark.size - 2 && (mark.y - cy) * DY[d] > 0;
      if (on && Math.max(DX[d] > 0 ? mark.x - cx : DX[d] ? cx - mark.x - mark.size : DY[d] > 0 ? mark.y - cy : cy - mark.y - mark.size) < S.range * T + 6 && sight(w, me, d).k !== 'steel') { b.dir = me.dir === d ? STILL : d; b.fire = true; return b; }
    }
    if (!field || time > fieldAt) {
      fieldAt = time + 0.8 + rnd() * 0.4;
      let ends;
      const s = role === 'defend' || !mark ? own : mark, out = [];
      const cx = (s.x + s.size / 2) / 8, cy = (s.y + s.size / 2) / 8, r = s.size / 16 + (s === own ? 3.5 : 3);
      for (let y = 0; y < w.h - 1; y++) for (let x = 0; x < w.w - 1; x++) { const a = Math.max(Math.abs(x + 1 - cx), Math.abs(y + 1 - cy)); if (a <= r + 0.5 && a >= r - 0.6 && (s === own || Math.min(Math.abs(x + 1 - cx), Math.abs(y + 1 - cy)) < 1)) out.push([x, y]); }
      ends = out.length ? out : [[Math.round(cx), Math.round(cy)]];
      field = map(w, ends, me);
    }
    if (role === 'defend') { const broken = [...w.ring].some(([c, s]) => s === side && w.mask[c] !== 15); if (broken && own.up && Math.hypot(me.x + 8 - own.x - own.size / 2, me.y + 8 - own.y - own.size / 2) < 42) { b.dir = STILL; b.repair = true; return b; } }
    const W = w.w - 1, gx = Math.round(me.x / 8), gy = Math.round(me.y / 8);
    let best = STILL, low = field[gy * W + gx];
    for (let d = 0; d < 4; d++) { const nx = gx + DX[d], ny = gy + DY[d]; if (nx < 0 || ny < 0 || nx >= W || ny >= w.h - 1) continue; const c = field[ny * W + nx] + (d === me.dir ? -0.4 : 0); if (c < low) { low = c; best = d; } }
    if (best === STILL && role === 'defend' && rnd() < 0.05) best = Math.floor(rnd() * 4);
    if (stuck > 4 && rnd() < 0.3) swerve = 4;
    if (swerve > 0) { swerve--; b.dir = swerve === 3 ? Math.floor(rnd() * 4) : b.dir; b.fire = true; return b; }
    b.dir = best;
    const ahead = best === STILL ? null : sight(w, me, me.dir); if (ahead && ahead.k === 'brick' && ahead.far < 5) b.fire = true;
    return b;
  };
  return b;
}
// Whole matches without a network, as fast as the computer allows.
function playMatch({ players, mode = 'teams', map = 0, seconds = 300, goal = 3, rnd = Math.random, build = false }) {
  const { createGame } = require('../game'), events = {}, log = [];
  const g = createGame({ mode, map, goal, seconds, rnd, build, tanks: Array.from({ length: players }, (_, i) => ({ id: i + 1, name: 'P' + (i + 1), side: mode === 'teams' ? i % 2 : i })), emit: (type, d) => { events[type] = (events[type] || 0) + 1; if (type === 'blown') log.push({ ...d, at: g.time }); } });
  if (build) { randomBuild(g, rnd); g.battle(); }
  const brains = new Map([...g.tanks.values()].map((t, i) => [t.id, createBrain(t.id, t.side, rnd, mode === 'alone' ? 'attack' : [0, 1].includes(i) ? 'attack' : null)]));
  while (!g.over && g.time < seconds + 120) {
    const tanks = g.living().map((t) => ({ id: t.id, x: t.x, y: t.y, side: t.side, hidden: t.ult === 'ghost' }));
    for (const t of g.living()) { const b = brains.get(t.id).think({ time: g.time, me: t, tanks, w: g.world }); g.hold(t.id, b.fire, b.repair); g.drive(t.id, b.dir); }
    g.step(); g.changed.clear();
  }
  return { g, events, log };
}
// Puts up a team's pieces the way hurried people might: bricks round the store, the rest anywhere.
function randomBuild(g, rnd = Math.random) {
  for (const side of [0, 1]) {
    const t = [...g.tanks.values()].find((q) => q.side === side), w = g.world, X = (w.W - 1) / 2, any = (n) => Math.floor(rnd() * n), col = () => (side ? X + 1 : 1) + any(X - 1);
    g.place(t.id, col(), any(w.H - 1), 'store'); g.disguise(t.id, any(3));
    const s = w.stores[side]; for (let y = -1; y < 3; y++) for (let x = -1; x < 3; x++) g.place(t.id, s.x / T + x, s.y / T + y, BRICK);
    for (const k of [STEEL, WATER, BRICK]) for (let i = 0; i < 2000 && g.plans[side].left[k]; i++) { const x = col(), y = any(w.H); if (!w.base[y * 2 * w.w + x * 2]) g.place(t.id, x, y, k); }
  }
}
module.exports = { randomBuild, createBrain, playMatch };
