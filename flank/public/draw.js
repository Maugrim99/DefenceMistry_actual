// Draws the whole screen: the field, the tanks and the grey panel. Everything is in the original's pixels, then enlarged.
import { drawText, textWidth, sheet, px, tank, miniTank, TILES, store, BURSTS, TWINKLE, SHIELD, STAR, NO_STAR, FLAG, ULT_ICONS, CRATE, COLOURS, ULTS } from './sprites.js';
const { T, BRICK, STEEL, WATER, TREES, ICE, DX, DY, S, MAPS } = Shared;
const GREY = '#636363', canvas = document.getElementById('view'), ctx = canvas.getContext('2d', { alpha: false });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let W = null, flip = false, fw = 0, fh = 0, k = 2, ox = 8, oy = 8, LW = 0, LH = 0, zoom = 1, layers = null, effects = [], shake = 0;

// On an upright phone the field lies on its side: x and y change places.
export const isFlipped = () => flip;
export const turn = (d) => (flip && d < 4 ? 3 - d : d);
const vx = (x, y) => (flip ? y : x), vy = (x, y) => (flip ? x : y);

export function setWorld(world) { W = world; effects = []; fit(); }
export function fit() {
  if (!W) return;
  const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1;
  flip = h > w * 1.05;
  fw = flip ? W.high : W.wide; fh = flip ? W.wide : W.high;
  ox = 8; oy = flip ? 44 : 8; LW = fw + (flip ? 16 : 52); LH = fh + (flip ? 52 : 16);
  const pad = flip && matchMedia('(pointer: coarse)').matches ? 172 : 0; // room for the buttons under the field
  const s = Math.min(w / LW, (h - pad) / LH);
  zoom = s;
  k = Math.max(1, Math.min(6, Math.ceil(s * dpr - 0.05)));
  canvas.width = LW * k; canvas.height = LH * k;
  Object.assign(canvas.style, { width: `${LW * s}px`, height: `${LH * s}px`, left: `${(w - LW * s) / 2}px`, top: flip ? '0' : `${(h - LH * s) / 2}px` });
  // the buttons go into the panel, unless a phone needs that side for its thumbs
  const corner = document.getElementById('corner'), inPanel = !flip && !matchMedia('(pointer: coarse)').matches;
  corner.style.left = inPanel ? `${(w - LW * s) / 2 + (ox + fw + 5) * s}px` : ''; corner.style.top = inPanel ? `${(h - LH * s) / 2 + (LH - 80) * s - 62}px` : '';
  repaint();
}
export function repaint() {
  if (!W) return;
  layers = { ground: sheet(fw, fh), walls: sheet(fw, fh), trees: sheet(fw, fh), water: [sheet(fw, fh), sheet(fw, fh)] };
  for (let i = 0; i < W.base.length; i++) {
    const [x, y] = cellAt(i), to = (l, img) => l.getContext('2d').drawImage(img, x % 16 && img.width === 16 ? 8 : 0, y % 16 && img.width === 16 ? 8 : 0, 8, 8, x, y, 8, 8);
    if (W.base[i] === ICE) to(layers.ground, TILES.ice);
    if (W.base[i] === TREES) to(layers.trees, TILES.trees);
    if (W.base[i] === WATER) TILES.water.forEach((img, f) => to(layers.water[f], img));
    paintWall(i);
  }
}
// Building: which block is under the pointer, and where on the page the other team's hidden half is
export function blockAt(px, py) {
  const r = canvas.getBoundingClientRect(), a = Math.floor(((px - r.left) / zoom - ox) / T), b = Math.floor(((py - r.top) / zoom - oy) / T);
  return flip ? [b, a] : [a, b];
}
export function hiddenHalf(side) {
  const r = canvas.getBoundingClientRect(), half = (W.wide - T) / 2, from = side ? 0 : half + T;
  return flip ? { left: r.left + ox * zoom, top: r.top + (oy + from) * zoom, width: fw * zoom, height: half * zoom } : { left: r.left + (ox + from) * zoom, top: r.top + oy * zoom, width: half * zoom, height: fh * zoom };
}
const cellAt = (i) => { const x = i % W.w * 8, y = Math.floor(i / W.w) * 8; return [vx(x, y), vy(x, y)]; };
export function paintWall(i) {
  if (!layers || (W.base[i] !== BRICK && W.base[i] !== STEEL)) return;
  const [x, y] = cellAt(i), c = layers.walls.getContext('2d'), img = W.base[i] === STEEL ? TILES.steel : TILES.brick;
  c.clearRect(x, y, 8, 8);
  for (let q = 0; q < 4; q++) if (W.mask[i] & (1 << q)) { const a = q & 1, b = q >> 1, dx = vx(a, b) * 4, dy = vy(a, b) * 4; c.drawImage(img, dx, dy, 4, 4, x + dx, y + dy, 4, 4); }
}

