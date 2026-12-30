// Ties everything together: input, your own character, the camera, messages from the server and the screens.
import { createScene } from './scene.js';
import { connect, send, serverTime, hearTime, store } from './net.js';
const { S } = Shared;
const $ = (id) => document.getElementById(id);
const canvas = $('view');

let scene;
try { scene = createScene(canvas); } catch { status('This game needs 3D graphics (WebGL), which this browser has switched off.'); }

let room = null, show = null, course = null, courseKey = '', items = { weapon: null, ammo: 0, shield: false, shieldUntil: 0, shieldLeft: 0 };
let tiles = new Map(), boxes = [], snaps = [], epoch = 0, placed = false, simulated = 0, sentAt = 0, watching = null, watchSpot = null, finishedAt = 0;
const body = Physics.createBody(), input = { x: 0, z: 0, jump: false, dive: false };
const camera = { yaw: 0, pitch: -0.3 };
// How far the camera looks down when aiming level: further in arenas, where the floor matters most.
const rest = () => (course && (course.tiles || course.beam) ? 0.6 : 0.3);
const touch = matchMedia('(pointer: coarse)').matches;

const me = () => room && room.people.find((p) => p.id === room.you);
const person = (id) => room && room.people.find((p) => p.id === id);
const isHost = () => room && room.hostId === room.you;
const canMove = () => placed && show && show.phase === 'play' && me() && me().in && me().finished == null && !me().out;
const isIn = () => placed && show && (show.phase === 'play' || show.phase === 'intro') && me() && me().in && me().finished == null && !me().out;

function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
function button(text, onclick, cls) { const b = el('button', text, cls); b.type = 'button'; b.onclick = onclick; return b; }
function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
function feed(text) {
  const line = el('div', text);
  $('feed').append(line);
  while ($('feed').children.length > 5) $('feed').firstChild.remove();
  setTimeout(() => line.remove(), 5000);
}
let bigTimer = 0;
function big(text, small, ms = 1600) {
  $('big').replaceChildren(text, ...(small ? [el('small', small)] : []));
  clearTimeout(bigTimer);
  if (ms) bigTimer = setTimeout(() => $('big').replaceChildren(), ms);
}

// ---------- Sound ----------
let audio = null;
function sound(notes, type = 'triangle', step = 0.09, loud = 0.12) {
  if (!audio || audio.state !== 'running') return;
  notes.forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * step;
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + 0.14);
    g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.17);
  });
}
const wakeAudio = () => { try { audio ||= new AudioContext(); audio.resume(); } catch { /* no sound, no problem */ } };
addEventListener('pointerdown', wakeAudio); addEventListener('keydown', wakeAudio);

// ---------- Messages ----------
function receive(m) {
  switch (m.type) {
    case 'room':
      room = m;
      if (m.phase === 'lobby') { show = null; course = null; courseKey = ''; placed = false; }
      if (scene) scene.setPlayers(m.people.map((p) => ({ id: p.id, name: p.name, color: p.color, mine: p.id === m.you })));
      return render();
    case 'show': {
      hearTime(m.now, !show);
      show = m;
      tiles = new Map(m.tiles); boxes = m.boxes;
      const key = `${m.round}/${m.seed}`;
      if (key !== courseKey) {
        courseKey = key;
        course = Shared.makeCourse(m.kind, m.seed);
        if (scene) scene.setCourse(course, m.seed);
        snaps = []; placed = false; watching = null; watchSpot = null; finishedAt = 0;
        Object.assign(camera, { yaw: 0, pitch: -rest() });
      }
      if (m.phase === 'play' && serverTime() - m.startAt < 1) { big('Go!', null, 900); sound([523, 784], 'square', 0.1, 0.06); }
      return render();
    }
    case 'place':
      Physics.place(body, m);
      epoch = m.epoch; placed = true; simulated = serverTime();
      Object.assign(camera, { yaw: m.yaw, pitch: -rest() });
      return;
    case 's': hearTime(m.now); snaps.push({ now: m.now, at: new Map(m.p.map((p) => [p[0], p])) }); if (snaps.length > 40) snaps.shift(); return;
    case 'items':
      if ((m.weapon && m.weapon !== items.weapon) || (m.shield && !items.shield)) sound([660, 990]);
      items = m;
      return renderItems();
    case 'box': boxes[m.i] = m.backAt; return;
    case 'tile': tiles.set(m.i, m.at); return;
    case 'shot': if (scene) scene.addShot(m); sound([m.kind === 'bomb' ? 180 : 420], 'square', 0.1, 0.04); return;
    case 'boom':
      if (scene) scene.boom(m);
      sound([m.kind === 'bomb' ? 90 : 240], 'sawtooth', 0.1, 0.05);
      for (const [id, result] of m.hits) {
        if (m.by === room.you) feed(result === 'blocked' ? `${person(id)?.name}'s shield blocked it` : `You hit ${person(id)?.name}!`);
        else if (id === room.you) feed(result === 'blocked' ? `Your shield blocked ${person(m.by)?.name}` : `${person(m.by)?.name} hit you`);
      }
      return;
    case 'hit':
      if (m.stun || m.vy) Physics.knock(body, m.vx, m.vy, m.vz, m.stun);
      if (m.slow) body.slow = m.slow;
      if (scene) scene.shake(1);
      return;
    case 'finished':
      feed(`${person(m.id)?.name} finished in place ${m.place} (${m.took.toFixed(1)} s)`);
      if (m.id === room.you) { finishedAt = performance.now(); big('You made it!', `Place ${m.place}`, 2500); sound([523, 659, 784, 1046]); }
      return;
    case 'out':
      feed(`${person(m.id)?.name} fell`);
      if (m.id === room.you) { big('You fell!', null, 2000); sound([330, 220, 160], 'sawtooth', 0.14, 0.06); }
      return;
    case 'fell': if (m.id === room.you) sound([300, 200]); return;
    case 'news': feed(m.text); return;
  }
}

