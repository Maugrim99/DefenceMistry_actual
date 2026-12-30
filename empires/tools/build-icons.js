'use strict';
// Draws the map's 3D board-game pieces and saves them as picture sheets in public/icons/.
//   node empires/tools/build-icons.js [piece ...]      (no names: all of them, side by side)
//
// Each piece is a function that says how far a point is from its surface. For every pixel a ray is walked
// towards the piece until it touches it. A sheet has one column per direction (or moment) and one row per
// frame. Pieces in a player's colour have the same rows again below, marking the parts that take the colour.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');

const PX = 96, SUB = 2, OUT = path.join(__dirname, '../public/icons');
const TILT = 52 * Math.PI / 180, SIN = Math.sin(TILT), COS = Math.cos(TILT); // the camera looks down at this angle
const { hypot, abs, max, min, sin, cos, PI, sqrt } = Math;

// ---------- shapes ----------
const box = (x, y, z, a, b, c, r) => { const u = abs(x) - a + r, v = abs(y) - b + r, w = abs(z) - c + r; return hypot(max(u, 0), max(v, 0), max(w, 0)) + min(max(u, v, w), 0) - r; };
const ball = (x, y, z, r) => hypot(x, y, z) - r;
const egg = (x, y, z, a, b, c) => { const k = hypot(x / a, y / b, z / c), m = hypot(x / a / a, y / b / b, z / c / c); return m ? k * (k - 1) / m : -min(a, b, c); };
const rod = (x, y, z, ax, ay, az, bx, by, bz, r1, r2 = r1) => { // from a to b, optionally thinner at one end
  const dx = bx - ax, dy = by - ay, dz = bz - az, h = max(0, min(1, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz)));
  return hypot(x - ax - dx * h, y - ay - dy * h, z - az - dz * h) - r1 - (r2 - r1) * h;
};
const drum = (x, y, z, r, h, round = 0) => { const u = hypot(x, y) - r + round, v = abs(z) - h + round; return min(max(u, v), 0) + hypot(max(u, 0), max(v, 0)) - round; };
const cone = (x, y, z, r, h) => { const q = hypot(x, y), l = hypot(r, h); return max((q * h + (z - h) * r) / l, -z); }; // stands on z = 0
const slab = (x, y, z, points, h, r) => { // a flat plate with corners
  let d = Infinity, inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, t = max(0, min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    d = min(d, hypot(wx - ex * t, wy - ey * t));
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  const u = (inside ? -d : d), v = abs(z) - h;
  return min(max(u, v), 0) + hypot(max(u, 0), max(v, 0)) - r;
};

// ---------- pieces ----------
let near = 0, stuff = 0; // the distance found, and what the nearest part is made of
const put = (d, m) => { if (d < near) { near = d; stuff = m; } };
const PAINT = 0, STUFF = [ // colour, shine
  [[0.97, 0.97, 0.97], 0.25], [[0.2, 0.22, 0.26], 0.15], [[0.62, 0.66, 0.72], 0.4], [[0.93, 0.94, 0.96], 0.4], [[0.3, 0.72, 0.95], 0.9],
  [[0.9, 0.16, 0.18], 0.4], [[1, 0.72, 0.15], 0, true], [[0.86, 0.8, 0.68], 0.1], [[0.62, 0.3, 0.92], 0.5], [[0.95, 0.42, 0.85], 0.6],
  [[0.36, 0.82, 0.3], 0.5], [[0.78, 0.96, 0.4], 0.5], [[1, 0.55, 0.16], 0.5], [[1, 0.8, 0.45], 0.5], [[1, 1, 1], 0, true],
  [[0.6, 0.8, 0.36], 0.15], [[0.36, 0.3, 0.42], 0.05],
];
const DARK = 1, METAL = 2, WHITE = 3, GLASS = 4, RED = 5, FIRE = 6, STONE = 7, PURPLE = 8, PINK = 9, GREEN = 10, LIME = 11, ORANGE = 12, SAND = 13, FLAG = 14, ROT = 15, RAGS = 16; // the flag also takes the player's colour

const spikes = [[0, 90]]; // five-fold, so a fifth of a turn already looks like the start again
for (let i = 0; i < 5; i++) spikes.push([i * 72, 38], [i * 72 + 36, -8], [i * 72, -50]);
const SPIKES = spikes.map(([a, e]) => [cos(a * PI / 180) * cos(e * PI / 180), sin(a * PI / 180) * cos(e * PI / 180), sin(e * PI / 180)]);

const PIECES = {
  army: { turns: 24, frames: 2, paint: true, centre: 0.36, shape(x, y, z, t) {
    z -= t * 0.035;
    const s = abs(y);
    put(box(x, s - 0.47, z - 0.24, 0.84, 0.16, 0.23, 0.15), DARK);
    put(box(x + 0.02, y, z - 0.42, 0.74, 0.42, 0.17, 0.08), PAINT);
    put(drum(x + 0.12, y, z - 0.72, 0.4, 0.17, 0.09), PAINT);
    put(rod(x, y, z, 0.1, 0, 0.74, 1.02, 0, 0.78, 0.085), METAL);
    put(rod(x, y, z, 0.96, 0, 0.78, 1.08, 0, 0.785, 0.125), DARK);
    put(drum(x + 0.2, y - 0.08, z - 0.92, 0.15, 0.05, 0.03), METAL);
  } },
  navy: { turns: 24, frames: 2, paint: true, centre: 0.4, shape(x, y, z, t) {
    const roll = (t ? 1 : -1) * 0.07, y0 = y;
    y = y0 * cos(roll) - (z - 0.2) * sin(roll);
    z = y0 * sin(roll) + (z - 0.2) * cos(roll) + 0.2;
    const w = 0.36 * (x > 0 ? sqrt(max(0, 1 - (x / 1.12) ** 2)) : 1 - 0.12 * x * x) - (0.34 - z) * 0.22; // pointed bow, sloping sides
    put(max((abs(y) - w) * 0.8, abs(x + 0.02) - 1.06, abs(z - 0.2) - 0.2) * 0.8 - 0.03, z < 0.1 ? DARK : PAINT);
    put(box(x + 0.22, y, z - 0.54, 0.36, 0.2, 0.15, 0.05), WHITE);
    put(box(x + 0.1, y, z - 0.76, 0.17, 0.17, 0.12, 0.05), PAINT);
    put(rod(x, y, z, -0.42, 0, 0.6, -0.46, 0, 0.98, 0.11), DARK);
    put(drum(x - 0.42, y, z - 0.52, 0.16, 0.1, 0.05), PAINT);
    put(rod(x, y, z, 0.45, 0, 0.56, 0.84, 0, 0.62, 0.055), DARK);
  } },
  air: { turns: 24, frames: 2, paint: true, centre: 0.72, shape(x, y, z, t) {
    z -= 0.72 + t * 0.04;
    const s = abs(y);
    put(rod(x, y, z, -0.78, 0, 0, 0.5, 0, 0, 0.17), PAINT);
    put(rod(x, y, z, 0.5, 0, 0, 1.0, 0, -0.02, 0.17, 0.04), WHITE);
    put(slab(x, s, z + 0.02, [[0.38, 0.1], [-0.38, 0.98], [-0.62, 0.98], [-0.42, 0.1]], 0.025, 0.03), PAINT);
    put(slab(x, s, z, [[-0.55, 0.1], [-0.85, 0.46], [-1.0, 0.46], [-0.9, 0.08]], 0.02, 0.028), PAINT);
    put(slab(x, z, y, [[-0.45, 0.1], [-0.82, 0.52], [-1.0, 0.52], [-0.88, 0.08]], 0.02, 0.028), WHITE);
    put(egg(x - 0.34, y, z - 0.15, 0.26, 0.11, 0.12), GLASS);
    put(rod(x, y, z, -0.9, 0, 0, -0.8, 0, 0, 0.13), DARK);
  } },
  icbm: { turns: 24, frames: 2, centre: 0.6, shape(x, y, z, t) {
    z -= 0.6;
    put(rod(x, y, z, -0.5, 0, 0, 0.5, 0, 0, 0.2), WHITE);
    put(rod(x, y, z, 0.52, 0, 0, 0.98, 0, 0, 0.2, 0.05), RED);
    const a = abs(y), b = abs(z);
    put(slab(x, a, z, [[-0.25, 0.15], [-0.62, 0.46], [-0.78, 0.46], [-0.66, 0.15]], 0.025, 0.03), RED);
    put(slab(x, b, y, [[-0.25, 0.15], [-0.62, 0.46], [-0.78, 0.46], [-0.66, 0.15]], 0.025, 0.03), RED);
    put(drum(z, y, x - 0.1, 0.215, 0.05), RED);
    put(rod(x, y, z, -0.72, 0, 0, t ? -1.14 : -1.0, 0, 0, 0.16, 0.02), FIRE);
  } },
  zombies: { turns: 24, frames: 2, centre: 0.86, zoom: 1.4, shape(x, y, z, t) { // shuffles along with its arms out
    const s = abs(y), step = (t ? 1 : -1) * (y > 0 ? 1 : -1) * 0.17, lean = z * 0.1;
    put(rod(x - step, s - 0.17, z, 0, 0, 0.12, -step * 0.6, 0, 0.62, 0.12), RAGS);
    put(box(x - step - 0.08, s - 0.17, z - 0.07, 0.19, 0.11, 0.08, 0.05), DARK);
    put(box(x - lean, y, z - 0.88, 0.17, 0.32, 0.32, 0.1), RAGS);
    const reach = 0.07 * (t ? 1 : -1) * (y > 0 ? 1 : -1);
    put(rod(x, s, z, 0.1, 0.36, 1.08, 0.78, 0.27, 1.1 + reach, 0.095), ROT);
    put(ball(x - 0.84, s - 0.27, z - 1.1 - reach, 0.13), ROT);
    put(egg(x - 0.16, y, z - 1.5, 0.31, 0.29, 0.34), ROT);
    put(ball(x - 0.42, s - 0.12, z - 1.56, 0.075), RED);
    put(box(x - 0.43, y, z - 1.35, 0.05, 0.13, 0.035, 0.02), DARK);
  } },
  aliens: { turns: 24, frames: 2, centre: 0.75, zoom: 1.4, shape(x, y, z, t) { // a flying saucer
    z -= 0.72 + t * 0.05;
    put(egg(x, y, z, 1.02, 1.02, 0.26) * 0.7, METAL);
    put(drum(x, y, z - 0.02, 1.0, 0.045, 0.04), PURPLE);
    put(egg(x, y, z - 0.18, 0.5, 0.5, 0.46), GLASS);
    put(drum(x, y, z - 0.2, 0.55, 0.05, 0.04), DARK);
    for (let i = 0; i < 8; i++) { const a = (i + t * 0.5) * PI / 4; put(ball(x - cos(a) * 0.78, y - sin(a) * 0.78, z - 0.17, 0.1), i % 2 ? FIRE : PINK); }
  } },
  capital: { turns: 1, frames: 8, paint: true, centre: 0.72, zoom: 1.25, shape(x, y, z, t) {
    put(box(x, y, z - 0.4, 0.5, 0.42, 0.42, 0.04), STONE);
    for (const cx of [-0.38, 0, 0.38]) put(box(x - cx, abs(y) - 0.34, z - 0.88, 0.1, 0.08, 0.1, 0.02), STONE);
    put(max(box(x, y + 0.42, z - 0.18, 0.15, 0.05, 0.26, 0.05)), DARK);
    const sx = abs(x) - 0.6;
    put(drum(sx, y + 0.3, z - 0.45, 0.22, 0.47, 0.03), STONE);
    put(cone(sx, y + 0.3, z - 0.92, 0.32, 0.5), PAINT);
    put(rod(x, y, z, 0, 0.05, 0.8, 0, 0.05, 1.9, 0.045), DARK);
    const wave = 0.07 * sin(x * 5.5 - t * PI / 4) * min(1, x * 2);
    put(box(x - 0.4, y - 0.05 - wave, z - 1.62 - wave * 0.4, 0.4, 0.035, 0.28, 0.03) * 0.8, FLAG);
  } },
  virus: { turns: 1, frames: 16, centre: 0.78, shape(x, y, z, t) {
    const a = t / 16 * 72 * PI / 180, c = cos(a), s = sin(a);
    z -= 0.78;
    const u = x * c + y * s, v = -x * s + y * c;
    put(ball(u, v, z, 0.55), PURPLE);
    for (const [i, j, k] of SPIKES) {
      put(rod(u, v, z, i * 0.5, j * 0.5, k * 0.5, i * 0.82, j * 0.82, k * 0.82, 0.06), PURPLE);
      put(ball(u - i * 0.86, v - j * 0.86, z - k * 0.86, 0.13), PINK);
    }
  } },
  bacteria: { turns: 1, frames: 16, centre: 0.45, shape(x, y, z, t) {
    const q = t / 16 * 2 * PI, a = 0.5 + 0.22 * sin(q), c = cos(a), s = sin(a), u = x * c + y * s;
    const v = -x * s + y * c - 0.07 * sin(u * 3 + q);
    z -= 0.45;
    put(rod(u, v, z, -0.5, 0, 0, 0.5, 0, 0, 0.35) * 0.9, GREEN);
    for (const h of [-0.5, -0.16, 0.18, 0.52]) {
      const k = 0.09 * sin(q * 2 + h * 6);
      put(rod(u, abs(v), z, h, 0.3, 0.05, h + k, 0.64, 0.1, 0.05), LIME);
      put(ball(u - h, v, z - 0.33, 0.085), LIME);
    }
    put(rod(u, v - 0.14 * sin(u * 7 + q) * min(1, max(0, -u - 0.75) * 4), z, -0.75, 0, 0, -1.2, 0, 0, 0.055) * 0.7, LIME);
  } },
  parasite: { turns: 1, frames: 16, centre: 0.4, prepare(t) {
    const q = t / 16 * 2 * PI, body = [];
    for (let i = 0; i < 17; i++) { // a curl that ripples from tail to head
      const k = i / 16, a = -2.6 + k * 5.2, r = 0.72 - 0.16 * k + 0.05 * sin(q - k * 9);
      body.push([r * cos(a) * 1.08, r * sin(a) * 0.95, 0.26 + 0.09 * (1 + sin(q - k * 9)) + (k > 0.8 ? (k - 0.8) * 1.9 : 0), 0.13 + 0.1 * sin(PI * min(1, k * 0.8 + 0.12))]);
    }
    return body;
  }, shape(x, y, z, t, body) {
    for (let i = 0; i < body.length; i++) { const [a, b, c, r] = body[i]; put(ball(x - a, y - b, z - c, r), i % 3 === 1 ? SAND : ORANGE); }
    const [a, b, c, r] = body[16];
    put(ball(abs(x - a) - 0.09, y - b + r * 0.75, z - c - 0.1, 0.055), DARK);
  } },
};

// ---------- drawing ----------
const LIGHT = [-0.36, -0.22, 0.907]; // from the upper left, a little towards the viewer
function render(name) {
  const piece = PIECES[name], { turns, frames, centre } = piece, zoom = piece.zoom || 1.28;
  const cols = turns > 1 ? turns : 8, rows = turns > 1 ? frames : Math.ceil(frames / 8);
  const W = cols * PX, H = rows * PX * (piece.paint ? 2 : 1), image = Buffer.alloc(W * H * 4);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const t = turns > 1 ? row : row * 8 + col, seen = turns > 1 ? col / turns * 2 * PI : 0;
    // The board is seen at an angle, so turn the piece a little more or less for it to point the right way on screen.
    const turn = Math.atan2(sin(seen) / SIN, cos(seen)), c = cos(turn), s = sin(turn), extra = piece.prepare?.(t);
    const far = (x, y, z) => { near = Infinity; piece.shape(x * c + y * s, -x * s + y * c, z, t, extra); return near; };
    for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
      let r = 0, g = 0, b = 0, alpha = 0, paint = 0;
      for (let k = 0; k < SUB * SUB; k++) {
        const u = ((px + (k % SUB + 0.5) / SUB) / PX * 2 - 1) * zoom, v = (1 - (py + (Math.floor(k / SUB) + 0.5) / SUB) / PX * 2) * zoom;
        // start above the piece, look down along (0, COS, -SIN)
        const ox = u, oy = v * SIN - COS * 3, oz = centre + v * COS + SIN * 3, ground = oz / SIN;
        let d = 0, closest = Infinity, hit = false;
        for (let i = 0; i < 90 && d < ground; i++) {
          const f = far(ox, oy + COS * d, oz - SIN * d);
          if (f < closest) closest = f;
          if (f < 0.004) { hit = true; break; }
          d += f * 0.9;
        }
        if (hit) {
          const x = ox, y = oy + COS * d, z = oz - SIN * d, m = stuff, [colour, shine, glows] = STUFF[m], e = 0.012;
          let nx = far(x + e, y, z) - far(x - e, y, z), ny = far(x, y + e, z) - far(x, y - e, z), nz = far(x, y, z + e) - far(x, y, z - e);
          const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
          const lit = max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]), open = max(0.35, min(1, 0.35 + far(x + nx * 0.16, y + ny * 0.16, z + nz * 0.16) / 0.16 * 0.65));
          const hx = LIGHT[0], hy = LIGHT[1] - COS, hz = LIGHT[2] + SIN, spark = shine * max(0, (nx * hx + ny * hy + nz * hz) / hypot(hx, hy, hz)) ** 28;
          const shade = m === FLAG ? 0.86 + 0.6 * nx : glows ? 1 : (0.45 + 0.68 * lit) * open;
          r += min(1, colour[0] * shade + spark); g += min(1, colour[1] * shade + spark); b += min(1, colour[2] * shade + spark);
          alpha++;
          if (m === PAINT || m === FLAG) paint++;
        } else if (closest < 0.05) { r += 0.06; g += 0.08; b += 0.12; alpha++; } // dark outline
        else if (closest < 0.085) { r += 1; g += 1; b += 1; alpha++; } // thin white edge, so it stands out on any land
        else { // shadow on the board
          let dark = 1, w = 0.05;
          for (let i = 0; i < 24 && w < 3; i++) { const f = far(ox + LIGHT[0] * w, oy + COS * ground + LIGHT[1] * w, LIGHT[2] * w); dark = min(dark, 5 * f / w); if (dark < 0.02) break; w += max(0.04, f); }
          alpha += 0.45 * (1 - max(0, dark));
        }
      }
      const n = SUB * SUB, at = ((row * PX + py) * W + col * PX + px) * 4, a = alpha / n;
      // Slightly fewer shades: not visible, but the files get much smaller.
      const step = (value) => min(255, Math.round(value * 255 / 5) * 5);
      if (a > 0.02) { image[at] = step(r / alpha); image[at + 1] = step(g / alpha); image[at + 2] = step(b / alpha); image[at + 3] = min(255, Math.round(a * 17) * 15); }
      if (piece.paint) image[at + rows * PX * W * 4 + 3] = paint / n * 255;
    }
  }
  fs.mkdirSync(OUT, { recursive: true });
  const png = encode(image, W, H);
  fs.writeFileSync(path.join(OUT, `${name}.png`), png);
  console.log(`${name}: ${W} x ${H}, ${Math.round(png.length / 1024)} KB`);
}

