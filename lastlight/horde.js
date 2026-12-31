'use strict';
// The horde: how zombies arrive, run, climb, fall, drag themselves, bite and die.
const Sh = require('./public/shared'), { S, KINDS, DO, angle, clamp, near, inside, floorAt, sees } = Sh, { createPaths } = require('./paths');
const NEVER = 1e9;

function createHorde(g) {
  const w = g.world, paths = createPaths(w), walk = paths.makeField(), climb = paths.makeField(), list = [], byId = new Map(), H = { list, byId, paths, walk, climb, queue: [], kills: [], news: [] };
  let nextId = 1, turn = 0, builtVersion = -1, press = new Map();
  const K = (z) => S.zombies[z.kind] || S.boss[z.kind];

  // ---------- Arriving ----------
  function add(kind, x, y, z, o = {}) {
    const k = S.zombies[kind] || S.boss[kind], boss = !!S.boss[kind]; do nextId = nextId % 60000 + 1; while (byId.has(nextId));
    const q = { id: nextId, kind, look: Math.floor(g.rnd() * 8), x, y, z, yaw: 0, vx: 0, vy: 0, vz: 0, do: DO.run, until: 0, hp: (boss ? k.hp * g.bossScale() : k.hp * g.level.health), size: (k.size || 1) * (boss ? 1 : 0.94 + g.rnd() * 0.12), r: k.r || 0.34, boss, speed: (boss ? k.speed : g.level.speed * k.speed) * (boss ? 1 : 0.86 + g.rnd() * 0.24), legs: 0, crawls: false, helmet: k.helmet || 0, biteAt: 0, seen: 0, stuckAt: g.time, sx: x, sz: z, trail: [], burnUntil: 0, by: new Map(), awake: true, road: null, actAt: 0, born: g.time, ...o };
    q.max = q.hp; list.push(q); byId.set(q.id, q); return q;
  }
  H.add = add;
  // Comes up a road from beyond the edge of the map.
  H.fromRoad = (kind, road, back = 0) => { const dx = road.to.x - road.x, dz = road.to.z - road.z, d = Math.hypot(dx, dz), off = (g.rnd() + g.rnd() - 1) * road.wide, k = -back / d; return add(kind, road.x + dx * k + dz / d * off, 0, road.z + dz * k - dx / d * off, { road: { x: road.to.x + dz / d * off, z: road.to.z - dx / d * off }, yaw: Math.atan2(dx, dz), do: DO.run }); };
  // Bursts out of a window.
  H.fromSpill = (kind, s) => { const v = 1.6 + g.rnd() * 2.4, side = (g.rnd() - 0.5) * 1.6, q = add(kind, s.x + (s.dz ? side : 0), s.y, s.z + (s.dx ? side : 0), { yaw: Math.atan2(s.dx, s.dz || 0.001), do: DO.fall }); q.vx = s.dx * v + s.dz * side * 0.4; q.vz = s.dz * v + s.dx * side * 0.4; q.vy = 1 + g.rnd() * 1.5; q.fellFrom = s.y; if (!s.broken) { s.broken = true; H.news.push(['glass', s.x, s.y, s.z, s.dx, s.dz]); } return q; };
  H.sleeper = (x, y, z) => add('runner', x, y, z, { do: DO.idle, awake: false, yaw: g.rnd() * 6.28 });
  H.wake = (q) => { if (q.awake) return; q.awake = true; q.do = DO.run; q.stuckAt = g.time; };
  // A noise wakes those who hear it.
  H.noise = (x, z, reach) => { for (const q of list) if (!q.awake && Math.hypot(q.x - x, q.z - z) < reach) { q.wakeAt = Math.min(q.wakeAt ?? NEVER, g.time + 0.2 + g.rnd() * 1.2); } };
  H.clear = () => { for (const q of list) byId.delete(q.id); list.length = 0; };

  // ---------- Being hurt ----------
  // o: {part: 'head' | 'body' | 'legs', dx, dz (the way it was pushed), push}
  H.hurt = (q, n, by, how, o = {}) => {
    if (q.dead) return 0; let hit = n; const k = K(q);
    if (q.boss) { if (o.part === 'head') hit *= 0.65; if (q.shield) hit *= q.shield; }
    if (q.helmet > 0 && o.part === 'head') { q.helmet -= n; hit = n * 0.12; if (q.helmet <= 0) H.news.push(['helmet', q.x, q.y + 1.7, q.z, o.dx || 0, o.dz || 0]); }
    q.hp -= hit; if (by) { q.by.set(by.id, (q.by.get(by.id) || 0) + hit); if (!q.awake) H.wake(q); }
    if (o.part === 'legs' && !q.boss) { q.legs += hit; if (!q.crawls && q.legs > 34 * g.level.health * q.size * (k.hp > 300 ? 9 : 1)) { q.crawls = true; if (q.do !== DO.fall && q.do !== DO.climb) { q.do = DO.down; q.until = g.time + 0.7; } H.news.push(['leg', q.x, q.y + 0.4, q.z, o.dx || 0, o.dz || 0]); } }
    if (o.push && !q.boss && k.hp < 400) { q.vx += (o.dx || 0) * o.push; q.vz += (o.dz || 0) * o.push; if (o.push > 2.5 && q.do !== DO.climb && q.do !== DO.fall && !q.crawls && q.hp > 0) { q.do = DO.stagger; q.until = g.time + 0.35; } if (q.do === DO.climb && o.push > 1.5) drop(q); }
    if (q.hp <= 0) die(q, by, how, o); return hit;
  };
  function die(q, by, how, o) {
    q.dead = true; q.hp = 0; byId.delete(q.id); const i = list.indexOf(q); if (i >= 0) { list[i] = list[list.length - 1]; list.pop(); }
    const s = Math.hypot(o.dx || 0, o.dz || 0) || 1; H.kills.push([q.id, how, +((o.dx || 0) / s).toFixed(2), +((o.dz || 0) / s).toFixed(2), +(o.force || 2).toFixed(1), o.part === 'head' ? 1 : o.part === 'legs' ? 2 : 0, by ? by.id : 0]);
    g.onKill(q, by, how, o);
  }
  H.burn = (q, by, seconds = S.burn.seconds) => { if (q.dead) return; q.burnUntil = Math.max(q.burnUntil, g.time + seconds); q.burnBy = by || q.burnBy; };
  // Everything inside a blast. Gives how many it reached.
  H.blast = (x, y, z, radius, damage, by, how, o = {}) => { let n = 0; for (const q of list.slice()) { const dx = q.x - x, dy = q.y + 0.8 - y, dz = q.z - z, d = Math.hypot(dx, dy, dz) - q.r; if (d > radius) continue; if (d > 1.2 && !sees(w, { x, y: y + 0.25, z }, { x: q.x, y: q.y + 0.9, z: q.z }, (b) => b.thin || b.extra)) continue; n++; const k = 1 - clamp(d / radius) * 0.65, l = Math.hypot(dx, dz) || 1; H.hurt(q, damage * k, by, how, { part: g.rnd() < 0.3 ? 'legs' : 'body', dx: dx / l, dz: dz / l, push: 7 * k, force: 9 * k }); if (o.fire) H.burn(q, by); } return n; };

  // ---------- Where shots hit ----------
  // Where a zombie was a moment ago: [x, y, z, yaw].
  function was(q, t) { const l = q.trail; let i = l.length - 5; while (i > 0 && l[i] > t) i -= 5; if (i < 0) return [q.x, q.y, q.z, q.yaw]; const j = i + 5; if (j >= l.length) return [l[i + 1], l[i + 2], l[i + 3], l[i + 4]]; const k = clamp((t - l[i]) / (l[j] - l[i] || 1)); return [l[i + 1] + (l[j + 1] - l[i + 1]) * k, l[i + 2] + (l[j + 2] - l[i + 2]) * k, l[i + 3] + (l[j + 3] - l[i + 3]) * k, l[i + 4]]; }
  const ball = (ox, oy, oz, d, x, y, z, r) => { const X = x - ox, Y = y - oy, Z = z - oz, t = X * d.x + Y * d.y + Z * d.z; if (t < 0) return -1; const c = X * X + Y * Y + Z * Z - t * t; return c > r * r ? -1 : t - Math.sqrt(r * r - c); };
  // An upright post from y0 to y1.
  const post = (ox, oy, oz, d, x, z, y0, y1, r) => { const X = ox - x, Z = oz - z, a = d.x * d.x + d.z * d.z; if (a < 1e-8) return -1; const b = X * d.x + Z * d.z, c = X * X + Z * Z - r * r, q = b * b - a * c; if (q < 0) return -1; const t = (-b - Math.sqrt(q)) / a; if (t < 0) return -1; const y = oy + d.y * t; return y < y0 || y > y1 ? -1 : t; };
  const LOW = new Set([DO.down, DO.crawl, DO.gnaw, DO.rise]);
  // The zombies along a line, nearest first: [{q, t, part}]
  H.along = (o, d, range, at) => {
    const hits = [];
    for (const q of list) {
      const dx = q.x - o.x, dz = q.z - o.z, a = dx * d.x + dz * d.z; if (a < -2 || a > range + 3) continue; if (Math.abs(dx * d.z - dz * d.x) > 2.6 * Math.hypot(d.x, d.z) + 0.6 * q.size) continue;
      const [x, y, z, yaw] = at ? was(q, at) : [q.x, q.y, q.z, q.yaw], s = q.size; let t, part = null, best = 1e9; const tryIt = (v, p) => { if (v >= 0 && v < best) { best = v; part = p; } };
      if (LOW.has(q.do)) { const sx = Math.sin(yaw), sz = Math.cos(yaw); tryIt(ball(o.x, o.y, o.z, d, x + sx * 0.62 * s, y + 0.36 * s, z + sz * 0.62 * s, 0.17 * s), 'head'); for (const k of [0.3, 0]) tryIt(ball(o.x, o.y, o.z, d, x + sx * k * s, y + 0.22 * s, z + sz * k * s, 0.26 * s), 'body'); tryIt(ball(o.x, o.y, o.z, d, x - sx * 0.4 * s, y + 0.18 * s, z - sz * 0.4 * s, 0.24 * s), 'legs'); }
      else { const lean = q.do === DO.run || q.do === DO.bite ? 0.16 : 0, hx = x + Math.sin(yaw) * lean * s, hz = z + Math.cos(yaw) * lean * s, fat = q.kind === 'bloater' ? 0.45 : q.kind === 'brute' || q.boss ? 0.36 : 0.27; tryIt(ball(o.x, o.y, o.z, d, hx, y + 1.62 * s, hz, 0.185 * s), 'head'); tryIt(post(o.x, o.y, o.z, d, hx, hz, y + 0.8 * s, y + 1.5 * s, fat * s), 'body'); tryIt(post(o.x, o.y, o.z, d, x, z, y, y + 0.82 * s, 0.24 * s), 'legs'); }
      t = best; if (part && t < range) hits.push({ q, t, part });
    }
    return hits.sort((a, b) => a.t - b.t);
  };

  // ---------- Moving ----------
  function drop(q) { q.do = DO.fall; q.fellFrom = q.y; q.vy = 0; q.up = null; }
  H.throwIt = (q, vx, vy, vz) => { q.do = DO.fall; q.fellFrom = q.y; q.vx = vx; q.vy = vy; q.vz = vz; q.thrown = true; };
  function land(q, floor) {
    const h = (q.fellFrom ?? floor) - floor; q.y = floor; q.vy = 0; q.fellFrom = null; const hard = q.thrown || q.leapt;
    if (q.leapt) { q.leapt = false; q.do = DO.run; return; }
    if (h > 2.6 || q.thrown) {
      q.vx *= 0.25; q.vz *= 0.25; H.news.push(['thud', q.x, q.y, q.z, Math.min(3, h / 4)]);
      if (!q.boss && !q.crawls && !q.thrown && g.rnd() < clamp((h - 3) / 17, 0, 0.48)) q.crawls = true; // broken legs
      if (h > 9 && !q.boss && g.rnd() < 0.12) return die(q, null, 'fall', { force: 1 });
      if (q.thrown) for (const p of g.living()) if (Math.hypot(p.x - q.x, p.z - q.z) < 1.5 && Math.abs(p.y - q.y) < 1.6) g.hurtHero(p, g.level.bite * 1.6, q, 'thrown');
      q.thrown = false; if (q.boss) { q.do = DO.stagger; q.until = g.time + 0.8; return; } q.do = DO.down; q.until = g.time + 0.5 + g.rnd() * 0.8;
    } else q.do = q.crawls ? DO.crawl : DO.run; void hard;
  }
  // Pushed out of walls. Gives the id of anything built that was in the way.
  function bump(q) {
    let hit = null; const r = Math.min(0.45, q.r), c = near(w, q.x, q.z);
    for (const b of c.boxes) {
      if (b.thin || b.y1 <= q.y + 0.6 || b.y0 >= q.y + 1.3) continue; const cx = clamp(q.x, b.x0, b.x1), cz = clamp(q.z, b.z0, b.z1), dx = q.x - cx, dz = q.z - cz, d = Math.hypot(dx, dz); if (d >= r) continue;
      if (b.extra) hit = b.id; else if (b.y1 - q.y < 1.3) q.low = b; const l = q.trail, n = l.length;
      if (n) { // however hard the crowd pushes, nobody is squeezed through to the other side
        const ox = l[n - 4], oz = l[n - 2], thinX = b.x1 - b.x0 < b.z1 - b.z0, e = 0.02;
        if (thinX ? cz === q.z || d <= 1e-5 : cx === q.x || d <= 1e-5) { const o = thinX ? ox : oz, lo = thinX ? b.x0 : b.z0, hi = thinX ? b.x1 : b.z1; if (Math.abs(q.x - ox) + Math.abs(q.z - oz) < 1.5 && (o <= lo + e || o >= hi - e)) { const v = o <= lo + e ? lo - r : hi + r; if (thinX) q.x = v; else q.z = v; continue; } }
      }
      if (d > 1e-5) { q.x = cx + dx / d * r; q.z = cz + dz / d * r; } else { const s = [q.x - b.x0, b.x1 - q.x, q.z - b.z0, b.z1 - q.z], i = s.indexOf(Math.min(...s)); if (i === 0) q.x = b.x0 - r; else if (i === 1) q.x = b.x1 + r; else if (i === 2) q.z = b.z0 - r; else q.z = b.z1 + r; }
    } return hit;
  }
  const field = (q) => (S.zombies[q.kind]?.climbs || q.boss && q.climbs ? climb : walk);
  // Above the street, only cut a corner if there is floor all the way across it.
  function solid(q, x, z) { const n = Math.ceil(Math.hypot(x - q.x, z - q.z) / 0.9); for (let i = 1, k; k = i / (n + 1), i <= n; i++) if (Math.abs(floorAt(w, q.x + (x - q.x) * k, q.z + (z - q.z) * k, q.y + 0.3) - q.y) > 0.75) return false; return true; }
  // The way to go from here: {x, z, node, kind} or null
  function lead(q) {
    const f = field(q), P = paths, a = P.nodeAt(q.x, q.y, q.z); q.node = a; if (a < 0) return null; const b = f.next[a]; if (b < 0) return null; const h = P.Y[b] - P.Y[a];
    if (h > 0.62) return { x: P.X[b], z: P.Z[b], y: P.Y[b], up: true }; if (h < -0.62) return { x: P.X[b], z: P.Z[b], y: P.Y[b], down: true };
    let e = b; for (let i = 0; i < 2; i++) { const c = f.next[e]; if (c < 0 || Math.abs(P.Y[c] - P.Y[e]) > 0.62 || (Math.abs(P.Y[c]) > 0.7 && !solid(q, P.X[c], P.Z[c]))) break; e = c; } return { x: P.X[e], z: P.Z[e], y: P.Y[e] };
  }
  H.lead = lead;
  function think(q) {
    let best = null, far = 1e9; for (const p of g.living()) { const d = Math.hypot(p.x - q.x, p.z - q.z) + Math.abs(p.y - q.y) * 2.5; if (d < far) { far = d; best = p; } } q.foe = best; q.far = far;
    if (!q.awake) { if (best && far < 13 && (far < 5 || Math.abs(angle(Math.atan2(best.x - q.x, best.z - q.z) - q.yaw)) < 1.1) && sees(w, { x: q.x, y: q.y + 1.5, z: q.z }, { x: best.x, y: best.y + 1.4, z: best.z })) { H.wake(q); H.noise(q.x, q.z, 7); } return; }
    q.direct = !!best && far < 9 && Math.abs(best.y - q.y) < 0.8 && sees(w, { x: q.x, y: q.y + 0.75, z: q.z }, { x: best.x, y: best.y + 0.75, z: best.z }, (b) => b.thin) && (q.y < 0.7 || solid(q, best.x, best.z));
    const lure = g.lureNear(q); q.lure = lure && (!best || far > 5) ? lure : null;
  }
  H.think = think;
  function step(q, dt) {
    const t = g.time;
    if (q.burnUntil > t) { H.hurt(q, S.burn.each * dt * (q.boss ? 3 : 1), q.burnBy, 'fire', { force: 0.5 }); if (q.dead) return; }
    if (q.do === DO.fall) {
      q.vy -= S.gravity * dt; const oy = q.y; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      for (const b of near(w, q.x, q.z).boxes) if (b.glass && oy >= b.y0 && q.y <= b.y1 && inside(b, q.x, q.z, 0.3)) { g.smashGlass(b.id); break; }
      bump(q); const floor = floorAt(w, q.x, q.z, Math.max(oy, q.y), 0.1); if (q.y <= floor && q.vy <= 0) land(q, floor); return;
    }
    if (q.do === DO.climb) {
      const u = q.up, v = (S.zombies[q.kind]?.climbs ? 4.6 : q.boss ? 5 : 2.4) * dt; if (q.y < u.y) { q.y = Math.min(u.y, q.y + v); q.x += (u.fx - q.x) * Math.min(1, dt * 8); q.z += (u.fz - q.z) * Math.min(1, dt * 8); return; }
      const dx = u.x - q.x, dz = u.z - q.z, d = Math.hypot(dx, dz); if (d < 0.12) { q.up = null; if (u.over) { q.vx = Math.sin(q.yaw) * 2; q.vz = Math.cos(q.yaw) * 2; drop(q); } else { q.do = q.crawls ? DO.crawl : DO.run; q.y = u.y; } return; } const m = Math.min(d, 3 * dt); q.x += dx / d * m; q.z += dz / d * m; return;
    }
    if (q.do === DO.down) { q.vx *= 0.85; q.vz *= 0.85; q.x += q.vx * dt; q.z += q.vz * dt; bump(q); if (t >= q.until) { if (q.crawls) q.do = DO.crawl; else { q.do = DO.rise; q.until = t + 0.75; } } return; }
    if (q.do === DO.rise) { if (t >= q.until) { q.do = DO.run; q.stuckAt = t; } return; }
    if (!q.awake) { if (q.wakeAt && t >= q.wakeAt) H.wake(q); if (g.rnd() < 0.01) q.yaw += (g.rnd() - 0.5) * 1.2; return; }
    let wx = 0, wz = 0, pace = 1; const foe = q.foe && q.foe.alive ? q.foe : null; let go = null;
    if (q.do === DO.stagger) { if (t >= q.until) q.do = DO.run; pace = 0; } else if (q.do === DO.act) { pace = 0; } else if (g.special(q, dt)) pace = q.do === DO.act ? 0 : 1;
    if (q.dead) return;
    if (q.do === DO.bite || q.do === DO.gnaw) { // the bite lands part-way through
      pace = 0.35; if (!q.bit && t >= q.until - 0.35) { q.bit = true; if (foe && Math.hypot(foe.x - q.x, foe.z - q.z) < 1.4 + q.r && Math.abs(foe.y - q.y) < 1.5) g.hurtHero(foe, g.level.bite * (K(q).bite || 1) * (q.crawls ? 0.7 : 1), q, 'bite'); } if (t >= q.until) q.do = q.crawls ? DO.crawl : DO.run;
    } else if (q.do === DO.smash) {
      pace = 0; const b = w.extra.get(q.wall); if (!b || (foe && Math.hypot(foe.x - q.x, foe.z - q.z) < 1.1)) { q.do = q.crawls ? DO.crawl : DO.run; } else { const cx = clamp(q.x, b.x0, b.x1), cz = clamp(q.z, b.z0, b.z1); q.want = Math.atan2(cx - q.x, cz - q.z); if (t >= q.biteAt) { q.biteAt = t + 0.75 + g.rnd() * 0.3; g.hitBuild(q.wall, (K(q).breaks || 13) * (q.crawls ? 0.6 : 1), q); } if (Math.hypot(cx - q.x, cz - q.z) > 1) q.do = DO.run;
        // when enough of them press against something, others go over the top
        const n = press.get(q.wall) || 0; if (!q.crawls && !q.boss && b.y1 - q.y < 2.4 && (S.zombies[q.kind].climbs || (n > 5 && g.rnd() < 0.0005 * (n - 4)))) over(q, b); }
    }
    if (pace > 0) {
      if (q.lure && !(foe && q.far < 4)) go = q.direct ? null : lead(q); if (q.road) { go = q.road; if (Math.hypot(go.x - q.x, go.z - q.z) < 1.5) q.road = null; } else if (q.direct && foe) go = foe; else if (!go) go = lead(q);
      if (go) {
        const dx = go.x - q.x, dz = go.z - q.z, d = Math.hypot(dx, dz) || 1; wx = dx / d; wz = dz / d; q.want = Math.atan2(dx, dz);
        if (go.up && d < 1.05 && q.do !== DO.bite) { q.do = DO.climb; const k = Math.max(0, d - 0.75) / d; q.up = { x: go.x, z: go.z, y: go.y, fx: q.x + dx * k, fz: q.z + dz * k }; q.yaw = q.want; q.vx = q.vz = 0; return; }
        if (go.down && d < 0.8) { q.vx = wx * Math.min(4, q.speed); q.vz = wz * Math.min(4, q.speed); drop(q); q.vy = 1; return; }
      }
      if (foe && !q.boss && q.do !== DO.bite && q.do !== DO.gnaw && t >= q.biteAt && Math.abs(foe.y - q.y) < 1.3) { const d = Math.hypot(foe.x - q.x, foe.z - q.z); if (d < 1.05 + q.r && (q.direct || sees(w, { x: q.x, y: q.y + 1, z: q.z }, { x: foe.x, y: foe.y + 1, z: foe.z }))) { q.do = q.crawls ? DO.gnaw : DO.bite; q.until = t + 0.7; q.bit = false; q.biteAt = t + 1.05 + g.rnd() * 0.3; q.want = Math.atan2(foe.x - q.x, foe.z - q.z); } if (d < 1.05 + q.r * 0.3) pace = 0; if (d < 0.95 && d > 0.01) { const m = Math.min(0.95 - d, 2.4 * dt); q.x -= (foe.x - q.x) / d * m; q.z -= (foe.z - q.z) / d * m; } }
    }
    if (q.crawls && q.do === DO.run) q.do = DO.crawl; const sp = q.speed * pace * (q.crawls ? 0.36 : 1) * g.slowAt(q) * (q.rage > t ? 1.18 : 1), k = 1 - Math.exp(-(q.do === DO.stagger ? 3 : 8) * dt); q.vx += (wx * sp - q.vx) * k; q.vz += (wz * sp - q.vz) * k;
    q.low = null; q.x += q.vx * dt; q.z += q.vz * dt; const wall = bump(q);
    // A low wall in the way: over it.
    if (q.low && !q.crawls && pace > 0 && !q.boss && go && !go.up) { q.lowFor = (q.lowFor || 0) + dt; if (q.lowFor > 0.3) { q.lowFor = 0; over(q, q.low); return; } } else q.lowFor = 0;
    if (wall && q.awake && ![DO.bite, DO.gnaw, DO.act, DO.stagger].includes(q.do) && !q.boss) { q.do = DO.smash; q.wall = wall; } else if (wall && q.boss) g.hitBuild(wall, 400 * dt, q);
    if (q.do === DO.smash) press.set(q.wall, (press.get(q.wall) || 0) + 0.05);
    if (Math.abs(q.x) < 200 && (q.road || q.x < w.map.grid.x0 || q.x > w.map.grid.x1 || q.z < w.map.grid.z0 || q.z > w.map.grid.z1)) q.y = 0; else { const f = floorAt(w, q.x, q.z, q.y, 0.15); if (q.y - f > 0.7) { drop(q); return; } q.y += clamp(f - q.y, -6 * dt, 7 * dt); }
    if (q.want !== undefined) q.yaw += clamp(angle(q.want - q.yaw), -9 * dt, 9 * dt);
    // Lost or stuck: shake loose, or go round and come back up a road.
    if (t - q.stuckAt > 2.5) { if (Math.hypot(q.x - q.sx, q.z - q.sz) < 0.6 && q.awake && !q.boss && ![DO.smash, DO.act, DO.bite, DO.gnaw].includes(q.do) && !(foe && q.far < 2.5)) { q.lost = (q.lost || 0) + 1; const a = g.rnd() * 6.28; q.vx += Math.sin(a) * 4; q.vz += Math.cos(a) * 4; q.x += Math.sin(a) * 0.3; q.z += Math.cos(a) * 0.3; bump(q); if (q.lost > 3 && q.far > 12) again(q); } else q.lost = 0; q.stuckAt = t; q.sx = q.x; q.sz = q.z; }
  }
  // A boss that has got nowhere near anyone for a while jumps down from where it first came.
  function lostBoss(q, dt) { const a = q.foe, ok = a && (q.far < 7 || Math.hypot(q.x - (q.bx ?? 1e9), q.z - (q.bz ?? 0)) > 2.5); if (ok || q.do === DO.fall || q.do === DO.act) { q.idle = 0; q.bx = q.x; q.bz = q.z; return; } q.idle = (q.idle || 0) + dt; if (q.idle > 5) { const b = w.map.bossAt; Object.assign(q, { x: b.x, y: b.y, z: b.z, idle: 0, do: DO.fall, fellFrom: b.y, vx: b.dx * 3, vy: 2, vz: b.dz * 3, up: null, charge: null }); q.trail.length = 0; } }
  function over(q, b) { const s = Math.sin(q.want ?? q.yaw), c = Math.cos(q.want ?? q.yaw), wide = Math.min(b.x1 - b.x0, b.z1 - b.z0); q.do = DO.climb; q.yaw = q.want ?? q.yaw; q.up = { x: q.x + s * (wide + 0.5), z: q.z + c * (wide + 0.5), y: b.y1 + 0.05, fx: q.x, fz: q.z, over: true }; }
  function again(q) { const roads = g.roads(); if (!roads.length) return; const r = roads[Math.floor(g.rnd() * roads.length)]; q.x = r.x; q.z = r.z; q.y = 0; q.road = { ...r.to }; q.lost = 0; q.trail.length = 0; q.do = q.crawls ? DO.crawl : DO.run; }

  // However hard the crowd pushes, nobody ends up inside a player.
  function apart(q, alive, dt) {
    if (q.do === DO.climb || q.do === DO.fall) return;
    for (const h of alive) { const dx = q.x - h.x, dz = q.z - h.z, d = Math.hypot(dx, dz), r = 0.6 + q.r; if (d >= r || d < 0.01 || Math.abs(h.y - q.y) > 1.5) continue; const m = Math.min(r - d, 5 * dt); q.x += dx / d * m; q.z += dz / d * m; bump(q); }
  }
  H.step = (dt) => {
    const t = g.time; turn++; const alive = g.living();
    if (builtVersion !== g.buildVersion()) { builtVersion = g.buildVersion(); paths.rebuild((b) => g.pathCost(b.id)); }
    // One search every other tick, in turn, so that the work is spread out.
    if (alive.length && turn % 3 === 0) { const f = turn % 6 ? walk : climb; if (t - f.at > 0.2) { f.at = t; paths.search(f, [...alive, ...g.lures()], f === climb); } }
    for (const [k, v] of press) press.set(k, v * 0.95 - 0.001);
    // Those who crowd together push each other apart.
    const cells = new Map(); for (const q of list) { q.ox = q.x; q.oz = q.z; const k = Math.floor(q.x + 500) * 2000 + Math.floor(q.z + 500); q.cell = k; const c = cells.get(k); if (c) c.push(q); else cells.set(k, [q]); }
    for (const q of list) { if (q.do === DO.climb || q.do === DO.fall) continue; for (const o of [0, 1, 2000, 2001, 1999]) { const c = cells.get(q.cell + o); if (!c) continue; for (const p of c) { if (p === q || (o === 0 && p.id < q.id) || p.do === DO.climb || p.do === DO.fall || Math.abs(p.y - q.y) > 1.2) continue; const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz, r = (q.r + p.r) * 0.92; if (d2 > r * r || d2 < 1e-6) continue; const d = Math.sqrt(d2), m = (r - d) * 0.35, a = q.boss ? 0 : p.boss ? 2 : 1; q.x += dx / d * m * a; q.z += dz / d * m * a; if (!p.boss) { p.x -= dx / d * m * (q.boss ? 2 : 1); p.z -= dz / d * m * (q.boss ? 2 : 1); } } } }
    for (const q of list) { const dx = q.x - q.ox, dz = q.z - q.oz, d = Math.hypot(dx, dz); if (d > 0.1) { q.x = q.ox + dx / d * 0.1; q.z = q.oz + dz / d * 0.1; } } // never far enough to go through a wall
    for (let i = list.length - 1; i >= 0; i--) { const q = list[i]; if (!q) continue; if ((q.id + turn) % 5 === 0 || !q.foe) think(q); step(q, dt); if (q.dead) continue; if (q.boss) lostBoss(q, dt); else apart(q, alive, dt); const l = q.trail; l.push(t, q.x, q.y, q.z, q.yaw); if (l.length > 50) l.splice(0, 5); }
  };
  // Twelve bytes for each zombie: id, what it is, what it is doing, where, which way, how it looks.
  H.pack = () => {
    const b = Buffer.allocUnsafe(9 + list.length * 12); b.writeUInt8(1, 0); b.writeDoubleLE(g.time, 1); let o = 9;
    for (const q of list) { b.writeUInt16LE(q.id, o); b.writeUInt8(kindNo(q.kind) << 4 | q.look, o + 2); b.writeUInt8(q.do | (q.burnUntil > g.time ? 16 : 0) | (q.legs > 20 && q.crawls ? 32 : 0) | (q.kind === 'riot' && q.helmet <= 0 ? 64 : 0) | (q.rage > g.time ? 128 : 0), o + 3); b.writeInt16LE(Math.round(q.x * 100), o + 4); b.writeInt16LE(Math.round(q.y * 100), o + 6); b.writeInt16LE(Math.round(q.z * 100), o + 8); b.writeUInt8(Math.round((q.yaw / 6.28318 % 1 + 1) % 1 * 255), o + 10); b.writeUInt8(Math.min(255, Math.round(q.size * 100)), o + 11); o += 12; } return b;
  };
  return H;
}
const ALL = [...KINDS, ...Object.keys(S.boss)], kindNo = (k) => ALL.indexOf(k);
module.exports = { createHorde, ALL };
