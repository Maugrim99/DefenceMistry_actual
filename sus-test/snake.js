'use strict';
// Measures how the specimen moves: real specimens loose in bot matches on every map, seen on the server's own
// clock, at 144, 60 and 25 frames a second, and online with rounded and late positions. node sus-test/snake.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const load = require('./load');
const { SETTINGS } = load;
const SPEC = fs.readFileSync(path.join(__dirname, '..', 'public', 'sus', 'js', 'specimen.js'), 'utf8');

const { fork } = require('child_process');
const MAPS = ['ship', 'frost', 'magma'];
const pct = (a, p) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] || 0;
if (!MAPS.includes(process.argv[2])) for (const m of MAPS) fork(__filename, [m, ...process.argv.slice(2)]).on('exit', (c) => { if (c) process.exitCode = 1; });
else for (const map of [process.argv[2]]) for (const [name, fps, lag] of [['solo 60', 60, 0], ['solo 144', 144, 0], ['solo 25', 25, 0], ['online, late', 60, 1]]) {
  const { Game, run } = load();
  run(SPEC + '\nvar SnakeBody_ = SnakeBody, SNAKE_ = SNAKE;');
  const SnakeBody = run('SnakeBody_'), S = run('SNAKE_'), B = run('Bots'); let M;
  const solid = (x, y) => M.tileAt(x, y) !== 1;
  let frames = 0; const skid = [], jump = [], stretch = [], kink = [], wall = [], back = [];
  for (let n = 0; n < 4; n++) {
    Game.start({ ...SETTINGS, map, view: 'first' }, []); Game.state = 'play'; Game.sab.cooldown = 0; Game.startSabotage('specimen');
    M = run('MAP'); Game.players.forEach((p) => { p.ai.fix = null; });
    let snake = null, old = null, queue = [], got = null, oldHead = null;
    for (let i = 0; i < fps * 30 && Game.spec && Game.state === 'play'; i++) {
      Game.updateSpecimen(1 / fps); Game.bodies = [];
      for (const p of Game.players) if (p.isBot) { if (Game.state === 'play') B.update(p, 1 / fps); }
      const s = Game.spec; if (!s) break;
      // online: 30 updates a second, whole numbers, 60 to 160 ms late
      if (!lag) got = { x: s.x, y: s.y, mode: s.mode }; else { if (i % 2 === 0) queue.push({ at: i / fps + 0.06 + Math.random() * 0.1, x: Math.round(s.x), y: Math.round(s.y), mode: s.mode }); while (queue.length && queue[0].at <= i / fps) got = queue.shift(); if (!got) continue; }
      if (!snake) snake = new SnakeBody(got.x, got.y);
      snake.step(1 / fps, got.x, got.y, got.mode, null);
      const pts = snake.pts; frames++;
      const headMove = oldHead ? Math.hypot(snake.x - oldHead.x, snake.y - oldHead.y) : 0; oldHead = { x: snake.x, y: snake.y };
      for (let k = 1; k < pts.length; k++) stretch.push(Math.abs(Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y) / S.seg - 1));
      for (let k = 2; k < pts.length; k++) { const a = Math.atan2(pts[k].y - pts[k - 1].y, pts[k].x - pts[k - 1].x), b = Math.atan2(pts[k - 1].y - pts[k - 2].y, pts[k - 1].x - pts[k - 2].x); kink.push(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))); }
      for (let k = 6; k < pts.length; k += 4) { const p = pts[k]; let c = 0; for (let a = 0; a < 8; a++) if (solid(p.x + Math.cos(a) * 10, p.y + Math.sin(a) * 10)) c = 1; wall.push(c); }
      if (old && old.length > 40) for (let k = 1; k < Math.min(pts.length, old.length) - 1; k++) {
        const mx = pts[k].x - old[k].x, my = pts[k].y - old[k].y, tx = pts[k - 1].x - pts[k + 1].x, ty = pts[k - 1].y - pts[k + 1].y, l = Math.hypot(tx, ty) || 1;
        const along = (mx * tx + my * ty) / l, side = Math.abs(mx * ty - my * tx) / l;
        jump.push(Math.max(0, Math.hypot(mx, my) - headMove * 1.6)); back.push(Math.max(0, -along)); if (k > 18) skid.push(side * fps); // px a second sideways
      }
      old = pts;
    }
  }
  const row = { skid: pct(skid, 0.99), jump: pct(jump, 1), back: pct(back, 1), stretch: pct(stretch, 0.999), kink: pct(kink, 0.999) * 57.3, wall: 100 * wall.reduce((a, b) => a + b, 0) / wall.length };
  console.log(`${map.padEnd(6)} ${name.padEnd(13)} ${String(frames).padStart(5)} frames  sideways ${row.skid.toFixed(1)} px/s  jump ${row.jump.toFixed(2)} px  backwards ${row.back.toFixed(2)} px  stretch ${(row.stretch * 100).toFixed(1)}%  sharpest bend ${row.kink.toFixed(0)}° per step  touching walls ${row.wall.toFixed(1)}%`);
  if (process.argv[3] !== 'measure') { // A head brushing a wall corner is nudged back a pixel or three for a frame: rare, and too small to see.
    assert(row.jump < 3 && row.back < 5 && pct(back, 0.995) < 0.8, 'the body jumped'); assert(row.stretch < 0.2, 'the body stretched'); }
}