// ---------- Effects ----------
export const burst = (kind, x, y, now) => { effects.push({ frames: kind === 'puff' ? BURSTS.small.slice(0, 1) : BURSTS[kind], x, y, at: now, each: kind === 'store' ? 0.1 : 0.06 }); if (kind === 'store' && !calm) shake = now + 0.6; };
export const twinkle = (x, y, now) => effects.push({ frames: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1].map((i) => TWINKLE[i]), x: x + 8, y: y + 8, at: now, each: 0.045 });
export const beam = (x, y, d, n, now) => effects.push({ beam: true, x, y, d, n, at: now });
export const pop = (text, colour, x, y, now) => effects.push({ text, colour, x, y, at: now });

// ---------- Lettering, kept once drawn ----------
const labels = new Map();
function label(text, colour, shadow = '#000000') {
  const key = `${text}|${colour}|${shadow}`;
  if (!labels.has(key)) { if (labels.size > 500) labels.clear(); labels.set(key, sheet(textWidth(text) + 2, 9, (c) => { if (shadow) { drawText(c, text, 1, 1, shadow); drawText(c, text, 0, 1, shadow); drawText(c, text, 1, 0, shadow); } drawText(c, text, 0, 0, colour); })); }
  return labels.get(key);
}
// `at` is 0 for left, 0.5 for the middle
function write(text, x, y, colour, size = 1, at = 0, shadow) { const l = label(String(text), colour, shadow), s = Math.max(1, Math.round(size * k)) / k; ctx.drawImage(l, Math.round((x - (l.width - 1) * s * at) * k) / k, Math.round(y * k) / k, l.width * s, 9 * s); }
const put = (img, x, y) => ctx.drawImage(img, Math.round(x * k) / k, Math.round(y * k) / k);

