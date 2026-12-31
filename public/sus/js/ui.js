// Menus, lobby, HUD, overlays and transitions.
const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  const DEFAULTS = { name: 'Player', color: 0, map: 'ship', players: 8, impostors: 2, role: 'random', tasks: 5, killCd: 25, discuss: 15, vote: 45, speed: 1, confirmEjects: true, sheriff: true, cameras: true, shapeshift: true, chaos: false, powers: false, view: 'top', powerCuts: true, clues: true, lookSpeed: 1, volume: 0.7, memes: false, motion: Station.enabled, cos: NO_COS };
  let settings = { ...DEFAULTS };
  let mapIsOpen = false, mapSab = false, mapRaf = 0, schematic = null, schematicFor = null;
  let hudCache = {};
  let lobby = null, lobbyUrls = [], lobbyOpen = false, lobbyCode = '', joining = false;

  function load() {
    try { const s = JSON.parse(localStorage.getItem('susStationSettings') || '{}'); settings = { ...DEFAULTS, ...s }; } catch (e) { settings = { ...DEFAULTS }; }
    settings.cos = cleanCos(settings.cos);
    // First visit: use the name already typed for the other games on this site.
    if (settings.name === DEFAULTS.name) { try { settings.name = (localStorage.getItem('name') || '').trim().slice(0, 12) || DEFAULTS.name; } catch (e) { /* storage optional */ } }
  }
  function save() { try { localStorage.setItem('susStationSettings', JSON.stringify(settings)); } catch (e) { /* storage optional */ } }
  // First person needs a mouse to look around with and a browser that can draw in 3D.
  let has3d = null;
  function can3d() {
    if (has3d == null) {
      has3d = false;
      try { has3d = !!window.FP && matchMedia('(any-pointer: fine)').matches && !matchMedia('(pointer: coarse)').matches && !!document.createElement('canvas').getContext('webgl2'); } catch (e) { /* no 3D */ }
    }
    return has3d;
  }
  const canPlayOnline = () => location.protocol === 'http:' || location.protocol === 'https:';

  // ---------------- menu ----------------
  const SLIDERS = [
    ['players', 'Players', 4, 10, 1, (v) => v],
    ['impostors', 'Impostors', 1, 3, 1, (v) => v],
    ['tasks', 'Tasks each', 3, 8, 1, (v) => v],
    ['killCd', 'Kill cooldown', 15, 45, 5, (v) => v + 's'],
    ['discuss', 'Discussion', 0, 60, 5, (v) => v + 's'],
    ['vote', 'Voting time', 15, 120, 15, (v) => v + 's'],
    ['speed', 'Walk speed', 0.75, 1.5, 0.25, (v) => v + 'x'],
  ];

  function buildSliders(box, values, onChange, disabled) {
    box.innerHTML = '';
    SLIDERS.forEach(([key, label, min, max, step, fmt]) => {
      const row = document.createElement('label');
      row.className = 'opt-row';
      row.dataset.key = key;
      row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${values[key]}" ${disabled ? 'disabled' : ''}><b>${fmt(values[key])}</b>`;
      const inp = row.querySelector('input'), out = row.querySelector('b');
      inp.oninput = () => { out.textContent = fmt(+inp.value); onChange(key, +inp.value); };
      box.appendChild(row);
    });
  }
  function impNote(n, imps) {
    const max = maxImpostors(n);
    return imps > max ? `With ${n} players only ${max} impostor${max > 1 ? 's' : ''} will be used.` : '';
  }

  // A small plan of a map for the picker: floors in their room colours on the map's own ground.
  const previews = {};
  function mapPreview(m) {
    if (previews[m.id]) return previews[m.id];
    const S = 3, c = document.createElement('canvas');
    c.width = m.cols * S; c.height = m.rows * S;
    const g = c.getContext('2d');
    g.fillStyle = { snow: '#9fb3c8', lava: '#1f0b07' }[m.theme.space] || '#05060f';
    g.fillRect(0, 0, c.width, c.height);
    for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
      const t = m.grid[m.idx(x, y)];
      if (!t) continue;
      const ri = m.roomIndex[m.idx(x, y)];
      const base = ri >= 0 ? m.rooms[ri].floor : m.theme.corridor;
      g.fillStyle = t === 2 ? lighten(base, -0.35) : lighten(base, 0.1);
      g.fillRect(x * S, y * S, S, S);
    }
    return (previews[m.id] = c.toDataURL());
  }
  function buildMapPicker(box, current, onPick, disabled) {
    box.innerHTML = '';
    for (const m of MAP_LIST) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'map-card' + (m.id === (MAPS[current] ? current : MAP_LIST[0].id) ? ' sel' : '');
      b.title = m.name;
      b.disabled = !!disabled;
      b.innerHTML = `<img alt=""><span>${esc(m.short)}</span>`;
      b.querySelector('img').src = mapPreview(m);
      b.onclick = () => {
        box.querySelectorAll('.map-card').forEach((x) => x.classList.toggle('sel', x === b));
        Sound.play('click');
        onPick(m.id);
      };
      box.appendChild(b);
    }
  }

  function buildMenu() {
    $('opt-name').value = settings.name;
    $('opt-name').oninput = (e) => { settings.name = e.target.value.trim().slice(0, 12) || 'Player'; save(); };
    const sw = $('opt-colors');
    sw.innerHTML = '';
    COLORS.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (i === settings.color ? ' sel' : '');
      b.style.setProperty('--c', c.main);
      b.title = c.name;
      b.onclick = () => { settings.color = i; save(); sw.querySelectorAll('.swatch').forEach((x, k) => x.classList.toggle('sel', k === i)); updatePreview(); Sound.play('click'); };
      sw.appendChild(b);
    });
    updatePreview();
    buildMapPicker($('opt-map'), settings.map, (id) => { settings.map = id; save(); });
    buildSliders($('opt-sliders'), settings, (key, v) => {
      settings[key] = v; save();
      $('imp-note').textContent = impNote(settings.players, settings.impostors);
    });
    const roleBox = $('opt-role');
    roleBox.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('sel', b.dataset.v === settings.role);
      b.onclick = () => { settings.role = b.dataset.v; save(); roleBox.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b)); Sound.play('click'); };
    });
    const ce = $('opt-confirm');
    ce.checked = settings.confirmEjects;
    ce.onchange = () => { settings.confirmEjects = ce.checked; save(); };
    const sh = $('opt-sheriff');
    sh.checked = settings.sheriff;
    sh.onchange = () => { settings.sheriff = sh.checked; save(); };
    const cm = $('opt-cameras');
    cm.checked = settings.cameras;
    cm.onchange = () => { settings.cameras = cm.checked; save(); };
    const ss = $('opt-shapeshift');
    ss.checked = settings.shapeshift;
    ss.onchange = () => { settings.shapeshift = ss.checked; save(); };
    // Chaos mode deals roles at random and tells nobody, so there's no role to pick and no Sheriff.
    const ch = $('opt-chaos');
    const syncChaos = () => {
      roleBox.classList.toggle('off', settings.chaos);
      sh.closest('.opt-row').classList.toggle('off', settings.chaos);
    };
    ch.checked = settings.chaos;
    ch.onchange = () => { settings.chaos = ch.checked; save(); syncChaos(); Sound.play('click'); };
    syncChaos();
    const pw = $('opt-powers');
    pw.checked = settings.powers;
    pw.onchange = () => { settings.powers = pw.checked; save(); Sound.play('click'); };
    const vw = $('opt-view');
    vw.checked = settings.view === 'first' && can3d();
    vw.disabled = !can3d();
    vw.closest('.opt-row').classList.toggle('off', !can3d());
    const pc = $('opt-cuts');
    const cl = $('opt-clues');
    const syncCuts = () => [pc, cl].forEach((x) => x.closest('.opt-row').classList.toggle('hidden', !vw.checked));
    vw.onchange = () => { settings.view = vw.checked ? 'first' : 'top'; save(); syncCuts(); Sound.play('click'); };
    pc.checked = settings.powerCuts;
    pc.onchange = () => { settings.powerCuts = pc.checked; save(); Sound.play('click'); };
    cl.checked = settings.clues;
    cl.onchange = () => { settings.clues = cl.checked; save(); Sound.play('click'); };
    syncCuts();
    Input.look.speed = +settings.lookSpeed || 1;
    const vol = $('opt-volume');
    vol.value = settings.volume;
    vol.oninput = () => { settings.volume = +vol.value; Sound.setVolume(settings.volume); save(); };
    Sound.setVolume(settings.volume);
    const mm = $('opt-memes');
    mm.checked = !!settings.memes;
    mm.onchange = () => { settings.memes = mm.checked; Sound.memes = settings.memes; save(); };
    Sound.memes = !!settings.memes;
    const mo = $('opt-motion');
    mo.checked = !!settings.motion;
    mo.onchange = () => { settings.motion = mo.checked; Station.enabled = settings.motion; save(); };
    Station.enabled = !!settings.motion;
    $('imp-note').textContent = impNote(settings.players, settings.impostors);
    $('friends-row').classList.toggle('hidden', !canPlayOnline());
    $('online-note').classList.toggle('hidden', canPlayOnline());
  }
  function updatePreview() { $('preview-avatar').src = avatarURL(settings.color, { cos: settings.cos, pet: true }); }

  function hideAll() {
    ['menu', 'lobby', 'join', 'intro', 'meeting-splash', 'meeting', 'eject', 'kill-overlay', 'end', 'pause', 'howto', 'wardrobe'].forEach((id) => $(id).classList.add('hidden'));
    $('hud').classList.add('hidden');
    closeMap();
    TaskUI.close();
    hideEject();
    KillFX.stop();
    closeShiftPicker();
    lobbyOpen = false;
  }

  function showMenu(message) {
    hideAll();
    Client.stop();
    RemoteNet.close();
    $('menu').classList.remove('hidden');
    $('menu-status').textContent = message || '';
    buildMenu();
  }

  function playSolo() {
    Sound.unlock();
    Sound.play('click');
    RemoteNet.close();
    hideAll();
    Input.reset();
    hudCache = {};
    Client.begin('solo', LocalNet);
    LocalNet.start({ ...settings, view: can3d() ? settings.view : 'top' });
  }

  // ---------------- lobby (LAN play) ----------------
  function createLobby() {
    Sound.unlock();
    Sound.play('click');
    hideAll();
    Client.begin('online', RemoteNet);
    lobby = null;
    lobbyCode = '';
    showLobby();
    $('lobby-status').textContent = 'Creating your lobby…';
    RemoteNet.connect({ name: settings.name, color: settings.color, cos: settings.cos }, { type: 'create' });
  }
  function openJoin(code) {
    Sound.unlock();
    Sound.play('click');
    $('join').classList.remove('hidden');
    $('join-error').textContent = '';
    $('join-go').disabled = false;
    const inp = $('join-code');
    inp.value = (code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    setTimeout(() => inp.focus(), 50);
  }
  function closeJoin() {
    $('join').classList.add('hidden');
    if (joining) { joining = false; RemoteNet.close(); Client.stop(); }
  }
  function joinLobby() {
    const code = $('join-code').value.toUpperCase().replace(/[^A-Z]/g, '');
    if (code.length !== 4) { $('join-error').textContent = 'Room codes have 4 letters.'; Sound.play('error'); return; }
    $('join-error').textContent = 'Joining…';
    $('join-go').disabled = true;
    joining = true;
    lobby = null;
    Client.begin('online', RemoteNet);
    RemoteNet.connect({ name: settings.name, color: settings.color, cos: settings.cos }, { type: 'join', code });
  }
  function onJoinError(reason) {
    joining = false;
    RemoteNet.close();
    Client.stop();
    if ($('join').classList.contains('hidden')) return showMenu(reason);
    $('join-error').textContent = reason;
    $('join-go').disabled = false;
    Sound.play('error');
  }
  function showLobby() {
    hideAll();
    if (Client.mode === 'online') { Client.players = []; Client.me = null; Client.state = 'menu'; }
    lobbyOpen = true;
    $('lobby').classList.remove('hidden');
    renderLobby();
  }
  function onWelcome(msg) {
    lobbyUrls = msg.urls || [];
    lobbyCode = msg.code;
    if (joining) { joining = false; Sound.play('fixed'); }
    if (!lobbyOpen) showLobby(); else renderLobby();
  }
  function onLobby(msg) {
    lobby = msg;
    if (lobbyOpen) renderLobby();
  }
  function onDisconnect() {
    if (joining) return onJoinError('Couldn\'t reach the game server.');
    if (Client.mode === 'online' || lobbyOpen) showMenu('Lost connection to the game server.');
  }
  function lobbyMe() { return lobby && lobby.players.find((p) => p.cid === RemoteNet.cid); }

  function renderLobby() {
    const urls = lobbyUrls.length ? lobbyUrls : [`${location.origin}/sus/`];
    $('lobby-code').innerHTML = lobbyCode ? [...lobbyCode].map((ch) => `<span>${esc(ch)}</span>`).join('') : '<em>…</em>';
    $('lobby-addr').innerHTML = `Friends open <b>${esc(urls[0])}</b>, click <b>Join lobby</b> and type this code.`;
    if (!lobby) return;
    const me = lobbyMe();
    const host = !!me && me.host;
    const list = $('lobby-list');
    list.innerHTML = '';
    for (const p of lobby.players) {
      const row = document.createElement('div');
      row.className = 'lobby-player' + (p.cid === RemoteNet.cid ? ' me' : '');
      row.appendChild(avatarImg(p.color, { cos: p.cos }));
      row.insertAdjacentHTML('beforeend', `<span class="lp-name">${esc(p.name)}${p.cid === RemoteNet.cid ? ' <small>(you)</small>' : ''}</span>${p.host ? '<span class="lp-host">HOST</span>' : ''}${p.playing && lobby.inGame ? '<span class="lp-tag">in game</span>' : ''}`);
      list.appendChild(row);
    }
    const s = lobby.settings;
    const bots = Math.max(0, s.players - lobby.players.length);
    $('lobby-count').textContent = `${lobby.players.length} joined${bots ? ` + ${bots} bot${bots > 1 ? 's' : ''}` : ''}`;

    const nameInp = $('lobby-name');
    if (document.activeElement !== nameInp && me) nameInp.value = me.name;
    const taken = new Set(lobby.players.filter((p) => p.cid !== RemoteNet.cid).map((p) => p.color));
    const sw = $('lobby-colors');
    sw.innerHTML = '';
    COLORS.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (me && me.color === i ? ' sel' : '') + (taken.has(i) ? ' taken' : '');
      b.style.setProperty('--c', c.main);
      b.title = taken.has(i) ? `${c.name} (taken)` : c.name;
      b.disabled = taken.has(i);
      b.onclick = () => { settings.color = i; save(); RemoteNet.raw({ type: 'profile', color: i }); Sound.play('click'); };
      sw.appendChild(b);
    });

    buildMapPicker($('lobby-map'), s.map, (id) => RemoteNet.raw({ type: 'settings', settings: { map: id } }), !host);
    const box = $('lobby-sliders');
    const dragging = box.contains(document.activeElement);
    if (!dragging || box.dataset.host !== String(host)) {
      buildSliders(box, s, (key, v) => RemoteNet.raw({ type: 'settings', settings: { [key]: v } }), !host);
      box.dataset.host = String(host);
    }
    $('lobby-imp-note').textContent = impNote(Math.max(s.players, lobby.players.length), s.impostors);
    const ce = $('lobby-confirm');
    ce.checked = s.confirmEjects;
    ce.disabled = !host;
    const sh = $('lobby-sheriff');
    sh.checked = s.sheriff;
    sh.disabled = !host;
    const cm = $('lobby-cameras');
    cm.checked = s.cameras;
    cm.disabled = !host;
    const ss = $('lobby-shapeshift');
    ss.checked = s.shapeshift;
    ss.disabled = !host;
    const ch = $('lobby-chaos');
    ch.checked = !!s.chaos;
    ch.disabled = !host;
    sh.closest('.opt-row').classList.toggle('off', !!s.chaos);
    const pw = $('lobby-powers');
    pw.checked = !!s.powers;
    pw.disabled = !host;
    const vw = $('lobby-view');
    vw.checked = s.view === 'first';
    vw.disabled = !host;
    const pc = $('lobby-cuts');
    pc.checked = s.powerCuts !== false;
    pc.disabled = !host;
    const cl = $('lobby-clues');
    cl.checked = s.clues !== false;
    cl.disabled = !host;
    [pc, cl].forEach((x) => x.closest('.opt-row').classList.toggle('hidden', s.view !== 'first'));
    const flat = s.view === 'first' ? lobby.players.filter((p) => !p.can3d) : [];
    $('lobby-host-note').textContent = host ? '' : '(the host picks these)';

    const start = $('lobby-start');
    start.classList.toggle('hidden', !host);
    start.disabled = lobby.inGame || flat.length > 0;
    let status = '';
    if (lobby.inGame) status = me && me.playing ? 'Your game is still running.' : 'A round is in progress. You\'ll join the next one.';
    else if (flat.length) status = `First person needs a computer with a mouse. ${flat.map((p) => p.name).join(' and ')} can't play it${host ? ': turn it off to start' : ''}.`;
    else if (!host) status = 'Waiting for the host to start the game…';
    else status = lobby.players.length === 1 ? 'Tell your friends the room code, then press Start when everyone is in.' : 'Everyone ready? Press Start.';
    $('lobby-status').textContent = status;
  }

  // ---------------- intro ----------------
  function showIntro() {
    hideAll();
    hudCache = {};
    const me = Client.me;
    const imp = Client.role === 'imp', sheriff = Client.sheriff, chaos = !!Client.settings.chaos;
    const nImp = Client.nImp;
    const team = imp ? Client.players.filter((p) => Client.team.has(p.id)) : Client.players.slice();
    const box = $('intro');
    box.className = 'screen intro ' + (chaos ? 'chaos' : imp ? 'imp' : sheriff ? 'sheriff' : 'crew');
    const sub = chaos ? `${nImp} impostor${nImp > 1 ? 's are' : ' is'} on board and nobody knows who. Not even ${nImp > 1 ? 'them' : 'the impostor'}. Press Q next to someone to find out if it's you.`
      : imp ? (nImp > 1 ? 'Work with your fellow impostor' + (nImp > 2 ? 's' : '') + '. Sabotage and eliminate the crew.' : 'Sabotage and eliminate the crew.')
      : sheriff ? `Shoot the impostor${nImp > 1 ? 's' : ''} with Q. Shoot a crewmate and you die instead.`
      : `${nImp} impostor${nImp > 1 ? 's are' : ' is'} hiding on board.`;
    box.innerHTML = `<div class="fog"></div><div class="intro-shh">ASSIGNING ROLES</div>
      <div class="intro-role hidden">${chaos ? '<div class="intro-mode">CHAOS MODE</div>' : ''}<div class="intro-title">${chaos ? '???' : imp ? 'IMPOSTOR' : sheriff ? 'SHERIFF' : 'CREWMATE'}</div>
      <div class="intro-sub">${sub}</div>${powerLine()}
      <div class="intro-team"></div><div class="intro-hint">${Client.mode === 'solo' ? 'Click to continue' : 'Get ready…'}</div></div>`;
    const teamEl = box.querySelector('.intro-team');
    const ordered = [me, ...team.filter((p) => p !== me)];
    ordered.forEach((p, i) => {
      const w = document.createElement('div');
      w.className = 'intro-member' + (p === me ? ' me' : '');
      w.style.animationDelay = (0.1 + i * 0.07) + 's';
      w.appendChild(avatarImg(p.color, { cos: p.cos }));
      w.insertAdjacentHTML('beforeend', `<span>${esc(p.name)}</span>`);
      teamEl.appendChild(w);
    });
    box.classList.remove('hidden', 'fade-out');
    // A heartbeat in the dark and a rising hiss, a cut to black, then the role lands with a hit.
    Sound.play('riser');
    Sound.play('heartbeat');
    setTimeout(() => { if (!box.classList.contains('hidden')) Sound.play('heartbeat'); }, 850);
    setTimeout(() => { if (!box.classList.contains('hidden')) box.querySelector('.intro-shh').classList.add('hidden'); }, 1850);
    setTimeout(() => {
      if (box.classList.contains('hidden')) return;
      box.querySelector('.intro-role').classList.remove('hidden');
      box.classList.add('revealed');
      Sound.play(imp || chaos ? 'braamImp' : 'braamCrew');
    }, 2000);
    box.onclick = () => {
      if (Client.mode === 'solo' && !box.querySelector('.intro-role').classList.contains('hidden')) Client.send({ t: 'skip' });
    };
  }
  function powerLine() {
    const P = Client.settings.powers && POWERS[Client.power];
    return P ? `<div class="intro-power">Your superpower: ${P.icon} ${P.name}<small>${P.desc} Press X.</small></div>` : '';
  }
  function endIntro() {
    const box = $('intro');
    if (box.classList.contains('hidden')) { $('hud').classList.remove('hidden'); return; }
    box.classList.add('fade-out');
    setTimeout(() => {
      box.classList.add('hidden'); box.classList.remove('fade-out');
      if (Client.state === 'play') $('hud').classList.remove('hidden');
    }, 350);
    if (Client.settings.chaos) UI.toast('Nobody knows who the impostor is. Press Q next to someone to find out if it\'s you!', '');
    else UI.toast(Client.role === 'imp' ? 'Sabotage and eliminate the crew. Don\'t get caught!' : 'Complete your tasks and find the impostor!', Client.role === 'imp' ? 'bad' : '');
    const P = Client.settings.powers && POWERS[Client.power];
    if (P) setTimeout(() => UI.toast(`${P.icon} Your superpower: ${P.name}. Press X to use it.`, 'good'), 1200);
  }

  // Chaos mode: the moment a player's knife works and they find out they're an impostor.
  let awakenT = 0;
  function showAwaken() {
    const box = $('awaken');
    const mates = Client.players.filter((p) => Client.team.has(p.id) && p !== Client.me);
    const name = (p) => `<b style="color:${nameColor(p.color)}">${esc(p.name)}</b>`;
    const perks = Client.settings.shapeshift ? 'Vents, sabotage and shapeshifting' : 'Vents and sabotage';
    box.innerHTML = `<div class="awaken-title">YOU ARE THE IMPOSTOR</div>
      <div class="awaken-sub">Your knife worked! ${perks} are unlocked.${mates.length ? `<br>Your fellow impostor${mates.length > 1 ? 's' : ''}: ${mates.map(name).join(', ')}` : ''}</div>`;
    box.classList.add('hidden');
    void box.offsetWidth;
    box.classList.remove('hidden');
    Sound.play('braamImp');
    clearTimeout(awakenT);
    awakenT = setTimeout(() => box.classList.add('hidden'), 4500);
  }

  // ---------------- heart sensor (first person) ----------------
  // The trace runs right to left. Each state has its own words and shape as well as its own colour.
  const trace = { v: new Array(110).fill(0), at: 0, last: 0 };
  function drawSensor() {
    const el = $('sensor'), h = Client.heart, on = !!h && Client.state === 'play' && Client.me.alive;
    if (hudCache.sensor !== on) { hudCache.sensor = on; el.classList.toggle('hidden', !on); trace.v.fill(0); }
    if (!on) return;
    const now = performance.now(), age = (now - Client.beatAt) / 1000, own = h.own > 0;
    const kind = h.flat ? 'flat' : h.race ? 'race' : own ? 'own' : h.near ? 'near' : 'none';
    const text = { flat: 'FLATLINE: A DEATH NEARBY', race: 'RACING HEART NEARBY', own: `YOUR HEART IS RACING: ${h.own}s`, near: h.near > 6 ? 'SOMEONE VERY CLOSE' : 'SOMEONE NEAR', none: 'NOBODY NEAR' }[kind];
    if (hudCache.heart !== kind + text) { hudCache.heart = kind + text; el.className = kind; el.querySelector('b').textContent = text; }
    // one heartbeat's shape: a small bump, a tall spike, a dip and a last bump
    const spike = (x, m) => Math.max(0, 1 - Math.abs(x - m) / 0.035), quick = kind === 'race';
    const beat = kind === 'flat' || kind === 'none' ? 0 : quick ? spike(age, 0.05) - spike(age, 0.1) * 0.8 + spike(age, 0.17) * 0.7 - spike(age, 0.22) * 0.5 : spike(age, 0.05) * 0.14 + spike(age, 0.13) - spike(age, 0.18) * 0.35 + spike(age, 0.3) * 0.2;
    trace.at += Math.min(0.1, (now - trace.last) / 1000) * 62; trace.last = now;
    while (trace.at >= 1) { trace.at--; trace.v.push(beat); trace.v.shift(); }
    const cv = el.querySelector('canvas'), g = cv.getContext('2d'), W = cv.width, H = cv.height, n = trace.v.length;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = getComputedStyle(el).color; g.lineWidth = kind === 'flat' ? 5 : 3; g.lineJoin = 'round';
    g.setLineDash(kind === 'none' ? [3, 9] : []);
    g.beginPath(); trace.v.forEach((v, i) => g.lineTo(i / (n - 1) * W, H * 0.6 - v * H * 0.5)); g.stroke();
  }

  // ---------------- kill overlay ----------------
  // how: 'knife', 'shot' (the Sheriff got you) or 'misfire' (you were the Sheriff; killer is who you aimed at).
  function showKilled(killer, how) {
    const msg = how === 'misfire' ? 'You shot an innocent crewmate. As a ghost you can still finish your tasks.'
      : how === 'specimen' ? 'The snake got you! As a ghost you can still finish your tasks.'
      : Client.role === 'imp' ? 'You are a ghost now, but you can still sabotage!'
      : 'You are a ghost now. Keep doing your tasks to help the crew!';
    KillFX.play($('kill-overlay'), killer, Client.me, () => { if (Client.state === 'play') toast(msg, ''); }, how === 'knife' ? null : how);
  }

  // ---------------- ejection ----------------
  let ejectRun = null;
  function showEject(player, line1, line2, clip, T, skippable) {
    hideEject();
    const box = $('eject');
    box.classList.remove('hidden');
    const cv = $('eject-canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth, H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const stars = Array.from({ length: 160 }, () => ({ x: Math.random() * W, y: Math.random() * H, z: Math.random() + 0.2 }));
    const text = $('eject-text');
    text.innerHTML = `<div class="l1"></div><div class="l2"></div><div class="eject-hint">${skippable ? 'Click to continue' : ''}</div>`;
    const l1 = text.querySelector('.l1'), l2 = text.querySelector('.l2'), hint = text.querySelector('.eject-hint');
    Sound.play('eject');
    // With meme sounds off, the verdict gets a sound of its own once the first line is typed out.
    const memeClip = Sound.memes ? clip : null;
    let ticked = 0, verdict = false;
    const CLIP_AT = 0.5;
    const flyT = Math.max(5, T - 1.2);
    const run = { clip: memeClip, done: false, onKey: null };
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.85)');
    ejectRun = run;
    const t0 = performance.now();
    const skip = () => { if (skippable && (performance.now() - t0) / 1000 > 1.2) Client.send({ t: 'skip' }); };
    run.onKey = (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); skip(); } };
    box.onclick = skip;
    window.addEventListener('keydown', run.onKey, true);
    let clipStarted = false, last = t0;
    const step = (now) => {
      if (run.done) return;
      const t = (now - t0) / 1000, dt = (now - last) / 1000;
      last = now;
      g.fillStyle = '#020309'; g.fillRect(0, 0, W, H);
      for (const s of stars) {
        s.x -= dt * 60 * s.z;
        if (s.x < 0) { s.x = W; s.y = Math.random() * H; }
        g.fillStyle = `rgba(255,255,255,${0.3 + s.z * 0.4})`;
        g.fillRect(s.x, s.y, s.z > 1 ? 2 : 1.3, s.z > 1 ? 2 : 1.3);
      }
      if (memeClip && !clipStarted && t >= CLIP_AT) { clipStarted = true; Sound.playClip(memeClip); }
      if (player) {
        const p = Math.min(1, t / flyT);
        g.save();
        g.translate(-80 + (W + 160) * p, H * 0.45 + Math.sin(t * 1.1) * 22);
        g.rotate(t * 1.3);
        drawCrew(g, 0, 20, player.color, { scale: 2.2, t, cos: player.cos });
        g.restore();
      }
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
      const typed = Math.floor(Math.max(0, t - 0.8) * 20);
      l1.textContent = line1.slice(0, typed);
      if (typed > line1.length + 8) l2.textContent = line2.slice(0, typed - line1.length - 8);
      const shown = Math.min(typed, line1.length) + Math.max(0, Math.min(line2.length, typed - line1.length - 8));
      if (shown > ticked) { if (shown % 2 === 0) Sound.play('tick'); ticked = shown; }
      if (!verdict && typed >= line1.length) {
        verdict = true;
        if (!memeClip) Sound.play(clip === 'ejectImp' ? 'verdictImp' : player ? 'verdictCrew' : 'heartbeat');
        if (clip === 'ejectImp') l1.classList.add('imp');
      }
      hint.classList.toggle('show', t > 2);
      if (t < T + 1.5) requestAnimationFrame(step);
      else hideEject();
    };
    requestAnimationFrame(step);
  }
  function hideEject() {
    const run = ejectRun;
    if (!run) return;
    ejectRun = null;
    run.done = true;
    if (run.clip) Sound.stopClip(run.clip);
    window.removeEventListener('keydown', run.onKey, true);
    $('eject').onclick = null;
    $('eject').classList.add('hidden');
  }

  // ---------------- end ----------------
  function showEnd({ winner, reason, won, roles, alive, sheriff, unaware = [] }) {
    $('hud').classList.add('hidden');
    hideEject();
    const box = $('end');
    const winners = Client.players.filter((p) => (winner === 'imp') === (roles[p.id] === 'imp'));
    const imps = Client.players.filter((p) => roles[p.id] === 'imp');
    const online = Client.mode === 'online';
    box.className = 'screen end ' + (won ? 'won' : 'lost') + ' ' + winner;
    box.innerHTML = `<div class="end-title">${won ? 'VICTORY' : 'DEFEAT'}</div>
      <div class="end-reason">${esc(reason)}</div>
      <div class="end-team"></div>
      ${unaware.includes(Client.myId) ? '<div class="end-twist">Plot twist: you were an impostor all along, and never found out!</div>' : ''}
      <div class="end-imps">The impostor${imps.length > 1 ? 's were' : ' was'}: ${imps.map((p) => `<b style="color:${nameColor(p.color)}">${esc(p.name)}</b>${unaware.includes(p.id) ? ' <small>(never found out)</small>' : ''}`).join(', ')}${sheriff != null ? ` · The Sheriff was <b style="color:${nameColor(Client.players[sheriff].color)}">${esc(Client.players[sheriff].name)}</b>` : ''}</div>
      <div class="end-buttons">${online
        ? '<button class="play-btn" id="end-again">Back to Lobby</button><button class="ghost-btn" id="end-menu">Leave</button>'
        : '<button class="play-btn" id="end-again">Play Again</button><button class="ghost-btn" id="end-menu">Main Menu</button>'}</div>`;
    const team = box.querySelector('.end-team');
    winners.forEach((p, i) => {
      const w = document.createElement('div');
      w.className = 'intro-member';
      w.style.animationDelay = (0.2 + i * 0.08) + 's';
      w.appendChild(avatarImg(p.color, { ghost: !alive[p.id], cos: p.cos }));
      w.insertAdjacentHTML('beforeend', `<span>${esc(p.name)}</span>`);
      team.appendChild(w);
    });
    box.querySelector('#end-again').onclick = online ? showLobby : playSolo;
    box.querySelector('#end-menu').onclick = () => showMenu();
    setTimeout(() => box.classList.remove('hidden'), 300);
  }

  // ---------------- shapeshift picker ----------------
  let shiftOpen = false;
  function openShiftPicker() {
    const grid = $('shift-grid');
    grid.innerHTML = '';
    for (const p of Client.players) {
      if (p === Client.me || !p.alive) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'shift-pick';
      b.appendChild(avatarImg(p.color, { cos: p.cos }));
      b.insertAdjacentHTML('beforeend', `<span>${esc(p.name)}</span>`);
      b.onclick = () => { Client.shift(p.id); closeShiftPicker(); };
      grid.appendChild(b);
    }
    $('shift-picker').classList.remove('hidden');
    shiftOpen = true;
    Sound.play('click');
  }
  function closeShiftPicker() {
    $('shift-picker').classList.add('hidden');
    shiftOpen = false;
  }

  // ---------------- toasts & room ----------------
  function toast(msg, kind = '') {
    const area = $('toast-area');
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.textContent = msg;
    area.appendChild(t);
    while (area.children.length > 3) area.removeChild(area.firstChild);
    setTimeout(() => t.classList.add('out'), 3400);
    setTimeout(() => t.remove(), 3900);
  }
  let roomTimer = 0;
  function showRoom(name) {
    const r = $('room-name');
    r.textContent = name;
    r.classList.add('show');
    clearTimeout(roomTimer);
    roomTimer = setTimeout(() => r.classList.remove('show'), 2200);
  }

  function joystick(j) {
    const el = $('joystick');
    if (!j) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.style.left = j.ox + 'px'; el.style.top = j.oy + 'px';
    $('joystick-knob').style.transform = `translate(${j.x}px, ${j.y}px)`;
  }

  // ---------------- HUD ----------------
  function setBtn(id, show, enabled, label) {
    const b = $(id);
    const key = id + (show ? 1 : 0) + (enabled ? 1 : 0) + (label || '');
    if (hudCache[id] === key) return;
    hudCache[id] = key;
    b.classList.toggle('hidden', !show);
    b.classList.toggle('enabled', !!enabled);
    if (label != null) b.querySelector('.lbl').textContent = label;
  }

  function updateHUD() {
    const me = Client.me;
    if (!me) return;
    const w = (Client.taskFrac * 100).toFixed(1) + '%';
    if (hudCache.bar !== w) { hudCache.bar = w; $('taskbar-fill').style.width = w; }
    const barLbl = Client.settings.chaos ? 'TOTAL TASKS · UPDATES AT MEETINGS' : 'TOTAL TASKS COMPLETED';
    if (hudCache.barLbl !== barLbl) { hudCache.barLbl = barLbl; $('taskbar').querySelector('span').textContent = barLbl; $('taskbar').classList.toggle('chaos', !!Client.settings.chaos); }

    const s = Client.sab;
    const listKey = Client.myTasks.map((t) => (t.done ? 1 : 0)).join('') + '|' + s.type + JSON.stringify(s.o2) + '|' + me.alive + Client.role + Client.sheriff;
    if (hudCache.list !== listKey) { hudCache.list = listKey; renderTaskList(); }

    const u = Client.useTarget;
    const isImp = Client.role === 'imp';
    const useLabel = !u ? 'USE' : u.kind === 'button' ? 'MEETING' : u.kind === 'sab' ? 'FIX' : u.kind === 'cams' ? 'CAMS' : 'USE';
    const useShow = isImp ? (me.alive && !!u && (u.kind === 'button' || u.kind === 'sab' || u.kind === 'cams')) : true;
    setBtn('act-use', useShow, !!u, useLabel);
    setBtn('act-sabotage', isImp, Client.canSabotage(), 'SABOTAGE');
    setBtn('act-cam', isImp && me.alive && Client.settings.cameras, !!Client.camTarget, 'CAMERA');
    const disguised = me.look >= 0;
    setBtn('act-shift', isImp && me.alive && Client.settings.shapeshift, disguised || (Client.shifts > 0 && !Client.myVent), disguised ? 'REVERT' : Client.shifts > 0 ? 'SHIFT' : 'USED');
    const lt = disguised && Client.lookT > 0 ? Client.lookT : '';
    if (hudCache.lt !== lt) { hudCache.lt = lt; $('act-shift').querySelector('.cd').textContent = lt; }
    if (shiftOpen && (Client.state !== 'play' || !me.alive || disguised)) closeShiftPicker();
    setBtn('act-vent', isImp && me.alive, !!Client.ventTarget, Client.myVent ? 'EXIT' : 'VENT');
    const sheriff = Client.sheriff;
    if (hudCache.sheriff !== sheriff) { hudCache.sheriff = sheriff; $('act-kill').classList.toggle('sheriff', sheriff); }
    setBtn('act-kill', Client.canSwing() && me.alive, Client.nearestKillTarget() && Client.killCd <= 0, sheriff ? 'SHOOT' : isImp ? 'KILL' : 'KILL?');
    const cd = Client.killCd > 0 ? Math.ceil(Client.killCd) : '';
    if (hudCache.cd !== cd) { hudCache.cd = cd; $('act-kill').querySelector('.cd').textContent = cd; }
    setBtn('act-report', me.alive, !!Client.nearestBody(), 'REPORT');
    const P = Client.settings.powers && POWERS[Client.power];
    if (P) {
      const camo = me.camo >= 0, spell = Client.power === 'hypno' && Client.hypno >= 0, on = Client.powerT > 0 || camo || spell;
      setBtn('act-power', me.alive, Client.canPower() && (camo || (!on && Client.powerCd <= 0)), camo ? 'UNHIDE' : spell ? 'SPELL SET' : P.label);
      if (hudCache.pwIcon !== P.icon) { hudCache.pwIcon = P.icon; $('act-power').querySelector('.pw-icon').textContent = P.icon; }
      $('act-power').classList.toggle('on', on && me.alive);
      const pcd = on ? (camo ? '' : Math.ceil(Client.powerT)) : Client.powerCd > 0 ? Math.ceil(Client.powerCd) : '';
      if (hudCache.pcd !== pcd) { hudCache.pcd = pcd; $('act-power').querySelector('.cd').textContent = pcd; }
    } else setBtn('act-power', false, false);
    const scd = isImp && !s.type && s.cd > 0 ? Math.ceil(s.cd) : '';
    if (hudCache.scd !== scd) { hudCache.scd = scd; $('act-sabotage').querySelector('.cd').textContent = scd; }

    let banner = '';
    if (s.type === 'reactor') banner = `☢ REACTOR MELTDOWN IN ${Math.max(0, Math.ceil(s.timer))}s`;
    else if (s.type === 'o2') banner = `⚠ OXYGEN DEPLETED IN ${Math.max(0, Math.ceil(s.timer))}s  (${(s.o2.o2_green ? 1 : 0) + (s.o2.o2_admin ? 1 : 0)}/2)`;
    else if (s.type === 'lights') banner = '💡 LIGHTS SABOTAGED';
    else if (Client.cut) banner = '🔌 POWER CUT';
    else if (s.type === 'specimen') banner = `🐍 GIANT SNAKE LOOSE — contain it in ${MAP.sabRooms('specimen')} (${Math.max(0, Math.ceil(s.timer))}s)`;
    if (hudCache.banner !== banner) {
      hudCache.banner = banner;
      $('sabotage-banner').textContent = banner;
      $('sabotage-banner').classList.toggle('hidden', !banner);
    }
    drawSensor();
    // First person: the flashlight's battery.
    const torch = Client.firstPerson() && me.alive ? `${me.torch ? 1 : 0}${Client.charge < 0.2 ? 1 : 0}${Client.canTorch() ? 1 : 0}|${Math.round(Client.charge * 100)}` : '';
    if (hudCache.torch !== torch) {
      hudCache.torch = torch;
      const el = $('torch');
      el.classList.toggle('hidden', !torch);
      el.classList.toggle('on', torch[0] === '1'); el.classList.toggle('low', torch[1] === '1'); el.classList.toggle('off', torch[2] === '0');
      el.querySelector('i').style.width = torch.split('|')[1] + '%';
    }
    updateVentArrows();
  }

  function renderTaskList() {
    const me = Client.me;
    const box = $('tasklist-items');
    let html = '';
    const s = Client.sab;
    if (s.type && me.alive) {
      const sabText = { lights: `${MAP.sabRooms('lights')}: Fix Lights`, reactor: `${MAP.sabRooms('reactor')}: Stop Meltdown`, o2: `Oxygen: Enter code (${(s.o2.o2_green ? 1 : 0) + (s.o2.o2_admin ? 1 : 0)}/2)`, specimen: `${MAP.sabRooms('specimen')}: Contain the specimen` }[s.type];
      html += `<div class="task sab">${sabText}</div>`;
    }
    const chaos = !!Client.settings.chaos;
    if (Client.role === 'imp') html += chaos ? `<div class="task imp-note">You're an impostor! Sabotage and eliminate the crew.<br><small>Your tasks don't count any more:</small></div>`
      : `<div class="task imp-note">Sabotage and eliminate the crew.<br><small>Fake tasks:</small></div>`;
    else if (!me.alive) html += `<div class="task ghost-note">You're a ghost. Finish your tasks to help the crew win!</div>`;
    else if (Client.sheriff) html += `<div class="task sheriff-note">You're the Sheriff. Shoot impostors with Q, but shoot a crewmate and you die.</div>`;
    else if (chaos) html += `<div class="task chaos-note">Chaos mode: you might be the impostor. Press Q next to someone to find out.</div>`;
    for (const t of Client.myTasks) {
      html += `<div class="task ${t.done ? 'done' : ''} ${Client.role === 'imp' ? 'fake' : ''}">${t.station.room}: ${TASK_INFO[t.station.type].name}</div>`;
    }
    box.innerHTML = html;
  }

  let ventKey = '';
  function updateVentArrows() {
    const box = $('vent-arrows');
    const key = Client.myVent || '';
    if (key === ventKey) {
      if (key) positionVentArrows();
      return;
    }
    ventKey = key;
    box.innerHTML = '';
    if (!key) return;
    MAP.ventById[key].links.forEach((id, i) => {
      const b = document.createElement('button');
      b.className = 'vent-arrow';
      b.dataset.id = id;
      b.innerHTML = `<span>➜</span><small>${i + 1} · ${MAP.ventById[id].room}</small>`;
      b.onclick = () => Client.ventTo(id);
      box.appendChild(b);
    });
    positionVentArrows();
  }
  function positionVentArrows() {
    const v = MAP.ventById[Client.myVent], first = Client.firstPerson();
    // In first person the arrows ring the middle of the screen, with straight ahead at the top.
    const c = first ? { x: window.innerWidth / 2, y: window.innerHeight * 0.55 } : Renderer.toScreen(v.x, v.y);
    const items = [...document.querySelectorAll('.vent-arrow')].map((b) => {
      const o = MAP.ventById[b.dataset.id];
      const a = Math.atan2(o.y - v.y, o.x - v.x) - (first ? Input.look.yaw + Math.PI / 2 : 0);
      return { b, a, pos: angleTo(0, a) };
    }).sort((p, q) => p.a - q.a);
    const GAP = 0.85;
    for (let i = 1; i < items.length; i++) {
      const diff = items[i].pos - items[i - 1].pos;
      if (diff < GAP) { items[i - 1].pos -= (GAP - diff) / 2; items[i].pos += (GAP - diff) / 2; }
    }
    for (const { b, a, pos } of items) {
      b.style.left = (c.x + Math.cos(pos) * 120) + 'px';
      b.style.top = (c.y + Math.sin(pos) * 120) + 'px';
      b.querySelector('span').style.transform = `rotate(${a}rad)`;
    }
  }

  // ---------------- map ----------------
  function buildSchematic() {
    // A dark holographic floor plan: faint cyan floors, a fine grid, glowing walls and small caps labels.
    const S = 10;
    const c = document.createElement('canvas');
    c.width = MAP.cols * S; c.height = MAP.rows * S;
    const g = c.getContext('2d');
    for (let y = 0; y < MAP.rows; y++) for (let x = 0; x < MAP.cols; x++) {
      if (!MAP.grid[MAP.idx(x, y)]) continue;
      g.fillStyle = MAP.roomIndex[MAP.idx(x, y)] >= 0 ? 'rgba(60,200,255,0.11)' : 'rgba(60,200,255,0.05)';
      g.fillRect(x * S, y * S, S, S);
    }
    g.fillStyle = 'rgba(120,220,255,0.07)';
    for (let y = 0; y < MAP.rows; y++) for (let x = 0; x < MAP.cols; x++) {
      if (!MAP.grid[MAP.idx(x, y)] || (x + y) % 2) continue;
      if (MAP.roomIndex[MAP.idx(x, y)] >= 0) g.fillRect(x * S + S / 2 - 0.5, y * S + S / 2 - 0.5, 1, 1);
    }
    g.save();
    g.strokeStyle = 'rgba(120,215,255,0.9)';
    g.shadowColor = 'rgba(60,200,255,0.8)'; g.shadowBlur = 6;
    g.lineWidth = 1.4; g.lineCap = 'round';
    for (const s of Nav.segs) {
      g.beginPath(); g.moveTo(s[0] / TILE * S, s[1] / TILE * S); g.lineTo(s[2] / TILE * S, s[3] / TILE * S); g.stroke();
    }
    g.restore();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const mon = MAP.monitor;
    for (const r of MAP.rooms) {
      const name = r.name.toUpperCase();
      // shrink long names until they fit inside the room's walls
      let size = 11, sp = 1.5;
      for (;;) {
        g.font = `600 ${size}px Inter, "Segoe UI", sans-serif`;
        if ('letterSpacing' in g) g.letterSpacing = sp + 'px';
        if (g.measureText(name).width <= r.w * S - 14 || size <= 8) break;
        if (sp > 0.5) sp -= 0.5; else size -= 0.5;
      }
      let ly = (r.y + r.h / 2) * S;
      // the room with the camera monitors: lift the name clear of the CAMS marker
      if (mon && MAP.roomAt(mon.x, mon.y) === r) ly = Math.max(r.y * S + 18, (mon.box.y / TILE) * S - 9);
      g.fillStyle = 'rgba(200,235,255,0.78)';
      g.fillText(name, (r.x + r.w / 2) * S, ly);
    }
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    return c;
  }

  // Each button sits in the room where that sabotage gets fixed.
  const SAB_BUTTONS = [
    { type: 'lights', label: '💡', title: 'Lights' },
    { type: 'reactor', label: '☢', title: 'Reactor' },
    { type: 'o2', label: '🫧', title: 'Oxygen' },
    { type: 'specimen', label: '🐍', title: 'Giant snake' },
  ];

  function openMap(sabotage) {
    if (Client.state !== 'play' || TaskUI.isOpen()) return;
    if (schematicFor !== MAP) { schematic = buildSchematic(); schematicFor = MAP; }
    mapIsOpen = true;
    const tp = sabotage === 'tp';
    mapSab = !tp && !!sabotage && Client.role === 'imp';
    const ov = $('map-overlay');
    ov.classList.remove('hidden');
    ov.classList.toggle('sabotage', mapSab);
    ov.classList.toggle('teleport', tp);
    $('map-title').textContent = tp ? '🌀 Teleport — pick a room' : mapSab ? 'Sabotage — pick a system' : MAP.name;
    const cv = $('map-canvas');
    cv.width = schematic.width; cv.height = schematic.height;
    const btns = $('map-sab-buttons');
    btns.innerHTML = '';
    if (mapSab) {
      SAB_BUTTONS.forEach((sb) => {
        const st = MAP.sabStations.find((x) => x.type === sb.type);
        const r = MAP.roomAt(st.x, st.y);
        const b = document.createElement('button');
        b.className = 'sab-btn';
        b.innerHTML = `<span>${sb.label}</span><small>${sb.title}</small>`;
        b.style.left = ((r.x + r.w / 2) / MAP.cols * 100) + '%';
        b.style.top = ((r.y + r.h / 2 + 1.6) / MAP.rows * 100) + '%';
        b.onclick = () => {
          if (Client.sabotage(sb.type)) closeMap();
          else { Sound.play('error'); toast(Client.sab.type ? 'A sabotage is already active.' : `Sabotage is recharging (${Math.ceil(Client.sab.cd)}s).`, 'bad'); }
        };
        btns.appendChild(b);
      });
    }
    if (tp) {
      const here = MAP.roomAt(Client.me.x, Client.me.y);
      MAP.rooms.forEach((r) => {
        // The whole room is the button, so the map's own room names stay readable.
        const b = document.createElement('button');
        b.className = 'tp-zone' + (r === here ? ' here' : '');
        b.title = r === here ? 'You are here' : `Teleport to ${r.name}`;
        b.setAttribute('aria-label', b.title);
        b.style.left = (r.x / MAP.cols * 100) + '%';
        b.style.top = (r.y / MAP.rows * 100) + '%';
        b.style.width = (r.w / MAP.cols * 100) + '%';
        b.style.height = (r.h / MAP.rows * 100) + '%';
        b.onclick = () => Client.teleportTo(r.id);
        btns.appendChild(b);
      });
    }
    cancelAnimationFrame(mapRaf);
    const g = cv.getContext('2d');
    const S = schematic.width / MAP.cols / TILE;
    const loop = (now) => {
      if (!mapIsOpen || !Client.me) return;
      const t = now / 1000;
      const me = Client.me;
      g.clearRect(0, 0, cv.width, cv.height);
      g.drawImage(schematic, 0, 0);
      if (Client.role === 'crew') {
        for (const task of Client.myTasks) {
          if (task.done) continue;
          const s = task.station;
          const pulse = (t * 0.9) % 1;
          g.strokeStyle = `rgba(255,214,70,${0.7 * (1 - pulse)})`; g.lineWidth = 1.5;
          g.beginPath(); g.arc(s.x * S, s.y * S, 4 + pulse * 9, 0, Math.PI * 2); g.stroke();
          g.fillStyle = '#ffd646'; g.shadowColor = 'rgba(255,214,70,0.9)'; g.shadowBlur = 8;
          g.beginPath(); g.moveTo(s.x * S, s.y * S - 5); g.lineTo(s.x * S + 5, s.y * S); g.lineTo(s.x * S, s.y * S + 5); g.lineTo(s.x * S - 5, s.y * S); g.closePath(); g.fill();
          g.shadowBlur = 0;
        }
      }
      if (Client.settings.cameras) {
        MAP.cams.forEach((c, i) => {
          const off = Client.cams[i] > 0;
          g.fillStyle = off ? 'rgba(140,150,170,0.6)' : 'rgba(255,75,85,0.9)';
          g.beginPath(); g.arc(c.x * S, (c.y - TILE * 0.6) * S, 3, 0, Math.PI * 2); g.fill();
        });
        // where the feeds can be watched
        const m = MAP.monitor;
        if (m) {
          const mx = m.x * S, my = (m.box.y + m.box.h / 2) * S;
          g.strokeStyle = 'rgba(80,230,210,0.95)'; g.lineWidth = 1.5;
          g.fillStyle = 'rgba(20,60,60,0.85)';
          rrect(g, mx - 12, my - 8, 24, 16, 3); g.fill(); g.stroke();
          g.fillStyle = 'rgba(255,75,85,0.95)'; g.beginPath(); g.arc(mx + 6, my - 3, 1.8, 0, Math.PI * 2); g.fill();
          g.font = '700 9px Inter, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
          if ('letterSpacing' in g) g.letterSpacing = '1px';
          g.fillStyle = 'rgba(150,245,230,0.95)'; g.fillText('CAMS', mx, my + 11);
          if ('letterSpacing' in g) g.letterSpacing = '0px';
        }
      }
      if (Client.sab.type) {
        for (const st of MAP.sabStations) {
          if (!Client.sabStationActive(st)) continue;
          g.fillStyle = `rgba(255,50,50,${0.6 + 0.4 * Math.sin(t * 8)})`;
          g.beginPath(); g.arc(st.x * S, st.y * S, 10, 0, Math.PI * 2); g.fill();
        }
      }
      g.save();
      g.translate(me.x * S, me.y * S);
      const look = Client.display(me);
      drawCrew(g, 0, -4, look.color, { scale: 0.5, ghost: !me.alive, t, cos: look.cos });
      g.restore();
      if (Client.firstPerson()) { // which way this player looks
        g.save(); g.translate(me.x * S, me.y * S - 6); g.rotate(me.yaw);
        g.fillStyle = 'rgba(60,200,255,0.3)';
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 34, -0.6, 0.6); g.closePath(); g.fill();
        g.restore();
      }
      const ping = (t * 0.7) % 1;
      g.strokeStyle = `rgba(60,200,255,${0.9 * (1 - ping)})`; g.lineWidth = 1.5;
      g.beginPath(); g.arc(me.x * S, me.y * S - 6, 10 + ping * 18, 0, Math.PI * 2); g.stroke();
      if (tp) {
        $('map-status').textContent = 'Click a room to appear there';
        if (Client.powerCd > 0 || !me.alive) { closeMap(); return; }
      } else if (mapSab) $('map-status').textContent = Client.sab.type ? 'A sabotage is active' : Client.sab.cd > 0 ? `Recharging… ${Math.ceil(Client.sab.cd)}s` : 'Ready';
      else $('map-status').textContent = Client.role === 'crew' ? 'Yellow markers show your tasks' : '';
      mapRaf = requestAnimationFrame(loop);
    };
    mapRaf = requestAnimationFrame(loop);
    Sound.play('click');
  }
  function closeMap() {
    if (!mapIsOpen) return;
    mapIsOpen = false;
    cancelAnimationFrame(mapRaf);
    $('map-overlay').classList.add('hidden');
  }
  function toggleMap(sab) { if (mapIsOpen) closeMap(); else openMap(sab); }

  // ---------------- pause ----------------
  // Solo games stop while this menu is open; LAN games keep running for everyone else.
  function togglePause() {
    if (Client.state !== 'play' && Client.state !== 'meeting') return;
    Client.paused = !Client.paused;
    $('pause').classList.toggle('hidden', !Client.paused);
    $('pause-title').textContent = Client.mode === 'solo' ? 'Paused' : 'Menu';
    $('pause-note').textContent = Client.mode === 'solo' ? '' : 'The game keeps running for everyone else.';
    $('pause-quit').textContent = Client.mode === 'solo' ? 'Quit to menu' : 'Leave game';
    $('pause-volume').value = settings.volume;
    $('pause-look').value = settings.lookSpeed;
    $('pause-look').closest('.opt-row').classList.toggle('hidden', !Client.firstPerson());
    $('pause-memes').checked = !!settings.memes;
    $('pause-motion').checked = !!settings.motion;
    Input.reset();
  }

  // A small tile of film grain, shared by the CSS (the in-game overlay, splash screens, intro).
  function makeNoise() {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const x = c.getContext('2d');
    const img = x.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) { const v = (Math.random() * 255) | 0; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    x.putImageData(img, 0, 0);
    document.documentElement.style.setProperty('--noise', `url(${c.toDataURL()})`);
  }

  function init() {
    makeNoise();
    load();
    Wardrobe.init();
    Footage.init();
    buildMenu();
    $('btn-wardrobe').onclick = () => Wardrobe.open(settings.cos, settings.color, (cos) => { settings.cos = cos; save(); updatePreview(); });
    $('lobby-wardrobe').onclick = () => {
      const me = lobbyMe();
      Wardrobe.open(settings.cos, me ? me.color : settings.color, (cos) => { settings.cos = cos; save(); RemoteNet.raw({ type: 'profile', cos }); });
    };
    $('btn-play').onclick = playSolo;
    $('btn-create').onclick = createLobby;
    $('btn-join').onclick = () => openJoin('');
    $('join-close').onclick = closeJoin;
    $('join-form').addEventListener('submit', (e) => { e.preventDefault(); joinLobby(); });
    $('join-code').oninput = (e) => {
      const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (v !== e.target.value) e.target.value = v;
      $('join-error').textContent = '';
    };
    $('btn-howto').onclick = () => { $('howto').classList.remove('hidden'); Sound.play('click'); };
    document.querySelectorAll('[data-close="howto"]').forEach((b) => (b.onclick = () => $('howto').classList.add('hidden')));
    $('lobby-start').onclick = () => { Sound.unlock(); Sound.play('click'); RemoteNet.raw({ type: 'start' }); };
    $('lobby-leave').onclick = () => showMenu();
    $('lobby-confirm').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { confirmEjects: e.target.checked } });
    $('lobby-sheriff').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { sheriff: e.target.checked } });
    $('lobby-cameras').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { cameras: e.target.checked } });
    $('lobby-shapeshift').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { shapeshift: e.target.checked } });
    $('lobby-chaos').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { chaos: e.target.checked } });
    $('lobby-powers').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { powers: e.target.checked } });
    $('lobby-clues').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { clues: e.target.checked } });
    $('lobby-cuts').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { powerCuts: e.target.checked } });
    $('lobby-view').onchange = (e) => RemoteNet.raw({ type: 'settings', settings: { view: e.target.checked ? 'first' : 'top' } });
    $('shift-close').onclick = closeShiftPicker;
    let nameTimer = 0;
    $('lobby-name').oninput = (e) => {
      clearTimeout(nameTimer);
      nameTimer = setTimeout(() => {
        const name = e.target.value.trim().slice(0, 12);
        if (!name) return;
        settings.name = name; save();
        RemoteNet.raw({ type: 'profile', name });
      }, 350);
    };
    $('m-form').addEventListener('submit', (e) => e.preventDefault());
    $('btn-map').onclick = () => toggleMap(false);
    $('btn-pause').onclick = togglePause;
    $('map-close').onclick = closeMap;
    $('map-overlay').addEventListener('click', (e) => { if (e.target.id === 'map-overlay') closeMap(); });
    $('task-close').onclick = () => TaskUI.close();
    $('task-overlay').addEventListener('pointerdown', (e) => { if (e.target.id === 'task-overlay') TaskUI.close(); });
    $('pause-resume').onclick = togglePause;
    $('pause-quit').onclick = () => showMenu();
    $('pause-volume').oninput = (e) => { settings.volume = +e.target.value; Sound.setVolume(settings.volume); save(); };
    $('pause-look').oninput = (e) => { settings.lookSpeed = Input.look.speed = +e.target.value; save(); };
    $('pause-memes').onchange = (e) => { settings.memes = e.target.checked; Sound.memes = settings.memes; $('opt-memes').checked = settings.memes; save(); };
    $('pause-motion').onchange = (e) => { settings.motion = e.target.checked; Station.enabled = settings.motion; $('opt-motion').checked = settings.motion; save(); };
    $('tasklist-toggle').onclick = () => $('tasklist').classList.toggle('collapsed');
    const bind = (id, fn) => $(id).addEventListener('click', () => { Sound.unlock(); fn(); });
    bind('act-use', () => Client.doUse());
    bind('act-report', () => Client.doReport());
    bind('act-kill', () => Client.doKill());
    bind('act-vent', () => Client.doVent());
    bind('act-cam', () => Client.doCam());
    bind('act-shift', () => Client.doShift());
    bind('act-power', () => Client.doPower());
    bind('act-sabotage', () => toggleMap(true));
    if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
    showMenu();
    // A shared link like http://192.168.1.70:3000/sus/?room=ABCD opens the join box with the code filled in.
    const roomParam = new URLSearchParams(location.search).get('room');
    if (roomParam && canPlayOnline()) openJoin(roomParam);
  }

  return {
    can3d, init, showMenu, showLobby, openShiftPicker, closeShiftPicker, shiftPickerOpen: () => shiftOpen, showIntro, endIntro, showAwaken, showKilled, showEject, hideEject, showEnd, toast, showRoom, joystick, updateHUD,
    openMap, closeMap, toggleMap, mapOpen: () => mapIsOpen, togglePause,
    onWelcome, onLobby, onJoinError, onDisconnect,
  };
})();
