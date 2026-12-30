'use strict';
// The progress graph on the Match over screen: one line per player over time, drawn as SVG.
const Graph = (() => {
  const box = document.getElementById('graph'), plot = document.getElementById('graph-plot');
  const views = document.getElementById('graph-views'), names = document.getElementById('graph-names');
  let h = null, tools = null, view = 'score', table = false, picked = null, at = null, scene = null;

  const VIEWS = {
    score: { name: 'Strength', unit: 'points', show: (v) => v.toLocaleString('en'), tick: (v) => v.toLocaleString('en') },
    income: { name: 'Income', log: true, unit: 'money per second', show: (v) => tools.money(v), tick: (v) => tools.money(v).replace(/\.0+(?=[A-Z])/, '') },
    lands: { name: 'Countries', unit: 'countries', show: (v) => String(v), tick: (v) => v.toLocaleString('en') },
  };
  // A player's value at sample i, or null if they weren't in the match then.
  const value = (p, i, key = view) => { const v = p[key][i - p.from]; return v === undefined ? null : v; };
  const seconds = (i) => h.times[i] / h.speed;
  const ranked = () => [...h.players].sort((a, b) => a.out - b.out || (b.score.at(-1) || 0) - (a.score.at(-1) || 0) || b.score.length - a.score.length);
  const swatch = (id) => `<i class="swatch" style="background:${tools.colorOf(id)}"></i>`;

  function open(history, helpers) {
    tools = helpers;
    // Income arrives in thousands per match second; the game shows millions per real second.
    h = { ...history, players: history.players.filter((p) => p.score.length).map((p) => ({ ...p, income: p.income.map((v) => v / 1000 * history.speed) })) };
    picked = at = null;
    table = false;
    box.showModal();
    draw();
  }
  function close() { if (box.open) box.close(); }

  // ---------- scales ----------
  function niceStep(span, most) {
    const raw = span / most, unit = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 5, 10].map((k) => k * unit).find((s) => s >= raw);
  }
  function yScale(top, bottom) {
    const all = h.players.flatMap((p) => p[view]), high = Math.max(...all);
    if (VIEWS[view].log) {
      const above = all.filter((v) => v > 0), a = Math.floor(Math.log10(Math.min(...above, 1))), b = Math.max(a + 1, Math.log10(Math.max(high, 1e-3)) + 0.05);
      const every = Math.ceil((b - a) / 9), ticks = [];
      for (let e = a; e <= b; e += every) ticks.push(10 ** e);
      return { ticks, y: (v) => bottom - (bottom - top) * (Math.log10(Math.max(v, 10 ** a)) - a) / (b - a) };
    }
    const step = Math.max(view === 'lands' ? 1 : 0, niceStep(Math.max(high, 1), 6)), max = Math.max(step, high * 1.04), ticks = [];
    for (let v = 0; v <= max; v += step) ticks.push(v);
    return { ticks, y: (v) => bottom - (bottom - top) * v / max };
  }

  // ---------- drawing ----------
  function draw() {
    views.innerHTML = Object.entries(VIEWS).map(([key, v]) => `<button type="button" data-view="${key}" class="${key === view ? 'on' : ''}" aria-pressed="${key === view}">${v.name}</button>`).join('') +
      `<button type="button" class="table ${table ? 'on' : ''}" data-table aria-pressed="${table}">${table ? 'Show as graph' : 'Show as table'}</button>`;
    names.hidden = table;
    names.innerHTML = ranked().map((p) => `<button type="button" data-id="${p.id}" aria-pressed="${p.id === picked}" class="${p.id === picked ? 'on' : ''}">${swatch(p.id)}${tools.esc(p.name)}${p.id === tools.you ? ' (you)' : ''}${p.out ? ' ✕' : ''}</button>`).join('');
    plot.className = table ? 'table' : '';
    if (table) drawTable(); else drawGraph();
  }
  function drawTable() {
    const last = h.times.length - 1, rows = Math.min(16, last + 1), list = ranked();
    const picks = [...new Set(Array.from({ length: rows }, (_, k) => Math.round(k * last / Math.max(1, rows - 1))))];
    const cell = (v) => (v === null ? '' : view === 'income' ? tools.money(v) : v.toLocaleString('en'));
    plot.innerHTML = `<table><thead><tr><th>Time</th>${list.map((p) => `<th>${swatch(p.id)}${tools.esc(p.name)}</th>`).join('')}</tr></thead><tbody>${picks.map((i) => `<tr><th>${tools.clock(seconds(i))}</th>${list.map((p) => `<td>${cell(value(p, i))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function drawGraph() {
    const W = plot.clientWidth, H = plot.clientHeight, small = W < 600, list = ranked();
    const named = list.filter((p, i) => !p.out && (list.length <= 6 || i < 3 || p.id === tools.you));
    const left = small ? 50 : 62, right = W - (small ? 84 : 130), top = 12, bottom = H - 40;
    const end = Math.max(seconds(h.times.length - 1), 1), x = (s) => left + (right - left) * s / end, { ticks, y } = yScale(top, bottom);
    const stepX = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 240, 480].find((m) => end / 60 / m <= (small ? 5 : 10)) || 1440;
    let svg = ticks.map((v) => `<line class="grid" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${VIEWS[view].tick(v)}</text>`).join('');
    for (let m = 0; m * 60 <= end + 0.5; m += stepX) svg += `<line class="axis" x1="${x(m * 60)}" x2="${x(m * 60)}" y1="${bottom}" y2="${bottom + 5}"/><text x="${x(m * 60)}" y="${bottom + 19}" text-anchor="middle">${m}</text>`;
    svg += `<line class="axis" x1="${left}" x2="${right}" y1="${bottom}" y2="${bottom}"/><text x="${(left + right) / 2}" y="${H - 5}" text-anchor="middle">Minutes since the start</text>`;

    // Names at the line ends, pushed apart where they would overlap.
    const gap = 16, labels = named.map((p) => ({ p, y: y(p[view].at(-1)) })).sort((a, b) => a.y - b.y);
    labels.forEach((l, i) => { l.at = Math.max(l.y, i ? labels[i - 1].at + gap : top + 4); });
    for (let i = labels.length - 1, floor = bottom; i >= 0; i--, floor = labels[i + 1].at - gap) labels[i].at = Math.min(labels[i].at, floor);

    // Weakest first and you last, so the lines that matter most lie on top.
    for (const p of [...list].reverse().sort((a, b) => (a.id === tools.you) - (b.id === tools.you))) {
      const color = tools.colorOf(p.id), points = p[view].map((v, i) => [x(seconds(p.from + i)), y(v)]), stop = points.at(-1), label = labels.find((l) => l.p === p);
      let path = points.map((q, i) => (i ? view === 'lands' ? `H${q[0].toFixed(1)}V${q[1].toFixed(1)}` : `L${q[0].toFixed(1)},${q[1].toFixed(1)}` : `M${q[0].toFixed(1)},${q[1].toFixed(1)}`)).join('');
      if (points.length === 1) path += 'h0.1';
      let marks = '';
      for (const e of h.events) if (e.by === p.id) {
        const t = e.time / h.speed, i = nearest(t), v = value(p, i);
        if (e.type === 'icbm' && v !== null) marks += `<path d="M${x(t)},${y(v) - 7}l6,11h-12z" fill="${color}" stroke="#0b1826" stroke-width="2"/>`;
        if (e.type === 'out') marks += `<path d="M${stop[0] - 5},${stop[1] - 5}l10,10m0,-10l-10,10" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
      }
      if (label) marks += `<path d="M${stop[0] + 3},${stop[1]}L${right + 12},${label.at}" stroke="${color}" stroke-width="1.5" opacity=".7"/><text class="name" x="${right + 16}" y="${label.at + 4}">${tools.esc(fit(p.name, small ? 8 : 14))}</text>`;
      svg += `<g class="series ${p.id === tools.you ? 'you' : ''}" data-id="${p.id}"><path class="line" stroke="${color}" d="${path}"/>${marks}</g>`;
    }
    const landings = new Map(); // moment -> who landed
    for (const e of h.events) if (e.type === 'landed') landings.set(e.time, [...(landings.get(e.time) || []), tools.nameOf(e.by)]);
    [...landings].forEach(([time, who], i) => {
      const at = x(time / h.speed);
      svg += `<line class="landing" x1="${at}" x2="${at}" y1="${top}" y2="${bottom}"/>${i ? '' : `<text class="landing-name" x="${at - 5}" y="${bottom - 7}" text-anchor="end">${who.join(' and ')} landed</text>`}`; // later waves only get a line
    });
    svg += `<g id="graph-at"></g>`;
    plot.innerHTML = `<svg tabindex="0" role="img" aria-label="${VIEWS[view].name} of each player over time. Use the arrow keys to read values, or show it as a table.">${svg}</svg><div id="graph-tip" hidden></div>`;
    scene = { x, y, left, right, top, bottom, W };
    highlight(picked);
    point(at);
  }
  const fit = (name, most) => (name.length > most ? `${name.slice(0, most - 1)}…` : name);
  function nearest(s) { // the sample closest to a moment in real seconds
    let best = 0;
    for (let i = 1; i < h.times.length; i++) if (Math.abs(seconds(i) - s) < Math.abs(seconds(best) - s)) best = i;
    return best;
  }
  function highlight(id) {
    const svg = plot.querySelector('svg');
    if (!svg) return;
    svg.classList.toggle('picked', id !== null);
    svg.querySelectorAll('.series').forEach((g) => g.classList.toggle('on', +g.dataset.id === id));
  }
  // Shows everyone's values at sample i, or hides them.
  function point(i) {
    at = i;
    const tip = document.getElementById('graph-tip'), marks = document.getElementById('graph-at');
    if (!tip) return;
    tip.hidden = i === null;
    if (i === null) { marks.innerHTML = ''; return; }
    const cx = scene.x(seconds(i)), here = h.players.map((p) => ({ p, v: value(p, i) })).filter((q) => q.v !== null).sort((a, b) => b.v - a.v);
    marks.innerHTML = `<line class="cross" x1="${cx}" x2="${cx}" y1="${scene.top}" y2="${scene.bottom}"/>${here.map((q) => `<circle cx="${cx}" cy="${scene.y(q.v)}" r="4" fill="${tools.colorOf(q.p.id)}" stroke="#0b1826" stroke-width="2"/>`).join('')}`;
    const who = (id) => tools.esc(h.players.find((p) => p.id === id)?.name || 'Someone');
    const happened = h.events.filter((e) => nearest(e.time / h.speed) === i).map((e) => (e.type === 'icbm' ? `▲ ${who(e.by)} hit ${tools.esc(tools.place(e.to))} with an ICBM` : e.type === 'landed' ? `${tools.nameOf(e.by)} landed in ${tools.esc(tools.place(e.to))}` : `✕ ${who(e.by)} was knocked out`));
    const shown = happened.slice(0, 4).concat(happened.length > 4 ? [`and ${happened.length - 4} more`] : []);
    tip.innerHTML = `<b>${tools.clock(seconds(i))}</b> <span class="muted">${VIEWS[view].unit}</span>${here.map((q) => `<div class="fact"><span>${swatch(q.p.id)}${tools.esc(q.p.name)}</span><b>${VIEWS[view].show(q.v)}</b></div>`).join('')}${shown.map((t) => `<div class="muted">${t}</div>`).join('')}`;
    const leftSide = cx > scene.W / 2;
    tip.style.left = leftSide ? '' : `${cx + 14}px`;
    tip.style.right = leftSide ? `${scene.W - cx + 14}px` : '';
    tip.style.maxWidth = `${Math.min(300, (leftSide ? cx : scene.W - cx) - 14)}px`; // never past the edge
  }

  // ---------- input ----------
  views.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.view) view = b.dataset.view; else table = !table;
    const again = b.dataset.view ? `[data-view=${b.dataset.view}]` : '[data-table]';
    draw();
    views.querySelector(again).focus();
  };
  const moved = (e) => {
    if (!scene || table || !e.target.closest('svg')) return;
    const box = plot.getBoundingClientRect(), end = seconds(h.times.length - 1);
    point(nearest((e.clientX - box.left - scene.left) / (scene.right - scene.left) * end));
  };
  plot.onpointermove = moved;
  plot.onpointerdown = moved;
  plot.onpointerleave = (e) => { if (e.pointerType === 'mouse') point(null); }; // after a touch the values stay readable
  plot.onkeydown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], last = h.times.length - 1;
    if (!step || table) return;
    e.preventDefault();
    point(at === null ? (step > 0 ? 0 : last) : Math.max(0, Math.min(last, at + step)));
  };
  const nameAt = (e) => { const b = e.target.closest('[data-id]'); return b ? +b.dataset.id : null; };
  names.onpointerover = (e) => { if (e.pointerType === 'mouse') highlight(nameAt(e) ?? picked); };
  names.onpointerleave = () => highlight(picked);
  names.onclick = (e) => { // stays highlighted until pressed again
    const id = nameAt(e);
    if (id === null) return;
    picked = picked === id ? null : id;
    names.querySelectorAll('button').forEach((b) => { const on = +b.dataset.id === picked; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    highlight(picked);
  };
  document.getElementById('graph-close').onclick = close;
  box.onclick = (e) => { if (e.target === box) { const r = box.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(); } };
  new ResizeObserver(() => { if (box.open && !table) drawGraph(); }).observe(plot);
  return { open, close };
})();
