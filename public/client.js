'use strict';
const $ = id => document.getElementById(id);
const canvas = $('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const W = canvas.width, H = canvas.height;

let mode = 'draw', questions = [], suggestions = [], names = [], editing = null;
let ws, state = null, ops = [], urls = [], deadline = 0, overlayKey = '';
let tool = 'pen', color = '#000000', size = 6;

const store = {
  get: (s, k) => { try { return s.getItem(k); } catch { return null; } },
  set: (s, k, v) => { try { s.setItem(k, v); } catch {} },
};
// Identifies this tab so a refresh keeps your score.
let token = store.get(sessionStorage, 'token');
if (!token) {
  token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  store.set(sessionStorage, 'token', token);
}

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function button(text, onclick, cls) { const b = el('button', text, cls); b.onclick = onclick; return b; }
function send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function status(text) { $('status').textContent = text || ''; $('status').hidden = !text; }

// ---------- Fun ----------
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const animate = (node, frames, options) => { if (!calm) node.animate(frames, options); };
const POP = [{ opacity: 0, transform: 'scale(.6)' }, { transform: 'scale(1.05)', offset: 0.7 }, { opacity: 1, transform: 'none' }];
const BRIGHT = ['#ffd02e', '#5fdc92', '#ff8a8e', '#5fd0f7', '#ffb14a', '#f59ad0', '#b9a5ff', '#a8e05f'];
function setTheme(name) { document.body.dataset.theme = name; }
const answerClass = a => ({ Yes: 'a-yes', No: 'a-no', 'Sort of': 'a-sort', Probably: 'a-sort' })[a] || '';
function avatar(p) {
  const a = el('span', Array.from(p.name)[0].toUpperCase(), 'avatar');
  a.style.background = BRIGHT[p.id % BRIGHT.length];
  a.setAttribute('aria-hidden', 'true');
  return a;
}

let bits = [];
function confetti(count = 150) {
  if (calm) return;
  const fx = $('fx'), c = fx.getContext('2d'), running = bits.length > 0;
  fx.width = innerWidth; fx.height = innerHeight;
  for (let i = 0; i < count; i++) {
    const left = i % 2;
    bits.push({
      x: left ? 0 : fx.width, y: fx.height * 0.75, size: 7 + Math.random() * 8, spin: Math.random() * 6,
      vx: (left ? 1 : -1) * (0.15 + Math.random() * 0.85) * fx.width / 75, vy: -(0.5 + Math.random()) * fx.height / 58,
      color: BRIGHT[i % BRIGHT.length],
    });
  }
  if (running) return;
  let last = performance.now();
  const frame = now => {
    const t = Math.min(3, (now - last) / 16.7);
    last = now;
    c.clearRect(0, 0, fx.width, fx.height);
    for (const b of bits) {
      b.vx *= 0.985 ** t; b.vy += 0.24 * t; b.x += b.vx * t; b.y += b.vy * t; b.spin += 0.12 * t;
      c.save(); c.translate(b.x, b.y); c.rotate(b.spin); c.scale(1, Math.sin(b.spin * 2));
      c.fillStyle = b.color; c.fillRect(-b.size / 2, -b.size / 3, b.size, b.size / 1.5); c.restore();
    }
    bits = bits.filter(b => b.y < fx.height + 20);
    if (bits.length) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const DOODLES = ['M50 8l12 28 30 3-23 20 7 30-26-16-26 16 7-30L8 39l30-3z', 'M8 50c10-40 22-40 28 0s18 40 28 0 18-36 28-8',
  'M50 88C10 58 8 34 24 22c12-8 22 0 26 10 4-10 14-18 26-10 16 12 14 36-26 66z', 'M50 10a40 40 0 1 0 .1 0M34 40v4M66 40v4M32 62c10 12 26 12 36 0',
  'M34 34c0-22 34-22 34 0 0 16-18 14-18 32M50 84v2', 'M56 6L22 56h24l-8 38 40-54H52z'];
for (let i = 0; i < 12; i++) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.innerHTML = `<path d="${DOODLES[i % DOODLES.length]}"/>`;
  svg.style.cssText = `left:${(i * 37 + 4) % 96}%;top:${(i * 23 + 6) % 92}%;animation-delay:${-i * 2.3}s;animation-duration:${11 + i % 5 * 2}s`;
  $('doodles').append(svg);
}

// ---------- Connection ----------
function connect(name) {
  ws = new WebSocket(`ws://${location.host}`);
  ws.onopen = () => { status(''); send({ type: 'join', mode, name, token }); };
  ws.onclose = e => {
    current = null;
    if (e.code >= 4000) return status(e.reason);
    status('Connection lost. Reconnecting…');
    setTimeout(() => connect(name), 1500);
  };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'welcome') { urls = m.urls; names = m.names; }
    else if (m.type === 'state') { state = m; deadline = Date.now() + m.remaining; render(); }
    else if (m.type === 'ops') { current = null; ops = m.ops; redraw(); }
    else if (m.type === 'draw') apply(m.op);
    else if (m.type === 'questions') { questions = m.list; suggestions = m.suggestions; editing = null; renderQuestions(); }
    else if (m.type === 'chat') addChat(m);
    else if (isFly()) fly.onMessage(m);
  };
}

