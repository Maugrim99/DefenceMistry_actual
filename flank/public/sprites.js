// All the pictures of Flank-T, drawn pixel by pixel in code.
const { T, ULTS } = Shared;

// ---------- Lettering: 5 by 7 dots, one number per row ----------
const FONT = {};
{
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!:.-/+?\'&,%*()#';
  const rows = [
    'E,11,11,1F,11,11,11', '1E,11,11,1E,11,11,1E', 'E,11,10,10,10,11,E', '1E,11,11,11,11,11,1E', '1F,10,10,1E,10,10,1F', '1F,10,10,1E,10,10,10', 'E,11,10,17,11,11,F', '11,11,11,1F,11,11,11', 'E,4,4,4,4,4,E', '7,2,2,2,2,12,C', '11,12,14,18,14,12,11', '10,10,10,10,10,10,1F', '11,1B,15,15,11,11,11',
    '11,19,15,13,11,11,11', 'E,11,11,11,11,11,E', '1E,11,11,1E,10,10,10', 'E,11,11,11,15,12,D', '1E,11,11,1E,14,12,11', 'F,10,10,E,1,1,1E', '1F,4,4,4,4,4,4', '11,11,11,11,11,11,E', '11,11,11,11,11,A,4', '11,11,11,15,15,1B,11', '11,11,A,4,A,11,11', '11,11,A,4,4,4,4', '1F,1,2,4,8,10,1F',
    'E,11,13,15,19,11,E', '4,C,4,4,4,4,E', 'E,11,1,6,8,10,1F', '1F,2,4,6,1,11,E', '2,6,A,12,1F,2,2', '1F,10,1E,1,1,11,E', '6,8,10,1E,11,11,E', '1F,1,2,4,8,8,8', 'E,11,11,E,11,11,E', 'E,11,11,F,1,2,C',
    '4,4,4,4,4,0,4', '0,4,0,0,0,4,0', '0,0,0,0,0,0,4', '0,0,0,1F,0,0,0', '1,1,2,4,8,10,10', '0,4,4,1F,4,4,0', 'E,11,1,2,4,0,4', '4,4,8,0,0,0,0', 'C,12,14,8,15,12,D', '0,0,0,0,4,4,8', '18,19,2,4,8,13,3', '0,4,15,E,15,4,0', '2,4,8,8,8,4,2', '8,4,2,2,2,4,8', 'A,A,1F,A,1F,A,A',
  ];
  [...letters].forEach((c, i) => { FONT[c] = rows[i].split(',').map((h) => parseInt(h, 16)); });
}
export const textWidth = (s) => String(s).length * 6 - 1;
// Letters the font lacks (é, ü, 日…) fall back to the plain letter, or a small box.
const plain = (c) => FONT[c] || FONT[c.normalize('NFD')[0]] || [0x1F, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1F];
export function drawText(c, s, x, y, colour, size = 1, dot = null) {
  c.fillStyle = colour;
  for (const ch of String(s).toUpperCase()) {
    if (ch !== ' ') plain(ch).forEach((row, j) => { for (let i = 0; i < 5; i++) if (row & (16 >> i)) { if (dot) dot(x + i * size, y + j * size, size); else c.fillRect(x + i * size, y + j * size, size, size); } });
    x += 6 * size;
  }
}
export const sheet = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (paint) paint(x); return c; };
const px = (c, colour, x, y, w = 1, h = 1) => { c.fillStyle = colour; c.fillRect(x, y, w, h); };

// ---------- Tanks ----------
// dark, middle, light. The first two are the teams.
export const COLOURS = [['#7a5200', '#e8a020', '#ffe9a0'], ['#00492c', '#12a552', '#b4f5b8'], ['#6d0c12', '#e23a3a', '#ffc3b4'], ['#123a86', '#3f8cf0', '#c9e6ff'],
  ['#4a1478', '#a55ae0', '#ecd0ff'], ['#4c4c4c', '#b0b0b0', '#ffffff'], ['#7b1458', '#f06ab4', '#ffdcef'], ['#00545c', '#1fbfc4', '#c8fffa']];
