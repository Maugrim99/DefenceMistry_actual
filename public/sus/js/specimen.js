// The loose specimen: a giant snake from the lab. SnakeBody works out where every part of it is, for both views:
// the head steers after the spot the rules give it, and the body slides along the track the head has left. The
// S-shape is part of that track (it belongs to the ground, not to the clock), so the body never skids sideways.
// mode: 0 wandering, 1 chasing, 2 feeding, 3 lunging.
const SNAKE = { len: 420, seg: 6, r: 15, neck: 130, rise: 36, turn: 36 }; // turn: the tightest curve it can make
class SnakeBody {
  // free: in no particular place (the death scene), so there are no walls to keep clear of.
  constructor(x, y, free = false) {
    this.free = free;
    this.pts = []; // from the head to the tail, SNAKE.seg apart: { x, y, up (height off the floor), d (distance from the head) }
    this.pose = { raise: 0, hood: 0, jaw: 0, look: 0, flip: 1, dir: 0 };
    this.reset(x, y);
  }
  reset(x, y) {
    this.x = x; this.y = y; this.speed = 0; this.head = null; // head: the way it's heading
    this.track = [{ s: 0, x, y, ix: 0, iy: 0, amp: 8, up: 0 }];
    this.amp = 8; this.up = 0; this.lap = 0; this.coil = null; this.mode = 0; this.alert = 0;
    this.pulse = 0; this.breath = 0;
    this.place();
  }

  // Move on by dt seconds towards (gx, gy). target: where the prey is, or null.
  step(dt, gx, gy, mode, target = null) {
    if (Math.hypot(gx - this.x, gy - this.y) > 300) this.reset(gx, gy);
    if (mode && mode !== 2 && !this.mode) this.alert = 0.9; // just spotted someone
    this.mode = mode; this.alert = Math.max(0, this.alert - dt);
    // Feeding, it winds itself round its victim, each turn lying on the last.
    if (mode === 2) {
      if (!this.coil) this.coil = { a: Math.atan2(this.y - gy, this.x - gx), turn: this.side(), t: 0 };
      const c = this.coil, w = 5.2 * Math.max(0, 1 - c.t / 2.6); c.t += dt;
      c.a += c.turn * w * dt; this.lap += Math.abs(w) * dt / (Math.PI * 2);
      let r = 38; while (r > 8 && !this.free && MAP.tileAt(gx + Math.cos(c.a) * (r + 12), gy + Math.sin(c.a) * (r + 12)) !== 1) r -= 6;
      gx += Math.cos(c.a) * r; gy += Math.sin(c.a) * r;
    } else { this.coil = null; this.lap = Math.max(0, this.lap - dt * 0.9); }
    // The head steers: it only ever moves the way it points, so to turn back it comes round in a curve. Always
    // done in small steps, so the frame rate makes no difference.
    for (let n = Math.ceil(dt * 120), h = dt / n; n > 0; n--) {
      const dx = gx - this.x, dy = gy - this.y, d = Math.hypot(dx, dy);
      if (this.head == null) this.head = Math.atan2(dy, dx);
      const off = d > 1 ? angleTo(this.head, Math.atan2(dy, dx)) : 0, want = d < 6 ? 0 : Math.min(420, d * 7.5) * Math.max(0.5, Math.cos(off));
      this.speed += (want - this.speed) * (1 - Math.exp(-h * (want > this.speed ? 7 : 11)));
      const most = this.speed / Math.min(SNAKE.turn, Math.max(12, d * 0.7)) * h;
      this.head += Math.max(-most, Math.min(most, off * (1 - Math.exp(-h * 12))));
      const mx = Math.cos(this.head) * this.speed * h, my = Math.sin(this.head) * this.speed * h;
      if (this.free) { this.x += mx; this.y += my; } else Nav.moveCircle(this, mx, my, false);
      this.leaveTrack();
    }
    this.place();
    this.posture(dt, target);
  }
  // Which way round to coil: the way it is already turning.
  side() { const a = this.pts[0], b = this.pts[Math.min(6, this.pts.length - 1)], c = this.pts[Math.min(14, this.pts.length - 1)]; return (a.x - b.x) * (b.y - c.y) - (a.y - b.y) * (b.x - c.x) > 0 ? -1 : 1; }