// Browsers may keep a page alive after you navigate away; leave the game properly.
addEventListener('pagehide', () => { if (ws) { ws.onclose = null; ws.close(); } });
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

$('name').value = store.get(localStorage, 'name') || '';
function pick(chosen, title) {
  mode = chosen;
  setTheme(chosen);
  $('join-title').textContent = title;
  $('game').classList.toggle('aki', isAki());
  $('game').classList.toggle('fly', isFly());
  $('menu').hidden = true;
  $('join').hidden = false;
  $('name').focus();
}
$('pick-draw').onclick = () => pick('draw', 'Drawasaurus');
$('pick-aki').onclick = () => pick('aki', 'Akinator');
// These have their own pages.
$('pick-empires').onclick = () => { location.href = '/empires/'; };
$('pick-tumble').onclick = () => { location.href = '/tumble/'; };
$('pick-tanks').onclick = () => { location.href = '/tanks/'; };
$('pick-prehunted').onclick = () => { location.href = '/prehunted/'; };
$('pick-flank').onclick = () => { location.href = '/flank/'; };
$('pick-siege').onclick = () => { location.href = '/siege/'; };
$('pick-wall').onclick = () => { location.href = '/barricade/'; };
$('pick-sus').onclick = () => { location.href = '/sus/'; };
document.querySelectorAll('.to-menu').forEach(b => {
  b.onclick = () => {
    const playing = state && ['choosing', 'countdown', 'playing', 'reveal'].includes(state.phase);
    if (!playing || confirm('Leave this game and go back to the menu?')) location.reload();
  };
});
$('join').onsubmit = e => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name) return;
  store.set(localStorage, 'name', name);
  $('join').hidden = true;
  $('game').hidden = false;
  connect(name);
  if (isFly()) fly.start();
};

// ---------- Chat ----------
function addChat(m) {
  const log = $('log');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const row = el('div', null, m.kind);
  if (m.from) row.append(el('b', m.from + ': '));
  row.append(m.text);
  log.append(row);
  while (log.children.length > 200) log.firstChild.remove();
  if (atBottom) log.scrollTop = log.scrollHeight;
}
$('chatform').onsubmit = e => {
  e.preventDefault();
  const text = $('msg').value.trim();
  if (text) send({ type: 'chat', text });
  $('msg').value = '';
  renderNames();
};

// Offers matching character names while you type a guess.
const simple = t => t.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function renderNames() {
  const typed = simple($('msg').value);
  const found = isGuessing() && isAki() && typed.length >= 2 ? names.filter(n => simple(n).includes(typed)) : [];
  found.sort((a, b) => simple(b).startsWith(typed) - simple(a).startsWith(typed));
  $('names').replaceChildren(...found.slice(0, 4).map(n => button(n, () => {
    send({ type: 'chat', text: n });
    $('msg').value = '';
    renderNames();
    $('msg').focus();
  })));
}
$('msg').oninput = renderNames;

