// Ties everything together: input, your own creature, the camera, messages from the server and the screens.
import { createScene } from './scene.js';
import { connect, send, serverTime, hearTime, store } from './net.js';
const { S, KINDS, WATER, sizeOf, healthOf, makeWorld, breakSolid, rockAt, floorAt, lavaAt } = Shared;
const $ = (id) => document.getElementById(id);
const canvas = $('view'), touch = matchMedia('(pointer: coarse)').matches;

// How much to draw: 'auto' picks by device, and steps down by itself if the game runs slowly.
const quality = ['high', 'low'].includes(store.read(localStorage, 'prehuntedGraphics')) ? store.read(localStorage, 'prehuntedGraphics') : 'auto';
let scene;
try { scene = createScene(canvas, quality === 'auto' ? !touch : quality === 'high'); } catch { status('This game needs 3D graphics (WebGL), which this browser has switched off.'); }

let room = null, world = null, seconds = 0, me = null, body = Physics.createBody(), epoch = 0, placed = false, heldBy = null, simulated = 0, sentAt = 0, erupted = false, counted = '';
let alpha = null, avenged = null, rumble = null, hoovesAt = 0, herd = [];
let snaps = [], prey = [], bushes = [], poses = new Map(), watching = null, spotNow = { x: 0, y: 0, z: 0 }, harm = 0, readyAttack = 0, readySpecial = 0, stepAt = 0;
const input = { x: 0, z: 0, jump: false, look: 0 }, camera = { yaw: 0, pitch: -0.25 };
const person = (id) => room && room.people.find((p) => p.id === id), nameOf = (id) => person(id)?.name || 'Someone';
const playing = () => room && room.phase === 'playing' && world;
const alive = () => playing() && placed && me && me.alive;
const canAct = () => alive() && serverTime() >= 0 && $('panel').hidden;
const C = () => S.creatures[body.kind];

function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
function button(text, onclick, cls) { const b = el('button', text, cls); b.type = 'button'; b.onclick = onclick; return b; }
function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
function feed(text) {
  const line = el('div', text);
  $('feed').append(line);
  while ($('feed').children.length > (touch ? 3 : 5)) $('feed').firstChild.remove();
  setTimeout(() => line.remove(), 5000);
}
let bigTimer = 0;
function big(text, small, ms = 2000) {
  $('big').replaceChildren(text, ...(small ? [el('small', small)] : []));
  clearTimeout(bigTimer);
  if (ms) bigTimer = setTimeout(() => $('big').replaceChildren(), ms);
}

// ---------- Sound ----------
let audio = null;
const wakeAudio = () => { try { audio ||= new AudioContext(); audio.resume(); } catch { /* no sound, no problem */ } };
addEventListener('pointerdown', wakeAudio); addEventListener('keydown', wakeAudio);
function sound(from, to, long, type = 'triangle', loud = 0.12) {
  if (!audio || audio.state !== 'running' || loud < 0.004) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.001, t + long);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + long);
}
const loud = (p, full = 0.14, far = 45) => (p ? full * Math.max(0, 1 - Math.hypot(p.x - spotNow.x, p.z - spotNow.z) / far) : 0); // quieter further away

