'use strict';
// The 3D board-game pieces. The pictures are made by tools/build-icons.js: one column per direction or
// moment, one row per frame, and for pieces in a player's colour the same rows again as a mask.
const Pieces = (() => {
  const PX = 96;
  const KINDS = { // turns: how many directions; frames: how many moments; emoji: shown if the picture can't be loaded
    army: { turns: 24, frames: 2, paint: true, emoji: '⚔️' }, navy: { turns: 24, frames: 2, paint: true, emoji: '🚢' }, air: { turns: 24, frames: 2, paint: true, emoji: '✈️' },
    icbm: { turns: 24, frames: 2, emoji: '🚀' }, zombies: { turns: 24, frames: 2, still: 20, emoji: '🧟' }, aliens: { turns: 24, frames: 2, emoji: '🛸' }, capital: { turns: 1, frames: 8, paint: true, emoji: '★' },
    virus: { turns: 1, frames: 16, emoji: '🦠' }, bacteria: { turns: 1, frames: 16, emoji: '🦠' }, parasite: { turns: 1, frames: 16, emoji: '🪱' },
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const [name, kind] of Object.entries(KINDS)) {
    const img = new Image();
    img.onload = () => { kind.img = img; };
    img.src = `icons/${name}.png`;
  }

  // ---------- one picture from a sheet, in a player's colour ----------
  const painted = new Map(); // most recently used last
  const mix = canvas(PX, PX).getContext('2d');
  function paint(g, name, color, turn, frame) { // draws it onto g
    const kind = KINDS[name], [x, y] = kind.turns > 1 ? [turn * PX, frame * PX] : [frame % 8 * PX, Math.floor(frame / 8) * PX];
    if (!kind.paint) return g.drawImage(kind.img, x, y, PX, PX, 0, 0, PX, PX);
    const key = `${name}${color}${turn},${frame}`;
    let done = painted.get(key);
    if (done) painted.delete(key);
    else {
      mix.globalCompositeOperation = 'copy';
      mix.drawImage(kind.img, x, y, PX, PX, 0, 0, PX, PX);
      mix.globalCompositeOperation = 'multiply';
      mix.fillStyle = color;
      mix.fillRect(0, 0, PX, PX);
      mix.globalCompositeOperation = 'destination-in';
      mix.drawImage(kind.img, x, y + kind.img.height / 2, PX, PX, 0, 0, PX, PX);
      done = canvas(PX, PX);
      const d = done.getContext('2d');
      d.drawImage(kind.img, x, y, PX, PX, 0, 0, PX, PX);
      d.drawImage(mix.canvas, 0, 0);
      if (painted.size >= 400) painted.delete(painted.keys().next().value); // keeps memory in check
    }
    painted.set(key, done);
    g.drawImage(done, 0, 0);
  }
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // ---------- pieces on the map ----------
  const live = new Set(), visible = new Set();
  const watcher = new IntersectionObserver((list) => list.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target))));
  let beat = 0, resting = false, busy = false;
  function draw(el) {
    const kind = KINDS[el.kind];
    if (!kind.img) return;
    if (!el.g) { // the picture has arrived: replace the emoji
      const c = canvas(PX, PX);
      el.g = c.getContext('2d');
      el.replaceChildren(c);
    }
    const state = `${el.turn},${el.frame}`;
    if (state === el.drawn) return;
    el.drawn = state;
    el.g.clearRect(0, 0, PX, PX);
    paint(el.g, el.kind, el.color, el.turn, el.frame);
  }
  function create(name, color, size) {
    const el = document.createElement('span');
    Object.assign(el, { kind: name, color, turn: 0, frame: 0, start: Math.floor(Math.random() * 16) }); // so they don't all move in step
    el.className = 'piece';
    el.dataset.kind = name;
    el.textContent = KINDS[name].emoji;
    el.style.setProperty('--s', `${size}px`);
    el.style.color = color || '';
    el.face = (angle) => { const n = KINDS[name].turns; el.turn = ((Math.round(angle / (2 * Math.PI) * n) % n) + n) % n; };
    live.add(el);
    watcher.observe(el);
    draw(el);
    return el;
  }
  setInterval(() => {
    beat++;
    for (const el of live) if (!el.isConnected && (el.missed = (el.missed || 0) + 1) > 5) { live.delete(el); visible.delete(el); watcher.unobserve(el); }
    if (resting) return;
    // A crowded map: pieces still turn and travel but don't wobble, and most outbreaks show only their glow.
    if (busy !== visible.size > (busy ? 32 : 40)) { busy = !busy; document.body.classList.toggle('busy', busy); }
    for (const el of visible) {
      const still = calm || (busy && el.kind !== 'icbm');
      if (!still) el.frame = Math.floor((beat + el.start) / (KINDS[el.kind].turns > 1 ? 2 : 1)) % KINDS[el.kind].frames;
      draw(el);
    }
  }, 100);

  // ---------- a still picture for panels and warnings, as HTML ----------
  const stills = new Map();
  function image(name, color = null) {
    const kind = KINDS[name], key = name + color;
    if (!stills.has(key) && kind.img) {
      const c = canvas(PX, PX);
      paint(c.getContext('2d'), name, color, kind.still ?? (kind.turns > 1 ? 3 : 0), 0);
      stills.set(key, c.toDataURL());
    }
    const url = stills.get(key);
    return url ? `<img class="pic" src="${url}" alt="">` : kind.emoji;
  }
  return { create, image, rest: (on) => { resting = on; }, stats: () => ({ live: live.size, visible: visible.size }) };
})();