// ---------- Screens ----------
function peopleList(list, note) {
  const ul = el('ul', null, 'people');
  for (const p of list) {
    const li = el('li'), dot = el('i');
    dot.style.background = p.color;
    li.append(dot, p.name + (p.id === room.you ? ' (you)' : '') + (note ? note(p) : ''));
    if (!p.online) li.className = 'gone';
    ul.append(li);
  }
  return ul;
}
function help() {
  const d = el('details', null, 'help'), dl = el('dl');
  d.append(el('summary', 'How to play'));
  const rows = touch
    ? [['Move', 'left stick'], ['Look', 'drag anywhere'], ['Buttons', 'jump, dive, shoot, shield']]
    : [['Move', 'WASD or arrow keys'], ['Look', 'mouse (click the game first)'], ['Jump', 'Space'], ['Dive', 'Shift or E'], ['Shoot', 'left click or F'], ['Shield', 'Q or right click']];
  for (const [a, b] of [...rows, ['? boxes', 'give a weapon or a shield'], ['Shield', 'covers your back: it stops shots from behind for 10 seconds or 3 hits'], ['Weapons', 'unlock 5 seconds into each round']]) dl.append(el('dt', a), el('dd', b));
  d.append(dl);
  return d;
}
function startButton(text) {
  const b = button(text, () => send({ type: 'start' }), 'main');
  b.disabled = room.people.filter((p) => p.online).length < room.needed;
  return b;
}
function render() {
  if (!room) return;
  const panel = $('panel'), parts = [];
  if (room.phase === 'lobby') {
    parts.push(el('h1', 'Tumble Crown'), el('p', 'Friends on the same Wi-Fi can join at:'), ...(room.urls.length ? room.urls : [location.href]).map((u) => el('div', u, 'url')), peopleList(room.people));
    const few = room.people.filter((p) => p.online).length < room.needed, row = el('div', null, 'row');
    parts.push(el('p', few ? 'You need at least 2 players.' : isHost() ? 'Everyone here? Start the show.' : 'Waiting for the host to start.', 'muted'));
    if (isHost()) row.append(startButton('Start the show'));
    row.append(button('Back to all games', goHome));
    parts.push(row, help());
  } else if (show && show.phase === 'results') {
    const list = (yes) => show.results.filter((r) => r.through === yes).map((r) => ({ r, ...(person(r.id) || { name: 'Someone', color: '#ccc' }) }));
    const mine = show.results.find((r) => r.id === room.you), out = list(false);
    parts.push(el('h2', mine ? (mine.through ? 'You’re through!' : 'Knocked out') : `${show.name}: results`), el('small', out.length ? 'Going through' : 'Everyone goes through'));
    parts.push(peopleList(list(true), (p) => (p.r.took != null ? ` ${p.r.took.toFixed(1)} s` : '')));
    if (out.length) parts.push(el('small', 'Knocked out'), peopleList(out));
    parts.push(el('p', `${person(show.results[0].id)?.name || 'The winner'} starts the next round with a shield.`, 'muted'));
  } else if (show && show.phase === 'over') {
    const w = person(show.winner);
    parts.push(el('h1', !w ? 'Show over' : w.id === room.you ? '👑 You win the crown!' : `👑 ${w.name} wins the crown!`), peopleList(room.people));
    const row = el('div', null, 'row');
    if (isHost()) row.append(startButton('Play again'), button('Back to the lobby', () => send({ type: 'lobby' })));
    else parts.push(el('p', 'Waiting for the host.', 'muted'));
    parts.push(row);
    if (show.winner === room.you) sound([523, 659, 784, 1046, 1318]);
  }
  const opened = panel.querySelector('details')?.open;
  panel.replaceChildren(...parts);
  if (opened && panel.querySelector('details')) panel.querySelector('details').open = true;
  panel.hidden = !parts.length;
  if (parts.length && document.pointerLockElement) document.exitPointerLock();
  const live = !!show && !parts.length;
  $('top').hidden = !live;
  if (live) $('what').replaceChildren(el('b', `Round ${show.round + 1}: ${show.name}`), el('small', goalText()));
  if (!live) $('big').replaceChildren();
  $('touch').hidden = !(touch && isIn());
  document.body.classList.toggle('touching', touch);
  renderItems();
}
function goalText() {
  const people = room.people.filter((p) => p.in), done = people.filter((p) => p.finished != null).length, up = people.filter((p) => !p.out).length;
  if (show.kind === 'race') return `${done} of ${show.target} places taken`;
  if (show.kind === 'climb') return 'First to the crown wins';
  return `${up} still up, ${show.target} go through`;
}
const ICON = { blaster: '🔫', goo: '🟢', bomb: '💣' };
function renderItems() {
  $('items').hidden = !isIn();
  const w = $('weapon'), s = $('shield'), left = items.shieldUntil - serverTime();
  w.className = items.weapon ? '' : 'none';
  w.children[0].textContent = items.weapon ? ICON[items.weapon] : '';
  w.children[1].textContent = items.weapon ? `${S.weapons[items.weapon].name} ×${items.ammo}` : 'No weapon';
  const locked = show && serverTime() - show.startAt < S.weaponsLockedFor;
  w.children[2].textContent = items.weapon ? (locked ? 'locked for now' : 'Click or F') : 'Find a ? box';
  s.className = left > 0 ? 'live' : items.shield ? '' : 'none';
  s.children[1].textContent = left > 0 ? `${Math.ceil(left)} s, ${items.shieldLeft} ${items.shieldLeft === 1 ? 'hit' : 'hits'} left` : items.shield ? 'Back shield' : 'No shield';
  s.children[2].textContent = left > 0 ? 'Protecting your back' : items.shield ? 'Q or right click' : 'Find a ? box';
}