// ---------- Messages ----------
const HOW = { bite: 'bitten by', chomp: 'chomped by', rock: 'flattened by a rock from', spear: 'speared by', arrow: 'shot by', charge: 'trampled by', horns: 'gored by', dive: 'struck down by', claws: 'clawed by', peck: 'pecked by', brace: 'ran onto the spear of' };
const ALONE = { lava: 'burned in the lava', meteor: 'was hit by a meteor', fire: 'burned', fall: 'fell too far', croc: 'was dragged under by a crocodile', mammoth: 'was trampled by mammoths' };
const PUSHED = { lava: 'into the lava', meteor: 'into a meteor', fire: 'into the fire', fall: 'from a height', croc: 'into a crocodile’s jaws', mammoth: 'into a stampede' };
// What each stage brings (the second, third and fourth).
const POWER = {
  spear: ['Bronze spear tips', 'Steel spear tips', 'Fully grown'], bow: ['Bronze arrow tips', 'Steel arrow tips', 'Fully grown'],
  rex: ['Bigger, tougher and stronger', 'New power: Chomp! Your bite breaks trees and stones', 'Fully grown'], trike: ['Your charge lasts longer', 'Your charge lasts even longer', 'Fully grown, with the longest charge'],
  ptero: ['Bigger, tougher and stronger', 'New power: Bombardment! Fly low over a stone to pick up a rock', 'Fully grown, with a bigger blast'],
};
const NEXT = { spear: ['bronze tips', 'steel tips'], bow: ['bronze tips', 'steel tips'], rex: ['a stronger bite', 'Chomp'], trike: ['a longer charge', 'an even longer charge'], ptero: ['a stronger dive', 'Bombardment'] };
function receive(m) {
  switch (m.type) {
    case 'room': room = m; if (m.phase !== 'playing') { world = m.phase === 'over' ? world : null; placed = false; } render(); return;
    case 'news': feed(m.text); return;
    case 'world':
      hearTime(m.now, true);
      world = makeWorld(m.seed, m.players); seconds = m.seconds; bushes = m.bushes; snaps = []; prey = []; poses = new Map(); me = null; placed = false; watching = null; erupted = m.now >= seconds * S.volcano.at; counted = ''; heldBy = null;
      scene.setWorld(world); m.items.forEach(scene.addItem); m.meteors.forEach(scene.addMeteor); m.fires.forEach(scene.addFire);
      for (const id of m.broken) { const s = breakSolid(world, id); if (s) scene.smash(s, true); }
      alpha = m.alpha; avenged = rumble = null; herd = [];
      $('feed').replaceChildren(); $('big').replaceChildren(); render();
      return;
    case 'me': me = m; body.rock = !!m.rock; readyAttack = m.attackAt; readySpecial = m.specialAt; return;
    case 'place': {
      const energy = body.energy, fresh = !m.vx && !m.vz && (!placed || body.kind !== m.kind);
      body = Object.assign(Physics.createBody(m.kind, m.stage), { x: m.x, y: m.y, z: m.z, yaw: m.yaw, vx: m.vx, vy: m.vy, vz: m.vz, energy: fresh ? 1 : energy, slide: m.vx || m.vz ? 0.5 : 0, air: m.vy ? 1 : 0, rock: !!me?.rock && !fresh });
      epoch = m.epoch; placed = true; simulated = serverTime();
      if (fresh) { camera.yaw = m.yaw; camera.pitch = -0.25; drawFrom = 0; heldBy = null; if (serverTime() > 0) { big(`You are a ${S.creatures[m.kind].name}!`, null, 1500); sound(330, 660, 0.25); } }
      return;
    }
    case 'knock': Physics.knock(body, m.vx, m.vy, m.vz, m.stun); scene.shake(0.8); return;
    case 'slow': body.slow = m.seconds; return;
    case 's':
      hearTime(m.now);
      snaps.push({ now: m.now, at: new Map(m.p.map((q) => [q[0], q])), crocs: m.c, herd: m.h || [] }); if (snaps.length > 20) snaps.shift();
      if (m.a) prey = m.a;
      return;
    case 'top':
      $('top5').replaceChildren(...m.list.map(([id, n], i) => { const li = el('li', null, id === room.you ? 'you' : ''); li.append(el('span', `${i + 1}. ${id === alpha ? '👑 ' : ''}${nameOf(id)}`), el('span', String(n))); return li; }));
      left = m.left; return;
    case 'shot': scene.addShot(m); if (m.kind === 'rock') { sound(900, 250, 0.9, 'sine', loud(m, 0.07)); return; } scene.act(m.by, 'throw'); sound(m.kind === 'arrow' ? 700 : 420, 180, 0.15, 'triangle', loud(m, 0.09)); return;
    case 'shotEnd': { const rock = m.rock; scene.endShot(m); if (rock) { sound(110, 30, 0.6, 'sawtooth', loud(m, 0.28, 55)); if (loud(m, 1, 30) > 0.2) scene.shake(loud(m, 1.1, 30)); } return; }
    case 'broke': { const s = breakSolid(world, m.id); if (s) { scene.smash(s, false, poses.get(m.by)); sound(s.look === 'tree' ? 260 : 120, 40, 0.5, 'sawtooth', loud(s, 0.26, 55)); sound(900, 90, 0.25, 'square', loud(s, 0.06, 40)); if (loud(s, 1, 28) > 0.2) scene.shake(loud(s, 1, 28)); } return; }
    case 'alpha':
      alpha = m.id;
      if (m.id === room.you) { big('You are the Alpha!', 'Everyone can see your crown', 2200); sound(520, 1040, 0.5, 'triangle', 0.12); } else if (m.id) feed(`👑 ${nameOf(m.id)} is the Alpha`);
      return;
    case 'revenge': avenged = m.id; return;
    case 'rumble': rumble = m; return;
    case 'gored': { const y = world.height(m.x, m.z); if (m.by === room.you) { number({ kind: 'trike', x: m.x, y: y + 1, z: m.z }, m.amount); sound(520, 780, 0.08, 'sine', 0.1); } scene.puff(m.x, y + 2.2, m.z, '#fff', 0.8); return; }
    case 'mammothDead': {
      scene.fallen(m); sound(170, 40, 1.2, 'sawtooth', loud(m, 0.26, 70)); if (loud(m, 1, 40) > 0.2) scene.shake(0.7);
      const who = m.by.map((id) => (id === room.you ? 'you' : nameOf(id))), text = who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : who[0];
      if (text) feed(`${text[0].toUpperCase()}${text.slice(1)} brought down a mammoth`); if (m.by.includes(room.you)) big('Mammoth down!', null, 1500);
      return;
    }
    case 'act':
      scene.act(m.id, m.act);
      if (m.act === 'roar') { const p = poses.get(m.id); sound(130, 45, 1.3, 'sawtooth', loud(p, 0.3, 80)); sound(190, 60, 1.1, 'square', loud(p, 0.08, 80)); if (loud(p, 1, 40) > 0.3) scene.shake(0.7); }
      else if (m.act === 'swing' || m.act === 'dive') sound(240, 110, 0.12, 'sawtooth', loud(poses.get(m.id), 0.06));
      else if (m.act === 'charge') sound(90, 160, 0.5, 'sawtooth', loud(poses.get(m.id), 0.14));
      return;
    case 'hit': {
      const p = poses.get(m.id);
      scene.hurt(m.id);
      if (m.id === room.you) { harm = Math.min(1, harm + 0.35 + m.amount / 90); sound(180, 60, 0.2, 'square', 0.12); } else if (m.by === room.you) { number(p, m.amount); sound(520, 780, 0.08, 'sine', 0.1); }
      return;
    }
    case 'nip': scene.puff(m.x, world.height(m.x, m.z) + 0.7, m.z, '#fff', 0.7); return;
    case 'die': {
      const mine = m.id === room.you, who = mine ? 'You' : nameOf(m.id);
      scene.puff(m.x, m.y + 1, m.z, '#fff6d8', 2.4, 0.7); sound(260, 40, 0.6, 'sawtooth', loud(m, 0.14));
      feed(m.by && HOW[m.how] ? `${who} ${m.how === 'brace' ? '' : mine ? 'were ' : 'was '}${HOW[m.how]} ${m.by === room.you ? 'you' : nameOf(m.by)}` : m.by ? `${m.by === room.you ? 'You' : nameOf(m.by)} drove ${mine ? 'you' : nameOf(m.id)} ${PUSHED[m.how]}` : `${who} ${mine ? ALONE[m.how].replace(/^was/, 'were') : ALONE[m.how]}`);
      if (mine) { placed = false; heldBy = null; } else if (m.by === room.you) { const got = avenged === m.id; big(got ? 'Revenge!' : m.alpha ? 'You beat the Alpha!' : `You beat ${nameOf(m.id)}!`, [m.alpha && `${S.alpha.times} times the points`, got && `+${S.revenge} for getting even`].filter(Boolean).join(', ') || null, 1900); if (got) sound(300, 1200, 0.5, 'square', 0.07); avenged = null; }
      return;
    }
    case 'grew': { const mine = m.id === room.you; if (mine) { body.stage = m.stage; big('You grew!', POWER[body.kind][m.stage - 1], 2600); sound(260, 880, 0.5); } else if (m.stage === 3) feed(`${nameOf(m.id)} is fully grown`); return; }
    case 'ate': { const p = poses.get(m.id); if (p) scene.puff(p.x, p.y + 1, p.z, '#7ff0a8', 1); if (m.id === room.you) sound(300, 500, 0.12, 'sine', 0.1); return; }
    case 'item': scene.addItem(m); return;
    case 'gone': scene.removeItem(m.id); return;
    case 'bush': bushes[m.i] = m.until; return;
    case 'meteor': scene.addMeteor(m); return;
    case 'lunge': { sound(300, 60, 0.4, 'sawtooth', loud(m, 0.2)); for (let i = 0; i < 6; i++) scene.puff(m.x + Math.sin(i) * 1.4, WATER + 0.4, m.z + Math.cos(i) * 1.4, '#e6f8ff', 1.4, 0.7); return; }
    case 'crocDead': feed(m.by ? `${m.by === room.you ? 'You' : nameOf(m.by)} beat a crocodile` : 'A crocodile was beaten'); return;
    case 'held':
      if (m.by === room.you) body.carrying = true; else if (m.by != null || body.carrying) body.carrying = false;
      if (m.id !== room.you) return;
      heldBy = m.by;
      if (m.by) { big(m.croc ? 'A crocodile has you!' : 'You’ve been grabbed!', `${touch ? 'Tap Attack' : 'Click'} quickly to break free`, 3500); scene.shake(1); } else $('big').replaceChildren();
  }
}
let left = 0;
function number(p, n) { // a damage number that floats up
  const at = p && scene.project(p.x, p.y + S.creatures[p.kind].size[1] * 0.8, p.z);
  if (!at) return;
  const e = el('div', String(n));
  Object.assign(e.style, { position: 'fixed', zIndex: 2, left: `${at.x + (Math.random() - 0.5) * 30}px`, top: `${at.y}px`, font: '800 24px system-ui', color: '#ffd95a', textShadow: '0 2px 0 #2d2118, 0 0 4px #2d2118', pointerEvents: 'none' });
  document.body.append(e);
  e.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-50px)', opacity: 0 }], { duration: 800 }).onfinish = () => e.remove();
}

