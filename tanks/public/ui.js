// Ties everything together: messages from the server, input, the bars and buttons, and the loop.
import { createView } from './draw.js';
import { connect, send, serverTime, hearTime, store } from './net.js';
const { S, WEAPONS } = Shared;
const $ = (id) => document.getElementById(id);
const canvas = $('view'), view = createView(canvas);
const touch = matchMedia('(pointer: coarse)').matches;

let room = null, land = null, who = new Map(), me = null, top = { list: [], bossHp: 0 }, wind = 0, bossAt = 0, endsAt = 0, menuOpen = false;
let snaps = [], later = [], angle = 60, power = 0, charging = 0, drag = null, weapon = null, killer = null, sentAngle = null, sentAt = 0;
const DELAY = 0.1; // everything is drawn this far in the past, so it moves smoothly

function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
function button(text, onclick, cls) { const b = el('button', text, cls); b.type = 'button'; b.onclick = onclick; return b; }
function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }
function feed(text) {
  const line = el('div', text);
  $('feed').append(line);
  while ($('feed').children.length > (touch ? 3 : 6)) $('feed').firstChild.remove();
  setTimeout(() => line.remove(), 6000);
}
let bigTimer = 0;
function big(text, small, ms = 3000) {
  $('big').replaceChildren(text, ...(small ? [el('small', small)] : []));
  clearTimeout(bigTimer);
  if (ms) bigTimer = setTimeout(() => $('big').replaceChildren(), ms);
}
const nameOf = (id) => who.get(id)?.name || 'Someone';

// ---------- Sound ----------
let audio = null;
function sound(from, to, seconds, type = 'triangle', loud = 0.12) {
  if (!audio || audio.state !== 'running') return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds);
  g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + seconds);
}
const wakeAudio = () => { try { audio ||= new AudioContext(); audio.resume(); } catch { /* no sound, no problem */ } };
addEventListener('pointerup', wakeAudio); addEventListener('keydown', wakeAudio);

// ---------- Messages ----------
function receive(m) {
  switch (m.type) {
    case 'room': room = m; return renderPanel();
    case 'welcome':
      hearTime(m.at);
      ({ wind, bossAt, endsAt } = m);
      land = Int16Array.from(m.land); snaps = []; later = []; sentAngle = null; weapon = null; top = { list: [], bossHp: 0 }; me = null;
      $('hud').hidden = false; $('big').replaceChildren(); $('feed').replaceChildren();
      return renderWind();
    case 'who': who = new Map(m.list.map((t) => [t.id, t])); return;
    case 'me': {
      const fresh = !me || me.id !== m.id || (me.hp <= 0 && m.hp > 0);
      me = m;
      if (fresh) { killer = null; charging = 0; drag = null; $('big').replaceChildren(); }
      if (!me.weapons.includes(weapon)) weapon = me.weapons[0] || null;
      return renderMe();
    }
    case 's': hearTime(m.at); snaps.push({ at: m.at, t: new Map(m.t.map((q) => [q[0], q])), b: new Map(m.b.map((q) => [q[0], q])) }); if (snaps.length > 40) snaps.shift(); return;
    case 'top': top = m; return renderTop();
    case 'wind': wind = m.wind; return renderWind();
    case 'news': return feed(m.text);
    // these belong to a moment, and are shown when the drawing gets there
    case 'land': case 'boom': case 'hurt': case 'destroyed': case 'healed': case 'fired': case 'boss': case 'split': case 'marker': case 'bounce': later.push(m); return;
  }
}
function happen(m) {
  switch (m.type) {
    case 'land': m.h.forEach((h, k) => { land[(m.from + k) % land.length] = h; }); return;
    case 'boom': view.boom(m); sound(150 - m.r, 35, 0.35, 'sawtooth', 0.13); return;
    case 'fired': sound(260, 90, 0.14, 'square', m.id === me.id ? 0.08 : 0.03); return;
    case 'bounce': sound(300, 500, 0.08, 'sine', 0.05); return;
    case 'split': sound(900, 400, 0.12, 'triangle', 0.05); return;
    case 'marker': view.spray(m.x, m.y, '#ff3b6b', 16, 90, 5, 1); view.text(m.x, m.y, 'Air strike!', '#ff8a9e'); return;
    case 'healed': { const p = shown.get(m.id); if (p) { view.text(p.x, p.y, 'Healed!', '#7ff0a8'); view.spray(p.x, p.y + 10, '#ff6b8e', 12, 80, 5); } if (m.id === me.id) sound(440, 990, 0.25); return; }
    case 'hurt': {
      const p = shown.get(m.id); if (!p) return;
      if (m.amount) view.text(p.x, p.y + 10, `-${m.amount}`, m.id === me.id ? '#ff8a8e' : m.by === me.id ? '#ffd02e' : '#ffffff');
      if (m.absorbed) view.text(p.x + 30, p.y + 34, `🛡 ${m.absorbed}`, '#8cc8ff');
      if (m.broke && m.id === me.id) { big('Defence gone!', 'One more boss hit and you’re out', 3000); sound(500, 120, 0.5, 'square', 0.1); }
      return;
    }
    case 'destroyed': {
      view.boom({ x: m.x, y: m.y + 10, r: 70 });
      const mine = m.id === me.id;
      if (mine) { killer = m.by ? nameOf(m.by) : null; sound(300, 40, 0.8, 'sawtooth', 0.12); }
      if (m.by === me.id) big(`You destroyed ${nameOf(m.id)}!`, null, 1800);
      else if (m.out) feed(`${mine ? 'You are' : `${nameOf(m.id)} is`} out of the match`);
      else if (m.by) feed(`${nameOf(m.by)} destroyed ${mine ? 'you' : nameOf(m.id)}`);
      return;
    }
    case 'boss':
      big('A boss tank is dropping in!', me.out ? null : me.defence ? `You have ${me.defence} defence` : 'You have no defence: one hit and you’re out', 4500); sound(110, 55, 1.2, 'sawtooth', 0.15);
  }
}

