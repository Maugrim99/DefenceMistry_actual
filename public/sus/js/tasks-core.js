// The modal that hosts every mini-game.
const MINIGAMES = {};

const TaskUI = (() => {
  const overlay = () => document.getElementById('task-overlay');
  let cleanup = null;
  let current = null;
  let finishing = false;

  // wide: a bigger window, for screens that need the room (the security cameras).
  function open({ title, kind, onComplete, onClose, ctx, doneClip, wide }) {
    if (current) close(true);
    const ov = overlay();
    const body = ov.querySelector('.task-body');
    ov.querySelector('.task-title').textContent = title;
    body.innerHTML = '';
    ov.querySelector('.task-window').classList.remove('done');
    ov.querySelector('.task-window').classList.toggle('wide', !!wide);
    current = { kind, onComplete, onClose };
    finishing = false;
    const api = {
      complete() {
        if (finishing || !current) return;
        finishing = true;
        if (doneClip) Sound.playClip(doneClip, 'taskDone');
        else Sound.play('taskDone');
        ov.querySelector('.task-window').classList.add('done');
        const cb = current.onComplete;
        setTimeout(() => {
          if (current && current.onComplete === cb) {
            close(false);
            if (cb) cb();
          }
        }, 650);
      },
      ctx: ctx || {},
    };
    ov.classList.remove('hidden');
    requestAnimationFrame(() => ov.classList.add('show'));
    const fn = MINIGAMES[kind];
    cleanup = fn ? fn(body, api) : null;
  }

  function close(cancelled = true) {
    if (!current) return;
    const ov = overlay();
    ov.classList.remove('show');
    ov.classList.add('hidden');
    if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } }
    cleanup = null;
    const cb = current.onClose;
    current = null;
    if (cancelled && cb) cb();
  }

  return {
    open, close,
    isOpen: () => !!current,
    kind: () => (current ? current.kind : null),
  };
})();

// ---- helpers shared by mini-games ----
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

function makeCanvas(parent, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.width = w * dpr; cv.height = h * dpr;
  cv.className = 'task-canvas';
  cv.style.aspectRatio = `${w} / ${h}`;
  cv.style.maxWidth = w + 'px';
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  cv.logicalW = w; cv.logicalH = h;
  parent.appendChild(cv);
  return { cv, g };
}

function canvasPoint(cv, e) {
  const r = cv.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * cv.logicalW, y: ((e.clientY - r.top) / r.height) * cv.logicalH };
}

// Runs a draw/update loop until cleanup is called.
function animLoop(fn) {
  let alive = true, last = performance.now();
  const step = (t) => {
    if (!alive) return;
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    fn(dt, t / 1000);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return () => { alive = false; };
}