  leaveTrack() {
    const tr = this.track; let last = tr[tr.length - 1], d = Math.hypot(this.x - last.x, this.y - last.y);
    // long steps are cut up, so a slow frame leaves the same track as a fast one
    const n = Math.floor(d / 4), x0 = last.x, y0 = last.y;
    for (let i = 1; i <= n; i++) {
      const k = i * 4 / d, x = x0 + (this.x - x0) * k, y = y0 + (this.y - y0) * k;
      this.amp += (this.room(x, y, last) - this.amp) * 0.09;
      this.up += (this.lap * 21 - this.up) * 0.12;
      last = this.extend(last, x, y, this.amp, this.up); tr.push(last);
    }
    const end = last.s - SNAKE.len * 1.5; let cut = 0; while (cut < tr.length - 2 && tr[cut + 1].s < end) cut++;
    if (cut > 60) tr.splice(0, cut);
  }
  extend(a, x, y, amp, up) { const l = Math.hypot(x - a.x, y - a.y); return { s: a.s + l, x, y, ix: a.ix + (a.x + x) / 2 * l, iy: a.iy + (a.y + y) / 2 * l, amp, up }; }
  // How far it can swing to the sides here without touching a wall.
  room(x, y, from) {
    if (this.free) return 13;
    const l = Math.hypot(x - from.x, y - from.y) || 1, nx = -(y - from.y) / l, ny = (x - from.x) / l;
    let free = 34; for (const k of [-1, 1]) for (let r = 8; r < free; r += 4) if (MAP.tileAt(x + nx * k * r, y + ny * k * r) !== 1) { free = r; break; }
    return Math.max(0, Math.min(16, free - SNAKE.r - 3));
  }

  // Lay the body along the track.
  place() {
    const tr = this.track, last = tr[tr.length - 1], head = this.extend(last, this.x, this.y, this.amp, this.up), L = head.s, first = tr[0].s;
    let at = tr.length - 1;
    const find = (s) => { // the piece of track s is on; asked for from the head backwards, so the search starts where it was
      while (at < tr.length - 1 && tr[at + 1].s <= s) at++;
      while (at > 0 && tr[at].s > s) at--;
      const a = tr[at], b = at < tr.length - 1 ? tr[at + 1] : head, l = b.s - a.s; return [a, b, l > 1e-6 ? Math.max(0, Math.min(1, (s - a.s) / l)) : 0, l];
    };
    const sum = (s) => { const [a, b, k, l] = find(s), h = l * k; return [a.ix + (a.x + (b.x - a.x) * k / 2) * h, a.iy + (a.y + (b.y - a.y) * k / 2) * h]; };
    // The middle of the track around s: corners come out round.
    const mid = (s) => {
      const w = Math.min(40, L - s, s - first);
      if (w < 0.5) { const [a, b, k] = find(s); return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k]; }
      const p = sum(s + w), q = sum(s - w); return [(p[0] - q[0]) / (2 * w), (p[1] - q[1]) / (2 * w)];
    };
    const spot = (s) => {
      const d = L - s, [x, y] = mid(s), s1 = Math.min(L, s + 26), s0 = Math.max(first, s - 26), p = mid(s1), q = mid(s0), l = Math.hypot(p[0] - q[0], p[1] - q[1]);
      const bend = Math.max(0, Math.min(1, (l / (s1 - s0 || 1) - 0.8) / 0.17)); // it only sways where the track is fairly straight
      const [a, b, k] = find(s), near = Math.min(1, d / 100), amp = (a.amp + (b.amp - a.amp) * k) * bend * near * near * (3 - 2 * near), wave = l > 0.01 ? amp * Math.sin(s * 0.0436) / l : 0;
      return { x: x - (p[1] - q[1]) * wave, y: y + (p[0] - q[0]) * wave, up: a.up + (b.up - a.up) * k };
    };
    // Even steps along the finished curve keep its length the same however it bends.
    const out = [], full = Math.floor(SNAKE.len / SNAKE.seg);
    let p = spot(L), s = L, done = 0; out.push({ ...p, d: 0 });
    while (out.length <= full && s > first + 0.01) {
      s = Math.max(first, s - 3);
      const q = spot(s), l = Math.hypot(q.x - p.x, q.y - p.y);
      while (out.length <= full && out.length * SNAKE.seg <= done + l) { const k = (out.length * SNAKE.seg - done) / l; out.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, up: p.up + (q.up - p.up) * k, d: out.length * SNAKE.seg }); }
      done += l; p = q;
    }
    this.pts = out; this.out = Math.min(SNAKE.len, done); // out: how much of it has left the tank
  }

  // How it holds itself: the raised neck, the hood, the jaw, and where the head is turned.
  posture(dt, target) {
    const o = this.pose, m = this.mode, ease = (k) => 1 - Math.exp(-dt * k), a = this.pts[0], b = this.pts[Math.min(5, this.pts.length - 1)];
    this.pulse += dt * (m === 1 || m === 3 ? 9 : 3); this.breath += dt * (m ? 3.4 : 1.7);
    if (a !== b) o.dir += angleTo(o.dir, Math.atan2(a.y - b.y, a.x - b.x)) * ease(14);
    const chew = Math.abs(Math.sin(this.breath * 2.2));
    const want = { raise: this.alert > 0 ? 1.12 : [0.3, 0.8, 0.45 + chew * 0.12, 0.5][m], hood: [0.12, 0.85, 0.25, 1][m], jaw: this.alert > 0 ? 0.75 : [0.05, 0.26 + 0.07 * Math.sin(this.pulse), 0.2 + chew * 0.45, 1][m] };
    o.raise += (want.raise - o.raise) * ease(6); o.hood += (want.hood - o.hood) * ease(7); o.jaw += (want.jaw - o.jaw) * ease(m === 3 ? 22 : 10);
    let look = m === 0 ? Math.sin(this.breath * 0.6) * 0.45 : 0;
    if (target && m !== 2) look = Math.max(-1.1, Math.min(1.1, angleTo(o.dir, Math.atan2(target.y - this.y, target.x - this.x))));
    o.look += (look - o.look) * ease(8);
    const side = Math.cos(o.dir + o.look); if (Math.abs(side) > 0.25) this.want = Math.sign(side);
    o.flip += ((this.want || 1) - o.flip) * ease(12);
  }
  // Half its width at distance d from the head: a neck, a heavy middle, a thin tail, and the hood when it's spread.
  width(d) {
    const s = (a, b) => { const k = Math.max(0, Math.min(1, (d - a) / (b - a))); return k * k * (3 - 2 * k); }, L = SNAKE.len;
    const tail = 1 - s(L * 0.6, L), r = SNAKE.r * (0.56 + 0.44 * s(20, 150)) * (0.1 + 0.9 * tail) * Math.min(1, (L - d) / 14 + 0.02);
    return r * (1 + Math.sin(this.breath * 2 - d * 0.02) * 0.022) * Math.min(1, Math.max(0.05, (this.out - d) / 26 + 0.1));
  }
  // How high the middle of it is off the floor there, without its own thickness.
  height(p) { const k = Math.max(0, 1 - p.d / SNAKE.neck); return p.up + this.pose.raise * SNAKE.rise * k * k * (3 - 2 * k); }
}