// ---------- Bars and buttons ----------
const setBar = (id, share, text) => { $(id).querySelector('i').style.transform = `scaleX(${Math.max(0, Math.min(1, share))})`; const b = $(id).querySelector('b'); if (b) b.textContent = text; };
let weaponKey = '';
function renderMe() {
  setBar('health', me.hp / me.max, `Health ${me.hp}`);
  $('health').classList.toggle('low', me.hp < 35);
  setBar('defence', me.defence / S.defence.most, me.defence ? `Boss defence ${me.defence}` : 'No boss defence');
  $('defence').classList.toggle('none', !me.defence && serverTime() > bossAt);
  $('moves').textContent = `Moves ${'●'.repeat(me.moves)}${'○'.repeat(S.moves - me.moves)}`;
  for (const id of ['health', 'defence', 'heal', 'moves', 'shoot']) $(id).hidden = me.out;
  $('pedals').hidden = !touch || me.out;
  const list = me.weapons, key = JSON.stringify([list, weapon]);
  if (key !== weaponKey) {
    weaponKey = key;
    $('note').textContent = weapon ? `${WEAPONS[weapon].name}: ${WEAPONS[weapon].note}` : '';
    $('weapons').replaceChildren(...list.map((k, i) => {
      const b = button('', () => { choose(k); b.blur(); }, k === weapon ? 'on' : '');
      b.append(el('span', WEAPONS[k].icon), touch ? WEAPONS[k].name : `${(i + 1) % 10} ${WEAPONS[k].name}`);
      return b;
    }));
  }
}
function choose(kind) { weapon = kind; if (me) renderMe(); }
function renderHeal(now) {
  const wait = Math.ceil(me.healAt - now), b = $('heal');
  const text = `${'❤️'.repeat(me.hearts)}${'🖤'.repeat(S.hearts - me.hearts)} ${me.hearts && wait > 0 ? `${wait} s` : touch ? 'Heal' : 'Heal (H)'}`;
  if (b.textContent !== text) b.textContent = text;
  b.disabled = !me.hearts || wait > 0 || me.hp <= 0 || me.hp >= me.max;
}
function renderWind() { $('wind').textContent = Math.abs(wind) < 4 ? 'Wind: calm' : `Wind: ${wind < 0 ? '◀' : '▶'} ${Math.abs(wind)}`; }
function renderTop() {
  $('top5').replaceChildren(...top.list.map(([id, n], i) => { const li = el('li', null, me && id === me.id ? 'you' : ''); li.append(el('span', `${i + 1}. ${nameOf(id)}`), el('span', String(n))); return li; }));
}
function scoreTable(list) {
  if (!list.length) return el('p', 'No scores yet. Yours could be the first.');
  const t = el('table'), head = el('tr');
  for (const h of ['', 'Name', 'Best match', 'Total', 'Destroyed']) head.append(el('th', h));
  t.append(head, ...list.map((p, i) => { const r = el('tr'); for (const v of [i + 1, p.name, p.best, p.total, p.kills]) r.append(el('td', String(v))); return r; }));
  return t;
}
const loadScores = () => fetch('/tanks/api/scores').then((r) => r.json()).catch(() => []);
function help() {
  const d = el('details'), list = el('dl');
  const rows = touch ? [['Aim and fire', 'drag back anywhere, like a slingshot, and let go'], ['Move', 'the arrow buttons']]
    : [['Move', 'A and D, or left and right'], ['Aim', 'W and S, or up and down'], ['Fire', 'hold Space for power, let go to fire. Or drag back with the mouse. Esc cancels'], ['Weapons', '1 to 9 and 0, or the mouse wheel'], ['Heal', 'H']];
  for (const [a, b] of [...rows, ['Moves', 'five short drives over any slope. You get them back when you respawn'], ['Your weapons', 'ten random ones each match, with no limit. 2.5 seconds between shots'], ['Hearts', 'three full heals, 10 seconds apart. You get them back when you respawn'], ['Boss defence', 'hit other players to earn it. It only works against the boss'], ['The boss', 'drops in when 60% of the match is over. With no defence left, one hit from it and you’re out until the next match']]) list.append(el('dt', a), el('dd', b));
  d.append(el('summary', 'How to play'), list);
  return d;
}
function peopleList() {
  const ul = el('ul', null, 'people');
  for (const p of room.people) { const li = el('li'), dot = el('i'); dot.style.background = p.color; li.append(dot, p.name + (p.id === room.you ? ' (you)' : '') + (p.id === room.hostId ? ' 👑' : '')); ul.append(li); }
  return ul;
}
function resultTable() {
  const t = el('table'), head = el('tr');
  for (const h of ['', 'Name', 'Score', 'Boss share', 'Destroyed', '']) head.append(el('th', h));
  t.append(head, ...room.results.map((p, i) => { const r = el('tr'), name = el('td'), dot = el('i'); dot.style.background = p.color; name.append(dot, p.name); r.append(el('td', String(i + 1)), name, ...[p.score, p.share || '', p.kills, p.out ? 'out' : ''].map((v) => el('td', String(v)))); return r; }));
  return t;
}
const ENDING = { beaten: ['The boss is beaten!', 'Everybody who helped shares the reward.'], time: ['Time’s up', 'The boss survived this time.'], out: ['The boss wins', 'It knocked everybody out.'] };
async function renderPanel() {
  const panel = $('panel'), between = room.phase !== 'playing', host = room.hostId === room.you, parts = [];
  if (between) {
    menuOpen = false;
    if (room.phase === 'lobby') { land = null; me = null; $('hud').hidden = true; parts.push(el('h1', 'Tank Frontier')); if (room.urls.length) parts.push(el('p', 'Friends on the same Wi-Fi can join at:'), ...room.urls.map((u) => el('div', u, 'url'))); }
    else parts.push(el('h1', ENDING[room.how][0]), el('p', ENDING[room.how][1]), resultTable());
    parts.push(peopleList());
    const length = el('div', null, 'row'), row = el('div', null, 'row'), few = room.people.length < S.minPlayers;
    length.append('Match length:');
    for (const m of S.minutes) { const b = button(`${m} min`, () => send({ type: 'minutes', minutes: m }), m === room.minutes ? 'on' : ''); b.disabled = !host; length.append(b); }
    parts.push(length, el('p', few ? 'You need at least 2 players.' : host ? `The boss drops in after ${room.minutes * S.bossAt} minutes.` : 'Waiting for the host to start.'));
    if (host) { const b = button(room.phase === 'over' ? 'Play again' : 'Start the match', () => send({ type: 'start' }), 'main'); b.disabled = few; row.append(b); }
    row.append(button('Back to all games', goHome));
    parts.push(row, help());
  } else if (menuOpen) parts.push(el('h2', 'All-time best'), scoreTable(await loadScores()), help(), button('Back to the battle', closePanel, 'main'));
  if (menuOpen && room.phase !== 'playing') return; // a new screen came while the scores were loading
  const open = panel.querySelector('details')?.open;
  panel.replaceChildren(...parts);
  if (open && panel.querySelector('details')) panel.querySelector('details').open = true;
  panel.hidden = !parts.length;
  document.body.classList.toggle('live', room.phase === 'playing' && panel.hidden);
}
function openScores() { menuOpen = !menuOpen; renderPanel(); }
function closePanel() { if (room && menuOpen) { menuOpen = false; renderPanel(); } }
$('scores').onclick = () => { $('scores').blur(); openScores(); };
$('heal').onclick = () => { $('heal').blur(); heal(); };
const heal = () => { if (me && !$('heal').disabled) send({ type: 'heal' }); };