// ---------- PNG ----------
const crcs = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  let crc = 0xffffffff;
  for (const x of body) crc = crcs[(crc ^ x) & 255] ^ (crc >>> 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}
function encode(image, W, H) {
  const line = W * 4, rows = [];
  for (let y = 0; y < H; y++) {
    let best = null, least = Infinity;
    for (const kind of [0, 1, 2, 4]) { // keep whichever way of describing the row leaves the smallest numbers
      const out = Buffer.alloc(line + 1); out[0] = kind;
      let sum = 0;
      for (let i = 0; i < line; i++) {
        const at = y * line + i, a = i > 3 ? image[at - 4] : 0, b = y ? image[at - line] : 0, c = i > 3 && y ? image[at - line - 4] : 0;
        let guess = 0;
        if (kind === 1) guess = a; else if (kind === 2) guess = b;
        else if (kind === 4) { const p = a + b - c, pa = abs(p - a), pb = abs(p - b), pc = abs(p - c); guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        const v = (image[at] - guess) & 255; out[i + 1] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < least) { least = sum; best = out; }
    }
    rows.push(best);
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const asked = process.argv.slice(2);
if (asked.length) asked.forEach(render);
else { // each piece in its own process, four at a time
  const queue = Object.keys(PIECES);
  const next = () => { const name = queue.shift(); if (name) spawn(process.execPath, [__filename, name], { stdio: 'inherit' }).on('exit', next); };
  for (let i = 0; i < 4; i++) next();
}