// ---------- Screens ----------
function graphics() {
  const row = el('div', 'Graphics:', 'row'); row.style.alignItems = 'center';
  for (const [k, text] of [['auto', 'Automatic'], ['high', 'High'], ['low', 'Low']]) row.append(button(text, () => { if (k === quality) return; store.write(localStorage, 'prehuntedGraphics', k); location.reload(); }, k === quality ? 'on' : ''));
  return row;
}
function help() {
  const d = el('details', null, 'help'), dl = el('dl');
  const rows = touch ? [['Move', 'left stick'], ['Look', 'drag anywhere'], ['Buttons', 'attack, special, jump. Hold attack to draw the bow']]
    : [['Move', 'WASD or arrow keys'], ['Look', 'mouse (click the game first)'], ['Attack', 'left click or F. Hold to draw the bow'], ['Special', 'right click, Q or E'], ['Jump', 'Space. Flaps your wings as a pterodactyl']];
  for (const k of KINDS) { const c = S.creatures[k]; rows.push([`${c.icon} ${c.name}`, `${c.attack}. ${c.special}. ${c.note}`]); }
  for (const [a, b] of [...rows, ['Growing', 'eat meat, or bushes as a triceratops. Beating other players counts too. You start small again after dying'], ['Hiding', 'hunters and landed pterodactyls disappear in tall grass and ferns after standing still for a second. Moving, attacking, getting hurt or company within a step or two gives you away. It does not work in the last minute'], ['Stones', 'hunters can jump up the stepped stones, out of reach of a triceratops but not of a T. rex'], ['Water', 'a crocodile lurks in every lake. You won’t see it coming, so keep your distance'], ['Growing powers', 'hunters get bronze, then steel tips. At the third stage a T. rex can Chomp through trees and stones, and a pterodactyl can pick up rocks from stones and drop them. A triceratops charges for longer'], ['The Alpha', 'whoever has the most points wears a crown everyone can see, and cannot hide. Beating them pays triple'], ['Revenge', `a red mark shows who beat you last. Get them back for ${S.revenge} extra points`], ['Mammoths', 'when the ground shakes, get out of the way, up a tall stone or into the air. Bring one down together for points and a lot of meat'], ['Volcano', 'erupts when 60% of the match is over. Lava closes in and meteors fall. In the last minute nobody comes back'], ['Winning', 'the highest score at the end']]) dl.append(el('dt', a), el('dd', b));
  d.append(el('summary', 'How to play'), dl);
  return d;
}
function results() {
  const t = el('table'), head = el('tr');
  for (const h of ['', 'Name', 'Score', 'Beaten', 'Meals']) head.append(el('th', h));
  t.append(head, ...room.results.map((r, i) => {
    const tr = el('tr', null, r.id === room.you ? 'you' : ''), name = el('td'), dot = el('i'), p = person(r.id);
    dot.style.background = p?.color || '#999'; name.append(dot, (p?.name || 'Left the game') + (r.survivor ? ' (last one standing)' : ''));
    tr.append(el('td', String(i + 1)), name, ...[r.score, r.kills, r.meals].map((v) => el('td', String(v))));
    return tr;
  }));
  return t;
}
function awards() {
  const ul = el('ul', null, 'awards');
  for (const a of room.awards || []) { const li = el('li', null, a.id === room.you ? 'you' : ''); li.append(el('b', a.title), el('span', `${a.id === room.you ? 'You' : nameOf(a.id)}: ${a.text}`)); ul.append(li); }
  return ul.children.length ? [el('h2', 'Awards'), ul] : [];
}
function render() {
  const panel = $('panel'), host = room.hostId === room.you, here = room.people.filter((p) => p.online), parts = [];
  $('hud').hidden = !playing(); $('touch').hidden = !(touch && playing()); document.body.classList.toggle('touching', touch);
  if (room.phase !== 'playing') {
    if (document.pointerLockElement) document.exitPointerLock();
    $('big').replaceChildren(); $('next').hidden = $('watching').hidden = $('aim').hidden = $('hiding').hidden = $('foe').hidden = true;
    if (room.phase === 'over') { const w = room.results[0]; parts.push(el('h1', w.id === room.you ? 'You win!' : `${nameOf(w.id)} wins!`), results(), ...awards()); } else {
      parts.push(el('h1', 'Pre-Hunted'));
      if (room.urls.length) parts.push(el('p', 'Friends on the same Wi-Fi can join at:'), ...room.urls.map((u) => el('div', u, 'url')));
    }
    const ul = el('ul', null, 'people');
    for (const p of here) { const li = el('li'), dot = el('i'); dot.style.background = p.color; li.append(dot, p.name + (p.id === room.you ? ' (you)' : '') + (p.id === room.hostId ? ' 👑' : '')); ul.append(li); }
    const length = el('div', 'Match length:', 'row'), row = el('div', null, 'row'), few = here.length < S.minPlayers;
    length.style.alignItems = 'center';
    for (const n of S.minutes) { const b = button(`${n} min`, () => send({ type: 'minutes', minutes: n }), n === room.minutes ? 'on' : ''); b.disabled = !host; length.append(b); }
    parts.push(ul, length, el('p', few ? 'You need at least 2 players.' : host ? `The volcano erupts after ${room.minutes * S.volcano.at} minutes.` : 'Waiting for the host to start.'));
    if (host) { const b = button(room.phase === 'over' ? 'Play again' : 'Start the hunt', () => send({ type: 'start' }), 'main'); b.disabled = few; row.append(b); }
    row.append(button('Back to all games', goHome));
    parts.push(row, graphics(), help());
  }
  const open = panel.querySelector('details')?.open;
  panel.replaceChildren(...parts); panel.hidden = !parts.length;
  if (open && panel.querySelector('details')) panel.querySelector('details').open = true;
}

