// This player's view of the match. Mirrors engine snapshots, predicts the player's own movement so it
// feels instant, and turns engine events into sounds and screens.
const Client = {
  mode: null, // 'solo' | 'online'
  net: null,
  state: 'menu',
  paused: false,
  myId: 0,
  role: 'crew',
  sheriff: false,
  team: new Set(),
  nImp: 1,
  settings: { speed: 1, confirmEjects: true, killCd: 25, cameras: false },
  cams: [],
  camWatch: 0, // how many players are at the security monitors
  camTarget: null,
  spec: null,
  shifts: 0,
  lookT: 0,
  power: null, // superpower mode: this player's power, how long it has left and its cooldown
  powerT: 0,
  powerCd: 0,
  hypno: -1, // who this player has hypnotized, until the next meeting
  fakes: [], // decoys and clones, drawn like players
  specChase: 0,
  specGrowlT: 0,
  players: [],
  me: null,
  bodies: [],
  sab: { type: null, timer: 0, cd: 0, o2: {}, code: '', held: null },
  lights: 1,
  cut: false, // first person: a power cut is on
  charge: 1, // what's left in the flashlight's battery
  buttonCd: 0,
  taskFrac: 0,
  myTasks: [],
  localDone: new Set(),
  killCd: 0,
  emergencies: 1,
  tp: 0,
  myVent: null,
  meeting: null,
  ventAnims: {},
  flash: 0,
  dread: 0, // fear effects: a red heartbeat pulse at the screen edges, a glitch, flickering lights
  glitch: 0,
  flicker: 0,
  seenBodies: new Set(), // bodies this player has already stumbled onto
  useTarget: null,
  ventTarget: null,
  time: 0,
  lastAlarm: 0,
  petTold: new Set(),
  petWhineT: 0,
  sendT: 0,
  firstSnap: false,
  room: '',

  // First-person matches: whether this one is, and whether a spot is in front of this player.
  firstPerson() { return this.settings.view === 'first' && !!window.FP; },
  inView(x, y, minCos = 0.5) { return !this.firstPerson() || facesPoint(this.me, x, y, minCos); },
  aimsAt(o) { return !this.firstPerson() || facesPoint(this.me, o.x, o.y, FIRST.aim); },
  lookAtButton() { if (this.firstPerson()) { Input.look.yaw = this.me.yaw = Math.atan2(MAP.button.y - this.me.y, MAP.button.x - this.me.x); Input.look.pitch = 0; } },

  begin(mode, net) {
    this.mode = mode;
    this.net = net;
    this.paused = false;
  },
  send(cmd) { if (this.net) this.net.send(cmd); },
  stop() {
    Sound.ambient.stop();
    if (this.mode === 'solo') LocalNet.stop();
    this.mode = null;
    this.net = null;
    this.players = [];
    this.me = null;
    this.state = 'menu';
  },

  // ---------- engine → client ----------
  onEvent(ev) {
    switch (ev.e) {
      case 'start': return this.onStart(ev);
      case 'play':
        this.state = 'play';
        UI.endIntro();
        Sound.ambient.start();
        Sound.ambient.setGhost(!this.me.alive);
        break;
      case 'teleport': {
        if (!this.me) break;
        const far = Math.hypot(ev.x - this.me.x, ev.y - this.me.y) > 300;
        this.me.x = ev.x; this.me.y = ev.y; this.me.vx = this.me.vy = 0;
        this.tp = ev.tp;
        if (far) Renderer.snapCamera();
        break;
      }
      case 'kill': {
        const v = this.players[ev.v], k = this.players[ev.k];
        const how = ev.how || 'knife';
        if (v) v.alive = false;
        if (ev.v === this.myId) {
          TaskUI.close(); UI.closeMap();
          Sound.playClip('kill', 'scare');
          Sound.ambient.setGhost(true);
          // A misfiring Sheriff sees the innocent they aimed at in the killer's place; a disguised killer
          // shows their disguise, with who it really was.
          const seen = k && k.look >= 0 ? { ...this.players[k.look], real: k } : k;
          UI.showKilled(how === 'misfire' ? this.players[ev.t] : seen, how);
          break;
        }
        // Whoever sees it happen gets the scare: a sting, a red flash, the screen jolts and glitches.
        const saw = this.me.alive && ev.k !== this.myId && this.canSeePoint(ev.x, ev.y, 30) && this.inView(ev.x, ev.y);
        if (ev.k === this.myId) {
          Sound.playClip('kill', 'sting');
          this.flash = 1;
          this.glitch = 0.3;
          KillFX.shake(0.35, 8);
          if (this.firstPerson() && how === 'knife') FP.fx.strike();
        } else if (saw) {
          Sound.playClip('kill', 'sting');
          this.flash = 0.9;
          this.dread = 1;
          this.glitch = 0.45;
          KillFX.shake(0.45, 11);
          Renderer.punch(0.1);
          Sound.ambient.spike(0.9);
        }
        if (saw || ev.k === this.myId) this.seenBodies.add(ev.v);
        if (how === 'misfire' && ev.t === this.myId) UI.toast(`${k.name} was the Sheriff and shot at you. Being innocent saved you!`, 'good');
        // The renderer only shows it to players who can see the spot.
        if (v) KillFX.spawn(ev.x, ev.y, v, ev.f || 1, how, ev.sx, ev.sy);
        break;
      }
      // Chaos mode: someone took a swing and nothing happened.
      case 'swing': {
        const p = this.players[ev.p], v = this.players[ev.v];
        const mine = ev.p === this.myId, atMe = ev.v === this.myId;
        if (mine || atMe || !this.me.alive || this.canSeePoint(ev.x, ev.y, 30)) { KillFX.whiff(ev.x, ev.y, ev.vx, ev.vy); Sound.play('whoosh'); }
        if (mine) UI.toast(`You swung at ${v.name}… nothing happened.`, '');
        else if (atMe && this.me.alive) UI.toast(`${this.display(p).name} swung at you… and nothing happened!`, 'bad');
        break;
      }
      // Chaos mode: my knife just worked, so I'm an impostor.
      case 'awaken':
        this.role = 'imp';
        this.team = new Set(ev.team || []);
        UI.showAwaken();
        break;
      case 'shift': {
        const p = this.players[ev.p];
        if (p) p.look = ev.look;
        if (ev.p === this.myId || !this.me.alive || this.canSeePoint(ev.x, ev.y, 30)) { KillFX.puff(ev.x, ev.y); Sound.play('shift'); }
        if (ev.p === this.myId) UI.toast(ev.look >= 0 ? `🎭 You look like ${this.players[ev.look].name} for ${SHIFT_TIME} seconds.` : '🎭 You are yourself again.', ev.look >= 0 ? 'bad' : '');
        break;
      }
      // Superpower mode: someone used (or lost) their power.
      case 'power': {
        const p = this.players[ev.p];
        if (!p || !this.me) break;
        const mine = ev.p === this.myId;
        const seen = (x, y) => mine || !this.me.alive || this.canSeePoint(x, y, 30);
        if (mine) {
          if (ev.on) { this.powerT = POWERS[ev.kind].dur; this.powerCd = POWERS[ev.kind].cd; } else this.powerT = 0;
          if (!ev.on && ev.kind === 'camo') p.camo = -1;
        }
        if (ev.kind === 'hypno') {
          const v = this.players[ev.t];
          KillFX.hypno(ev.x, ev.y);
          Sound.play('hypno');
          UI.toast(`💫 You hypnotized ${v.name}. At the next meeting their vote will copy yours.`, 'good');
          this.hypno = ev.t;
        } else if (ev.kind === 'decoy') {
          Sound.play('camo');
          UI.toast('🎭 Decoy left behind. If anyone attacks it, you\'ll find out who.', 'good');
        } else if (ev.kind === 'clone') {
          if (seen(ev.x, ev.y)) { KillFX.burst(ev.x, ev.y, '#c28bff'); KillFX.puff(ev.x, ev.y); Sound.play('clone'); }
          if (mine) UI.toast('👥 Clones are out! They\'ll run for 15 seconds.', 'good');
        } else if (ev.kind === 'blink') {
          const a = seen(ev.x, ev.y), b = seen(ev.tx, ev.ty);
          if (a) KillFX.blink(ev.x, ev.y, this.display(p).color, false);
          if (b) KillFX.blink(ev.tx, ev.ty, this.display(p).color, true);
          if (a || b) Sound.play('blink');
        } else if (ev.kind === 'camo') {
          if (seen(ev.x, ev.y)) { KillFX.puff(ev.x, ev.y); Sound.play('camo'); }
          if (mine && ev.on) UI.toast('📦 You\'re camouflaged. Nobody can see or target you until you move.', 'good');
        } else if (ev.on && seen(ev.x, ev.y)) {
          if (ev.kind === 'speed') { Sound.play('speedUp'); KillFX.burst(ev.x, ev.y, '#ffd23f'); }
          else if (ev.kind === 'shield') { Sound.play('shieldUp'); KillFX.burst(ev.x, ev.y, '#5fd4ff'); }
          else if (ev.kind === 'xray' && mine) Sound.play('xray');
        }
        break;
      }
      // Superpower mode: a force field stopped a kill.
      case 'blocked': {
        const k = ev.k >= 0 ? this.players[ev.k] : null, v = this.players[ev.v];
        if (!v || !this.me) break;
        const mineV = ev.v === this.myId, mineK = ev.k === this.myId;
        if (mineV || mineK || !this.me.alive || this.canSeePoint(ev.x, ev.y, 30)) { KillFX.shieldBreak(ev.x, ev.y); Sound.play('shatter'); }
        if (mineV) {
          KillFX.shake(0.3, 6);
          if (!k) UI.toast('🛡 The snake bit your force field. It saved you!', 'good');
          else if (ev.how === 'shot') UI.toast(`🛡 ${this.display(k).name} shot at you! Your force field took it.`, 'good');
          else UI.toast(`🛡 ${this.display(k).name} tried to kill you! Your force field saved you.`, 'bad');
        } else if (mineK) UI.toast(`🛡 ${v.name}'s force field stopped you! They saw it was you.`, 'bad');
        else if (k && ev.how === 'knife' && (!this.me.alive || (this.canSeePoint(ev.x, ev.y, 30) && this.inView(ev.x, ev.y)))) UI.toast(`🛡 You saw ${this.display(k).name} try to kill ${v.name}! A force field saved them.`, 'bad');
        break;
      }
      // Superpower mode: a decoy or clone was attacked and popped.
      case 'fakePop': {
        if (!this.me) break;
        const k = this.players[ev.k], owner = this.players[ev.owner];
        const mineK = ev.k === this.myId, mineO = ev.owner === this.myId;
        if (mineK || !this.me.alive || this.canSeePoint(ev.x, ev.y, 30)) { KillFX.puff(ev.x, ev.y); KillFX.whiff(k.x, k.y, ev.x, ev.y); Sound.play('pop'); }
        const what = ev.kind === 'decoy' ? 'decoy' : 'clone';
        if (mineK) UI.toast(`It was ${owner.name}'s ${what}!${ev.kind === 'decoy' ? ' They know it was you.' : ''}`, 'bad');
        else if (mineO && ev.kind === 'decoy') {
          const who = this.display(k).name;
          UI.toast(ev.how === 'knife' ? `🎭 ${who} stabbed your decoy in ${ev.room}! Only an impostor has a knife.` : ev.how === 'shot' ? `🎭 ${who} shot your decoy in ${ev.room}.` : `🎭 ${who} swung at your decoy in ${ev.room}!`, 'bad');
          Sound.play('alarm');
        }
        break;
      }
      case 'fakeGone':
        if (this.me && (!this.me.alive || this.canSeePoint(ev.x, ev.y, 30))) KillFX.puff(ev.x, ev.y);
        break;
      // Superpower mode, at the vote reveal.
      case 'hypnotized':
        MeetingUI.system('💫 You were hypnotized! Your vote went where someone else\'s did.', 'bad');
        Sound.play('hypno');
        break;
      case 'hypnoDone':
        MeetingUI.system(`💫 ${this.players[ev.v].name}'s vote copied yours.`, 'good');
        break;
      case 'specSpot':
        if (ev.p === this.myId && this.me.alive) {
          this.specChase = 2.5;
          Sound.play('specScreech');
          UI.toast('RUN! The snake has spotted you!', 'bad');
        }
        break;
      case 'camOff': {
        const cam = MAP.camById[ev.id];
        if (ev.p === this.myId || this.canSeePoint(cam.x, cam.y)) Sound.play('camOff');
        break;
      }
      case 'vent': {
        const v = MAP.ventById[ev.id];
        this.ventAnims[ev.id] = 1;
        if (ev.p === this.myId || this.canSeePoint(v.x, v.y)) Sound.play('vent');
        break;
      }
      case 'meeting':
        this.state = 'meeting';
        Sound.ambient.setTension(0);
        TaskUI.close(); UI.closeMap(); Input.reset();
        MeetingUI.start(ev);
        break;
      case 'phase': MeetingUI.onPhase(ev); break;
      case 'chat': MeetingUI.onChat(ev); break;
      case 'voted': MeetingUI.onVoted(ev); break;
      case 'reveal': MeetingUI.onReveal(ev); break;
      case 'eject': MeetingUI.onEject(ev); break;
      case 'afterMeeting':
        this.state = 'play';
        MeetingUI.finish();
        if (ev.ejected === this.myId) UI.toast('You were ejected. As a ghost you can still help your team.', '');
        Renderer.snapCamera();
        this.lookAtButton();
        break;
      case 'sab': {
        if (ev.type === 'lights') { Sound.play('powerDown'); if (this.role !== 'imp') this.flicker = 1.8; }
        else Sound.play('sabotage');
        const where = MAP.sabRooms(ev.type);
        const msg = { lights: `Lights sabotaged! Fix them in the ${where}.`, reactor: `Reactor meltdown! Hold both scanners in ${where}.`, o2: `Oxygen depleting! Enter the code in ${where}.`, specimen: `🐍 A giant snake broke loose! Contain the specimen at the console in ${where}.` }[ev.type];
        if (ev.type === 'specimen') Sound.play('specRoar');
        UI.toast(msg, 'bad');
        break;
      }
      case 'fixed': {
        const k = TaskUI.kind();
        if (k === 'lights' || k === 'reactor' || k === 'o2' || k === 'contain') TaskUI.close(false);
        Sound.play('fixed');
        UI.toast(ev.msg || 'Sabotage repaired.', 'good');
        break;
      }
      // First person: the power fails by itself for a while.
      case 'cut':
        if (ev.on) { this.flicker = 1.8; Sound.play('powerDown'); UI.toast(`Power cut! It'll come back by itself.${this.me.alive ? ' Press T for your flashlight.' : ''}`, 'bad'); }
        else { this.flicker = 0; Sound.play('powerUp'); UI.toast('The power is back.', 'good'); }
        break;
      case 'toast': UI.toast(ev.msg, ev.kind); break;
      case 'quake': Station.quake(ev.s); break;
      case 'end': {
        this.state = 'end';
        TaskUI.close(); UI.closeMap();
        MeetingUI.abort();
        // Go by the real roles: in chaos mode an impostor may never have found out.
        const won = (ev.winner === 'imp') === (ev.roles[this.myId] === 'imp');
        Sound.ambient.stop();
        Sound.play(won ? 'victory' : 'defeat');
        UI.showEnd({ winner: ev.winner, reason: ev.reason, won, roles: ev.roles, alive: ev.alive, sheriff: ev.sheriff, unaware: ev.unaware || [] });
        break;
      }
    }
  },

  onStart(ev) {
    useMap(ev.map);
    this.myId = ev.you;
    this.role = ev.role;
    this.sheriff = !!ev.sheriff;
    this.team = new Set(ev.team || []);
    this.nImp = ev.nImp;
    this.settings = ev.settings;
    this.players = ev.roster.map((r) => ({
      id: r.id, name: r.name, color: r.color, cos: r.cos || NO_COS, x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0, yaw: 0, tyaw: 0,
      facing: 1, walk: 0, moving: false, alive: true, inVent: false, scanning: false,
      blink: false, blinkT: Math.random() * 4, petX: null, petY: 0, petFacing: 1, petMoving: false, petAlert: 0, look: -1,
      fx: 0, camo: -1,
    }));
    this.power = ev.power || null;
    this.powerT = 0;
    this.powerCd = 0;
    this.hypno = -1;
    this.fakes = [];
    this.me = this.players[this.myId];
    this.bodies = [];
    this.myTasks = [];
    this.localDone = new Set();
    this.ventAnims = {};
    this.flash = 0;
    this.dread = 0; this.glitch = 0; this.flicker = 0;
    this.seenBodies = new Set();
    this.petTold = new Set();
    this.petWhineT = 0;
    this.cams = [];
    this.camWatch = 0;
    this.camTarget = null;
    this.spec = null;
    this.specChase = 0;
    KillFX.reset();
    this.tp = 0;
    this.myVent = null;
    this.meeting = null;
    this.room = '';
    this.useTarget = null;
    this.ventTarget = null;
    this.firstSnap = true;
    this.state = 'intro';
    TaskUI.close(); UI.closeMap(); MeetingUI.abort();
    Input.reset();
    UI.showIntro();
  },

  onSnapshot(s) {
    if (!this.players.length || !this.me) return;
    if (s.s === 'play' && this.state === 'intro') { this.state = 'play'; UI.endIntro(); }
    if (s.s === 'intro' || s.s === 'play' || s.s === 'meeting') {
      if (this.state !== 'end') this.state = s.s;
    }
    const me = this.me;
    s.ps.forEach((a, id) => {
      const p = this.players[id];
      if (!p) return;
      p.alive = !!a[4]; p.inVent = !!a[5]; p.scanning = !!a[6]; p.look = a[7] == null ? -1 : a[7];
      p.fx = a[8] | 0; p.torch = !!(p.fx & 4); if (!(p.fx & 8)) p.bloodT = 0; p.camo = a[9] == null ? -1 : a[9];
      if (p !== me && a[10] != null) { p.tyaw = a[10]; if (this.firstSnap) p.yaw = a[10]; }
      p.tx = a[0]; p.ty = a[1];
      if (p === me) {
        if (this.firstSnap) { p.x = a[0]; p.y = a[1]; }
        return;
      }
      p.facing = a[2]; p.moving = !!a[3];
      if (this.firstSnap) { p.x = a[0]; p.y = a[1]; }
    });
    if (this.firstSnap) { this.firstSnap = false; this.lookAtButton(); Renderer.snapCamera(); }
    // Decoys and clones: keep each one's object so it moves smoothly between snapshots.
    const old = new Map(this.fakes.map((f) => [f.fid, f]));
    this.fakes = (s.fk || []).map(([fid, owner, x, y, facing, moving, look, kind, yaw = 0, torch = 0]) => {
      const f = old.get(fid) || { fid, owner, x, y, yaw, walk: Math.random() * 6, blink: false, blinkT: Math.random() * 4 };
      Object.assign(f, { tx: x, ty: y, tyaw: yaw, facing, moving: !!moving, torch: !!torch, look: look == null ? -1 : look, kind: kind === 1 ? 'decoy' : kind === 2 ? 'clone' : '' });
      return f;
    });
    this.bodies = s.b.map(([id, x, y, f, rep]) => ({ id, x, y, facing: f, reported: !!rep, color: this.players[id].color, cos: this.players[id].cos }));
    this.sab = s.sab;
    this.cams = s.cams || [];
    this.camWatch = s.cw || 0;
    const sp = s.spec;
    if (sp) {
      if (!this.spec) this.spec = { x: sp[0], y: sp[1], trail: [], trailT: 0, slideT: 0, body: new SnakeBody(sp[0], sp[1]) };
      Object.assign(this.spec, { tx: sp[0], ty: sp[1], facing: sp[2], mode: sp[3], target: sp[4] });
    } else this.spec = null;
    this.lights = s.lights;
    this.cut = !!s.cut;
    this.buttonCd = s.btn;
    this.taskFrac = s.tasks;
    this.meeting = s.m;
    if (s.me) {
      this.role = s.me.role;
      this.sheriff = !!s.me.sh;
      this.shifts = s.me.ss || 0;
      this.lookT = s.me.lt || 0;
      const wasCd = this.powerCd;
      this.power = s.me.pw || null;
      this.powerT = s.me.pt || 0;
      this.powerCd = s.me.pc || 0;
      this.hypno = s.me.hy == null ? -1 : s.me.hy;
      const had = this.charge; this.charge = s.me.ch == null ? 1 : s.me.ch;
      if (had > 0 && this.charge <= 0 && me.alive) { Sound.play('torch'); UI.toast('Your flashlight is flat. It recharges while it\'s off.', 'bad'); }
      const hs = s.me.hs, flat = this.heart && this.heart.flat;
      this.heart = hs ? { near: hs[0], race: hs[1], flat: hs[2], own: hs[3] } : null;
      if (hs && hs[2] && !flat && me.alive) Sound.play('flatline');
      if (wasCd > 0 && this.powerCd <= 0 && this.power && me.alive && this.state === 'play') Sound.play('powerReady');
      for (const [id, done] of s.me.tasks) if (done) this.localDone.delete(id);
      this.myTasks = s.me.tasks.map(([id, done]) => ({ station: MAP.stationById[id], done: !!done || this.localDone.has(id) }));
      this.killCd = s.me.kcd;
      this.emergencies = s.me.em;
      this.myVent = s.me.vent;
      if (s.me.tp > this.tp) { this.tp = s.me.tp; me.x = me.tx; me.y = me.ty; me.vx = me.vy = 0; }
      if (this.myVent) { const v = MAP.ventById[this.myVent]; me.x = v.x; me.y = v.y; }
    }
  },

  // The heart sensor's beat: quicker the closer somebody is, and quicker still for a heart that's racing.
  heart: null, beatAt: 0,
  updateHeart(dt) {
    for (const p of this.players) if (p.fx & 8) p.bloodT = (p.bloodT || 0) + dt;
    const h = this.heart;
    if (!h || this.state !== 'play' || !this.me.alive || h.flat) return;
    const every = h.race ? 0.4 : h.own ? 0.62 : h.near ? 1.75 - h.near * 0.105 : 0, now = performance.now();
    if (!every || now - this.beatAt < every * 1000) return;
    this.beatAt = now; Sound.play(h.race ? 'sensorRace' : 'sensor', h.race ? 1 : h.near / 10);
  },
  // How strongly the blood on someone shows: it fades over its last two seconds.
  bloodOn(p) { return p.fx & 8 ? Math.max(0.05, Math.min(1, (CLUES.blood - (p.bloodT || 0)) / 2)) : 0; },

  // ---------- per frame ----------
  update(dt) {
    if (!this.me) return;
    this.updateHeart(dt);
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt * 2);
    for (const id in this.ventAnims) { this.ventAnims[id] -= dt * 2.5; if (this.ventAnims[id] <= 0) delete this.ventAnims[id]; }
    const k = this.mode === 'solo' ? 1 : Math.min(1, dt * 14);
    for (const p of this.players) {
      p.blinkT -= dt;
      if (p.blinkT <= 0) { p.blink = !p.blink; p.blinkT = p.blink ? 0.12 : 2 + Math.random() * 4; }
      this.followPet(p, dt);
      if (p === this.me) continue;
      if (Math.hypot(p.tx - p.x, p.ty - p.y) > 250) { p.x = p.tx; p.y = p.ty; }
      else { p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; }
      p.yaw += angleTo(p.yaw, p.tyaw) * Math.min(1, dt * 12);
      if (p.moving) p.walk += dt * 11;
    }
    for (const f of this.fakes) {
      if (Math.hypot(f.tx - f.x, f.ty - f.y) > 250) { f.x = f.tx; f.y = f.ty; }
      else { f.x += (f.tx - f.x) * k; f.y += (f.ty - f.y) * k; }
      f.yaw += angleTo(f.yaw, f.tyaw) * Math.min(1, dt * 12);
      if (f.moving) f.walk += dt * 11;
      f.blinkT -= dt;
      if (f.blinkT <= 0) { f.blink = !f.blink; f.blinkT = f.blink ? 0.12 : 2 + Math.random() * 4; }
    }
    this.updateSpecimen(dt);
    this.dread = Math.max(0, this.dread - dt * 0.28);
    this.glitch = Math.max(0, this.glitch - dt);
    if (this.flicker > 0) {
      const was = this.flickerOn();
      this.flicker = Math.max(0, this.flicker - dt);
      if (!was && this.flickerOn()) Sound.play('flicker');
    }
    if (this.state !== 'play') return;
    this.moveMe(dt);
    this.updateFear();
    if (this.isCritical() && this.time - this.lastAlarm > 1.1) { this.lastAlarm = this.time; Sound.play('alarm'); }
    const r = MAP.roomName(this.me.x, this.me.y);
    if (r !== this.room) { this.room = r; UI.showRoom(r); }
    this.useTarget = this.findUseTarget();
    this.ventTarget = this.findVentTarget();
    this.camTarget = this.findCamTarget();
    this.sendT -= dt;
    if (this.sendT <= 0 && !this.myVent) {
      this.sendT = this.mode === 'solo' ? 0 : 1 / 30;
      this.sendPos();
    }
  },
  sendPos() {
    const me = this.me, pos = { t: 'pos', x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, f: me.facing, m: me.moving ? 1 : 0, tp: this.tp };
    if (this.firstPerson()) pos.yaw = Math.round(me.yaw * 100) / 100;
    this.send(pos);
  },

  // The specimen slides along behind the spot the game gives it, leaves slime where its tail has been, and is heard
  // before it's seen: its belly scraping over the floor, louder the nearer it is, even round a corner.
  updateSpecimen(dt) {
    this.specChase = Math.max(0, this.specChase - dt);
    const s = this.spec;
    if (!s) return;
    const b = s.body, prey = this.players[s.target];
    b.step(dt, s.tx, s.ty, s.mode, prey && prey.alive ? prey : null);
    s.x = b.x; s.y = b.y;
    if (this.me.alive && this.state === 'play') {
      const near = b.pts.reduce((m, p) => Math.min(m, Math.hypot(p.x - this.me.x, p.y - this.me.y)), 1e9), loud = Math.max(0, 1 - near / 480) * Math.min(1, b.speed / 110);
      s.slideT -= dt;
      if (s.slideT <= 0 && loud > 0.04) { s.slideT = 0.42; Sound.play('specSlide', loud * loud); }
      if (near < 150 && b.speed > 60 && Station.enabled) KillFX.shake(0.12, 2.2 * (1 - near / 150));
    }
    s.trailT -= dt;
    if (s.trailT <= 0 && s.mode !== 2) {
      s.trailT = 0.12;
      const tail = b.pts[b.pts.length - 1];
      s.trail.push({ x: tail.x, y: tail.y + (this.firstPerson() ? 0 : 10), age: 0 });
      if (s.trail.length > 16) s.trail.shift();
    }
    s.trail.forEach((p) => (p.age += dt));
    this.specGrowlT -= dt;
    if (this.me.alive && this.specGrowlT <= 0 && Math.hypot(s.x - this.me.x, s.y - this.me.y) < 380 && this.canSeePoint(s.x, s.y, 20)) {
      this.specGrowlT = 3;
      Sound.play('specGrowl');
    }
  },

  // Pets trail a little behind their owner and catch up in hops; far jumps (vents, meetings) snap them.
  // A pet also smells unreported bodies nearby, even through walls: it shivers and runs ahead toward them.
  followPet(p, dt) {
    if (this.display(p).cos.pet === 'none') return;
    let near = null, nd = PET_SENSE;
    if (p.alive && this.state === 'play') {
      for (const b of this.bodies) {
        const d = Math.hypot(b.x - p.x, b.y - p.y);
        if (!b.reported && d < nd) { nd = d; near = b; }
      }
    }
    p.petAlert += ((near ? 1 : 0) - p.petAlert) * Math.min(1, dt * 3);
    let tx = p.x - p.facing * 30, ty = p.y + 6;
    if (this.firstPerson()) { tx = p.x - Math.cos(p.yaw - 0.5) * 30; ty = p.y - Math.sin(p.yaw - 0.5) * 30; } // at heel, on the floor plan
    if (near) {
      const a = Math.atan2(near.y - p.y, near.x - p.x);
      tx = p.x + Math.cos(a) * 36; ty = p.y + 6 + Math.sin(a) * 22;
    }
    if (p.petX == null || Math.hypot(tx - p.petX, ty - p.petY) > 300) { p.petX = tx; p.petY = ty; p.petFacing = p.facing; }
    const dx = tx - p.petX, dy = ty - p.petY;
    p.petMoving = Math.hypot(dx, dy) > 4;
    const k = Math.min(1, dt * 5);
    p.petX += dx * k; p.petY += dy * k;
    if (near) p.petFacing = near.x >= p.petX ? 1 : -1;
    else if (Math.abs(dx) > 3) p.petFacing = dx > 0 ? 1 : -1;
    if (p !== this.me) return;
    // Only the owner hears their pet, and gets a hint the first time it smells a body out of sight.
    if (!near) { this.petWhineT = 0; return; }
    this.petWhineT -= dt;
    if (this.petWhineT <= 0) {
      this.petWhineT = 2.6;
      Sound.play({ drone: 'petBeep', ufo: 'petBeep', slime: 'petBlub', raccoon: 'petChitter' }[this.display(p).cos.pet] || 'petWhine');
    }
    if (!this.petTold.has(near.id) && !this.canSeePoint(near.x, near.y)) {
      this.petTold.add(near.id);
      UI.toast(`Your ${PET_NOUN[this.display(p).cos.pet]} senses something nearby…`, '');
    }
  },

  moveMe(dt) {
    const me = this.me, first = this.firstPerson();
    if (first) me.yaw = Input.look.yaw;
    if (this.myVent) { me.moving = false; return; }
    const busy = TaskUI.isOpen() || UI.mapOpen() || this.paused;
    let ix = 0, iy = 0;
    if (!busy) ({ x: ix, y: iy } = Input.vector());
    if (first) { // forward is wherever the player looks
      const c = Math.cos(me.yaw), s = Math.sin(me.yaw);
      [ix, iy] = [-iy * c - ix * s, -iy * s + ix * c];
    }
    const speed = WALK_SPEED * this.settings.speed * (me.alive ? 1 : 1.25) * (this.powerOn('speed') ? SPEED_BOOST : 1);
    const k = Math.min(1, dt * 14);
    me.vx += (ix * speed - me.vx) * k;
    me.vy += (iy * speed - me.vy) * k;
    if (Math.abs(me.vx) < 2 && !ix) me.vx = 0;
    if (Math.abs(me.vy) < 2 && !iy) me.vy = 0;
    const ox = me.x, oy = me.y;
    if (me.vx || me.vy) Nav.moveCircle(me, me.vx * dt, me.vy * dt, !me.alive);
    me.moving = Math.hypot(me.x - ox, me.y - oy) > speed * dt * 0.2;
    if (me.moving) me.walk += dt * 11;
    if (first) me.facing = Math.cos(me.yaw) >= 0 ? 1 : -1;
    else if (Math.abs(ix) > 0.1) me.facing = ix > 0 ? 1 : -1;
  },

  // ---------- what this player can see and use ----------
  visionRadius() { return (this.role === 'imp' ? VISION.imp : VISION.crew * this.lights * (this.flickerOn() ? 1 : 0.3)) * (this.powerOn('xray') ? XRAY_RANGE : 1) * (this.firstPerson() ? FIRST.range : 1); },
  // First person: how far they'd see with the lights on, whether it's dark, and whether a flashlight (anyone's) shows a spot.
  fullSight() { return this.role === 'imp' ? this.visionRadius() : VISION.crew * FIRST.range * (this.powerOn('xray') ? XRAY_RANGE : 1); },
  isDark() { return this.firstPerson() && (this.lights < 0.9 || !this.flickerOn()); },
  isLit(x, y) { return litUp(this.players, x, y) || litUp(this.fakes, x, y); },
  canTorch() { return this.firstPerson() && this.state === 'play' && this.me.alive && !this.myVent && this.me.camo < 0; },
  doTorch() {
    if (!this.canTorch()) return;
    const on = !this.me.torch;
    if (on && this.charge <= 0.04) { UI.toast('Your flashlight is flat. Give it a moment to recharge.', 'bad'); return; }
    Sound.play('torch');
    this.send({ t: 'torch', on: on ? 1 : 0 });
  },
  // When the lights are sabotaged they stutter on and off for a moment before dying.
  flickerOn() {
    if (this.flicker <= 0) return true;
    const t = this.flicker;
    return Math.sin(t * 31) + Math.sin(t * 17.3) > 0.25 - (1.8 - t) * 0.4;
  },
  // Finding a body, and the slow build of dread as the station empties out.
  updateFear() {
    const me = this.me;
    if (me.alive) {
      for (const b of this.bodies) {
        if (b.reported || this.seenBodies.has(b.id)) continue;
        if (this.canSeePoint(b.x, b.y, 20) && this.inView(b.x, b.y, 0.72)) {
          this.seenBodies.add(b.id);
          Sound.play('discover');
          this.dread = 1;
          this.glitch = 0.25;
          Renderer.punch(0.14);
          Sound.ambient.spike(0.85);
        }
      }
    }
    // Everyone can count the living, so this gives nothing away.
    const alive = this.players.filter((p) => p.alive).length, total = this.players.length;
    let ten = 0.05;
    if (alive <= total * 0.6) ten = 0.25;
    if (alive <= 5) ten = 0.45;
    if (alive <= 4) ten = 0.7;
    if ((this.sab.type === 'lights' || this.cut) && this.role !== 'imp') ten = Math.max(ten, 0.5);
    if (this.isCritical()) ten = Math.max(ten, 0.55);
    if (this.specChase > 0) ten = 1;
    Sound.ambient.setTension(me.alive ? ten : 0);
  },
  powerOn(id) { return this.power === id && this.powerT > 0 && this.me && this.me.alive; },
  eye() { return { x: this.me.x, y: this.me.y - 8 }; },
  canSeePoint(x, y, extra = 0, shining = false) {
    const r = this.visionRadius() + extra;
    const e = this.eye(), d2 = (e.x - x) ** 2 + (e.y - y) ** 2;
    if (d2 > r * r && !(this.isDark() && d2 < (this.fullSight() + extra) ** 2 && (shining || this.isLit(x, y)))) return false;
    return this.powerOn('xray') || Nav.los(e.x, e.y, x, y - 8);
  },
  canSee(p) { return p.alive && !p.inVent && this.canSeePoint(p.x, p.y, 0, p.torch); },
  isCritical() { return this.sab.type === 'reactor' || this.sab.type === 'o2'; },
  sabStationActive(st) {
    const s = this.sab;
    if (!s.type || st.type !== s.type) return false;
    return !(s.type === 'o2' && s.o2[st.id]);
  },
  canCallEmergency() { return this.state === 'play' && this.me.alive && this.emergencies > 0 && this.buttonCd <= 0 && !this.isCritical() && this.sab.type !== 'specimen'; },
  canSabotage() { return this.role === 'imp' && !this.sab.type && this.sab.cd <= 0; },

  // What E / USE acts on: tasks, the emergency button, the security monitors and sabotage repairs.
  // Vents belong to V.
  findUseTarget() {
    const me = this.me;
    if (this.myVent) return null;
    let best = null, bestD = 1e9;
    const consider = (d, range, t) => { if (d < range && d < bestD) { best = t; bestD = d; } };
    if (me.alive) consider(Math.hypot(me.x - MAP.button.x, me.y - MAP.button.y), RANGE.button, { kind: 'button' });
    if (me.alive && this.settings.cameras && MAP.monitor) consider(Math.hypot(me.x - MAP.monitor.x, me.y - MAP.monitor.y), RANGE.use, { kind: 'cams' });
    if (me.alive && this.sab.type) {
      for (const st of MAP.sabStations) if (this.sabStationActive(st)) consider(Math.hypot(me.x - st.x, me.y - st.y), RANGE.use, { kind: 'sab', station: st });
    }
    if (this.role === 'crew') {
      for (const t of this.myTasks) if (!t.done) consider(Math.hypot(me.x - t.station.x, me.y - t.station.y), RANGE.use, { kind: 'task', task: t });
    }
    return best;
  },
  // A live camera an impostor is standing beneath.
  findCamTarget() {
    const me = this.me;
    if (this.role !== 'imp' || !me.alive || this.myVent || !this.settings.cameras) return null;
    return MAP.cams.find((c, i) => !(this.cams[i] > 0) && Math.hypot(me.x - c.x, me.y - c.y) < RANGE.cam) || null;
  },
  findVentTarget() {
    const me = this.me;
    if (this.myVent) return { kind: 'vent-exit' };
    if (this.role !== 'imp' || !me.alive) return null;
    let best = null, bestD = RANGE.vent;
    for (const v of MAP.vents) {
      const d = Math.hypot(me.x - v.x, me.y - v.y);
      if (d < bestD) { bestD = d; best = { kind: 'vent', vent: v }; }
    }
    return best;
  },
  // In chaos mode everyone has a knife; it only works for an impostor.
  canSwing() { return this.role === 'imp' || this.sheriff || !!this.settings.chaos; },
  nearestKillTarget() {
    const me = this.me;
    if (!this.canSwing() || !me.alive || this.myVent) return null;
    let best = null, bd = RANGE.kill;
    for (const p of this.players) {
      if (p === me || !p.alive || p.inVent || p.camo >= 0 || this.team.has(p.id) || !this.aimsAt(p)) continue;
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d < bd && Nav.los(me.x, me.y - 8, p.x, p.y - 8)) { bd = d; best = p; }
    }
    for (const f of this.fakes) {
      if (f.owner === this.myId || this.team.has(f.owner) || !this.aimsAt(f)) continue;
      const d = Math.hypot(f.x - me.x, f.y - me.y);
      if (d < bd && Nav.los(me.x, me.y - 8, f.x, f.y - 8)) { bd = d; best = f; }
    }
    return best;
  },
  // A decoy or clone shown as its owner (in whatever disguise they had on when it appeared).
  fakeLook(f) { return f.look >= 0 ? this.players[f.look] : this.players[f.owner]; },
  hypnoTarget() {
    const me = this.me;
    let best = null, bd = HYPNO_RANGE;
    for (const p of this.players) {
      if (p === me || !p.alive || p.inVent || p.camo >= 0 || !this.aimsAt(p)) continue;
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d < bd && Nav.los(me.x, me.y - 8, p.x, p.y - 8)) { bd = d; best = p; }
    }
    return best;
  },
  nearestBody() {
    const me = this.me;
    if (!me.alive || this.myVent) return null;
    let best = null, bd = RANGE.report;
    for (const b of this.bodies) {
      if (b.reported) continue;
      const d = Math.hypot(b.x - me.x, b.y - me.y);
      if (d < bd && this.canSeePoint(b.x, b.y) && this.inView(b.x, b.y)) { bd = d; best = b; }
    }
    return best;
  },

  // ---------- player actions ----------
  ready() { return this.state === 'play' && !this.paused && this.me; },
  doUse() {
    if (!this.ready()) return;
    const t = this.useTarget;
    if (!t) return;
    if (t.kind === 'button') {
      if (!this.canCallEmergency()) {
        const why = this.isCritical() ? 'Emergency meetings can\'t be called during a crisis.'
          : this.emergencies <= 0 ? 'You have no emergency meetings left.'
          : `The button is cooling down (${Math.ceil(this.buttonCd)}s).`;
        UI.toast(why, 'bad'); Sound.play('error');
        return;
      }
      return this.send({ t: 'button' });
    }
    if (t.kind === 'task') return this.openTask(t.task);
    if (t.kind === 'sab') return this.openSabFix(t.station);
    if (t.kind === 'cams') return this.openCams();
  },
  // The security monitors: live feeds from every room camera, for as long as the window stays open.
  openCams() {
    TaskUI.open({ title: `Security Cameras — ${MAP.monitor.room}`, kind: 'cams', wide: true, onClose: () => this.send({ t: 'watch', on: false }) });
    this.send({ t: 'watch', on: true });
  },
  openTask(task) {
    const st = task.station;
    TaskUI.open({
      title: `${TASK_INFO[st.type].name} — ${st.room}`,
      kind: st.type,
      ctx: { player: this.me, onScan: (v) => this.send({ t: 'scan', on: v }) },
      doneClip: 'task',
      onComplete: () => {
        task.done = true;
        this.localDone.add(st.id);
        this.send({ t: 'task', st: st.id });
        if (this.role === 'crew' && this.myTasks.every((t) => t.done)) UI.toast('All your tasks are done! Keep an eye out for the impostor.', 'good');
      },
    });
  },
  openSabFix(st) {
    if (st.type === 'lights') {
      TaskUI.open({ title: `Fix Lights — ${st.room}`, kind: 'lights', onComplete: () => this.send({ t: 'lights' }) });
    } else if (st.type === 'reactor') {
      TaskUI.open({
        title: 'Stop Reactor Meltdown', kind: 'reactor',
        ctx: {
          setHold: (v) => this.send({ t: 'hold', st: st.id, on: v }),
          status: (holding) => {
            if (!holding) return 'Hold your hand on the scanner';
            const other = st.id === 'reactor_a' ? 'reactor_b' : 'reactor_a';
            return this.sab.held && this.sab.held[other] ? 'Both scanners active — stabilising…' : 'Waiting for a second crewmate…';
          },
        },
        onClose: () => this.send({ t: 'hold', st: st.id, on: false }),
      });
    } else if (st.type === 'o2') {
      TaskUI.open({ title: `Restore Oxygen — ${st.room}`, kind: 'o2', ctx: { code: this.sab.code }, onComplete: () => this.send({ t: 'o2', st: st.id }) });
    } else if (st.type === 'specimen') {
      TaskUI.open({ title: `Contain the Specimen — ${st.room}`, kind: 'contain', onComplete: () => this.send({ t: 'contain' }) });
    }
  },
  doKill() {
    if (!this.ready() || !this.canSwing() || this.killCd > 0) return;
    if (!this.nearestKillTarget()) return;
    if (this.firstPerson()) this.sendPos(); // so the server aims exactly where the screen does
    this.send({ t: 'kill' });
  },
  // Superpower mode: X. Teleport opens the map to pick a room; pressing it while camouflaged drops it.
  canPower() { return !!(this.settings.powers && this.power && this.me && this.me.alive && !this.myVent); },
  doPower() {
    if (!this.ready() || !this.canPower()) return;
    if (this.me.camo >= 0) { this.send({ t: 'power' }); return; }
    if (this.powerCd > 0 || this.powerT > 0) return;
    if (this.power === 'blink') { if (UI.mapOpen()) UI.closeMap(); else UI.openMap('tp'); return; }
    if (this.power === 'camo' && this.me.look >= 0) { UI.toast('Change back first: you can\'t camouflage while disguised.', ''); return; }
    if (this.power === 'hypno') {
      if (this.hypno >= 0) { UI.toast(`💫 ${this.players[this.hypno].name} is already under your spell until the next meeting.`, ''); return; }
      if (!this.hypnoTarget()) { UI.toast('💫 Get closer to someone to hypnotize them.', ''); Sound.play('error'); return; }
      if (this.firstPerson()) this.sendPos();
    }
    this.send({ t: 'power' });
  },
  teleportTo(room) {
    if (!this.ready() || !this.canPower() || this.powerCd > 0) return;
    this.send({ t: 'power', room });
    UI.closeMap();
  },
  doReport() {
    if (!this.ready()) return;
    if (this.nearestBody()) this.send({ t: 'report' });
  },
  // Who a player looks like right now: themselves, or whoever they are disguised as.
  display(p) { return p.look >= 0 ? this.players[p.look] : p; },
  doShift() {
    if (!this.ready() || this.role !== 'imp' || !this.me.alive || !this.settings.shapeshift) return;
    if (this.me.look >= 0) this.send({ t: 'shift', target: -1 });
    else if (this.shifts > 0 && !this.myVent) UI.openShiftPicker();
  },
  shift(target) { this.send({ t: 'shift', target }); },
  doCam() {
    if (this.ready() && this.camTarget) this.send({ t: 'cam', id: this.camTarget.id });
  },
  doVent() {
    if (!this.ready()) return;
    if (this.ventTarget) this.send({ t: 'vent' });
  },
  ventTo(id) { if (this.myVent) { this.send({ t: 'ventTo', id }); Sound.play('click'); } },
  sabotage(type) {
    if (!this.canSabotage()) return false;
    this.send({ t: 'sab', type });
    return true;
  },
  vote(target) { this.send({ t: 'vote', target }); },
  chat(text) { this.send({ t: 'chat', text }); },
};
