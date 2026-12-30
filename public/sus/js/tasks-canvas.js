// Canvas mini-games. Each returns a cleanup function.

function panelBg(g, w, h, top = '#3a4152', bottom = '#252a36') {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, top); grd.addColorStop(1, bottom);
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (const [x, y] of [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]]) {
    g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
  }
}

MINIGAMES.wires = (body, api) => {
  const W = 520, H = 380;
  const { cv, g } = makeCanvas(body, W, H);
  const COLS = ['#ff3b3b', '#3b7bff', '#ffe23b', '#ff3bd8'];
  const left = shuffle([0, 1, 2, 3]), right = shuffle([0, 1, 2, 3]);
  const ly = (i) => 75 + i * 78;
  const done = [false, false, false, false];
  let drag = null;
  const node = (side, i) => ({ x: side === 'L' ? 72 : W - 72, y: ly(i) });

  const stop = animLoop(() => {
    panelBg(g, W, H);
    g.fillStyle = '#1b1f29';
    g.fillRect(40, 30, 10, H - 60); g.fillRect(W - 50, 30, 10, H - 60);
    for (let i = 0; i < 4; i++) {
      for (const side of ['L', 'R']) {
        const ci = side === 'L' ? left[i] : right[i];
        const p = node(side, i);
        g.fillStyle = COLS[ci];
        g.fillRect(side === 'L' ? 0 : W - 60, p.y - 9, 60, 18);
        g.fillStyle = '#c0c6d2';
        g.fillRect(side === 'L' ? 56 : W - 72, p.y - 12, 16, 24);
        const lit = side === 'L' ? done[ci] : done[ci];
        g.fillStyle = lit ? '#ffe86b' : '#444a57';
        g.beginPath(); g.arc(side === 'L' ? 22 : W - 22, p.y - 22, 5, 0, Math.PI * 2); g.fill();
      }
    }
    g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const ci = left[i];
      if (!done[ci]) continue;
      const a = node('L', i), b = node('R', right.indexOf(ci));
      g.strokeStyle = COLS[ci]; g.lineWidth = 16;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    if (drag) {
      const a = node('L', drag.i);
      g.strokeStyle = COLS[left[drag.i]]; g.lineWidth = 16;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(drag.x, drag.y); g.stroke();
      g.fillStyle = '#c0c6d2'; g.fillRect(drag.x - 8, drag.y - 12, 16, 24);
    }
  });

  const down = (e) => {
    const p = canvasPoint(cv, e);
    for (let i = 0; i < 4; i++) {
      const n = node('L', i);
      if (!done[left[i]] && Math.hypot(p.x - n.x, p.y - n.y) < 40 && p.x < 160) {
        drag = { i, x: p.x, y: p.y };
        cv.setPointerCapture(e.pointerId);
        return;
      }
    }
  };
  const move = (e) => { if (drag) Object.assign(drag, canvasPoint(cv, e)); };
  const up = (e) => {
    if (!drag) return;
    const p = canvasPoint(cv, e);
    for (let i = 0; i < 4; i++) {
      const n = node('R', i);
      if (Math.hypot(p.x - n.x, p.y - n.y) < 45 && right[i] === left[drag.i]) {
        done[left[drag.i]] = true;
        Sound.play('step');
      }
    }
    drag = null;
    if (done.every(Boolean)) api.complete();
  };
  cv.addEventListener('pointerdown', down);
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', () => (drag = null));
  return stop;
};