// ---------- Input ----------
const keys = new Set();
let jumpUntil = 0, holding = false, drawFrom = 0;
const press = {
  jump() { jumpUntil = performance.now() + 160; },
  attack() { holding = true; if (canAct() && heldBy) { send({ type: 'attack', yaw: 0, pitch: 0 }); sound(200, 260, 0.05, 'square', 0.04); } },
  release() { holding = false; if (drawFrom && canAct() && body.kind === 'bow') shoot(Math.min(1, (serverTime() - drawFrom) / C().draw)); drawFrom = 0; body.drawing = false; },
  special() {
    if (!canAct() || heldBy || body.stun > 0) return;
    const now = serverTime();
    if (body.carrying || (body.rock && !body.grounded)) { report(); return send({ type: 'special' }); }
    if (body.rock || now < readySpecial || (body.kind === 'trike' && !body.grounded) || (body.kind === 'ptero' && body.grounded && !rockNear())) return;
    report(); send({ type: 'special' });
    if (body.kind === 'ptero') return; // only counts if it catches somebody
    readySpecial = now + C().specialWait;
    if (body.kind === 'trike') Physics.startCharge(body);
    else if (body.kind === 'bow') { readInput(); Physics.startRoll(body, input); drawFrom = 0; } else if (body.kind === 'spear') { body.brace = true; braceUntil = now + C().brace; }
  },
};
const rockNear = () => body.kind === 'ptero' && body.stage >= S.rock.stage && !body.rock && rockAt(world, body.x, body.y, body.z);
let braceUntil = 0;
function shoot(power = 1) {
  const a = aim();
  readyAttack = serverTime() + C().wait;
  report(); send({ type: 'attack', yaw: a.yaw, pitch: a.pitch, power });
  if (body.kind === 'ptero' && Physics.flying(body)) Physics.startDive(body, a.yaw, a.pitch);
}
function keepAttacking(now) { // holding the button attacks again as soon as you can
  body.drawing = false;
  if (body.brace && now > braceUntil) body.brace = false;
  if (!holding || !canAct() || heldBy || body.stun > 0 || body.brace || body.charge > 0 || body.roll > 0 || body.carrying || (body.rock && !body.grounded)) return;
  if (body.kind === 'bow') { if (now > readyAttack) { drawFrom ||= now; body.drawing = true; } return; }
  if (now >= readyAttack) shoot();
}
const typing = () => document.activeElement && document.activeElement.tagName === 'INPUT';
const KEYS = { Space: 'jump', KeyF: 'attack', KeyQ: 'special', KeyE: 'special' };
addEventListener('keydown', (e) => {
  if (typing() || e.ctrlKey || e.metaKey || e.altKey || !playing() || !$('panel').hidden) return;
  if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
  if (e.repeat) { if (e.code === 'Space' && body.kind === 'ptero') press.jump(); return; }
  keys.add(e.code);
  if (me?.out && /^(Space|ArrowRight|ArrowLeft)$/.test(e.code)) return switchWatched(e.code === 'ArrowLeft' ? -1 : 1);
  if (KEYS[e.code]) press[KEYS[e.code]]();
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyF') press.release(); });
addEventListener('blur', () => { keys.clear(); holding = false; drawFrom = 0; });
function look(dx, dy, k) { camera.yaw -= dx * k; camera.pitch = Math.max(-1.25, Math.min(0.5, camera.pitch - dy * k)); }
let drag = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (!playing() || !$('panel').hidden) return;
  if (me?.out) switchWatched(1);
  if (e.pointerType === 'mouse') {
    if (document.pointerLockElement === canvas) { if (e.button === 0) press.attack(); else if (e.button === 2) press.special(); return; }
    try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* dragging still works */ }
  }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (document.pointerLockElement === canvas) return look(e.movementX, e.movementY, 0.0025);
  if (!drag || drag.id !== e.pointerId) return;
  look(e.clientX - drag.x, e.clientY - drag.y, 0.006);
  drag.x = e.clientX; drag.y = e.clientY;
});
addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' && e.button === 0 && holding) press.release(); });
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => { if (drag && drag.id === e.pointerId) drag = null; });
const stick = { x: 0, y: 0, id: null };
$('stick').addEventListener('pointerdown', (e) => { stick.id = e.pointerId; $('stick').setPointerCapture(e.pointerId); moveStick(e); });
$('stick').addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) moveStick(e); });
for (const type of ['pointerup', 'pointercancel']) $('stick').addEventListener(type, (e) => { if (e.pointerId === stick.id) { Object.assign(stick, { x: 0, y: 0, id: null }); $('stick').firstElementChild.style.transform = ''; } });
function moveStick(e) {
  const r = $('stick').getBoundingClientRect(), R = r.width / 2;
  let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
  const m = Math.hypot(x, y);
  if (m > 1) { x /= m; y /= m; }
  stick.x = x; stick.y = y;
  $('stick').firstElementChild.style.transform = `translate(${x * 40}px, ${y * 40}px)`;
}
for (const b of document.querySelectorAll('#touch button')) {
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); press[b.dataset.do](); });
  if (b.dataset.do === 'attack') for (const type of ['pointerup', 'pointercancel']) b.addEventListener(type, press.release);
}
function readInput() {
  const down = (...codes) => codes.some((c) => keys.has(c));
  let f = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0) - stick.y, r = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0) + stick.x;
  const m = Math.max(1, Math.hypot(f, r)), s = Math.sin(camera.yaw), c = Math.cos(camera.yaw);
  f /= m; r /= m;
  input.x = s * f - c * r; input.z = c * f + s * r; input.look = camera.yaw;
  input.jump = performance.now() < jumpUntil;
}

