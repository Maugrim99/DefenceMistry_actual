'use strict';
// The computer soldiers. They crew the machines, climb ladders and fight, but are deliberately weaker than heroes.
const Sh = require('./public/shared');
const { S, PLACES, WALK, angle, clamp, sees, lob, aimAt, floorAt, holeOpen, height } = Sh;
const Physics = require('./public/physics');
const A = S.soldiers;

// Places joined by routes. need: what must be there or gone ('gate' must be down, '!weakL' must be standing, 'lad1' must be up).
const N = {}, LINKS = []; const node = (id, x, z, y = 0) => { N[id] = { id, x, z, y }; }, link = (a, b, need, one) => { LINKS.push([a, b, need]); if (!one) LINKS.push([b, a, need]); };
node('camp', 0, 58); node('fieldL', -4, 34); node('fieldR', 5, 33); node('nearL', -5, 16); node('nearR', 4.6, 14); node('gateOut', 0, 4.6); node('gateIn', 0, -8.4); node('yardL', -4, -12.5); node('yardR', 4, -12.5); node('keepOut', 0, -24.4); node('keepIn', 0, -29.6); node('throne', 0, -36.5);
for (const [s, k] of [['L', -1], ['R', 1]]) {
  node('weakOut' + s, k * 19.5, 6.5); node('weakTop' + s, k * 19.5, -2); node('weakIn' + s, k * 19.5, -10); node('side' + s, k * 17, -21); node('door' + s, k * 14.6, -36.5); node('hall' + s, k * 8.9, -36.6); node('bar' + s, k * 20, -34); node('mid' + s, k * 18, -28);
  node('stair' + s, k * 6.95, -7.6); node('stairLow' + s, k * 6.95, -5.1); node('stairHigh' + s, k * 15.5, -5.1, WALK); node('walk' + s, k * 15.5, -2.4, WALK); node('walkIn' + s, k * 12.6, -2.2, WALK); node('house' + s, k * 5, -1.6, 9); node('outer' + s, k * 23.3, -14.6); node('outerHigh' + s, k * 23.3, -4.9, WALK); node('walkOut' + s, k * 23.3, -2.2, WALK); node('tower' + s, k * 30.2, -3, 10);
  link('nearL', 'weakOut' + s); link('nearR', 'weakOut' + s); link('weakOut' + s, 'weakTop' + s, 'weak' + s); link('weakTop' + s, 'weakIn' + s, 'weak' + s); link('weakIn' + s, 'side' + s); link('weakIn' + s, 'yard' + s); link('yard' + s, 'side' + s); link('side' + s, 'mid' + s); link('mid' + s, 'bar' + s); link('mid' + s, 'door' + s); link('bar' + s, 'door' + s); link('door' + s, 'hall' + s, 'bar' + s); link('hall' + s, 'throne'); link('side' + s, 'keepOut');
  link('yard' + s, 'stair' + s); link('gateIn', 'stair' + s); link('stair' + s, 'stairLow' + s); link('stairLow' + s, 'stairHigh' + s); link('stairHigh' + s, 'walk' + s); link('walk' + s, 'walkIn' + s); link('walkIn' + s, 'house' + s); link('walk' + s, 'walkOut' + s, '!weak' + s); link('side' + s, 'outer' + s); link('weakIn' + s, 'outer' + s); link('outer' + s, 'outerHigh' + s); link('outerHigh' + s, 'walkOut' + s); link('walkOut' + s, 'tower' + s); link('gateOut', 'weakOut' + s); link('yard' + s, 'keepOut');
}
link('houseL', 'houseR'); link('camp', 'fieldL'); link('camp', 'fieldR'); link('fieldL', 'nearL'); link('fieldR', 'nearR'); link('nearL', 'gateOut'); link('nearR', 'gateOut'); link('gateOut', 'gateIn', 'gate'); link('gateIn', 'yardL'); link('gateIn', 'yardR'); link('keepOut', 'keepIn', 'barF'); link('keepIn', 'throne');
PLACES.ladders.forEach((x, i) => { node('foot' + i, x, 2.9); node('top' + i, x, -1.8, WALK); link(i < 2 ? 'nearL' : 'nearR', 'foot' + i); link('foot' + i, 'top' + i, 'lad' + i, true); link('top' + i, ['walkOutL', 'walkInL', 'walkInR', 'walkOutR'][i]); link('foot' + i, i < 2 ? 'weakOutL' : 'weakOutR'); });
const OUT = {}; for (const [a, b, need] of LINKS) (OUT[a] ||= []).push([b, need, Math.hypot(N[a].x - N[b].x, N[a].z - N[b].z, (N[a].y - N[b].y) * 2)]);