MINIGAMES.swipe = (body, api) => {
  const W = 520, H = 340;
  const { cv, g } = makeCanvas(body, W, H);
  let state = 'wallet', msg = 'Click the card to insert it.', msgColor = '#9cf';
  const card = { x: 70, y: 220, w: 150, h: 92 };
  let anim = 0, dragStart = null, startT = 0, offX = 0;
  const trackL = 40, trackR = W - 40 - card.w;

  const stop = animLoop((dt) => {
    if (state === 'inserting') {
      anim = Math.min(1, anim + dt * 3);
      card.x = 70 + (trackL - 70) * anim;
      card.y = 220 + (98 - 220) * anim;
      if (anim >= 1) { state = 'ready'; msg = 'Please swipe card.'; msgColor = '#9cf'; }
    }
    if (state === 'reset') {
      card.x += (trackL - card.x) * Math.min(1, dt * 10);
      if (Math.abs(card.x - trackL) < 1) { card.x = trackL; state = 'ready'; }
    }
    panelBg(g, W, H, '#4a5163', '#2b303c');
    g.fillStyle = '#10141c'; rrect(g, 30, 18, W - 60, 48, 8); g.fill();
    g.fillStyle = msgColor; g.font = '600 20px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(msg, W / 2, 42);
    g.fillStyle = '#1b1f29'; rrect(g, 20, 86, W - 40, 120, 10); g.fill();
    g.fillStyle = '#0c0f15'; g.fillRect(20, 140, W - 40, 10);
    g.fillStyle = state === 'done' ? '#4cff8f' : '#ff4c4c';
    g.beginPath(); g.arc(W - 40, 100, 7, 0, Math.PI * 2); g.fill();
    if (state === 'wallet' || state === 'inserting') {
      g.fillStyle = '#6b4a2b'; rrect(g, 40, 250, 230, 80, 10); g.fill();
    }
    g.fillStyle = '#f6f2e6'; rrect(g, card.x, card.y, card.w, card.h, 8); g.fill();
    g.fillStyle = '#3b7bff'; g.fillRect(card.x, card.y + 12, card.w, 16);
    g.fillStyle = '#aab'; g.fillRect(card.x + 12, card.y + 40, 40, 34);
    g.fillStyle = '#556'; g.font = '600 12px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'left';
    g.fillText('CREW ID', card.x + 62, card.y + 50);
    g.fillText('ACCESS 7', card.x + 62, card.y + 68);
    if (state === 'wallet' || state === 'inserting') {
      g.fillStyle = '#7d5634'; rrect(g, 40, 282, 230, 50, 8); g.fill();
    }
  });

  const down = (e) => {
    const p = canvasPoint(cv, e);
    const onCard = p.x > card.x && p.x < card.x + card.w && p.y > card.y && p.y < card.y + card.h;
    if (state === 'wallet' && onCard) { state = 'inserting'; anim = 0; Sound.play('click'); return; }
    if (state === 'ready' && onCard) {
      state = 'swiping'; dragStart = p.x; offX = p.x - card.x; startT = performance.now();
      cv.setPointerCapture(e.pointerId);
    }
  };
  const move = (e) => {
    if (state !== 'swiping') return;
    const p = canvasPoint(cv, e);
    card.x = Math.max(trackL, Math.min(trackR, p.x - offX));
  };
  const up = () => {
    if (state !== 'swiping') return;
    const dt = (performance.now() - startT) / 1000;
    if (card.x >= trackR - 4) {
      if (dt < 0.35) { msg = 'Too fast. Try again.'; msgColor = '#ff8c8c'; Sound.play('error'); state = 'reset'; }
      else if (dt > 1.6) { msg = 'Too slow. Try again.'; msgColor = '#ff8c8c'; Sound.play('error'); state = 'reset'; }
      else { msg = 'Accepted. Thank you!'; msgColor = '#7dffa6'; state = 'done'; api.complete(); }
    } else { msg = 'Bad read. Try again.'; msgColor = '#ff8c8c'; Sound.play('error'); state = 'reset'; }
  };
  cv.addEventListener('pointerdown', down);
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up);
  return stop;
};