// ---------- Aiming: straight ahead, or at a creature close to that line ----------
const TILT = 0.2; // the camera looks down a little, but level shots should fly level
function aim() {
  const c = C(), kind = body.kind, dive = kind === 'ptero' && Physics.flying(body), ranged = kind === 'bow' || (kind === 'spear' && me?.spears > 0);
  if (!dive && !ranged) return { yaw: c.turn && kind !== 'ptero' ? body.yaw : camera.yaw, pitch: 0, target: null };
  const k = kind === 'bow' ? 0.55 + 0.45 * Math.min(1, drawFrom ? (serverTime() - drawFrom) / c.draw : 1) : 1, speed = dive ? c.diveSpeed : kind === 'bow' ? c.arrowSpeed * k : c.throwSpeed, g = dive ? 0 : S.shots[kind === 'bow' ? 'arrow' : 'spear'].gravity;
  let best = null, bestOff = touch ? 0.24 : 0.1;
  const consider = (p, tall) => {
    const dx = p.x - body.x, dz = p.z - body.z, d = Math.hypot(dx, dz);
    if (d < 0.8 || d > (dive ? 17 : 45)) return;
    const off = Math.abs(Shared.angle(Math.atan2(dx, dz) - camera.yaw)) - 0.5 * S.creatures.spear.size[0] / d;
    if (off < bestOff + 0.4 / d) { best = { p, tall }; bestOff = off; }
  };
  for (const [id, p] of poses) if (id !== room.you && !p.safe && !p.covered) consider(p, S.creatures[p.kind].size[1] * sizeOf(p.stage));
  if (!best) for (const [, x, z, yaw] of herd) consider({ x, z, y: world.height(x, z), vx: Math.sin(yaw) * S.stampede.speed, vz: Math.cos(yaw) * S.stampede.speed }, S.stampede.tall);
  if (!best) for (const [, , x, z] of prey) consider({ x, z, y: world.height(x, z), vx: 0, vz: 0 }, 0.8);
  const from = body.y + S.creatures[kind].size[1] * sizeOf(body.stage) * 0.78;
  if (!best) return { yaw: camera.yaw, pitch: camera.pitch + (dive ? 0 : TILT), target: null };
  const { p, tall } = best, reach = (t) => Math.hypot(p.x + p.vx * t - body.x, p.z + p.vz * t - body.z);
  let time = reach(0) / speed; time = Math.hypot(reach(time), p.y - body.y) / speed; // where they will be
  const x = p.x + p.vx * time, z = p.z + p.vz * time, d = Math.hypot(x - body.x, z - body.z), rise = p.y + tall * 0.55 - (dive ? body.y : from) + g * time * time / 2;
  return { yaw: Math.atan2(x - body.x, z - body.z), pitch: Math.atan2(rise, d), target: { x: p.x, y: p.y + tall * 0.55, z: p.z } };
}