// ---------- Input ----------
const keys = new Set();
let jumpUntil = 0, diveUntil = 0;
const press = {
  jump() { jumpUntil = performance.now() + 140; },
  dive() { diveUntil = performance.now() + 140; },
  shield() { if (canMove()) send({ type: 'shield' }); },
  fire() { if (canMove() && items.weapon) { const a = aim(); send({ type: 'fire', yaw: a.yaw, pitch: a.pitch }); } },
};
const typing = () => document.activeElement && document.activeElement.tagName === 'INPUT';
const KEYS = { Space: 'jump', ShiftLeft: 'dive', ShiftRight: 'dive', KeyE: 'dive', KeyF: 'fire', KeyQ: 'shield' };
addEventListener('keydown', (e) => {
  if (typing() || e.ctrlKey || e.metaKey || e.altKey || !room || !$('panel').hidden) return;
  if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (!isIn() && show && /^(Space|ArrowRight|ArrowLeft)$/.test(e.code)) return switchWatched(e.code === 'ArrowLeft' ? -1 : 1);
  if (KEYS[e.code]) press[KEYS[e.code]]();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function look(dx, dy, k) {
  camera.yaw -= dx * k;
  camera.pitch = Math.max(-1.1, Math.min(0.45, camera.pitch - dy * k));
}
let drag = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (!show || !$('panel').hidden) return;
  if (!isIn()) switchWatched(1);
  if (e.pointerType === 'mouse') {
    if (document.pointerLockElement === canvas) { if (e.button === 0) press.fire(); else if (e.button === 2) press.shield(); return; }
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
for (const b of document.querySelectorAll('#touch button')) b.addEventListener('pointerdown', (e) => { e.preventDefault(); press[b.dataset.do](); });

function readInput() {
  const down = (...codes) => codes.some((c) => keys.has(c));
  let f = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0) - stick.y;
  let r = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0) + stick.x;
  const m = Math.max(1, Math.hypot(f, r));
  f /= m; r /= m;
  const s = Math.sin(camera.yaw), c = Math.cos(camera.yaw), now = performance.now();
  input.x = s * f - c * r; input.z = c * f + s * r;
  input.jump = now < jumpUntil; input.dive = now < diveUntil;
}

// ---------- Aiming: straight ahead, or at a player who is close to that line ----------
let poses = new Map();
function aim() {
  let best = null, bestOff = touch ? 0.26 : 0.13;
  for (const [id, p] of poses) {
    if (id === room.you || !person(id) || person(id).finished != null) continue;
    const dx = p.x - body.x, dz = p.z - body.z, d = Math.hypot(dx, dz);
    if (d < 1 || d > 42) continue;
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - camera.yaw), Math.cos(Math.atan2(dx, dz) - camera.yaw)));
    if (off < bestOff + 0.5 / d) { best = p; bestOff = off; }
  }
  if (!best || !items.weapon) return { yaw: camera.yaw, pitch: camera.pitch + rest(), target: null };
  const w = S.weapons[items.weapon];
  let time = Math.hypot(best.x - body.x, best.z - body.z) / w.speed;
  const tx = best.x + best.vx * time, tz = best.z + best.vz * time, d = Math.hypot(tx - body.x, tz - body.z); // where they will be
  time = d / w.speed;
  const rise = (best.y + 0.75 - body.y - 1 + w.gravity * time * time / 2 - (w.lob || 0) * time) / (w.speed * time);
  return { yaw: Math.atan2(tx - body.x, tz - body.z), pitch: Math.asin(Math.max(-0.9, Math.min(0.9, rise))), target: best };
}