MINIGAMES.asteroids = (body, api) => {
  const W = 460, H = 460, NEED = 12;
  const { cv, g } = makeCanvas(body, W, H);
  cv.style.cursor = 'none';
  const rocks = [], parts = [];
  let spawnT = 0, hits = 0, mouse = { x: W / 2, y: H / 2 }, laser = 0, laserTo = null, finished = false;
  const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.5 + 0.5 }));

  const stop = animLoop((dt, t) => {
    spawnT -= dt;
    if (spawnT <= 0 && !finished) {
      spawnT = 0.55 + Math.random() * 0.4;
      rocks.push({ x: W + 30, y: 50 + Math.random() * (H - 100), vx: -(70 + Math.random() * 90), vy: (Math.random() - 0.5) * 50, r: 16 + Math.random() * 14, rot: 0, vr: (Math.random() - 0.5) * 3 });
    }
    rocks.forEach((r) => { r.x += r.vx * dt; r.y += r.vy * dt; r.rot += r.vr * dt; });
    for (let i = rocks.length - 1; i >= 0; i--) if (rocks[i].x < -40) rocks.splice(i, 1);
    parts.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
    laser = Math.max(0, laser - dt * 6);

    g.fillStyle = '#05140d'; g.fillRect(0, 0, W, H);
    g.save();
    g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 8, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#071d14'; g.fillRect(0, 0, W, H);
    stars.forEach((s) => { g.fillStyle = 'rgba(180,255,200,0.6)'; g.fillRect((s.x - t * 15 * s.s) % W + (s.x - t * 15 * s.s < 0 ? W : 0), s.y, s.s, s.s); });
    g.strokeStyle = 'rgba(80,255,140,0.15)'; g.lineWidth = 1;
    for (let i = 1; i < 6; i++) { g.beginPath(); g.arc(W / 2, H / 2, i * 40, 0, Math.PI * 2); g.stroke(); }
    rocks.forEach((r) => {
      g.save(); g.translate(r.x, r.y); g.rotate(r.rot);
      g.fillStyle = '#7d8a7e'; g.strokeStyle = '#3c473e'; g.lineWidth = 3;
      g.beginPath();
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, rr = r.r * (0.8 + ((k * 37) % 5) / 20); g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      g.closePath(); g.fill(); g.stroke();
      g.restore();
    });
    parts.forEach((p) => { g.fillStyle = `rgba(255,200,90,${p.life * 2})`; g.fillRect(p.x, p.y, 3, 3); });
    if (laser > 0 && laserTo) {
      g.strokeStyle = `rgba(120,255,160,${laser})`; g.lineWidth = 3;
      for (const sx of [30, W - 30]) { g.beginPath(); g.moveTo(sx, H - 20); g.lineTo(laserTo.x, laserTo.y); g.stroke(); }
    }
    g.restore();
    g.strokeStyle = '#3cff7a'; g.lineWidth = 2;
    g.beginPath(); g.arc(mouse.x, mouse.y, 16, 0, Math.PI * 2);
    g.moveTo(mouse.x - 24, mouse.y); g.lineTo(mouse.x - 8, mouse.y); g.moveTo(mouse.x + 8, mouse.y); g.lineTo(mouse.x + 24, mouse.y);
    g.moveTo(mouse.x, mouse.y - 24); g.lineTo(mouse.x, mouse.y - 8); g.moveTo(mouse.x, mouse.y + 8); g.lineTo(mouse.x, mouse.y + 24);
    g.stroke();
    g.fillStyle = '#3cff7a'; g.font = '600 20px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'center';
    g.fillText(`Destroyed: ${hits} / ${NEED}`, W / 2, H - 22);
  });

  cv.addEventListener('pointermove', (e) => { mouse = canvasPoint(cv, e); });
  cv.addEventListener('pointerdown', (e) => {
    const p = canvasPoint(cv, e);
    mouse = p; laser = 1; laserTo = p;
    Sound.play('click');
    for (let i = rocks.length - 1; i >= 0; i--) {
      const r = rocks[i];
      if (Math.hypot(r.x - p.x, r.y - p.y) < r.r + 8) {
        for (let k = 0; k < 14; k++) parts.push({ x: r.x, y: r.y, vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220, life: 0.5 });
        rocks.splice(i, 1);
        hits++;
        if (hits >= NEED && !finished) { finished = true; api.complete(); }
        break;
      }
    }
  });
  return stop;
};

