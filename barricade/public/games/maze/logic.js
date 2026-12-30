/* Barricade rules engine + computer opponent.
   Shared by the server (require) and the browser (window.MazeLogic), so both agree on every rule.

   The board is a flat grid of square cells, `rows` x `cols`, addressed (r, c). Two modes:
   - 'crown' (default): the board's outline has one corner per player — a square for 2 or 4 players,
     a triangle for 3, a pentagon for 5, a hexagon for 6 (the outline is cut from the square grid,
     so `mask` says which cells exist). Everyone starts near their own corner, the same number of
     steps from the 👑 crown cell in the middle, and the first to step onto the crown wins.
   - 'cross': the classic full square board; race to the opposite edge.
   Walls are two cells long. 'h' at (r, c) blocks (r,c)↔(r+1,c) and (r,c+1)↔(r+1,c+1);
   'v' at (r, c) blocks (r,c)↔(r,c+1) and (r+1,c)↔(r+1,c+1). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MazeLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MIN_PLAYERS = 2;
  const MAX_PLAYERS = 6;
  const MODES = ['crown', 'cross'];
  const BRICK_CHOICES = [3, 5, 8, 10, 12, 15, 20]; // host can pick one of these instead of the automatic count
  const WALLS = {
    crown: { 2: 10, 3: 8, 4: 6, 5: 5, 6: 5 },
    cross: { 2: 10, 3: 7, 4: 5, 5: 6, 6: 5 },
  };
  const SHAPE_RADIUS = { 3: 8.6, 5: 7.2, 6: 6.3 }; // polygon size in cells (square boards are 9x9)
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const key = (o, r, c) => `${o}${r},${c}`;

  const cornersFor = (n) => (n === 2 ? 4 : n);

  // corner s of a regular k-gon with a flat bottom edge, listed clockwise from the bottom-left
  function polyCorners(k, rho) {
    return Array.from({ length: k }, (_, s) => {
      const t = (Math.PI / 180) * (90 + 180 / k + (360 * s) / k);
      return { x: rho * Math.cos(t), y: rho * Math.sin(t) };
    });
  }
  function insidePoly(p, poly) {
    let ins = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) ins = !ins;
    }
    return ins;
  }

  // crown board: which cells exist, where the crown is, and where each corner's pawn starts
  function crownBoard(n) {
    const k = cornersFor(n);
    if (k === 4) {
      const N = 9;
      const M = N - 1;
      const corners = [{ r: M, c: 0 }, { r: 0, c: 0 }, { r: 0, c: M }, { r: M, c: M }]; // clockwise from bottom-left
      const use = n === 2 ? [0, 2] : [0, 1, 2, 3];
      return { rows: N, cols: N, mask: null, crown: { r: M / 2, c: M / 2 }, k, starts: use.map((s) => ({ ...corners[s], corner: s })) };
    }
    const P = polyCorners(k, SHAPE_RADIUS[k]);
    const R = Math.ceil(SHAPE_RADIUS[k]) + 1;
    const cells = [];
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (insidePoly({ x, y }, P)) cells.push({ x, y });
    const x0 = Math.min(...cells.map((c) => c.x));
    const y0 = Math.min(...cells.map((c) => c.y));
    const rows = Math.max(...cells.map((c) => c.y)) - y0 + 1;
    const cols = Math.max(...cells.map((c) => c.x)) - x0 + 1;
    const mask = Array(rows * cols).fill('0');
    for (const c of cells) mask[(c.y - y0) * cols + (c.x - x0)] = '1';
    // fair starts: every pawn the same number of steps (D) from the crown, as close to its corner as possible
    const man = (c) => Math.abs(c.x) + Math.abs(c.y);
    const byDist = (p) => (a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y);
    const D = Math.min(...P.map((p) => man(cells.slice().sort(byDist(p))[0])));
    const starts = P.map((p, s) => {
      const c = cells.filter((q) => man(q) === D).sort(byDist(p))[0];
      return { r: c.y - y0, c: c.x - x0, corner: s };
    });
    return { rows, cols, mask: mask.join(''), crown: { r: -y0, c: -x0 }, k, starts };
  }

  function create(n, mode = 'crown', bricks = 0) {
    n = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, n | 0));
    if (!MODES.includes(mode)) mode = 'crown';
    const walls = BRICK_CHOICES.includes(bricks) ? bricks : WALLS[mode][n];
    if (mode === 'cross') {
      const N = n >= 5 ? 11 : 9;
      const M = N - 1;
      const mid = M / 2;
      const lo = 3;
      const hi = M - 3;
      const at = {
        b: (c = mid) => ({ r: M, c, side: 'b', goal: ['row', 0] }),
        l: (r = mid) => ({ r, c: 0, side: 'l', goal: ['col', M] }),
        t: (c = mid) => ({ r: 0, c, side: 't', goal: ['row', M] }),
        r: (r = mid) => ({ r, c: M, side: 'r', goal: ['col', 0] }),
      };
      const pawns = {
        2: () => [at.b(), at.t()],
        3: () => [at.b(), at.l(), at.r()],
        4: () => [at.b(), at.l(), at.t(), at.r()],
        5: () => [at.b(), at.l(), at.t(lo), at.t(hi), at.r()],
        6: () => [at.b(hi), at.b(lo), at.l(), at.t(lo), at.t(hi), at.r()],
      }[n]();
      return { n, mode, rows: N, cols: N, mask: null, k: 4, walls: [], pawns: pawns.map((p) => ({ ...p, walls })) };
    }
    const B = crownBoard(n);
    const goal = ['cell', B.crown.r, B.crown.c];
    return {
      n, mode, rows: B.rows, cols: B.cols, mask: B.mask, k: B.k, walls: [],
      pawns: B.starts.map((p) => ({ r: p.r, c: p.c, corner: p.corner, home: { r: p.r, c: p.c }, goal, walls })),
    };
  }

  function clone(s) {
    return { n: s.n, mode: s.mode, rows: s.rows, cols: s.cols, mask: s.mask, k: s.k, walls: s.walls.slice(), pawns: s.pawns.map((p) => ({ ...p })) };
  }

  const cellOn = (s, r, c) => r >= 0 && r < s.rows && c >= 0 && c < s.cols && (!s.mask || s.mask[r * s.cols + c] === '1');

  function wallSet(s) {
    if (!s._ws || s._wsLen !== s.walls.length) {
      s._ws = new Set(s.walls.map((w) => key(w.o, w.r, w.c)));
      s._wsLen = s.walls.length;
    }
    return s._ws;
  }

  // is the step between two orthogonally adjacent cells blocked by a wall?
  function blocked(ws, r, c, r2, c2) {
    if (r2 === r + 1) return ws.has(key('h', r, c)) || ws.has(key('h', r, c - 1));
    if (r2 === r - 1) return blocked(ws, r2, c2, r, c);
    if (c2 === c + 1) return ws.has(key('v', r, c)) || ws.has(key('v', r - 1, c));
    if (c2 === c - 1) return blocked(ws, r2, c2, r, c);
    return true;
  }

  function atGoal(p, r, c) {
    const g = p.goal;
    if (g[0] === 'cell') return r === g[1] && c === g[2];
    return g[0] === 'row' ? r === g[1] : c === g[1];
  }

  // shortest route to the goal (ignoring pawns); returns list of cells or null
  function path(s, i) {
    const p = s.pawns[i];
    const ws = wallSet(s);
    const C = s.cols;
    const prev = new Int16Array(s.rows * C).fill(-2);
    const start = p.r * C + p.c;
    prev[start] = -1;
    const q = [start];
    for (let h = 0; h < q.length; h++) {
      const cur = q[h];
      const r = (cur / C) | 0;
      const c = cur % C;
      if (atGoal(p, r, c)) {
        const out = [];
        for (let x = cur; x !== -1; x = prev[x]) out.push({ r: (x / C) | 0, c: x % C });
        return out.reverse();
      }
      for (const [dr, dc] of DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (!cellOn(s, nr, nc) || prev[nr * C + nc] !== -2 || blocked(ws, r, c, nr, nc)) continue;
        prev[nr * C + nc] = cur;
        q.push(nr * C + nc);
      }
    }
    return null;
  }

  function dist(s, i) {
    const pth = path(s, i);
    return pth ? pth.length - 1 : Infinity;
  }

  function occupied(s, r, c) {
    return s.pawns.some((p) => p.r === r && p.c === c);
  }

  // legal pawn moves incl. jumping over an adjacent pawn (or sideways if the jump is blocked)
  function pawnMoves(s, i) {
    const p = s.pawns[i];
    const ws = wallSet(s);
    const out = [];
    const add = (r, c) => { if (!out.some((m) => m.r === r && m.c === c)) out.push({ r, c }); };
    for (const [dr, dc] of DIRS) {
      const r1 = p.r + dr;
      const c1 = p.c + dc;
      if (!cellOn(s, r1, c1) || blocked(ws, p.r, p.c, r1, c1)) continue;
      if (!occupied(s, r1, c1)) { add(r1, c1); continue; }
      const r2 = r1 + dr;
      const c2 = c1 + dc;
      if (cellOn(s, r2, c2) && !blocked(ws, r1, c1, r2, c2) && !occupied(s, r2, c2)) { add(r2, c2); continue; }
      for (const [sr, sc] of dr ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]]) {
        const r3 = r1 + sr;
        const c3 = c1 + sc;
        if (cellOn(s, r3, c3) && !blocked(ws, r1, c1, r3, c3) && !occupied(s, r3, c3)) add(r3, c3);
      }
    }
    return out;
  }

  // a wall slot exists only where all four cells around its centre are on the board
  function wallSlotOk(s, r, c) {
    return Number.isInteger(r) && Number.isInteger(c) && cellOn(s, r, c) && cellOn(s, r + 1, c) && cellOn(s, r, c + 1) && cellOn(s, r + 1, c + 1);
  }

  function wallOverlaps(s, ws, o, r, c) {
    if (!wallSlotOk(s, r, c)) return true;
    if (ws.has(key(o, r, c))) return true;
    if (o === 'h') return ws.has(key('h', r, c - 1)) || ws.has(key('h', r, c + 1)) || ws.has(key('v', r, c));
    return ws.has(key('v', r - 1, c)) || ws.has(key('v', r + 1, c)) || ws.has(key('h', r, c));
  }

  // returns null if allowed, otherwise the reason
  function wallError(s, i, o, r, c) {
    if (o !== 'h' && o !== 'v') return 'Bad wall';
    if (s.pawns[i].walls <= 0) return 'You have no walls left';
    if (wallOverlaps(s, wallSet(s), o, r, c)) return 'Walls cannot overlap or cross';
    const t = clone(s);
    t.walls.push({ o, r, c });
    for (let j = 0; j < t.n; j++) if (!path(t, j)) return 'You can’t completely block anyone’s path';
    return null;
  }

  // apply an action, returns error string or null. move = {type:'move',r,c} | {type:'wall',o,r,c}
  function apply(s, i, m) {
    if (m.type === 'move') {
      if (!pawnMoves(s, i).some((x) => x.r === m.r && x.c === m.c)) return 'You can’t move there';
      s.pawns[i].r = m.r;
      s.pawns[i].c = m.c;
      return null;
    }
    if (m.type === 'wall') {
      const err = wallError(s, i, m.o, m.r, m.c);
      if (err) return err;
      s.walls.push({ o: m.o, r: m.r, c: m.c, by: i });
      s.pawns[i].walls--;
      return null;
    }
    return 'Unknown action';
  }

  function winner(s) {
    return s.pawns.findIndex((p) => atGoal(p, p.r, p.c));
  }

  // ------------------------------------------------------------------ computer opponent
  function wallsBlockingStep(s, a, b) {
    if (a.c === b.c) {
      const top = Math.min(a.r, b.r);
      return [{ o: 'h', r: top, c: a.c }, { o: 'h', r: top, c: a.c - 1 }];
    }
    const left = Math.min(a.c, b.c);
    return [{ o: 'v', r: a.r, c: left }, { o: 'v', r: a.r - 1, c: left }];
  }

  // walls that sit on opponents' shortest routes (the only ones worth considering)
  function candidateWalls(s, i) {
    if (s.pawns[i].walls <= 0) return [];
    const seen = new Map();
    for (let j = 0; j < s.n; j++) {
      if (j === i) continue;
      const pth = path(s, j);
      if (!pth) continue;
      for (let k = 0; k < Math.min(pth.length - 1, 7); k++) {
        for (const w of wallsBlockingStep(s, pth[k], pth[k + 1])) seen.set(key(w.o, w.r, w.c), w);
      }
    }
    return [...seen.values()].filter((w) => !wallError(s, i, w.o, w.r, w.c));
  }

  // how good the position is for seat i (bigger = better)
  function evaluate(s, i) {
    const mine = dist(s, i);
    if (mine === 0) return 1000;
    let opp = Infinity;
    for (let j = 0; j < s.n; j++) if (j !== i) opp = Math.min(opp, dist(s, j));
    if (opp === 0) return -1000;
    return opp - mine + 0.35 * s.pawns[i].walls - (s.pawns[i].walls === 0 ? 0.6 : 0);
  }

  function actions(s, i, wallLimit) {
    const moves = pawnMoves(s, i).map((m) => ({ type: 'move', r: m.r, c: m.c }));
    let walls = candidateWalls(s, i).map((w) => ({ type: 'wall', ...w }));
    if (wallLimit != null && walls.length > wallLimit) {
      walls = walls
        .map((w) => { const t = clone(s); apply(t, i, w); return { w, v: evaluate(t, i) }; })
        .sort((a, b) => b.v - a.v)
        .slice(0, wallLimit)
        .map((x) => x.w);
    }
    return moves.concat(walls);
  }

  function bestOnePly(s, i, wallLimit, noise = 0) {
    let best = null;
    let bestV = -Infinity;
    for (const a of actions(s, i, wallLimit)) {
      const t = clone(s);
      if (apply(t, i, a)) continue;
      const v = evaluate(t, i) + (a.type === 'move' ? 0.05 : 0) + (noise ? (Math.random() - 0.5) * noise : 0);
      if (v > bestV) { bestV = v; best = a; }
    }
    return best;
  }

  // level: 1 = easy, 2 = medium, 3 = hard
  function aiMove(s, i, level) {
    const moves = pawnMoves(s, i);
    const pth = path(s, i);
    const step = pth && pth[1] && moves.find((m) => m.r === pth[1].r && m.c === pth[1].c);
    if (step && atGoal(s.pawns[i], step.r, step.c)) return { type: 'move', r: step.r, c: step.c }; // always take a winning step
    if (level <= 1) {
      const roll = Math.random();
      if (roll < 0.12) {
        const walls = candidateWalls(s, i);
        if (walls.length) return { type: 'wall', ...walls[Math.floor(Math.random() * walls.length)] };
      }
      if (roll < 0.3 || !step) { const m = moves[Math.floor(Math.random() * moves.length)]; return { type: 'move', r: m.r, c: m.c }; }
      return { type: 'move', r: step.r, c: step.c };
    }
    if (level === 2) return bestOnePly(s, i, null, 0.8) || { type: 'move', ...moves[0] };

    // hard: 3-ply search — my move, the next player's strongest replies, then my best follow-up
    let best = null;
    let bestV = -Infinity;
    const next = (i + 1) % s.n;
    const deep = s.n === 2;
    const myDist = dist(s, i);
    for (const a of actions(s, i, 10)) {
      const t = clone(s);
      if (apply(t, i, a)) continue;
      if (winner(t) === i) return a;
      let worst = Infinity;
      for (const r of topActions(t, next, deep ? 4 : 1, 8)) {
        const u = clone(t);
        apply(u, next, r);
        if (winner(u) === next) { worst = -1000; break; }
        if (deep) { const f = bestOnePly(u, i, 6); if (f) apply(u, i, f); }
        worst = Math.min(worst, evaluate(u, i));
      }
      if (worst === Infinity) worst = evaluate(t, i);
      const progress = a.type === 'move' && dist(t, i) < myDist ? 0.3 : 0;
      const v = worst + progress + (a.type === 'move' ? 0.05 : 0) + Math.random() * 0.12;
      if (v > bestV) { bestV = v; best = a; }
    }
    return best || { type: 'move', ...moves[0] };
  }

  // the k most promising actions for seat i (by one-ply evaluation)
  function topActions(s, i, k, wallLimit) {
    const scored = [];
    for (const a of actions(s, i, wallLimit)) {
      const t = clone(s);
      if (apply(t, i, a)) continue;
      scored.push({ a, v: evaluate(t, i) + (a.type === 'move' ? 0.05 : 0) });
    }
    return scored.sort((x, y) => y.v - x.v).slice(0, k).map((x) => x.a);
  }

  // fallback used when a player's turn timer runs out
  function autoStep(s, i) {
    const moves = pawnMoves(s, i);
    let best = moves[0];
    let bestD = Infinity;
    for (const m of moves) {
      const t = clone(s);
      t.pawns[i].r = m.r;
      t.pawns[i].c = m.c;
      const d = dist(t, i);
      if (d < bestD) { bestD = d; best = m; }
    }
    return { type: 'move', r: best.r, c: best.c };
  }

  return { MIN_PLAYERS, MAX_PLAYERS, MODES, WALLS, BRICK_CHOICES, cornersFor, polyCorners, cellOn, wallSlotOk, create, clone, path, dist, pawnMoves, wallError, apply, winner, aiMove, autoStep, candidateWalls };
});
