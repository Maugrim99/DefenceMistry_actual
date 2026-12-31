'use strict';
// Checks the first-person rules: who faces where, what can be hit, and that top-down matches are unchanged.
// Run with: node sus-test/rules.js
const assert = require('assert');
const load = require('./load');
const { SETTINGS } = load;

function match(view, extra = {}) {
  const { Game, run } = load();
  Game.start({ ...SETTINGS, view, role: 'imp', ...extra }, [{ name: 'Me', color: 0 }]);
  const start = Game.drain().find((e) => e.e === 'start');
  Game.state = 'play';
  const me = Game.players[0], victim = Game.players.find((p) => p.role === 'crew');
  // Everyone else far away, the victim just to the right.
  for (const p of Game.players) if (p !== me && p !== victim) { p.x = 200; p.y = 200; }
  me.killCd = 0;
  victim.x = me.x + 40; victim.y = me.y;
  return { Game, run, me, victim, start };
}
const pos = (Game, me, yaw) => Game.handle(0, { t: 'pos', x: me.x, y: me.y, f: 1, m: 0, tp: me.tp, yaw });
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };

test('the start event and snapshots carry the view and yaw', () => {
  const { Game, me, start } = match('first');
  assert.equal(start.settings.view, 'first');
  pos(Game, me, 1.25);
  assert.equal(Game.snapshot(0).ps[0][10], 1.25);
});
test('top-down snapshots stay as they were', () => {
  const { Game, start } = match('top');
  assert.equal(start.settings.view, 'top');
  assert.equal(Game.snapshot(0).ps[0].length, 10);
});
test('bad yaws are ignored', () => {
  const { Game, me } = match('first');
  pos(Game, me, 0.5);
  for (const bad of [NaN, Infinity, 'x', null, undefined, {}]) { pos(Game, me, bad); assert.equal(me.yaw, 0.5); }
  pos(Game, me, 1e9);
  assert(Math.abs(me.yaw) < 7);
});
test('first person: no kill behind you, a kill in front', () => {
  const { Game, me, victim } = match('first');
  pos(Game, me, Math.PI);
  Game.handle(0, { t: 'kill' });
  assert(victim.alive);
  pos(Game, me, 0.3);
  Game.handle(0, { t: 'kill' });
  assert(!victim.alive);
});
test('top-down: facing never matters', () => {
  const { Game, me, victim } = match('top');
  pos(Game, me, Math.PI);
  Game.handle(0, { t: 'kill' });
  assert(!victim.alive);
});
test('bots do not see what is behind them in first person', () => {
  for (const view of ['first', 'top']) {
    const { Game, me, victim } = match(view);
    victim.yaw = Math.PI; assert(Game.canSee(victim, me));
    victim.yaw = 0; assert.equal(Game.canSee(victim, me), view === 'top');
  }
});
test('hypnosis needs aiming, decoys keep their facing', () => {
  const { Game, me, victim } = match('first', { powers: true });
  me.yaw = Math.PI; assert.equal(Game.hypnoTarget(me), null);
  me.yaw = 0; assert.equal(Game.hypnoTarget(me), victim);
  me.yaw = 2; Game.addFake(me, 'decoy', 45);
  assert.equal(Game.snapshot(0).fk[0][8], 2);
});
test('a whole bot match runs in first person on every map', () => {
  for (const map of ['ship', 'frost', 'magma']) {
    const { Game } = load();
    Game.start({ ...SETTINGS, map, view: 'first', powers: true }, []);
    for (let i = 0; i < 60 * 60 * 20 && Game.state !== 'end'; i++) { Game.update(0.05); Game.drain(); }
    assert.equal(Game.state, 'end');
    for (const p of Game.players) assert(isFinite(p.yaw));
  }
});
// ---------- flashlights and blackouts ----------
const torch = (Game, on) => Game.handle(0, { t: 'torch', on });
const run = (Game, sec) => { const ev = []; for (let i = 0; i < sec * 20; i++) { Game.update(0.05); ev.push(...Game.drain()); } return ev; };
// Nobody but me and the victim, standing in the middle of the biggest room.
function dark(extra = {}) {
  const m = match('first', { role: 'crew', ...extra }), { Game, me } = m;
  m.other = Game.players[1];
  const room = m.run('MAP.rooms.reduce((a, b) => (a.w * a.h > b.w * b.h ? a : b))'), y = (room.y + room.h - 1.5) * 40;
  for (const p of Game.players) p.torch = false;
  me.x = (room.x + 1.5) * 40; me.y = y; me.yaw = 0; m.other.y = y; m.other.yaw = Math.PI;
  Game.lights = 0.26;
  return m;
}
test('the battery drains, runs out and fills up again', () => {
  const { Game, me } = match('first', { role: 'crew', powerCuts: false });
  torch(Game, 1); assert(me.torch); assert.equal(Game.snapshot(0).ps[0][8] & 4, 4);
  Game.updateTorches(20); assert(me.torch && Math.abs(me.charge - 0.5) < 0.01);
  assert.equal(Game.snapshot(0).me.ch, 0.5);
  Game.updateTorches(21); assert(!me.torch && me.charge === 0);
  torch(Game, 1); assert(!me.torch);
  Game.updateTorches(10); torch(Game, 1); assert(me.torch);
  torch(Game, 0); assert(!me.torch);
});
test('no flashlight from above, when dead, in a vent, camouflaged or in a meeting', () => {
  { const { Game, me } = match('top'); torch(Game, 1); assert(!me.torch); }
  for (const [k, v] of [['alive', false], ['inVent', 'x'], ['camo', 2]]) {
    const { Game, me } = match('first'); torch(Game, 1); assert(me.torch);
    me[k] = v; Game.updateTorches(0.05); assert(!me.torch); torch(Game, 1); assert(!me.torch);
  }
  const { Game, me } = match('first'); torch(Game, 1); Game.startMeeting(me, 'emergency', null); assert(!me.torch); torch(Game, 1); assert(!me.torch);
});
test('in the dark, only what is close or lit can be seen', () => {
  const { Game, me, other } = dark();
  other.x = me.x + 60; assert(Game.canSee(me, other), 'close by');
  other.x = me.x + 200; assert(!Game.canSee(me, other), 'too far without light');
  me.torch = true; assert(Game.canSee(me, other), 'in my beam');
  me.yaw = 0.9; assert(!Game.canSee(me, other), 'beside my beam');
  me.torch = false; other.torch = true; assert(Game.canSee(me, other), 'holding a light');
  Game.lights = 1; other.torch = false; assert(Game.canSee(me, other), 'lights on');
});
test('light does not go through walls, and does not reach further than normal sight', () => {
  const { Game, me, other, run } = dark();
  me.torch = true; other.torch = true; other.x = me.x + 345; assert(!Game.canSee(me, other));
  other.x = me.x + 200; run('Nav.los = () => false'); assert(!Game.canSee(me, other));
});
test('power cuts come and go by themselves', () => {
  const { Game } = match('first', { role: 'crew', players: 8 });
  Game.players.forEach((p) => { p.isBot = false; }); // nobody does anything
  const ev = run(Game, 111).filter((e) => e.e === 'cut');
  assert.equal(ev[0].on, 1);
  const all = ev.concat(run(Game, 25).filter((e) => e.e === 'cut'));
  assert.equal(all[1].on, 0); assert(Game.lights > 0.9 || Game.cut > 0);
});
test('no power cut during a sabotage, when switched off, or from above', () => {
  for (const [view, extra, sab] of [['first', { powerCuts: false }], ['top', {}], ['first', {}, true]]) {
    const { Game } = match(view, { role: 'crew', ...extra });
    Game.players.forEach((p) => { p.isBot = false; });
    if (sab) { Game.sab.cooldown = 0; assert(Game.startSabotage('lights')); }
    assert.equal(run(Game, 200).filter((e) => e.e === 'cut').length, 0);
    assert(sab ? Game.lights < 0.4 : Game.lights > 0.99);
  }
});
test('a lights sabotage takes over from a power cut, and a meeting ends one', () => {
  const { Game, me } = match('first'); Game.cut = 10; Game.lights = 0.26; Game.sab.cooldown = 0;
  Game.startSabotage('lights'); assert.equal(Game.cut, 0); assert.equal(Game.sab.type, 'lights');
  const b = match('first').Game; b.cut = 10; b.lights = 0.26; b.startMeeting(b.players[0], 'emergency', null); assert.equal(b.cut, 0); assert.equal(b.lights, 1);
});
test('clones copy their owner\'s flashlight, decoys keep it as it was', () => {
  const { Game, me } = match('first', { powers: true }); me.torch = true;
  const d = Game.addFake(me, 'decoy', 45), c = Game.addFake(me, 'clone', 45);
  me.torch = false; Game.updateTorches(0.05); assert(d.torch && !c.torch);
  assert.deepEqual([...Game.snapshot(0).fk.map((f) => f[9])], [1, 0]);
});
// ---------- crew clues ----------
const step = (Game, s) => { for (let i = 0; i < Math.round(s / 0.05); i++) Game.updateClues(0.05); };
const kill = (extra = {}, view = 'first') => { const m = match(view, extra); m.Game.kill(m.me, m.victim); return m; };
test('a kill leaves blood for 10 seconds and a racing heart for 20', () => {
  const { Game, me } = kill();
  const bit = () => Game.snapshot(0).ps[0][8] & 8;
  assert(bit()); assert.equal(Game.snapshot(0).me.hs[3], 20);
  step(Game, 9.8); assert(bit()); step(Game, 0.4); assert(!bit());
  assert(me.racing > 9); step(Game, 10); assert.equal(me.racing, 0);
});
test('a vent, a disguise or camouflage does not hide the blood, and a meeting washes it off', () => {
  const { Game, me, run } = kill({ powers: true });
  const bit = () => !!(Game.snapshot(1).ps[0][8] & 8);
  Game.enterVent(me, run("MAP").vents[0]); assert(bit()); me.inVent = null;
  me.look = 3; me.lookT = 9; assert(bit()); me.look = -1; me.camo = 2; assert(bit()); me.camo = -1;
  Game.startMeeting(me, 'emergency', null);
  assert(!bit() && me.racing === 0);
});
test('the sensor feels people in vents, not ghosts or decoys, and never says who', () => {
  const { Game, me, victim } = match('first', { powers: true });
  victim.x = me.x + 100; assert.equal(Game.sensor(me)[0], 8);
  victim.inVent = 'x'; assert.equal(Game.sensor(me)[0], 8); victim.inVent = null;
  victim.alive = false; Game.addFake(me, 'decoy', 45); assert.equal(Game.sensor(me)[0], 0);
  victim.alive = true; victim.racing = 5; assert.deepEqual([...Game.snapshot(0).me.hs], [8, 1, 0, 0]);
  victim.x = me.x + 250; assert.deepEqual([...Game.sensor(me)], [4, 0, 0, 0]);
  me.alive = false; assert.deepEqual([...Game.sensor(me)], [0, 0, 0, 0]);
  assert(!JSON.stringify(Game.snapshot(1)).includes('racing'));
});
test('only sensors close to a death flatline, whatever the cause', () => {
  for (const how of ['knife', 'shot', 'snake']) {
    const { Game, me, victim } = match('first');
    const near = Game.players.find((p) => p !== me && p !== victim), far = Game.players.find((p) => ![me, victim, near].includes(p));
    near.x = victim.x + 300; near.y = victim.y; far.x = victim.x + 500; far.y = victim.y;
    if (how === 'snake') { Game.spawnSpecimen(); Game.specimenKill(victim); } else Game.kill(me, victim, how);
    assert.equal(Game.sensor(near)[2], 1); assert.equal(Game.sensor(far)[2], 0);
    assert.equal(me.blood > 0, how === 'knife');
    step(Game, 2.1); assert.equal(Game.sensor(near)[2], 0);
  }
});
test('the helmet camera shows the disguise, only for a reported body', () => {
  const run = (type) => {
    const { Game, me, victim } = match('first'), mask = Game.players.find((p) => p !== me && p !== victim && p.role === 'crew');
    me.look = mask.id; me.lookT = 20; Game.kill(me, victim); Game.drain();
    Game.startMeeting(mask, type, type === 'report' ? Game.bodies[0] : null);
    return { ev: Game.drain().find((e) => e.e === 'meeting'), mask, me };
  };
  const { ev, mask } = run('report');
  assert.equal(ev.helmet.look, mask.id); assert(!('killer' in ev.helmet));
  assert(!('helmet' in run('emergency').ev));
});
test('no clues from above or when switched off', () => {
  for (const [view, extra] of [['top', {}], ['first', { clues: false }]]) {
    const { Game, me, victim } = kill(extra, view), s = Game.snapshot(0);
    assert.equal(s.ps[0][8] & 8, 0); assert(!('hs' in s.me)); assert(!Game.bodies[0].helmet);
    Game.startMeeting(me, 'report', Game.bodies[0]); assert(!('helmet' in Game.drain().find((e) => e.e === 'meeting')));
  }
});
console.log(`${n} tests passed`);