MINIGAMES.filter = (body, api) => {
  const W = 480, H = 360;
  const { cv, g } = makeCanvas(body, W, H);
  const leaves = Array.from({ length: 7 }, () => ({ x: 170 + Math.random() * 270, y: 40 + Math.random() * 280, rot: Math.random() * 6, vx: 0, vy: 0, gone: false, out: 0, hue: Math.random() < 0.5 ? '#6cbf3c' : '#a8c94a' }));
  let drag = null;
  const stop = animLoop((dt, t) => {
    leaves.forEach((l) => {
      if (l.gone) { l.out = Math.min(1, l.out + dt * 3); l.x -= 300 * dt; return; }
      if (drag && drag.leaf === l) return;
      l.x += Math.sin(t * 2 + l.rot) * 8 * dt;
      l.y += Math.cos(t * 1.7 + l.rot) * 8 * dt;
      if (l.x < 110) l.x -= 60 * dt;
      if (l.x < 60) l.gone = true;
    });
    panelBg(g, W, H, '#5d6b5c', '#394238');
    g.fillStyle = '#1a1f1a'; rrect(g, 0, 100, 60, 160, 10); g.fill();
    g.strokeStyle = '#3a453a'; g.lineWidth = 4;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(8, 112 + i * 26); g.lineTo(52, 112 + i * 26); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.font = '700 26px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'center';
    const ax = 95 + Math.sin(t * 6) * 6;
    g.fillText('◀', ax, 190);
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2;
    for (let x = 80; x < W; x += 30) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x, H - 20); g.stroke(); }
    leaves.forEach((l) => {
      if (l.out >= 1) return;
      g.save(); g.translate(l.x, l.y); g.rotate(l.rot + t * 0.3); g.globalAlpha = 1 - l.out;
      g.fillStyle = l.hue;
      g.beginPath(); g.ellipse(0, 0, 26, 12, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#3d6b21'; g.lineWidth = 2; g.beginPath(); g.moveTo(-24, 0); g.lineTo(24, 0); g.stroke();
      g.restore();
    });
    const left = leaves.filter((l) => !l.gone).length;
    g.fillStyle = '#e8ffe0'; g.font = '600 18px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'right';
    g.fillText(`Leaves left: ${left}`, W - 20, 30);
  });
  const check = () => { if (leaves.every((l) => l.gone)) { api.complete(); return true; } return false; };
  let doneFlag = false;
  const poll = setInterval(() => { if (!doneFlag && check()) doneFlag = true; }, 150);
  cv.addEventListener('pointerdown', (e) => {
    const p = canvasPoint(cv, e);
    for (const l of leaves) if (!l.gone && Math.hypot(l.x - p.x, l.y - p.y) < 30) { drag = { leaf: l, dx: l.x - p.x, dy: l.y - p.y }; cv.setPointerCapture(e.pointerId); break; }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = canvasPoint(cv, e);
    drag.leaf.x = p.x + drag.dx; drag.leaf.y = p.y + drag.dy;
  });
  cv.addEventListener('pointerup', () => {
    if (drag && drag.leaf.x < 90) { drag.leaf.gone = true; Sound.play('whoosh'); }
    drag = null;
  });
  return () => { stop(); clearInterval(poll); };
};

MINIGAMES.calibrate = (body, api) => {
  const W = 480, H = 390;
  const { cv, g } = makeCanvas(body, W, H);
  const rows = [
    { col: '#ffd23b', speed: 2.2, a: Math.random() * 6, locked: false },
    { col: '#3bb2ff', speed: 3.0, a: Math.random() * 6, locked: false },
    { col: '#3bffd8', speed: 3.8, a: Math.random() * 6, locked: false },
  ];
  let active = 0, flash = 0;
  const TARGET = -Math.PI / 2, ZONE = 0.42;
  const btn = (i) => ({ x: 300, y: 50 + i * 115, w: 140, h: 60 });
  const norm = (a) => { a = (a - TARGET) % (Math.PI * 2); if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; };
  const stop = animLoop((dt) => {
    flash = Math.max(0, flash - dt * 2);
    rows.forEach((r, i) => { if (!r.locked) r.a += r.speed * dt; });
    panelBg(g, W, H);
    if (flash > 0) { g.fillStyle = `rgba(255,60,60,${flash * 0.35})`; g.fillRect(0, 0, W, H); }
    rows.forEach((r, i) => {
      const cx = 150, cy = 80 + i * 115;
      g.fillStyle = '#151922'; g.beginPath(); g.arc(cx, cy, 48, 0, Math.PI * 2); g.fill();
      g.strokeStyle = r.col; g.lineWidth = 10; g.globalAlpha = i === active || r.locked ? 1 : 0.35;
      g.beginPath(); g.arc(cx, cy, 40, TARGET - ZONE / 2, TARGET + ZONE / 2); g.stroke();
      g.globalAlpha = 1;
      const a = r.locked ? TARGET : r.a;
      g.strokeStyle = '#fff'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42); g.stroke();
      g.fillStyle = r.col; g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill();
      const b = btn(i);
      g.fillStyle = r.locked ? '#2f6b3f' : i === active ? '#4a5268' : '#2c303b';
      rrect(g, b.x, b.y, b.w, b.h, 10); g.fill();
      g.fillStyle = r.locked ? '#9effb7' : '#e9edf5'; g.font = '600 18px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(r.locked ? 'LOCKED' : 'CALIBRATE', b.x + b.w / 2, b.y + b.h / 2);
    });
  });
  cv.addEventListener('pointerdown', (e) => {
    const p = canvasPoint(cv, e);
    const b = btn(active);
    if (p.x < b.x || p.x > b.x + b.w || p.y < b.y || p.y > b.y + b.h) return;
    const r = rows[active];
    if (Math.abs(norm(r.a)) < ZONE / 2 + 0.08) {
      r.locked = true; Sound.play('step'); active++;
      if (active >= rows.length) api.complete();
    } else {
      Sound.play('error'); flash = 1;
      rows.forEach((rr) => (rr.locked = false)); active = 0;
    }
  });
  return stop;
};

