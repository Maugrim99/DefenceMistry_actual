/* Barricade client — flat SVG board (square, or a triangle/pentagon/hexagon cut from squares), move highlights, wall previews. */
(() => {
  'use strict';
  const UI = window.UI;
  const { h } = UI;
  const L = window.MazeLogic;
  const U = 70; // one square in board units
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs = {}) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const pts = (list) => list.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  // ---------- board geometry: a flat grid of squares; vertex (row line, column line) ----------
  function makeGeo(b) {
    const C = b.cols;
    const V = (bb, a) => ({ x: a * U, y: bb * U });
    const on = (r, c) => L.cellOn(b, r, c);
    const crown = b.mode === 'crown' ? { r: b.pawns[0].goal[1], c: b.pawns[0].goal[2] } : null;
    const center = crown ? { x: (crown.c + 0.5) * U, y: (crown.r + 0.5) * U } : { x: (C * U) / 2, y: (b.rows * U) / 2 };
    const cellPoly = (r, c) => [V(r, c), V(r, c + 1), V(r + 1, c + 1), V(r + 1, c)];
    const centroid = (r, c) => ({ x: (c + 0.5) * U, y: (r + 0.5) * U });
    const wallPts = (w) =>
      w.o === 'h'
        ? [V(w.r + 1, w.c), V(w.r + 1, w.c + 1), V(w.r + 1, w.c + 2)]
        : [V(w.r, w.c + 1), V(w.r + 1, w.c + 1), V(w.r + 2, w.c + 1)];
    const cells = [];
    for (let r = 0; r < b.rows; r++) for (let c = 0; c < C; c++) if (on(r, c)) cells.push({ r, c });
    // groove segments between two existing cells, tagged 'h' (between rows) or 'v' (between columns)
    const edges = [];
    for (const { r, c } of cells) {
      if (on(r + 1, c)) edges.push({ t: 'h', bb: r + 1, a: c, p: V(r + 1, c), q: V(r + 1, c + 1) });
      if (on(r, c + 1)) edges.push({ t: 'v', bb: r, a: c + 1, p: V(r, c + 1), q: V(r + 1, c + 1) });
    }
    // a wall is centred on a grid vertex (B, A) → wall (r, c) = (B - 1, A - 1)
    const centerOk = (o, B, A) => L.wallSlotOk(b, B - 1, A - 1);
    // turn the board so your own corner/side is at the bottom (only by turns that keep the squares upright)
    const angleFor = (seatIdx) => {
      const p = b.pawns[seatIdx];
      if (b.mode === 'cross') return { b: 0, l: -90, t: 180, r: 90 }[p.side] || 0;
      if (b.k === 4) return -90 * p.corner;
      if (b.k === 6) return p.r < crown.r ? 180 : 0;
      return 0;
    };
    const pad = 36;
    return {
      V, center, crown, cells, cellPoly, centroid, wallPts, edges, centerOk, angleFor, norm: (a) => a,
      viewBox: `${-pad} ${-pad} ${C * U + 2 * pad} ${b.rows * U + 2 * pad}`,
      sig: `${b.mode}:${b.rows}x${b.cols}:${b.k}:${b.mask || ''}`,
    };
  }

  function segDist(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  window.GameClients.maze = (ctx) => {
    let rs = null;
    let st = {};
    let overlayKey = '';
    let lobby = null;
    let flip = false;
    let pending = null; // touch: first tap previews a wall
    let lastPointer = null;
    let angle = 0;
    let geo = null;

    // ---------- DOM ----------
    const svg = sv('svg', { class: 'mz-board' });
    const board = sv('g');
    const bgL = sv('g');
    const goalsL = sv('g');
    const cellsL = sv('g');
    const crownL = sv('g');
    const markL = sv('g');
    const wallsL = sv('g');
    const ghost = sv('polyline', { class: 'mz-ghost', visibility: 'hidden' });
    const pawnsL = sv('g');
    board.append(bgL, goalsL, cellsL, crownL, markL, wallsL, pawnsL, ghost);
    svg.append(board);
    const hintEl = h('div', { class: 'mz-hint' });
    const timerEl = h('div', { class: 'dd-timer' });
    const resignBtn = h('button', { class: 'btn ghost small-btn', onclick: () => confirm('Resign this game?') && ctx.action({ type: 'resign' }) }, '🏳️ Resign');
    const bottom = h('div', { class: 'card mz-bottom' }, hintEl, timerEl, resignBtn);
    const overlay = h('div', { class: 'dd-overlay hidden' });
    const stage = h('div', { class: 'mz-stage' }, svg, overlay);
    ctx.root.append(h('div', { class: 'mz' }, stage, bottom));

    function buildBoard() {
      const g = makeGeo(st.board);
      if (geo && geo.sig === g.sig) return;
      geo = g;
      svg.setAttribute('viewBox', geo.viewBox);
      // the board's outline is the union of its squares, drawn with a thick rounded border
      bgL.replaceChildren(...geo.cells.map(({ r, c }) => sv('rect', { x: c * U, y: r * U, width: U, height: U, class: 'mz-bg' })));
      cellsL.replaceChildren(...geo.cells.map(({ r, c }) => {
        const isCrown = geo.crown && geo.crown.r === r && geo.crown.c === c;
        return sv('rect', { x: c * U + 5, y: r * U + 5, width: U - 10, height: U - 10, rx: 9, class: isCrown ? 'mz-crown-cell' : 'mz-cell' });
      }));
    }

    // ---------- helpers ----------
    const playing = () => st.phase === 'playing';
    const canAct = () => playing() && st.myTurn;
    const myWalls = () => (st.board ? st.board.pawns[st.turn].walls : 0);
    const isLegal = (r, c) => st.legal.some((m) => m.r === r && m.c === c);

    function toBoard(e) {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      return pt.matrixTransform(board.getScreenCTM().inverse());
    }

    // what is the pointer aiming at: a legal square (or the crown), or a wall slot?
    function target(p) {
      const B = st.board;
      const cr = Math.floor(p.y / U);
      const cc = Math.floor(p.x / U);
      const cell = L.cellOn(B, cr, cc) ? { r: cr, c: cc } : null;
      if (cell && isLegal(cell.r, cell.c)) return { kind: 'cell', ...cell };
      let best = null;
      let bestD = 22;
      for (const e of geo.edges) {
        const d = segDist(p, e.p, e.q);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (!best) return cell ? { kind: 'cell', ...cell } : null;
      let o = best.t;
      // the two vertices at the ends of this groove segment are the possible wall centres
      const ends = best.t === 'h' ? [[best.bb, best.a, best.p], [best.bb, best.a + 1, best.q]] : [[best.bb, best.a, best.p], [best.bb + 1, best.a, best.q]];
      ends.sort((x, y) => Math.hypot(p.x - x[2].x, p.y - x[2].y) - Math.hypot(p.x - y[2].x, p.y - y[2].y));
      if (flip) o = o === 'h' ? 'v' : 'h';
      const end = ends.find(([Bv, Av]) => geo.centerOk(o, Bv, Av));
      if (!end) return null;
      return { kind: 'wall', o, r: end[0] - 1, c: geo.norm(end[1] - 1) };
    }

    const wallCheck = (w) => L.wallError(L.clone(st.board), st.turn, w.o, w.r, w.c);

    function showGhost(w) {
      if (!w) { ghost.setAttribute('visibility', 'hidden'); return null; }
      ghost.setAttribute('points', pts(geo.wallPts(w)));
      const err = wallCheck(w);
      ghost.setAttribute('class', 'mz-ghost ' + (err ? 'bad' : 'good'));
      ghost.style.stroke = err ? '' : st.seats[st.turn].color;
      ghost.setAttribute('visibility', 'visible');
      return err;
    }

    svg.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      lastPointer = e;
      if (!canAct() || !geo) return showGhost(null);
      const t = target(toBoard(e));
      svg.style.cursor = t && t.kind === 'cell' && isLegal(t.r, t.c) ? 'pointer' : t && t.kind === 'wall' ? 'copy' : 'default';
      showGhost(t && t.kind === 'wall' && myWalls() > 0 ? t : null);
    });
    svg.addEventListener('pointerleave', () => showGhost(null));
    svg.addEventListener('click', (e) => {
      if (!canAct() || !geo) return;
      const t = target(toBoard(e));
      if (!t) return;
      if (t.kind === 'cell') {
        if (isLegal(t.r, t.c)) { pending = null; showGhost(null); ctx.action({ type: 'move', r: t.r, c: t.c }); }
        return;
      }
      if (myWalls() <= 0) return ctx.toast('No bricks left — move your pawn.', 'warn');
      const touch = e.pointerType === 'touch' || (window.PointerEvent && UI.isTouch());
      const k = `${t.o}${t.r},${t.c}`;
      if (touch && pending !== k) { pending = k; const err = showGhost(t); if (err) ctx.toast(err, 'warn'); else ctx.toast('Tap again to place the wall', 'ok'); return; }
      const err = wallCheck(t);
      if (err) return ctx.toast(err, 'warn');
      pending = null;
      showGhost(null);
      ctx.action({ type: 'wall', o: t.o, r: t.r, c: t.c });
    });
    function onKey(e) {
      if (UI.isTyping() || !canAct()) return;
      if (e.key === 'r' || e.key === 'R') {
        flip = !flip;
        if (lastPointer) svg.dispatchEvent(new PointerEvent('pointermove', { clientX: lastPointer.clientX, clientY: lastPointer.clientY }));
      }
    }
    document.addEventListener('keydown', onKey);

    // ---------- rendering ----------
    function renderBoard() {
      buildBoard();
      const B = st.board;
      const n = st.seats.length;
      const mine = st.mySeats.length === 1 ? st.mySeats[0] : -1; // turn the board for online players, not for pass & play
      angle = mine >= 0 ? geo.angleFor(mine) : 0;
      board.setAttribute('transform', `rotate(${angle} ${geo.center.x} ${geo.center.y})`);

      // goals: the crown (crown board) or coloured strips along the target edges (square board)
      goalsL.replaceChildren();
      crownL.replaceChildren();
      if (geo.crown) {
        // tint each player's starting square in their colour
        for (const [i, p] of B.pawns.entries()) {
          if (p.home) crownL.append(sv('rect', { x: p.home.c * U + 5, y: p.home.r * U + 5, width: U - 10, height: U - 10, rx: 9, class: 'mz-home', fill: st.seats[i].color }));
        }
        const t = sv('text', { x: geo.center.x, y: geo.center.y, 'text-anchor': 'middle', dy: '0.35em', class: 'mz-crown-t', transform: `rotate(${-angle} ${geo.center.x} ${geo.center.y})` });
        t.textContent = '👑';
        crownL.append(t);
      } else {
        const used = {};
        const S = B.cols * U;
        for (const [i, p] of B.pawns.entries()) {
          const [t, v] = p.goal;
          const k = p.goal.join();
          const idx = (used[k] = (used[k] || 0) + 1) - 1;
          const off = 16 + idx * 9;
          const line = t === 'row'
            ? (v === 0 ? [{ x: 0, y: -off }, { x: S, y: -off }] : [{ x: 0, y: S + off }, { x: S, y: S + off }])
            : (v === 0 ? [{ x: -off, y: 0 }, { x: -off, y: S }] : [{ x: S + off, y: 0 }, { x: S + off, y: S }]);
          goalsL.append(sv('polyline', { points: pts(line), class: 'mz-goal', stroke: st.seats[i].color }));
        }
      }

      const lm = st.lastMove;
      wallsL.replaceChildren(...B.walls.map((w) => {
        const isLast = lm && lm.type === 'wall' && lm.o === w.o && lm.r === w.r && lm.c === w.c;
        const col = st.seats[w.by] ? st.seats[w.by].color : '#fbbf24';
        return sv('polyline', { points: pts(geo.wallPts(w)), class: 'mz-wall' + (isLast ? ' last' : ''), stroke: col });
      }));

      markL.replaceChildren();
      if (lm && lm.type === 'move') { const f = geo.centroid(lm.from.r, lm.from.c); markL.append(sv('circle', { cx: f.x, cy: f.y, r: 9, class: 'mz-trail', fill: st.seats[lm.seat].color })); }
      if (canAct()) {
        const col = st.seats[st.turn].color;
        for (const m of st.legal) {
          markL.append(sv('rect', { x: m.c * U + 5, y: m.r * U + 5, width: U - 10, height: U - 10, rx: 9, class: 'mz-legal', stroke: col }));
        }
      }

      // pawns: keep the elements so moves animate
      while (pawnsL.children.length > n) pawnsL.lastChild.remove();
      st.seats.forEach((s, i) => {
        let g = pawnsL.children[i];
        if (!g) {
          g = sv('g', { class: 'mz-pawn' });
          const inner = sv('g');
          inner.append(sv('circle', { r: 21, class: 'mz-pawn-c' }), sv('text', { 'text-anchor': 'middle', dy: '0.36em', class: 'mz-pawn-t' }));
          g.append(inner);
          pawnsL.append(g);
        }
        const inner = g.firstChild;
        inner.firstChild.setAttribute('fill', s.color);
        inner.lastChild.textContent = st.mySeats.length === 1 && st.mySeats[0] === i ? '★' : '';
        inner.setAttribute('transform', `rotate(${-angle})`);
        g.classList.toggle('active', playing() && st.turn === i);
        const pos = geo.centroid(B.pawns[i].r, B.pawns[i].c);
        g.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
      });
      if (!canAct()) showGhost(null);
    }

    function renderHint() {
      const cur = st.seats[st.turn];
      if (st.phase === 'gameover') { hintEl.textContent = ''; resignBtn.classList.add('hidden'); return; }
      if (canAct()) {
        const left = myWalls();
        const who = st.mySeats.length > 1 ? `${cur.name}'s turn — ` : 'Your turn — ';
        hintEl.replaceChildren(h('b', { style: `color:${cur.color}` }, who),
          left > 0
            ? `click a glowing square to move, or click between squares to place a wall (${left} brick${left === 1 ? '' : 's'} left).`
            : 'click a glowing square to move (no bricks left).');
      } else {
        hintEl.replaceChildren('⏳ ', h('b', { style: `color:${cur.color}` }, cur.name), ' is playing…');
      }
      resignBtn.classList.toggle('hidden', !(playing() && st.mySeats.length));
    }

    const timerInt = setInterval(() => {
      if (!playing() || !st.turnEndsAt) { timerEl.textContent = ''; return; }
      const secs = Math.max(0, Math.ceil((st.turnEndsAt - ctx.serverNow()) / 1000));
      timerEl.textContent = `⏱ ${secs}`;
      timerEl.classList.toggle('urgent', secs <= 10 && st.myTurn);
    }, 250);

    // ---------- overlays ----------
    function buildGameOver() {
      const w = st.seats[st.winner];
      const host = ctx.isHost();
      const iWon = st.mySeats.length === 1 && st.mySeats[0] === st.winner;
      const goal = st.board.mode === 'crown' ? 'reached the 👑 crown' : 'crossed the board';
      return h('div', { class: 'panel center' },
        h('div', { class: 'big-emoji' }, iWon ? '🏆' : '👑'),
        h('h2', { style: `color:${w.color}` }, iWon ? 'You win!' : `${w.name} wins!`),
        h('p', { class: 'muted' }, `${iWon ? 'You' : w.name} ${goal} first.`),
        h('div', { class: 'row center', style: 'margin-top:16px' },
          host ? h('button', { class: 'btn primary big', onclick: () => ctx.start() }, '🔁 Rematch') : h('p', { class: 'waiting' }, 'Waiting for the host'),
          host ? h('button', { class: 'btn ghost', onclick: () => ctx.action({ type: 'lobby' }) }, '⚙️ Change settings') : null,
          h('button', { class: 'btn ghost', onclick: () => overlay.classList.add('hidden') }, '👀 View board')));
    }

    function renderOverlay() {
      let key = '';
      if (st.phase === 'lobby') key = 'lobby:' + ctx.isHost();
      else if (st.phase === 'gameover') key = 'over:' + st.winner + ctx.isHost() + st.board.walls.length;
      if (key !== overlayKey) {
        overlayKey = key;
        lobby = null;
        let content = null;
        if (st.phase === 'lobby') {
          lobby = UI.lobbyPanel(ctx, {
            title: '🧱 Barricade',
            intro: 'Race your pawn to the 👑 crown and block your rivals with walls — but never trap anyone completely. Everyone plays anonymously. Empty seats are played by the computer.',
            minPlayers: 1,
            fields: [
              { name: 'mode', label: 'Goal', options: [['crown', '👑 Reach the crown'], ['cross', '↕ Cross the board']] },
              { name: 'players', label: 'Players', options: [[2, '2 players'], [3, '3 players'], [4, '4 players'], [5, '5 players'], [6, '6 players']] },
              { name: 'bricks', label: 'Bricks (barricades) each', options: [[0, '🧱 Automatic'], ...L.BRICK_CHOICES.map((b) => [b, `🧱 ${b} bricks`])] },
              { name: 'level', label: 'Computer level', options: [[1, '😊 Easy'], [2, '🙂 Medium'], [3, '😈 Hard']] },
              { name: 'timer', label: 'Turn timer', options: [[0, 'No timer'], [30, '30 sec'], [60, '60 sec'], [90, '90 sec'], [120, '2 min']] },
              { name: 'local', label: 'Local game — everyone plays on this one device (pass & play)', type: 'check' },
            ],
            extraNote: (r, n) => {
              const s = r.state.settings;
              const shape = (s.mode === 'crown' ? ` · ${{ 3: 'triangle', 4: 'square', 5: 'pentagon', 6: 'hexagon' }[L.cornersFor(s.players)]} board` : '') +
                ` · ${s.bricks || L.WALLS[s.mode][s.players]} bricks each${s.bricks ? '' : ' (automatic)'}`;
              if (s.local) return `Local game: ${s.players} players take turns on the host’s device${shape}.`;
              const bots = Math.max(0, s.players - n);
              const watching = Math.max(0, n - s.players);
              return `${Math.min(n, s.players)} player${Math.min(n, s.players) > 1 ? 's' : ''}${bots ? ` + ${bots} computer` : ''}${watching ? ` · ${watching} watching` : ''}${shape}`;
            },
          });
          content = lobby.el;
        } else if (st.phase === 'gameover') content = buildGameOver();
        overlay.replaceChildren(...(content ? [content] : []));
        overlay.classList.toggle('hidden', !content);
      }
      if (lobby) lobby.fill(rs);
    }

    return {
      update(roomState) {
        const prev = st;
        rs = roomState;
        st = rs.state || {};
        if (st.myTurn && !(prev.myTurn && prev.turn === st.turn)) ctx.sound('turn');
        if (st.phase === 'gameover' && prev.phase === 'playing') ctx.sound(st.mySeats.includes(st.winner) ? 'correct' : 'end');
        pending = null;
        const has = !!(st.board && st.seats && st.seats.length);
        svg.classList.toggle('hidden', !has);
        bottom.classList.toggle('hidden', !has);
        if (has) { renderBoard(); renderHint(); }
        ctx.setChatPlaceholder('Say something…');
        renderOverlay();
      },
      event() {},
      destroy() {
        clearInterval(timerInt);
        document.removeEventListener('keydown', onKey);
        ctx.root.replaceChildren();
      },
    };
  };
})();
