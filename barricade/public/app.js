/* GameHub core client: home screen, rooms, players list, chat. Games plug in via window.GameClients. */
(() => {
  'use strict';
  const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#64748b'];
  const $ = (s, r = document) => r.querySelector(s);

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (['value', 'checked', 'disabled', 'selected'].includes(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) {
      if (k == null || k === false) continue;
      el.append(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return el;
  }

  function toast(msg, type = '') {
    const t = h('div', { class: 'toast ' + type }, msg);
    $('#toasts').append(t);
    setTimeout(() => t.classList.add('out'), 2800);
    setTimeout(() => t.remove(), 3300);
  }

  let audio;
  function sound(kind) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const notes = { correct: [660, 880], turn: [523, 659, 784], tick: [440], end: [392, 330] }[kind] || [500];
      notes.forEach((f, i) => {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.frequency.value = f;
        o.type = 'triangle';
        const t0 = audio.currentTime + i * 0.12;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        o.connect(g).connect(audio.destination);
        o.start(t0);
        o.stop(t0 + 0.2);
      });
    } catch (_) {}
  }

  const store = {
    get(k, d) {
      try { const v = localStorage.getItem('gamehub.' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; }
    },
    set(k, v) {
      try { localStorage.setItem('gamehub.' + k, JSON.stringify(v)); } catch (_) {}
    },
  };

  // ---------- rules / manual modal (every game ships meta.rules) ----------
  function showRules(game) {
    const r = game.rules || {};
    const list = (items) => h('ul', {}, (items || []).map((t) => h('li', {}, t)));
    const close = () => modal.remove();
    const modal = h('div', { class: 'modal-bg', onclick: (e) => e.target === modal && close() },
      h('div', { class: 'modal card' },
        h('button', { class: 'modal-x', onclick: close, title: 'Close' }, '✕'),
        h('h2', {}, `${game.icon} ${game.name} — How to play`),
        r.overview ? h('p', { class: 'lead' }, r.overview) : null,
        r.goal ? [h('h3', {}, '🎯 Goal'), h('p', {}, r.goal)] : null,
        r.howToPlay ? [h('h3', {}, '📋 How a game works'), h('ol', {}, r.howToPlay.map((t) => h('li', {}, t)))] : null,
        r.controls ? [h('h3', {}, '🎮 Controls'),
          h('table', { class: 'controls' }, r.controls.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v))))] : null,
        r.scoring ? [h('h3', {}, '🏅 Scoring & winning'), list(r.scoring)] : null,
        r.tips ? [h('h3', {}, '💡 Tips'), list(r.tips)] : null,
        h('p', { class: 'muted small' }, `${game.minPlayers}–${game.maxPlayers} players`),
        h('div', { class: 'row center' }, h('button', { class: 'btn primary', onclick: close }, 'Got it!'))));
    document.body.append(modal);
    const onEsc = (e) => { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onEsc); } };
    document.addEventListener('keydown', onEsc);
  }

  // ---------- "play with the computer" controls (games with meta.roomBots) ----------
  function botControls(ctx) {
    const rs = ctx.room();
    if (!rs || !rs.game.roomBots) return null;
    const send = (remove) => ctx.bot(remove);
    return h('div', { class: 'bot-row' },
      h('span', { class: 'muted small' }, '🤖 No friends around? Play with the computer:'),
      ctx.isHost()
        ? h('span', { class: 'bot-btns' },
            h('button', { class: 'btn small-btn', name: 'addBot', onclick: () => send(false) }, '＋ Add computer player'),
            h('button', { class: 'btn ghost small-btn', name: 'removeBot', onclick: () => send(true) }, '－ Remove one'))
        : h('span', { class: 'muted small' }, ' the host can add computer players.'));
  }
  function fillBotControls(root, rs) {
    const bots = rs.players.filter((p) => p.bot).length;
    const rm = root.querySelector('[name="removeBot"]');
    if (rm) rm.disabled = bots === 0;
    const add = root.querySelector('[name="addBot"]');
    if (add) add.disabled = rs.players.length >= rs.game.maxPlayers;
  }

  // ---------- reusable pre-game lobby with host settings ----------
  // fields: [{ name, label, options: [[value, label], ...] } | { name, label, type: 'check' }]
  function lobbyPanel(ctx, { title, intro, fields, minPlayers = 2, extraNote }) {
    const host = ctx.isHost();
    const el = h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h2', {}, title),
        h('button', { class: 'btn small-btn', onclick: () => showRules(ctx.room().game) }, '📖 How to play')),
      intro ? h('p', { class: 'muted' }, intro) : null,
      h('div', { class: 'settings-grid' },
        fields.filter((f) => f.type !== 'check').map((f) =>
          h('label', { class: 'field' }, h('span', {}, f.label),
            h('select', { name: f.name, disabled: !host, onchange: (e) => ctx.settings({ [f.name]: typeof f.options[0][0] === 'number' ? Number(e.target.value) : e.target.value }) },
              f.options.map(([v, l]) => h('option', { value: String(v) }, l)))))),
      h('div', { class: 'checks' },
        fields.filter((f) => f.type === 'check').map((f) =>
          h('label', { class: 'check' }, h('input', { type: 'checkbox', name: f.name, disabled: !host, onchange: (e) => ctx.settings({ [f.name]: e.target.checked }) }), ' ' + f.label)),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'isPublic', disabled: !host, onchange: (e) => ctx.settings({ isPublic: e.target.checked }) }), ' Show room in open-rooms list')),
      botControls(ctx),
      h('div', { class: 'start-row' },
        host ? h('button', { class: 'btn primary big', name: 'start', onclick: () => ctx.start() }, '▶ Start game') : h('p', { class: 'waiting' }, 'Waiting for the host to start…'),
        h('p', { class: 'muted small players-needed' })));
    function fill(rs) {
      fillBotControls(el, rs);
      const s = (rs.state && rs.state.settings) || {};
      for (const f of fields) {
        const inp = el.querySelector(`[name="${f.name}"]`);
        if (!inp || document.activeElement === inp) continue;
        if (f.type === 'check') inp.checked = !!s[f.name];
        else inp.value = String(s[f.name]);
      }
      el.querySelector('[name="isPublic"]').checked = !!rs.isPublic;
      const n = rs.players.filter((p) => p.connected).length;
      const note = extraNote ? extraNote(rs, n) : null;
      el.querySelector('.players-needed').textContent =
        note || (n < minPlayers ? `Need at least ${minPlayers} players — share room code ${ctx.room().code} with friends${rs.game.roomBots ? ' or add computer players' : ' (click “Invite friends”)'}` : playerCount(rs));
      const start = el.querySelector('[name="start"]');
      if (start) start.disabled = !note && n < minPlayers;
    }
    return { el, fill };
  }

  // ---------- on-screen joystick for phones/tablets ----------
  function joystick(onMove) {
    const knob = h('div', { class: 'joy-knob' });
    const base = h('div', { class: 'joy' }, knob);
    let id = null;
    const move = (e) => {
      const r = base.getBoundingClientRect();
      const R = r.width / 2;
      let x = (e.clientX - r.left - R) / R;
      let y = (e.clientY - r.top - R) / R;
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
      onMove(x, y, true);
    };
    base.addEventListener('pointerdown', (e) => { id = e.pointerId; base.setPointerCapture(id); move(e); e.preventDefault(); });
    base.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
    const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; onMove(0, 0, false); };
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
    return base;
  }

  const isTouch = () => window.matchMedia('(pointer: coarse)').matches;
  const isTyping = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);

  function playerCount(rs) {
    const all = rs.players.filter((p) => p.connected);
    const bots = all.filter((p) => p.bot).length;
    const people = all.length - bots;
    return `${people} player${people === 1 ? '' : 's'}${bots ? ` + ${bots} computer player${bots === 1 ? '' : 's'}` : ''} in the room`;
  }

  window.UI = { h, $, toast, sound, showRules, lobbyPanel, botControls, fillBotControls, playerCount, joystick, isTouch, isTyping };
  window.GameClients = window.GameClients || {};

  // ------------------------------------------------------------------ state
  const socket = io({ transports: ['websocket', 'polling'] });
  const me = { name: store.get('name', ''), color: store.get('color', COLORS[Math.floor(Math.random() * COLORS.length)]) };
  let room = null; // last room:state
  let client = null; // active game client instance
  let session = store.get('session', null); // { code, token }
  let clockOffset = 0;

  // ------------------------------------------------------------------ home
  const nameInput = $('#name-input');
  nameInput.value = me.name;
  nameInput.addEventListener('input', () => { me.name = nameInput.value.trim(); store.set('name', me.name); renderAvatar(); });

  function renderAvatar() {
    const av = $('#me-avatar');
    av.textContent = (me.name || '?').slice(0, 1).toUpperCase();
    av.style.background = me.color;
  }

  function renderColors() {
    renderAvatar();
    const row = $('#color-row');
    row.replaceChildren(
      ...COLORS.map((c) =>
        h('button', {
          class: 'swatch' + (c === me.color ? ' active' : ''),
          style: `background:${c}`,
          title: 'Pick your color',
          onclick: () => { me.color = c; store.set('color', c); renderColors(); },
        })
      )
    );
  }
  renderColors();

  function needName() {
    if (me.name) return false;
    toast('Enter a nickname first', 'warn');
    nameInput.focus();
    return true;
  }

  fetch('api/games')
    .then((r) => r.json())
    .then((games) => {
      $('#games-list').replaceChildren(
        ...games.map((g, i) =>
          h('article', { class: `game-card g-${g.id}`, style: `animation-delay:${i * 80}ms` },
            h('div', { class: 'gc-banner' },
              h('span', { class: 'gc-icon' }, g.icon),
              h('span', { class: 'gc-chip' }, `👥 ${g.minPlayers}–${g.maxPlayers}`)),
            h('div', { class: 'gc-body' },
              g.genre ? h('div', { class: 'gc-genre' }, g.genre) : null,
              h('h3', {}, g.name),
              h('p', { class: 'tagline' }, g.tagline),
              h('p', { class: 'gc-desc' }, g.description),
              g.tags ? h('div', { class: 'gc-tags' }, g.tags.map((t) => h('span', { class: 'tag' }, t))) : null),
            h('div', { class: 'gc-actions' },
              h('button', { class: 'btn primary', onclick: () => createRoom(g.id) }, '＋ Create room'),
              h('button', { class: 'btn ghost', onclick: () => showRules(g) }, '📖 How to play')))
        )
      );
    });

  function refreshPublicRooms() {
    if (!$('#home').classList.contains('hidden')) {
      socket.emit('rooms:list', (list) => {
        const box = $('#public-rooms');
        if (!list || !list.length) {
          return box.replaceChildren(h('div', { class: 'empty' },
            h('div', { class: 'empty-icon' }, '🛋️'),
            h('div', {}, h('b', {}, 'No open rooms right now.'), h('p', { class: 'muted' }, 'Create one above and tick “List rooms I create in Open rooms” so others can find it.'))));
        }
        box.replaceChildren(
          ...list.map((r) =>
            h('button', { class: `room-item g-${r.gameId}`, onclick: () => joinRoom(r.code) },
              h('span', { class: 'ri-icon' }, r.icon),
              h('span', { class: 'ri-main' }, h('b', {}, r.gameName), h('span', { class: 'muted' }, `${r.host}'s room · ${r.code}`)),
              h('span', { class: 'pill' }, `👥 ${r.players}/${r.maxPlayers}`),
              h('span', { class: 'pill ' + (r.phase === 'lobby' ? 'ok' : 'busy') }, r.phase === 'lobby' ? '● waiting' : '● playing'),
              h('span', { class: 'ri-join' }, 'Join →'))
          )
        );
      });
    }
  }
  setInterval(refreshPublicRooms, 5000);
  socket.on('connect', refreshPublicRooms);

  $('#join-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $('#code-input').value.trim().toUpperCase();
    if (code) joinRoom(code);
  });

  function createRoom(gameId) {
    if (needName()) return;
    socket.emit('room:create', { gameId, name: me.name, color: me.color, isPublic: $('#public-check').checked }, (res) => {
      if (res.error) return toast(res.error, 'error');
      saveSession(res.code, res.token);
    });
  }

  function joinRoom(code, token) {
    if (!token && needName()) return;
    socket.emit('room:join', { code, token, name: me.name, color: me.color }, (res) => {
      if (res.error) {
        toast(res.error, 'error');
        if (session && session.code === code) saveSession(null);
        if (token || !room) showHome();
        return;
      }
      saveSession(res.code, res.token);
    });
  }

  function saveSession(code, token) {
    session = code ? { code, token } : null;
    store.set('session', session);
  }

  // ------------------------------------------------------------------ screens
  function showHome() {
    if (client) { client.destroy(); client = null; }
    room = null;
    $('#room').classList.add('hidden');
    $('#home').classList.remove('hidden');
    $('#chat-log').replaceChildren();
    history.replaceState(null, '', location.pathname);
    document.title = 'GameHub';
    refreshPublicRooms();
  }

  function leaveRoom() {
    socket.emit('room:leave');
    saveSession(null);
    showHome();
  }
  $('#leave-btn').addEventListener('click', leaveRoom);

  const inviteLink = () => `${location.origin}${location.pathname}?room=${room.code}`;
  function copy(text, label) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
      .then(() => toast(`${label} copied!`, 'ok'))
      .catch(() => prompt('Copy this:', text));
  }
  // Invite window: the room code is the main way to join; the link is optional.
  function showInvite() {
    if (!room) return;
    const site = `${location.origin}${location.pathname}`.replace(/\/$/, '');
    const isLocal = /^(localhost|127\.|\[::1\])/.test(location.hostname);
    const localNote = isLocal
      ? h('div', { class: 'invite-warn' },
          h('b', {}, '⚠️ You opened GameHub as “localhost”, so friends can’t use that address.'),
          h('div', { class: 'lan-list' }, 'Same Wi-Fi: ', h('span', { class: 'muted' }, 'loading…')))
      : null;
    if (isLocal) {
      fetch('api/info').then((r) => r.json()).then(({ lan }) => {
        const box = localNote.querySelector('.lan-list');
        box.replaceChildren('Same Wi-Fi: ', ...(lan.length ? lan.map((u) => h('button', { class: 'btn ghost small-btn', onclick: () => copy(u, 'Address') }, u)) : [h('span', { class: 'muted' }, 'not connected to a network')]));
      }).catch(() => {});
    }
    const message = `Join my ${room.game.name} game on GameHub!\n1. Open ${site}\n2. Enter room code: ${room.code}`;
    const close = () => modal.remove();
    const modal = h('div', { class: 'modal-bg', onclick: (e) => e.target === modal && close() },
      h('div', { class: 'modal card invite' },
        h('button', { class: 'modal-x', onclick: close, title: 'Close' }, '✕'),
        h('h2', {}, '👋 Invite friends'),
        h('p', { class: 'muted' }, 'Friends join with the room code: no link needed.'),
        h('div', { class: 'big-code', title: 'Click to copy', onclick: () => copy(room.code, 'Room code') },
          [...room.code].map((c) => h('span', {}, c))),
        h('div', { class: 'row center' }, h('button', { class: 'btn primary big', onclick: () => copy(room.code, 'Room code') }, '📋 Copy room code')),
        h('ol', { class: 'invite-steps' },
          h('li', {}, 'Your friend opens ', h('b', {}, site), ' ', h('button', { class: 'btn ghost small-btn', onclick: () => copy(site, 'Website address') }, 'Copy')),
          h('li', {}, 'Types a nickname and enters the code ', h('b', { class: 'code-inline' }, room.code), ' in “Got a room code?”'),
          h('li', {}, 'Clicks ', h('b', {}, 'Join →'), ' and they’re in!')),
        localNote,
        h('div', { class: 'invite-alt' },
          h('button', { class: 'btn ghost', onclick: () => copy(message, 'Invite message') }, '💬 Copy invite message'),
          h('button', { class: 'btn ghost', onclick: () => copy(inviteLink(), 'Direct link') }, '🔗 Copy direct link (optional)'))));
    document.body.append(modal);
    const onEsc = (e) => { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onEsc); } };
    document.addEventListener('keydown', onEsc);
  }
  window.UI.showInvite = showInvite;
  $('#copy-link').addEventListener('click', showInvite);
  $('#copy-code').addEventListener('click', () => room && copy(room.code, 'Room code'));
  $('#rules-btn').addEventListener('click', () => room && showRules(room.game));

  // ------------------------------------------------------------------ room state
  const ctx = {
    root: $('#game'),
    me: () => room && room.players.find((p) => p.id === room.you),
    room: () => room,
    isHost: () => room && room.hostId === room.you,
    serverNow: () => Date.now() + clockOffset,
    action: (a, cb) => socket.emit('game:action', a, (r) => { if (r && r.error) toast(r.error, 'error'); cb && cb(r); }),
    start: () => socket.emit('room:start', (r) => r && r.error && toast(r.error, 'error')),
    settings: (s) => socket.emit('room:settings', s),
    bot: (remove) => socket.emit('room:bot', { remove }, (r) => r && r.error && toast(r.error, 'error')),
    setChatPlaceholder: (t) => { $('#chat-input').placeholder = t; },
    playerName: (id) => (room && room.players.find((p) => p.id === id) || {}).name || '?',
    toast,
    sound,
  };

  socket.on('room:state', (rs) => {
    const first = !room || room.code !== rs.code;
    room = rs;
    if (rs.state && rs.state.serverNow) clockOffset = rs.state.serverNow - Date.now();
    if (first) {
      $('#home').classList.add('hidden');
      $('#room').classList.remove('hidden');
      history.replaceState(null, '', `?room=${rs.code}`);
      document.title = `${rs.game.name} · ${rs.code}`;
    }
    $('#room').dataset.game = rs.gameId;
    $('#room-code').textContent = rs.code;
    $('#room-title').textContent = `${rs.game.icon} ${rs.game.name}`;
    if (!client || client.gameId !== rs.gameId) {
      if (client) client.destroy();
      ctx.root.replaceChildren();
      const factory = window.GameClients[rs.gameId];
      client = factory ? factory(ctx) : null;
      if (client) client.gameId = rs.gameId;
    }
    renderPlayers();
    if (client) client.update(rs);
  });

  socket.on('game:event', (e) => client && client.event(e));

  socket.on('room:kicked', ({ reason }) => {
    toast(reason || 'You left the room', 'warn');
    saveSession(null);
    showHome();
  });

  function renderPlayers() {
    const st = room.state || {};
    const badges = st.badges || {};
    const playing = st.phase && st.phase !== 'lobby';
    const list = room.players.slice();
    if (playing) list.sort((a, b) => b.score - a.score);
    const isHost = room.hostId === room.you;
    $('#player-count').textContent = `${room.players.filter((p) => p.connected).length}/${room.game.maxPlayers}`;
    // a game can replace the list with its own rows during play (e.g. anonymous seats + bricks left)
    if (Array.isArray(st.roster)) {
      $('#players').replaceChildren(
        ...st.roster.map((r) =>
          h('li', { class: 'player' + (r.you ? ' me' : '') + (r.active ? ' active-turn' : '') },
            h('span', { class: 'rank' }, ''),
            h('span', { class: 'avatar', style: `background:${r.color}` }, '?'),
            h('span', { class: 'pname' },
              h('span', { class: 'n' }, r.name, r.you ? ' (you)' : ''),
              h('span', { class: 'score' }, r.sub || '')),
            h('span', { class: 'badge' }, r.badge || ''))));
      return;
    }
    $('#players').replaceChildren(
      ...list.map((p, i) =>
        h('li', { class: 'player' + (p.connected ? '' : ' offline') + (p.id === room.you ? ' me' : '') + (badges[p.id] === '✅' ? ' guessed' : '') },
          h('span', { class: 'rank' }, playing ? ((p.score > 0 && ['🥇', '🥈', '🥉'][i]) || `#${i + 1}`) : ''),
          h('span', { class: 'avatar', style: `background:${p.color}` }, p.name.slice(0, 1).toUpperCase()),
          h('span', { class: 'pname' },
            h('span', { class: 'n' }, p.name, p.id === room.you ? ' (you)' : '', p.id === room.hostId ? ' 👑' : ''),
            h('span', { class: 'score' }, `${p.score} pts`)),
          h('span', { class: 'badge' }, badges[p.id] || (p.connected ? '' : '📴')),
          isHost && p.id !== room.you
            ? h('button', { class: 'kick', title: `Remove ${p.name}`, onclick: () => (p.bot || confirm(`Remove ${p.name} from the room?`)) && socket.emit('room:kick', p.id) }, '✕')
            : null)
      )
    );
  }

  // ------------------------------------------------------------------ chat
  const chatLog = $('#chat-log');
  socket.on('chat', (m) => {
    const atBottom = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight < 40;
    let line;
    if (m.kind === 'chat' || m.kind === 'secret') {
      const mine = room && m.from === room.you;
      line = h('div', { class: 'msg ' + m.kind + (mine ? ' mine' : '') },
        h('span', { class: 'msg-av', style: `background:${m.color}` }, String(m.name).replace(/^👻 /, '').slice(0, 1).toUpperCase()),
        h('span', { class: 'msg-body' }, h('b', { style: `color:${m.color}` }, m.name), h('span', {}, m.text)));
    } else {
      line = h('div', { class: 'msg ' + m.kind }, m.text);
    }
    chatLog.append(line);
    while (chatLog.children.length > 200) chatLog.firstChild.remove();
    if (atBottom || m.from === (room && room.you)) chatLog.scrollTop = chatLog.scrollHeight;
    if (m.kind === 'correct') sound('correct');
  });

  $('#chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#chat-input');
    const text = input.value.trim();
    if (!text) return;
    socket.emit('chat', text);
    input.value = '';
  });

  // ------------------------------------------------------------------ connection
  socket.on('disconnect', () => room && $('#conn-banner').classList.remove('hidden'));
  socket.on('connect', () => {
    $('#conn-banner').classList.add('hidden');
    // rejoin automatically after a network hiccup or page reload
    const urlCode = new URLSearchParams(location.search).get('room');
    if (session && (room || urlCode === session.code)) joinRoom(session.code, session.token);
    else if (urlCode && !room) {
      $('#code-input').value = urlCode.toUpperCase();
      if (me.name) joinRoom(urlCode.toUpperCase());
      else { toast('Pick a nickname, then press Join', 'ok'); nameInput.focus(); }
    }
  });
})();
