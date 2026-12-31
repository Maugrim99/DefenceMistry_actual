'use strict';
// Flank-T: settings, maps and how tanks move. The server and every browser run this same file.
// Distances are in the pixels of the original: a tank or block is 16, a brick cell is 8, and bricks break in quarters of 4.
const Shared = (() => {
  // ---------- Settings you may want to tweak ----------
  const S = {
    maxPlayers: 20, minPlayers: 2, maxAlone: 8, minutes: [5, 10, 15], goals: [3, 5], countdown: 4,
    sizes: [[6, 25, 17], [12, 31, 19], [99, 37, 23]], // up to how many players, and the field in blocks
    speed: 1, fastTank: 1.5, slide: 26,               // pixels a step (60 steps a second); slide: steps on ice
    shell: 170, fastShell: 270, gap: 0.22, quick: 0.11,            // pixels a second; seconds between shots, and with two stars
    range: 3, close: 3,                               // blocks: how far shells fly, and how near a store you must be to hurt it
    build: 120, pieces: [0.25, 0.05, 0.04],           // seconds to build, and the share of your half you may fill with brick, steel and water
    back: 3, shield: 3, leastBack: 0.5,               // seconds; a smaller team waits less, down to this share
    store: 3, hits: { teams: 5, alone: 8 }, fresh: { teams: 25, alone: 45 }, heal: 20, // hits an ammo store takes; seconds before the next one counts,
                                                      // safe after rebuilding, and to win a hit back
    brick: 20, steel: 30, ring: 40, warn: 2,          // seconds until walls grow back; ring: those round a store
    repair: 0.5, repairReach: 26,                     // seconds a brick, and how close to the store you must be
    ultimate: 10, laserGap: 0.6, barrageGap: 0.14,
  };
  const ULTS = ['juggernaut', 'laser', 'ghost', 'barrage'];
  const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3, STILL = 4;
  const DX = [0, 1, 0, -1, 0], DY = [-1, 0, 1, 0, 0];
  const EMPTY = 0, BRICK = 1, STEEL = 2, WATER = 3, TREES = 4, ICE = 5;
  const T = 16; // a tank

  // ---------- Maps ----------
  // Each is a rule for the block that is `x` across and `y` up or down from the middle, so all sides get the same.
  // X and Y are the largest x and y. B brick, S steel, W water, T trees, I ice; h and v are half blocks of brick.
  const MAPS = [
    { name: 'Brickyard', at: (x, y, X) => (y === 0 ? (x % 4 === 2 ? 'S' : '') : x % 2 === 1 ? (y % 4 === 3 ? '' : 'B') : y % 4 === 3 && x % 4 === 0 && x < X - 4 ? 'h' : '') },
    { name: 'Two Rivers', at: (x, y) => (x === 4 ? (y % 5 === 0 ? '' : 'W') : x === 3 || x === 5 ? (y % 5 === 2 ? 'T' : '') : (x + y) % 3 === 0 && y % 2 === 0 ? 'B' : y % 4 === 1 && x % 2 === 0 ? 'h' : x === 0 && y % 3 === 1 ? 'S' : '') },
    { name: 'Fortress', at: (x, y) => { const d = Math.max(x, y); return d < 2 ? (x + y === 0 ? 'S' : 'T') : d === 3 ? (x === 0 || y === 0 ? '' : x === 3 && y === 3 ? 'S' : 'B') : x > 4 && x % 3 === 0 ? (y % 3 === 1 ? '' : 'B') : x > 4 && x % 3 === 1 && y % 6 === 3 ? 'S' : y > 4 && x % 2 === 0 ? 'v' : ''; } },
    { name: 'Deep Forest', at: (x, y) => ((x * 3 + y * 5) % 11 < 4 && y > 0 ? 'T' : x % 4 === 1 && y % 3 !== 0 ? 'B' : x % 6 === 3 && y % 4 === 2 ? 'S' : '') },
    { name: 'Frozen Lake', at: (x, y, X, Y) => (Math.hypot(x / (X * 0.5), y / (Y * 0.72)) < 1 ? (x % 4 === 2 && y % 4 === 2 ? 'S' : x % 4 === 0 && y % 4 === 3 ? 'B' : 'I') : x % 2 === 0 && y % 3 !== 1 ? 'B' : '') },
    { name: 'Crossfire', at: (x, y) => ((x + y) % 5 === 0 && x > 0 ? 'B' : Math.abs(x - y) % 5 === 0 && x > 1 ? 'h' : x % 5 === 2 && y % 5 === 1 ? 'W' : x % 7 === 4 && y % 4 === 0 && y > 0 ? 'S' : (x + 2 * y) % 9 === 4 ? 'T' : '') },
  ];

  // mode: 'teams' or 'alone'. The same arguments always give the same world.
  // build: an empty field on which the two teams put up their own walls.
  function makeWorld(mode, map, players, build = false) {
    const [, W, H] = S.sizes.find(([n]) => players <= n), w = W * 2, h = H * 2, base = new Uint8Array(w * h), X = (W - 1) / 2, Y = (H - 1) / 2, rule = build ? () => '' : MAPS[map].at;
    const CODE = { B: BRICK, S: STEEL, W: WATER, T: TREES, I: ICE, h: BRICK, v: BRICK };
    for (let by = 0; by < H; by++) for (let bx = 0; bx < W; bx++) {
      const k = rule(Math.abs(bx - X), Math.abs(by - Y), X, Y);
      if (!k) continue;
      for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        if (k === 'h' && by !== Y && cy !== (by < Y ? 1 : 0)) continue;
        if (k === 'v' && bx !== X && cx !== (bx < X ? 1 : 0)) continue;
        base[(by * 2 + cy) * w + bx * 2 + cx] = CODE[k];
      }
    }
    const clear = (cx, cy, cw, ch, to = EMPTY) => { for (let y = Math.max(0, cy); y < Math.min(h, cy + ch); y++) for (let x = Math.max(0, cx); x < Math.min(w, cx + cw); x++) base[y * w + x] = to; };
    const stores = [], spawns = [], ring = new Map();
    // an ammo store at (cx, cy) in cells, `size` cells wide, with bricks `thick` cells deep round it
    function store(side, cx, cy, size, thick) {
      clear(cx - thick - 2, cy - thick - 2, size + 2 * thick + 4, size + 2 * thick + 4);
      clear(cx - thick, cy - thick, size + 2 * thick, size + 2 * thick, BRICK);
      clear(cx, cy, size, size);
      for (let y = cy - thick; y < cy + size + thick; y++) for (let x = cx - thick; x < cx + size + thick; x++) if (base[y * w + x] === BRICK) ring.set(y * w + x, side);
      stores.push({ side, x: cx * 8, y: cy * 8, size: size * 8 });
    }
    if (mode === 'teams') {
      for (const side of [0, 1]) {
        if (build) stores.push({ side, x: (side ? W - 4 : 2) * T, y: (Y - 1) * T, size: 2 * T });
        else store(side, side ? w - 8 : 4, H - 2, 4, 2);
        clear(side ? w - 2 : 0, 0, 2, h);
        spawns.push(Array.from({ length: Y + 1 }, (_, i) => ({ x: side ? W * T - T : 0, y: i * 2 * T })));
      }
    } else {
      const L = 2, R = W - 3, A = 2, B = H - 3, slots = { tl: [L, A], tr: [R, A], bl: [L, B], br: [R, B], l: [L, Y], r: [R, Y], t: [X, A], b: [X, B] };
      const use = { 2: 'l r', 3: 'tl tr b', 4: 'tl br tr bl', 5: 'tl br tr bl t', 6: 'tl br tr bl t b', 7: 'tl br tr bl t b l', 8: 'tl br tr bl t b l r' }[Math.max(2, Math.min(8, players))].split(' ');
      use.forEach((k, side) => {
        const [bx, by] = slots[k];
        store(side, bx * 2, by * 2, 2, 1);
        const at = [[-2, 0], [2, 0], [0, -2], [0, 2]].map(([x, y]) => ({ x: (bx + x) * T, y: (by + y) * T }));
        for (const p of at) clear(p.x / 8, p.y / 8, 2, 2);
        spawns.push(at);
      });
    }
    // mask: which quarters of a wall still stand (1 top left, 2 top right, 4 bottom left, 8 bottom right)
    const mask = base.map((k) => (k === BRICK || k === STEEL ? 15 : 0));
    return { mode, map, players, build, W, H, w, h, wide: W * T, high: H * T, base, mask, stores, spawns, ring };
  }

  // The bricks within a block of a store count as its own: they are cleared, rebuilt and repaired with it.
  function ringOf(W, s) {
    const out = [], cx = s.x / 8, cy = s.y / 8, n = s.size / 8;
    for (let y = Math.max(0, cy - 2); y < Math.min(W.h, cy + n + 2); y++) for (let x = Math.max(0, cx - 2); x < Math.min(W.w, cx + n + 2); x++) if (W.base[y * W.w + x] === BRICK) out.push(y * W.w + x);
    return out;
  }
  // Building: the blocks a team may use, leaving free the edge where tanks arrive and the middle column.
  const inHalf = (W, side, x, y) => y >= 0 && y < W.H && (side ? x > (W.W - 1) / 2 && x < W.W - 1 : x > 0 && x < (W.W - 1) / 2);
  const pieces = (W) => [0, ...S.pieces.map((p) => Math.round((W.W - 1) / 2 * W.H * p))]; // by kind: brick, steel, water
  const far = (t, s) => { const d = (a, lo, hi) => Math.max(lo - a - T, a - hi, 0); return Math.hypot(d(t.x, s.x, s.x + s.size), d(t.y, s.y, s.y + s.size)); }; // the gap between a tank and a store

  // ---------- Moving ----------
  const wallAt = (W, qx, qy) => { // the kind of wall in this quarter, if it still stands
    const i = (qy >> 1) * W.w + (qx >> 1);
    return W.mask[i] & (1 << ((qy & 1) * 2 + (qx & 1))) ? W.base[i] : 0;
  };
  const touches = (x, y, a, size = T) => x < a.x + size && x + T > a.x && y < a.y + size && y + T > a.y;
  // Whether a tank can't be here. ult: a juggernaut drives over bricks, a ghost over everything.
  function blocked(W, x, y, ult) {
    if (x < 0 || y < 0 || x + T > W.wide || y + T > W.high) return true;
    if (ult === 'ghost') return false;
    for (let qy = Math.floor(y / 4); qy * 4 < y + T; qy++) for (let qx = Math.floor(x / 4); qx * 4 < x + T; qx++) {
      const k = wallAt(W, qx, qy);
      if (k === STEEL || (k === BRICK && ult !== 'juggernaut') || W.base[(qy >> 1) * W.w + (qx >> 1)] === WATER) return true;
    }
    return W.stores.some((s) => touches(x, y, s, s.size));
  }
  const inTheWay = (t, x, y, others) => others.some((o) => touches(x, y, o) && Math.abs(o.x - x) + Math.abs(o.y - y) < Math.abs(o.x - t.x) + Math.abs(o.y - t.y));
  const onIce = (W, t) => W.base[Math.floor((t.y + 8) / 8) * W.w + Math.floor((t.x + 8) / 8)] === ICE;

  // One step of a 60th of a second. t: {x, y, dir, slide, ult}. d: the way it is told to go, or STILL. others: tanks to bump into.
  function drive(t, d, W, others) {
    if (d === STILL) {
      if (!(t.slide > 0) || !onIce(W, t)) { t.slide = 0; return; }
      t.slide--; d = t.dir;
    } else {
      if (d !== t.dir) {
        if ((d ^ t.dir) & 1) lineUp(t, d, W);
        t.dir = d;
      }
      t.slide = onIce(W, t) ? S.slide : 0;
    }
    const v = t.ult === 'juggernaut' ? S.fastTank : S.speed, free = (x, y) => !blocked(W, x, y, t.ult) && (t.ult === 'ghost' || !inTheWay(t, x, y, others));
    let x = t.x + DX[d] * v, y = t.y + DY[d] * v;
    if (!free(x, y)) { // right up against it
      if (DX[d]) x = d === RIGHT ? Math.floor(x / 4) * 4 : Math.ceil(x / 4) * 4; else y = d === DOWN ? Math.floor(y / 4) * 4 : Math.ceil(y / 4) * 4;
      if ((x - t.x) * DX[d] + (y - t.y) * DY[d] <= 0 || !free(x, y)) return;
    }
    t.x = x; t.y = y;
  }
  // Turning puts a tank on the half-block grid, on whichever line lets it drive on.
  function lineUp(t, d, W) {
    const k = DX[d] ? 'y' : 'x', a = Math.round(t[k] / 8) * 8, b = a > t[k] ? a - 8 : a + 8, at = (v, on) => (k === 'x' ? !blocked(W, v, t.y + DY[d] * on, t.ult) : !blocked(W, t.x + DX[d] * on, v, t.ult));
    const best = [a, b].find((v) => at(v, 1) && at(v, 0) && Math.abs(v - t[k]) < 6.5) ?? [a, b].find((v) => at(v, 0));
    if (best != null) t[k] = best;
  }

  return { S, ULTS, MAPS, UP, RIGHT, DOWN, LEFT, STILL, DX, DY, EMPTY, BRICK, STEEL, WATER, TREES, ICE, T, makeWorld, ringOf, inHalf, pieces, far, wallAt, touches, blocked, drive, onIce };
})();
if (typeof module !== 'undefined') module.exports = Shared;