// ---------- Everyone's position, drawn slightly in the past so it moves smoothly ----------
function updatePoses(dt) {
  const at = serverTime() - 0.1, next = new Map();
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].now > at) i--;
  const a = snaps[i], b = snaps[i + 1] || a;
  if (a) {
    const k = b === a ? 0 : Math.max(0, Math.min(1, (at - a.now) / (b.now - a.now)));
    for (const [id, q] of b.at) {
      const p = a.at.get(id) || q, jump = Math.hypot(q[1] - p[1], q[2] - p[2], q[3] - p[3]) > 6, u = jump ? 1 : k; // put back at a checkpoint
      const turn = Math.atan2(Math.sin(q[4] - p[4]), Math.cos(q[4] - p[4])), old = poses.get(id), f = q[5];
      const pose = { x: p[1] + (q[1] - p[1]) * u, y: p[2] + (q[2] - p[2]) * u, z: p[3] + (q[3] - p[3]) * u, yaw: p[4] + turn * u, vx: 0, vz: 0, grounded: f & 1, dive: f & 2, stun: f & 4, slow: f & 8, shield: f & 16, armed: f & 32 };
      if (old && dt > 0 && !jump) { const s = Math.min(1, dt * 10); pose.vx = old.vx + ((pose.x - old.x) / dt - old.vx) * s; pose.vz = old.vz + ((pose.z - old.z) / dt - old.vz) * s; }
      pose.speed = Math.hypot(pose.vx, pose.vz);
      next.set(id, pose);
    }
  }
  if (isIn()) {
    next.set(room.you, {
      x: body.x, y: body.y, z: body.z, yaw: body.yaw, vx: body.vx, vz: body.vz, speed: Math.hypot(body.vx, body.vz), grounded: body.air < 0.1, dive: body.dive > 0, stun: body.stun > 0.15,
      slow: body.slow > 0, shield: items.shieldUntil > serverTime(), armed: !!items.weapon,
    });
  }
  poses = next;
}

// ---------- Watching others ----------
const watchable = () => room.people.filter((p) => p.id !== room.you && p.in && !p.out && p.finished == null && poses.has(p.id)).map((p) => p.id);
function switchWatched(by) {
  const list = watchable();
  if (list.length) watching = list[(list.indexOf(watching) + by + list.length) % list.length];
}