// g: {now, over, tanks, shells, stores, mySide, myId, ...} as put together in ui.js
export function render(g) {
  if (!W) return;
  const { now } = g, blink = (hz) => Math.floor(performance.now() / 1000 * hz) % 2;
  ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingEnabled = false;
  px(ctx, GREY, 0, 0, LW, LH);
  let sx = 0, sy = 0; if (now < shake) { sx = blink(23) * 2 - 1; sy = blink(17) * 2 - 1; }
  ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, fw, fh); ctx.clip(); ctx.translate(ox + sx, oy + sy);
  px(ctx, '#000000', -2, -2, fw + 4, fh + 4);
  ctx.drawImage(layers.ground, 0, 0); ctx.drawImage(layers.water[blink(1.6)], 0, 0); ctx.drawImage(layers.walls, 0, 0);
  if (g.soon.size && blink(6)) { ctx.globalAlpha = 0.38; for (const i of g.soon) { const [x, y] = cellAt(i); ctx.drawImage(W.base[i] === STEEL ? TILES.steel : TILES.brick, x, y); } ctx.globalAlpha = 1; }
  for (const s of g.stores) drawStore(s, now, blink);
  if (g.building) { // your half in blocks, theirs in the dark
    const half = (W.wide - T) / 2, box = (x, y, w, h) => (flip ? [y, x, h, w] : [x, y, w, h]);
    for (let x = 1; x < half / T; x++) for (let y = 0; y < W.H; y++) { const bx = (g.mySide ? half + x * T : x * T), i = y * 2 * W.w + bx / 8; if (!W.base[i]) px(ctx, '#3a3a3a', vx(bx, y * T) + 7, vy(bx, y * T) + 7, 2, 2); }
    px(ctx, '#2c2c2c', ...box(g.mySide ? 0 : half + T, 0, half, W.high));
    if (g.cursor) { const [cx, cy, n] = g.cursor; ctx.strokeStyle = blink(4) ? '#ffffff' : '#ffe04a'; ctx.lineWidth = 1; const [a, b, c, d] = box(cx * T, cy * T, n * T, n * T); ctx.strokeRect(a + 0.5, b + 0.5, c - 1, d - 1); }
    ctx.restore(); drawPanel(g, blink); return;
  }
  // tanks: those that are ghosts are nearly invisible to the other side
  const inTrees = (t) => W.base[Math.floor((t.y + 8) / 8) * W.w + Math.floor((t.x + 8) / 8)] === TREES;
  for (const t of g.tanks) {
    const x = vx(t.x, t.y), y = vy(t.x, t.y), ult = ULTS[(t.flags >> 2) - 1], friend = t.side === g.mySide;
    if (ult === 'ghost') ctx.globalAlpha = friend ? 0.5 : 0.1;
    const white = ult && ult !== 'ghost' && blink(8);
    put(tank(white ? -1 : t.side, t.stars, t.moving ? blink(14) : 0, turn(t.dir)), x, y);
    if (t.flags & 1) put(SHIELD[blink(12)], x, y);
    if (t.flags & 2) { ctx.globalAlpha = 1; put(label('+', '#ffe04a'), x + 5, y - 9 + blink(5)); }
    ctx.globalAlpha = 1;
  }
  for (const s of g.shells) { const x = vx(s.x, s.y), y = vy(s.x, s.y), d = turn(s.d), w = DX[d] ? 4 : 3, h = DX[d] ? 3 : 4; ctx.fillStyle = '#e8e8e8'; ctx.fillRect(Math.round((x - w / 2) * k) / k, Math.round((y - h / 2) * k) / k, w, h); ctx.fillStyle = '#8c8c8c'; ctx.fillRect(Math.round((x - w / 2 - DX[d]) * k) / k, Math.round((y - h / 2 - DY[d]) * k) / k, DX[d] ? 1 : w, DX[d] ? h : 1); }
  ctx.drawImage(layers.trees, 0, 0);
  effects = effects.filter((e) => {
    const age = now - e.at; if (age < 0) return true;
    const x = vx(e.x, e.y), y = vy(e.x, e.y);
    if (e.beam) { if (age > 0.3) return false; const d = turn(e.d), w = Math.max(1, 9 * (1 - age / 0.3)); for (const [c, b] of [['#2f7fff', w], ['#9cf0ff', w * 0.6], ['#ffffff', w * 0.3]]) { ctx.fillStyle = c; if (DX[d]) ctx.fillRect(Math.min(x, x + DX[d] * e.n), y - b / 2, e.n, b); else ctx.fillRect(x - b / 2, Math.min(y, y + DY[d] * e.n), b, e.n); } return true; }
    if (e.text) { if (age > 0.9) return false; write(e.text, x, y - 6 - age * 14, e.colour, 1, 0.5); return true; }
    const img = e.frames[Math.floor(age / e.each)]; if (!img) return false;
    put(img, x - img.width / 2, y - img.height / 2); return true;
  });
  for (const t of g.tanks) {
    const ult = ULTS[(t.flags >> 2) - 1], friend = t.side === g.mySide; if (!friend && (ult === 'ghost' || inTrees(t))) continue;
    const x = vx(t.x, t.y) + 8, y = vy(t.x, t.y);
    if (t.id !== g.myId) { const half = textWidth(t.name) * Math.max(1, Math.round(k / 2)) / k / 2; write(t.name, Math.max(half + 1, Math.min(fw - half - 1, x)), y < 8 ? y + 17 : y - 6, COLOURS[t.side][2], 0.5, 0.5); }
    else if (now < g.showMe) write('YOU', Math.max(10, Math.min(fw - 10, x)), y < 12 ? y + 18 : y - 10 - blink(3), '#ffffff', 1, 0.5);
    else { const up = y < 7, top = up ? y + 18 : y - 5; for (let i = 0; i < 3; i++) px(ctx, '#ffffff', Math.round((x - 2.5 + i) * k) / k, Math.round((top + (up ? 2 - i : i)) * k) / k, 5 - 2 * i, 1); } // an arrow marks your own tank
  }
  drawMessages(g, blink);
  ctx.restore();
  drawPanel(g, blink);
  if (now < 0.5 && !g.over) curtain(g, now);
  if (g.over) { const age = Math.min(1, (performance.now() / 1000 - g.overAt) / 1.6); write('GAME', ox + fw / 2, oy + fh + 8 - (fh / 2 + 26) * age, '#e23a3a', 2, 0.5); write('OVER', ox + fw / 2, oy + fh + 24 - (fh / 2 + 26) * age, '#e23a3a', 2, 0.5); }
}
function drawStore(s, now, blink) {
  if (s.gone || s.secret) return;
  const x = vx(s.x, s.y), y = vy(s.x, s.y);
  put(store(s.side, s.size, s.up), x, y);
  if (s.hide && !s.known && s.up) { ctx.globalAlpha = 0.5; for (let i = 0; i < s.size; i += 8) for (let j = 0; j < s.size; j += 8) ctx.drawImage(s.hide === STEEL ? TILES.steel : TILES.brick, x + i, y + j); ctx.globalAlpha = 1; } // your own, seen through its disguise
  if (!s.up) { const left = Math.ceil(s.backAt - now); if (left > 0) write(left, x + s.size / 2, y + s.size / 2 - 3, '#ffffff', 1, 0.5); return; }
  if (now < s.safeUntil && blink(4)) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, s.size - 1, s.size - 1); } // can't be hit just now
  const smoke = (S.store - s.hp) * 7; // the more hits, the more smoke
  for (let i = 0; i < smoke; i++) { const p = (now * 0.55 + i * 0.37) % 1, w = 2 + Math.floor(p * 3); ctx.globalAlpha = 0.75 * (1 - p); px(ctx, s.hp === 1 && p < 0.3 ? '#f0a83c' : i % 2 ? '#8a8a8a' : '#565656', Math.round(x + s.size * (0.2 + 0.6 * ((i * 0.618) % 1)) + Math.sin(p * 6 + i) * 3), Math.round(y + s.size * 0.6 - p * 30), w, w); }
  ctx.globalAlpha = 1;
}
function drawMessages(g, blink) {
  let y = 4;
  const small = Math.min(1, (fw - 24) / 270);
  for (const u of g.ults) { // who has an ultimate, for all to see
    const text = `${u.name}: ${u.kind.toUpperCase()} ${Math.max(0, Math.ceil(u.until - g.now))}`, w = textWidth(text) * small + 20;
    ctx.globalAlpha = 0.75; px(ctx, '#000000', fw / 2 - w / 2 - 2, y - 2, w + 4, 14); ctx.globalAlpha = 1;
    put(ULT_ICONS[u.kind], fw / 2 - w / 2, y - 1); write(text, fw / 2 - w / 2 + 16, y + 2, COLOURS[u.side][blink(4) ? 1 : 2], small); y += 15;
  }
  for (const m of g.news) { write(m.text, fw / 2, y, m.colour, Math.min(small, (fw - 16) / textWidth(m.text)), 0.5); y += 10; }
  if (g.hint) write(g.hint, fw / 2, fh - 14, '#ffffff', Math.min(small, (fw - 16) / textWidth(g.hint)), 0.5);
  if (g.big) { write(g.big, fw / 2, fh / 2 - 12, blink(4) ? '#ffffff' : '#ffe04a', Math.min(2, (fw - 16) / textWidth(g.big)), 0.5); if (g.sub) write(g.sub, fw / 2, fh / 2 + 8, '#ffffff', Math.min(1, (fw - 16) / textWidth(g.sub)), 0.5); }
  if (g.alarm && blink(5)) { ctx.strokeStyle = '#e23a3a'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, fw - 4, fh - 4); }
}
function curtain(g, now) {
  const open = Math.max(0, (now + 1.2) / 0.6), half = fh / 2 * Math.max(0, 1 - open), wide = fw + 2, x = ox - 1;
  if (half > 0) { px(ctx, GREY, x, oy - 1, wide, half + 1); px(ctx, GREY, x, oy + fh - half, wide, half + 1); }
  if (now > -1.2) return;
  const mid = oy + fh / 2, cx = ox + fw / 2, line = (text, y, colour, size) => write(text, cx, y, colour, Math.min(size, (fw - 16) / textWidth(text)), 0.5, null);
  line(W.build ? 'BATTLE' : `STAGE ${W.map + 1}`, mid - 34, '#000000', 2); line(W.build ? 'Built by you' : MAPS[W.map].name, mid - 14, '#000000', 1);
  g.intro.forEach(([text, colour], i) => write(text, cx, mid + 6 + i * 12, colour, Math.min(1, (fw - 16) / textWidth(text)), 0.5));
}

