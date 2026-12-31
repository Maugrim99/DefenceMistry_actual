// Flank-T in the browser: the lobby, your controls, and what the server says.
import { connect, send, serverTime, hearTime, store } from './net.js';
import { setWorld, fit, repaint, blockAt, hiddenHalf, render, paintWall, burst, twinkle, beam, pop, turn } from './draw.js';
import { tank, title, TILES, store as crate, COLOURS, NAMES, sheet, ULTS } from './sprites.js';
import { play, wake, mute, isMuted, engine } from './sound.js';
const { S, MAPS, STILL, T, DX, DY, BRICK, STEEL, WATER, TREES, ICE, inHalf, ringOf, makeWorld, wallAt, drive } = Shared;
const $ = (id) => document.getElementById(id), el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const BEHIND = 0.08; // other tanks are drawn this much in the past, so that they move smoothly
const touch = matchMedia('(pointer: coarse)').matches;

let room = null, W = null, match = null, resultsAt = 0;
// ---------- Your own tank: it moves at once here, and the server's answer corrects it ----------
let me = null, pending = [], seq = 0, sent = 0, off = { x: 0, y: 0 }, snaps = [], moved = -1;
const held = [], keys = { fire: false, repair: false, tap: false };
export const debug = () => ({ me, W, match, room, pending: pending.length, off, snaps });

function onWorld(m) {
  hearTime(m.now);
  W = makeWorld(m.mode, m.map, m.players, m.build);
  if (m.base) [...m.base].forEach((c, i) => { W.base[i] = +c; });
  m.stores.forEach((s, i) => { if (s.secret) Object.assign(W.stores[i], { x: -9999, y: -9999 }); else Object.assign(W.stores[i], { x: s.x, y: s.y }); }); // a hidden store looks like any other wall
  [...m.mask].forEach((c, i) => { W.mask[i] = parseInt(c, 16); });
  match = {
    mode: m.mode, goal: m.goal, seconds: m.seconds, sudden: m.sudden, soon: new Set(m.soon), shells: new Map(), queue: [], news: [], ults: new Map(m.ults.map(([id, kind, until]) => [id, { kind, until }])),
    stores: W.stores.map((s, i) => ({ ...s, ...m.stores[i] })), sides: W.stores.map(() => [0, 0]), tanks: new Map(), who: new Map(), alarmUntil: 0, alarmSide: null, over: null, overAt: 0, back: 0, by: null, showMe: 0, stars: 0, building: m.build && m.now < -S.countdown,
  };
  for (const s of m.shells) match.shells.set(s.id, { ...s, at: m.now });
  pending = []; seq = 0; sent = 0; snaps = []; me = null; moved = -1; off = { x: 0, y: 0 }; resultsAt = 0;
  onWho(m.who);
  if (m.build && !match.building && mySide() != null) for (const c of ringOf(W, W.stores[mySide()])) W.ring.set(c, mySide());
  setWorld(W);
  document.body.classList.add('field');
  $('view').hidden = false; $('panel').hidden = true; $('corner').hidden = false; $('touch').hidden = !touch || match.building || !match.who.has(room.you);
  startBuilding(); // once the field is on the page, as the tools go on top of it
  if (m.now < 0 && !match.building) play('start');
}
const onWho = (list) => { match.who = new Map(list.map(([id, name, side, away]) => [id, { id, name, side, away: !!away }])); };
const mySide = () => match?.who.get(room.you)?.side ?? null;
const nameOf = (id) => match.who.get(id)?.name || 'Somebody', colourOf = (id) => COLOURS[match.who.get(id)?.side ?? 5][2];
const say = (text, colour = '#ffffff', long = 4) => { match.news.push({ text: text.toUpperCase(), colour, until: performance.now() / 1000 + long }); if (match.news.length > 2) match.news.shift(); $('say').textContent = text; };
const storeName = (side) => (match.mode === 'teams' ? `the ${NAMES[side].toLowerCase()} store` : `${[...match.who.values()].find((p) => p.side === side)?.name || 'a'}'s store`);

