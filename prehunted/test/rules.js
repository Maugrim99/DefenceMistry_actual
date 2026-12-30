'use strict';
// node prehunted/test/rules.js
const { createGame } = require('../game');
const { S, KINDS, makeWorld, lavaAt, healthOf, random, sizeOf } = require('../public/shared');
const Physics = require('../public/physics');
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok   ' : 'FAIL ', what); };
// A match with the given creatures standing in a row, two metres apart unless told otherwise, all facing +z.
function match(kinds, { gap = 2, seconds = 600, time = 5 } = {}) {
  const log = [], g = createGame({ seconds, players: Math.max(2, kinds.length), seed: 7, emit: (type, data, to) => log.push({ type, to, ...data }) });
  g.world.solids.length = 0; g.world.lakes.length = 0; g.crocs.list.length = 0; g.prey.list.length = 0; g.world.height = () => 0; g.volcano.nextAt = 1e9;
  g.time = time;
  const p = kinds.map((k, i) => { const q = g.addPlayer(i + 1, 'P' + i); g.spawn(q, k); Object.assign(q, { x: 0, z: i * gap, y: 0, yaw: 0, safeUntil: 0 }); q.trail.length = 0; return q; });
  return { g, p, log };
}
const run = (g, s) => { for (let t = 0; t < s - 1e-9; t += 0.05) g.step(0.05); };
const near = (a, b, by = 0.6) => Math.abs(a - b) < by;

