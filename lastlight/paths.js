'use strict';
// How hundreds of zombies find their way. The map is cut into small squares, each with every height you could stand at.
// One search outwards from the defenders gives every square its best next step, so no zombie needs a search of its own.
const { S, inside, near, rampHeight } = require('./public/shared');
const C = 0.75, NOT = new Set(['building', 'core', 'rail0']); // roofs of these are never walked on
const WALK = 0, VAULT = 1, DROP = 2, CLIMB = 3;

function createPaths(w) {
  const G = w.map.grid, nx = Math.ceil((G.x1 - G.x0) / C), nz = Math.ceil((G.z1 - G.z0) / C), X = [], Y = [], Z = [], top = [], col = [], gate = [], columns = new Array(nx * nz), gates = [];
  const down0 = [...w.down];
  // ---------- Places to stand ----------
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const x = G.x0 + (i + 0.5) * C, z = G.z0 + (k + 0.5) * C, c = near(w, x, z), list = []; columns[i * nz + k] = list;
    const boxes = c.boxes.filter((b) => !b.extra && !b.glass && inside(b, x, z, 0.38)), ramps = c.ramps.filter((r) => inside(r, x, z)), hs = [[0, false]];
    for (const b of boxes) if (!NOT.has(b.look) && !b.slope && !(b.id || '').startsWith('gate')) hs.push([b.y1, false]); for (const r of ramps) hs.push([rampHeight(r, x, z), true]);
    hs.sort((a, b) => a[0] - b[0]); let was = -9;
    for (const [h, slope] of hs) {
      if (h - was < 0.3) continue; let ok = true, ceiling = 99, g = -1;
      for (const b of boxes) { if (b.thin && b.y1 !== h) continue; if (b.y1 <= h + 0.4) continue; if (b.y0 >= h + 1.5) { if (inside(b, x, z)) ceiling = Math.min(ceiling, b.y0); continue; } if (!inside(b, x, z, slope ? 0.05 : 0.2)) continue; if ((b.id || '').startsWith('gate')) { let n = gates.indexOf(b.id); if (n < 0) n = gates.push(b.id) - 1; g = n; } else { ok = false; break; } }
      if (ok && !slope) for (const r of ramps) { const t = rampHeight(r, x, z); if (t > h + 0.3 && r.y0 < h + 1.5) ok = false; }
      if (!ok) continue; was = h; list.push(X.length); X.push(x); Y.push(h); Z.push(z); top.push(ceiling); col.push(i * nz + k); gate.push(g);
    }
  }
  const n = X.length, from = Array.from({ length: n }, () => []);
  // ---------- Ways between them ----------
  const link = (a, b, cost, kind) => from[b].push(a, Math.max(1, Math.round(cost * 4)), kind);
  const level = (i, k, y) => { if (i < 0 || k < 0 || i >= nx || k >= nz) return false; for (const q of columns[i * nz + k]) if (Math.abs(Y[q] - y) < 0.65) return true; return false; };
  for (let a = 0; a < n; a++) {
    const i = Math.floor(col[a] / nz), k = col[a] % nz, y = Y[a];
    for (let di = -1; di < 2; di++) for (let dk = -1; dk < 2; dk++) {
      if (!di && !dk) continue; const I = i + di, K = k + dk; if (I < 0 || K < 0 || I >= nx || K >= nz) continue; const diag = di && dk;
      for (const b of columns[I * nz + K]) {
        const h = Y[b] - y;
        if (Math.abs(h) <= 0.6) { if (!diag || (level(i, K, y) && level(I, k, y))) link(a, b, diag ? C * 1.414 : C, WALK); }
        else if (diag) continue; else if (h > 0) { if (top[a] < Y[b] + 1.3) continue; if (h <= 3.3) link(a, b, h <= 1.7 ? 2.6 : 3 + h * 2, VAULT); else if (h <= 16) link(a, b, 1.5 + h * 0.7, CLIMB); }
        else if (top[b] >= y + 1.3) link(a, b, 1.2 + Math.min(3, -h * 0.25), DROP);
      }
    }
  }
  const start = new Int32Array(n + 1); for (let a = 0; a < n; a++) start[a + 1] = start[a] + from[a].length; const edges = new Int32Array(start[n]); for (let a = 0; a < n; a++) edges.set(from[a], start[a]);
  // ---------- Things players build make a square slower to pass ----------
  const extra = new Int32Array(n);
  function rebuild(costOf) { extra.fill(0); for (const b of w.extra.values()) { const cost = Math.round(costOf(b) * 4); for (let i = Math.floor((b.x0 - 0.3 - G.x0) / C); i <= (b.x1 + 0.3 - G.x0) / C; i++) for (let k = Math.floor((b.z0 - 0.3 - G.z0) / C); k <= (b.z1 + 0.3 - G.z0) / C; k++) { if (i < 0 || k < 0 || i >= nx || k >= nz) continue; for (const q of columns[i * nz + k]) if (Y[q] < b.y1 - 0.2 && Y[q] > b.y0 - 1.2) extra[q] = Math.max(extra[q], cost); } } }
  function nodeAt(x, y, z, wide = 2) {
    const i = Math.floor((x - G.x0) / C), k = Math.floor((z - G.z0) / C); let best = -1, far = 1e9;
    for (let r = 0; r <= wide && best < 0; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const I = i + a, K = k + b; if (I < 0 || K < 0 || I >= nx || K >= nz) continue; for (const q of columns[I * nz + K]) { const d = Math.abs(Y[q] - y) * 2 + Math.hypot(X[q] - x, Z[q] - z) + (Y[q] > y + 1 ? 6 : 0); if (d < far) { far = d; best = q; } } }
    return best;
  }
  // goals: [{x, y, z, late (metres to add)}]. climbs: may go straight up walls.
  const makeField = () => ({ cost: new Int32Array(n), next: new Int32Array(n), at: -9 }), buckets = [];
  function search(field, goals, climbs) {
    const { cost, next } = field; cost.fill(0x3fffffff); next.fill(-1); let most = 0; const put = (d, q) => { (buckets[d] ||= []).push(q); if (d > most) most = d; }, shut = gates.map((id) => !w.down.has(id));
    for (const g of goals) { const q = nodeAt(g.x, g.y, g.z); if (q >= 0) { const d = Math.round((g.late || 0) * 4); if (d < cost[q]) { cost[q] = d; put(d, q); } } }
    for (let d = 0; d <= most; d++) { const l = buckets[d]; if (!l) continue; for (let i = 0; i < l.length; i++) { const v = l[i]; if (cost[v] !== d) continue; const e1 = start[v + 1], here = d + extra[v]; for (let e = start[v]; e < e1; e += 3) { const u = edges[e]; if (edges[e + 2] === CLIMB && !climbs) continue; if (gate[u] >= 0 && shut[gate[u]]) continue; const c = here + edges[e + 1]; if (c < cost[u]) { cost[u] = c; next[u] = v; put(c, u); } } } l.length = 0; }
    return field;
  }
  void down0;
  return { C, X, Y, Z, n, nodeAt, search, makeField, rebuild, columns, gate, gates, extra };
}
module.exports = { createPaths, WALK, VAULT, DROP, CLIMB };
void S;