export const NAMES = ['Gold', 'Green', 'Red', 'Blue', 'Purple', 'Silver', 'Pink', 'Teal'];
const WHITE = ['#8c8c8c', '#f0f0f0', '#ffffff'];
const tankCache = new Map();
// colour: 0 to 7, or -1 for the white flash. stars 0 to 3 change its build. frame moves the tracks.
export function tank(colour, stars, frame, dir) {
  const key = `${colour},${stars},${frame},${dir}`;
  if (!tankCache.has(key)) tankCache.set(key, sheet(T, T, (c) => {
    c.translate(8, 8); c.rotate(dir * Math.PI / 2); c.translate(-8, -8);
    const [dark, mid, light] = colour < 0 ? WHITE : COLOURS[colour];
    for (const x of [1, 12]) { // tracks
      px(c, mid, x, 2, 3, 13);
      for (let y = 2 + frame; y < 15; y += 2) px(c, dark, x, y, 3, 1);
      px(c, light, x === 1 ? 1 : 12, 2, 1, 13); for (let y = 2 + frame; y < 15; y += 2) px(c, dark, x === 1 ? 1 : 12, y, 1, 1);
    }
    const top = stars === 1 ? 5 : 4;
    px(c, mid, 4, top, 8, 14 - top); px(c, light, 4, top, 1, 14 - top); px(c, light, 4, top, 7, 1); px(c, dark, 11, top + 1, 1, 13 - top); px(c, dark, 5, 13, 7, 1);
    if (stars === 1) { px(c, mid, 5, 4, 6, 1); px(c, dark, 5, 12, 2, 1); px(c, dark, 9, 12, 2, 1); }
    if (stars >= 2) { px(c, dark, 4, 12, 1, 2); px(c, light, 6, 12, 4, 1); }
    // the turret
    const w = stars === 3 ? 6 : 4, x = 8 - w / 2;
    px(c, dark, x - 1, 6, w + 2, 6); px(c, mid, x, 6, w, 5); px(c, light, x, 6, 1, 4); px(c, light, x, 6, w - 1, 1); px(c, dark, x + w - 2, 9, 1, 1);
    // the gun
    if (stars === 2) for (const gx of [6, 9]) { px(c, light, gx, 0, 1, 7); px(c, dark, gx + (gx === 6 ? 1 : -1), 1, 1, 5); }
    else { px(c, light, 7, stars ? 0 : 1, 1, 7); px(c, stars === 3 ? mid : dark, 8, stars ? 0 : 1, 1, 7); }
    if (stars === 3) { px(c, light, 6, 0, 4, 1); px(c, dark, 6, 1, 4, 1); }
  }));
  return tankCache.get(key);
}
export const miniTank = (() => { const made = {}; return (colour) => made[colour] ||= sheet(8, 8, (c) => { const [dark, mid, light] = COLOURS[colour]; px(c, dark, 0, 1, 2, 7); px(c, dark, 6, 1, 2, 7); for (const y of [2, 4, 6]) { px(c, mid, 0, y, 2, 1); px(c, mid, 6, y, 2, 1); } px(c, mid, 2, 2, 4, 5); px(c, light, 2, 2, 1, 5); px(c, light, 3, 0, 1, 5); px(c, dark, 4, 0, 1, 5); }); })();