// ---------- The loop ----------
let last = performance.now(), slow = 0, frames = 0, counted = '', hudAt = 0;
function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (nowMs - last) / 1000), now = serverTime();
  last = nowMs;
  if (!room || !scene) return;
  if (!show || !course) return scene.draw({ look: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, beans: new Map() }, dt);
  const t = now - show.startAt;

  if (isIn()) {
    readInput();
    if (!canMove()) Object.assign(input, { x: 0, z: 0, jump: false, dive: false });
    const others = [...poses].filter(([id]) => id !== room.you).map(([, p]) => p), gone = (i) => tiles.get(i) <= now;
    if (now - simulated > 0.25) simulated = now - 0.25; // the tab was asleep
    while (simulated + Physics.STEP <= now) {
      const jump = input.jump, dive = input.dive;
      Physics.step(body, input, course, simulated - show.startAt, gone, others);
      if (jump && !input.jump) { jumpUntil = 0; sound([380], 'sine', 0.1, 0.06); }
      if (dive && !input.dive) diveUntil = 0;
      simulated += Physics.STEP;
    }
    if (canMove() && nowMs - sentAt > 45) {
      sentAt = nowMs;
      const r = (v) => Math.round(v * 1000) / 1000;
      send({ type: 'm', x: r(body.x), y: r(body.y), z: r(body.z), yaw: r(body.yaw), flags: (body.grounded ? 1 : 0) | (body.dive > 0 ? 2 : 0) | (body.stun > 0.15 ? 4 : 0), epoch });
    }
  }
  updatePoses(dt);

  let spot = body;
  const spectating = !isIn() && nowMs - finishedAt > 2500;
  if (spectating) {
    if (!watchable().includes(watching)) { watching = null; switchWatched(1); }
    const p = poses.get(watching) || watchSpot || { x: 0, y: 0, z: 0 };
    const k = watchSpot ? Math.min(1, dt * 8) : 1, from = watchSpot || p;
    spot = watchSpot = { x: from.x + (p.x - from.x) * k, y: from.y + (p.y - from.y) * k, z: from.z + (p.z - from.z) * k };
  }
  scene.draw({ t, now, look: spot, yaw: camera.yaw, pitch: camera.pitch, distance: course.tiles || course.beam ? 9 : 7.5, beans: poses, tiles, boxes }, dt);

  // the aiming ring
  const armed = canMove() && items.weapon && t > S.weaponsLockedFor, a = armed && aim();
  const at = a && (a.target ? scene.project(a.target.x, a.target.y + 0.8, a.target.z) : scene.project(body.x + Math.sin(a.yaw) * 22, body.y + 1 + Math.sin(a.pitch) * 22, body.z + Math.cos(a.yaw) * 22));
  $('aim').hidden = !at;
  if (at) { $('aim').style.left = `${at.x}px`; $('aim').style.top = `${at.y}px`; $('aim').className = a.target ? 'on' : ''; }

  if (nowMs - hudAt > 150) { hudAt = nowMs; hud(t, now, spectating); }
  // Slow device: draw less. Only judged while the game is running and the tab is in front.
  if (dt < 0.1) { slow += dt; if (++frames === 90) { if (slow / 90 > 0.03) scene.lighten(); slow = frames = 0; } }
}
function hud(t, now, spectating) {
  const live = show.phase === 'play' || show.phase === 'intro';
  const left = Math.max(0, Math.ceil(show.until - now));
  $('clock').textContent = show.phase === 'play' ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Get ready';
  $('clock').className = show.phase === 'play' && left <= 10 ? 'low' : '';
  if (show.phase === 'intro') {
    const n = Math.ceil(-t), text = n > 3 ? show.name : String(Math.max(1, n));
    if (counted !== courseKey + text) { counted = courseKey + text; big(text, n > 3 ? show.goal : null, 0); if (n <= 3) sound([440], 'square', 0.1, 0.05); }
  }
  $('watching').hidden = !(live && spectating);
  if (live && spectating) {
    const p = person(watching);
    $('watching').textContent = (p ? `Watching ${p.name}. ${touch ? 'Tap' : 'Click or press Space'} for someone else.` : 'Watching') + (me() && !me().played ? ' You can join the next show.' : '');
  }
  renderItems();
}
requestAnimationFrame(frame);

// ---------- Joining ----------
$('name').value = store.read(localStorage, 'name') || '';
$('join').onsubmit = (e) => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name || !scene) return;
  store.write(localStorage, 'name', name);
  store.write(sessionStorage, 'tumbleName', name);
  $('name').blur();
  $('join').hidden = true;
  connect(name, receive, status);
};
const goHome = () => { if (!show || show.phase === 'over' || !me()?.in || confirm('Leave the show and go back to all games?')) { store.write(sessionStorage, 'tumbleName', ''); location.href = '/'; } };
document.querySelector('.home').onclick = goHome;
$('leave').onclick = goHome;
const back = store.read(sessionStorage, 'tumbleName'); // refreshed: go straight back in
if (back) { $('name').value = back; $('join').requestSubmit(); }