const others = () => (snaps.length ? snaps[snaps.length - 1].list.filter((t) => t.id !== room.you && t.flags >> 2 !== 3) : []); // 3: ghosts
function onState(m) {
  hearTime(m.now);
  if (!match) return;
  const list = m.t.map(([id, x, y, dir, flags, stars]) => ({ id, x, y, dir, flags, stars }));
  snaps.push({ now: m.now, list, map: new Map(list.map((t) => [t.id, t])) });
  while (snaps.length > 3 && snaps[1].now < serverTime() - 1) snaps.shift();
  if (!m.y) return;
  const [ack, x, y, dir, slide, alive, count] = m.y, mine = list.find((t) => t.id === room.you), before = me && me.alive ? { x: me.x, y: me.y } : null;
  pending = pending.filter((p) => p.n >= ack);
  me = { x, y, dir, slide, alive: !!alive, ult: mine ? ULTS[(mine.flags >> 2) - 1] || null : null, stars: mine ? mine.stars : 0, flags: mine ? mine.flags : 0 };
  if (me.alive && m.now >= 0) { const o = others(); for (const p of pending) drive(me, p.d, W, o); }
  if (count !== moved || !before) { off = { x: 0, y: 0 }; if (count !== moved) match.showMe = serverTime() + 2.5; moved = count; }
  else { off.x += before.x - me.x; off.y += before.y - me.y; if (Math.hypot(off.x, off.y) > 24) off = { x: 0, y: 0 }; }
  if (me.stars > match.stars) { play('star'); pop('+STAR', '#ffe04a', me.x + 8, me.y, serverTime()); }
  match.stars = me.stars;
}
function onWalls(l) {
  if (!W) return;
  for (let i = 0; i < l.length; i += 2) { const cell = l[i], m = l[i + 1]; if (m & 16) match.soon.add(cell); else match.soon.delete(cell); W.mask[cell] = m & 15; paintWall(cell); }
}
function onEvents(m) {
  if (!match) return;
  for (const [type, d] of m.l) {
    const own = (type === 'shell' && d.by === room.you) || (type === 'end' && match.shells.get(d.id)?.by === room.you);
    if (own) onEvent(type, d, m.at); else match.queue.push([m.at, type, d]);
  }
}
const loud = (x, y) => (me && me.alive ? Math.max(0.12, 1 - Math.hypot(x - me.x, y - me.y) / 330) : 0.5);
function onEvent(type, d, at) {
  const now = serverTime();
  switch (type) {
    case 'shell': match.shells.set(d.id, { ...d, at }); return play('shot', loud(d.x, d.y) * (d.by === room.you ? 1 : 0.5));
    case 'end': match.shells.delete(d.id); if (d.how === 'far') return burst('puff', d.x, d.y, now); burst('small', d.x, d.y, now); return play({ steel: 'steel', edge: 'steel', shell: 'steel', shield: 'shield' }[d.how] || 'brick', loud(d.x, d.y));
    case 'laser': beam(d.x, d.y, d.d, d.n, now); return play('laser', loud(d.x, d.y));
    case 'spawn': twinkle(d.x, d.y, now); if (d.id === room.you) { match.back = 0; play('spawn'); } return;
    case 'boom':
      burst('tank', d.x, d.y, now); play('boom', Math.max(0.35, loud(d.x, d.y))); match.ults.delete(d.id);
      if (d.id === room.you) { match.by = d.by; play('lost'); }
      return;
    case 'store':
      Object.assign(match.stores[d.side], { hp: d.hp, safeUntil: d.until }); burst('tank', W.stores[d.side].x + W.stores[d.side].size / 2, W.stores[d.side].y + W.stores[d.side].size / 2, now); play('boom');
      match.alarmSide = d.side; match.alarmUntil = now + 3;
      if (d.side === mySide()) { play('alarm'); say('Your store is hit!', '#ff8a70', 3); }
      return;
    case 'found': { // somebody shot at a wall, and it was a store
      Object.assign(W.stores[d.side], { x: d.x, y: d.y }); Object.assign(match.stores[d.side], { x: d.x, y: d.y, secret: false, known: true });
      if (d.side !== mySide()) for (let y = d.y / 8; y < (d.y + d.size) / 8; y++) for (let x = d.x / 8; x < (d.x + d.size) / 8; x++) W.base[y * W.w + x] = W.mask[y * W.w + x] = 0;
      repaint(); return say(d.side === mySide() ? 'They have found your store!' : 'The hidden store is found!', '#ffe04a');
    }
    case 'healed': match.stores[d.side].hp = d.hp; return;
    case 'blown': {
      const s = match.stores[d.side], cx = s.x + s.size / 2, cy = s.y + s.size / 2;
      Object.assign(s, { up: false, backAt: d.until }); match.sides[match.who.get(d.by)?.side ?? 0][0] = d.total;
      burst('store', cx, cy, now); play('blown'); say(`${nameOf(d.by)} blew up ${d.side === mySide() ? 'your store' : storeName(d.side)}`, colourOf(d.by));
      if (d.ult) { match.ults.set(d.by, { kind: d.ult, until: d.until }); setTimeout(() => play('ultimate'), 500); }
      return;
    }
    case 'rebuilt': Object.assign(match.stores[d.side], { up: true, hp: S.store, safeUntil: d.until }); return;
    case 'left': match.stores[d.side].gone = true; return;
    case 'fixed': return play('fixed', loud(d.cell % W.w * 8, Math.floor(d.cell / W.w) * 8));
    case 'sudden': match.sudden = true; play('sudden'); return say(match.mode === 'teams' ? 'A tie! The next store or tank wins' : 'A tie! Whoever breaks it wins', '#ffe04a', 8);
    case 'over': match.over = d; match.overAt = performance.now() / 1000; resultsAt = match.overAt + 2.8; engine(false); return play(mySide() === d.side ? 'won' : 'over');
  }
}
function onMessage(m) {
  switch (m.type) {
    case 'room': room = m; return showRoom();
    case 'world': return onWorld(m);
    case 's': return onState(m);
    case 'e': return onEvents(m);
    case 'w': return match && onWalls(m.l);
    case 'who': return match && onWho(m.who);
    case 'score': if (match) { match.sides = m.sides; match.tanks = new Map(m.tanks.map(([id, kills, stores, back]) => [id, { kills, stores, back }])); match.back = match.tanks.get(room.you)?.back || 0; } return;
    case 'plan': return match?.building && onPlan(m);
    case 'ready': if (match?.building) { match.ready = m; drawTools(); } return;
    case 'no': $('why').textContent = m.text; clearTimeout(whyTimer); whyTimer = setTimeout(() => { $('why').textContent = ''; }, 3500); return;
    case 'news': return match && !match.over && say(m.text, '#c8c8c8', 3);
  }
}