// ---------- The ground, in 8 by 8 cells ----------
const speck = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
export const TILES = {
  brick: sheet(8, 8, (c) => { px(c, '#6b6b63', 0, 0, 8, 8); px(c, '#9c4a00', 0, 0, 3, 3); px(c, '#9c4a00', 4, 0, 4, 3); px(c, '#9c4a00', 0, 4, 7, 3); px(c, '#6b0800', 0, 2, 3, 1); px(c, '#6b0800', 4, 2, 4, 1); px(c, '#6b0800', 0, 6, 7, 1); px(c, '#c2682a', 0, 0, 3, 1); px(c, '#c2682a', 4, 0, 4, 1); px(c, '#c2682a', 0, 4, 7, 1); }),
  steel: sheet(8, 8, (c) => { px(c, '#adadad', 0, 0, 8, 8); px(c, '#ffffff', 0, 0, 7, 1); px(c, '#ffffff', 0, 0, 1, 7); px(c, '#636363', 7, 1, 1, 7); px(c, '#636363', 1, 7, 7, 1); px(c, '#ffffff', 2, 2, 4, 4); px(c, '#d6d6d6', 3, 3, 3, 3); }),
  ice: sheet(8, 8, (c) => { px(c, '#a9bcc4', 0, 0, 8, 8); for (let i = 0; i < 8; i++) { px(c, '#dfeef2', i, (11 - i) % 8); px(c, '#c6d7dd', i, (14 - i) % 8); } }),
  trees: sheet(16, 16, (c) => { px(c, '#0b5a12', 0, 0, 16, 16); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = speck(x, y); if (v > 0.62) px(c, '#8cd600', x, y); else if (v > 0.3) px(c, '#2f9e1c', x, y); else if (v < 0.08) c.clearRect(x, y, 1, 1); } }),
  water: [0, 1].map((f) => sheet(16, 16, (c) => { px(c, '#2436c8', 0, 0, 16, 16); for (let i = 0; i < 14; i++) { const x = Math.floor(speck(i, 3 + f) * 14), y = Math.floor(speck(i + 9, 5 + f) * 16); px(c, i % 3 ? '#5c8cff' : '#b5efef', x, y, i % 3 ? 2 : 3, 1); } })),
};

// ---------- An ammo store: a crate of shells ----------
const storeCache = new Map();
export function store(colour, size, up) {
  const key = `${colour},${size},${up}`;
  if (!storeCache.has(key)) storeCache.set(key, sheet(size, size, (c) => {
    const [dark, mid, light] = COLOURS[colour], n = size / 16;
    if (!up) { px(c, '#2a2a2a', 0, 0, size, size); for (let i = 0; i < 26 * n * n; i++) px(c, ['#5a5a5a', '#8a5a2a', '#3c3c3c', dark][i % 4], Math.floor(speck(i, 1) * (size - 2)), Math.floor(speck(i, 2) * (size - 2)), 1 + i % 3, 1 + i % 2); return; }
    px(c, dark, 0, 0, size, size); px(c, mid, 1, 1, size - 2, size - 2); px(c, light, 1, 1, size - 3, 1); px(c, light, 1, 1, 1, size - 3);
    px(c, '#181818', 2 * n, 2 * n, size - 4 * n, size - 4 * n);
    const shell = (x, y, h) => { px(c, '#e0a040', x, y + 3, 3, h - 3); px(c, '#ffe0a0', x, y + 3, 1, h - 3); px(c, '#e23a3a', x, y + 1, 3, 2); px(c, '#ffc3b4', x + 1, y, 1, 1); px(c, '#8a5a10', x, y + h - 1, 3, 1); };
    if (size === 16) { shell(3, 3, 9); shell(7, 3, 9); shell(11, 4, 8); } else for (const y of [5, 17]) for (const x of [5, 10, 15, 20, 25]) shell(x - (x === 25 ? 1 : 0), y, 11);
    for (const [x, y] of [[0, 0], [size - 2, 0], [0, size - 2], [size - 2, size - 2]]) px(c, light, x, y, 2, 2);
  }));
  return storeCache.get(key);
}