{ // valley
  for (const n of [2, 6, 12, 20]) {
    const w = makeWorld(n * 31, n);
    let tight = 0; // two solids too close for the largest dinosaur
    w.solids.forEach((a, i) => w.solids.forEach((b, j) => { if (j > i && Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r < 2 * 1.2 * sizeOf(3) + 0.2) tight++; }));
    check(!tight && w.lakes.length >= 1 && w.bushes.length > 5, `${n} players: water, bushes, and room for the largest dinosaur everywhere`);
    let least = 1e9, steady = true, before = 1e9;
    for (let t = 0; t <= 300; t += 0.5) { const e = lavaAt(w, t, 300).edge; if (e > before + 1e-6) steady = false; before = e; least = Math.min(least, e); }
    check(steady && near(least, w.end, 0.1) && lavaAt(w, 179, 300).edge > w.R && lavaAt(w, 200, 300).edge < w.R, 'the lava only ever closes in, from 60% of the match');
  }
}
{ // the draw
  const g = createGame({ seconds: 600, players: 8, seed: 3, rnd: random(5) }), ps = Array.from({ length: 8 }, (_, i) => g.addPlayer(i + 1, 'P' + i));
  g.time = 5;
  check(ps.filter((p) => p.kind === 'rex').length <= 2, 'no more than a quarter are T. rexes');
  const seen = [ps[0].kind]; let most = 0;
  for (let i = 0; i < 14; i++) { g.time += 10; for (const p of ps) { p.next = null; g.spawn(p); } seen.push(ps[0].kind); most = Math.max(most, ps.filter((p) => p.kind === 'rex').length); }
  check(most <= 2 && KINDS.every((k) => seen.includes(k)), 'everyone gets to be every creature');
  const lone = createGame({ seconds: 600, players: 2, seed: 3 }), a = lone.addPlayer(1, 'A'); lone.addPlayer(2, 'B');
  const five = [a.kind]; for (let i = 0; i < 9; i++) { lone.players.get(2).kind = 'bow'; a.next = null; lone.spawn(a); five.push(a.kind); }
  check(new Set(five.slice(0, 5)).size === 5 && new Set(five.slice(5)).size === 5, 'all five before any repeats');
}
{ // spears
  const { g, p: [a, b] } = match(['spear', 'rex'], { gap: 8 });
  check(g.attack(1, { yaw: 0, pitch: 0 }) && a.spears === 1, 'throws a spear'); run(g, 0.7);
  check(near(b.hp, 260 - 44) && near(a.score, 66), 'which hits, and big game pays 50% more');
  check([...g.items.values()].some((i) => i.k === 'spear'), 'the spear lies there');
  run(g, 0.3); g.attack(1, { yaw: 1.5, pitch: 0 }); run(g, 1); check(a.spears === 0, 'both gone');
  const s = [...g.items.values()].find((i) => i.k === 'spear'); a.x = s.x; a.z = s.z; run(g, 0.1); check(a.spears === 1, 'picked up again');
  a.spears = 0; a.emptyAt = g.time; for (const i of g.items.values()) i.dies = 0; run(g, S.creatures.spear.newSpear + 0.2); check(a.spears === 1, 'or a new one after a while');
  const m = match(['spear', 'bow'], { gap: 2 }); m.g.attack(1, { yaw: 0, pitch: 0 }); check(near(m.p[1].hp, 110 - 20) && m.p[0].spears === 2, 'jabs up close and keeps the spear');
  check(!m.g.attack(1, { yaw: 0, pitch: 0 }), 'attacks need a wait');
}
{ // bow
  const { g, p: [, b] } = match(['bow', 'rex'], { gap: 15 });
  g.attack(1, { yaw: 0, pitch: 0.02, power: 1 }); run(g, 0.8); check(near(b.hp, 230), 'a fully drawn arrow'); const hp = b.hp;
  run(g, 1); g.attack(1, { yaw: 0, pitch: 0, power: 1 }); run(g, 0.36); g.attack(1, { yaw: 0, pitch: 0.02, power: 1 }); run(g, 1.2);
  check(hp - b.hp > 30 && hp - b.hp < 58, 'claiming full power without the time to draw does not work');
  const m = match(['rex', 'bow'], { gap: 3 }); m.g.special(2); m.g.attack(1, { yaw: 0, pitch: 0 }); check(m.p[1].hp === 110, 'nothing hits a rolling hunter');
}
{ // T. rex
  const { g, p: [a, b, c], log } = match(['rex', 'bow', 'spear'], { gap: 4 });
  g.attack(1, { yaw: 0, pitch: 0 }); check(near(b.hp, 70) && c.hp === 125, 'bites the nearest');
  a.yaw = Math.PI; g.time += 3; g.attack(1, { yaw: 0, pitch: 0 }); check(near(b.hp, 70), 'only in front, whatever the browser claims');
  g.special(1); check(log.filter((m) => m.type === 'slow').length === 2, 'the roar slows the others');
}
{ // triceratops
  const { g, p: [a, b] } = match(['spear', 'trike'], { gap: 8 });
  b.yaw = Math.PI; g.attack(1, { yaw: 0, pitch: 0 }); run(g, 0.7); check(near(b.hp, 260 - 44 * 0.3), 'the frill blocks most from the front');
  b.yaw = 0; const hp = b.hp; g.time += 2; g.attack(1, { yaw: 0, pitch: 0 }); run(g, 0.7); check(near(hp - b.hp, 55), 'and the rear is its weak spot');
  const m = match(['trike', 'bow'], { gap: 2.3 }); m.g.special(1); run(m.g, 0.05); check(near(m.p[1].hp, 55) && m.log.some((q) => q.type === 'knock' && q.to === 2), 'a charge hurts and shoves'); run(m.g, 0.3); check(near(m.p[1].hp, 55), 'once each');
  const k = match(['trike', 'spear'], { gap: 2.3 }); k.p[1].yaw = Math.PI; k.g.special(2); k.g.special(1); run(k.g, 0.05); check(near(k.p[0].hp, 210) && k.p[1].hp === 125 && k.p[0].chargeUntil <= k.g.time, 'a braced spear stops it');
  a.hp = 1; g.time += 1; const back = match(['trike', 'spear'], { gap: 2.3 }); back.g.special(2); back.g.special(1); run(back.g, 0.05); check(back.p[1].hp < 125, 'but only from the front');
}
{ // pterodactyl
  const { g, p: [a, b, c], log } = match(['ptero', 'bow', 'rex'], { gap: 2 });
  Object.assign(a, { y: 8, onGround: false, flags: 0 }); check(!g.special(1), 'too high to grab');
  a.y = 3; check(g.special(1) && b.heldBy === 1 && near(b.hp, 95), 'grabs a hunter'); a.y = 12; g.step(0.05); check(near(b.y, 10.1, 0.1), 'and carries them');
  check(!g.move(2, { x: 0, y: 0, z: 0, yaw: 0, flags: 1, epoch: b.epoch }), 'who cannot walk away');
  g.special(1); check(!b.heldBy && log.filter((m) => m.type === 'place' && m.to === 2).pop().y > 9, 'dropped from up there');
  g.move(2, { x: b.x, y: 0, z: b.z, yaw: 0, flags: 1, epoch: b.epoch }); check(b.hp < 95 - 30, 'which hurts');
  const m = match(['ptero', 'bow'], { gap: 1 }); Object.assign(m.p[0], { y: 3, onGround: false }); m.g.special(1); let n = 0; while (m.p[1].heldBy && n < 20) { run(m.g, 0.15); m.p[0].onGround = false; m.g.attack(2, { yaw: 0, pitch: 0 }); n++; } check(n > 2 && n < 11, `struggling helps (${n} pulls)`);
  const r = match(['ptero', 'rex'], { gap: 1 }); Object.assign(r.p[0], { y: 3, onGround: false }); check(!r.g.special(1), 'a T. rex is too heavy');
  g.time += 9; Object.assign(a, { x: 0, y: 3, z: 3, onGround: false }); const hp = c.hp; g.attack(1, { yaw: 0, pitch: -0.7 }); a.y = 1; run(g, 0.05); check(near(hp - c.hp, 60), 'a dive hurts');
  // wing energy, with the real movement
  const w = makeWorld(1, 6), body = Physics.createBody('ptero'), input = { x: 0, z: 0, jump: true, look: 0 }; body.y = w.height(0, 0); let flaps = 0;
  for (let t = 0; t < 8; t += Physics.STEP) { const e = body.energy; input.look = t; input.jump = true; Physics.step(body, input, w, t, 600, []); if (body.energy < e - 0.05) flaps++; }
  check(flaps >= 9 && flaps <= 14 && body.y - w.height(body.x, body.z) <= S.creatures.ptero.ceiling + 0.01, `wings tire (${flaps} flaps)`);
}
{ // growing, points, coming back
  const { g, p: [a, b, c] } = match(['rex', 'bow', 'trike'], { gap: 3 });
  for (let i = 0; i < 3; i++) g.eat(a); check(a.stage === 1 && a.hp === healthOf('rex', 1) && a.score === 15, 'three meals make you grow');
  g.attack(1, { yaw: 0, pitch: 0 }); check(near(b.hp, 110 - 44), 'and hit harder');
  b.stage = 2; b.hp = 5; b.bag = []; g.time += 3; const s = a.score; g.attack(1, { yaw: 0, pitch: 0 });
  check(!b.alive && near(a.score - s, 5 + 50 + 50) && b.stage === 0 && b.next && b.next !== 'bow', 'a kill pays more for a bigger victim, who loses their growth');
  check([...g.items.values()].filter((i) => i.k === 'meat').length === 5, 'and leaves meat');
  const kind = b.next; run(g, S.respawnSeconds + 0.1); check(b.alive && b.kind === kind && b.safeUntil > g.time, 'back as the announced creature, safe for a moment');
  const hp = b.hp; g.hurt(b, 50, a, 'bite', a); check(b.hp === hp, 'really safe'); g.attack(2, { yaw: 0, pitch: 0, power: 1 }); check(b.safeUntil <= g.time, 'until they attack');
  const meat = match(['spear', 'trike']); meat.p[0].hp = 50; meat.g.addItem('meat', 0, 0.5, 9); meat.g.addItem('meat', 0, 2.5, 9); run(meat.g, 0.1); check(meat.p[0].hp > 65 && meat.p[1].meals === 0, 'meat heals, but not a triceratops');
  meat.g.world.bushes[0] = { x: 0, z: 3, y: 0 }; meat.g.bushes[0] = 0; run(meat.g, 0.1); check(meat.p[1].meals === 1 && meat.g.bushes[0] > meat.g.time, 'which eats bushes');
  void c;
}
{ // lava and meteors
  const { g, p: [a, b, c] } = match(['spear', 'bow', 'rex'], { seconds: 300, time: 262 });
  const R = g.lava().edge; Object.assign(a, { x: 0, z: R + 3 }); run(g, 2); check(a.hp < 100 && a.hp > 60, `lava burns (${125 - a.hp} in 2 s)`);
  b.hp = 5; b.hurtBy = 3; b.hurtAt = g.time; Object.assign(b, { x: R + 2, z: 0 }); const s = c.score; run(g, 0.6); check(!b.alive && c.score === s + 50 && b.out, 'whoever drove them in gets the points, and a death in the last stand is final');
  a.z = 0; run(g, 6); check(!b.alive, 'no coming back');
  g.hurt(a, 999, c, 'bite'); check(g.phase === 'over' && g.results.find((r) => r.id === 3).survivor && c.score >= s + 200, 'the last one standing gets a bonus');
  const m = match(['spear', 'bow', 'ptero'], { gap: 9 }); m.g.volcano.drop(0, 0); check(m.log.some((q) => q.type === 'meteor' && near(q.at - m.g.time, 2, 0.05)), 'meteors are announced 2 s ahead');
  Object.assign(m.p[2], { x: 0, z: 0.5, y: 12, onGround: false }); run(m.g, 1.9); check(m.p[0].hp === 125, 'not yet'); run(m.g, 0.2); check(near(m.p[0].hp, 45, 1) && m.p[1].hp === 110 && m.p[2].hp === 135, 'then hit hard, but only close by'); run(m.g, 2); check(m.p[0].hp < 40, 'and leave a fire');
  const many = match(['spear', 'bow']); many.g.volcano.nextAt = 0; many.p[0].safeUntil = 1e9; let close = 0; const q = many.p[0]; many.g.living().forEach((p) => { p.x = p.z = 0; }); for (let i = 0; i < 300; i++) { many.g.volcano.nextAt = many.g.time; many.g.volcano.step(); } close = many.g.volcano.meteors.filter((x) => Math.hypot(x.x - q.x, x.z - q.z) < S.meteor.clear - 0.1).length; check(many.g.volcano.meteors.length > 200 && !close, 'never aimed at somebody who has just come back');
  const late = createGame({ seconds: 300, players: 6, seed: 11 }); late.time = 225; let bad = 0; for (let i = 0; i < 200; i++) { const at = late.clearSpot(0.85); if (Math.hypot(at.x, at.z) > late.lava().next) bad++; } check(!bad, 'nobody comes back in the lava');
}
{ // crocodiles
  const make = (kind, other = 'bow') => { const log = [], g = createGame({ seconds: 600, players: 4, seed: 21, emit: (type, data, to) => log.push({ type, to, ...data }) }); g.volcano.nextAt = 1e9; g.prey.list.length = 0; g.crocs.list.length = 1; g.world.solids.length = 0; g.time = 10; const l = g.world.lakes[0], p = g.addPlayer(1, 'A'), q = g.addPlayer(2, 'B'); g.spawn(p, kind); g.spawn(q, other); p.safeUntil = 0; q.safeUntil = 0; const at = (x, d) => { x.x = l.x + l.shore + d; x.z = l.z; x.y = g.world.height(x.x, x.z); }; Object.assign(q, { x: -l.x, z: -l.z }); return { g, l, p, q, log, at, c: g.crocs.list[0] }; };
  let k = make('spear'); k.at(k.p, 7); run(k.g, 8); check(!k.log.some((m) => m.type === 'ripples'), 'a crocodile leaves you alone a little way off');
  k.at(k.p, 1); while (!k.log.some((m) => m.type === 'ripples')) run(k.g, 0.05); k.at(k.p, 8); run(k.g, 3); check(k.p.hp === 125 && !k.p.heldBy, 'step back at the ripples and you are safe');
  k = make('spear'); k.at(k.p, 1); run(k.g, 2.6); check(k.p.heldBy && k.p.hp < 125, 'stay and it takes you'); const d0 = Math.hypot(k.p.x - k.l.x, k.p.z - k.l.z); run(k.g, 1); check(Math.hypot(k.p.x - k.l.x, k.p.z - k.l.z) < d0, 'into the water');
  run(k.g, 2.5); check(!k.p.alive, 'and that is the end of a hunter who does nothing');
  k = make('spear'); k.at(k.p, 1); while (!k.p.heldBy) run(k.g, 0.05); let n = 0; while (k.p.heldBy && n < 40) { run(k.g, 0.15); k.g.attack(1, { yaw: 0, pitch: 0 }); n++; } check(k.p.alive && !k.p.heldBy && k.p.safeUntil > k.g.time, `struggling gets you out (${n} taps, ${Math.round(k.p.hp)} health left)`);
  const r = make('rex'); r.at(r.p, 1.5); while (!r.p.heldBy) run(r.g, 0.05); let m = 0; while (r.p.heldBy && m < 40) { run(r.g, 0.15); r.g.attack(1, { yaw: 0, pitch: 0 }); m++; } check(m < n, `a T. rex sooner (${m})`);
  k = make('bow', 'spear'); k.at(k.p, 1); while (!k.p.heldBy) run(k.g, 0.05); Object.assign(k.q, { x: k.c.x + 1.5, z: k.c.z, y: k.c.y }); k.g.attack(2, { yaw: -Math.PI / 2, pitch: 0 }); k.g.time += 1; k.g.attack(2, { yaw: -Math.PI / 2, pitch: 0 }); check(!k.p.heldBy, 'or a friend can beat it off');
  k.g.crocs.hurt(Object.assign(k.c, { state: 2 }), 999, k.q); check(!k.c.hp && k.q.score >= S.croc.reward && k.g.items.size >= 4, 'it can be beaten, for points and meat'); run(k.g, S.croc.backAfter + 1); check(k.c.hp > 0, 'another moves in later');
  k = make('ptero'); k.at(k.p, -2); k.p.y = 6; k.p.onGround = false; run(k.g, 5); check(!k.p.heldBy, 'it cannot reach a pterodactyl in the air');
}
{ // cheating and nonsense
  const { g, p: [a], log } = match(['spear', 'bow'], { gap: 20 }); run(g, 0.5);
  const say = (o) => g.move(1, { x: a.x, y: 0, z: a.z, yaw: 0, flags: 1, epoch: a.epoch, ...o });
  check(say({ x: 0.3 }), 'a normal step'); check(!say({ x: 30 }) && a.x < 1 && log.some((m) => m.type === 'place' && m.to === 1), 'no teleporting');
  check(!say({ y: 9 }), 'no flying hunters'); check(!say({ x: NaN }) && !say({ y: undefined }), 'nonsense is ignored'); check(!say({ epoch: 0 }), 'nor old messages');
  let far = 0; const x0 = a.x; for (let i = 0; i < 100; i++) { run(g, 0.05); far += say({ x: a.x + 0.7 }) ? 1 : 0; } check(a.x - x0 < 7 * 1.25 * 5 + 7, 'nor running at double speed');
  check(g.attack(1, {}) === false && g.attack(99, { yaw: 0, pitch: 0 }) === false, 'bad attacks do nothing');
  g.drop(1); check(g.phase === 'over', 'the match ends when only one player is left');
}
{ // movement: nobody gets stuck, sinks or leaves, whatever their size
  const rnd = random(99); let sunk = 0, left = 0, stuck = 0, steps = 0;
  for (const kind of KINDS) for (const stage of [0, 3]) for (let n = 0; n < 6; n++) {
    const w = makeWorld(n * 7 + 1, [2, 8, 20][n % 3]), b = Physics.createBody(kind, stage), input = { x: 0, z: 0, jump: false, look: 0 };
    b.x = (rnd() - 0.5) * w.R; b.z = (rnd() - 0.5) * w.R; b.y = w.height(b.x, b.z) + 1;
    let a = rnd() * 6.28, from = null;
    for (let i = 0; i < 120 * 40; i++) {
      if (i % 240 === 0) { // two seconds in one direction, then a new one
        if (from && kind !== 'ptero') { steps++; if (Math.hypot(b.x - from.x, b.z - from.z) < 0.3 && Math.hypot(b.x, b.z) < w.R - 3) stuck++; }
        a = rnd() * 6.28; from = { x: b.x, z: b.z };
      }
      input.x = Math.sin(a); input.z = Math.cos(a); input.look = a; input.jump = rnd() < 0.01;
      Physics.step(b, input, w, 0, 600, []);
      if (b.y < w.height(b.x, b.z) - 0.05) sunk++;
      if (Math.hypot(b.x, b.z) > w.R) left++;
      if (!Number.isFinite(b.x + b.y + b.z)) { sunk += 1e6; break; }
    }
  }
  check(!sunk && !left, 'nobody sinks into the ground or leaves the valley');
  check(stuck < steps * 0.02, `nobody stays stuck: ${stuck} of ${steps} walks ended where they began (straight at a trunk)`);
}
console.log(failed ? `\n${failed} FAILED` : '\nall good');
process.exit(failed ? 1 : 0);