// ---------- Screen ----------
const nameOf = id => state.players.find(p => p.id === id)?.name || 'Someone';
const isAki = () => mode === 'aki';
const isFly = () => mode === 'fly';
const amLeading = () => !!state && state.phase === 'playing' && state.drawerId === state.you;
const isGuessing = () => !!state && !isFly() && state.phase === 'playing' && !amLeading() && !state.players.find(p => p.id === state.you).guessed;
const amDrawing = () => !isAki() && amLeading();

let shownWord = '';
function renderWord(text, isMask) {
  const id = text + isMask;
  if (id === shownWord) return;
  // Only letters that have just been revealed should jump in.
  const before = Array.from(shownWord), hint = isMask && before.length === Array.from(id).length;
  shownWord = id;
  const box = $('word');
  box.setAttribute('aria-label', text);
  if (!isMask) { box.replaceChildren(text); animate(box, POP, 350); return; }
  let at = 0;
  box.replaceChildren(...text.split(' ').map(part => {
    const group = el('span');
    for (const c of part) {
      const cls = c === '_' ? '' : /[\p{L}\p{N}]/u.test(c) ? (hint && before[at] === '_' ? 'new' : '') : 'plain';
      group.append(el('i', c === '_' ? '' : c, cls));
      at++;
    }
    at++;
    return group;
  }));
}

