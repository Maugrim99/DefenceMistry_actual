// Bot behaviour: movement, perception, crew/impostor decision making, meeting talk and voting.
const Bots = (() => {
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const P = (id) => Game.players[id];
  const nm = (id) => P(id).name;
  // In chaos mode an impostor doesn't know what they are until their first kill works. Until then they
  // think and act exactly like a crewmate, so bots go by what a player knows, not what they are.
  const isImp = (p) => Game.isImp(p);
  const isCrew = (p) => !Game.isImp(p);

  function init(b) {
    b.ai = {
      path: null, pi: 0, goalKey: '', goal: null, stuckT: 0,
      curTask: null, doing: 0, idle: rand(0.2, 1.5), wander: null,
      sus: {}, cleared: {}, seen: {}, rooms: [],
      knownImp: null, sawKill: null, sawVent: null, nearBody: [],
      perceiveT: Math.random() * 0.3,
      report: null, reportDelay: 0,
      fix: null, fixT: 0, holding: null,
      wantMeeting: false, skipBias: 0,
      hunt: null, escape: null, ventT: 0, ventHops: 0, ventWait: 0, selfReport: null,
      sabT: rand(25, 50), sawShift: null, cam: null, camTried: false, sawCam: null, sniff: null, petFound: null, shootAt: null, gambleT: rand(3, 6), patrolT: rand(5, 10), sawShot: null,
      watch: null, watchT: rand(15, 45),
      luck: null, luckT: rand(1, 6), misses: 0, sawSwing: null, myMiss: null,
      powerT: rand(0.5, 2), camoT: 0, sawAttack: null, sawBlood: null, raceT: 0,
    };
    Game.players.forEach((p) => (b.ai.sus[p.id] = 0));
  }

  // ---------- movement ----------
  function goTo(b, x, y, key) {
    const ai = b.ai;
    if (ai.goalKey === key && ai.path) return;
    ai.goalKey = key;
    ai.goal = { x, y };
    ai.path = b.ghost ? [{ x, y }] : Nav.findPath(b.x, b.y, x, y);
    ai.pi = 0;
    ai.stuckT = 0;
  }
  function clearPath(b) { b.ai.path = null; b.ai.goalKey = ''; b.moving = false; }
  function follow(b, dt) {
    const ai = b.ai;
    if (!ai.path || ai.pi >= ai.path.length) { b.moving = false; ai.path = null; return true; }
    const speed = 205 * Game.settings.speed * (b.ghost ? 1.2 : 0.93) * (Game.powerOn(b, 'speed') ? SPEED_BOOST : 1);
    let tgt = ai.path[ai.pi];
    let dx = tgt.x - b.x, dy = tgt.y - b.y, d = Math.hypot(dx, dy);
    if (d < 7) {
      ai.pi++;
      if (ai.pi >= ai.path.length) { b.moving = false; ai.path = null; return true; }
      tgt = ai.path[ai.pi]; dx = tgt.x - b.x; dy = tgt.y - b.y; d = Math.hypot(dx, dy);
    }
    const step = Math.min(d, speed * dt);
    const ox = b.x, oy = b.y;
    Nav.moveCircle(b, (dx / d) * step, (dy / d) * step, b.ghost);
    const moved = Math.hypot(b.x - ox, b.y - oy);
    b.moving = moved > 0.3;
    if (b.moving) b.walk += dt * 11;
    if (Math.abs(dx) > 2) b.facing = dx > 0 ? 1 : -1;
    if (moved < step * 0.3) {
      ai.stuckT += dt;
      if (ai.stuckT > 0.5 && ai.goal) {
        const k = ai.goalKey; ai.goalKey = '';
        goTo(b, ai.goal.x, ai.goal.y, k);
        ai.stuckT = 0;
      }
    } else ai.stuckT = 0;
    return false;
  }

  // Where a bot looks: where it's going, at the panel it's working on, or around the room when it stops.
  function turn(b, dt) {
    const ai = b.ai, dx = b.x - (ai.lx ?? b.x), dy = b.y - (ai.ly ?? b.y), d = Math.hypot(dx, dy);
    ai.lx = b.x; ai.ly = b.y;
    if (b.moving && d > 0.2 && d < 60) { ai.gaze = Math.atan2(dy, dx); ai.gazeT = rand(0.6, 1.6); }
    else if ((ai.gazeT = (ai.gazeT || 0) - dt) <= 0) {
      const st = ai.doing > 0 && ai.curTask && ai.curTask.station;
      if (st && Math.random() < 0.6) { ai.gaze = st.onWall ? -Math.PI / 2 : Math.atan2(st.y - 20 - b.y, st.x - b.x); ai.gazeT = rand(1.5, 4); }
      else {
        // of a few directions, the most open one: nobody stares at a wall
        let best = -1;
        for (let i = 0; i < 4; i++) {
          const a = rand(-Math.PI, Math.PI);
          let n = 0;
          while (n < 7 && MAP.tileAt(b.x + Math.cos(a) * TILE * (n + 1), b.y + Math.sin(a) * TILE * (n + 1))) n++;
          if (n > best) { best = n; ai.gaze = a; }
        }
        ai.gazeT = rand(0.8, 2.4);
      }
    }
    b.yaw = (b.yaw + angleTo(b.yaw, ai.gaze ?? b.yaw) * Math.min(1, dt * 7)) % (Math.PI * 2);
  }

  // ---------- perception ----------
  // Blood on someone (or on whoever they look like) is as good as damning. A racing heart on the sensor only
  // counts, a little, against the one person who is there to have it.
  function noticeClues(b) {
    const ai = b.ai, about = Game.players.filter((o) => o !== b && o.alive && dist(b, o) < CLUES.notice && Game.canSee(b, o));
    for (const o of about) if (o.blood > 0) {
      const s = Game.seenAs(o); if (s === b) continue;
      if (!ai.sawBlood || ai.sawBlood.id !== s.id) { ai.sus[s.id] = Math.max(ai.sus[s.id], 0) + 70; ai.sawBlood = { id: s.id, room: MAP.roomName(o.x, o.y) }; if (b.emergencies > 0) ai.wantMeeting = true; }
    }
    if (Game.time > ai.raceT && about.length === 1 && Game.sensor(b)[1]) { ai.raceT = Game.time + 6; ai.sus[Game.seenAs(about[0]).id] += 14; }
  }
  // The victim's own helmet camera: dark and grey, so it points at someone without proving it.
  function onHelmet(clip) {
    if (clip.how !== 'knife' || !P(clip.look).alive) return;
    for (const b of Game.players) if (b.isBot && b.alive && !isImp(b) && b.id !== clip.look) b.ai.sus[clip.look] += clip.dark ? 20 : 32;
  }
  function perceive(b) {
    const ai = b.ai;
    const t = Game.time;
    for (const o of Game.players) {
      if (o === b || !o.alive || o.inVent) continue;
      if (!Game.canSee(b, o)) continue;
      ai.seen[o.id] = { t, room: MAP.roomName(o.x, o.y) };
      if (o.scanning && o.role === 'crew' && !Game.settings.chaos && !ai.cleared[o.id]) {
        ai.cleared[o.id] = 'scan';
        ai.sus[o.id] = Math.min(ai.sus[o.id], -60);
      }
    }
    if (Game.hasClues() && !isImp(b)) noticeClues(b);
    const room = MAP.roomName(b.x, b.y);
    if (ai.rooms[ai.rooms.length - 1] !== room) { ai.rooms.push(room); if (ai.rooms.length > 5) ai.rooms.shift(); }
    if (isImp(b) || !b.alive || ai.report) return;
    for (const body of Game.bodies) {
      if (body.reported || !Game.canSeePoint(b, body.x, body.y)) continue;
      ai.report = body;
      ai.reportDelay = rand(0.3, 1.0);
      ai.petFound = ai.sniff === body ? body.id : null;
      ai.sniff = null;
      ai.nearBody = [];
      for (const o of Game.players) {
        if (o === b || !o.alive || o.inVent) continue;
        if (dist(o, body) < 220 && Game.canSee(b, o)) { ai.sus[o.id] += 28; ai.nearBody.push(o.id); }
      }
      return;
    }
    // A pet can smell a body its owner can't see yet; now and then the bot follows its nose.
    if (b.cos.pet !== 'none' && !ai.sniff && !ai.fix) {
      const body = Game.bodies.find((bd) => !bd.reported && dist(b, bd) < PET_SENSE);
      if (body && Math.random() < 0.15) ai.sniff = body;
    }
  }

  // onCams: the bot saw it on the security monitors rather than in person.
  function onWitnessKill(w, k, body, how, target, onCams) {
    const ai = w.ai;
    // A Sheriff who survives a shot only ever hits impostors; one who blows up proves the target innocent.
    if (how === 'shot' || how === 'misfire') {
      const safe = how === 'shot' ? k : target;
      ai.cleared[safe.id] = how === 'shot' ? 'sheriff' : 'innocent';
      ai.sus[safe.id] = Math.min(ai.sus[safe.id], -60);
      ai.sawShot = { sheriff: k.id, victim: body.id, target: target ? target.id : null, misfire: how === 'misfire' };
      ai.report = body; ai.reportDelay = rand(0.6, 1.2);
      return;
    }
    ai.knownImp = k.id; ai.sus[k.id] = 100;
    ai.sawKill = { killer: k.id, room: body.room, cams: !!onCams };
    ai.report = body; ai.reportDelay = rand(0.4, 0.9);
    ai.watch = null;
    ai.curTask = null; ai.doing = 0;
  }
  // Watching someone change shape is proof: they are an impostor.
  function onWitnessShift(w, p) {
    const ai = w.ai;
    ai.knownImp = p.id; ai.sus[p.id] = 100;
    ai.sawShift = { id: p.id, room: MAP.roomName(p.x, p.y) };
    ai.wantMeeting = true;
  }
  // An impostor about to hunt sometimes borrows the look of a crewmate far away, to frame them, but
  // only where nobody at all can see the change.
  const watched = (b) => Game.players.some((w) => w.alive && isCrew(w) && w !== b && Game.canSee(w, b));
  function maybeShift(b, prey) {
    if (!Game.settings.shapeshift || b.shifts <= 0 || b.look >= 0 || Math.random() > 0.5 || watched(b)) return;
    const pool = Game.players.filter((p) => p.alive && p !== b && p !== prey && p.role === 'crew');
    if (!pool.length) return;
    pool.sort((a, c) => dist(c, b) - dist(a, b));
    Game.shapeshift(b, pool[0]);
  }
  // Seeing someone under a camera as it goes dark is very suspicious, and comes up at the next meeting.
  function onWitnessCam(w, p, cam) {
    const ai = w.ai;
    ai.sus[p.id] += 55;
    ai.sawCam = { id: p.id, room: cam.room };
  }
  // Everyone in the meeting watches the footage: a recorded kill gives the killer away.
  function onFootage(footage) {
    for (const clip of footage) {
      for (const b of Game.players) {
        if (!b.isBot || !b.alive || isImp(b)) continue;
        const ai = b.ai;
        // The tape shows whoever the killer looked like at the time.
        const shown = clip.killerLook != null ? clip.killerLook : clip.killer;
        if (clip.how === 'knife' && P(shown).alive) { ai.knownImp = shown; ai.sus[shown] = 100; }
        else if (clip.how === 'shot') { ai.cleared[clip.killer] = 'sheriff'; ai.sus[clip.killer] = Math.min(ai.sus[clip.killer], -60); }
        else if (clip.how === 'misfire' && clip.target != null) { ai.cleared[clip.target] = 'innocent'; ai.sus[clip.target] = Math.min(ai.sus[clip.target], -60); }
      }
    }
  }
  // Chaos mode: someone swung at someone and nothing happened. Everybody tries their luck in chaos mode,
  // so it's only a little suspicious, a bit more so if the swing was at you.
  function onWitnessSwing(w, by, at) {
    const ai = w.ai;
    ai.sus[by.id] += w === at ? 25 : 12;
    ai.sawSwing = { by: by.id, at: at.id, room: MAP.roomName(by.x, by.y) };
  }
  // Superpower mode: someone's force field stopped a knife. Whoever held it is an impostor.
  // fake: 'decoy' or 'clone' when the knife went into one of those instead.
  function onWitnessAttack(w, k, v, fake) {
    const ai = w.ai;
    ai.knownImp = k.id; ai.sus[k.id] = 100;
    ai.sawAttack = { by: k.id, at: v.id, room: MAP.roomName(v.x, v.y), fake: fake || null };
    ai.wantMeeting = true;
    ai.curTask = null; ai.doing = 0;
  }
  function onWitnessVent(w, p) {
    const ai = w.ai;
    ai.knownImp = p.id; ai.sus[p.id] = 100;
    ai.sawVent = { id: p.id, room: MAP.roomName(p.x, p.y) };
    ai.wantMeeting = true;
  }

  // ---------- sabotage response ----------
  function onSabotage(type) {
    const crewBots = Game.players.filter((p) => p.isBot && p.alive && isCrew(p));
    const stations = MAP.sabStations.filter((s) => s.type === type);
    if (type === 'lights' || type === 'specimen') {
      const st = stations[0];
      crewBots.sort((a, b) => dist(a, st) - dist(b, st)).slice(0, 2).forEach((b, i) => {
        b.ai.fix = { id: st.id, delay: rand(2, 5) + i * 3 };
      });
    } else assignFixers(true);
  }
  function assignFixers(initial) {
    const type = Game.sab.type;
    if (type !== 'reactor' && type !== 'o2') return;
    const free = Game.players.filter((p) => p.isBot && p.alive && isCrew(p) && !p.ai.fix);
    for (const st of MAP.sabStations.filter((s) => s.type === type)) {
      if (!Game.sabStationActive(st)) continue;
      const has = Game.players.some((p) => p.isBot && p.alive && p.ai && p.ai.fix && p.ai.fix.id === st.id);
      if (has || !free.length) continue;
      free.sort((a, b) => dist(a, st) - dist(b, st));
      const b = free.shift();
      b.ai.fix = { id: st.id, delay: initial ? rand(0.8, 2.5) : 0.2 };
      b.ai.curTask = null; b.ai.doing = 0; b.scanning = false;
    }
  }

  let fixerT = 0;
  function global(dt) {
    fixerT -= dt;
    if (fixerT <= 0) { fixerT = 1; if (Game.isCritical()) assignFixers(false); }
  }

  // ---------- shared task routine ----------
  function doTasks(b, dt) {
    const ai = b.ai;
    if (ai.doing > 0) {
      ai.doing -= dt;
      b.moving = false;
      if (ai.curTask && ai.curTask.station.type === 'scan' && isCrew(b)) b.scanning = true;
      if (ai.doing <= 0) {
        b.scanning = false;
        if (ai.curTask) Game.completeTask(b, ai.curTask);
        ai.curTask = null;
        ai.idle = rand(0.8, 2.5);
        // people rarely walk a perfect route: sometimes take a detour through another room
        if (Math.random() < 0.35) ai.wander = MAP.randomPointIn(pick(MAP.rooms));
      }
      return;
    }
    if (ai.idle > 0) { ai.idle -= dt; b.moving = false; return; }
    const pending = b.tasks.filter((t) => !t.done);
    if (ai.wander || (!ai.curTask && !pending.length)) {
      if (!ai.wander) ai.wander = MAP.randomPointIn(pick(MAP.rooms));
      goTo(b, ai.wander.x, ai.wander.y, 'wander:' + ai.wander.x + ',' + ai.wander.y);
      if (follow(b, dt)) { ai.wander = null; ai.idle = pending.length ? rand(0.5, 2) : rand(2, 5); }
      if (isImp(b) && !pending.length && Math.random() < 0.002) b.tasks.forEach((t) => (t.done = false));
      return;
    }
    if (!ai.curTask) {
      pending.sort((a, c) => dist(b, a.station) - dist(b, c.station));
      ai.curTask = Math.random() < 0.5 ? pending[0] : pick(pending);
    }
    const st = ai.curTask.station;
    if (dist(b, st) > 26) { goTo(b, st.x, st.y, 'task:' + st.id); follow(b, dt); }
    else {
      clearPath(b);
      ai.doing = isImp(b) ? rand(3, 6) : TASK_INFO[st.type].dur * rand(1.3, 2.0);
    }
  }

  // ---------- crew ----------
  // A bot Sheriff goes after anyone it saw kill or vent. Otherwise, now and then while an impostor is in
  // sight, it plays a hunch: right about two times in three, and a wrong hunch ends in a misfire. With its
  // gun ready it patrols between rooms instead of only doing tasks.
  function sheriffHunt(b, dt) {
    const ai = b.ai;
    if (!ai.shootAt) {
      let id = ai.knownImp != null && P(ai.knownImp).alive ? ai.knownImp : null;
      ai.gambleT -= dt;
      if (id == null && ai.gambleT <= 0) {
        ai.gambleT = rand(3, 6);
        const near = Game.players.filter((o) => o !== b && o.alive && !ai.cleared[o.id] && dist(b, o) < 320 && Game.canSee(b, o));
        const imps = near.filter((o) => o.role === 'imp'), others = near.filter((o) => o.role !== 'imp');
        if (imps.length && Math.random() < 0.5) id = (Math.random() < 0.65 || !others.length ? pick(imps) : pick(others)).id;
      }
      ai.patrolT -= dt;
      if (id == null && ai.patrolT <= 0) {
        ai.patrolT = rand(10, 18);
        if (!ai.wander && Math.random() < 0.6) ai.wander = MAP.randomPointIn(pick(MAP.rooms));
      }
      if (id == null) return false;
      ai.shootAt = { id, t: 0, rp: 0 };
    }
    const v = P(ai.shootAt.id);
    ai.shootAt.t += dt;
    if (!v.alive || v.inVent || ai.shootAt.t > 12) { ai.shootAt = null; return false; }
    if (dist(b, v) < RANGE.kill - 10 && Nav.los(b.x, b.y - 8, v.x, v.y - 8)) {
      Game.shoot(b, v);
      ai.shootAt = null;
      return true;
    }
    ai.shootAt.rp -= dt;
    if (ai.shootAt.rp <= 0) { ai.shootAt.rp = 0.35; ai.goalKey = ''; goTo(b, v.x, v.y, 'shoot'); }
    b.scanning = false; ai.doing = 0; ai.curTask = null;
    follow(b, dt);
    return true;
  }

  function updateCrew(b, dt) {
    const ai = b.ai;
    if (b.sheriff && b.killCd <= 0 && sheriffHunt(b, dt)) return;
    if (ai.report) {
      const body = ai.report;
      if (body.reported || !Game.bodies.includes(body)) ai.report = null;
      else {
        ai.reportDelay -= dt;
        b.scanning = false;
        if (dist(b, body) < 150 && Nav.los(b.x, b.y, body.x, body.y)) {
          b.moving = false;
          if (ai.reportDelay <= 0) Game.report(b, body);
        } else { goTo(b, body.x, body.y, 'report'); follow(b, dt); }
        return;
      }
    }
    if (ai.fix) {
      const st = MAP.stationById[ai.fix.id];
      if (!Game.sabStationActive(st)) { ai.fix = null; ai.holding = null; ai.fixT = 0; }
      else if (ai.fix.delay > 0) ai.fix.delay -= dt;
      else {
        b.scanning = false;
        if (dist(b, st) > 34) { ai.holding = null; goTo(b, st.x, st.y, 'fix:' + st.id); follow(b, dt); }
        else {
          clearPath(b);
          if (st.type === 'reactor') ai.holding = st.id;
          else {
            ai.fixT += dt;
            if (ai.fixT > 2.2) {
              ai.fixT = 0; ai.fix = null;
              if (st.type === 'lights') Game.fixSabotage();
              else if (st.type === 'specimen') Game.fixSabotage(`${b.name} sealed the specimen back in its tank!`);
              else if (st.type === 'o2') Game.sab.o2Done[st.id] = true;
            }
          }
        }
        return;
      }
    }
    ai.holding = null;
    if (ai.sniff) {
      const body = ai.sniff;
      if (body.reported || !Game.bodies.includes(body)) ai.sniff = null;
      else {
        b.scanning = false; ai.curTask = null; ai.doing = 0;
        goTo(b, body.x, body.y, 'sniff'); follow(b, dt);
        return;
      }
    }
    if (ai.wantMeeting) {
      if (b.emergencies <= 0 || (ai.knownImp != null && !P(ai.knownImp).alive)) ai.wantMeeting = false;
      else if (Game.canCallEmergency(b)) {
        if (dist(b, MAP.button) < RANGE.button - 10) { b.moving = false; Game.callEmergency(b); return; }
        b.scanning = false; ai.curTask = null; ai.doing = 0;
        goTo(b, MAP.button.x, MAP.button.y + 70, 'button'); follow(b, dt);
        return;
      }
    }
    if (tryLuck(b, dt)) return;
    if (watchCams(b, dt)) return;
    doTasks(b, dt);
  }

  // Chaos mode: nobody knows who the impostor is, so now and then a bot picks someone and tries its luck:
  // it tails them until nobody else is around and no camera can see, then swings (a reckless few don't
  // wait). If it works, it was an impostor all along. A miss means it's probably crew, so it tries less
  // and less, and gives up after a few misses.
  function tryLuck(b, dt) {
    const ai = b.ai;
    if (!Game.settings.chaos || ai.misses >= 3 || b.killCd > 0) { ai.luck = null; return false; }
    if (!ai.luck) {
      ai.luckT -= dt;
      if (ai.luckT > 0 || ai.doing > 0) return false;
      ai.luckT = rand(1.5, 4);
      if (Math.random() > 0.8 / (1 + ai.misses * 2)) return false;
      const near = Game.players.filter((o) => o !== b && o.alive && !o.inVent && dist(b, o) < 400 && Game.canSee(b, o));
      if (!near.length) return false;
      // Someone out of the cameras' sight if possible, the closest otherwise.
      near.sort((a, c) => (Game.watchingCam(a.x, a.y) ? 300 : 0) + dist(b, a) - (Game.watchingCam(c.x, c.y) ? 300 : 0) - dist(b, c));
      ai.luck = { id: near[0].id, t: 0, rp: 0, reckless: Math.random() < 0.02 };
      ai.curTask = null; ai.doing = 0; b.scanning = false;
    }
    const v = P(ai.luck.id);
    ai.luck.t += dt;
    if (!v.alive || v.inVent || ai.luck.t > 14) { ai.luck = null; ai.luckT = rand(3, 8); return false; }
    const safe = ai.luck.reckless || (!Game.watchingCam(v.x, v.y) && !witnessesAgainst(b, v));
    if (safe && dist(b, v) < RANGE.kill - 12 && Nav.los(b.x, b.y - 8, v.x, v.y - 8)) {
      ai.luck = null;
      if (Game.swing(b, v)) { afterKill(b); return true; }
      ai.misses++;
      ai.myMiss = { at: v.id };
      ai.luckT = rand(25, 45) * ai.misses;
      return true;
    }
    // Close in when the coast is clear; otherwise hang back a little and wait for a moment.
    ai.luck.rp -= dt;
    if (ai.luck.rp <= 0) { ai.luck.rp = 0.35; ai.goalKey = ''; goTo(b, v.x, v.y, 'luck'); }
    if (safe || dist(b, v) > 150) follow(b, dt);
    else b.moving = false;
    return true;
  }

  // Now and then, between tasks, a crewmate goes to the security monitors and watches the cameras for a
  // while (one bot at a time). Anything an impostor does in a room on camera, it sees.
  function watchCams(b, dt) {
    const ai = b.ai, m = MAP.monitor;
    if (!m || !Game.settings.cameras) return false;
    if (!ai.watch) {
      ai.watchT -= dt;
      if (ai.watchT > 0 || ai.doing > 0 || ai.idle > 0) return false;
      ai.watchT = rand(45, 90);
      if (Math.random() > 0.45 || Game.players.some((p) => p.isBot && p.ai && p.ai.watch)) return false;
      ai.watch = { t: rand(8, 15) };
      ai.curTask = null;
    }
    b.scanning = false;
    if (dist(b, m) > 22) { goTo(b, m.x, m.y, 'monitor'); follow(b, dt); return true; }
    clearPath(b);
    b.watching = true;
    ai.watch.t -= dt;
    if (ai.watch.t <= 0) { ai.watch = null; b.watching = false; ai.idle = rand(0.5, 1.5); }
    return true;
  }

  // ---------- impostor ----------
  const crewWatching = () => Game.camViewers().some((w) => isCrew(w));
  function witnessesAgainst(b, v) {
    return Game.players.some((w) => w.alive && isCrew(w) && w !== v && w !== b && (Game.canSee(w, b) || Game.canSee(w, v)));
  }
  function findVictim(b) {
    let best = null, bd = 1e9;
    // A decoy or a clone looks like anyone else. Bots can't tell either.
    for (const f of Game.fakes || []) {
      if (P(f.owner).role === 'imp' || !Game.canSeePoint(b, f.x, f.y)) continue;
      if (Game.players.some((w) => w.alive && isCrew(w) && w !== b && Game.canSee(w, b))) continue;
      const d = dist(b, f) + (Game.watchingCam(f.x, f.y) ? 250 : 0);
      if (d < bd) { bd = d; best = f; }
    }
    for (const v of Game.players) {
      if (!v.alive || v.role === 'imp' || v.inVent || Game.shielded(v) || !Game.canSee(b, v)) continue;
      if (witnessesAgainst(b, v)) continue;
      // A victim under a live camera is less attractive: the camera has to go first. Nobody gets
      // killed on a camera someone is watching right now.
      const cam = Game.watchingCam(v.x, v.y);
      if (cam && crewWatching()) continue;
      const d = dist(b, v) + (cam ? 250 : 0);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  function afterKill(b) {
    const ai = b.ai;
    ai.curTask = null; ai.doing = 0; clearPath(b);
    let vent = null, vd = 340;
    for (const v of MAP.vents) { const d = dist(b, v); if (d < vd) { vd = d; vent = v; } }
    if (vent && Math.random() < 0.7) ai.escape = { vent };
    else {
      const here = MAP.roomName(b.x, b.y);
      const r = pick(MAP.rooms.filter((r) => r.name !== here));
      ai.escape = { point: MAP.randomPointIn(r) };
      if (Math.random() < 0.18) ai.selfReport = { body: Game.bodies[Game.bodies.length - 1], t: Math.max(rand(1.5, 3), b.blood > 0 ? b.blood + rand(0.5, 3) : 0) };
    }
    if (ai.selfReport && !b.blood) ai.escape = null;
    if (Game.settings.powers && b.powerCd <= 0 && !ai.selfReport) {
      if (b.power === 'blink' && Math.random() < 0.75) { blinkAway(b); ai.escape = null; }
      else if (b.power === 'camo' && Math.random() < 0.5 && Game.usePower(b)) { ai.camoT = rand(8, 20); ai.escape = null; }
      else if (b.power === 'clone' && Math.random() < 0.7) Game.usePower(b);
    }
  }
  function updateImp(b, dt) {
    const ai = b.ai;
    if (b.inVent) {
      ai.ventT -= dt;
      if (ai.ventT <= 0) {
        const v = MAP.ventById[b.inVent];
        if (b.blood > 0 && ai.ventHops <= 0) ai.ventT = 0.4; // not coming out covered in blood
        else if (ai.ventHops > 0) { ai.ventHops--; Game.moveVent(b, MAP.ventById[pick(v.links)]); ai.ventT = rand(0.7, 1.4); }
        else {
          const seen = Game.players.some((w) => w.alive && isCrew(w) && Game.canSeePoint(w, v.x, v.y));
          ai.ventWait += dt;
          if (!seen || ai.ventWait > 6) { Game.exitVent(b); ai.ventWait = 0; ai.idle = rand(0.3, 1); }
          else if (ai.ventWait > 2.5) { ai.ventHops = 1; ai.ventT = 0.3; }
          else ai.ventT = 0.4;
        }
      }
      return;
    }
    // sabotage now and then (only one bot acts at a time because cooldown is shared)
    ai.sabT -= dt;
    if (ai.sabT <= 0) {
      ai.sabT = rand(30, 60);
      const humanImp = Game.players.some((p) => !p.isBot && isImp(p));
      if (Game.canSabotage() && Math.random() < (humanImp ? 0.35 : 0.65)) {
        Game.startSabotage(pick(['lights', 'lights', 'reactor', 'o2', 'specimen', 'specimen']));
      }
    }
    if (!b.alive) { doTasks(b, dt); return; }

    if (ai.selfReport) {
      const sr = ai.selfReport;
      if (!Game.bodies.includes(sr.body) || sr.body.reported) ai.selfReport = null;
      else {
        sr.t -= dt;
        if (sr.t <= 0) {
          ai.escape = null;
          if (dist(b, sr.body) < 150) { Game.report(b, sr.body); ai.selfReport = null; return; }
          goTo(b, sr.body.x, sr.body.y, 'selfreport'); follow(b, dt);
          return;
        }
        if (!ai.escape) { b.moving = false; return; } // (with blood on them they get away first, and come back clean)
      }
    }
    // Switching off the camera before a kill in a watched room: wait under it until nobody but the
    // intended victim is looking, then get back to the hunt.
    if (ai.cam) {
      const cam = MAP.camById[ai.cam.id];
      ai.cam.t += dt;
      if (Game.camIsOff(cam) || ai.cam.t > 8) ai.cam = null;
      else if (crewWatching()) { ai.cam = null; ai.hunt = null; ai.camTried = false; }
      else {
        b.scanning = false; ai.doing = 0; ai.curTask = null;
        if (dist(b, cam) > RANGE.cam - 12) { goTo(b, cam.x, cam.y, 'cam'); follow(b, dt); return; }
        clearPath(b);
        const prey = ai.hunt ? P(ai.hunt.id) : null;
        if (!Game.players.some((w) => w.alive && isCrew(w) && w !== prey && Game.canSee(w, b))) {
          Game.disableCam(b, cam);
          ai.cam = null;
          if (ai.hunt) { ai.hunt.t = 0; ai.hunt.lost = 0; }
        }
        return;
      }
    }
    if (ai.escape) {
      const e = ai.escape;
      if (e.vent) {
        if (dist(b, e.vent) < 24) {
          clearPath(b);
          const watched = Game.players.some((w) => w.alive && isCrew(w) && Game.canSee(w, b));
          if (watched) {
            const here = MAP.roomName(b.x, b.y);
            ai.escape = { point: MAP.randomPointIn(pick(MAP.rooms.filter((r) => r.name !== here))) };
            return;
          }
          Game.enterVent(b, e.vent);
          ai.ventHops = Math.floor(rand(0, 2.99)); ai.ventT = rand(0.8, 1.6); ai.ventWait = 0;
          ai.escape = null;
        } else { goTo(b, e.vent.x, e.vent.y, 'escape-vent'); follow(b, dt); }
      } else {
        goTo(b, e.point.x, e.point.y, 'escape');
        if (follow(b, dt)) ai.escape = b.blood > 0 ? { point: MAP.randomPointIn(pick(MAP.rooms)) } : null;
      }
      return;
    }
    // Done with the disguise: change back quietly before it runs out in front of someone.
    if (b.look >= 0 && !ai.hunt && b.lookT < 25 && !watched(b)) Game.revert(b);
    if (b.killCd <= 0) {
      if (!ai.hunt) {
        const v = findVictim(b);
        if (v && v.fid) { ai.hunt = { fid: v.fid, id: v.owner, t: 0, lost: 0, rp: 0 }; ai.stalk = null; }
        else if (v) { ai.hunt = { id: v.id, t: 0, lost: 0, rp: 0 }; ai.stalk = null; maybeShift(b, v); }
      }
      if (!ai.hunt) {
        // alternate between shadowing a crewmate and faking tasks so the impostor looks natural
        ai.moodT = (ai.moodT || 0) - dt;
        if (ai.moodT <= 0) {
          ai.stalking = !ai.stalking;
          ai.moodT = ai.stalking ? rand(12, 20) : rand(6, 12);
          ai.stalk = null;
        }
        if (ai.stalking) {
          const targets = Game.players.filter((p) => p.alive && p.role === 'crew' && !p.inVent);
          if (!ai.stalk || !P(ai.stalk.id).alive) ai.stalk = targets.length ? { id: pick(targets).id, rp: 0 } : null;
          if (ai.stalk) {
            const s = P(ai.stalk.id);
            ai.stalk.rp -= dt;
            if (ai.stalk.rp <= 0) { ai.stalk.rp = 1.2; ai.goalKey = ''; goTo(b, s.x, s.y, 'stalk'); }
            ai.doing = 0; ai.curTask = null;
            if (dist(b, s) > 160) follow(b, dt); else b.moving = false;
            return;
          }
        }
      }
      if (ai.hunt && ai.hunt.fid) {
        // Going after what it thinks is a crewmate: a decoy or a clone.
        const f = Game.fakeById(ai.hunt.fid);
        ai.hunt.t += dt;
        if (!f || ai.hunt.t > 10 || Game.state !== 'play') ai.hunt = null;
        else {
          b.scanning = false; ai.doing = 0; ai.curTask = null;
          if (dist(b, f) < RANGE.kill - 12 && Nav.los(b.x, b.y - 8, f.x, f.y - 8)) {
            if (!Game.players.some((w) => w.alive && isCrew(w) && Game.canSee(w, b))) Game.hitFake(b, f, 'knife');
            ai.hunt = null;
            return;
          }
          ai.hunt.rp -= dt;
          if (ai.hunt.rp <= 0) { ai.hunt.rp = 0.35; ai.goalKey = ''; goTo(b, f.x, f.y, 'hunt'); }
          follow(b, dt);
          return;
        }
      }
      if (ai.hunt) {
        const v = P(ai.hunt.id);
        ai.hunt.t += dt;
        if (!v.alive || v.inVent || Game.shielded(v) || ai.hunt.t > 10 || Game.state !== 'play') ai.hunt = null;
        else {
          const d = dist(b, v);
          const safe = !witnessesAgainst(b, v);
          if (d < RANGE.kill - 12 && safe && Nav.los(b.x, b.y - 8, v.x, v.y - 8)) {
            // Usually the camera goes first; now and then an impostor gets careless and is caught on tape.
            const cam = Game.watchingCam(v.x, v.y);
            if (cam && crewWatching()) { ai.hunt = null; ai.camTried = false; return; }
            if (cam && !ai.camTried) {
              ai.camTried = true;
              if (Math.random() < 0.92) { ai.cam = { id: cam.id, t: 0 }; return; }
            }
            if ((!cam || Math.random() < 0.2) && Game.kill(b, v)) afterKill(b);
            ai.hunt = null; ai.camTried = false;
            return;
          }
          if (!Game.canSee(b, v)) { ai.hunt.lost += dt; if (ai.hunt.lost > 1.5) { ai.hunt = null; return; } } else ai.hunt.lost = 0;
          ai.hunt.rp -= dt;
          if (ai.hunt.rp <= 0) { ai.hunt.rp = 0.35; ai.goalKey = ''; goTo(b, v.x, v.y, 'hunt'); }
          b.scanning = false; ai.doing = 0; ai.curTask = null;
          follow(b, dt);
          return;
        }
      }
    }
    doTasks(b, dt);
  }

  // ---------- superpowers ----------
  // Somebody close, with nobody else around: the moment a force field or a hiding place pays off.
  function danger(b) {
    const ai = b.ai;
    if (ai.flee) return true;
    const near = Game.players.filter((o) => o !== b && o.alive && !o.inVent && dist(b, o) < 190 && Game.canSee(b, o));
    if (ai.knownImp != null && near.some((o) => o.id === ai.knownImp)) return true;
    if (near.length !== 1 || ai.cleared[near[0].id]) return false;
    return ai.sus[near[0].id] > 30 || Math.random() < 0.12;
  }
  function blinkTo(b, room) {
    if (!room || !Game.usePower(b, { room: room.id })) return false;
    clearPath(b);
    return true;
  }
  function blinkAway(b) {
    const far = MAP.rooms.filter((r) => { const c = MAP.roomCenter(r); return Math.hypot(c.x - b.x, c.y - b.y) > 700; });
    return blinkTo(b, pick(far.length ? far : MAP.rooms));
  }
  // Bots use a power when it helps: speed to get somewhere in a hurry, a force field when someone gets
  // close with nobody else around, x-ray to look for a victim (or just to look), camouflage to hide, and
  // teleport to get to a sabotage or the button, or away from trouble.
  function usePowers(b, dt) {
    const ai = b.ai;
    if (b.inVent) return;
    if (b.camo >= 0) {
      ai.camoT -= dt;
      if (ai.camoT <= 0 || ai.report || (ai.fix && ai.fix.delay <= 0) || ai.wantMeeting || ai.selfReport || (Game.spec && dist(b, Game.spec) < 120)) Game.endPower(b);
      return;
    }
    if (b.powerCd > 0 || b.powerT > 0) return;
    ai.powerT -= dt;
    if (ai.powerT > 0) return;
    ai.powerT = rand(0.4, 0.9);
    const imp = isImp(b);
    switch (b.power) {
      case 'speed':
        if (ai.report || (ai.fix && ai.fix.delay <= 0) || ai.escape || ai.flee || ai.wantMeeting || (ai.hunt && dist(b, P(ai.hunt.id)) > 120) || danger(b) || Math.random() < 0.015) Game.usePower(b);
        break;
      case 'shield':
        if (!imp && danger(b)) Game.usePower(b);
        else if (imp && Math.random() < 0.01) Game.usePower(b);
        break;
      case 'xray':
        if (imp ? b.killCd < 4 && !ai.hunt && Math.random() < 0.3 : Math.random() < 0.02) Game.usePower(b);
        break;
      case 'camo':
        if (!imp && danger(b) && !ai.report && !ai.fix && Game.usePower(b)) ai.camoT = rand(5, 12);
        break;
      case 'decoy':
        // Crew leave one behind as a trap; an impostor leaves one doing tasks as an alibi before a hunt.
        if (imp ? b.killCd < 3 && !ai.hunt && Math.random() < 0.25 : danger(b) || (ai.doing > 0 && Math.random() < 0.04)) Game.usePower(b);
        break;
      case 'clone':
        if (!imp && danger(b)) Game.usePower(b);
        break;
      case 'hypno': {
        if (b.hypno != null) break;
        const v = Game.hypnoTarget(b);
        if (!v) break;
        // An impostor wants an extra vote from a crewmate; a crewmate takes the vote of someone it suspects.
        if (imp ? v.role !== 'imp' && Math.random() < 0.3 : (ai.sus[v.id] > 25 && !ai.cleared[v.id]) || Math.random() < 0.05) Game.usePower(b);
        break;
      }
      case 'blink': {
        if (ai.fix && ai.fix.delay <= 0) {
          const st = MAP.stationById[ai.fix.id];
          if (dist(b, st) > 900) blinkTo(b, MAP.roomAt(st.x, st.y));
        } else if (ai.wantMeeting && !imp && dist(b, MAP.button) > 900) blinkTo(b, MAP.roomAt(MAP.button.x, MAP.button.y));
        else if (!imp && danger(b) && Math.random() < 0.5) blinkAway(b);
        else if (ai.curTask && !ai.doing && dist(b, ai.curTask.station) > 1100 && Math.random() < 0.25) blinkTo(b, MAP.roomAt(ai.curTask.station.x, ai.curTask.station.y));
        break;
      }
    }
  }

  // Anyone alive runs from the specimen once they see it coming: towards a room on the far side of it.
  function fleeSpecimen(b, dt) {
    const ai = b.ai, s = Game.spec;
    const d = dist(b, s);
    if (ai.flee) { ai.flee.t -= dt; if (ai.flee.t <= 0 || d > 420) ai.flee = null; }
    if (!ai.flee && d < 260 && Game.canSeePoint(b, s.x, s.y)) {
      let best = null, bv = -1e9;
      for (let i = 0; i < 6; i++) {
        const p = MAP.randomPointIn(pick(MAP.rooms));
        const v = dist(p, s) - dist(p, b) * 0.5;
        if (v > bv) { bv = v; best = p; }
      }
      ai.flee = { point: best, t: 4, key: 'flee' + Math.random() };
    }
    if (!ai.flee) return false;
    b.scanning = false; ai.doing = 0; ai.curTask = null;
    goTo(b, ai.flee.point.x, ai.flee.point.y, ai.flee.key);
    follow(b, dt);
    return true;
  }

  // Flashlights: on a moment after it goes dark, off when the lights are back. When the battery dies it's left
  // to fill for a while. An impostor goes dark to creep up on someone, and to slip away afterwards.
  function useTorch(b, dt) {
    const ai = b.ai, dark = Game.isDark();
    const prey = isImp(b) && ai.hunt ? (ai.hunt.fid ? Game.fakeById(ai.hunt.fid) : P(ai.hunt.id)) : null;
    const want = dark && !(prey && dist(b, prey) < 260) && !(isImp(b) && ai.escape);
    if (want === b.torch) { ai.torchT = rand(0.4, 2); return; }
    if (want && b.charge < 0.4) return;
    if ((ai.torchT = (ai.torchT ?? 1) - dt) <= 0) Game.setTorch(b, want);
  }

  function update(b, dt) {
    if (Game.state !== 'play') return;
    const ai = b.ai;
    if (b.alive && Game.firstPerson()) useTorch(b, dt);
    b.watching = false;
    ai.perceiveT -= dt;
    if (ai.perceiveT <= 0 && b.alive) { ai.perceiveT = 0.2; perceive(b); }
    if (b.alive && Game.settings.powers && b.power) {
      usePowers(b, dt);
      if (b.camo >= 0) { b.moving = false; b.scanning = false; return; }
    }
    if (b.alive && Game.spec && !b.inVent && fleeSpecimen(b, dt)) return;
    if (!Game.spec) ai.flee = null;
    if (isImp(b)) updateImp(b, dt);
    else if (b.alive) updateCrew(b, dt);
    else doTasks(b, dt);
  }

  function afterMeeting() {
    for (const b of Game.players) {
      if (!b.isBot) continue;
      const ai = b.ai;
      for (const id in ai.sus) if (+id !== ai.knownImp) ai.sus[id] *= 0.6;
      clearPath(b);
      Object.assign(ai, { curTask: null, doing: 0, idle: rand(0.2, 1.8), report: null, fix: null, holding: null, hunt: null, escape: null, selfReport: null, wander: null, nearBody: [], sawKill: null, skipBias: 0, stalk: null, stalking: false, moodT: rand(4, 10), shootAt: null, sniff: null, petFound: null, cam: null, camTried: false, sawCam: null, sawShift: null, watch: null, luck: null, sawSwing: null, sawAttack: null, camoT: 0, powerT: rand(1, 3) });
      ai.sawBlood = null; ai.raceT = 0;
      b.scanning = false;
      b.watching = false;
      if (ai.knownImp != null && P(ai.knownImp).alive && b.emergencies > 0) ai.wantMeeting = true;
      else ai.wantMeeting = false;
      ai.sawVent = ai.wantMeeting ? ai.sawVent : null;
    }
  }

  // ---------- meetings ----------
  function lastRoom(b) {
    const rs = b.ai.rooms.filter((r) => r !== 'Hallway');
    return rs.length ? rs[rs.length - 1] : MAP.roomName(MAP.button.x, MAP.button.y);
  }
  function topSuspect(b) {
    let best = null, bv = -1e9;
    for (const p of Game.players) {
      if (p === b || !p.alive || b.ai.cleared[p.id]) continue;
      if (isImp(b) && p.role === 'imp') continue;
      const v = b.ai.sus[p.id] || 0;
      if (v > bv) { bv = v; best = p; }
    }
    return best ? { p: best, v: bv } : null;
  }

  // What a bot that watched the Sheriff fire tells the meeting, once.
  function shotLine(b) {
    const s = b.ai.sawShot;
    if (!s || s.told) return null;
    s.told = true;
    if (s.misfire) return [`${nm(s.sheriff)} was the Sheriff and misfired at ${nm(s.target)}. ${nm(s.target)} is innocent!`, { vouch: s.target }];
    return [`${nm(s.sheriff)} is the Sheriff! They shot ${nm(s.victim)}, so ${nm(s.victim)} was an impostor.`, { vouch: s.sheriff }];
  }

  // Returns a list of scheduled chat lines: { t, id, text, accuse?: {target, strength}, vouch?: target }
  function meetingTalk({ caller, type, body, footage = [], helmet = null }) {
    const out = [];
    const bots = Game.players.filter((p) => p.isBot && p.alive);
    const victim = body ? P(body.id) : null;
    const add = (t, b, text, extra = {}) => out.push({ t, id: b.id, text, ...extra });

    // Someone points everyone at the camera footage of each recorded impostor kill.
    footage.filter((c) => c.how === 'knife' && P(c.killerLook != null ? c.killerLook : c.killer).alive).forEach((c, i) => {
      const shown = c.killerLook != null ? c.killerLook : c.killer;
      const crew = bots.filter((b) => isCrew(b) && b.id !== shown);
      if (!crew.length) return;
      const s = crew.includes(caller) ? caller : pick(crew);
      add(1.8 + i * 2, s, `📼 Watch the ${c.room} camera: ${nm(shown)} killed ${nm(c.victim)}!`, { accuse: { target: shown, strength: 90 } });
    });

    if (helmet && helmet.how === 'knife' && P(helmet.look).alive && Math.random() < 0.7) {
      const s = pick(bots.filter((b) => isCrew(b) && b.id !== helmet.look));
      if (s) add(rand(4, 7), s, pick([`That helmet camera… it looks a bit like ${nm(helmet.look)}.`, `Is that ${nm(helmet.look)} on the helmet camera?`]), { accuse: { target: helmet.look, strength: 20 } });
    }

    if (caller.isBot) {
      const ai = caller.ai;
      let t = 0.6;
      if (type === 'report') {
        const pet = ai.petFound === body.id && PET_NOUN[caller.cos.pet];
        add(t, caller, pet ? `My ${pet} led me to ${victim.name}'s body in ${body.room}!`
          : pick([`${victim.name} is dead in ${body.room}!`, `I found ${victim.name}'s body in ${body.room}.`, `Body in ${body.room}! It's ${victim.name}.`]));
        t += 1.6;
        const shot = isCrew(caller) && shotLine(caller);
        if (shot) add(t, caller, ...shot);
        else if (isCrew(caller) && ai.sawKill) add(t, caller, ai.sawKill.cams ? `It was ${nm(ai.sawKill.killer)}! I saw it on the ${ai.sawKill.room} camera.` : `It was ${nm(ai.sawKill.killer)}! I watched them do it.`, { accuse: { target: ai.sawKill.killer, strength: 70 } });
        else if (isCrew(caller) && bloodSeen(ai)) add(t, caller, ...bloodLine(ai));
        else if (ai.nearBody.length) { const s = pick(ai.nearBody); add(t, caller, `${nm(s)} was standing right by the body…`, { accuse: { target: s, strength: 25 } }); }
        else if (isImp(caller)) {
          const c = Game.players.filter((p) => p.alive && p.role === 'crew' && p !== caller);
          if (c.length && Math.random() < 0.5) { const s = pick(c); add(t, caller, `I saw ${s.name} leaving that area.`, { accuse: { target: s.id, strength: 25 } }); }
          else add(t, caller, `Didn't see who did it.`);
        } else add(t, caller, `I didn't see anyone nearby.`);
      } else {
        if (ai.sawAttack && P(ai.sawAttack.by).alive) { ai.sawAttack.told = true; add(t, caller, attackLine(caller), { accuse: { target: ai.sawAttack.by, strength: 85 } }); }
        else if (ai.sawVent && P(ai.sawVent.id).alive) add(t, caller, `${nm(ai.sawVent.id)} just came out of a vent in ${ai.sawVent.room}!`, { accuse: { target: ai.sawVent.id, strength: 80 } });
        else if (ai.sawShift && P(ai.sawShift.id).alive) add(t, caller, `I just saw ${nm(ai.sawShift.id)} change shape in ${ai.sawShift.room}! They're a shapeshifter!`, { accuse: { target: ai.sawShift.id, strength: 85 } });
        else if (ai.sawCam && P(ai.sawCam.id).alive) add(t, caller, `${nm(ai.sawCam.id)} switched off the ${ai.sawCam.room} camera! Only impostors can do that.`, { accuse: { target: ai.sawCam.id, strength: 80 } });
        else if (ai.knownImp != null && P(ai.knownImp).alive) add(t, caller, `${nm(ai.knownImp)} is the impostor, I saw them kill!`, { accuse: { target: ai.knownImp, strength: 75 } });
        else if (isCrew(caller) && bloodSeen(ai)) add(t, caller, ...bloodLine(ai));
        else {
          const ts = topSuspect(caller);
          if (ts && ts.v > 30) add(t, caller, `${ts.p.name} has been acting really sus.`, { accuse: { target: ts.p.id, strength: 25 } });
          else add(t, caller, `Just checking in. Anyone have info?`);
        }
      }
    }

    let t = 2.6;
    for (const b of shuffle(bots.slice())) {
      if (b === caller) continue;
      const ai = b.ai;
      t += rand(0.9, 2.0);
      if (isCrew(b)) {
        const sa = ai.sawAttack;
        if (sa && !sa.told && P(sa.by).alive) {
          sa.told = true;
          add(t, b, attackLine(b), { accuse: { target: sa.by, strength: sa.at === b.id ? 85 : 75 } });
          continue;
        }
        if (ai.knownImp != null && P(ai.knownImp).alive) {
          add(t, b, pick([`${nm(ai.knownImp)} is the impostor. I saw it myself.`, `Vote ${nm(ai.knownImp)}! I saw them.`]), { accuse: { target: ai.knownImp, strength: 70 } });
          continue;
        }
        if (bloodSeen(ai)) { add(t, b, ...bloodLine(ai)); continue; }
        const shot = shotLine(b);
        if (shot) { add(t, b, ...shot); continue; }
        if (ai.sawCam && !ai.sawCam.told && P(ai.sawCam.id).alive) {
          ai.sawCam.told = true;
          add(t, b, `${nm(ai.sawCam.id)} was right under the ${ai.sawCam.room} camera when it went dark…`, { accuse: { target: ai.sawCam.id, strength: 45 } });
          continue;
        }
        // Chaos mode: swings that came to nothing, seen or taken.
        const sw = ai.sawSwing;
        if (sw && !sw.told && P(sw.by).alive && sw.by !== b.id) {
          sw.told = true;
          add(t, b, sw.at === b.id ? `${nm(sw.by)} swung at me in ${sw.room}!` : `I saw ${nm(sw.by)} take a swing at ${nm(sw.at)} in ${sw.room}.`, { accuse: { target: sw.by, strength: sw.at === b.id ? 25 : 15 } });
          continue;
        }
        if (ai.myMiss && !ai.myMiss.told && Math.random() < 0.5) {
          ai.myMiss.told = true;
          add(t, b, pick([`I swung at ${nm(ai.myMiss.at)} and nothing happened. So it's not me!`, `I tried my luck on ${nm(ai.myMiss.at)}. Nothing. I'm crew, I think.`]));
          continue;
        }
        const ts = topSuspect(b);
        const clearedId = Object.keys(ai.cleared).map(Number).find((id) => P(id).alive && id !== b.id);
        const roll = Math.random();
        if (ts && ts.v >= 35) {
          const seen = ai.seen[ts.p.id];
          add(t, b, seen ? `${ts.p.name} seems sus. They were in ${seen.room}.` : `I don't trust ${ts.p.name}.`, { accuse: { target: ts.p.id, strength: 20 } });
        } else if (clearedId != null && roll < 0.5) {
          const why = { scan: 'I watched them scan', sheriff: 'they\'re the Sheriff', innocent: 'the Sheriff\'s gun proved it' }[ai.cleared[clearedId]] || 'trust me';
          add(t, b, `${nm(clearedId)} is safe, ${why}.`, { vouch: clearedId });
        } else if (type === 'report' && roll < 0.3) {
          add(t, b, pick(['Where was the body?', 'Who was near there?', 'Where was everyone?']));
          t += rand(1, 2);
          add(t, b, `I was in ${lastRoom(b)} doing tasks.`);
        } else {
          const recent = Object.entries(ai.seen).filter(([id, s]) => Game.time - s.t < 25 && P(+id).alive && +id !== b.id);
          if (recent.length && roll < 0.65) {
            const [id, s] = pick(recent);
            add(t, b, `I was with ${nm(+id)} in ${s.room}.`, { vouch: +id, soft: true });
          } else add(t, b, pick([`I was in ${lastRoom(b)} doing tasks.`, 'No info from me. Skip?', 'Who is sus?', `Nothing weird in ${lastRoom(b)}.`]));
        }
      } else {
        add(t, b, pick([`I was doing tasks in ${lastRoom(b)}.`, `I was in ${lastRoom(b)}, didn't see anything.`, 'Hmm, no idea. Skip?']));
        if (Math.random() < 0.35) {
          const c = Game.players.filter((p) => p.alive && p.role === 'crew' && p !== b);
          if (c.length) {
            const s = pick(c);
            t += rand(1.2, 2.4);
            add(t, b, pick([`${s.name} was acting weird earlier.`, `${s.name} has been following people around.`, `Kinda sus of ${s.name} tbh.`]), { accuse: { target: s.id, strength: 20 } });
          }
        }
      }
    }
    return out;
  }

  const bloodSeen = (ai) => ai.sawBlood && P(ai.sawBlood.id).alive;
  const bloodLine = (ai) => [pick([`${nm(ai.sawBlood.id)} had blood all over them in ${ai.sawBlood.room}!`, `I saw ${nm(ai.sawBlood.id)} in ${ai.sawBlood.room}, covered in blood!`]), { accuse: { target: ai.sawBlood.id, strength: 60 } }];
  function attackLine(b) {
    const sa = b.ai.sawAttack;
    if (sa.fake === 'decoy') return sa.at === b.id ? `${nm(sa.by)} stabbed my decoy in ${sa.room}! It was a trap, and they fell for it.` : `${nm(sa.by)} stabbed ${nm(sa.at)}'s decoy in ${sa.room}! I saw it.`;
    if (sa.fake === 'clone') return `${nm(sa.by)} stabbed one of ${nm(sa.at)}'s clones in ${sa.room}! Only an impostor would do that.`;
    return sa.at === b.id
      ? pick([`${nm(sa.by)} tried to kill me in ${sa.room}! My force field saved me.`, `${nm(sa.by)} attacked me in ${sa.room}! The shield took the hit. It's them!`])
      : `${nm(sa.by)} tried to kill ${nm(sa.at)} in ${sa.room}! A force field stopped the knife.`;
  }

  // Effects of an accusation on every crew bot's suspicion. Returns optional defence lines.
  function applyAccuse(accuserId, targetId, strength) {
    const replies = [];
    for (const c of Game.players) {
      if (!c.isBot || !c.alive || isImp(c) || c.id === accuserId) continue;
      if (c.id === targetId) { c.ai.sus[accuserId] += 40; continue; }
      if (c.ai.knownImp === accuserId) continue;
      let trust = c.ai.cleared[accuserId] ? 1 : 0.55;
      if (c.ai.sus[accuserId] >= 40) trust = 0.15;
      c.ai.sus[targetId] += strength * trust;
    }
    const tgt = P(targetId);
    if (tgt.isBot && tgt.alive) {
      const room = lastRoom(tgt);
      replies.push({ id: targetId, text: isCrew(tgt) ? pick([`It wasn't me! I was in ${room}.`, `What?! I was doing tasks in ${room}.`, `No way, ${nm(accuserId)} is lying!`]) : pick([`Not me, I was in ${room}.`, `That's a lie, I was in ${room}!`, `Why me? I was just doing tasks.`]) });
    }
    return replies;
  }
  function applyVouch(voucherId, targetId, soft) {
    for (const c of Game.players) {
      if (!c.isBot || !c.alive || isImp(c) || c.id === voucherId || c.id === targetId) continue;
      if (c.ai.sus[voucherId] >= 40) continue;
      c.ai.sus[targetId] -= soft ? 8 : 30;
    }
  }

  const NAME_STOP = /\b(not|safe|clear|clean|innocent|trust)\b/i;
  function onHumanChat(pid, text) {
    const me = P(pid);
    const lower = text.toLowerCase();
    const replies = [];
    if (/\bskip\b/.test(lower)) Game.players.forEach((b) => { if (b.isBot) b.ai.skipBias += 12; });
    const named = Game.players.filter((p) => p !== me && p.alive && new RegExp(`\\b${p.name.toLowerCase().replace(/[^a-z0-9 ]/g, '')}\\b`).test(lower));
    for (const p of named.slice(0, 2)) {
      if (NAME_STOP.test(lower)) { applyVouch(me.id, p.id, false); continue; }
      replies.push(...applyAccuse(me.id, p.id, 30));
      const agree = Game.players.find((b) => b.isBot && b.alive && b !== p && isCrew(b) && b.ai.sus[p.id] >= 30);
      if (agree) replies.push({ id: agree.id, text: pick([`Yeah, ${p.name} is sus.`, `Agreed, I don't trust ${p.name}.`]) });
      else {
        const q = Game.players.filter((b) => b.isBot && b.alive && b !== p);
        if (q.length && Math.random() < 0.5) replies.push({ id: pick(q).id, text: pick([`Why ${p.name}?`, `Proof?`, `Where did you see ${p.name}?`]) });
      }
    }
    if (!named.length && /\b(where|who|what)\b/.test(lower)) {
      const q = Game.players.filter((b) => b.isBot && b.alive);
      if (q.length) { const b = pick(q); replies.push({ id: b.id, text: `I was in ${lastRoom(b)}.` }); }
    }
    return replies;
  }

  function decideVote(b, tally) {
    const ai = b.ai;
    const alive = Game.players.filter((p) => p.alive && p !== b);
    const leading = Object.entries(tally).filter(([k]) => k !== 'skip').sort((a, c) => c[1] - a[1])[0];
    if (isCrew(b)) {
      if (ai.knownImp != null && P(ai.knownImp).alive) return ai.knownImp;
      const ts = topSuspect(b);
      if (ts && ts.v >= 35 + ai.skipBias) return ts.p.id;
      if (leading && leading[1] >= 2 && (ai.sus[leading[0]] || 0) > 5 && +leading[0] !== b.id && Math.random() < 0.55) return +leading[0];
      return 'skip';
    }
    const crew = alive.filter((p) => p.role === 'crew');
    if (leading && leading[1] >= 2 && P(+leading[0]).role === 'crew') return +leading[0];
    let best = null, bv = 30;
    for (const p of crew) {
      const crewBots = Game.players.filter((c) => c.isBot && c.alive && isCrew(c));
      const avg = crewBots.reduce((s, c) => s + (c.ai.sus[p.id] || 0), 0) / Math.max(1, crewBots.length);
      if (avg > bv) { bv = avg; best = p; }
    }
    if (best) return best.id;
    return Math.random() < 0.7 || !crew.length ? 'skip' : pick(crew).id;
  }

  return { init, update, turn, global, onWitnessKill, onWitnessSwing, onWitnessVent, onWitnessCam, onWitnessShift, onFootage, onHelmet, onSabotage, onWitnessAttack, afterMeeting, meetingTalk, applyAccuse, applyVouch, onHumanChat, decideVote };
})();
