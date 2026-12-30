// Collision, line of sight, pathfinding and visibility polygons.
const Nav = (() => {
  const RADIUS = 13;
  // Tables derived from the map in play. sync() rebuilds them whenever the game switches maps.
  let map = null, cols, rows, grid, vgrid, idx, inb, penalty, gScore, came, stamp, closed, segs;
  let curStamp = 0;

  const walkable = (x, y) => inb(x, y) && grid[idx(x, y)] === 1;

  // Push a circle out of solid tiles; ghosts ignore walls but stay on the map.
  function moveCircle(e, dx, dy, ghost) {
    sync();
    e.x += dx; e.y += dy;
    if (ghost) {
      e.x = Math.max(TILE, Math.min(MAP.width - TILE, e.x));
      e.y = Math.max(TILE, Math.min(MAP.height - TILE, e.y));
      return;
    }
    for (let iter = 0; iter < 3; iter++) {
      const minX = Math.floor((e.x - RADIUS) / TILE), maxX = Math.floor((e.x + RADIUS) / TILE);
      const minY = Math.floor((e.y - RADIUS) / TILE), maxY = Math.floor((e.y + RADIUS) / TILE);
      let pushed = false;
      for (let ty = minY; ty <= maxY; ty++) for (let tx = minX; tx <= maxX; tx++) {
        if (walkable(tx, ty)) continue;
        const rx = tx * TILE, ry = ty * TILE;
        const cx = Math.max(rx, Math.min(e.x, rx + TILE));
        const cy = Math.max(ry, Math.min(e.y, ry + TILE));
        let ox = e.x - cx, oy = e.y - cy;
        const d2 = ox * ox + oy * oy;
        if (d2 >= RADIUS * RADIUS) continue;
        if (d2 < 1e-6) { e.x -= dx; e.y -= dy; return; }
        const d = Math.sqrt(d2);
        e.x += (ox / d) * (RADIUS - d);
        e.y += (oy / d) * (RADIUS - d);
        pushed = true;
      }
      if (!pushed) break;
    }
  }

  function los(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const steps = Math.ceil(len / 10);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (MAP.blocksVision(x0 + dx * t, y0 + dy * t)) return false;
    }
    return true;
  }

  function clearLine(ax, ay, bx, by, r = RADIUS + 2) {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1) return true;
    const nx = -dy / len * r, ny = dx / len * r;
    const steps = Math.ceil(len / 8);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = ax + dx * t, y = ay + dy * t;
      if (MAP.tileAt(x, y) !== 1 || MAP.tileAt(x + nx, y + ny) !== 1 || MAP.tileAt(x - nx, y - ny) !== 1) return false;
    }
    return true;
  }

  function nearestWalkable(tx, ty) {
    if (walkable(tx, ty)) return [tx, ty];
    for (let r = 1; r < 6; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (walkable(tx + dx, ty + dy)) return [tx + dx, ty + dy];
      }
    }
    return null;
  }

  function findPath(sx, sy, gx, gy) {
    sync();
    const s = nearestWalkable(Math.floor(sx / TILE), Math.floor(sy / TILE));
    const t = nearestWalkable(Math.floor(gx / TILE), Math.floor(gy / TILE));
    if (!s || !t) return null;
    curStamp++;
    const start = idx(s[0], s[1]), goal = idx(t[0], t[1]);
    const heap = []; // [f, node]
    const push = (f, n) => {
      heap.push([f, n]);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1; let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    const h = (n) => {
      const dx = Math.abs((n % cols) - t[0]), dy = Math.abs(((n / cols) | 0) - t[1]);
      return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    };
    stamp[start] = curStamp; gScore[start] = 0; came[start] = -1;
    push(h(start), start);
    let found = false;
    while (heap.length) {
      const [, n] = pop();
      if (closed[n] === curStamp) continue;
      closed[n] = curStamp;
      if (n === goal) { found = true; break; }
      const nx = n % cols, ny = (n / cols) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const ax = nx + dx, ay = ny + dy;
        if (!walkable(ax, ay)) continue;
        if (dx && dy && (!walkable(nx + dx, ny) || !walkable(nx, ny + dy))) continue;
        const m = idx(ax, ay);
        if (closed[m] === curStamp) continue;
        const cost = gScore[n] + (dx && dy ? 1.414 : 1) + penalty[m];
        if (stamp[m] !== curStamp || cost < gScore[m]) {
          stamp[m] = curStamp; gScore[m] = cost; came[m] = n;
          push(cost + h(m), m);
        }
      }
    }
    if (!found) return null;
    const raw = [];
    for (let n = goal; n !== -1; n = came[n]) raw.push({ x: ((n % cols) + 0.5) * TILE, y: (((n / cols) | 0) + 0.5) * TILE });
    raw.reverse();
    if (MAP.tileAt(gx, gy) === 1) raw.push({ x: gx, y: gy });
    // string pulling
    const out = [];
    let cur = { x: sx, y: sy };
    let i = 0;
    while (i < raw.length) {
      let far = i;
      for (let j = raw.length - 1; j > i; j--) {
        if (clearLine(cur.x, cur.y, raw[j].x, raw[j].y)) { far = j; break; }
      }
      out.push(raw[far]);
      cur = raw[far];
      i = far + 1;
    }
    return out;
  }

  // ---- visibility polygon from merged wall edges ----
  function buildSegments() {
    const segs = [];
    const blocked = (x, y) => !inb(x, y) || vgrid[idx(x, y)] === 1;
    // horizontal edges
    for (let y = 0; y <= rows; y++) {
      let runTop = -1, runBot = -1;
      for (let x = 0; x <= cols; x++) {
        const upOpen = x < cols && y > 0 && !blocked(x, y - 1);
        const downOpen = x < cols && y < rows && !blocked(x, y);
        const edgeA = x < cols && upOpen && blocked(x, y); // open above, wall below
        const edgeB = x < cols && downOpen && blocked(x, y - 1);
        if (edgeA) { if (runTop < 0) runTop = x; } else if (runTop >= 0) { segs.push([runTop * TILE, y * TILE, x * TILE, y * TILE]); runTop = -1; }
        if (edgeB) { if (runBot < 0) runBot = x; } else if (runBot >= 0) { segs.push([runBot * TILE, y * TILE, x * TILE, y * TILE]); runBot = -1; }
      }
    }
    for (let x = 0; x <= cols; x++) {
      let runL = -1, runR = -1;
      for (let y = 0; y <= rows; y++) {
        const leftOpen = y < rows && x > 0 && !blocked(x - 1, y);
        const rightOpen = y < rows && x < cols && !blocked(x, y);
        const edgeA = y < rows && leftOpen && blocked(x, y);
        const edgeB = y < rows && rightOpen && blocked(x - 1, y);
        if (edgeA) { if (runL < 0) runL = y; } else if (runL >= 0) { segs.push([x * TILE, runL * TILE, x * TILE, y * TILE]); runL = -1; }
        if (edgeB) { if (runR < 0) runR = y; } else if (runR >= 0) { segs.push([x * TILE, runR * TILE, x * TILE, y * TILE]); runR = -1; }
      }
    }
    return segs;
  }

  function sync() {
    if (map === MAP) return;
    map = MAP;
    ({ cols, rows, grid, vgrid, idx, inb } = map);
    // Tiles next to walls cost more, so bots walk down the middle of corridors.
    penalty = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!walkable(x, y)) continue;
      let near = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!walkable(x + dx, y + dy)) near = 1;
      penalty[idx(x, y)] = near ? 1.5 : 0;
    }
    gScore = new Float32Array(cols * rows);
    came = new Int32Array(cols * rows);
    stamp = new Uint32Array(cols * rows);
    closed = new Uint32Array(cols * rows);
    segs = buildSegments();
  }

  function visibilityPolygon(ox, oy, radius) {
    sync();
    const near = [];
    const r2 = (radius + TILE) * (radius + TILE);
    for (const s of segs) {
      // distance from origin to segment (axis-aligned)
      const cx = Math.max(Math.min(s[0], s[2]), Math.min(ox, Math.max(s[0], s[2])));
      const cy = Math.max(Math.min(s[1], s[3]), Math.min(oy, Math.max(s[1], s[3])));
      if ((cx - ox) ** 2 + (cy - oy) ** 2 < r2) near.push(s);
    }
    const angles = [];
    const N = 72;
    for (let i = 0; i < N; i++) angles.push((i / N) * Math.PI * 2 - Math.PI);
    for (const s of near) {
      for (const [px, py] of [[s[0], s[1]], [s[2], s[3]]]) {
        if ((px - ox) ** 2 + (py - oy) ** 2 > r2) continue;
        const a = Math.atan2(py - oy, px - ox);
        angles.push(a - 0.0005, a, a + 0.0005);
      }
    }
    angles.sort((a, b) => a - b);
    const pts = [];
    for (const a of angles) {
      const dx = Math.cos(a), dy = Math.sin(a);
      let best = radius;
      for (const s of near) {
        const t = raySeg(ox, oy, dx, dy, s);
        if (t !== null && t < best) best = t;
      }
      pts.push(ox + dx * best, oy + dy * best);
    }
    return pts;
  }

  function raySeg(ox, oy, dx, dy, s) {
    const sx = s[2] - s[0], sy = s[3] - s[1];
    const den = dx * sy - dy * sx;
    if (Math.abs(den) < 1e-9) return null;
    const qx = s[0] - ox, qy = s[1] - oy;
    const t = (qx * sy - qy * sx) / den;
    const u = (qx * dy - qy * dx) / den;
    if (t >= 0 && u >= 0 && u <= 1) return t;
    return null;
  }

  function walkableTile(x, y) { sync(); return walkable(x, y); }

  return { RADIUS, moveCircle, los, clearLine, findPath, visibilityPolygon, walkableTile, get segs() { sync(); return segs; } };
})();