// ---------- Explosions, the arrival star and icons ----------
const burst = (size, r, colours, seed) => sheet(size, size, (c) => {
  const m = size / 2;
  colours.forEach((colour, k) => { const R = r * (1 - k * 0.27); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = Math.round((Math.atan2(y + 0.5 - m, x + 0.5 - m) / Math.PI + 1) * 8) % 16, reach = R * (0.62 + 0.38 * speck(a + k, seed)); if (Math.hypot(x + 0.5 - m, y + 0.5 - m) < reach) px(c, colour, x, y); } });
});
const FIRE = ['#8c1a00', '#ffffff', '#f0a83c'], HOT = ['#ffffff', '#e8541e', '#ffe9a0'];
export const BURSTS = {
  small: [burst(16, 5, FIRE, 1), burst(16, 8, HOT, 2), burst(16, 7, FIRE, 3)],
  tank: [burst(16, 7, HOT, 4), burst(24, 11, FIRE, 5), burst(40, 19, HOT, 6), burst(40, 20, FIRE, 7), burst(24, 9, HOT, 8)],
  store: [burst(24, 12, HOT, 9), burst(48, 23, FIRE, 10), burst(80, 38, HOT, 11), burst(96, 47, FIRE, 12), burst(96, 45, HOT, 13), burst(64, 28, FIRE, 14), burst(32, 12, HOT, 15)],
};
export const TWINKLE = [2, 4, 6, 8].map((r) => sheet(16, 16, (c) => { for (let i = 0; i < r; i++) { px(c, '#ffffff', 8 - i, 7, 2 * i, 2); px(c, '#ffffff', 7, 8 - i, 2, 2 * i); } const q = r / 2; px(c, '#9cd8ff', 8 - q, 8 - q, r, r); px(c, '#ffffff', 7, 7, 2, 2); }));
export const SHIELD = [0, 1].map((f) => sheet(16, 16, (c) => { for (let i = 0; i < 16; i++) { if ((i + f) % 2) continue; const e = i < 2 || i > 13 ? 1 : 0; px(c, '#ffffff', i, e); px(c, '#9cd8ff', 15 - i, 15 - e); px(c, '#ffffff', e, i); px(c, '#9cd8ff', 15 - e, 15 - i); } }));
const icon = (rows, colours) => sheet(rows[0].length, rows.length, (c) => rows.forEach((row, y) => [...row].forEach((k, x) => { if (colours[k]) px(c, colours[k], x, y); })));
export const STAR = icon(['...o...', '...o...', 'ooowooo', '.owwwo.', '..owo..', '.oo.oo.', '.o...o.'], { o: '#e8a020', w: '#ffe9a0' });
export const NO_STAR = icon(['...o...', '...o...', 'ooooooo', '.ooooo.', '..ooo..', '.oo.oo.', '.o...o.'], { o: '#484848' });
export const FLAG = icon(['.kooooooo..', '.kooooooooo', '.kooooooo..', '.kooooo....', '.kooo......', '.k.........', '.k.........', 'kkk........'], { k: '#000000', o: '#e8541e' });
export const CRATE = (colour) => store(colour, 16, true);
const U = { k: '#000000', w: '#ffffff', r: '#e23a3a', y: '#ffe04a', b: '#7ad8ff', g: '#b0b0b0' };
export const ULT_ICONS = {
  juggernaut: icon(['kkkkkkkkkkkk', 'kgwwwwwwwwgk', 'kwgrrrrrrgwk', 'kwrrwwwwrrwk', 'kwrwwrrwwrwk', 'kwrwrrrrwrwk', 'kwrwwrrwwrwk', 'kwrrwwwwrrwk', 'kgwrrrrrrwgk', 'k.gwwrrwwg.k', 'k..ggwwgg..k', 'kkkkkkkkkkkk'], U),
  laser: icon(['kkkkkkkkkkkk', 'k.........wk', 'k........wbk', 'k..y....wb.k', 'k......wb..k', 'k.....wb...k', 'k....wb..y.k', 'k...wb.....k', 'k..wb......k', 'k.wb...y...k', 'kwb........k', 'kkkkkkkkkkkk'], U),
  ghost: icon(['kkkkkkkkkkkk', 'k...wwww...k', 'k..wwwwww..k', 'k.wwwwwwww.k', 'k.wkkwwkkw.k', 'k.wkbwwkbw.k', 'k.wwwwwwww.k', 'k.wwwwwwww.k', 'k.wwwwwwww.k', 'k.wwgwwgww.k', 'k.wg.ww.gw.k', 'kkkkkkkkkkkk'], U),
  barrage: icon(['kkkkkkkkkkkk', 'k....yy....k', 'k...yrry...k', 'k....rr....k', 'k.y..rr..y.k', 'kyrrrwwrrryk', 'kyrrrwwrrryk', 'k.y..rr..y.k', 'k....rr....k', 'k...yrry...k', 'k....yy....k', 'kkkkkkkkkkkk'], U),
};
export const ultName = (k) => k.toUpperCase();
export { ULTS, px };
// The title in bricks, like an old cartridge.
export function title(text) {
  const size = 8, w = textWidth(text) * size + 8, c = sheet(w, 7 * size + 8), x = c.getContext('2d');
  drawText(x, text, 5, 5, '#5c0a00', size);
  drawText(x, text, 0, 0, '', size, (dx, dy) => x.drawImage(TILES.brick, dx, dy));
  return c;
}