// ---------- The grey panel: on the right, or along the top of an upright phone ----------
function drawPanel(g, blink) {
  const clock = Math.max(0, Math.ceil(g.building ? -g.now - S.countdown : g.seconds - Math.max(0, g.now))), time = g.sudden ? 'LAST' : `${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`, hot = g.sudden || (clock <= 30 && (g.now > 0 || g.building));
  const text = (t, x, y, colour = '#000000', at = 0) => write(t, x, y, colour, 1, at, null);
  const x0 = flip ? 8 : ox + fw + 6;
  const y = flip ? 5 : 6;
  text(time, x0, y, hot && blink(2) ? '#e23a3a' : '#000000');
  const mine = g.me, lit = mine ? mine.stars : 0;
  const pips = (side, x, py) => { for (let i = 0; i < g.goal; i++) { const on = i < g.sides[side][0]; px(ctx, '#000000', x + i * 7, py, 6, 6); px(ctx, on ? COLOURS[side][1] : '#484848', x + i * 7 + 1, py + 1, 4, 4); if (on) px(ctx, COLOURS[side][2], x + i * 7 + 1, py + 1, 2, 1); } };
  if (g.mode === 'teams') g.sides.forEach(([, kills], side) => {
    const x = flip ? 44 + side * Math.floor((fw - 84) / 2) : x0, top = flip ? 4 : 26 + side * 82, cols = flip ? 5 : 4;
    if (g.alarmSide === side && blink(6)) px(ctx, '#e23a3a', x - 2, top - 2, 39, 10);
    pips(side, x, top); // stores this side has blown up
    text(kills, x, top + 10, '#000000'); ctx.drawImage(miniTank(1 - side), x + textWidth(kills) + 2, top + 9);
    g.roster.filter((p) => p.side === side).slice(0, flip ? 10 : 20).forEach((p, i) => { ctx.globalAlpha = p.alive ? 1 : 0.25; ctx.drawImage(miniTank(side), x + (i % cols) * 9, top + 20 + Math.floor(i / cols) * 9); });
    ctx.globalAlpha = 1;
  }); else { if (!flip) { ctx.drawImage(CRATE(5), x0 + 10, 17, 8, 8); ctx.drawImage(miniTank(5), x0 + 21, 16); } g.sides.forEach(([stores, kills], side) => {
    const p = g.roster.find((q) => q.side === side), x = flip ? 44 + (side % 4) * Math.floor((fw - 76) / 4) : x0, top = flip ? 5 + Math.floor(side / 4) * 16 : 26 + side * 16;
    if (g.alarmSide === side && blink(6)) px(ctx, '#e23a3a', x - 2, top - 2, 39, 12);
    if (side === g.mySide) px(ctx, '#8c8c8c', x - 2, top - 2, flip ? 37 : 40, 12);
    ctx.globalAlpha = p && p.alive ? 1 : 0.3; ctx.drawImage(miniTank(side), x, top); ctx.globalAlpha = 1;
    if (!p || p.away) return;
    text(stores, x + 11, top + 1, stores ? COLOURS[side][2] : '#000000'); text(kills, x + 21, top + 1);
  }); }
  // your stars and ultimate
  const sx = flip ? LW - 32 : x0, sy = flip ? 4 : LH - 74;
  if (g.mySide != null) {
    for (let i = 0; i < 3; i++) ctx.drawImage(i < lit ? STAR : NO_STAR, sx + i * 8 + (flip ? 0 : 4), sy);
    const u = mine && mine.ult && g.ults.find((q) => q.id === g.myId);
    if (u) { ctx.save(); ctx.translate(sx + (flip ? 6 : 6), sy + 11); ctx.scale(flip ? 1 : 1.75, flip ? 1 : 1.75); ctx.drawImage(ULT_ICONS[u.kind], 0, 0); ctx.restore(); if (flip) px(ctx, '#ffe04a', sx, sy + 26, 24 * Math.max(0, (u.until - g.now) / S.ultimate), 3); else px(ctx, '#ffe04a', sx + 4, sy + 35, 24 * Math.max(0, (u.until - g.now) / S.ultimate), 3); }
  }
  if (flip) { ctx.drawImage(FLAG, 8, 18); text(W.build ? 'B' : W.map + 1, 21, 20); } else { ctx.drawImage(FLAG, x0 + 2, LH - 26); text(W.build ? 'B' : W.map + 1, x0 + 17, LH - 24); }
}