// ---------- Input ----------
const keys = new Set();
const typing = () => document.activeElement && document.activeElement.tagName === 'INPUT';
const active = () => me && me.hp > 0 && !me.out && room.phase === 'playing' && land && $('panel').hidden;
const loaded = () => serverTime() >= me.reloadAt;
let empty = 0;
function shoot(p) {
  if (!active()) return;
  if (!loaded() || !weapon) { empty = performance.now(); return; }
  send({ type: 'fire', kind: weapon, angle, power: Math.max(5, p) });
  sentAngle = angle;
}
const kinds = () => me.weapons;
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { if (menuOpen) closePanel(); charging = 0; drag = null; return; }
  if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!active()) return;
  if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') charging = performance.now();
  else if (e.code === 'KeyA' || e.code === 'ArrowLeft') move(-1);
  else if (e.code === 'KeyD' || e.code === 'ArrowRight') move(1);
  else if (e.code === 'KeyH') heal();
  else if (/^Digit\d$/.test(e.code)) { const k = kinds()[(+e.code[5] + 9) % 10]; if (k) choose(k); }
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space' && charging) { const p = charge(); charging = 0; shoot(p); }
});
addEventListener('blur', () => { keys.clear(); charging = 0; });
// Fills up, then swings back down, for as long as Space is held.
function charge() { const t = (performance.now() - charging) / 1500 % 2; return 100 * (t > 1 ? 2 - t : t); }
canvas.addEventListener('wheel', (e) => { if (!active()) return; const k = kinds(); choose(k[(k.indexOf(weapon) + (e.deltaY > 0 ? 1 : -1) + k.length) % k.length]); }, { passive: true });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (!active() || drag || e.button) return;
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, power: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  drag.x = e.clientX; drag.y = e.clientY;
  const dx = drag.x0 - drag.x, dy = drag.y - drag.y0, len = Math.hypot(dx, dy); // pulled back, so the shot goes the other way
  drag.power = Math.min(100, len / Math.min(260, Math.min(innerWidth, innerHeight) * 0.42) * 100);
  if (len > 8) { const a = Math.atan2(dy, dx) * 180 / Math.PI; angle = Math.max(S.lowest, Math.min(180 - S.lowest, a < -90 ? a + 360 : a)); }
});
canvas.addEventListener('pointerup', (e) => { if (drag && drag.id === e.pointerId) { const p = drag.power; drag = null; if (p > 6) shoot(p); } });
canvas.addEventListener('pointercancel', () => { drag = null; });
const move = (dir) => { if (active() && me.moves > 0) send({ type: 'move', dir }); };
for (const b of document.querySelectorAll('#pedals button')) b.addEventListener('pointerdown', (e) => { e.preventDefault(); move(+b.dataset.dir); });