// ---------- Building ----------
let tool = BRICK, plan = null, brush = null, cursor = null, whyTimer = 0;
const TOOLS = [[BRICK, 'Brick', TILES.brick], [STEEL, 'Steel', TILES.steel], [WATER, 'Water', TILES.water[0]], [0, 'Erase', null], ['store', 'Move store', null]];
function startBuilding() {
  brush = cursor = null;
  document.body.classList.toggle('building', match.building); $('build').hidden = !match.building || mySide() == null;
  if (match.building) { plan = null; match.ready = null; $('why').textContent = ''; placeTools(); drawTools(); }
}
function placeTools() {
  if (!match?.building || mySide() == null) return;
  const r = hiddenHalf(mySide()), box = $('build'); for (const k of ['left', 'top', 'width', 'height']) box.style[k] = `${r[k]}px`;
  box.classList.toggle('small', r.width < 420 || r.height < 330);
}
function onPlan(m) {
  plan = m; const side = mySide(), s = { x: m.store[0] * T, y: m.store[1] * T, hide: m.hide };
  [...m.tiles].forEach((c, i) => { const x = i % W.W, y = Math.floor(i / W.W), k = +c; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const j = (y * 2 + b) * W.w + x * 2 + a; W.base[j] = k; W.mask[j] = k === BRICK || k === STEEL ? 15 : 0; } });
  Object.assign(W.stores[side], s); Object.assign(match.stores[side], s);
  repaint(); drawTools();
}
function drawTools() {
  $('tools').replaceChildren(...TOOLS.map(([k, name, img], i) => {
    const b = button('', () => { tool = k; drawTools(); }, tool === k), left = plan && typeof k === 'number' && k ? ` ${plan.left[k]}` : '';
    b.title = `Key ${i + 1}`; b.setAttribute('aria-pressed', String(tool === k));
    b.append(sheet(16, 16, (c) => { if (k === 'store') c.drawImage(crate(mySide() ?? 0, 16, true), 0, 0); else if (img) for (let q = 0; q < 4; q++) c.drawImage(img, 0, 0, 8, 8, (q & 1) * 8, (q >> 1) * 8, 8, 8); else { c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(3, 3); c.lineTo(13, 13); c.moveTo(13, 3); c.lineTo(3, 13); c.stroke(); } }), el('span', name + left));
    return b;
  }));
  $('looks').replaceChildren(...[[0, 'Itself'], [BRICK, 'Brick'], [STEEL, 'Steel']].map(([k, name]) => button(name, () => send({ type: 'disguise', k }), (plan?.hide || 0) === k)));
  const r = match.ready, mine = !!r?.ids.includes(room.you);
  $('ready').textContent = `${mine ? 'Waiting for the others' : 'Ready'}${r ? ` (${r.ids.length} of ${r.of})` : ''}`;
}
$('ready').onclick = () => send({ type: 'ready', on: !match?.ready?.ids.includes(room.you) });
function build(e, down) {
  if (!match?.building || mySide() == null) return;
  let [x, y] = blockAt(e.clientX, e.clientY); const ok = inHalf(W, mySide(), x, y);
  if (tool === 'store') { if (ok && !inHalf(W, mySide(), x + 1, y)) x--; y = Math.min(y, W.H - 2); }
  cursor = ok ? [x, y, tool === 'store' ? 2 : 1] : null;
  if (down) brush = { x, y, k: e.button === 2 ? 0 : tool }; else if (!brush || (brush.x === x && brush.y === y)) return;
  const l = [], n = brush.k === 'store' ? 0 : Math.max(Math.abs(x - brush.x), Math.abs(y - brush.y)); // no gaps when the pointer is quick
  for (let i = 0; i <= n; i++) { const at = n ? [Math.round(brush.x + (x - brush.x) * i / n), Math.round(brush.y + (y - brush.y) * i / n)] : [x, y]; if (inHalf(W, mySide(), ...at)) l.push(at); }
  brush.x = x; brush.y = y;
  if (l.length) send({ type: 'place', k: brush.k, l });
}
$('view').addEventListener('pointerdown', (e) => { if (match?.building) { $('view').setPointerCapture(e.pointerId); build(e, true); } });
$('view').addEventListener('pointermove', (e) => build(e, false));
for (const type of ['pointerup', 'pointercancel']) $('view').addEventListener(type, () => { brush = null; if (touch) cursor = null; });
$('view').addEventListener('pointerleave', () => { cursor = null; });
function timeLeft(now) { const s = Math.max(0, Math.ceil(-now - S.countdown)), text = `Build your half ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if ($('left').textContent !== text) { $('left').textContent = text; $('left').classList.toggle('hot', s <= 15); if (s <= 5) play('tick'); } }

// ---------- Every frame ----------
let before = performance.now(), owed = 0, counted = null;
function frame(clock) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (clock - before) / 1000); before = clock;
  if (!match || !room) return;
  const now = serverTime(), playing = !match.over && match.who.has(room.you);
  owed = Math.min(owed + dt * 60, 15);
  while (owed >= 1) { owed--; if (playing) step(now); }
  if (playing && seq - sent >= 2) flush();
  off.x *= Math.exp(-dt * 14); off.y *= Math.exp(-dt * 14);
  while (match.queue.length && (match.queue[0][0] <= now - BEHIND || match.queue[0][0] > now + 2)) { const [at, type, d] = match.queue.shift(); onEvent(type, d, at); }
  if (match.building) timeLeft(now);
  render(picture(now));
  const count = Math.ceil(-now); if (count !== counted && count >= 0 && count < 3 && now > -3) { counted = count; if (count) play('tick'); }
  engine(playing && !!me?.alive && now > 0, held.length > 0);
  if (resultsAt && performance.now() / 1000 > resultsAt) { resultsAt = 0; match = null; W = null; showRoom(); }
}
function step(now) {
  const d = held.length ? turn(held[held.length - 1]) : STILL;
  pending.push({ n: seq++, d });
  if (me && me.alive && now >= 0) drive(me, d, W, others());
}
function flush() {
  const unsent = pending.filter((p) => p.n >= sent).slice(0, 30);
  if (!unsent.length) { sent = seq; return; }
  send({ type: 'i', g: unsent[0].n, s: unsent.map((p) => p.d).join(''), f: keys.fire || keys.tap ? 1 : 0, r: keys.repair ? 1 : 0 });
  sent = unsent[unsent.length - 1].n + 1; keys.tap = false;
}
const nearStore = (t, s) => { const d = (a, lo, hi) => Math.max(lo - a, a - hi, 0); return Math.hypot(d(t.x + 8, s.x, s.x + s.size), d(t.y + 8, s.y, s.y + s.size)) < S.repairReach + (match.mode === 'teams' ? 12 : 4); };
let hintAt = 0, hint = '';
function picture(now) {
  const at = now - BEHIND, list = [];
  let b = snaps.findIndex((s) => s.now > at); if (b < 0) b = snaps.length - 1;
  const B = snaps[b], A = snaps[b - 1];
  if (B) for (const q of B.list) {
    const who = match.who.get(q.id); if (!who) continue;
    const p = A && A.map.get(q.id), f = p && Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 24 ? Math.max(0, Math.min(1, (at - A.now) / (B.now - A.now))) : 1, t = { ...q, name: who.name, side: who.side };
    if (f < 1) { t.x = p.x + (q.x - p.x) * f; t.y = p.y + (q.y - p.y) * f; }
    t.moving = !!p && (p.x !== q.x || p.y !== q.y);
    if (q.id === room.you) continue;
    list.push(t);
  }
  const side = mySide();
  if (me && me.alive) list.push({ id: room.you, name: 'you', side, x: me.x + off.x, y: me.y + off.y, dir: me.dir, flags: me.flags, stars: me.stars, moving: held.length > 0 });
  const shells = [];
  for (const [id, s] of match.shells) {
    const t = Math.max(0, (s.by === room.you ? now : at) - s.at), x = s.x + DX[s.d] * s.v * t, y = s.y + DY[s.d] * s.v * t;
    if (s.v * t > S.range * T + 2) continue;
    if (t > 6) { match.shells.delete(id); continue; }
    if (x < 0 || y < 0 || x >= W.wide || y >= W.high || wallAt(W, x >> 2, y >> 2) || W.stores.some((q) => x > q.x && x < q.x + q.size && y > q.y && y < q.y + q.size)) continue; // the server is about to say it hit
    shells.push({ x, y, d: s.d });
  }
  for (const [id, u] of match.ults) if (u.until <= now) match.ults.delete(id);
  const clock = performance.now() / 1000; match.news = match.news.filter((n) => n.until > clock);
  if (clock > hintAt) { hintAt = clock + 0.25; const s = side != null && match.stores[side]; hint = me?.alive && s && s.up && !s.gone && !keys.repair && nearStore(me, s) && [...W.ring].some(([c, i]) => i === side && W.mask[c] !== 15) ? (touch ? 'Hold repair to fix the wall' : 'Hold E to repair the wall') : ''; }
  const latest = snaps[snaps.length - 1], waiting = side != null && me && !me.alive && !match.over && now > 0, left = Math.max(1, Math.ceil(match.back - now));
  const enemy = match.mode === 'teams' && side != null ? NAMES[1 - side] : '';
  return {
    building: match.building, cursor, now, tanks: list, shells, soon: match.soon, stores: match.stores, mySide: side, myId: room.you, me: me && me.alive ? me : null, showMe: match.showMe, mode: match.mode, goal: match.goal, sides: match.sides, seconds: match.seconds, sudden: match.sudden, over: match.over, overAt: match.overAt,
    ults: [...match.ults].map(([id, u]) => ({ id, ...u, name: nameOf(id), side: match.who.get(id)?.side ?? 0 })), news: match.news, hint: side == null && !match.over ? 'Watching. You play in the next match' : hint, alarm: match.alarmUntil > now && match.alarmSide === side, alarmSide: match.alarmUntil > now ? match.alarmSide : null,
    big: waiting ? `Back in ${left}` : '', sub: waiting && match.by ? `Beaten by ${nameOf(match.by)}` : '',
    roster: [...match.who.values()].map((p) => ({ ...p, alive: !p.away && !!latest?.map.has(p.id) })),
    intro: side == null ? [['Watching', '#ffffff']] : match.mode === 'teams' ? [[`You are ${NAMES[side]}`, COLOURS[side][2]], [`Blow up the ${enemy} store ${match.goal} times`, '#ffffff'], ['and guard your own', '#ffffff']] : [[`You are ${NAMES[side]}`, COLOURS[side][2]], [`Blow up ${match.goal} stores to win`, '#ffffff'], ['and guard your own', '#ffffff']],
  };
}
requestAnimationFrame(frame);

// ---------- Controls ----------
const DIRS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
const typing = (e) => e.target.closest?.('input, select') || !match;
const press = (d) => { const i = held.indexOf(d); if (i >= 0) held.splice(i, 1); held.push(d); }, lift = (d) => { const i = held.indexOf(d); if (i >= 0) held.splice(i, 1); };
const FIRE = new Set(['Space', 'Enter', 'KeyJ']), REPAIR = new Set(['KeyE', 'KeyK']);
addEventListener('keydown', (e) => {
  wake();
  if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (match.building) { const i = /^Digit[1-5]$/.test(e.code) ? +e.code[5] - 1 : -1; if (i >= 0) { tool = TOOLS[i][0]; drawTools(); } return; }
  if (e.code in DIRS) { e.preventDefault(); if (!e.repeat) press(DIRS[e.code]); }
  else if (FIRE.has(e.code)) { if (e.target.closest?.('button')) e.target.blur(); e.preventDefault(); if (!e.repeat) keys.fire = keys.tap = true; }
  else if (REPAIR.has(e.code)) keys.repair = true;
  else if (e.code === 'KeyM') setMute(!isMuted());
});
addEventListener('keyup', (e) => { if (e.code in DIRS) lift(DIRS[e.code]); else if (FIRE.has(e.code)) { if (match) e.preventDefault(); keys.fire = false; } else if (REPAIR.has(e.code)) keys.repair = false; });
function letGo() { held.length = 0; keys.fire = keys.repair = keys.tap = false; if (match && !match.over && match.who.has(room.you)) { step(serverTime()); flush(); } engine(false); }
addEventListener('blur', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
addEventListener('pointerdown', wake);
const pad = $('pad');
function steer(e) {
  const r = pad.getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2;
  if (Math.hypot(x, y) < 12) return;
  // a little stickiness, so that a thumb near the diagonal does not flicker between two directions
  const was = held[0], lean = was == null ? 1 : was % 2 ? 1.25 : 0.8, d = Math.abs(x) * lean > Math.abs(y) ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0;
  if (d === was) return;
  held.length = 0; held.push(d);
  pad.querySelectorAll('i').forEach((i) => i.classList.toggle('on', +i.dataset.d === d));
}
pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); steer(e); });
pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) steer(e); });
for (const type of ['pointerup', 'pointercancel']) pad.addEventListener(type, () => { held.length = 0; pad.querySelectorAll('i').forEach((i) => i.classList.remove('on')); });
for (const [id, k] of [['fire', 'fire'], ['repair', 'repair']]) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); keys[k] = true; if (k === 'fire') keys.tap = true; b.classList.add('on'); });
  for (const type of ['pointerup', 'pointercancel']) b.addEventListener(type, () => { keys[k] = false; b.classList.remove('on'); });
}
addEventListener('contextmenu', (e) => { if (e.target.closest('#touch, #view')) e.preventDefault(); });
let fitTimer = 0; addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(() => { fit(); placeTools(); }, 80); });
function setMute(on) { mute(on); $('mute').textContent = on ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', String(!on)); }
setMute(isMuted());
$('mute').onclick = (e) => { setMute(!isMuted()); e.currentTarget.blur(); };

// ---------- Lobby and results ----------
const button = (text, go, on) => { const b = el('button', text, on ? 'on' : ''); b.type = 'button'; b.onclick = go; return b; };
const picture16 = (colour, stars = 0) => sheet(16, 16, (c) => c.drawImage(tank(colour, stars, 0, 0), 0, 0));
const MAP_COLOURS = { [BRICK]: '#b0561a', [STEEL]: '#d6d6d6', [WATER]: '#3a55e0', [TREES]: '#3da51f', [ICE]: '#b8cdd4' };
function thumb(mode, map) {
  if (map < 0) return sheet(74, 50, (c) => { c.font = '700 34px monospace'; c.textAlign = 'center'; c.fillStyle = '#ffe04a'; c.fillText('?', 37, 37); });
  const w = makeWorld(mode, map, 4);
  return sheet(w.w, w.h, (c) => { w.base.forEach((k, i) => { if (k) { c.fillStyle = MAP_COLOURS[k]; c.fillRect(i % w.w, Math.floor(i / w.w), 1, 1); } }); for (const s of w.stores) { c.fillStyle = COLOURS[s.side][1]; c.fillRect(s.x / 8, s.y / 8, s.size / 8, s.size / 8); } });
}
const person = (p, colour) => { const li = el('li', null, p.online ? '' : 'gone'); li.append(picture16(colour), el('span', p.name + (p.id === room.you ? ' (you)' : '') + (p.id === room.hostId ? ' ★' : ''))); return li; };
function options(parts) {
  const host = room.you === room.hostId, box = el('div', null, 'choice'), pick = (k, v) => () => send({ type: 'choose', [k]: v });
  const line = (name, list) => { const row = el('div', null, 'row'); row.append(...list); box.append(el('span', name), row); return row; };
  if (!host) { parts.push(el('p', `${{ teams: 'Two teams', alone: 'Free for all', build: 'Build and battle' }[room.mode]}${room.mode === 'build' ? '' : ` · ${room.map < 0 ? 'surprise map' : MAPS[room.map].name}`} · ${room.minutes} minutes · first to ${room.goal} stores`), el('p', `${room.people.find((p) => p.id === room.hostId)?.name} starts the match.`, 'muted')); return; }
  line('Mode', [button('Two teams', pick('mode', 'teams'), room.mode === 'teams'), button('Free for all', pick('mode', 'alone'), room.mode === 'alone'), button('Build and battle', pick('mode', 'build'), room.mode === 'build')]);
  line('Win with', S.goals.map((n) => button(`${n} stores`, pick('goal', n), room.goal === n)));
  line('Time', S.minutes.map((n) => button(`${n} min`, pick('minutes', n), room.minutes === n)));
  if (room.mode === 'build') box.append(el('span', 'Map'), el('small', `Two teams. First you get ${S.build / 60} minutes to build your half, out of sight of the other team.`));
  else line('Map', [-1, ...MAPS.keys()].map((i) => { const b = button('', pick('map', i), room.map === i); b.append(thumb(room.mode, i), el('span', i < 0 ? 'Surprise' : MAPS[i].name)); return b; })).classList.add('maps');
  parts.push(box);
  const n = room.people.filter((p) => p.online).length, tooMany = room.mode === 'alone' && n > S.maxAlone, start = button(room.phase === 'over' ? 'Play again' : 'Start', () => send({ type: 'start' }));
  start.classList.add('main'); start.disabled = n < S.minPlayers || tooMany;
  const row = el('div', null, 'row'); row.append(start); parts.push(row);
  if (n < S.minPlayers) parts.push(el('p', 'You need at least two players.', 'muted')); else if (tooMany) parts.push(el('p', `Free for all is for up to ${S.maxAlone} players. Choose two teams instead.`, 'muted'));
}
function people(parts) {
  if (room.mode === 'alone') { const ul = el('ul', null, 'names all'); ul.append(...room.people.map((p, i) => person(p, i % 8))); parts.push(ul); return; }
  const box = el('div', null, 'sides'), mine = room.people.find((p) => p.id === room.you)?.side;
  for (const side of [0, 1]) {
    const s = el('section'), ul = el('ul', null, 'names'), list = room.people.filter((p) => p.side === side), head = el('b', `${NAMES[side]} (${list.length})`, 'head');
    s.style.borderColor = COLOURS[side][1]; head.style.color = COLOURS[side][2]; ul.append(...list.map((p) => person(p, side)));
    s.append(head, ul); if (mine !== side) s.append(button(`Join ${NAMES[side]}`, () => send({ type: 'side', side })));
    box.append(s);
  }
  parts.push(box);
  if (room.you === room.hostId && room.people.length > 2) { const row = el('div', null, 'row'); row.append(button('Shuffle the teams', () => send({ type: 'shuffle' }))); parts.push(row); }
}
function help() {
  const d = el('details', null, 'help'), dl = el('dl'); d.append(el('summary', 'How to play'));
  for (const [k, v] of touch ? [['Cross', 'drive'], ['Fire', 'shoot; hold it to keep shooting'], ['Repair', 'hold it beside your store to rebuild its bricks']] : [['WASD or arrows', 'drive'], ['Space', 'shoot; hold it to keep shooting'], ['E', 'hold it beside your store to rebuild its bricks'], ['M', 'sound on or off']]) dl.append(el('dt', k), el('dd', v));
  for (const [k, v] of [['Stores', `${S.store} hits blow one up. After a hit it flashes white and can’t be hit for a few seconds. Left alone, it slowly mends.`], ['Range', `shells fly ${S.range} blocks, and a store can only be hurt from within ${S.close}`], ['Build and battle', 'put up walls in your half, move your store, and make it look like brick or steel. A disguise holds until the first hit.'], ['Stars', 'beat a tank to win one: faster shells, then two shells at once, then shells that break steel. You lose them with your tank.'], ['Ultimate', `blow up a store for ${S.ultimate} seconds of a random power:`], ['Juggernaut', 'nothing hurts you, and you crush bricks'], ['Laser', `a beam right across the field; stores only within ${S.close} blocks`], ['Ghost', 'nearly invisible, and drives through walls'], ['Barrage', 'every shot goes all four ways'], ['Walls', 'all grow back after a while']]) dl.append(el('dt', k), el('dd', v));
  d.append(dl); d.open = helpOpen; d.ontoggle = () => { helpOpen = d.open; }; return d;
}
let helpOpen = false;
function results(parts) {
  const r = room.results, name = (id) => room.people.find((p) => p.id === id)?.name || known.get(id) || 'Someone who left', winner = NAMES[r.side];
  const top = r.tanks.find((t) => t.side === r.side), alone = r.mode === 'alone', head = el('h2', alone && top ? `${name(top.id)} wins` : `${winner} wins`);
  head.style.color = COLOURS[r.side][2]; parts.push(head);
  if (!alone) parts.push(el('p', `${NAMES[0]} ${r.sides[0].stores} : ${r.sides[1].stores} ${NAMES[1]}`));
  const table = el('table'), tr = el('tr'); for (const h of ['', 'Name', 'Stores', 'Tanks', 'Lost', 'Repairs']) tr.append(el('th', h)); table.append(tr);
  for (const t of r.tanks) { const row = el('tr', null, t.id === room.you ? 'you' : ''), a = el('td'); a.append(picture16(t.side)); row.append(a, el('td', name(t.id)), el('td', t.stores), el('td', t.kills), el('td', t.deaths), el('td', t.repaired)); table.append(row); }
  parts.push(table);
  if (r.awards.length) { const ul = el('ul', null, 'awards'); for (const a of r.awards) { const li = el('li'); li.append(el('b', a.title), el('span', name(a.id)), el('br'), el('small', a.text)); ul.append(li); } parts.push(el('h3', 'Awards'), ul); }
}
const known = new Map();
function showRoom() {
  for (const p of room.people) known.set(p.id, p.name);
  if (match && room.phase !== 'lobby') return; // results come once GAME OVER has been shown
  if (room.phase === 'playing') return;
  match = null; W = null; engine(false);
  document.body.classList.remove('field', 'building'); $('build').hidden = true; $('view').hidden = true; $('corner').hidden = true; $('touch').hidden = true;
  const parts = [], panel = $('panel'), at = panel.scrollTop;
  if (room.phase === 'over' && room.results) results(parts);
  else { const h = el('h1'); h.setAttribute('aria-label', 'Flank-T'); h.append(title('FLANK-T')); parts.push(h); if (room.urls.length) parts.push(el('div', 'Friends on the same Wi-Fi can join at:'), ...room.urls.map((u) => el('div', u, 'url'))); }
  if (room.phase === 'over') parts.push(el('h3', 'Next match'));
  people(parts); options(parts); parts.push(help());
  const row = el('div', null, 'row'); row.append(button('Back to all games', goHome)); parts.push(row);
  panel.replaceChildren(...parts); panel.hidden = false; panel.scrollTop = at;
}

const status = (text) => { $('status').hidden = !text; $('status').textContent = text; };
$('join').querySelector('h1').append(title('FLANK-T'));
$('name').value = store.read(localStorage, 'name') || '';
$('join').onsubmit = (e) => {
  e.preventDefault();
  const name = $('name').value.trim(); if (!name) return;
  store.write(localStorage, 'name', name); store.write(sessionStorage, 'flankName', name);
  $('name').blur(); $('join').hidden = true; connect(name, onMessage, status);
};
function goHome() { if (!match || match.over || !match.who.has(room.you) || confirm('Leave the match and go back to all games?')) { store.write(sessionStorage, 'flankName', ''); location.href = '/'; } }
$('leave').onclick = goHome; document.querySelector('.home').onclick = goHome;
const back = store.read(sessionStorage, 'flankName'); // refreshed: go straight back in
if (back) { $('name').value = back; $('join').requestSubmit(); }
