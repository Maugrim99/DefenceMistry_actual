// Draws the world. ui.js tells it where everything is.
const { S, N, WEAPONS, groundAt, muzzle, flight } = Shared;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const LOWEST = 600; // at least this much height is always visible

export function createView(canvas) {
  const g = canvas.getContext('2d');
  const cam = { left: 0, foot: 0, scale: 1, w: 1, h: 1 };
  let parts = [], texts = [], shake = 0;
  const sx = (x) => cam.left + x * cam.scale, sy = (y) => cam.h - cam.foot - y * cam.scale; // world to screen

  function fit(c, ctx) {
    const r = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
    ctx.setTransform(r, 0, 0, r, 0, 0);
    return [w, h];
  }
  function spray(x, y, color, count, speed, size, life = 0.7) {
    for (let i = 0; i < (calm ? count / 3 : count) && parts.length < 500; i++) { const a = Math.random() * 6.28, v = speed * (0.3 + Math.random()); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + speed * 0.4, color, size: size * (0.5 + Math.random()), age: 0, life: life * (0.6 + Math.random() * 0.8) }); }
  }
  function boom(e) {
    parts.push({ x: e.x, y: e.y, ring: e.r, age: 0, life: 0.45, color: WEAPONS[e.kind]?.dirt || e.kind === 'thud' ? '#8a5a2e' : '#ffb52e' });
    spray(e.x, e.y, '#7a4a24', 14, e.r * 4, 5); if (!WEAPONS[e.kind]?.dirt) spray(e.x, e.y, '#ff7b1c', 12, e.r * 3, 5, 0.45);
    shake = Math.min(1, shake + e.r / 200);
  }
  const text = (x, y, words, color) => texts.push({ x, y, words, color, age: 0 });

  function backdrop(now) {
    const sky = g.createLinearGradient(0, 0, 0, cam.h);
    sky.addColorStop(0, '#3f6fd8'); sky.addColorStop(0.55, '#8fc4ff'); sky.addColorStop(1, '#ffe2b8');
    g.fillStyle = sky; g.fillRect(0, 0, cam.w, cam.h);
    for (const [color, up, size, n] of [['#a9b9e8', 300, 60, 9], ['#7f97cf', 235, 45, 17]]) {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, cam.h);
      for (let px = 0; px <= cam.w + 12; px += 12) { const a = (px - cam.left) / cam.scale / S.world * n; g.lineTo(px, sy(up + (Math.sin(a) + Math.sin(a * 2.3 + 1) * 0.5) * size)); }
      g.lineTo(cam.w, cam.h); g.fill();
    }
  }
  function ground(land) {
    const path = new Path2D();
    path.moveTo(-20, sy(land[0]));
    for (let i = 0; i < N; i++) path.lineTo(sx(i * S.column), sy(land[i]));
    path.lineTo(Math.max(cam.w + 20, sx(S.world)), sy(land[N - 1]));
    const dirt = new Path2D(path); dirt.lineTo(cam.w + 20, cam.h + 20); dirt.lineTo(-20, cam.h + 20);
    const soil = g.createLinearGradient(0, sy(400), 0, sy(0)); soil.addColorStop(0, '#b9783f'); soil.addColorStop(1, '#5e3519');
    g.fillStyle = soil; g.fill(dirt);
    g.lineJoin = 'round'; g.strokeStyle = '#3f8f3a'; g.lineWidth = 11 * cam.scale; g.stroke(path); g.strokeStyle = '#6fce4e'; g.lineWidth = 5 * cam.scale; g.stroke(path);
  }
  function tank(t, land, now) { // t: {x, y, angle, hp, max, name, color, kind, flags, mine, defence}
    const k = (t.kind === 'boss' ? S.boss.size : 1) * cam.scale, x = sx(t.x), y = sy(t.y);
    if (x < -120 * k || x > cam.w + 120 * k) return;
    const tilt = t.flags & 2 ? 0 : Math.atan2(groundAt(land, t.x + 10) - groundAt(land, t.x - 10), 20);
    g.save(); g.translate(x, y);
    if (t.flags & 2) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.fillStyle = t.color; g.beginPath(); g.arc(0, -58 * k, 32 * k, Math.PI, 0); g.fill(); g.beginPath(); for (const q of [-32, 0, 32]) { g.moveTo(q * k, -58 * k); g.lineTo(0, -16 * k); } g.stroke(); }
    const a = t.angle * Math.PI / 180;
    g.strokeStyle = '#22223b'; g.lineCap = 'round'; g.lineWidth = 9 * k; g.beginPath(); g.moveTo(0, -15 * k); g.lineTo(Math.cos(a) * 27 * k, (-15 - Math.sin(a) * 27) * k); g.stroke();
    g.strokeStyle = t.color; g.lineWidth = 5 * k; g.stroke();
    g.rotate(-Math.max(-0.9, Math.min(0.9, tilt)));
    g.lineWidth = 2 * k; g.strokeStyle = '#22223b'; g.fillStyle = '#3a3f55';
    g.beginPath(); g.roundRect(-20 * k, -9 * k, 40 * k, 10 * k, 5 * k); g.fill(); g.stroke();
    g.fillStyle = '#9aa3b5'; for (const q of [-13, -4.5, 4.5, 13]) { g.beginPath(); g.arc(q * k, -4 * k, 2.8 * k, 0, 7); g.fill(); }
    g.fillStyle = t.color; g.beginPath(); g.roundRect(-16 * k, -17 * k, 32 * k, 9 * k, 3 * k); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, -16 * k, 9 * k, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    g.restore();
    if (t.flags & 1) { g.strokeStyle = `rgba(255,255,255,${0.6 + Math.sin(now * 9) * 0.3})`; g.lineWidth = 3; g.setLineDash([7, 6]); g.beginPath(); g.arc(x, y - 10 * k, 32 * k, 0, 7); g.stroke(); g.setLineDash([]); }
    // name and health
    const top = y - (t.kind === 'boss' ? 58 : 62) * k - (t.flags & 2 ? 36 * k : 0), w = t.kind === 'boss' ? 100 : 46;
    g.textAlign = 'center'; g.font = `800 ${t.kind === 'boss' ? 16 : 13}px "Segoe UI", sans-serif`; g.lineWidth = 3.5; g.strokeStyle = '#22223b'; g.fillStyle = '#fff';
    const label = t.name; g.strokeText(label, x, top); g.fillText(label, x, top);
    g.fillStyle = '#22223bcc'; g.fillRect(x - w / 2 - 1, top + 5, w + 2, 7); g.fillStyle = t.hp / t.max < 0.35 ? '#ff4d5e' : '#3ddc84'; g.fillRect(x - w / 2, top + 6, w * Math.min(1, t.hp / t.max), 5);
    if (t.flags & 8) { g.fillStyle = '#3a9bff'; g.fillRect(x - w / 2, top + 13, t.mine ? w * Math.min(1, t.defence / S.defence.most) : w, 3); }
  }

  // v: {now, foot: px kept free at the bottom, land, tanks, shots, aim: {tank, kind, angle, power, wind} or null, drag}
  function draw(v, dt) {
    [cam.w, cam.h] = fit(canvas, g);
    cam.foot = v.foot;
    cam.scale = Math.min(cam.w / S.world, (cam.h - v.foot) / LOWEST);
    cam.left = (cam.w - S.world * cam.scale) / 2;
    shake = Math.max(0, shake - dt * 2.5);
    g.save(); if (shake && !calm) g.translate((Math.random() - 0.5) * shake * 14, (Math.random() - 0.5) * shake * 14);
    backdrop(v.now);
    for (const t of v.tanks) if (!t.mine) tank(t, v.land, v.now);
    for (const t of v.tanks) if (t.mine) tank(t, v.land, v.now);
    ground(v.land);
    for (const t of v.tanks) if (t.flags & 4) { g.textAlign = 'center'; g.font = '800 13px "Segoe UI", sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = '#22223b'; g.lineWidth = 3; g.strokeText('digging out…', sx(t.x), sy(groundAt(v.land, t.x)) - 12); g.fillText('digging out…', sx(t.x), sy(groundAt(v.land, t.x)) - 12); }
    for (const s of v.shots) {
      const [color, r] = WEAPONS[s.kind].look, x = sx(s.x), y = sy(s.y), k = cam.scale;
      if (s.state === 1) { // burning ground
        for (let i = -4; i <= 4; i++) { const px = s.x + i * 13, h = (24 + Math.sin(v.now * 11 + i * 2.1) * 9) * (1 - Math.abs(i) / 7) * k, fx = sx(px), fy = sy(groundAt(v.land, px)) + 3; for (const [c, q] of [['#ff5a1c', 1], ['#ffd02e', 0.55]]) { g.fillStyle = c; g.beginPath(); g.moveTo(fx - 9 * k * q, fy); g.quadraticCurveTo(fx - 7 * k * q, fy - h * q * 0.6, fx, fy - h * q); g.quadraticCurveTo(fx + 7 * k * q, fy - h * q * 0.6, fx + 9 * k * q, fy); g.fill(); } }
        continue;
      }
      if (y < 0) { g.fillStyle = color; g.beginPath(); g.moveTo(x, 3); g.lineTo(x - 6, 13); g.lineTo(x + 6, 13); g.fill(); continue; } // above the screen
      g.fillStyle = s.state === 2 && Math.sin(v.now * 14) > 0 ? '#ff4d5e' : '#fff'; g.beginPath(); g.arc(x, y, (r + 2) * k, 0, 7); g.fill();
      g.fillStyle = color; g.beginPath(); g.arc(x, y, r * k, 0, 7); g.fill();
      if (!s.state && !calm && Math.random() < 0.6) parts.push({ x: s.x, y: s.y, vx: 0, vy: 8, color: s.kind === 'homing' || s.kind === 'meteor' ? '#ffb52e' : '#ffffff', size: r * 0.8, age: 0, life: 0.4, light: true });
    }
    if (v.aim) { // only the start of the flight is shown
      const w = WEAPONS[v.aim.kind], a = muzzle(v.aim.tank, v.aim.angle);
      g.fillStyle = '#fff'; g.strokeStyle = '#22223b'; g.lineWidth = 1;
      flight(w, a.dx, a.dy, v.aim.power * S.speedPerPower * (w.speed || 1), v.aim.wind, 0.055, (x, y, i) => { g.globalAlpha = 1 - i / 11; g.beginPath(); g.arc(sx(a.x + x), sy(a.y + y), 3.2, 0, 7); g.fill(); g.stroke(); return i >= 9; });
      g.globalAlpha = 1;
    }
    if (cam.left > 2) { g.fillStyle = '#22223b88'; g.fillRect(-20, -20, cam.left + 20, cam.h + 40); g.fillRect(cam.w - cam.left, -20, cam.left + 20, cam.h + 40); }
    if (v.drag) { g.strokeStyle = '#ffffffcc'; g.lineWidth = 4; g.setLineDash([9, 7]); g.beginPath(); g.moveTo(v.drag.x0, v.drag.y0); g.lineTo(v.drag.x, v.drag.y); g.stroke(); g.setLineDash([]); g.fillStyle = '#ffd02e'; g.beginPath(); g.arc(v.drag.x, v.drag.y, 10, 0, 7); g.fill(); }
    parts = parts.filter((p) => (p.age += dt) < p.life);
    for (const p of parts) {
      const q = p.age / p.life; g.globalAlpha = 1 - q; g.fillStyle = p.color; g.beginPath();
      if (p.ring) g.arc(sx(p.x), sy(p.y), p.ring * Math.sqrt(q) * cam.scale, 0, 7);
      else { if (!p.light) p.vy -= S.gravity * 1.4 * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.arc(sx(p.x), sy(p.y), p.size * (p.light ? 1 - q : 1) * cam.scale, 0, 7); }
      g.fill();
    }
    g.globalAlpha = 1;
    texts = texts.filter((t) => (t.age += dt) < 1.3);
    g.textAlign = 'center'; g.font = '800 20px "Segoe UI", sans-serif'; g.lineWidth = 4; g.strokeStyle = '#22223b';
    for (const t of texts) { const x = sx(t.x), y = sy(t.y) - 40 - t.age * 40; g.globalAlpha = Math.min(1, 2.6 - t.age * 2); g.strokeText(t.words, x, y); g.fillStyle = t.color; g.fillText(t.words, x, y); }
    g.globalAlpha = 1; g.restore();
  }

  return { draw, boom, text, spray };
}