// The snake from above and a little to the side, like the people: the body lies on the floor and the raised
// head is seen from the side. squash flattens the floor (the death scene). part: only pieces for which it's true.
function drawSnake(g, b, squash = 1, part = null) {
  const pts = b.pts, o = b.pose, at = pts.map((p) => { const r = b.width(p.d); return { x: p.x, f: p.y * squash, y: p.y * squash - b.height(p) - r * 0.75, r, d: p.d, k: p.y }; });
  const veins = 0.45 + 0.4 * Math.sin(b.pulse);
  g.save(); g.lineJoin = 'round';
  // The outline, piece by piece without gaps on the outside of a bend: edge[i] is the way across it at point i.
  const hoodAt = (p) => 1 + o.hood * 0.55 * Math.max(0, 1 - Math.abs(p.d - 34) / 34);
  const edge = at.map((p, i) => { const a = at[Math.max(0, i - 1)], c = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(a.x - c.x, a.y - c.y) || 1, w = p.r * hoodAt(p) + 1.7; return [-(a.y - c.y) / l * w, (a.x - c.x) / l * w]; });
  const quad = (i) => { const p = at[i], q = at[i - 1], m = edge[i], n = edge[i - 1], ex = (q.x - p.x) * 0.12, ey = (q.y - p.y) * 0.12; g.moveTo(p.x + m[0] - ex, p.y + m[1] - ey); g.lineTo(q.x + n[0] + ex, q.y + n[1] + ey); g.lineTo(q.x - n[0] + ex, q.y - n[1] + ey); g.lineTo(p.x - m[0] - ex, p.y - m[1] - ey); g.closePath(); };
  const seg = (i, color, w, dx = 0, dy = 0, cap = 'round') => { const p = at[i], q = at[i - 1]; g.strokeStyle = color; g.lineWidth = w; g.lineCap = cap; g.beginPath(); g.moveTo(p.x + dx, p.y + dy); g.lineTo(q.x + dx, q.y + dy); g.stroke(); };
  for (let i = at.length - 1; i > 0; i--) if (!part || part(at[i])) { const p = at[i], q = at[i - 1]; g.strokeStyle = 'rgba(0,0,0,0.13)'; g.lineWidth = p.r * 2.3; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x + 3, p.f + 2); g.lineTo(q.x + 3, q.f + 2); g.stroke(); }
  // With only some pieces wanted, their neighbours are drawn as well but cut off, so the scales run on to the cut.
  const mine = part && at.map((p, i) => i > 0 && !!part(p));
  if (mine) { g.save(); g.beginPath(); for (let i = 1; i < at.length; i++) if (mine[i]) quad(i); g.clip(); }
  for (let i = at.length - 1; i > 0; i--) {
    const p = at[i], r = p.r; if (mine) { let near = false; for (let k = Math.max(1, i - 4); k <= i + 4; k++) near ||= mine[k]; if (!near) continue; }
    const w = r * 2 * hoodAt(p);
    g.fillStyle = '#030504'; g.beginPath(); quad(i); g.fill(); seg(i, '#0c1310', w); // outline, underside
    seg(i, i % 2 ? '#18231c' : '#141d18', w * 0.78, 0, -r * 0.16); // back
    if (i % 6 < 3) seg(i, '#0a100d', w * 0.42, 0, -r * 0.24, 'butt'); // saddles
    seg(i, 'rgba(150,190,165,0.17)', r * 0.34, -r * 0.18, -r * 0.62); seg(i, 'rgba(225,245,232,0.2)', r * 0.1, -r * 0.18, -r * 0.7); // wet shine
    if (r > 5) { const n = noiseAt(i); if (n > 0.45) { g.strokeStyle = `rgba(120,255,80,${veins * (n - 0.3)})`; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x - r * 0.7, p.y + r * (n - 0.5)); g.lineTo(p.x + r * (n - 0.6), p.y - r * 0.2); g.lineTo(p.x + r * 0.6, p.y + r * (0.7 - n)); g.stroke(); } }
  }
  if (mine) g.restore();
  if (!part || part(at[0])) snakeHead(g, at[0].x, at[0].y, o, b);
  g.restore();
}
const noiseAt = (i) => { const n = Math.sin(i * 127.1) * 43758.5; return n - Math.floor(n); };
function snakeHead(g, x, y, o, b) {
  const open = Math.max(0, o.jaw), f = o.flip >= 0 ? 1 : -1, tilt = Math.sin(o.dir + o.look) * 0.35 * f;
  g.save(); g.translate(x, y); g.scale(Math.abs(o.flip) < 0.35 ? 0.35 * f : o.flip, 1); g.rotate(tilt - open * 0.22 - 0.04);
  const shape = (pts, fill, line = 2) => { g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.quadraticCurveTo(...p); g.closePath(); g.fillStyle = fill; g.fill(); if (line) { g.lineWidth = line; g.strokeStyle = '#030504'; g.stroke(); } };
  const tooth = (tx, ty, len, w, lean = 0) => { g.beginPath(); g.moveTo(tx - w, ty); g.quadraticCurveTo(tx - w * 0.2 + lean * 0.3, ty + len * 0.6, tx + lean, ty + len); g.quadraticCurveTo(tx + w * 0.9, ty + len * 0.4, tx + w, ty); g.closePath(); g.fillStyle = '#efe8cf'; g.fill(); };
  // the tongue flicks out now and then
  const lick = open > 0.6 ? 0 : Math.max(0, Math.sin(b.breath * 1.9)) ** 6;
  if (lick > 0.05) { const L = 34 + 16 * lick, w = Math.sin(b.breath * 25) * 2.5; g.strokeStyle = '#8e1226'; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(26, 1); g.quadraticCurveTo(34, 3, L, 1 + w); g.lineTo(L + 6, w - 3); g.moveTo(L, 1 + w); g.lineTo(L + 6, w + 5); g.stroke(); }
  // lower jaw, swinging from the back of the head
  g.save(); g.translate(-5, 1); g.rotate(open * 0.95);
  shape([[0, -1], [18, 0, 36, 0], [39, 3, 34, 5], [16, 11, -4, 9], [-9, 4, 0, -1]], '#111914');
  if (open > 0.12) { shape([[3, -1.5], [18, -1, 34, -0.5], [20, 4, 4, 4], [1, 1, 3, -1.5]], '#5a0b16', 0); for (let i = 0; i < 6; i++) tooth(11 + i * 4.2, 0.5, -3.6 - (i === 5 ? 4 : 0), 1.1, -0.6); }
  g.restore();
  // throat
  if (open > 0.1) { g.fillStyle = '#2c0309'; g.beginPath(); g.moveTo(-6, -2); g.lineTo(27, 0); g.lineTo(-5 + 27 * Math.cos(open * 0.95), 1 + 27 * Math.sin(open * 0.95)); g.quadraticCurveTo(0, 8, -6, 6); g.fill(); g.fillStyle = 'rgba(160,24,40,0.55)'; g.beginPath(); g.moveTo(-3, -1); g.lineTo(25, 0); g.quadraticCurveTo(8, 3 + open * 4, 1, 4 + open * 6); g.fill(); }
  // skull: heavy cheeks, a hard brow and a blunt snout
  shape([[-12, 4], [-15, -9, -3, -12], [6, -14.5, 14, -12.5], [22, -11, 29, -7], [35, -4, 34, 0], [30, 2.2, 14, 1], [4, 1, -2, 5], [-8, 8, -12, 4]], '#17211b');
  shape([[-8, -7], [2, -12.5, 14, -11], [22, -9.5, 28, -6.5], [14, -8.5, -8, -7]], 'rgba(160,200,175,0.2)', 0);
  if (open > 0.1) { shape([[2, 1], [18, 0, 33, 0.5], [20, 3.5, 2, 1]], '#6d101c', 0); tooth(27, 0.5, 7 + open * 9, 1.8, -3.5); tooth(22.5, 0.8, 5 + open * 7, 1.5, -2.8); for (let i = 0; i < 5; i++) tooth(5 + i * 3.6, 1.2, 3, 1, -0.6); const k = (b.breath * 0.9) % 1; g.fillStyle = `rgba(190,255,120,${0.85 * (1 - k)})`; g.beginPath(); g.ellipse(23.4, 10 + open * 8 + k * 16, 0.9, 1.7, 0, 0, 7); g.fill(); }
  // the eye, sunk under the brow
  const glow = g.createRadialGradient(15, -6.4, 0, 15, -6.4, 9); glow.addColorStop(0, 'rgba(255,214,60,0.55)'); glow.addColorStop(1, 'rgba(255,190,40,0)'); g.fillStyle = glow; g.beginPath(); g.arc(15, -6.4, 9, 0, 7); g.fill();
  g.fillStyle = '#050705'; g.beginPath(); g.ellipse(15, -6.4, 4.6, 3.6, 0.16, 0, 7); g.fill(); g.fillStyle = '#ffd22e'; g.beginPath(); g.ellipse(15.2, -6.1, 3.4, 2.6, 0.16, 0, 7); g.fill(); g.fillStyle = '#0a0500'; g.beginPath(); g.ellipse(15.5, -6.1, 0.75, 2.6, 0.1, 0, 7); g.fill();
  shape([[7, -11], [15, -11.5, 23, -6.6], [16, -9.2, 9, -8], [7, -9, 7, -11]], '#0a0f0c', 1); // brow
  g.fillStyle = '#030504'; g.beginPath(); g.ellipse(30, -4, 1.4, 0.8, 0.5, 0, 7); g.fill();
  g.strokeStyle = 'rgba(120,75,70,0.8)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(1, -11); g.lineTo(5, -3); g.moveTo(4, -11.5); g.lineTo(7.5, -5); g.stroke(); // scars
  g.restore();
}