const shownScores = new Map();
function countUp(node, id, score) {
  const from = shownScores.get(id) ?? score, start = performance.now();
  shownScores.set(id, score);
  node.textContent = score;
  if (calm || from === score) return;
  animate(node, [{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], 700);
  const step = now => {
    const t = Math.min(1, Math.max(0, (now - start) / 700));
    node.textContent = Math.round(from + (score - from) * t);
    if (t < 1 && node.isConnected) requestAnimationFrame(step);
  };
  node.textContent = from;
  requestAnimationFrame(step);
}

function renderPlayers(s) {
  const list = $('players');
  const oldTop = new Map([...list.children].map(li => [li.dataset.id, li.getBoundingClientRect().top]));
  list.replaceChildren(...[...s.players].sort((a, b) => b.score - a.score).map(p => {
    const li = el('li', null, [p.id === s.drawerId && 'drawing', p.guessed && 'guessed', !p.online && 'offline'].filter(Boolean).join(' '));
    li.dataset.id = p.id;
    const info = el('div'), points = el('small'), score = el('span', p.score);
    score.style.display = 'inline-block';
    const note = p.id === s.drawerId ? (isAki() ? ', thinking' : ', drawing') : p.guessed ? (isFly() ? ', finished' : ', got it') : p.online ? '' : ', away';
    points.append(score, ' points' + note);
    info.append(el('b', p.name + (p.id === s.you ? ' (you)' : '')), points);
    li.append(avatar(p), info);
    countUp(score, p.id, p.score);
    return li;
  }));
  // Slide people to their new place when the ranking changes.
  for (const li of list.children) {
    const old = oldTop.get(li.dataset.id);
    if (old === undefined) { animate(li, POP, 400); continue; }
    const moved = old - li.getBoundingClientRect().top;
    if (Math.abs(moved) > 1) animate(li, [{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 450, easing: 'ease-out' });
  }
}

let lastPhase = '', hadGuessed = false;
function render() {
  const s = state, inGame = ['choosing', 'countdown', 'playing', 'reveal'].includes(s.phase);
  const me = s.players.find(p => p.id === s.you);
  const guessing = isGuessing();
  if (me.guessed && !hadGuessed && s.phase === 'playing') confetti();
  else if (me.guessed && !hadGuessed && s.phase === 'reveal' && lastPhase === 'playing') confetti();
  if (s.phase === 'gameover' && lastPhase && lastPhase !== 'gameover') confetti(260);
  hadGuessed = me.guessed;
  $('round').textContent = inGame ? `${isFly() ? 'Race' : 'Round'} ${s.round} of ${s.rounds}` : '';
  if (isFly()) renderWord(fly.headline(), false);
  else renderWord(s.word || (s.phase === 'choosing' ? `Choosing a ${isAki() ? 'character' : 'word'}` : guessing ? 'Who is it?' : isAki() ? 'Akinator' : 'Drawasaurus'),
    guessing && !!s.word);
  $('askform').hidden = $('suggest').hidden = !guessing;
  renderNames();
  $('msg').placeholder = guessing ? (isAki() ? 'Guess the character' : 'Type your guess') : 'Chat';

  renderPlayers(s);
  $('tools').classList.toggle('off', !amDrawing());
  canvas.classList.toggle('active', amDrawing());
  if (!amDrawing()) current = null;
  renderQuestions();
  renderOverlay();
  lastPhase = s.phase;
  tick();
}

// ---------- Akinator questions ----------
const ANSWERS = ['Yes', 'No', 'Sort of', "Don't know"];
const seen = new Map(); // question id -> answer already on screen
const SHOW_ANSWER_MS = 4000; // how long guessers see an answer that isn't a yes
const hideAt = new Map();    // question id -> when that time is up
let chipKey = '';
// "Is your character from India?" becomes "From India?" so more fit on a phone.
function shortQuestion(text) {
  const short = text.replace(/^(Is|Does|Did|Can) your character /, '');
  return short[0].toUpperCase() + short.slice(1);
}
// Guessers see every yes pinned above the questions. The thinker has the full list instead.
let pinKey = '';
function renderPins() {
  const yes = amLeading() ? [] : questions.filter(q => q.answer === 'Yes');
  const key = yes.map(q => q.id).join();
  if (key === pinKey) return;
  const before = new Set(pinKey.split(','));
  pinKey = key;
  $('pins').hidden = !yes.length;
  const list = $('pins').querySelector('ul');
  list.replaceChildren(...yes.map(q => {
    const pin = el('li', shortQuestion(q.text));
    pin.title = q.text;
    return pin;
  }));
  yes.forEach((q, i) => { if (!before.has(String(q.id))) { animate(list.children[i], POP, 350); list.scrollTop = list.children[i].offsetTop - list.offsetTop; } });
}
function renderSuggestions() {
  const waiting = questions.some(q => q.by === state.you && !q.answer);
  const key = JSON.stringify([suggestions, waiting]);
  if (key === chipKey) return;
  chipKey = key;
  $('suggest').querySelector('span').textContent = waiting ? 'Waiting for your answer' : 'Tap a question to ask it';
  $('chips').replaceChildren(...suggestions.map((q, i) => {
    const b = button(shortQuestion(q.text), () => send({ type: 'ask', tag: q.tag }));
    b.title = q.text;
    b.disabled = waiting;
    b.style.animationDelay = i * 50 + 'ms';
    return b;
  }));
}
function renderQuestions() {
  if (!isAki() || !state) return;
  renderSuggestions();
  renderPins();
  const box = $('questions'), leading = amLeading();
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  for (const q of questions) {
    // Only for answers that arrive while watching, not ones from before a refresh.
    if (q.answer && seen.has(q.id) && seen.get(q.id) !== q.answer) {
      hideAt.set(q.id, Date.now() + SHOW_ANSWER_MS);
      setTimeout(renderQuestions, SHOW_ANSWER_MS + 50);
    }
  }
  const visible = q => leading || !q.answer || (q.answer !== 'Yes' && hideAt.get(q.id) > Date.now());
  // Unanswered ones go last, next to where everyone is looking.
  const rows = [...questions.filter(q => q.answer), ...questions.filter(q => !q.answer)].filter(visible).map(q => {
    const row = el('div', null, seen.has(q.id) ? 'question' : 'question new');
    const fresh = q.answer && seen.get(q.id) !== q.answer ? ' new' : '';
    const text = el('span');
    text.append(el('b', q.from + ': '), q.text);
    row.append(text);
    if (leading && (!q.answer || editing === q.id)) {
      const group = el('span', null, 'reply');
      ANSWERS.forEach(a => group.append(button(a, () => send({ type: 'answer', id: q.id, answer: a }), answerClass(a))));
      row.append(group);
    } else if (leading) {
      const change = button(q.answer, () => { editing = q.id; renderQuestions(); }, `badge ${answerClass(q.answer)}${fresh}`);
      change.title = 'Change this answer';
      row.append(change);
    } else row.append(el('span', q.answer || 'Waiting', q.answer ? `badge ${answerClass(q.answer)}${fresh}` : 'waiting'));
    return row;
  });
  for (const q of questions) seen.set(q.id, q.answer);
  if (!questions.length && state.phase === 'playing') {
    rows.push(el('p', leading ? 'Questions from the other players will appear here for you to answer.'
      : 'Tap a suggested question or write your own. When you know who it is, type the name in the chat.'));
  }
  box.replaceChildren(...rows);
  if (atBottom) box.scrollTop = box.scrollHeight;
}
$('askform').onsubmit = e => {
  e.preventDefault();
  const text = $('ask').value.trim();
  if (!text) return;
  send({ type: 'ask', text });
  $('ask').value = '';
};

function renderOverlay() {
  const s = state, isHost = s.you === s.hostId;
  // Rebuild only when something it shows has changed, so open dropdowns don't close.
  const key = JSON.stringify([s.phase, s.drawerId, s.choices, s.hostId, s.rounds, s.turnTime, s.word && s.phase === 'reveal',
    s.phase === 'lobby' ? s.players.length : 0]);
  if (key === overlayKey) return;
  overlayKey = key;
  const box = $('overlay');
  box.replaceChildren();
  if (s.phase !== lastPhase) animate(box, POP, { duration: 420, easing: 'ease-out' });

  if (s.phase === 'choosing') {
    if (s.drawerId !== s.you) { box.append(el('h2', `${nameOf(s.drawerId)} is choosing a ${isAki() ? 'character' : 'word'}`)); return; }
    box.append(el('h2', isAki() ? 'Think of a character' : 'Pick a word to draw'));
    const row = el('div', null, 'row');
    s.choices.forEach((w, i) => row.append(button(w, () => send({ type: 'choose', index: i }), 'primary')));
    box.append(row);
    if (isAki()) {
      const form = el('form', null, 'row'), input = el('input');
      input.maxLength = 40; input.autocomplete = 'off'; input.placeholder = 'Or type your own';
      input.setAttribute('aria-label', 'Your own character');
      form.append(input, el('button', 'Use this'));
      form.onsubmit = e => { e.preventDefault(); if (input.value.trim()) send({ type: 'choose', text: input.value }); };
      box.append(form, el('p', 'Pick someone your friends will know.'));
    }
  } else if (s.phase === 'reveal') {
    const first = s.players.filter(p => p.took != null).sort((a, b) => a.took - b.took)[0];
    box.append(el('h2', !isFly() ? `The ${isAki() ? 'character' : 'word'} was "${s.word}"`
      : first ? `${first.name} won the race!` : "Time's up! Nobody finished."));
    [...s.players].sort((a, b) => b.gained - a.gained).forEach((p, i) => {
      const row = el('div', null, 'result');
      const notes = [p.took != null && `${p.took}s`, isFly() && `${p.coins} coin${p.coins === 1 ? '' : 's'}`].filter(Boolean).join(', ');
      row.append(el('span', p.name + (notes ? ` (${notes})` : '')), el('b', `+${p.gained}`));
      row.style.animationDelay = 150 + i * 90 + 'ms';
      box.append(row);
    });
  } else if (s.phase === 'lobby' || s.phase === 'gameover') {
    if (s.phase === 'gameover') {
      const ranked = [...s.players].sort((a, b) => b.score - a.score);
      const winners = ranked.filter(p => p.score === ranked[0].score);
      box.append(el('h2', winners.length > 1 ? `Tie: ${winners.map(p => p.name).join(' and ')}` : `${winners[0].name} wins!`));
      const podium = el('div', null, 'podium');
      for (const i of [1, 0, 2]) {
        const p = ranked[i];
        if (!p) continue;
        const place = ranked.findIndex(q => q.score === p.score) + 1; // ties share a step
        const column = el('div', null, 'p' + place);
        column.append(avatar(p), el('b', p.name), el('div', p.score, 'step'));
        podium.append(column);
      }
      box.append(podium);
      ranked.slice(3).forEach((p, i) => {
        const row = el('div', null, 'result');
        row.append(el('span', `${i + 4}. ${p.name}`), el('b', p.score));
        box.append(row);
      });
    } else {
      box.append(el('h2', 'Waiting for players'));
      box.append(el('p', urls.length > 1 ? 'Friends on your network can join at one of these:' : 'Friends on your network can join at:'));
      urls.forEach(u => box.append(el('p', u, 'url')));
    }
    if (isHost) {
      const row = el('div', null, 'row');
      row.append(picker(isFly() ? 'Races' : 'Rounds', 'rounds', [1, 2, 3, 4, 5, 8, 10], ''));
      if (!isFly()) row.append(picker(isAki() ? 'Turn time' : 'Draw time', 'turnTime', isAki() ? [60, 120, 180, 240, 300] : [30, 45, 60, 80, 100, 120, 180], 's'));
      const start = button(s.phase === 'lobby' ? 'Start game' : 'Play again', () => send({ type: 'start' }), 'primary');
      if (s.players.length < 2 && s.phase === 'lobby' && !isFly()) { start.disabled = true; start.textContent = 'Need 2 players to start'; }
      box.append(row, el('p', isFly() ? 'Stars make you unstoppable, bolts make you fast. Each race is harder than the last.' : 'The faster you guess, the more points you get.'), start);
    } else box.append(el('p', `Waiting for ${nameOf(s.hostId)} to start.`));
  }
}

function picker(label, key, values, unit) {
  const wrap = el('label', label + ' '), sel = el('select');
  for (const v of values) { const o = el('option', v + unit); o.value = v; sel.append(o); }
  sel.value = state[key];
  sel.onchange = () => send({ type: 'settings', [key]: Number(sel.value) });
  wrap.append(sel);
  return wrap;
}

function tick() {
  if (!state) return;
  const timed = state.phase === 'choosing' || state.phase === 'playing';
  const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  $('timer').replaceChildren(...(timed ? [el('b', left)] : []));
  const part = timed && state.duration ? Math.max(0, Math.min(1, (deadline - Date.now()) / state.duration)) : 0;
  $('bar').style.transform = `scaleX(${part})`;
  $('bar').style.background = part > 0.5 ? 'var(--green)' : part > 0.2 ? 'var(--amber)' : 'var(--red)';
  $('timer').classList.toggle('low', timed && left <= 10);
}
setInterval(tick, 250);

// ---------- Canvas ----------
// The picture is a list of operations, so undo and late joiners just replay it.
// Each segment is stroked separately so the pixels match on every screen,
// however the points were batched on the way there.
function segment(x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}
function drawLine(c, s, pts) {
  ctx.strokeStyle = c; ctx.lineWidth = s; ctx.lineCap = ctx.lineJoin = 'round';
  for (let i = 2; i < pts.length; i += 2) segment(pts[i - 2], pts[i - 1], pts[i], pts[i + 1]);
}
function blank() { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); }
function paint(op) {
  if (op.k === 'stroke') drawLine(op.color, op.size, op.pts.slice(0, 2).concat(op.pts));
  else if (op.k === 'fill') floodFill(op.x, op.y, op.color);
  else if (op.k === 'clear') blank();
}
function redraw() {
  blank();
  let from = 0;
  ops.forEach((o, i) => { if (o.k === 'clear') from = i; });
  for (let i = from; i < ops.length; i++) paint(ops[i]);
}
function apply(op) {
  if (op.k === 'undo') { ops.pop(); redraw(); return; }
  if (op.k === 'more') {
    const last = ops[ops.length - 1];
    if (!last || last.k !== 'stroke') return;
    drawLine(last.color, last.size, last.pts.slice(-2).concat(op.pts));
    for (const v of op.pts) last.pts.push(v);
    return;
  }
  ops.push(op.k === 'stroke' ? { ...op, pts: op.pts.slice() } : op);
  paint(op);
}

function floodFill(x, y, hex) {
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const at = (y * W + x) * 4, base = [d[at], d[at + 1], d[at + 2]];
  const seen = new Uint8Array(W * H);
  // The tolerance swallows the soft edge of brush strokes.
  const match = p => {
    const i = p * 4;
    return Math.abs(d[i] - base[0]) + Math.abs(d[i + 1] - base[1]) + Math.abs(d[i + 2] - base[2]) <= 120;
  };
  const stack = [y * W + x];
  seen[stack[0]] = 1;
  while (stack.length) {
    const p = stack.pop(), px = p % W;
    const visit = q => { if (!seen[q] && match(q)) { seen[q] = 1; stack.push(q); } };
    if (px > 0) visit(p - 1);
    if (px < W - 1) visit(p + 1);
    if (p >= W) visit(p - W);
    if (p < W * (H - 1)) visit(p + W);
  }
  for (let p = 0; p < seen.length; p++) if (seen[p]) {
    d[p * 4] = rgb[0]; d[p * 4 + 1] = rgb[1]; d[p * 4 + 2] = rgb[2]; d[p * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

// Local drawing: paint at once, send points in small batches.
var current = null; // {pointer, pending}
function draw(op) { apply(op); send({ type: 'draw', op }); }
function point(e) {
  const r = canvas.getBoundingClientRect();
  const clamp = v => Math.max(-100, Math.min(900, Math.round(v)));
  return [clamp((e.clientX - r.left) * W / r.width), clamp((e.clientY - r.top) * H / r.height)];
}
function flush() {
  if (!current || !current.pending.length) return;
  send({ type: 'draw', op: { k: 'more', pts: current.pending } });
  current.pending = [];
}
setInterval(flush, 40);

canvas.onpointerdown = e => {
  if (!amDrawing() || current || e.button !== 0) return;
  e.preventDefault();
  const [x, y] = point(e);
  if (tool === 'fill') {
    return draw({ k: 'fill', color, x: Math.max(0, Math.min(W - 1, x)), y: Math.max(0, Math.min(H - 1, y)) });
  }
  canvas.setPointerCapture(e.pointerId);
  current = { pointer: e.pointerId, pending: [] };
  draw({ k: 'stroke', color: tool === 'eraser' ? '#ffffff' : color, size: tool === 'eraser' ? size * 2 : size, pts: [x, y] });
};
canvas.onpointermove = e => {
  if (!current || e.pointerId !== current.pointer) return;
  const pts = point(e);
  apply({ k: 'more', pts });
  current.pending.push(...pts);
};
canvas.onpointerup = canvas.onpointercancel = e => {
  if (!current || e.pointerId !== current.pointer) return;
  flush();
  current = null;
};

// ---------- Tools ----------
const COLORS = ['#000000', '#7f7f7f', '#ffffff', '#d92b2b', '#f58220', '#f7d11e', '#2e9e44', '#8ed16f',
  '#1f5fd0', '#59b8ec', '#7b3fb5', '#ef7fb3', '#7a4a21', '#f3c79b'];
for (const c of COLORS) {
  const b = button('', () => { color = c; if (tool === 'eraser') tool = 'pen'; syncTools(); });
  b.style.background = c; b.dataset.color = c; b.setAttribute('aria-label', 'Colour ' + c);
  $('colors').append(b);
}
for (const s of [3, 6, 14, 30]) {
  const b = button('', () => { size = s; syncTools(); });
  const dot = el('i');
  dot.style.width = dot.style.height = Math.min(24, s + 2) + 'px';
  b.append(dot); b.dataset.size = s; b.setAttribute('aria-label', 'Brush size ' + s);
  $('sizes').append(b);
}
function syncTools() {
  document.querySelectorAll('#tools button').forEach(b => {
    b.classList.toggle('on', b.dataset.color === color || Number(b.dataset.size) === size || b.dataset.tool === tool);
  });
}
document.querySelectorAll('[data-tool]').forEach(b => { b.onclick = () => { tool = b.dataset.tool; syncTools(); }; });
function undo() { if (amDrawing() && !current && ops.length) draw({ k: 'undo' }); }
$('undo').onclick = undo;
$('clear').onclick = () => { if (amDrawing() && !current && ops.length) draw({ k: 'clear' }); };
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && e.target.tagName !== 'INPUT') { e.preventDefault(); undo(); }
});
syncTools();
blank();
