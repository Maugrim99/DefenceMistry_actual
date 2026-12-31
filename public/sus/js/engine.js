// Authoritative game simulation: rules, bots and meetings. It runs in the browser for solo games and
// inside the Node server for LAN games. It never touches the page; it reports what happened as events
// and gives each player their view of the world through snapshot().
const Game = {
  state: 'idle',
  players: [],
  bodies: [],
  time: 0,
  settings: null,
  sab: null,
  buttonCd: 0,
  lights: 1,
  meeting: null,
  phaseT: 0,
  events: [],

  emit(e, data, to) {
    const ev = Object.assign({ e }, data);
    if (to != null) ev.to = to;
    this.events.push(ev);
  },
  drain() { const ev = this.events; this.events = []; return ev; },

  makePlayer(id, name, color, isBot, cos) {
    return {
      id, name, color, isBot, cos: cos || NO_COS, role: 'crew', sheriff: false, unaware: false, alive: true, ghost: false, ejected: false,
      look: -1, lookT: 0, shifts: 0, power: null, powerT: 0, powerCd: 0, camo: -1, hypno: null, blood: 0, racing: 0, flat: 0,
      x: 0, y: 0, facing: 1, yaw: 0, walk: 0, moving: false,
      tasks: [], killCd: 0, emergencies: 1, inVent: null, scanning: false, watching: false, tp: 0, ai: null, torch: false, charge: 1,
    };
  },

  // humans: [{ name, color }]; their player ids are their positions in this list.
  start(settings, humans) {
    useMap(settings.map);
    // A copy, so the lobby's own settings are never changed. In superpower mode the crew's powers (shields,
    // decoys, clones…) make kills harder, so impostors recharge a quarter faster to keep the sides even.
    this.settings = { ...settings };
    if (settings.powers) this.settings.killCd = settings.killCd * POWERS_KILL_CD;
    const n = Math.min(10, Math.max(settings.players, humans.length));
    const k = Math.max(1, Math.min(settings.impostors, maxImpostors(n)));
    this.players = [];
    const used = new Set();
    humans.forEach((h, i) => {
      let c = h.color;
      if (used.has(c) || !COLORS[c]) c = COLORS.findIndex((_, j) => !used.has(j));
      used.add(c);
      this.players.push(this.makePlayer(i, h.name, c, false, cleanCos(h.cos)));
    });
    const free = shuffle(COLORS.map((_, i) => i).filter((i) => !used.has(i)));
    const names = new Set(this.players.map((p) => p.name.toLowerCase()));
    for (let i = humans.length; i < n; i++) {
      const c = free.shift();
      let name = COLORS[c].name;
      if (names.has(name.toLowerCase())) name += ' Bot';
      this.players.push(this.makePlayer(i, name, c, true, randomCos()));
    }

    // Chaos mode: roles are dealt at random and nobody is told, not even the impostors.
    const chaos = !!settings.chaos;
    const pref = humans.length === 1 && !chaos ? settings.role : 'random';
    if (pref === 'imp' || pref === 'crew' || pref === 'sheriff') {
      let slots = k;
      if (pref === 'imp') { this.players[0].role = 'imp'; slots--; }
      shuffle(this.players.slice(1)).slice(0, slots).forEach((p) => (p.role = 'imp'));
    } else {
      shuffle(this.players.slice()).slice(0, k).forEach((p) => (p.role = 'imp'));
    }
    // The Sheriff is a crewmate with a gun; there has to be someone left for them to misjudge.
    const crew = this.players.filter((p) => p.role === 'crew');
    if (!chaos && (settings.sheriff || pref === 'sheriff') && crew.length >= 2) (pref === 'sheriff' ? this.players[0] : shuffle(crew)[0]).sheriff = true;
    this.players.forEach((p) => { p.shifts = p.role === 'imp' && settings.shapeshift ? 1 : 0; p.unaware = chaos && p.role === 'imp'; });
    // Superpower mode: everyone, impostors included, gets a power at random (all of them get dealt before
    // any repeats), so having one never gives a role away.
    const deck = [];
    this.players.forEach((p) => {
      p.power = null;
      if (settings.powers) { if (!deck.length) deck.push(...shuffle(POWER_IDS.slice())); p.power = deck.pop(); }
      p.powerT = 0; p.powerCd = 12; p.camo = -1; p.hypno = null;
    });
    this.fakes = [];
    this.fakeSeq = 0;

    this.players.forEach((p, i) => {
      const s = MAP.spawn[i % MAP.spawn.length];
      p.x = s.x; p.y = s.y;
      p.facing = s.x < MAP.button.x ? 1 : -1;
      p.yaw = Math.atan2(MAP.button.y - s.y, MAP.button.x - s.x);
      this.assignTasks(p);
      p.killCd = Math.max(10, settings.killCd * 0.5);
    });
    this.bodies = [];
    this.time = 0;
    // Now and then the station is jolted (a meteor, a gust, a tremor). Only for the look and sound of it.
    this.quakeT = 30 + Math.random() * 25;
    this.lights = 1;
    this.cut = 0; // seconds left of a power cut, and seconds until the next one
    this.cutT = this.nextCut();
    this.buttonCd = 15;
    this.meeting = null;
    this.events = [];
    this.barShown = 0;
    this.sab = { type: null, timer: 0, cooldown: 20, holds: { reactor_a: {}, reactor_b: {} }, both: 0, o2Done: {}, code: '' };
    this.camOff = {};
    this.spec = null;
    this.history = [];
    this.histT = 0;
    this.recs = [];
    this.players.forEach((p) => { if (p.isBot) Bots.init(p); });
    this.state = 'intro';
    this.phaseT = 5.5;

    const roster = this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, cos: p.cos }));
    const imps = this.players.filter((p) => p.role === 'imp').map((p) => p.id);
    const shared = { speed: settings.speed, confirmEjects: settings.confirmEjects, killCd: settings.killCd, cameras: !!settings.cameras, shapeshift: !!settings.shapeshift, chaos, powers: !!settings.powers, view: settings.view === 'first' ? 'first' : 'top', powerCuts: this.hasCuts(), clues: this.hasClues() };
    for (const p of this.players) {
      if (p.isBot) continue;
      this.emit('start', { you: p.id, role: this.roleShown(p), sheriff: p.sheriff, team: this.isImp(p) ? imps : null, nImp: imps.length, roster, settings: shared, map: MAP.id, power: p.power }, p.id);
    }
  },

  assignTasks(p) {
    const count = this.settings.tasks;
    const pool = shuffle(MAP.stations.slice());
    const chosen = [];
    const typeCount = {};
    for (let pass = 0; pass < 2 && chosen.length < count; pass++) {
      for (const s of pool) {
        if (chosen.length >= count) break;
        if (chosen.some((t) => t.station === s)) continue;
        if (this.isImp(p) && s.type === 'scan') continue;
        if (pass === 0 && typeCount[s.type]) continue;
        chosen.push({ station: s, done: false });
        typeCount[s.type] = (typeCount[s.type] || 0) + 1;
      }
    }
    p.tasks = chosen;
  },

  humans() { return this.players.filter((p) => !p.isBot); },
  // An impostor who knows it. In chaos mode an impostor doesn't, until their first kill works; until
  // then they play, and are treated, exactly like a crewmate.
  isImp(p) { return p.role === 'imp' && !p.unaware; },
  roleShown(p) { return p.unaware ? 'crew' : p.role; },
  aliveCrew() { return this.players.filter((p) => p.alive && p.role === 'crew'); },
  aliveImps() { return this.players.filter((p) => p.alive && p.role === 'imp'); },
  alive() { return this.players.filter((p) => p.alive); },

  taskProgress() {
    let total = 0, done = 0;
    for (const p of this.players) {
      // Only real crewmates' tasks count. In chaos mode an impostor who hasn't found out yet does tasks
      // like everyone else, but they never did count.
      if (p.role !== 'crew') continue;
      total += p.tasks.length;
      done += p.tasks.filter((t) => t.done).length;
    }
    return { total, done, frac: total ? done / total : 0 };
  },

  visionRadius(p) { return (this.isImp(p) ? VISION.imp : VISION.crew * this.lights) * (this.powerOn(p, 'xray') ? XRAY_RANGE : 1) * (this.firstPerson() ? FIRST.range : 1); },
  // How far they'd see with the lights on.
  fullSight(p) { return this.isImp(p) ? this.visionRadius(p) : this.visionRadius(p) / this.lights; },
  eye(p) { return { x: p.x, y: p.y - 8 }; },
  firstPerson() { return !!this.settings && this.settings.view === 'first'; },
  // In first person nobody has eyes in the back of their head, and a weapon has to be pointed at someone.
  looksAt(viewer, x, y) { return !this.firstPerson() || facesPoint(viewer, x, y, FIRST.sight); },
  aimsAt(p, o) { return !this.firstPerson() || facesPoint(p, o.x, o.y, FIRST.aim); },
  // shining: what's there gives off its own light. In a blackout that, or someone's beam, shows it from afar.
  canSeePoint(viewer, x, y, extra = 0, shining = false) {
    if (!this.looksAt(viewer, x, y)) return false;
    const r = this.visionRadius(viewer) + extra;
    const e = this.eye(viewer), d2 = (e.x - x) ** 2 + (e.y - y) ** 2;
    if (d2 > r * r && !(this.isDark() && d2 < (this.fullSight(viewer) + extra) ** 2 && (shining || this.isLit(x, y)))) return false;
    return this.powerOn(viewer, 'xray') || Nav.los(e.x, e.y, x, y - 8);
  },
  // A camouflaged player is just another crate to everyone else.
  canSee(viewer, target) {
    if (!target.alive || target.inVent || (target.camo >= 0 && viewer !== target)) return false;
    return this.canSeePoint(viewer, target.x, target.y, 0, target.torch);
  },

  // ---------- blackouts and flashlights (first person) ----------
  hasCuts() { return this.firstPerson() && this.settings.powerCuts !== false; },
  nextCut() { return TORCH.cutEvery[0] + Math.random() * (TORCH.cutEvery[1] - TORCH.cutEvery[0]); },
  isDark() { return this.firstPerson() && this.lights < 0.9; },
  isLit(x, y) { return litUp(this.players, x, y) || litUp(this.fakes, x, y); },
  canTorch(p) { return this.firstPerson() && this.state === 'play' && p.alive && !p.inVent && p.camo < 0; },
  setTorch(p, on) { p.torch = !!on && this.canTorch(p) && p.charge > 0.04; },
  updateTorches(dt) {
    if (!this.firstPerson()) return;
    for (const p of this.players) {
      if (p.torch && !this.canTorch(p)) p.torch = false;
      p.charge = p.torch ? Math.max(0, p.charge - dt / TORCH.drain) : Math.min(1, p.charge + dt / TORCH.fill);
      if (p.charge <= 0) p.torch = false;
    }
    // Clones do what their owner does; a decoy keeps standing there as it was left.
    for (const f of this.fakes) if (f.kind === 'clone') f.torch = this.players[f.owner].torch;
  },
  // Now and then the power fails by itself for a little while, but never on top of a sabotage.
  updateCuts(dt) {
    if (!this.hasCuts()) return;
    if (this.cut > 0) { if ((this.cut -= dt) <= 0) this.endCut(); return; }
    if (this.sab.type) { this.cutT = Math.max(this.cutT, 12); return; }
    if ((this.cutT -= dt) > 0) return;
    this.cut = TORCH.cutFor[0] + Math.random() * (TORCH.cutFor[1] - TORCH.cutFor[0]);
    this.emit('cut', { on: 1 });
  },
  endCut(quiet) {
    this.cut = 0; this.cutT = this.nextCut();
    if (!quiet) this.emit('cut', { on: 0 });
  },

  // ---------- crew clues (first person) ----------
  hasClues() { return this.firstPerson() && this.settings.clues !== false; },
  updateClues(dt) { for (const p of this.players) for (const k of ['blood', 'racing', 'flat']) if (p[k] > 0) p[k] = Math.max(0, p[k] - dt); },
  // Someone has just died: sensors close by flatline, and their helmet keeps the last thing it saw. look: who that
  // was, or seemed to be (-1 the specimen). Who they really were is never kept with it.
  lastMoment(v, body, look, from, how) {
    if (!this.hasClues()) return;
    for (const p of this.players) if (p !== v && p.alive && Math.hypot(p.x - v.x, p.y - v.y) < CLUES.near) p.flat = CLUES.flat;
    v.blood = v.racing = v.flat = 0;
    body.helmet = { helmet: true, victim: v.id, room: body.room, how, look, x: Math.round(v.x), y: Math.round(v.y), kx: Math.round(from.x), ky: Math.round(from.y), dark: this.isDark() ? 1 : 0 };
  },
  // What a player's heart sensor shows: how close the nearest living person is (0 nobody, 10 right here), whether
  // a racing heart is near, a death nearby, and how long their own heart will race. Never who, or which way.
  sensor(p) {
    if (!p.alive) return [0, 0, 0, 0];
    let best = Infinity, race = 0;
    for (const o of this.players) {
      if (o === p || !o.alive) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      best = Math.min(best, d);
      if (o.racing > 0 && d < CLUES.race) race = 1;
    }
    return [best < CLUES.near ? Math.ceil((1 - best / CLUES.near) * 10) : 0, race, p.flat > 0 ? 1 : 0, Math.ceil(p.racing)];
  },

  // Moves a player; human clients are told so they stop predicting from the old spot.
  teleport(p, x, y) {
    p.x = x; p.y = y;
    if (!p.isBot) { p.tp++; this.emit('teleport', { x, y, tp: p.tp }, p.id); }
  },

  // ---------- actions ----------
  // how: 'knife' (an impostor), 'shot' (the Sheriff hit an impostor) or 'misfire' (the Sheriff shot
  // target, an innocent, and died instead; k and v are both the Sheriff).
  kill(k, v, how = 'knife', target = null) {
    if (!k.alive || !v.alive || this.state !== 'play') return false;
    if (how === 'knife' && v.role === 'imp') return false;
    this.endPower(k, 'camo');
    if (how !== 'misfire' && this.shielded(v)) return this.blockKill(k, v, how);
    this.endPower(v);
    // Anyone watching this room on the security monitors sees it happen too.
    const onTape = this.watchingCam(v.x, v.y);
    const witnesses = this.players.filter((w) => w.alive && !this.isImp(w) && w !== v && w !== k && (this.canSee(w, k) || (onTape && w.watching)));
    v.alive = false; v.ghost = true; v.inVent = null; v.scanning = false; v.watching = false;
    this.dropDisguises(v);
    this.clearHolds(v.id);
    const from = target || k;
    const body = { id: v.id, color: v.color, x: v.x, y: v.y, facing: from.x <= v.x ? 1 : -1, room: MAP.roomName(v.x, v.y), time: this.time, reported: false, killer: k.id };
    this.bodies.push(body);
    const cam = this.watchingCam(v.x, v.y);
    if (cam) {
      this.record(cam, k, v, how, target, body);
      if (how === 'knife') this.emit('toast', { msg: `📼 The ${cam.room} camera recorded that!`, kind: 'bad' }, k.id);
    }
    this.lastMoment(v, body, this.seenAs(from).id, from, how);
    if (how === 'knife' && this.hasClues()) { k.blood = CLUES.blood; k.racing = CLUES.raceT; }
    if (how === 'knife') this.teleport(k, v.x, v.y);
    k.killCd = this.settings.killCd;
    // Witnesses blame whoever the killer looked like.
    const shown = this.seenAs(k);
    witnesses.forEach((w) => { if (w.isBot) Bots.onWitnessKill(w, shown, body, how, target, !this.canSee(w, k)); });
    this.emit('kill', { k: k.id, v: v.id, x: Math.round(v.x), y: Math.round(v.y), f: body.facing, how, t: target ? target.id : undefined, sx: Math.round(k.x), sy: Math.round(k.y) });
    if (how === 'knife' && k.unaware) this.awaken(k);
    this.checkWin();
    return true;
  },
  // Chaos mode: anyone can take a swing at the player next to them. It only works if the swinger is an
  // impostor and the target isn't; otherwise nothing happens, except that anyone nearby saw them try.
  swing(p, v) {
    if (!p.alive || p.inVent || !v.alive || v.inVent || p.killCd > 0 || this.state !== 'play') return false;
    this.endPower(p, 'camo');
    // A force field turns a real swing into one that does nothing, without popping: a miss is a miss.
    if (p.role === 'imp' && v.role !== 'imp' && !this.shielded(v)) return this.kill(p, v);
    p.killCd = SWING_MISS_CD;
    const shown = this.seenAs(p);
    this.players.forEach((w) => {
      if (w.isBot && w.alive && w !== p && !this.isImp(w) && (w === v || this.canSee(w, p) || this.onMonitor(w, p.x, p.y))) Bots.onWitnessSwing(w, shown, v);
    });
    this.emit('swing', { p: p.id, v: v.id, x: Math.round(p.x), y: Math.round(p.y), vx: Math.round(v.x), vy: Math.round(v.y) });
    return false;
  },
  // Chaos mode: an impostor's first kill is how they find out what they are. Their partners are shown,
  // vents, sabotage and shapeshifting open up, and the next kill comes sooner than usual.
  awaken(p) {
    p.unaware = false;
    p.scanning = false;
    // A head start on the next kill, to make up for the time spent not knowing.
    p.killCd = Math.min(p.killCd, Math.max(8, this.settings.killCd * 0.5));
    if (!p.isBot) this.emit('awaken', { team: this.players.filter((o) => o.role === 'imp').map((o) => o.id) }, p.id);
  },
  // Superpower mode: a force field takes the hit and pops. The target sees who tried, and so does anyone
  // watching; a knife means an impostor.
  blockKill(k, v, how) {
    this.endPower(v);
    k.killCd = Math.max(k.killCd, how === 'misfire' ? 0 : this.settings.killCd * 0.5);
    if (how === 'knife') {
      const shown = this.seenAs(k);
      this.players.forEach((w) => {
        if (w.isBot && w.alive && !this.isImp(w) && w !== k && (w === v || this.canSee(w, k) || this.canSee(w, v) || this.onMonitor(w, v.x, v.y))) Bots.onWitnessAttack(w, shown, v);
      });
    }
    this.emit('blocked', { k: k.id, v: v.id, how, x: Math.round(v.x), y: Math.round(v.y) });
    return false;
  },
  // The Sheriff only ever hits impostors: shooting anyone else kills the Sheriff instead.
  shoot(s, t) {
    if (!s.sheriff || !s.alive || s.inVent || !t.alive || t.inVent || this.state !== 'play') return false;
    return t.role === 'imp' ? this.kill(s, t, 'shot') : this.kill(s, s, 'misfire', t);
  },

  report(p, body) {
    if (this.state !== 'play' || !p.alive) return;
    this.endPower(p, 'camo');
    body.reported = true;
    this.startMeeting(p, 'report', body);
  },
  canCallEmergency(p) {
    return this.state === 'play' && p.alive && p.emergencies > 0 && this.buttonCd <= 0 && !this.blocksButton();
  },
  callEmergency(p) {
    if (!this.canCallEmergency(p)) return false;
    this.endPower(p, 'camo');
    p.emergencies--;
    this.startMeeting(p, 'emergency', null);
    return true;
  },

  completeTask(p, task) {
    if (task.done) return;
    task.done = true;
    this.checkWin();
  },

  enterVent(p, vent) {
    if (!this.isImp(p) || !p.alive || p.inVent) return;
    this.endPower(p, 'camo');
    this.witnessVent(p);
    p.inVent = vent.id; p.moving = false;
    this.teleport(p, vent.x, vent.y);
    this.emit('vent', { id: vent.id, p: p.id });
  },
  moveVent(p, vent) {
    if (!p.inVent) return;
    p.inVent = vent.id;
    this.teleport(p, vent.x, vent.y);
  },
  exitVent(p) {
    if (!p.inVent) return;
    const v = MAP.ventById[p.inVent];
    p.inVent = null;
    this.teleport(p, v.x, v.y + 2);
    this.emit('vent', { id: v.id, p: p.id });
    this.witnessVent(p);
  },
  witnessVent(p) {
    this.players.forEach((w) => {
      if (w.isBot && w.alive && !this.isImp(w) && w !== p && (this.canSeePoint(w, p.x, p.y) || this.onMonitor(w, p.x, p.y))) Bots.onWitnessVent(w, this.seenAs(p));
    });
  },

  // ---------- shapeshifting ----------
  // How a player appears to everyone right now: themselves, or whoever they are disguised as.
  seenAs(p) { return p.look >= 0 ? this.players[p.look] : p; },
  // Once a game an impostor can take on another living player's look. Anyone who sees the change
  // happen, either way, knows the shifter is an impostor.
  shapeshift(p, target) {
    if (!this.settings.shapeshift || !this.isImp(p) || !p.alive || p.inVent || p.shifts <= 0 || p.look >= 0 || this.state !== 'play') return false;
    if (!target || target === p || !target.alive || p.camo >= 0) return false;
    p.shifts--;
    p.look = target.id; p.lookT = SHIFT_TIME;
    this.witnessShift(p);
    this.emit('shift', { p: p.id, look: target.id, x: Math.round(p.x), y: Math.round(p.y) });
    return true;
  },
  revert(p) {
    if (p.look < 0) return;
    p.look = -1; p.lookT = 0;
    if (p.alive) this.witnessShift(p);
    this.emit('shift', { p: p.id, look: -1, x: Math.round(p.x), y: Math.round(p.y) });
  },
  witnessShift(p) {
    this.players.forEach((w) => {
      if (w.isBot && w.alive && !this.isImp(w) && w !== p && (this.canSee(w, p) || this.onMonitor(w, p.x, p.y))) Bots.onWitnessShift(w, p);
    });
  },
  // A dead player's own disguise goes, and so does anyone's disguise as them.
  dropDisguises(v) {
    v.look = -1; v.lookT = 0;
    this.players.forEach((o) => { if (o.look === v.id) this.revert(o); });
  },

  // ---------- superpowers ----------
  powerOn(p, id) { return p.power === id && p.powerT > 0; },
  shielded(p) { return this.powerOn(p, 'shield'); },
  // cmd.room: where to teleport to. Using it again while camouflaged drops the disguise.
  usePower(p, cmd = {}) {
    const P = POWERS[p.power];
    if (!this.settings.powers || !P || !p.alive || p.inVent || this.state !== 'play') return false;
    if (p.camo >= 0) { this.endPower(p); return true; }
    if (p.powerCd > 0 || p.powerT > 0) return false;
    if (p.power === 'camo' && p.look >= 0) return false;
    if (p.power === 'hypno') {
      if (p.hypno != null) return false;
      const v = this.hypnoTarget(p);
      if (!v) return false;
      p.hypno = v.id;
      // Only the hypnotist sees the spell land: the target mustn't know.
      this.emit('power', { p: p.id, kind: 'hypno', on: 1, x: Math.round(v.x), y: Math.round(v.y), t: v.id }, p.id);
      return true;
    }
    if (p.power === 'decoy' || p.power === 'clone') {
      p.powerCd = P.cd;
      p.scanning = false;
      if (p.power === 'decoy') this.addFake(p, 'decoy', P.dur);
      else for (let i = 0; i < CLONE_COUNT; i++) this.addFake(p, 'clone', P.dur + Math.random() * 2);
      // A decoy is dropped quietly (only its owner is told); clones burst out for all to see.
      if (p.power === 'decoy') this.emit('power', { p: p.id, kind: 'decoy', on: 1, x: Math.round(p.x), y: Math.round(p.y) }, p.id);
      else this.emit('power', { p: p.id, kind: 'clone', on: 1, x: Math.round(p.x), y: Math.round(p.y) });
      return true;
    }
    if (p.power === 'blink') {
      const room = MAP.rooms.find((r) => r.id === cmd.room);
      if (!room) return false;
      const to = MAP.randomPointIn(room), from = { x: p.x, y: p.y };
      p.scanning = false; p.watching = false;
      p.powerCd = P.cd;
      this.teleport(p, to.x, to.y);
      this.emit('power', { p: p.id, kind: 'blink', on: 1, x: Math.round(from.x), y: Math.round(from.y), tx: Math.round(to.x), ty: Math.round(to.y) });
      return true;
    }
    p.powerT = P.dur;
    p.powerCd = P.cd;
    if (p.power === 'camo') { p.camo = this.camoProp(p); p.scanning = false; p.moving = false; }
    this.emit('power', { p: p.id, kind: p.power, on: 1, x: Math.round(p.x), y: Math.round(p.y) });
    return true;
  },
  // Ends a power that's running (only if it's the given one, when one is given).
  endPower(p, only) {
    if (p.powerT <= 0 && p.camo < 0) return;
    if (only && p.power !== only) return;
    p.powerT = 0;
    p.camo = -1;
    this.emit('power', { p: p.id, kind: p.power, on: 0, x: Math.round(p.x), y: Math.round(p.y) });
  },
  // The closest player Hypnosis can reach.
  hypnoTarget(p) {
    let best = null, bd = HYPNO_RANGE;
    for (const v of this.players) {
      if (v === p || !v.alive || v.inVent || v.camo >= 0 || (!p.isBot && !this.aimsAt(p, v))) continue;
      const d = Math.hypot(v.x - p.x, v.y - p.y);
      if (d < bd && Nav.los(p.x, p.y - 8, v.x, v.y - 8)) { bd = d; best = v; }
    }
    return best;
  },
  // Decoys and clones: copies of a player, wearing whatever disguise they had on. A decoy stands still;
  // clones run to somewhere nearby, each its own way.
  addFake(p, kind, life) {
    const f = { fid: ++this.fakeSeq, owner: p.id, kind, x: p.x, y: p.y, facing: p.facing, yaw: p.yaw, moving: false, look: p.look, life, path: null, pi: 0, wait: 0, torch: p.torch };
    if (kind === 'clone') {
      const rooms = MAP.rooms.filter((r) => { const c = MAP.roomCenter(r); return Math.hypot(c.x - p.x, c.y - p.y) < 900; });
      const to = MAP.randomPointIn(rooms.length ? rooms[Math.floor(Math.random() * rooms.length)] : MAP.rooms[0]);
      f.path = Nav.findPath(p.x, p.y, to.x, to.y);
      f.wait = Math.random() * 0.4;
    }
    this.fakes.push(f);
    return f;
  },
  fakeById(fid) { return this.fakes.find((f) => f.fid === fid) || null; },
  updateFakes(dt) {
    if (!this.fakes.length) return;
    const speed = WALK_SPEED * this.settings.speed * 0.95;
    for (let i = this.fakes.length - 1; i >= 0; i--) {
      const f = this.fakes[i];
      f.life -= dt;
      const owner = this.players[f.owner];
      if (f.life <= 0 || !owner.alive) {
        this.fakes.splice(i, 1);
        this.emit('fakeGone', { fid: f.fid, x: Math.round(f.x), y: Math.round(f.y), kind: f.kind });
        continue;
      }
      if (f.wait > 0) { f.wait -= dt; continue; }
      if (!f.path || f.pi >= f.path.length) { f.moving = false; continue; }
      const t = f.path[f.pi];
      const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy);
      if (d < 6) { f.pi++; continue; }
      const step = Math.min(d, speed * dt);
      f.x += (dx / d) * step; f.y += (dy / d) * step;
      f.moving = true;
      if (Math.abs(dx) > 2) f.facing = dx > 0 ? 1 : -1;
      f.yaw += angleTo(f.yaw, Math.atan2(dy, dx)) * Math.min(1, dt * 9);
      // Like a real player, it stops for a moment now and then.
      if (Math.random() < dt * 0.15) f.wait = 0.6 + Math.random() * 1.2;
    }
  },
  // Someone attacked a decoy or clone: it pops. A decoy's owner learns who did it, and anyone watching
  // saw the attempt. how: 'knife', 'shot' (the Sheriff) or 'swing' (chaos mode, by a crewmate).
  hitFake(k, f, how) {
    if (!this.fakes.includes(f) || !k.alive || k.killCd > 0) return false;
    this.endPower(k, 'camo');
    this.fakes.splice(this.fakes.indexOf(f), 1);
    k.killCd = how === 'knife' && this.isImp(k) ? Math.max(8, this.settings.killCd * 0.5) : how === 'shot' ? this.settings.killCd * 0.5 : SWING_MISS_CD;
    const owner = this.players[f.owner];
    const shown = this.seenAs(k);
    this.players.forEach((w) => {
      if (!w.isBot || !w.alive || w === k || this.isImp(w)) return;
      const saw = w === owner ? f.kind === 'decoy' : this.canSeePoint(w, f.x, f.y) || this.onMonitor(w, f.x, f.y);
      if (!saw) return;
      if (how === 'knife') Bots.onWitnessAttack(w, shown, owner, f.kind === 'decoy');
      else if (how === 'swing') Bots.onWitnessSwing(w, shown, owner);
    });
    this.emit('fakePop', { fid: f.fid, kind: f.kind, owner: f.owner, k: k.id, how, x: Math.round(f.x), y: Math.round(f.y), room: MAP.roomName(f.x, f.y) });
    return true;
  },

  // Something that belongs in the room: one of its own props if it has any, a crate or barrel otherwise.
  camoProp(p) {
    const room = MAP.roomAt(p.x, p.y);
    const own = ((room && room.clutter) || []).filter((k) => CAMO_PROPS.includes(k));
    const pool = own.length ? own : ['boxes', 'barrel', 'plant'];
    return CAMO_PROPS.indexOf(pool[Math.floor(Math.random() * pool.length)]);
  },

  // ---------- security cameras ----------
  // The camera watching the room at (x, y), if cameras are on in this game and that one isn't switched off.
  watchingCam(x, y) {
    if (!this.settings.cameras) return null;
    const room = MAP.roomAt(x, y);
    const cam = room && MAP.camByRoom[room.id];
    return cam && !(this.camOff[cam.id] > 0) ? cam : null;
  },
  camIsOff(cam) { return this.camOff[cam.id] > 0; },
  // Whoever is at the security monitors right now; the cameras show it, so everyone can tell.
  camViewers() { return this.players.filter((p) => p.watching && p.alive); },
  // Whether w is at the monitors and the spot (x, y) is in a room with a live camera.
  onMonitor(w, x, y) { return w.watching && w.alive && !!this.watchingCam(x, y); },
  canWatch(p) {
    const m = MAP.monitor;
    return !!m && this.settings.cameras && this.state === 'play' && p.alive && !p.inVent && Math.hypot(p.x - m.x, p.y - m.y) < RANGE.use + 60;
  },
  // Only impostors can switch a camera off, so anyone who sees it happen, in person or on the monitors,
  // knows who did it.
  disableCam(p, cam) {
    if (!this.settings.cameras || !this.isImp(p) || !p.alive || p.inVent || this.camIsOff(cam) || this.state !== 'play') return false;
    this.players.forEach((w) => {
      if (w.isBot && w.alive && !this.isImp(w) && w !== p && (this.canSee(w, p) || this.onMonitor(w, p.x, p.y))) Bots.onWitnessCam(w, this.seenAs(p), cam);
    });
    this.camOff[cam.id] = CAM_OFF_TIME;
    this.emit('camOff', { id: cam.id, p: p.id });
    return true;
  },
  // Who was standing in a room, from one history sample: [id, x, y, facing, moving] each.
  roomFrame(roomId, sample) {
    return sample.filter((a) => a[5] && (MAP.roomAt(a[1], a[2]) || {}).id === roomId).map((a) => [a[0], a[1], a[2], a[3], a[4], a[6] == null ? -1 : a[6], a[7] == null ? -1 : a[7]]);
  },
  // A kill on camera keeps the last 4 seconds and the 1.5 seconds after it, for the next meeting.
  record(cam, k, v, how, target, body) {
    const others = this.bodies.filter((b) => b !== body && (MAP.roomAt(b.x, b.y) || {}).id === cam.roomId);
    const frames = this.history.map((s) => this.roomFrame(cam.roomId, s));
    this.recs.push({
      cam: cam.id, room: cam.room, roomId: cam.roomId, killer: k.id, killerLook: k.look >= 0 ? k.look : null, victim: v.id, how, target: target ? target.id : null,
      kill: frames.length, body: [Math.round(v.x), Math.round(v.y), body.facing],
      bodies: others.map((b) => [b.id, Math.round(b.x), Math.round(b.y), b.facing]), frames, after: 15,
    });
  },
  updateCameras(dt) {
    for (const id in this.camOff) if ((this.camOff[id] -= dt) <= 0) delete this.camOff[id];
    this.histT -= dt;
    if (this.histT > 0) return;
    this.histT = 0.1;
    const sample = this.players.map((p) => [p.id, Math.round(p.x), Math.round(p.y), p.facing, p.moving ? 1 : 0, p.alive && !p.inVent ? 1 : 0, p.look, p.camo]);
    if (this.spec) sample.push([-1, Math.round(this.spec.x), Math.round(this.spec.y), this.spec.facing, this.spec.moving ? 1 : 0, 1]);
    this.history.push(sample);
    if (this.history.length > 40) this.history.shift();
    for (const r of this.recs) if (r.after > 0) { r.after--; r.frames.push(this.roomFrame(r.roomId, sample)); }
  },

  // ---------- sabotage ----------
  isCritical() { return !!this.sab && (this.sab.type === 'reactor' || this.sab.type === 'o2'); },
  canSabotage() { return this.state === 'play' && !this.sab.type && this.sab.cooldown <= 0; },
  startSabotage(type) {
    if (!this.canSabotage()) return false;
    const s = this.sab;
    s.type = type; s.both = 0;
    if (type === 'lights' && this.cut > 0) this.endCut(true); // now it's dark until someone fixes it
    s.holds = { reactor_a: {}, reactor_b: {} };
    if (type === 'reactor') s.timer = 40;
    if (type === 'o2') { s.timer = 45; s.o2Done = {}; s.code = String(Math.floor(10000 + Math.random() * 90000)); }
    if (type === 'specimen') { s.timer = 45; this.spawnSpecimen(); }
    this.emit('sab', { type });
    Bots.onSabotage(type);
    return true;
  },
  fixSabotage(msg) {
    if (!this.sab.type) return;
    this.sab.type = null;
    this.sab.cooldown = 30;
    this.sab.holds = { reactor_a: {}, reactor_b: {} };
    this.spec = null;
    this.emit('fixed', { msg });
  },
  // The emergency button is locked during a crisis and while the specimen is loose.
  blocksButton() { return this.isCritical() || (!!this.sab && this.sab.type === 'specimen'); },

  // ---------- the loose specimen ----------
  // A creature from the lab that hunts whoever it can see, impostors included, until it is contained,
  // it tires after 45 seconds, or a meeting is called.
  spawnSpecimen() {
    const p = MAP.specimen;
    this.spec = { x: p.x, y: p.y, facing: 1, mode: 0, target: -1, path: null, pi: 0, repath: 0, wander: null, feed: 0, lunge: 0, lungeCd: 1, dir: null, moving: false };
  },
  updateSpecimen(dt) {
    const s = this.spec;
    if (!s) return;
    s.lungeCd = Math.max(0, s.lungeCd - dt);
    if (s.feed > 0) { s.feed -= dt; s.moving = false; s.mode = 2; return; }
    let prey = null, pd = 360;
    for (const p of this.players) {
      if (!p.alive || p.inVent || p.camo >= 0) continue;
      const d = Math.hypot(p.x - s.x, p.y - s.y);
      if (d < pd && Nav.los(s.x, s.y - 8, p.x, p.y - 8)) { pd = d; prey = p; }
    }
    if (prey && prey.id !== s.target) { s.target = prey.id; s.repath = 0; this.emit('specSpot', { p: prey.id }, prey.id); }
    if (!prey) s.target = -1;
    if (prey && pd < 95 && s.lungeCd <= 0) { s.lunge = 0.35; s.lungeCd = 1.8; s.dir = { x: (prey.x - s.x) / pd, y: (prey.y - s.y) / pd }; }
    let mx = 0, my = 0;
    if (s.lunge > 0) {
      s.lunge -= dt;
      mx = s.dir.x * 300 * dt; my = s.dir.y * 300 * dt;
      s.mode = 3;
    } else {
      if (!prey && (!s.wander || Math.hypot(s.wander.x - s.x, s.wander.y - s.y) < 24)) {
        s.wander = MAP.randomPointIn(MAP.rooms[Math.floor(Math.random() * MAP.rooms.length)]);
        s.repath = 0;
      }
      const goal = prey || s.wander;
      s.repath -= dt;
      if (s.repath <= 0) { s.path = Nav.findPath(s.x, s.y, goal.x, goal.y); s.pi = 0; s.repath = prey ? 0.4 : 4; }
      if (s.path && s.pi < s.path.length) {
        const wp = s.path[s.pi], dx = wp.x - s.x, dy = wp.y - s.y, d = Math.hypot(dx, dy);
        if (d < 8) s.pi++;
        else { const step = Math.min(d, (prey ? 172 : 100) * dt); mx = (dx / d) * step; my = (dy / d) * step; }
      } else if (!prey) s.wander = null;
      s.mode = prey ? 1 : 0;
    }
    if (mx || my) { Nav.moveCircle(s, mx, my, false); if (Math.abs(mx) > 0.2) s.facing = mx > 0 ? 1 : -1; }
    s.moving = !!(mx || my);
    if (prey && Math.hypot(prey.x - s.x, prey.y - s.y) < 30) this.specimenKill(prey);
  },
  specimenKill(v) {
    const s = this.spec;
    if (this.shielded(v)) {
      // It bounces off the force field and stops, dazed, for a moment.
      this.endPower(v);
      s.feed = 1.5; s.target = -1; s.path = null; s.lunge = 0;
      this.emit('blocked', { k: -1, v: v.id, how: 'specimen', x: Math.round(v.x), y: Math.round(v.y) });
      return;
    }
    this.endPower(v);
    v.alive = false; v.ghost = true; v.inVent = null; v.scanning = false; v.watching = false;
    this.dropDisguises(v);
    this.clearHolds(v.id);
    const body = { id: v.id, color: v.color, x: v.x, y: v.y, facing: s.x <= v.x ? 1 : -1, room: MAP.roomName(v.x, v.y), time: this.time, reported: false, killer: -1 };
    this.bodies.push(body);
    const cam = this.watchingCam(v.x, v.y);
    if (cam) this.record(cam, { id: -1 }, v, 'specimen', null, body);
    this.lastMoment(v, body, -1, s, 'specimen');
    s.feed = 2.5; s.target = -1; s.path = null;
    this.emit('kill', { k: -1, v: v.id, x: Math.round(v.x), y: Math.round(v.y), f: body.facing, how: 'specimen', sx: Math.round(s.x), sy: Math.round(s.y) });
    this.checkWin();
  },
  sabStationActive(st) {
    const s = this.sab;
    if (!s.type || st.type !== s.type) return false;
    if (s.type === 'o2' && s.o2Done[st.id]) return false;
    return true;
  },
  clearHolds(pid) {
    if (!this.sab) return;
    for (const id in this.sab.holds) delete this.sab.holds[id][pid];
  },
  reactorHeld(stId) {
    const st = MAP.stationById[stId];
    const near = (p) => p.alive && Math.hypot(p.x - st.x, p.y - st.y) < 90;
    for (const pid in this.sab.holds[stId]) if (near(this.players[pid])) return true;
    return this.players.some((p) => p.isBot && p.ai && p.ai.holding === stId && near(p));
  },
  updateSabotage(dt) {
    const s = this.sab;
    const lightsTarget = s.type === 'lights' || this.cut > 0 ? (this.firstPerson() ? TORCH.dark : VISION.lightsOff) : 1;
    this.lights += (lightsTarget - this.lights) * Math.min(1, dt * 2.5);
    if (!s.type) { s.cooldown = Math.max(0, s.cooldown - dt); return; }
    if (s.type === 'specimen') {
      s.timer -= dt;
      this.updateSpecimen(dt);
      if (s.type === 'specimen' && s.timer <= 0) this.fixSabotage('The specimen slithered back into its tank.');
      return;
    }
    if (!this.isCritical()) return;
    s.timer -= dt;
    if (s.type === 'reactor') {
      if (this.reactorHeld('reactor_a') && this.reactorHeld('reactor_b')) {
        s.both += dt;
        if (s.both > 0.4) this.fixSabotage();
      } else s.both = 0;
    }
    if (s.type === 'o2' && s.o2Done.o2_green && s.o2Done.o2_admin) this.fixSabotage();
    if (s.type && s.timer <= 0) this.end('imp', s.type === 'reactor' ? 'The reactor melted down.' : 'The oxygen ran out.');
  },

  // ---------- meetings ----------
  // The task bar everyone sees. In chaos mode it only moves at meetings: a bar that stayed put when you
  // finished a task would tell you you're an impostor.
  taskBar() { return this.settings.chaos ? this.barShown : this.taskProgress().frac; },
  startMeeting(caller, type, body) {
    if (this.settings.chaos) this.barShown = this.taskProgress().frac;
    if (this.state !== 'play') return;
    this.state = 'meeting';
    this.players.forEach((p) => { p.inVent = null; p.scanning = false; p.watching = false; p.moving = false; p.look = -1; p.lookT = 0; p.powerT = 0; p.camo = -1; });
    this.fakes = [];
    this.players.forEach((p) => { p.torch = false; p.charge = 1; p.blood = p.racing = p.flat = 0; });
    if (this.cut > 0) { this.endCut(true); this.lights = 1; }
    this.sab.holds = { reactor_a: {}, reactor_b: {} };
    if (this.isCritical() || this.sab.type === 'specimen') { this.sab.type = null; this.sab.cooldown = 20; this.spec = null; }
    const footage = this.recs.map(({ after, ...clip }) => clip);
    this.recs = [];
    // Only a body somebody found still has a helmet to look at.
    const helmet = (body && body.helmet) || null;
    this.meeting = { phase: 'splash', timer: 2.7, caller, type, body, footage, helmet, votes: {}, queue: [], chatT: 0, schedule: [], ejected: null };
    Bots.onFootage(footage);
    if (helmet) Bots.onHelmet(helmet);
    this.emit('meeting', { caller: caller.id, type, body: body ? { id: body.id, room: body.room } : null, footage, ...(helmet ? { helmet } : {}) });
  },
  tally() {
    const t = {};
    for (const v of Object.values(this.meeting.votes)) t[v] = (t[v] || 0) + 1;
    return t;
  },
  beginDiscussion() {
    const m = this.meeting;
    m.phase = 'discuss';
    m.timer = this.settings.discuss;
    m.queue = Bots.meetingTalk({ caller: m.caller, type: m.type, body: m.body, footage: m.footage, helmet: m.helmet }).sort((a, b) => a.t - b.t);
    m.chatT = 0;
    if (m.timer <= 0) return this.beginVoting();
    this.emit('phase', { phase: 'discuss', timer: m.timer });
  },
  beginVoting() {
    const m = this.meeting;
    m.phase = 'vote';
    m.timer = this.settings.vote;
    const maxT = Math.max(4, Math.min(m.timer * 0.65, 22));
    const r = (a, b) => a + Math.random() * (b - a);
    m.schedule = this.players.filter((p) => p.isBot && p.alive).map((b) => ({ id: b.id, t: b.ai.knownImp != null ? r(1.5, 5) : r(3, maxT) }));
    this.emit('phase', { phase: 'vote', timer: m.timer });
  },
  queueChat(lines) {
    const m = this.meeting;
    m.queue.push(...lines);
    m.queue.sort((a, b) => a.t - b.t);
  },
  processChat(dt) {
    const m = this.meeting;
    m.chatT += dt;
    while (m.queue.length && m.queue[0].t <= m.chatT) {
      const line = m.queue.shift();
      if (!this.players[line.id].alive) continue;
      this.emit('chat', { id: line.id, text: line.text });
      if (line.accuse) {
        const replies = Bots.applyAccuse(line.id, line.accuse.target, line.accuse.strength);
        this.queueChat(replies.map((rp) => ({ t: m.chatT + 1.2 + Math.random() * 1.2, id: rp.id, text: rp.text })));
      }
      if (line.vouch != null) Bots.applyVouch(line.id, line.vouch, line.soft);
    }
  },
  humanChat(p, text) {
    const m = this.meeting;
    this.emit('chat', { id: p.id, text });
    const replies = Bots.onHumanChat(p.id, text);
    this.queueChat(replies.map((rp) => ({ t: m.chatT + 1 + Math.random() * 1.5, id: rp.id, text: rp.text })));
  },
  castVote(voterId, target) {
    const m = this.meeting;
    if (m.votes[voterId] !== undefined) return;
    m.votes[voterId] = target;
    this.emit('voted', { id: voterId });
    if (this.alive().every((p) => m.votes[p.id] !== undefined)) m.timer = Math.min(m.timer, 1.2);
  },
  reveal() {
    const m = this.meeting;
    m.phase = 'results';
    m.timer = 4.2;
    // Superpower mode: a hypnotized player's vote copies their hypnotist's, whatever they picked.
    for (const h of this.players) {
      if (h.hypno == null) continue;
      const v = this.players[h.hypno];
      if (h.alive && v && v.alive && m.votes[h.id] !== undefined) {
        m.votes[v.id] = m.votes[h.id];
        this.emit('hypnotized', { by: h.id }, v.id);
        this.emit('hypnoDone', { v: v.id }, h.id);
      }
      h.hypno = null;
    }
    this.emit('reveal', { votes: m.votes });
  },
  finishVoting() {
    const m = this.meeting;
    const t = this.tally();
    let best = null, bestN = 0, tie = false;
    for (const [k, n] of Object.entries(t)) {
      if (n > bestN) { best = k; bestN = n; tie = false; } else if (n === bestN) tie = true;
    }
    let ejected = null, line1, line2 = '';
    const confirm = this.settings.confirmEjects;
    if (!best || tie) line1 = 'No one was ejected. (Tie)';
    else if (best === 'skip') line1 = 'No one was ejected. (Skipped)';
    else {
      ejected = this.players[+best];
      line1 = !confirm ? `${ejected.name} was ejected.` : ejected.role === 'imp' ? (ejected.unaware ? `${ejected.name} was an Impostor, and never found out.` : `${ejected.name} was an Impostor.`) : ejected.sheriff ? `${ejected.name} was the Sheriff.` : `${ejected.name} was not an Impostor.`;
    }
    if (confirm) {
      const left = this.players.filter((p) => p.alive && p.role === 'imp' && p !== ejected).length;
      line2 = `${left} Impostor${left === 1 ? '' : 's'} remain${left === 1 ? 's' : ''}.`;
    }
    // With roles hidden on eject, a role-specific sound would give the answer away.
    const clip = ejected && confirm ? (ejected.role === 'imp' ? 'ejectImp' : 'ejectCrew') : null;
    m.phase = 'eject';
    m.timer = ejectDuration(clip);
    m.ejected = ejected;
    this.emit('eject', { id: ejected ? ejected.id : null, line1, line2, clip, T: m.timer });
  },
  updateMeeting(dt) {
    const m = this.meeting;
    m.timer -= dt;
    if (m.phase === 'splash') { if (m.timer <= 0) this.beginDiscussion(); return; }
    if (m.phase === 'discuss' || m.phase === 'vote') this.processChat(dt);
    if (m.phase === 'discuss') { if (m.timer <= 0) this.beginVoting(); return; }
    if (m.phase === 'vote') {
      const elapsed = this.settings.vote - m.timer;
      for (const s of m.schedule) {
        if (s.done || elapsed < s.t) continue;
        s.done = true;
        const b = this.players[s.id];
        if (b.alive && b.isBot) this.castVote(s.id, Bots.decideVote(b, this.tally()));
      }
      if (m.timer <= 0) {
        this.alive().forEach((p) => { if (m.votes[p.id] === undefined) m.votes[p.id] = 'skip'; });
        this.reveal();
      }
      return;
    }
    if (m.phase === 'results') { if (m.timer <= 0) this.finishVoting(); return; }
    if (m.phase === 'eject' && m.timer <= 0) this.afterMeeting(m.ejected);
  },
  afterMeeting(ejected) {
    this.bodies = [];
    if (ejected) { ejected.alive = false; ejected.ghost = true; ejected.ejected = true; }
    this.players.forEach((p, i) => {
      const s = MAP.spawn[i % MAP.spawn.length];
      p.inVent = null; p.moving = false;
      this.teleport(p, s.x, s.y);
      if (p.role === 'imp' || p.sheriff || this.settings.chaos) p.killCd = this.settings.killCd;
      p.powerCd = Math.max(p.powerCd, 10);
      p.hypno = null;
    });
    this.buttonCd = 15;
    this.camOff = {};
    this.sab.cooldown = Math.max(this.sab.cooldown, 12);
    Bots.afterMeeting();
    this.meeting = null;
    this.state = 'play';
    this.emit('afterMeeting', { ejected: ejected ? ejected.id : null });
    this.checkWin();
  },

  // ---------- win conditions ----------
  checkWin() {
    if (this.state !== 'play' && this.state !== 'meeting') return;
    const imps = this.aliveImps().length, crew = this.aliveCrew().length;
    if (imps === 0) return this.end('crew', 'Every impostor was found.');
    if (imps >= crew) return this.end('imp', 'The impostors outnumber the crew.');
    const tp = this.taskProgress();
    if (tp.total > 0 && tp.done >= tp.total) return this.end('crew', 'The crew finished every task.');
  },
  end(winner, reason) {
    if (this.state === 'end') return;
    this.state = 'end';
    this.meeting = null;
    const sheriff = this.players.find((p) => p.sheriff);
    this.emit('end', { winner, reason, roles: this.players.map((p) => p.role), alive: this.players.map((p) => p.alive), sheriff: sheriff ? sheriff.id : null, unaware: this.players.filter((p) => p.unaware).map((p) => p.id) });
  },

  // ---------- per tick ----------
  update(dt) {
    if (this.state === 'intro') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) { this.state = 'play'; this.emit('play', {}); }
      return;
    }
    if (this.state === 'meeting') return this.updateMeeting(dt);
    if (this.state !== 'play') return;
    this.time += dt;
    if ((this.quakeT -= dt) <= 0) {
      this.quakeT = 40 + Math.random() * 45;
      this.emit('quake', { s: Math.round((0.55 + Math.random() * 0.45) * 100) / 100 });
    }
    this.buttonCd = Math.max(0, this.buttonCd - dt);
    for (const p of this.players) if ((p.role === 'imp' || p.sheriff || this.settings.chaos) && p.alive && !p.inVent) p.killCd = Math.max(0, p.killCd - dt);
    for (const p of this.players) if (p.look >= 0 && (p.lookT -= dt) <= 0) this.revert(p);
    if (this.settings.powers) {
      for (const p of this.players) {
        if (p.powerCd > 0) p.powerCd = Math.max(0, p.powerCd - dt);
        if (p.powerT > 0 && (p.powerT -= dt) <= 0) this.endPower(p);
      }
      this.updateFakes(dt);
    }
    this.updateClues(dt);
    Bots.global(dt);
    for (const p of this.players) if (p.isBot) { Bots.update(p, dt); Bots.turn(p, dt); }
    this.updateTorches(dt);
    if (this.state === 'play') this.updateCuts(dt);
    if (this.state === 'play') this.updateSabotage(dt);
    if (this.state === 'play') this.updateCameras(dt);
  },

  // ---------- commands from human players ----------
  handle(pid, cmd) {
    const p = this.players[pid];
    if (!p || p.isBot || !cmd || typeof cmd.t !== 'string') return;
    const near = (o, r) => o && Math.hypot(p.x - o.x, p.y - o.y) < r;
    const st = typeof cmd.st === 'string' ? MAP.stationById[cmd.st] : null;
    if (cmd.t === 'pos') return this.onPos(p, cmd);
    if (cmd.t === 'skip') {
      if (this.humans().length !== 1) return;
      if (this.state === 'intro') this.phaseT = 0;
      else if (this.meeting && this.meeting.phase === 'eject') this.meeting.timer = 0;
      return;
    }
    if (this.state === 'meeting') {
      const m = this.meeting;
      if (cmd.t === 'vote' && m.phase === 'vote' && p.alive) {
        const tgt = cmd.target === 'skip' ? 'skip' : this.players[cmd.target] && this.players[cmd.target].alive ? +cmd.target : null;
        if (tgt !== null) this.castVote(p.id, tgt);
      } else if (cmd.t === 'chat' && (m.phase === 'discuss' || m.phase === 'vote') && p.alive) {
        const text = String(cmd.text || '').trim().slice(0, 80);
        if (text) this.humanChat(p, text);
      }
      return;
    }
    if (this.state !== 'play') return;
    switch (cmd.t) {
      case 'button':
        if (near(MAP.button, RANGE.button + 30)) this.callEmergency(p);
        break;
      case 'report': {
        if (!p.alive || p.inVent) break;
        const b = this.bodies.find((b) => !b.reported && near(b, RANGE.report + 40) && Nav.los(p.x, p.y - 8, b.x, b.y - 8));
        if (b) this.report(p, b);
        break;
      }
      case 'kill': {
        const chaos = this.settings.chaos;
        if ((!this.isImp(p) && !p.sheriff && !chaos) || !p.alive || p.inVent || p.killCd > 0) break;
        let best = null, bd = RANGE.kill + 25;
        for (const v of this.players) {
          // An impostor who knows it also knows their partners; one who doesn't can swing at anyone.
          if (v === p || !v.alive || v.inVent || v.camo >= 0 || (this.isImp(p) && v.role === 'imp') || !this.aimsAt(p, v)) continue;
          const d = Math.hypot(v.x - p.x, v.y - p.y);
          if (d < bd && Nav.los(p.x, p.y - 8, v.x, v.y - 8)) { bd = d; best = v; }
        }
        // Superpower mode: a decoy or clone looks just like the real thing, up close too.
        let fake = null;
        for (const f of this.fakes) {
          if (f.owner === p.id || (this.isImp(p) && this.players[f.owner].role === 'imp') || !this.aimsAt(p, f)) continue;
          const d = Math.hypot(f.x - p.x, f.y - p.y);
          if (d < bd && Nav.los(p.x, p.y - 8, f.x, f.y - 8)) { bd = d; fake = f; }
        }
        if (fake) this.hitFake(p, fake, p.sheriff ? 'shot' : chaos && !this.isImp(p) ? 'swing' : 'knife');
        else if (best) { if (p.sheriff) this.shoot(p, best); else if (chaos) this.swing(p, best); else this.kill(p, best); }
        break;
      }
      case 'torch':
        this.setTorch(p, cmd.on);
        break;
      case 'power':
        this.usePower(p, { room: typeof cmd.room === 'string' ? cmd.room : null });
        break;
      case 'shift':
        if (p.look >= 0) this.revert(p);
        else this.shapeshift(p, this.players[cmd.target]);
        break;
      case 'cam': {
        // The camera the player is under on their own screen; on the server their position can trail
        // behind a little, so the check here is more forgiving.
        const cam = MAP.camById[cmd.id] || MAP.cams.find((c) => near(c, RANGE.cam + 20) && !this.camIsOff(c));
        if (!cam || this.camIsOff(cam) || !this.isImp(p) || !p.alive) break;
        if (near(cam, RANGE.cam + 70)) this.disableCam(p, cam);
        else this.emit('toast', { msg: 'Get right under the camera to switch it off.', kind: 'bad' }, p.id);
        break;
      }
      case 'vent':
        if (p.inVent) this.exitVent(p);
        else if (this.isImp(p) && p.alive) {
          const v = MAP.vents.find((v) => near(v, RANGE.vent + 25));
          if (v) this.enterVent(p, v);
        }
        break;
      case 'ventTo':
        if (p.inVent && MAP.ventById[p.inVent].links.includes(cmd.id)) this.moveVent(p, MAP.ventById[cmd.id]);
        break;
      case 'sab':
        if (this.isImp(p) && ['lights', 'reactor', 'o2', 'specimen'].includes(cmd.type)) this.startSabotage(cmd.type);
        break;
      case 'task': {
        if (this.isImp(p)) break;
        const task = p.tasks.find((t) => t.station.id === cmd.st && !t.done);
        if (task && near(task.station, RANGE.use + 60)) this.completeTask(p, task);
        break;
      }
      case 'scan':
        p.scanning = !!cmd.on && !this.isImp(p) && p.alive && near(MAP.stations.find((s) => s.type === 'scan'), RANGE.use + 60);
        break;
      case 'watch':
        p.watching = !!cmd.on && this.canWatch(p);
        break;
      case 'lights':
        if (p.alive && this.sab.type === 'lights' && near(MAP.stationById.lights, RANGE.use + 60)) this.fixSabotage();
        break;
      case 'contain':
        if (p.alive && this.sab.type === 'specimen' && near(MAP.stationById.contain, RANGE.use + 60)) this.fixSabotage(`${p.name} sealed the specimen back in its tank!`);
        break;
      case 'o2':
        if (p.alive && st && st.type === 'o2' && this.sabStationActive(st) && near(st, RANGE.use + 60)) {
          this.sab.o2Done[st.id] = true;
          if (!(this.sab.o2Done.o2_green && this.sab.o2Done.o2_admin)) this.emit('toast', { msg: 'Panel restored. One more to go!', kind: 'good' }, p.id);
        }
        break;
      case 'hold':
        if (st && st.type === 'reactor' && this.sab.type === 'reactor') {
          if (cmd.on && p.alive && near(st, RANGE.use + 60)) this.sab.holds[st.id][p.id] = true;
          else delete this.sab.holds[st.id][p.id];
        }
        break;
    }
  },

  // Human players move on their own screen and report where they are; reject impossible jumps.
  onPos(p, cmd) {
    if (this.state !== 'play' || p.inVent || (cmd.tp | 0) !== p.tp) return;
    const x = +cmd.x, y = +cmd.y;
    if (!isFinite(x) || !isFinite(y)) return;
    const d = Math.hypot(x - p.x, y - p.y);
    const inside = p.ghost ? x > 0 && y > 0 && x < MAP.width && y < MAP.height : MAP.tileAt(x, y) === 1;
    if (d > 300 || !inside) { this.teleport(p, p.x, p.y); return; }
    if (p.camo >= 0 && d > 2) this.endPower(p);
    p.x = x; p.y = y;
    p.facing = cmd.f === -1 ? -1 : 1;
    if (typeof cmd.yaw === 'number' && isFinite(cmd.yaw)) p.yaw = cmd.yaw % (Math.PI * 2);
    p.moving = !!cmd.m;
    const scan = p.scanning && MAP.stations.find((s) => s.type === 'scan');
    if (scan && Math.hypot(p.x - scan.x, p.y - scan.y) > RANGE.use + 60) p.scanning = false;
    if (p.watching && !this.canWatch(p)) p.watching = false;
  },

  // A human left mid-game: a bot takes over their character so the match can continue.
  dropHuman(pid) {
    const p = this.players[pid];
    if (!p || p.isBot) return;
    p.isBot = true;
    p.scanning = false;
    p.watching = false;
    this.clearHolds(pid);
    Bots.init(p);
    const m = this.meeting;
    if (m && m.phase === 'vote' && p.alive && m.votes[pid] === undefined) m.schedule.push({ id: pid, t: this.settings.vote - m.timer + 1 });
    if (this.state !== 'idle' && this.state !== 'end') this.emit('toast', { msg: `${p.name} left. A bot is playing for them.`, kind: '' });
  },

  snapshot(pid) {
    const me = this.players[pid];
    const s = this.sab;
    const m = this.meeting;
    // First person adds which way each one looks, last in its row.
    const yaw = (o) => (this.firstPerson() ? [Math.round(o.yaw * 100) / 100] : []);
    return {
      s: this.state,
      // [x, y, facing, moving, alive, inVent, scanning, look, power effects (1 speed, 2 force field, 4 flashlight, 8 blood), camo prop]
      ps: this.players.map((p) => [Math.round(p.x), Math.round(p.y), p.facing, p.moving ? 1 : 0, p.alive ? 1 : 0, p.inVent ? 1 : 0, p.scanning ? 1 : 0, p.look, (this.powerOn(p, 'speed') ? 1 : 0) | (this.shielded(p) ? 2 : 0) | (p.torch ? 4 : 0) | (p.blood > 0 ? 8 : 0), p.camo, ...yaw(p)]),
      b: this.bodies.map((b) => [b.id, Math.round(b.x), Math.round(b.y), b.facing, b.reported ? 1 : 0]),
      // decoys and clones: [id, owner, x, y, facing, moving, look, kind]. Only the owner is told the kind (1 decoy, 2 clone).
      fk: this.fakes.length ? this.fakes.map((f) => [f.fid, f.owner, Math.round(f.x), Math.round(f.y), f.facing, f.moving ? 1 : 0, f.look, f.owner === pid ? (f.kind === 'decoy' ? 1 : 2) : 0, ...yaw(f), ...(this.firstPerson() ? [f.torch ? 1 : 0] : [])]) : null,
      sab: {
        type: s.type, timer: s.timer, cd: s.cooldown, o2: s.o2Done, code: s.type === 'o2' ? s.code : '',
        held: s.type === 'reactor' ? { reactor_a: this.reactorHeld('reactor_a'), reactor_b: this.reactorHeld('reactor_b') } : null,
      },
      lights: this.lights,
      cut: this.cut > 0 ? 1 : 0,
      cams: this.settings.cameras ? MAP.cams.map((c) => Math.ceil(this.camOff[c.id] || 0)) : null,
      cw: this.settings.cameras ? this.camViewers().length : 0,
      spec: this.spec ? [Math.round(this.spec.x), Math.round(this.spec.y), this.spec.facing, this.spec.mode, this.spec.target] : null,
      btn: this.buttonCd,
      tasks: this.taskBar(),
      me: me && { role: this.roleShown(me), sh: me.sheriff ? 1 : 0, alive: me.alive, tasks: me.tasks.map((t) => [t.station.id, t.done ? 1 : 0]), kcd: me.killCd, em: me.emergencies, tp: me.tp, vent: me.inVent, ss: me.unaware ? 0 : me.shifts, lt: Math.ceil(me.lookT), pw: me.power, pt: Math.round(me.powerT * 10) / 10, pc: Math.round(me.powerCd * 10) / 10, hy: me.hypno == null ? -1 : me.hypno, ch: Math.round(me.charge * 100) / 100, ...(this.hasClues() ? { hs: this.sensor(me) } : {}) },
      m: m && { phase: m.phase, timer: m.timer },
    };
  },
};