function createSoldiers(g) {
  const w = g.world, o = {}, att = g.attackers, def = 1 - att; let waveAt = 0, carry = [], serial = 0;
  const open = (need) => !need || (need[0] === '!' ? !w.down.has(need.slice(1)) : need.startsWith('lad') ? !!w.ladders[+need.slice(3)] : w.down.has(need));
  const routes = new Map(); let known = -1; const stamp = () => w.version + '|' + w.ladders.map((l) => (l ? 1 : 0)).join('');
  function toGoal(goal) { // for every place: how far the goal is, and where to go next
    const s = stamp(); if (s !== known) { routes.clear(); known = s; } if (routes.has(goal)) return routes.get(goal); const cost = { [goal]: 0 }, next = {}, todo = new Set([goal]), back = {}; for (const [a, l] of Object.entries(OUT)) for (const [b, need, d] of l) if (open(need)) (back[b] ||= []).push([a, d]);
    while (todo.size) { let at = null; for (const id of todo) if (at === null || cost[id] < cost[at]) at = id; todo.delete(at); for (const [a, d] of back[at] || []) if (cost[a] === undefined || cost[at] + d < cost[a]) { cost[a] = cost[at] + d; next[a] = at; todo.add(a); } } const r = { cost, next }; routes.set(goal, r); return r; }
  const nearest = (p, ok = () => true) => { let best = null, far = 1e9; for (const n of Object.values(N)) { const d = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - (p.y || 0)) * 4; if (d < far && ok(n)) { far = d; best = n; } } return best; };
  const clear = (u, n) => Math.abs(u.y - n.y) < 1.2 && sees(w, { x: u.x, y: u.y + 0.7, z: u.z }, { x: n.x, y: n.y + 0.7, z: n.z });
  // The next place to walk to on the way to a spot. u keeps its place on the way in u.on.
  o.route = (u, spot) => {
    if (Math.hypot(u.x - spot.x, u.z - spot.z) < 9 && Math.abs(u.y - (spot.y || 0)) < 1 && clear(u, { ...spot, y: spot.y || 0 })) { u.on = null; return spot; }
    const goal = nearest(spot).id, r = toGoal(goal), s = stamp() + goal; if (u.on == null || u.onFor !== s) { let best = null, far = 1e9; for (const n of Object.values(N)) { if (r.cost[n.id] === undefined) continue; const d = Math.hypot(n.x - u.x, n.z - u.z) + Math.abs(n.y - u.y) * 5; if (d > 45) continue; const c = d * 1.05 + r.cost[n.id] + (clear(u, n) ? 0 : 14); if (c < far) { far = c; best = n.id; } } u.on = best; u.onFor = s; } if (u.on == null) return null;
    if (u.on === '.') return spot; const n = N[u.on]; if (Math.hypot(n.x - u.x, n.z - u.z) < 0.7 && Math.abs(n.y - u.y) < 1.3) { if (u.on === goal || r.next[u.on] == null) { u.on = '.'; return spot; } u.on = r.next[u.on]; return N[u.on]; } return n;
  };
  o.reachable = (from, id) => toGoal(id).cost[from] !== undefined;

  // ---------- Who does what ----------
  const count = (team, role) => g.soldiers.filter((s) => s.team === team && s.role === role).length;
  function posts() { const l = []; for (const q of g.machines.weapons) l.push({ id: q.id, weapon: q, ...g.machines.standing(q) }); for (const [x, y, z] of [[-4.5, 9, 0.9], [4.5, 9, 0.9], [-13.9, 7, -1.1], [13.9, 7, -1.1], [-25.3, 7.8, -1.1], [25.3, 7.8, -1.1], [-33.8, 10, 0.6], [33.8, 10, 0.6]]) l.push({ id: `p${x}`, x, y, z }); return l; }
  const POSTS = posts();
  function add(team, role, kind) {
    const side = team === att, b = PLACES.barracks[serial % 2], x = side ? -8 + (serial * 5.3) % 16 : b.x + (g.rnd() - 0.5) * 5, z = side ? 63 + g.rnd() * 3 : b.z + (g.rnd() - 0.5) * 5, v = serial++ % 4;
    const s = { id: g.newId(), team, role, kind, v, soldier: true, alive: true, hp: A.health, trail: [], attackAt: 0, thinkAt: 0, swingAt: -9, tall: S.tall, r: 0.36, foe: null, post: null, size: 0.94 + (serial * 7 % 5) * 0.03, input: { x: 0, z: 0 }, yaw: side ? Math.PI : 0, pitch: 0, drawAt: 0, burnUntil: 0, slowUntil: 0 };
    s.b = Physics.createBody({ x, y: floorAt(w, x, z, 4), z, speed: A.speed, yaw: s.yaw }); sync(s); g.soldiers.push(s); return s;
  }
  const sync = (s) => { s.x = s.b.x; s.y = s.b.y; s.z = s.b.z; };
  function wave() {
    const n = [0, 1].map((t) => g.everyone().filter((h) => h.team === t).length), most = (t) => A.most + Math.min(6, Math.max(0, n[1 - t] - n[t]) * 2), room = (t) => most(t) - g.soldiers.filter((s) => s.team === t).length;
    let r = room(att); const M = g.machines, put = (role, kind, want) => { while (r > 0 && count(att, role) < want) { add(att, role, kind); r--; } }; const inside = holeOpen(w);
    if (M.cat.alive) put('cat', 'sword', 2); if (M.ram.alive && !M.ram.done && !inside) put('ram', 'sword', 4); const up = w.ladders.filter(Boolean).length; while (up + carry.length < 2 && !inside && r >= 2 && g.time > (M.ladderAt || -99) + S.ladder.back * 0.4) { const spot = M.ladderSpots().find((i) => !w.ladders[i] && !carry.some((c) => c.i === i)); if (spot === undefined) break; { const pair = [add(att, 'lad', 'sword'), add(att, 'lad', 'sword')]; r -= 2; carry.push({ i: spot, men: pair, at: 0 }); } }
    put('bow', 'bowman', 2); while (r-- > 0) add(att, 'foot', serial % 2 ? 'sword' : 'spear');
    r = room(def); while (r > 0 && count(def, 'wall') < 8) { add(def, 'wall', 'bowman'); r--; } while (r-- > 0) add(def, 'guard', serial % 2 ? 'sword' : 'spear');
  }
  o.gone = (s) => { if (s.post && s.post.weapon && s.post.weapon.user === s) { s.post.weapon.user = null; g.machines.touch(); } g.soldiers = g.soldiers.filter((q) => q !== s); };
  o.knock = (s, vx, vz, up, stun) => { Physics.knock(s.b, vx, up, vz, stun); };

  // ---------- Thinking ----------
  const go = (s, x, z, stop = 0.35) => { const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < stop) { s.input.x = s.input.z = 0; return true; } s.input.x = dx / d; s.input.z = dz / d; s.want = Math.atan2(dx, dz); return false; };
  function walkTo(s, spot, stop) { const n = o.route(s, spot); if (!n) { s.input.x = s.input.z = 0; return false; } if (n === spot || (n.x === spot.x && n.z === spot.z)) return go(s, spot.x, spot.z, stop); go(s, n.x, n.z, 0.2); return false; }
  function shootAt(s, u, speed, off, k, y = 1.45) { const dx = u.x - s.x, dz = u.z - s.z, d = Math.hypot(dx, dz), T = d / speed, tx = dx + (u.vx || 0) * T * 0.6, tz = dz + (u.vz || 0) * T * 0.6, up = u.y + 1.1 - (s.y + y); s.want = Math.atan2(tx, tz); s.pitch = lob(speed, S.shots[k].gravity, Math.hypot(tx, tz), up); return [s.want + (g.rnd() + g.rnd() - 1) * off * 1.6, s.pitch + (g.rnd() + g.rnd() - 1) * off]; }
  function think(s) {
    const foes = g.foes(s.team), M = g.machines; s.foe = null; let near = 1e9; const range = s.kind === 'bowman' ? A.bow.sees : s.role === 'ram' || s.role === 'cat' || s.role === 'lad' ? 3.2 : 8;
    const guard = s.team === def && M.orders.def ? Sh.AREAS[M.orders.def] : null;
    for (const u of foes) { let d = Math.hypot(u.x - s.x, u.z - s.z) + Math.abs(u.y - s.y) * (s.kind === 'bowman' ? 0.3 : 4); if (d > range) continue; if (guard && s.kind === 'bowman') d = d * 0.4 + Math.hypot(u.x - guard.x, u.z - Math.max(6, guard.z)) * 0.8; if (d < near && sees(w, { x: s.x, y: s.y + 1.6, z: s.z }, { x: u.x, y: u.y + 1.3, z: u.z })) { near = d; s.foe = u; } }
    if (s.role === 'wall' && !s.post) { const taken = new Set(g.soldiers.map((q) => q.post)), free = POSTS.filter((p) => !taken.has(p) && (!p.weapon || (p.weapon.hp > 0 && !(p.weapon.user && p.weapon.user.hero)))); s.post = free.find((p) => p.weapon) || free.sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0] || null; }
    if (s.post && s.post.weapon && (s.post.weapon.hp <= 0 || (s.post.weapon.user && s.post.weapon.user !== s))) s.post = null;
  }
  function act(s) {
    const M = g.machines; s.input.x = s.input.z = 0; s.drawing = false; const foe = s.foe && s.foe.alive ? s.foe : null;
    if (foe && s.kind !== 'bowman') { const d = Math.hypot(foe.x - s.x, foe.z - s.z); if (d > A.sword.reach * 0.75) walkTo(s, foe, 1.3); s.want = Math.atan2(foe.x - s.x, foe.z - s.z); if (d < A.sword.reach && Math.abs(foe.y - s.y) < 1.5 && g.time >= s.attackAt) { s.attackAt = g.time + A.sword.wait * (0.85 + g.rnd() * 0.4); s.swingAt = g.time; g.wait(0.3, () => { if (s.alive && foe.alive && Math.hypot(foe.x - s.x, foe.z - s.z) < A.sword.reach + 0.5 && Math.abs(foe.y - s.y) < 1.7) g.hurt(foe, A.sword.damage, s, 'soldier', { from: s }); }); } return; }
    if (s.role === 'wall') return wallman(s, foe);
    if (s.kind === 'bowman') { if (foe && g.time >= s.attackAt - 0.9) return draw(s, foe); if (!foe || Math.hypot(foe.x - s.x, foe.z - s.z) > 30) { const t = holeOpen(w) ? N.keepOut : { x: s.v % 2 ? 9.5 : -9, y: 0, z: 17.5 }; walkTo(s, t, 1); } return; }
    if (s.role === 'cat') { if (!M.cat.alive) s.role = 'foot'; const i = g.soldiers.filter((q) => q.role === 'cat').indexOf(s), a = M.cat.yaw + (i ? 1.9 : -1.9); if (walkTo(s, { x: M.cat.x + Math.sin(a) * 2.2, y: height(M.cat.x, M.cat.z), z: M.cat.z + Math.cos(a) * 2.2 }, 0.5)) s.want = M.cat.yaw; return; }
    if (s.role === 'ram') { const R = M.ram; if (!R.alive || R.done || holeOpen(w)) { s.role = 'foot'; return; } const i = g.soldiers.filter((q) => q.role === 'ram').indexOf(s), side = i % 2 ? 0.75 : -0.75, along = i > 1 ? -1.1 : 0.5, x = R.x + Math.cos(R.yaw) * side + Math.sin(R.yaw) * along, z = R.z - Math.sin(R.yaw) * side + Math.cos(R.yaw) * along; if (Math.hypot(x - s.x, z - s.z) > 6) walkTo(s, { x, y: height(x, z), z }); else go(s, x, z, 0.15); if (Math.hypot(x - s.x, z - s.z) < 1) s.want = R.yaw; return; }
    if (s.role === 'lad') { const c = carry.find((q) => q.men.includes(s)); if (!c) { s.role = 'foot'; return; } const t = N['foot' + c.i], k = c.men.indexOf(s); if (walkTo(s, { x: t.x + (k ? 0.5 : -0.5), y: 0, z: t.z + 0.6 }, 0.4)) s.want = Math.PI; return; }
    // On foot: through whatever is open, or up a ladder, or at the gate. Guards hold the courtyard and the throne.
    if (s.team === att) { if (holeOpen(w) || s.y > 5) return void walkTo(s, { ...N.throne, x: (s.id % 5 - 2) * 0.9 }, 1.2); const up = w.ladders.map((l, i) => (l ? i : -1)).filter((i) => i >= 0); if (up.length) return void walkTo(s, N['top' + up[s.id % up.length]], 0.8); const t = wallSpot(M.orders.att), z = t.id === 'gate' ? 2 : 1; if (M.ram.alive && !M.ram.done && M.ram.z > 9) return void walkTo(s, { x: M.ram.x + (s.id % 2 ? 2.6 : -2.6), y: height(M.ram.x, M.ram.z), z: M.ram.z + 1.5 - (s.id % 3) }, 1); if (walkTo(s, { x: t.x + (s.id % 4 - 1.5) * 0.9, y: 0, z }, 0.6)) { s.want = Math.PI; if (g.time >= s.attackAt) { s.attackAt = g.time + 1.5; s.swingAt = g.time; M.damage(t.id, 3, null, 'soldier'); } } return; }
    const danger = holeOpen(w), deep = g.living().some((h) => g.sideOf(h) === 'att' && h.z < -22), t = deep && open('barF') ? { x: (s.id % 3 - 1) * 1.8, y: 0, z: -33.5 } : { x: (s.id % 4 - 1.5) * 1.7, y: 0, z: danger ? -20.5 : -11.5 }; if (walkTo(s, t, 0.8)) s.want = 0;
  }
  const wallSpot = (area) => { const id = ['gate', 'weakL', 'weakR'].includes(area) && !w.down.has(area) ? area : 'gate'; return { id, x: g.machines.parts[id].x }; };
  function draw(s, foe) { const [yaw, pitch] = shootAt(s, foe, A.bow.speedShot, A.bow.off, 'arrow'); if (g.time < s.attackAt - 0.9) return; s.drawing = true; if (g.time < s.attackAt) return; s.attackAt = g.time + A.bow.wait * (0.85 + g.rnd() * 0.5); g.shoot('arrow', { x: s.x, y: s.y + 1.45, z: s.z }, aimAt(yaw, pitch), A.bow.speedShot, s, { damage: A.bow.damage }); }
  function wallman(s, foe) {
    const p = s.post; if (!p) return; if (Math.hypot(p.x - s.x, p.z - s.z) > 0.5 || Math.abs(p.y - s.y) > 1) { if (p.weapon && p.weapon.user === s) { p.weapon.user = null; g.machines.touch(); } walkTo(s, p, 0.3); return; }
    s.want = s.want ?? 0; const q = p.weapon; if (!q) { if (foe && s.y - foe.y > -3) draw(s, foe); else s.want = 0; return; } if (q.user && q.user !== s) { s.post = null; return; } if (!q.user) { q.user = s; q.readyAt = Math.max(q.readyAt, g.time + 1.5); g.machines.touch(); }
    // soldiers never shoot at the ogre: that is for players
    let t = foe; if (q.k === 'ballista') { const M = g.machines, e = [M.ram, M.cat].filter((v) => v.alive && Math.hypot(v.x - q.x, v.z - q.z) < 62)[0], d = g.powers.dragons.find((v) => v.team !== s.team && v.now); if (d) t = { x: d.now.x, y: d.now.y - 1, z: d.now.z }; else if (e && (!t || !t.hero)) t = { x: e.x, y: height(e.x, e.z), z: e.z }; } const O = g.powers.ogre; if (!t || g.time < q.readyAt) return; if (O && t !== foe ? Math.hypot(t.x - O.x, t.z - O.z) < 4 : O && Math.hypot(foe.x - O.x, foe.z - O.z) < 4) return;
    const B = S[q.k], [yaw, pitch] = shootAt(s, t, B.speedShot, B.off, q.k === 'ballista' ? 'great' : 'bolt', S.mount.high); if (Math.abs(yaw) < 1.5) g.machines.loose(q, s, yaw, pitch, true);
  }
  function stepLadders() { for (const c of carry) { if (holeOpen(w)) { c.done = true; for (const s of c.men) s.role = 'foot'; continue; } c.men = c.men.filter((s) => s.alive); const t = N['foot' + c.i], there = c.men.filter((s) => Math.hypot(t.x - s.x, t.z + 0.6 - s.z) < 2); if (!there.length) c.at = 0; else if (!c.at) c.at = g.time + S.ladder.raise * (there.length > 1 ? 1 : 1.8); else if (g.time >= c.at) { g.machines.raise(c.i); c.done = true; for (const s of c.men) s.role = 'foot'; } if (w.ladders[c.i]) c.done = true; } carry = carry.filter((c) => !c.done && c.men.length); }
  o.step = (dt) => {
    if (g.time >= waveAt) { waveAt = g.time + A.wave; wave(); } stepLadders();
    for (const s of g.soldiers.slice()) { if (!s.alive) continue; if (g.time >= s.thinkAt) { s.thinkAt = g.time + 0.3 + g.rnd() * 0.2; think(s); } const b = s.b; act(s);
      if (b.climbing >= 0) { s.input.x = 0; s.input.z = -1; } else for (const q of g.soldiers) if (q !== s && q.team === s.team) { const dx = s.x - q.x, dz = s.z - q.z, d = Math.hypot(dx, dz); if (d < 0.7 && d > 0.001 && Math.abs(q.y - s.y) < 1.5 && s.role !== 'ram') { s.input.x += dx / d * (0.7 - d) * 1.2; s.input.z += dz / d * (0.7 - d) * 1.2; } }
      s.input.pace = g.time < s.slowUntil ? S.oil.slow : 1; const y = b.y, x0 = b.x, z0 = b.z; for (let i = 0; i < 2; i++) Physics.step(b, s.input, w, null, dt / 2); sync(s); if (!b.grounded) s.peak = Math.max(s.peak ?? y, b.y); else { if (s.peak - b.y > S.fall.free) g.hurt(s, (s.peak - b.y - S.fall.free) * S.fall.each, null, 'fall'); s.peak = b.y; }
      const moving = Math.hypot(s.input.x, s.input.z) > 0.3; s.vx = (b.x - x0) / dt; s.vz = (b.z - z0) / dt; if (moving && Math.hypot(b.x - x0, b.z - z0) < 0.2 * dt && b.climbing < 0) { s.stuck = (s.stuck || 0) + dt; if (s.stuck > 0.6) { s.on = null; const a = g.rnd() * 6.283; b.vx += Math.sin(a) * 3; b.vz += Math.cos(a) * 3; if (s.stuck > 1) { b.vy = Math.max(b.vy, 4.5); b.grounded = false; s.stuck = 0.2; } } } else s.stuck = 0;
      if (s.want !== undefined) s.yaw += clamp(angle(s.want - s.yaw), -8 * dt, 8 * dt); if (!s.drawing) s.pitch *= 0.8; }
  };
  const f2 = (v) => Math.round(v * 100) / 100, K = ['sword', 'spear', 'bowman'];
  o.snapshot = () => g.soldiers.map((s) => [s.id, f2(s.x), f2(s.y), f2(s.z), f2(s.yaw), f2(s.pitch), (s.b.grounded ? 1 : 0) | (s.drawing ? 2 : 0) | (g.time - s.swingAt < 0.12 ? 4 : 0) | (s.b.climbing >= 0 ? 8 : 0) | (s.team === att ? 16 : 0) | (g.time < s.burnUntil ? 64 : 0) | (s.role === 'lad' ? 128 : 0), Math.ceil(s.hp / A.health * 100), K.indexOf(s.kind) * 4 + s.v, f2(s.size)]);
  o.carrying = () => carry.map((c) => c.men.map((s) => s.id)); return o;
}
module.exports = { createSoldiers, N };