MINIGAMES.chart = (body, api) => {
  const W = 520, H = 340;
  const { cv, g } = makeCanvas(body, W, H);
  const pts = [];
  for (let i = 0; i < 5; i++) pts.push({ x: 50 + i * 105, y: 70 + Math.random() * 200 });
  let seg = 0, t = 0, drag = false, finished = false;
  const ship = () => ({ x: pts[seg].x + (pts[seg + 1].x - pts[seg].x) * t, y: pts[seg].y + (pts[seg + 1].y - pts[seg].y) * t });
  const stars = Array.from({ length: 90 }, () => [Math.random() * W, Math.random() * H, Math.random()]);
  const stop = animLoop((dt, time) => {
    g.fillStyle = '#0b1530'; g.fillRect(0, 0, W, H);
    stars.forEach(([x, y, s]) => { g.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(time + s * 9))})`; g.fillRect(x, y, 1.5, 1.5); });
    g.setLineDash([8, 8]); g.strokeStyle = 'rgba(140,200,255,0.7)'; g.lineWidth = 3;
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
    g.setLineDash([]);
    pts.forEach((p, i) => {
      g.fillStyle = i <= seg ? '#6bd6ff' : '#2d4a6e';
      g.beginPath(); g.arc(p.x, p.y, 10, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#cfefff'; g.lineWidth = 2; g.stroke();
    });
    const s = finished ? pts[pts.length - 1] : ship();
    const nxt = pts[Math.min(seg + 1, pts.length - 1)];
    const ang = Math.atan2(nxt.y - pts[seg].y, nxt.x - pts[seg].x);
    g.save(); g.translate(s.x, s.y); g.rotate(ang);
    g.fillStyle = '#f2f6ff'; g.beginPath(); g.moveTo(20, 0); g.lineTo(-12, -12); g.lineTo(-6, 0); g.lineTo(-12, 12); g.closePath(); g.fill();
    g.fillStyle = '#ff9a3c'; g.beginPath(); g.moveTo(-8, -4); g.lineTo(-18 - Math.random() * 6, 0); g.lineTo(-8, 4); g.fill();
    g.restore();
    if (!drag && !finished) {
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = '600 16px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'center';
      g.fillText('Drag the ship along the route', W / 2, H - 16);
    }
  });
  cv.addEventListener('pointerdown', (e) => {
    const p = canvasPoint(cv, e), s = ship();
    if (Math.hypot(p.x - s.x, p.y - s.y) < 40) { drag = true; cv.setPointerCapture(e.pointerId); }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag || finished) return;
    const p = canvasPoint(cv, e);
    const a = pts[seg], b = pts[seg + 1];
    const vx = b.x - a.x, vy = b.y - a.y;
    const nt = ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy);
    const d = Math.abs((p.x - a.x) * vy - (p.y - a.y) * vx) / Math.hypot(vx, vy);
    if (d > 70) return;
    t = Math.max(t, Math.min(1, nt));
    if (t >= 0.97) {
      seg++; t = 0; Sound.play('step');
      if (seg >= pts.length - 1) { seg = pts.length - 2; t = 1; finished = true; api.complete(); }
    }
  });
  cv.addEventListener('pointerup', () => (drag = false));
  return stop;
};

MINIGAMES.align = (body, api) => {
  const W = 480, H = 360, CY = 180;
  const { cv, g } = makeCanvas(body, W, H);
  let hy = CY + (Math.random() < 0.5 ? -1 : 1) * (70 + Math.random() * 60);
  let drag = false, finished = false;
  const stop = animLoop((dt, t) => {
    panelBg(g, W, H, '#3b4357', '#23283a');
    g.setLineDash([10, 8]); g.strokeStyle = 'rgba(160,255,190,0.6)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(20, CY); g.lineTo(W - 90, CY); g.stroke(); g.setLineDash([]);
    const ang = (hy - CY) / 260;
    g.save(); g.translate(100, CY); g.rotate(ang);
    g.fillStyle = 'rgba(255,170,60,0.25)'; g.beginPath(); g.moveTo(40, -10); g.lineTo(300, -30); g.lineTo(300, 30); g.lineTo(40, 10); g.fill();
    g.fillStyle = '#8e97aa'; rrect(g, -60, -30, 110, 60, 14); g.fill();
    g.fillStyle = '#ff9a3c'; g.beginPath(); g.ellipse(50, 0, 8, 22, 0, 0, Math.PI * 2); g.fill();
    g.restore();
    g.fillStyle = '#151922'; rrect(g, W - 60, 30, 20, H - 60, 10); g.fill();
    g.fillStyle = 'rgba(120,255,160,0.5)'; g.fillRect(W - 70, CY - 2, 40, 4);
    g.fillStyle = drag ? '#ffd23b' : '#e9edf5'; rrect(g, W - 78, hy - 14, 56, 28, 8); g.fill();
    g.strokeStyle = '#555'; g.lineWidth = 2; g.stroke();
    if (!finished) {
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = '600 15px Rajdhani, "Segoe UI", sans-serif'; g.textAlign = 'center';
      g.fillText('Slide the lever to line up the engine', W / 2 - 40, H - 18);
    }
  });
  cv.addEventListener('pointerdown', (e) => {
    const p = canvasPoint(cv, e);
    if (p.x > W - 110 && Math.abs(p.y - hy) < 40) { drag = true; cv.setPointerCapture(e.pointerId); }
  });
  cv.addEventListener('pointermove', (e) => { if (drag && !finished) hy = Math.max(44, Math.min(H - 44, canvasPoint(cv, e).y)); });
  cv.addEventListener('pointerup', () => {
    if (!drag) return;
    drag = false;
    if (Math.abs(hy - CY) < 10 && !finished) { hy = CY; finished = true; api.complete(); }
  });
  return stop;
};

MINIGAMES.steering = (body, api) => {
  const W = 420, H = 420, C = 210;
  const { cv, g } = makeCanvas(body, W, H);
  const a0 = Math.random() * Math.PI * 2, r0 = 100 + Math.random() * 60;
  const cross = { x: C + Math.cos(a0) * r0, y: C + Math.sin(a0) * r0 };
  let drag = false, finished = false;
  const stop = animLoop((dt, t) => {
    g.fillStyle = '#0a1a2e'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(107,214,255,0.35)'; g.lineWidth = 2;
    for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(C, C, i * 45, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(C, 10); g.lineTo(C, H - 10); g.moveTo(10, C); g.lineTo(W - 10, C); g.stroke();
    g.strokeStyle = 'rgba(107,214,255,0.8)';
    g.save(); g.translate(C, C); g.rotate(t * 1.2);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(190, 0); g.stroke(); g.restore();
    g.fillStyle = 'rgba(120,255,160,0.35)'; g.beginPath(); g.arc(C, C, 14, 0, Math.PI * 2); g.fill();
    g.strokeStyle = finished ? '#7dffa6' : '#ffd23b'; g.lineWidth = 3;
    g.beginPath(); g.arc(cross.x, cross.y, 20, 0, Math.PI * 2);
    g.moveTo(cross.x - 30, cross.y); g.lineTo(cross.x + 30, cross.y);
    g.moveTo(cross.x, cross.y - 30); g.lineTo(cross.x, cross.y + 30); g.stroke();
  });
  cv.addEventListener('pointerdown', (e) => {
    const p = canvasPoint(cv, e);
    if (Math.hypot(p.x - cross.x, p.y - cross.y) < 45) { drag = true; cv.setPointerCapture(e.pointerId); }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag || finished) return;
    const p = canvasPoint(cv, e);
    cross.x = Math.max(20, Math.min(W - 20, p.x)); cross.y = Math.max(20, Math.min(H - 20, p.y));
  });
  cv.addEventListener('pointerup', () => {
    if (!drag) return;
    drag = false;
    if (Math.hypot(cross.x - C, cross.y - C) < 16 && !finished) { cross.x = C; cross.y = C; finished = true; api.complete(); }
  });
  return stop;
};