// The snake where there's nothing to say how it got here: a slithering body behind a head at (x, y).
const strayBody = { pts: [], pose: null };
function drawSpecimen(g, x, y, facing, t, mode, scale = 1, body = null) {
  g.save();
  if (body) { g.translate(0, 12); drawSnake(g, body); } else {
    const f = facing || 1, b = Object.setPrototypeOf(strayBody, SnakeBody.prototype), chase = mode === 1 || mode === 3;
    b.breath = t * 2; b.pulse = t * (chase ? 9 : 3); b.out = SNAKE.len;
    b.pose = { raise: chase ? 0.8 : 0.4, hood: chase ? 0.9 : 0.2, jaw: mode === 3 ? 1 : chase ? 0.35 : mode === 2 ? Math.abs(Math.sin(t * 5)) * 0.5 : 0.05, look: 0, dir: f > 0 ? 0 : Math.PI, flip: f };
    b.pts = Array.from({ length: SNAKE.len / SNAKE.seg + 1 }, (_, i) => { const d = i * SNAKE.seg; return { x: -f * d * 0.86, y: Math.sin(d * 0.045 + (mode === 2 ? 0 : t * 7)) * 13 * Math.min(1, d / 90), up: 0, d }; });
    g.translate(x, y + 12); g.scale(scale / 1.35, scale / 1.35); drawSnake(g, b);
  }
  g.restore();
}
