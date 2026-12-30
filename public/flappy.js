'use strict';
// Flap Race. Uses the helpers, connection, chat and scoreboard from client.js.

// ---------- Flying (no drawing in here) ----------
const FLY = { speed: 230, boost: 370, gravity: 1500, flap: -430, ground: 540, radius: 14, pipe: 35, crash: 1.2, safe: 1.6, star: 4, bolt: 1.6 };
const wave = (o, t) => Math.sin(t * 2 * Math.PI / o.period + o.phase);
const gateAt = (g, t) => {
  const y = g.y + g.move * wave(g, t), half = (g.gap + g.pulse * wave(g, t)) / 2;
  return { top: y - half, bottom: y + half };
};
const beeY = (b, t) => b.y + b.move * wave(b, t);
const newBird = x => ({ x, y: 270, vy: 0, dead: 0, safe: x ? FLY.safe : 0, star: 0, bolt: 0, taken: new Set(), done: false });

function touching(b, course, t) {
  const r = FLY.radius;
  for (const g of course.gates) {
    const dx = Math.max(0, Math.abs(b.x - g.x) - FLY.pipe);
    if (dx >= r) continue;
    const { top, bottom } = gateAt(g, t), reach = Math.sqrt(r * r - dx * dx);
    if (b.y - reach < top || b.y + reach > bottom) return true;
  }
  return course.bees.some(e => Math.hypot(b.x - e.x, b.y - beeY(e, t)) < r + 15);
}
// Moves the bird by dt seconds. Returns 'crash' or the index of an item it picked up, if any.
function flyStep(b, course, t, dt) {
  if (b.dead > 0) {
    b.dead -= dt;
    b.vy += FLY.gravity * dt;
    b.y = Math.min(FLY.ground - FLY.radius, b.y + b.vy * dt);
    if (b.dead <= 0) { // back in the air, just before the gate that comes next
      const next = course.gates.find(g => g.x + FLY.pipe + FLY.radius > b.x);
      if (next) { b.x = Math.min(b.x, next.x - 165); b.y = next.y; } else b.y = 270;
      b.vy = FLY.flap;
      b.safe = FLY.safe;
    }
    return null;
  }
  b.x += (b.bolt > 0 ? FLY.boost : FLY.speed) * dt;
  b.vy += FLY.gravity * dt;
  b.y += b.vy * dt;
  if (b.y < FLY.radius) { b.y = FLY.radius; b.vy = Math.max(0, b.vy); }
  b.bolt = Math.max(0, b.bolt - dt);
  const shielded = b.star > 0 || b.safe > 0;
  b.star = Math.max(0, b.star - dt);
  b.safe = Math.max(0, b.safe - dt);
  const floor = b.y > FLY.ground - FLY.radius;
  if (shielded) {
    if (floor) { b.y = FLY.ground - FLY.radius; b.vy = FLY.flap; }
    if (!b.star && !b.safe && touching(b, course, t)) b.safe = 0.05; // don't run out inside a pipe
  } else if (floor || touching(b, course, t)) {
    Object.assign(b, { dead: FLY.crash, vy: -350, bolt: 0 });
    return 'crash';
  }
  for (let i = 0; i < course.items.length; i++) {
    const item = course.items[i];
    if (b.taken.has(i) || Math.hypot(b.x - item.x, b.y - item.y) > FLY.radius + 18) continue;
    b.taken.add(i);
    if (item.k === 'star') b.star = FLY.star;
    if (item.k === 'bolt') b.bolt = FLY.bolt;
    return i;
  }
  return null;
}