// ---------- Everyone's position, drawn slightly in the past so it moves smoothly ----------
let crocs = [];
function updatePoses(dt) {
  const at = serverTime() - 0.1, next = new Map();
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].now > at) i--;
  const a = snaps[i], b = snaps[i + 1] || a;
  if (a) {
    crocs = b.crocs;
    const k = b === a ? 0 : Math.max(0, Math.min(1, (at - a.now) / (b.now - a.now)));
    herd = b.herd.map((q) => { const p = a.herd.find((o) => o[0] === q[0]) || q; return [q[0], p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k, p[3] + Shared.angle(q[3] - p[3]) * k, q[4]]; });
    for (const [id, q] of b.at) {
      const kind = KINDS[q[6] >> 2], was = a.at.get(id), p = was && was[6] >> 2 === q[6] >> 2 ? was : q, jump = Math.hypot(q[1] - p[1], q[2] - p[2], q[3] - p[3]) > 6, u = jump ? 1 : k, f = q[5], prior = poses.get(id), old = prior && prior.kind === kind ? prior : null;
      const pose = { kind, stage: q[6] & 3, hp: q[7] / 100, x: p[1] + (q[1] - p[1]) * u, y: p[2] + (q[2] - p[2]) * u, z: p[3] + (q[3] - p[3]) * u, yaw: p[4] + Shared.angle(q[4] - p[4]) * u, vx: 0, vy: 0, vz: 0,
        grounded: !!(f & 1), dive: f & 2, stunned: f & 4, drawing: f & 8, slow: f & 16, safe: f & 32, brace: f & 64, charge: f & 128, roll: f & 256, held: f & 512, armed: f & 1024, covered: f & 4096, rock: f & 8192 };
      if (old && dt > 0 && !jump) { const s = Math.min(1, dt * 10); for (const [v, x] of [['vx', 'x'], ['vy', 'y'], ['vz', 'z']]) pose[v] = old[v] + ((pose[x] - old[x]) / dt - old[v]) * s; }
      pose.speed = Math.hypot(pose.vx, pose.vz);
      next.set(id, pose);
    }
  }
  const mine = next.get(room.you);
  if (heldBy && mine) Object.assign(body, { x: mine.x, y: mine.y, z: mine.z, yaw: mine.yaw, vx: 0, vy: 0, vz: 0 });
  else if (alive()) next.set(room.you, {
    kind: body.kind, stage: body.stage, hp: me.hp / healthOf(body.kind, body.stage), x: body.x, y: body.y, z: body.z, yaw: body.yaw, vx: body.vx, vy: body.vy, vz: body.vz, speed: Math.hypot(body.vx, body.vz), grounded: body.air < 0.1, dive: body.dive > 0, stunned: body.stun > 0.15,
    covered: mine?.covered, drawing: body.drawing, slow: body.slow > 0, safe: mine?.safe, brace: body.brace, charge: body.charge > 0, roll: body.roll > 0, held: false, armed: me.spears > 0, rock: body.rock,
  }); else next.delete(room.you);
  poses = next;
}

// ---------- Watching others ----------
const watchable = () => [...poses.keys()].filter((id) => id !== room.you);
function switchWatched(by) { const list = watchable(); if (list.length) watching = list[(list.indexOf(watching) + by + list.length) % list.length]; }