// ---------- The loop ----------
let shown = new Map();
function blend(at, part) { // positions between the two updates around this moment
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].at > at) i--;
  const a = snaps[i], b = snaps[i + 1] || a, out = new Map();
  if (!a) return out;
  const k = a === b ? 0 : Math.max(0, Math.min(1, (at - a.at) / (b.at - a.at)));
  for (const [id, q] of (k < 1 ? a : b)[part]) {
    const n = b[part].get(id) || q, dx = n[1] - q[1], jump = Math.abs(dx) > 300 && part === 't';
    out.set(id, { x: q[1] + (jump ? 0 : dx * k), y: q[2] + (jump ? 0 : (n[2] - q[2]) * k), raw: q });
  }
  return out;
}
let last = performance.now(), hudAt = 0, footer = 0;
function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (nowMs - last) / 1000);
  last = nowMs;
  if (!land || !me) return;
  const now = serverTime(), at = now - DELAY;

  // aiming
  const down = (...codes) => codes.some((c) => keys.has(c));
  if (active() && !drag) {
    const turn = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0);
    // up always raises the barrel, whichever way it points
    if (turn) { const right = angle <= 90, next = angle + (right ? turn : -turn) * S.turnRate * dt; angle = Math.max(S.lowest, Math.min(180 - S.lowest, next)); if (turn > 0 && (right ? next >= 90 : next <= 90)) angle = right ? 90.01 : 89.99; }
  }
  if (nowMs - sentAt > 100 && sentAngle !== angle) { sentAt = nowMs; sentAngle = angle; send({ type: 'aim', angle }); }
  power = drag ? drag.power : charging ? charge() : 0;

  while (later.length && later[0].at <= at) happen(later.shift());
  shown = blend(at, 't');
  const tanks = [];
  for (const [id, p] of shown) { const t = who.get(id); if (!t) continue; const mine = id === me.id; tanks.push({ x: p.x, y: p.y, angle: mine ? angle : p.raw[3], hp: p.raw[4], flags: p.raw[5], name: t.name, color: t.color, kind: t.kind, max: t.max, mine, defence: me.defence }); }
  const mine = shown.get(me.id);
  const shots = [...blend(at, 'b').values()].map((s) => ({ x: s.x, y: s.y, kind: s.raw[3], state: s.raw[4] }));
  view.draw({ now, foot: me.out ? 0 : footer, land, tanks, shots, aim: mine && active() && weapon ? { tank: mine, kind: weapon, angle, power: power || 55, wind } : null, drag: drag && drag.power > 6 ? drag : null }, dt);

  // power, or how far along the reload is
  const left = me.reloadAt - now, span = S.reload;
  if (left > 0 && !power) setBar('power', 1 - left / span, nowMs - empty < 500 ? 'Still loading!' : `Loading ${left.toFixed(1)} s`);
  else setBar('power', power / 100, power ? `Power ${Math.round(power)}` : `Loaded. Angle ${Math.round(angle > 90 ? 180 - angle : angle)}°`);
  if (nowMs - hudAt > 100) { hudAt = nowMs; hud(now); }
}
function hud(now) {
  footer = $('shoot').offsetHeight + 14; // the field stays clear of the weapon buttons
  renderHeal(now);
  const live = room.phase === 'playing', left = Math.max(0, Math.ceil(endsAt - now)), wait = Math.ceil(bossAt - now), clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('clock').replaceChildren(clock(left), el('small', wait > 0 ? ` boss in ${clock(wait)}` : ''));
  $('watching').hidden = !(me.out && live);
  $('watching').textContent = 'You’re out of this match. Watch how it ends, then play the next one.';
  if (me.hp <= 0 && !me.out && live) big(killer ? `Destroyed by ${killer}` : 'Destroyed', `Back in ${Math.max(1, Math.ceil(me.backAt - now))}`, 400);
  const boss = [...who.values()].find((t) => t.kind === 'boss');
  $('boss').hidden = !boss;
  if (boss) {
    $('boss').querySelector('b').textContent = boss.name;
    $('boss').querySelector('i').style.transform = `scaleX(${Math.max(0, Math.min(1, (shown.get(boss.id)?.raw[4] ?? top.bossHp) / boss.max))})`;
  }
}
requestAnimationFrame(frame);

// ---------- Joining ----------
$('name').value = store.read(localStorage, 'name') || '';
$('join').onsubmit = (e) => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name) return;
  store.write(localStorage, 'name', name);
  store.write(sessionStorage, 'tanksName', name);
  $('name').blur();
  $('join').hidden = true;
  connect(name, receive, status);
};
const goHome = () => { store.write(sessionStorage, 'tanksName', ''); location.href = '/'; };
document.querySelector('.home').onclick = goHome;
$('leave').onclick = goHome;
loadScores().then((list) => { if (list.length) $('best').replaceChildren(scoreTable(list.slice(0, 5))); });
const back = store.read(sessionStorage, 'tanksName'); // refreshed: go straight back in
if (back) { $('name').value = back; $('join').requestSubmit(); }