// ---------- The game on screen ----------
const fly = (() => {
  const cv = $('sky'), c = cv.getContext('2d');
  const DELAY = 130; // others are shown this many ms late, so their movement can be smoothed
  let course = null, me = null, startsAt = 0, last = 0, behind = 0, sentAt = 0, rankAt = 0, rank = 0;
  let camera = 0, sparks = [], others = new Map(), running = false;

  const raceTime = now => (now - startsAt) / 1000;
  const racing = () => !!state && state.phase === 'playing' && !!me;
  const flags = b => (b.dead > 0 ? 1 : 0) | (b.star > 0 ? 2 : 0) | (b.bolt > 0 ? 4 : 0) | (b.safe > 0 ? 8 : 0);
  const mySelf = () => state.players.find(p => p.id === state.you);

  function onMessage(m) {
    const now = performance.now();
    if (m.type === 'course') {
      course = m.course;
      startsAt = now + m.startsIn;
      me = newBird(m.x);
      me.done = m.done;
      m.coins.forEach(i => me.taken.add(i));
      others.clear(); sparks = []; rank = 0; behind = 0;
      if (document.activeElement) document.activeElement.blur(); // so Space flaps instead of typing
    } else if (m.type === 'birds') {
      const here = new Set(m.list.map(b => b[0]));
      for (const id of others.keys()) if (!here.has(id)) others.delete(id);
      for (const [id, x, y, f] of m.list) {
        const track = others.get(id) || [];
        track.push({ t: now, x, y, f });
        if (track.length > 8) track.shift();
        others.set(id, track);
      }
    }
  }
  function placeOf(id, now) {
    const track = others.get(id);
    if (!track) return null;
    const t = now - DELAY;
    let i = track.length - 1;
    while (i > 0 && track[i - 1].t > t) i--;
    const b = track[i], a = track[i - 1];
    // A jump backwards is a respawn, not a flight.
    if (!a || b.x < a.x - 5) return b;
    const k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1)));
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, f: b.f };
  }

  function report() {
    sentAt = performance.now();
    send({ type: 'pos', x: Math.round(me.x), y: Math.round(me.y), flags: flags(me) });
  }
  function flap() {
    if (!racing() || me.done || me.dead > 0 || raceTime(performance.now()) < 0) return;
    me.vy = FLY.flap;
    burst(me.x - 12, me.y + 8, '#fff', 3);
  }
  function burst(x, y, color, count) {
    if (calm) return;
    for (let i = 0; i < count; i++) sparks.push({ x, y, vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.7) * 300, life: 0.6, color });
  }

  function update(now, dt) {
    const t = raceTime(now);
    if (racing() && !me.done && t >= 0) {
      behind = Math.min(0.1, behind + dt);
      const step = 1 / 120;
      while (behind >= step && !me.done) {
        behind -= step;
        const event = flyStep(me, course, t - behind, step);
        if (event === 'crash') burst(me.x, me.y, '#ff5a5f', 18);
        else if (event !== null) {
          const item = course.items[event];
          burst(item.x, item.y, '#ffd02e', item.k === 'coin' ? 5 : 16);
          if (item.k === 'coin') { report(); send({ type: 'coin', i: event }); }
        }
        if (me.x >= course.finish) { me.done = true; report(); }
      }
      if (now - sentAt > 60) report();
    }
    for (const s of sparks) { s.life -= dt; s.vy += 500 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
    sparks = sparks.filter(s => s.life > 0);
    if (racing() && now - rankAt > 400) {
      rankAt = now;
      if (me.done) rank = state.players.filter(p => p.guessed && p.took < (mySelf().took ?? Infinity)).length + 1;
      else if (me.x > 300) rank = 1 + state.players.filter(p => p.id !== state.you && (p.guessed || (others.get(p.id)?.at(-1).x ?? 0) > me.x)).length;
      renderWord(headline(), false);
    }
  }
  function headline() {
    if (!racing() || !rank || state.players.length < 2) return 'Flap Race';
    const tens = rank % 100 > 10 && rank % 100 < 14 ? 0 : rank % 10;
    return `${rank}${['th', 'st', 'nd', 'rd'][tens] || 'th'} of ${state.players.length}`;
  }

  // ---------- Drawing ----------
  function box(x, y, w, h, r, fill, line = '#22223b') {
    c.beginPath(); c.roundRect(x, y, w, h, r);
    c.fillStyle = fill; c.fill();
    if (line) { c.strokeStyle = line; c.lineWidth = 3; c.stroke(); }
  }
  function circle(x, y, r, fill, line) {
    c.beginPath(); c.arc(x, y, r, 0, 7);
    c.fillStyle = fill; c.fill();
    if (line) { c.strokeStyle = line; c.lineWidth = 2.5; c.stroke(); }
  }
  function label(text, x, y, size, align = 'center') {
    c.font = `800 ${size}px Nunito, "Segoe UI", system-ui, sans-serif`;
    c.textAlign = align; c.lineJoin = 'round'; c.lineWidth = size / 4;
    c.strokeStyle = '#22223b'; c.strokeText(text, x, y);
    c.fillStyle = '#fff'; c.fillText(text, x, y);
  }
  function starShape(x, y, r) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? r / 2 : r;
      c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    c.closePath(); c.fillStyle = '#ffd02e'; c.fill(); c.strokeStyle = '#22223b'; c.lineWidth = 2.5; c.stroke();
  }
  function drawItem(item, now) {
    const y = item.y + (calm ? 0 : Math.sin(now / 300 + item.x) * 4);
    if (item.k === 'star') return starShape(item.x, y, 21);
    if (item.k === 'coin') {
      c.beginPath(); c.ellipse(item.x, y, calm ? 10 : 3 + 8 * Math.abs(Math.cos(now / 350 + item.x)), 12, 0, 0, 7);
      c.fillStyle = '#ffd02e'; c.fill(); c.strokeStyle = '#a87900'; c.lineWidth = 3; c.stroke();
      return;
    }
    circle(item.x, y, 20, '#35c3f3', '#22223b');
    c.beginPath(); c.moveTo(item.x + 4, y - 14); c.lineTo(item.x - 9, y + 3); c.lineTo(item.x - 1, y + 3);
    c.lineTo(item.x - 4, y + 14); c.lineTo(item.x + 9, y - 3); c.lineTo(item.x + 1, y - 3); c.closePath();
    c.fillStyle = '#fff'; c.fill();
  }
  function drawGate(g, t, sky) {
    const { top, bottom } = gateAt(g, t), color = g.move ? '#ff9f1c' : g.pulse ? '#f064a8' : '#3ecf72', p = FLY.pipe;
    box(g.x - p + 4, sky - 20, p * 2 - 8, top - sky + 10, 0, color);
    box(g.x - p + 4, bottom + 10, p * 2 - 8, FLY.ground - bottom, 0, color);
    c.fillStyle = '#ffffff55';
    c.fillRect(g.x - p + 11, sky - 20, 9, top - sky); c.fillRect(g.x - p + 11, bottom + 20, 9, Math.max(0, FLY.ground - bottom - 20));
    box(g.x - p, top - 26, p * 2, 26, 6, color);
    box(g.x - p, bottom, p * 2, 26, 6, color);
  }
  function drawBee(b, t, now) {
    const y = beeY(b, t), beat = calm ? 0 : Math.sin(now / 30) * 5;
    c.beginPath(); c.ellipse(b.x + 2, y - 17, 7, 11 + beat, 0.4, 0, 7); c.fillStyle = '#ffffffcc'; c.fill();
    c.beginPath(); c.moveTo(b.x + 16, y - 5); c.lineTo(b.x + 27, y); c.lineTo(b.x + 16, y + 5); c.fillStyle = '#22223b'; c.fill();
    c.beginPath(); c.ellipse(b.x, y, 19, 14, 0, 0, 7); c.fillStyle = '#ff5a5f'; c.fill(); c.strokeStyle = '#22223b'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#22223b'; c.fillRect(b.x, y - 12, 4, 24); c.fillRect(b.x + 8, y - 10, 4, 20);
    circle(b.x - 9, y - 3, 4, '#fff'); circle(b.x - 10, y - 3, 2, '#22223b');
  }
  function drawBird(p, x, y, f, tilt, now, mine) {
    c.save();
    c.globalAlpha = (mine ? 1 : 0.55) * (f & 8 && !(f & 2) && now % 240 < 120 ? 0.4 : 1);
    if (f & 4) { c.fillStyle = '#ffffffaa'; for (let i = 0; i < 3; i++) c.fillRect(x - 62 + i * 6, y - 10 + i * 9, 36, 3); }
    c.translate(x, y);
    if (f & 2) circle(0, 0, 25 + (calm ? 0 : Math.sin(now / 80) * 3), '#ffe97a99', '#ffd02e');
    c.rotate(f & 1 ? Math.PI : tilt);
    c.beginPath(); c.moveTo(12, -3); c.lineTo(26, 3); c.lineTo(12, 8); c.closePath();
    c.fillStyle = '#ff9f1c'; c.fill(); c.strokeStyle = '#22223b'; c.lineWidth = 2.5; c.stroke();
    circle(0, 0, 16, BRIGHT[p.id % BRIGHT.length], '#22223b');
    circle(7, -6, 5.5, '#fff', '#22223b'); circle(9, -6, 2.2, '#22223b');
    c.beginPath(); c.ellipse(-7, 3 + (f & 1 ? 0 : tilt * 6), 9, 6, -tilt, 0, 7); c.fillStyle = '#fff'; c.fill(); c.stroke();
    c.restore();
    if (!mine) { c.globalAlpha = 0.8; label(p.name, x, y - 26, 13); c.globalAlpha = 1; }
  }

  function draw(now) {
    const ratio = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(cv.clientWidth * ratio), h = Math.round(cv.clientHeight * ratio);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    // The course is 600 high; tall, narrow screens get extra sky instead of a shorter view ahead.
    const scale = Math.min(h / 600, w / 640), width = w / scale, sky = 600 - h / scale;
    const t = raceTime(now), birds = [];
    if (course && state) {
      for (const p of state.players) {
        if (p.id === state.you || p.guessed || !p.online) continue;
        const b = placeOf(p.id, now);
        if (b) birds.push([p, b]);
      }
    }
    let focus = me ? me.x : now / 25;
    // After finishing, watch whoever is in front of those still flying.
    if (me && me.done && birds.length) focus = Math.max(...birds.map(([, b]) => b.x));
    const target = focus - width * 0.28;
    camera = me && !me.done && Math.abs(target - camera) < 60 ? target : camera + (target - camera) * 0.12;

    c.setTransform(scale, 0, 0, scale, 0, h - 600 * scale);
    const shade = c.createLinearGradient(0, sky, 0, FLY.ground);
    shade.addColorStop(0, '#43bdf0'); shade.addColorStop(1, '#d9f5ff');
    c.fillStyle = shade; c.fillRect(0, sky, width, 600 - sky);
    const scroll = (speed, every, paint) => {
      const off = camera * speed, first = Math.floor(off / every) - 1;
      for (let i = first; i * every - off < width + every; i++) paint(i * every - off, Math.abs(i * 7919) % 5);
    };
    scroll(0.15, 260, (x, n) => { for (const [dx, r] of [[0, 24], [28, 32], [60, 22]]) circle(x + dx, 70 + n * 34, r, '#ffffffcc'); });
    scroll(0.35, 300, (x, n) => { c.beginPath(); c.ellipse(x, FLY.ground, 210, 90 + n * 22, 0, Math.PI, 0); c.fillStyle = '#a5e3a0'; c.fill(); });

    c.save();
    c.translate(-camera, 0);
    if (course) {
      const near = o => o.x > camera - 80 && o.x < camera + width + 80;
      for (let y = sky - sky % 20 - 20; y < FLY.ground; y += 20) {
        for (let i = 0; i < 3; i++) { c.fillStyle = (y / 20 + i) % 2 ? '#22223b' : '#fff'; c.fillRect(course.finish + i * 20, y, 20, 20); }
      }
      course.gates.filter(near).forEach(g => drawGate(g, t, sky));
      course.items.forEach((item, i) => { if (near(item) && !me.taken.has(i)) drawItem(item, now); });
      course.bees.filter(near).forEach(b => drawBee(b, t, now));
    }
    c.restore();
    box(-10, FLY.ground, width + 20, 80, 0, '#e8c27a');
    c.fillStyle = '#5fcf5a'; c.fillRect(0, FLY.ground + 1, width, 16);
    scroll(1, 60, x => { c.fillStyle = '#48b544'; c.fillRect(x, FLY.ground + 1, 30, 16); });

    c.save();
    c.translate(-camera, 0);
    for (const [p, b] of birds) if (b.x > camera - 60 && b.x < camera + width + 60) drawBird(p, b.x, b.y, b.f, 0, now, false);
    if (me && state && !me.done) {
      const hover = t < 0 && !calm ? Math.sin(now / 200) * 8 : 0;
      drawBird(mySelf(), me.x, me.y + hover, flags(me), Math.max(-0.5, Math.min(1.1, me.vy / 600)), now, true);
    }
    for (const s of sparks) { c.globalAlpha = s.life / 0.6; circle(s.x, s.y, 4, s.color); }
    c.globalAlpha = 1;
    c.restore();

    if (!course || !state || !['countdown', 'playing'].includes(state.phase)) return;
    // Everyone's progress along the course.
    const left = 24, long = width - 48, at = x => left + long * Math.min(1, x / course.finish), line = sky + 20;
    box(left, line - 4, long, 8, 4, '#fff');
    for (const [p, b] of birds) circle(at(b.x), line, 7, BRIGHT[p.id % BRIGHT.length], '#22223b');
    circle(at(me.x), line, 10, BRIGHT[state.you % BRIGHT.length], '#22223b');
    const coins = [...me.taken].filter(i => course.items[i].k === 'coin').length;
    circle(36, line + 34, 11, '#ffd02e', '#a87900');
    label(coins, 56, line + 42, 22, 'left');
    if (t < 0) {
      label(Math.ceil(-t), width / 2, 235, 110);
      label('Tap, click or press Space to flap', width / 2, 420, Math.min(28, width / 24));
    } else if (t < 0.8) label('Go!', width / 2, 235, 110);
    else if (me.done) label('Finished!', width / 2, 120, 44);
  }

  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    update(now, dt);
    draw(now);
    requestAnimationFrame(frame);
  }
  function start() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  cv.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (document.activeElement) document.activeElement.blur();
    flap();
  };
  addEventListener('keydown', e => {
    if (!isFly() || !racing() || !['Space', 'ArrowUp', 'KeyW'].includes(e.code)) return;
    if (/^(INPUT|SELECT|BUTTON)$/.test(e.target.tagName)) return;
    e.preventDefault();
    if (!e.repeat) flap();
  });
  $('pick-fly').onclick = () => pick('fly', 'Flap Race');

  return { onMessage, headline, start, flap, bird: () => me, course: () => course, time: () => raceTime(performance.now()) };
})();