// ---------- The loop ----------
function report() {
  if (!canAct() || heldBy) return;
  const r = (v) => Math.round(v * 1000) / 1000;
  sentAt = performance.now();
  send({ type: 'm', x: r(body.x), y: r(body.y), z: r(body.z), yaw: r(body.yaw), flags: (body.grounded ? 1 : 0) | (body.dive > 0 ? 2 : 0) | (body.stun > 0.15 ? 4 : 0) | (body.drawing ? 8 : 0), epoch });
}
const VIEW = { spear: [6.2, 1.7], bow: [6.2, 1.7], rex: [11, 3.4], trike: [9.5, 2.5], ptero: [8, 1.6] }; // how far back and how high the camera is
let rustleAt = 0, last = performance.now(), slow = 0, frames = 0, hudAt = 0, away = [8, 2], shapes = '';
function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (nowMs - last) / 1000), now = serverTime();
  last = nowMs;
  if (!room || !scene) return;
  if (!world) return scene.draw({ now: 0 }, dt);
  const lava = lavaAt(world, now, seconds);
  if (alive() && !heldBy) {
    readInput();
    if (!canAct()) Object.assign(input, { x: 0, z: 0, jump: false });
    keepAttacking(now);
    const others = []; for (const [id, p] of poses) if (id !== room.you && !p.held) others.push({ x: p.x, y: p.y, z: p.z, r: S.creatures[p.kind].size[0] * sizeOf(p.stage) });
    if (now - simulated > 0.25) simulated = now - 0.25; // the tab was asleep
    while (simulated + Physics.STEP <= now) {
      const jump = input.jump;
      Physics.step(body, input, world, simulated, seconds, others);
      if (jump && !input.jump) { jumpUntil = 0; sound(body.kind === 'ptero' ? 180 : 320, body.kind === 'ptero' ? 90 : 480, 0.12, 'sine', 0.06); }
      simulated += Physics.STEP;
    }
    if (nowMs - sentAt > 45) report();
  } else simulated = now;
  updatePoses(dt);
  const list = [...poses].map(([id, p]) => ({ id, kind: p.kind, name: nameOf(id), color: person(id)?.color || '#999', mine: id === room.you })), key = list.map((p) => p.id + p.kind + p.name).join();
  if (key !== shapes) { shapes = key; scene.setPlayers(list); }

  // where the camera looks
  let who = alive() ? poses.get(room.you) || body : null;
  if (!who && me?.out) { if (!watchable().includes(watching)) { watching = null; switchWatched(1); } who = poses.get(watching); }
  if (who) {
    const far = Math.hypot(who.x - spotNow.x, who.z - spotNow.z) > 14, k = alive() || far ? 1 : Math.min(1, dt * 8), v = VIEW[who.kind || body.kind], z = sizeOf(who.stage || 0);
    for (const a of ['x', 'y', 'z']) spotNow[a] += (who[a] - spotNow[a]) * k;
    away = away.map((q, i) => q + (v[i] * z - q) * Math.min(1, dt * 4));
  }
  scene.draw({ now, look: spotNow, up: away[1], distance: away[0], yaw: camera.yaw, pitch: camera.pitch, beasts: poses, prey, crocs, herd, alpha, foe: me?.foe, me: poses.get(room.you), drop: alive() && body.rock ? { x: body.x, y: floorAt(world, body.x, body.z, body.y), z: body.z, r: S.rock.blast * (1 + S.bigger * (body.stage - S.rock.stage)) } : null, bushes, lava, last: now >= seconds - S.volcano.lastStand, landed: (m) => { sound(120, 28, 0.9, 'sawtooth', loud(m, 0.3, 60)); if (loud(m, 1, 40) > 0.2) scene.shake(loud(m, 1.2, 40)); } }, dt);

  // somebody pushing through the grass
  if (nowMs > rustleAt) { rustleAt = nowMs + 260; for (const p of poses.values()) if (p.covered && p.speed > 1) sound(2600, 900, 0.16, 'sawtooth', loud(p, 0.018, 16)); }
  // the stampede: first only the shaking ground, then hooves
  if (rumble && now > rumble.at + 1.5) rumble = null;
  if ((rumble || herd.length) && nowMs > hoovesAt) {
    hoovesAt = nowMs + 85 + Math.random() * 60; const from = herd.length ? herd.reduce((a, q) => { const d = Math.hypot(q[1] - spotNow.x, q[2] - spotNow.z); return d < a.d ? { d, x: q[1], z: q[2] } : a; }, { d: 1e9 }) : rumble, k = herd.length ? 1 : Math.max(0.15, 1 - (rumble.at - now) / S.stampede.rumble);
    const v = herd.length ? loud(from, 1, 55) : k * Math.max(0.35, loud(from, 1, 130)); sound(75 + Math.random() * 30, 32, 0.13, 'sine', 0.24 * v); sound(48, 28, 0.2, 'triangle', 0.16 * v); scene.shake(0.55 * v);
    if (rumble && now > rumble.at - 0.7) for (let i = 0; i < 2; i++) { const a = (Math.random() - 0.5) * 9, d = Math.hypot(rumble.x, rumble.z) || 1; const x = rumble.x + rumble.z / d * a, z = rumble.z - rumble.x / d * a; scene.puff(x, world.height(x, z) + 1 + Math.random() * 3, z, '#c4ab82', 3 + Math.random() * 2, 1.6); }
  }
  // heavy footsteps nearby
  if (nowMs > stepAt) { stepAt = nowMs + 420; for (const [id, p] of poses) if (p.kind === 'rex' && p.grounded && p.speed > 2) { const v = loud(p, 0.16, 28); sound(62, 34, 0.2, 'sine', id === room.you ? 0.07 : v); if (id !== room.you && v > 0.06) scene.shake(v); } }
  const ranged = canAct() && !heldBy && (body.kind === 'bow' || (body.kind === 'spear' && me.spears > 0) || (body.kind === 'ptero' && Physics.flying(body))), a = ranged && aim(), at = a && (a.target ? scene.project(a.target.x, a.target.y, a.target.z) : scene.project(body.x + Math.sin(a.yaw) * Math.cos(a.pitch) * 25, body.y + 1.4 + Math.sin(a.pitch) * 25, body.z + Math.cos(a.yaw) * Math.cos(a.pitch) * 25));
  $('aim').hidden = !at;
  if (at) { $('aim').style.left = `${at.x}px`; $('aim').style.top = `${at.y}px`; $('aim').className = a.target ? 'on' : ''; }
  const inLava = alive() && Math.hypot(body.x, body.z) > lava.edge && body.grounded;
  harm = Math.max(inLava ? 0.5 : 0, harm - dt * 1.6); $('harm').style.opacity = Math.min(0.85, harm);
  // which way to go for revenge
  const foe = alive() && me.foe && poses.get(me.foe), seen = foe && scene.project(foe.x, foe.y + 1.5, foe.z), off = foe && !(seen && seen.x > 30 && seen.x < innerWidth - 30 && seen.y > 0 && seen.y < innerHeight);
  $('foe').hidden = !off;
  if (off) { const side = Shared.angle(camera.yaw - Math.atan2(foe.x - body.x, foe.z - body.z)), x = Math.sin(side), y = -Math.cos(side); $('foe').style.left = `${50 + x * 40}%`; $('foe').style.top = `${50 + y * 30}%`; $('foe').firstElementChild.style.transform = `rotate(${side}rad)`; }
  if (nowMs - hudAt > 90) { hudAt = nowMs; hud(now, lava); }
  // Slow device: draw less. Only judged while the game is running and the tab is in front.
  if (dt < 0.1) { slow += dt; if (++frames === 90) { if (slow / 90 > 0.03 && quality === 'auto') scene.lighten(); slow = frames = 0; } }
}
const clock = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const scale = (e, k) => { e.style.transform = `scaleX(${Math.max(0, Math.min(1, k))})`; };
function hud(now, lava) {
  if (!playing()) return;
  const stand = seconds - S.volcano.lastStand, final = now >= stand;
  $('clock').className = lava.erupting ? 'hot' : '';
  $('clock').firstChild.textContent = now < 0 ? 'Get ready' : clock(seconds - now);
  $('clock').lastChild.textContent = final ? `Last stand: ${left} left` : lava.erupting ? (lava.moving ? 'Lava is closing in!' : lava.at < 1e6 ? `Lava moves in ${clock(lava.at - now)}` : 'The lava has stopped') : `Eruption in ${clock(seconds * S.volcano.at - now)}`;
  if (now < 0) { const n = String(Math.ceil(-now)); if (counted !== n) { counted = n; big(n, body.kind && placed ? `You are a ${C().name}` : null, 1100); sound(440, 440, 0.1, 'square', 0.04); } } else if (counted !== 'go') { counted = 'go'; if (now < 2) { big('Hunt!', null, 900); sound(440, 880, 0.3); } }
  if (lava.erupting && !erupted) { erupted = true; big('The volcano erupts!', 'Get away from the edge', 4000); scene.shake(3); sound(70, 25, 2.5, 'sawtooth', 0.3); }
  if (final && counted !== 'stand') { counted = 'stand'; if (now < seconds - 3) big('Last stand!', 'From now on, nobody comes back', 3500); }
  if (!me) return;
  const on = alive(), mine = on && body.grounded && !heldBy && now >= 0 && !final && S.hide.kinds.includes(body.kind) && Math.hypot(body.x, body.z) < lava.edge && body.y < world.height(body.x, body.z) + 0.5 && Shared.coverAt(world, body.x, body.z);
  $('hiding').hidden = !mine; $('hiding').className = me.hidden ? 'on' : ''; $('hiding').textContent = alpha === room.you ? 'The Alpha can’t hide' : me.hidden ? 'Hidden. Nobody can see you' : 'Stand still to hide';
  $('card').hidden = $('moves').hidden = !on;
  if (on) {
    const c = C(), most = healthOf(body.kind, body.stage), grow = S.grow[body.stage + 1];
    $('kind').textContent = `${c.icon} ${c.name}`;
    scale($('health').firstElementChild, me.hp / most); $('health').lastElementChild.textContent = `Health ${me.hp}`; $('health').classList.toggle('low', me.hp < most * 0.3);
    $('energy').hidden = body.kind !== 'ptero'; scale($('energy').firstElementChild, body.energy);
    $('growth').textContent = grow ? `Stage ${body.stage + 1} of 4. ${grow - me.growth} more ${body.stage < 2 ? `for ${NEXT[body.kind][body.stage]}` : 'to grow'}` : 'Fully grown';
    const chomp = body.kind === 'rex' && body.stage >= S.chomp.stage, tips = c.throwSpeed || c.arrowSpeed ? S.tips.names[body.stage] : '', stoneBy = !body.carrying && rockNear();
    const show = (id, name, small, wait, whole) => { const e = $(id); scale(e.children[0], wait / whole); e.children[1].textContent = name; e.children[2].textContent = small; };
    const draw = body.kind === 'bow' && drawFrom ? Math.min(1, (now - drawFrom) / c.draw) : 0;
    show('attack', body.kind === 'spear' ? `Spears: ${me.spears}${me.spears ? '' : ` (new in ${Math.max(0, Math.ceil(me.emptyAt + c.newSpear - now))} s)`}` : draw ? `Drawing ${Math.round(draw * 100)}%` : chomp ? (now >= me.chompAt ? 'Chomp ready!' : `Chomp in ${Math.ceil(me.chompAt - now)}`) : 'Left click', chomp ? 'Bites through trees, stones and frills' : tips ? `${tips} tips. ${c.attack}` : c.attack, draw || readyAttack - now, draw ? 1 : c.wait);
    show('special', body.carrying || body.rock ? 'Right click to drop' : stoneBy && readySpecial <= now ? 'Right click: take a rock' : readySpecial > now ? `Ready in ${Math.ceil(readySpecial - now)}` : 'Right click', body.rock ? 'The rock lands in the red circle' : c.special, readySpecial - now, c.specialWait);
    if (touch) { document.querySelector('[data-do=special]').className = readySpecial > now ? 'wait' : ''; document.querySelector('[data-do=special]').textContent = body.carrying || body.rock ? 'Drop' : stoneBy ? 'Rock' : { spear: 'Brace', bow: 'Roll', rex: 'Roar', trike: 'Charge', ptero: 'Grab' }[body.kind]; document.querySelector('[data-do=jump]').textContent = body.kind === 'ptero' ? 'Flap' : 'Jump'; document.querySelector('[data-do=attack]').textContent = heldBy ? 'Struggle' : { spear: me.spears ? 'Throw' : 'Punch', bow: 'Shoot', rex: 'Bite', trike: 'Horns', ptero: Physics.flying(body) ? 'Dive' : 'Peck' }[body.kind]; }
  }
  // what you'll be next, and how it plays
  const wait = !me.alive && !me.out && me.next;
  $('next').hidden = !wait;
  if (wait) {
    const c = S.creatures[me.next], key = me.next + Math.ceil(me.backAt - now);
    if ($('next').dataset.key !== key) { $('next').dataset.key = key; $('next').replaceChildren(el('h2', `${c.icon} Next: ${c.name}`), el('p', `Attack: ${c.attack}.`), el('p', `Special: ${c.special}.`), el('p', c.note), el('b', `Back in ${Math.max(1, Math.ceil(me.backAt - now))}`)); }
  }
  $('watching').hidden = !me.out;
  if (me.out) $('watching').textContent = watching ? `You’re out. Watching ${nameOf(watching)}. ${touch ? 'Tap' : 'Press Space'} for someone else.` : 'You’re out for this match.';
}
requestAnimationFrame(frame);

// ---------- Joining ----------
$('name').value = store.read(localStorage, 'name') || '';
$('join').onsubmit = (e) => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name || !scene) return;
  store.write(localStorage, 'name', name); store.write(sessionStorage, 'prehuntedName', name);
  $('name').blur(); $('join').hidden = true;
  connect(name, receive, status);
};
function goHome() { if (!playing() || me?.out || confirm('Leave the hunt and go back to all games?')) { store.write(sessionStorage, 'prehuntedName', ''); location.href = '/'; } }
$('join').append(graphics());
document.querySelector('.home').onclick = goHome;
$('leave').onclick = goHome;
const back = store.read(sessionStorage, 'prehuntedName'); // refreshed: go straight back in
if (back) { $('name').value = back; $('join').requestSubmit(); }
