'use strict';
// The rules of Mistrees of Defence, with no networking. server.js passes in orders and calls step().
const B = require('./balance');
const COUNTRIES = require('./public/countries.json');

const MAP = new Map(COUNTRIES.map(c => [c.id, c]));
// wealth and size run from 0 to 1. Logarithms keep giants like China from being 1000 times a small country.
const scale = (list, value) => {
  const logs = list.map(c => Math.log(value(c))), low = Math.min(...logs), high = Math.max(...logs);
  return new Map(list.map((c, i) => [c.id, (logs[i] - low) / (high - low)]));
};
const WEALTH = scale(COUNTRIES, c => c.gdp), SIZE = scale(COUNTRIES, c => c.people);
const rad = Math.PI / 180;
function distance(a, b) {
  const p = MAP.get(a), q = MAP.get(b);
  return 12742 * Math.asin(Math.sqrt(Math.min(1, Math.sin((q.lat - p.lat) * rad / 2) ** 2 +
    Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin((q.lng - p.lng) * rad / 2) ** 2)));
}
const has = (object, key) => typeof key === 'string' && Object.hasOwn(object, key);
const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// dev: a sandbox where everything is unlocked, free and instant, and time never runs out.
function createGame({ news = () => {}, random = Math.random, dev = false } = {}) {
  const game = {
    time: 0, over: false, winners: [], landVersion: 1,
    players: new Map(), land: new Map(), moves: [], strains: [], trades: [], offers: [], truces: [], fallout: new Map(),
    startedWith: 0, nextId: 1, invasion: null,
  };
  for (const c of COUNTRIES) game.land.set(c.id, { owner: null, guard: B.neutralGuard(SIZE.get(c.id), 0), fort: 0, fortDone: null, sick: new Map() });

  const clock = () => Math.min(game.time, B.matchSeconds); // prices settle if a dev match runs on
  const price = () => Math.exp(B.priceGrowth * clock());
  const peace = dev ? 0 : B.peaceSeconds, wait = seconds => (dev ? 0 : seconds);
  function supply(p) { // dev mode never runs out
    p.money = 1e12;
    p.manpower = 50000;
    p.missiles = 99;
  }
  const alive = () => [...game.players.values()].filter(p => !p.out);
  const landsOf = p => [...p.lands];
  const trait = (p, key) => B.continents[MAP.get(p.home).continent][key] ?? 1;
  const nameOf = id => MAP.get(id).name;
  const allied = (a, b) => a === b || (a.group !== null && a.group === b.group);
  const tradeWith = (a, b) => game.trades.find(t => t.includes(a.id) && t.includes(b.id));
  const partners = p => game.trades.filter(t => t.includes(p.id)).map(t => game.players.get(t[0] === p.id ? t[1] : t[0]));
  const maxAlliance = () => Math.max(1, Math.floor(game.startedWith / 2));

  function addPlayer(id, name, home) {
    const land = game.land.get(home);
    if (!land || land.owner !== null || game.players.has(id)) return false;
    const p = {
      id, name, home, lands: new Set([home]), out: false, group: null,
      money: B.startMoney * price(), manpower: B.startManpower, growth: 0, industry: 0,
      units: { army: 0, navy: 0, air: 0 }, tech: Object.fromEntries(Object.keys(B.research).map(k => [k, 0])),
      research: null, missiles: 0, missilesMade: 0, shunnedUntil: 0, freed: 0, labReady: 0, medicines: {}, noDealsUntil: 0, income: 0,
    };
    game.players.set(id, p);
    const early = trait(p, 'startsWith');
    if (Array.isArray(early)) for (const key of early) p.tech[key] = 1;
    if (dev) {
      for (const key in p.tech) if (key !== 'shield') p.tech[key] = B.research[key].max; // with missile defence for all, ICBMs could never be tried
      supply(p);
    }
    game.startedWith++;
    land.owner = id;
    land.guard = fullGuard(home);
    land.sick.clear();
    game.landVersion++;
    p.income = incomeOf(p).total;
    return true;
  }

  // ---------- money and people ----------
  function fullGuard(id) {
    const land = game.land.get(id), size = SIZE.get(id);
    if (land.owner === null) return B.neutralGuard(size, clock());
    if (land.owner < 0) {
      const kind = kindOf(land.owner);
      return B.invasion.guard * invaderPower(kind) * (game.invasion.kinds[kind].base === id ? B.invasion.stronghold : 1);
    }
    const p = game.players.get(land.owner);
    return (p.home === id ? B.homeGuard : B.ownGuard(size)) * (1 + 0.2 * p.tech.defence);
  }
  // The share of a country's output that illness leaves standing.
  function health(id) {
    const land = game.land.get(id), p = game.players.get(land.owner);
    let left = 1;
    for (const [strain, level] of land.sick) left *= 1 - Math.min(0.9, strain.harm * level * (p ? 1 - 0.12 * p.tech.medicine : 1));
    return left;
  }
  // The share of output a continent keeps after missile hits.
  function clean(continent) {
    if (!game.fallout.size) return 1;
    let hits = 0;
    for (const id of game.fallout.keys()) if (MAP.get(id).continent === continent) hits++;
    return 1 - Math.min(B.falloutMost, B.falloutLoss * hits);
  }
  // Before the world price level, and before upkeep.
  function production(p) {
    let home = 0, rest = 0;
    const kept = {};
    for (const id of p.lands) {
      const { continent } = MAP.get(id), share = health(id) * (kept[continent] ??= clean(continent));
      if (id === p.home) home = B.homeIncome(WEALTH.get(id)) * share;
      else rest += B.landIncome(WEALTH.get(id)) * share;
    }
    return (home + rest ** B.landPower) * Math.exp(p.growth) * B.industryGain ** p.industry * (1 + 0.15 * p.tech.economy);
  }
  function incomeOf(p) {
    const own = production(p);
    const trade = p.shunnedUntil > game.time ? 0 : partners(p).reduce((sum, q) => sum + B.tradeGain * Math.sqrt(own * production(q)) * trait(p, 'trade'), 0);
    const troops = p.units.army + p.units.navy + p.units.air + game.moves.reduce((n, m) => n + (m.by === p.id ? m.size : 0), 0);
    const upkeep = dev ? 0 : troops * B.upkeep * trait(p, 'upkeep');
    const k = price();
    return { own: own * k, trade: trade * k, upkeep: upkeep * k, total: (own + trade - upkeep) * k };
  }
  function score(p) {
    if (p.out) return 0;
    let land = 0;
    for (const id of p.lands) land += B.landIncome(WEALTH.get(id));
    const troops = p.units.army + p.units.navy + p.units.air + game.moves.reduce((n, m) => n + (m.by === p.id ? m.size : 0), 0);
    return Math.round(100 * Math.max(0, p.income / price()) + 25 * land + 0.4 * troops + B.invasion.bountyPoints * p.freed);
  }
  const manpowerCap = p => B.manpowerCap(p.lands.size) * trait(p, 'manpower') * (1 + 0.25 * p.tech.recruiting);
  function pay(p, cost) {
    if (p.money < cost) return false;
    p.money -= cost;
    return true;
  }

  // ---------- prices shown to players and charged ----------
  const costs = {
    fort: id => B.fortCost(game.land.get(id).fort) * price(),
    industry: p => B.industryCost(p.industry) * trait(p, 'industryCost') * price(),
    unit: (p, type) => B.units[type].cost * trait(p, `${type}Cost`) * price(),
    missile: p => B.missileCost(p.missilesMade),
    research: (p, key) => B.research[key].fixed ? B.research[key].cost : B.research[key].cost * B.researchCostStep ** p.tech[key] * price(),
    researchTime: (p, key) => B.research[key].time * B.researchTimeStep ** p.tech[key] / trait(p, 'research'),
    disease: points => B.diseaseCost(points) * price(),
    medicine: p => B.medicineCost * trait(p, 'medicineCost') * (1 - 0.08 * p.tech.medicine) * price(),
  };

  if (dev) for (const key in costs) costs[key] = () => 0;

  // ---------- war ----------
  const strength = (p, type) => B.units[type].attack * trait(p, type) * (1 + 0.15 * Math.max(0, p.tech[type] - 1));
  // The nearest country the force can set out from, or null if the target is out of reach.
  function launchPoint(p, type, target) {
    const to = MAP.get(target);
    let from = null, best = Infinity;
    for (const id of p.lands) {
      if (type === 'army' && !to.near.includes(id)) continue;
      if (type === 'navy' && !(to.coast && MAP.get(id).coast)) continue;
      const km = distance(id, target);
      if (type === 'air' && km > B.airRangeKm) continue;
      if (km < best) { best = km; from = id; }
    }
    return from;
  }
  // What stands in the way: the country's own guard plus a share of the owner's forces at home.
  function defenders(id, bySea) {
    const land = game.land.get(id), p = game.players.get(land.owner);
    if (!p) return { total: land.guard, helpers: {} };
    const helpers = {}, bonus = 1 + 0.1 * p.tech.defence;
    let total = land.guard;
    for (const type of Object.keys(B.units)) {
      if (type === 'navy' && !bySea) continue;
      helpers[type] = p.units[type] * B.units[type].defend;
      total += helpers[type] * strength(p, type) * bonus;
    }
    return { total, helpers };
  }
  function wound(id, helpers, share) {
    const land = game.land.get(id), p = game.players.get(land.owner);
    land.guard *= 1 - share;
    if (p) for (const type in helpers) p.units[type] = Math.max(0, p.units[type] - helpers[type] * share);
  }
  function arrive(move) {
    if (move.by < 0) return invade(move);
    const p = game.players.get(move.by), land = game.land.get(move.to), owner = game.players.get(land.owner);
    if (p.out) return;
    if (owner && allied(p, owner)) { p.units[move.type] += move.size; return; } // changed hands on the way
    const attack = move.size * strength(p, move.type), { total, helpers } = defenders(move.to, move.type === 'navy');
    if (land.fort && land.fort >= move.level) {
      const equal = land.fort === move.level && attack >= total * B.breakShare;
      if (equal) { land.fort = 0; land.fortDone = null; }
      news(equal ? 'wiped' : 'countered', { by: p.id, to: move.to, owner: land.owner, force: move.type, level: move.level });
      return; // the force is lost either way
    }
    if (move.type === 'air') { // weakens a country but can't hold it
      const hit = Math.min(0.75, 0.8 * attack / (total + attack));
      wound(move.to, helpers, hit);
      p.units.air += move.size * (1 - 0.5 * total / (total + attack));
      news('strike', { by: p.id, to: move.to, owner: land.owner, hit });
      return;
    }
    if (attack <= total) {
      wound(move.to, helpers, 0.7 * (attack / Math.max(total, 1)) ** 2);
      news('repelled', { by: p.id, to: move.to, owner: land.owner });
      return;
    }
    wound(move.to, helpers, 0.6);
    p.units[move.type] += move.size * Math.sqrt(1 - (total / attack) ** 2);
    capture(p, move.to, owner);
  }
  function capture(p, id, loser, how = 'captured', extra = {}) {
    const land = game.land.get(id), freed = land.owner < 0 ? land.owner : null;
    const loot = loser ? takeLoot(p, loser, id, how) : {};
    land.owner = p.id;
    land.fort = 0;
    land.fortDone = null;
    p.lands.add(id);
    land.guard = fullGuard(id) * B.capturedGuard;
    game.landVersion++;
    news(how, { by: p.id, to: id, owner: loser ? loser.id : freed, ...loot, ...extra });
    if (freed) {
      const everyone = alive();
      p.freed++;
      p.money += Math.max(0, everyone.reduce((sum, q) => sum + q.income, 0) / everyone.length) * B.invasion.bountySeconds;
      checkBeaten(p);
    }
    if (!loser) return;
    loser.lands.delete(id);
    if (!loser.lands.size) knockOut(loser, p);
  }
  // A share of what the loser owns goes to the winner. Once the invasion is announced it is as large as
  // the country's share of the empire, and people and forces come along too.
  function takeLoot(p, loser, id, how) {
    const worth = l => (l === loser.home ? B.homeIncome : B.landIncome)(WEALTH.get(l));
    const raid = !!game.invasion && how === 'captured';
    const share = raid ? Math.min(B.lootMost, Math.max(B.loot, worth(id) / landsOf(loser).reduce((sum, l) => sum + worth(l), 0))) : B.loot;
    const money = loser.money * share;
    loser.money -= money;
    p.money += money;
    if (!raid) return {};
    const people = Math.min(loser.manpower * share, Math.max(0, manpowerCap(p) - p.manpower));
    loser.manpower *= 1 - share;
    p.manpower += people;
    for (const type in p.units) {
      const joined = loser.units[type] * share;
      loser.units[type] -= joined;
      p.units[type] += joined;
    }
    return { share };
  }
  function knockOut(p, by) {
    p.out = true;
    p.group = null;
    game.moves = game.moves.filter(m => m.by !== p.id);
    game.trades = game.trades.filter(t => !t.includes(p.id));
    game.offers = game.offers.filter(o => o.from !== p.id && o.to !== p.id);
    tidyGroups();
    events.push({ time: game.time, type: 'out', by: p.id });
    news('out', { by: by ? by.id : null, player: p.id });
    checkLastStanding();
  }
  function checkLastStanding() {
    const left = alive();
    if (!left.length && game.startedWith) return finish([]); // the invaders got everybody
    if (game.startedWith < 2 || !left.length || !left.every(p => allied(p, left[0]))) return;
    finish(left);
  }
  function finish(winners) {
    if (game.over) return;
    game.over = true;
    game.winners = winners.map(p => p.id);
    sample();
  }

  // ---------- the invasion ----------
  // Invaders are not players. They own land under negative ids, so everything that works against an
  // independent country works against them too.
  const KINDS = B.invasion.kinds;
  const kindOf = id => Object.keys(KINDS).find(k => KINDS[k].id === id);
  const holdings = kind => [...game.land].filter(([, l]) => l.owner === KINDS[kind].id).map(([id]) => id);
  const grown = () => Math.max(0, Math.min(1, (game.time - game.invasion.landsAt) / B.invasion.growSeconds));
  function invaderPower(kind) {
    const { low, high, each } = game.invasion, { first, last } = KINDS[kind], from = first * low, to = Math.max(from, last * high);
    return each * from * (to / from) ** grown() * game.invasion.pressure;
  }
  function announce(kinds) {
    const landsAt = game.time + B.invasion.warnSeconds, waves = Math.max(1, Math.round(alive().length / B.invasion.playersPerWave));
    const state = Object.fromEntries(kinds.map(k => [k, { state: 'coming', landsAt, wave: 1, waves, next: new Map() }]));
    game.invasion = { landsAt, ready: false, players: alive().length, each: kinds.length > 1 ? B.invasion.bothStrength : 1, low: 100, high: 100, pressure: 1, kinds: state };
    news('invasion', { kinds });
  }
  // Sends the invasion now. Only used by dev matches; other matches get theirs from the clock.
  function invadeNow(kinds) {
    const known = Object.keys(KINDS).filter(k => kinds.includes(k));
    if (!dev || game.over || !known.length || (game.invasion && Object.values(game.invasion.kinds).some(k => k.state !== 'beaten'))) return false;
    announce(known);
    return true;
  }
  function landInvader(kind) {
    const roads = id => kind !== 'zombies' || MAP.get(id).near.length > 2; // zombies need somewhere to walk to
    let spots = COUNTRIES.map(c => c.id).filter(id => game.land.get(id).owner === null && roads(id));
    if (!spots.length) { // then from the largest empire that can spare one, never its capital
      for (const p of alive().filter(q => q.lands.size > 1).sort((a, b) => score(b) - score(a))) if ((spots = landsOf(p).filter(id => id !== p.home && roads(id))).length) break;
    }
    if (!spots.length) { game.invasion.kinds[kind].state = 'beaten'; return; }
    const areas = [...new Set(spots.map(s => MAP.get(s).continent))], area = areas[Math.floor(random() * areas.length)]; // every continent is as likely
    spots = spots.filter(s => MAP.get(s).continent === area);
    const id = spots[Math.floor(random() * spots.length)];
    Object.assign(game.invasion.kinds[kind], { state: 'here', base: id });
    events.push({ time: game.time, type: 'landed', by: KINDS[kind].id, to: id });
    news('landed', { by: KINDS[kind].id, to: id });
    overrun(kind, id);
  }
  function overrun(kind, id) {
    const land = game.land.get(id), loser = game.players.get(land.owner);
    land.owner = KINDS[kind].id;
    land.fort = 0;
    land.fortDone = null;
    land.guard = fullGuard(id);
    game.landVersion++;
    if (!loser) return;
    loser.lands.delete(id);
    news('captured', { by: KINDS[kind].id, to: id, owner: loser.id });
    if (!loser.lands.size) knockOut(loser, KINDS[kind]);
  }
  function invade(move) { // an attack by invaders arrives
    const land = game.land.get(move.to), owner = game.players.get(land.owner), kind = kindOf(move.by);
    if (land.owner < 0) return;
    const held = how => { if (owner) news('held', { by: owner.id, to: move.to, invader: move.by, how }); };
    if (land.fort && land.fort >= move.level) {
      if (land.fort === move.level) { land.fort = 0; land.fortDone = null; held('wiped'); } else held('countered');
      return;
    }
    const { total, helpers } = defenders(move.to, false);
    if (move.size <= total) {
      wound(move.to, helpers, 0.7 * (move.size / Math.max(total, 1)) ** 2);
      return held('repelled');
    }
    wound(move.to, helpers, 0.6);
    overrun(kind, move.to);
  }
  function checkBeaten(by) {
    for (const [kind, k] of Object.entries(game.invasion.kinds)) {
      if (k.state !== 'here' || holdings(kind).length || game.moves.some(m => m.by === KINDS[kind].id)) continue;
      if (k.wave < k.waves) {
        Object.assign(k, { state: 'coming', wave: k.wave + 1, landsAt: game.time + B.invasion.waveSeconds });
        news('wave', { invader: KINDS[kind].id });
        continue;
      }
      k.state = 'beaten';
      news('beaten', { by: by ? by.id : null, invader: KINDS[kind].id });
    }
  }
  function stepInvasion() {
    const plan = B.invasion;
    if (!game.invasion) {
      if (dev || game.time < plan.start * B.matchSeconds) return;
      announce(random() < plan.single ? [random() < 0.5 ? 'zombies' : 'aliens'] : ['zombies', 'aliens']);
    }
    const inv = game.invasion;
    if (game.time < inv.landsAt) return;
    let held = 0;
    for (const l of game.land.values()) if (l.owner < 0) held++;
    const aim = COUNTRIES.length * plan.goal;
    inv.pressure = Math.max(plan.pressure[0], Math.min(plan.pressure[1], Math.sqrt(aim ** grown() / Math.max(1, held))));
    for (const [kind, k] of Object.entries(inv.kinds)) {
      if (k.state === 'coming' && k.landsAt > game.time) continue;
      if (k.state === 'coming') {
        const walls = alive().map(p => defenders(p.lands.has(p.home) ? p.home : landsOf(p)[0], false).total).sort((a, b) => a - b);
        if (!walls.length) return;
        if (!inv.ready) { // measured once, so building up afterwards pays off
          const crowd = dev ? 2 : (walls.length / 6) ** plan.crowd; // armies may still be empty in a dev match
          Object.assign(inv, { ready: true, low: walls[Math.floor((walls.length - 1) / 2)] * crowd, high: walls.at(-1) * crowd });
        }
        landInvader(kind);
      }
      if (k.state !== 'here') continue;
      const { id: by, every, travel, far } = KINDS[kind], mine = holdings(kind);
      const open = to => !(game.land.get(to).owner < 0) && !game.moves.some(m => m.by === by && m.to === to);
      for (const from of mine) {
        if (!k.next.has(from)) k.next.set(from, game.time + every * (0.3 + 0.5 * random()));
        if (k.next.get(from) > game.time) continue;
        k.next.set(from, game.time + every * (0.8 + 0.4 * random()) / inv.pressure);
        const level = Math.round(plan.levels[0] + (plan.levels[1] - plan.levels[0]) * grown());
        for (let n = from === k.base ? Math.max(1, Math.round(inv.players / plan.playersPerRush)) : 1; n > 0; n--) {
          const targets = (random() < far ? COUNTRIES.map(c => c.id) : MAP.get(from).near).filter(open);
          if (!targets.length) break;
          const to = targets[Math.floor(random() * targets.length)];
          game.moves.push({ id: game.nextId++, by, type: kind, level, size: invaderPower(kind) * (0.8 + 0.4 * random()), from, to, start: game.time, end: game.time + travel });
        }
      }
      for (const id of k.next.keys()) if (game.land.get(id).owner !== by) k.next.delete(id);
    }
    checkBeaten(null);
  }

  // ---------- disease ----------
  const protectedFrom = (p, type) => !!p && (p.medicines[type] ?? 0) > game.time;
  function infect(id, strain, level) {
    const land = game.land.get(id);
    if (land.sick.has(strain) || strain.done.has(id) || protectedFrom(game.players.get(land.owner), strain.type)) return;
    land.sick.set(strain, level);
    strain.where.set(id, game.time);
  }
  function stepDiseases(dt) {
    for (const strain of game.strains) {
      const push = strain.spread * (0.4 + 0.12 * strain.traits.spread);
      for (const [id, since] of [...strain.where]) {
        const land = game.land.get(id), owner = game.players.get(land.owner), c = MAP.get(id);
        const catches = B.continents[c.continent].catches ?? 1;
        let level = land.sick.get(strain);
        const soften = owner ? 1 - 0.12 * owner.tech.medicine : 1;
        level += level * (1 - level) * (B.growthRate + 0.006 * strain.traits.spread) * catches * soften * dt;
        if (protectedFrom(owner, strain.type)) level -= B.medicineCure * dt;
        else level -= level * 0.0004 * Math.max(0, game.time - since - B.recoveryStarts) * dt;
        if (level < 0.005) {
          land.sick.delete(strain);
          strain.where.delete(id);
          strain.done.add(id); // immune to this one from now on
          continue;
        }
        land.sick.set(strain, level);
        if (owner) {
          const deaths = 1 - Math.min(0.5, strain.harm * level * 0.004 * dt / owner.lands.size * soften);
          for (const type in owner.units) owner.units[type] *= deaths;
        }
        if (!strain.noticed && level > 0.05 + 0.05 * strain.traits.stealth) {
          strain.noticed = true;
          strain.traced = random() > 0.1 + 0.085 * strain.traits.stealth;
          news('outbreak', { at: id, strain: strain.name, by: strain.traced ? strain.by : null });
        }
        const jump = (to, rate) => {
          const there = B.continents[MAP.get(to).continent];
          if (random() < level * rate * push * (there.catches ?? 1) * (there.arrives ?? 1) * dt) infect(to, strain, 0.02);
        };
        for (const to of c.near) jump(to, B.jumpRate);
        if (owner && owner.home === id) for (const q of partners(owner)) if (q.lands.has(q.home)) jump(q.home, B.jumpRate * 4);
        jump(COUNTRIES[Math.floor(random() * COUNTRIES.length)].id, B.flightRate);
      }
    }
    game.strains = game.strains.filter(s => s.where.size);
  }

  // ---------- alliances ----------
  function tidyGroups() {
    for (const p of game.players.values()) if (p.group !== null && alive().filter(q => q.group === p.group).length < 2) p.group = null;
  }
  const truce = (a, b) => game.truces.some(t => t.until > game.time && t.ids.includes(a.id) && t.ids.includes(b.id));
  function endTrade(p, q) {
    game.trades = game.trades.filter(t => !(t.includes(p.id) && t.includes(q.id)));
    p.money *= 1 - B.breakFine;
    p.noDealsUntil = game.time + B.breakSeconds;
    news('dealBroken', { by: p.id, with: q.id });
  }
  const tradesFull = p => partners(p).length >= B.maxTrades;

  function noAttack(p, owner) { // why p may not attack this owner's country, or null
    if (owner === p) return 'That country is already yours.';
    if (owner && allied(p, owner)) return "You can't attack an ally.";
    if (owner && truce(p, owner)) return 'The truce with your former ally is still running.';
    if (owner && game.time < peace) return 'Players can\'t attack each other yet.';
    return null;
  }

  // ---------- orders: each returns a reason if it can't be done ----------
  const orders = {
    industry(p) {
      if (p.industry >= B.industryMax) return 'Your industry is fully developed.';
      if (!pay(p, costs.industry(p))) return 'Not enough money.';
      p.industry++;
    },
    build(p, { type, count }) {
      if (!has(B.units, type) || !whole(count, 1, 100000)) return 'Unknown order.';
      if (!p.tech[type]) return `Research ${B.units[type].name} first.`;
      if (p.manpower < count * B.units[type].manpower) return 'Not enough manpower.';
      if (!pay(p, count * costs.unit(p, type))) return 'Not enough money.';
      p.manpower -= count * B.units[type].manpower;
      p.units[type] += count;
    },
    fortify(p, { at }) {
      if (typeof at !== 'string' || !p.lands.has(at)) return 'That country isn\'t yours.';
      const land = game.land.get(at);
      if (land.fortDone !== null) return 'Already building there.';
      if (land.fort >= B.fortMax) return 'The defences there are as strong as they get.';
      if (!pay(p, costs.fort(at))) return 'Not enough money.';
      land.fortDone = game.time + wait(B.fortSeconds);
    },
    research(p, { key }) {
      if (!has(B.research, key)) return 'Unknown order.';
      const item = B.research[key];
      if (p.research) return 'Your scientists are busy. One project at a time.';
      if (p.tech[key] >= item.max) return 'Already fully researched.';
      if (item.needs && p.tech[item.needs[0]] < item.needs[1]) return `Research ${B.research[item.needs[0]].name} first.`;
      const cost = costs.research(p, key);
      if (!pay(p, cost)) return 'Not enough money.';
      const seconds = costs.researchTime(p, key);
      p.research = { key, seconds, done: game.time + seconds };
    },
    attack(p, { type, to, share }) {
      if (!has(B.units, type) || !MAP.has(to) || ![0.25, 0.5, 0.75, 1].includes(share)) return 'Unknown order.';
      const owner = game.players.get(game.land.get(to).owner), refused = noAttack(p, owner);
      if (refused) return refused;
      const size = Math.floor(p.units[type] * share);
      if (size < 1) return `You have no ${B.units[type].name.toLowerCase()} ready.`;
      const from = launchPoint(p, type, to);
      if (!from) return { army: 'The army needs a border or a narrow strait to cross.', navy: 'Navies need a coast at both ends.', air: 'Too far for your aircraft.' }[type];
      if (owner && tradeWith(p, owner)) endTrade(p, owner);
      const unit = B.units[type];
      const seconds = Math.min(B.maxTravel, Math.max(unit.minSeconds, distance(from, to) / unit.kmPerSecond));
      p.units[type] -= size;
      game.moves.push({ id: game.nextId++, by: p.id, type, level: p.tech[type], size, from, to, start: game.time, end: game.time + seconds });
    },
    missile(p) {
      if (!p.tech.missiles) return 'Research ICBMs first.';
      if (!pay(p, costs.missile(p))) return 'Not enough money.';
      p.missiles++;
      p.missilesMade++;
    },
    launch(p, { to }) { // annexes at once: no travel, and defence levels don't help
      if (typeof to !== 'string' || !MAP.has(to)) return 'Unknown order.';
      const owner = game.players.get(game.land.get(to).owner), refused = noAttack(p, owner);
      if (refused) return refused;
      if (p.missiles < 1) return 'You have no missiles.';
      if (owner && owner.tech.shield) return `${owner.name} is immune to ICBMs.`;
      if (owner && tradeWith(p, owner)) endTrade(p, owner);
      p.missiles--;
      if (!(game.land.get(to).owner < 0)) p.shunnedUntil = game.time + B.shunSeconds; // nobody minds when it hits invaders
      game.fallout.set(to, game.time + B.falloutSeconds);
      events.push({ time: game.time, type: 'icbm', by: p.id, to });
      capture(p, to, owner, 'missile', { from: p.lands.has(p.home) ? p.home : landsOf(p)[0] });
    },
    release(p, { type, spread, severity, stealth, to }) {
      if (!has(B.diseases, type) || !MAP.has(to) || ![spread, severity, stealth].every(v => whole(v, 0, B.maxTrait))) return 'Unknown order.';
      const kind = B.diseases[type], points = spread + severity + stealth;
      if (p.tech.biology < kind.level) return `${kind.name} needs Biology level ${kind.level}.`;
      if (points > B.designPoints(p.tech.biology)) return 'Too many design points.';
      if (game.time < p.labReady) return 'Your lab is still being cleaned.';
      const owner = game.players.get(game.land.get(to).owner);
      if (owner && owner !== p && (allied(p, owner) || truce(p, owner))) return "You can't infect an ally.";
      if (owner && owner !== p && game.time < peace) return 'Players can\'t attack each other yet.';
      if (!pay(p, costs.disease(points))) return 'Not enough money.';
      p.labReady = game.time + wait(B.labSeconds);
      const strain = {
        id: game.nextId, by: p.id, type, name: `${kind.name} ${String.fromCharCode(65 + game.nextId % 26)}-${10 + game.nextId % 90}`,
        traits: { spread, severity, stealth }, spread: kind.spread, harm: B.harm(severity) * kind.harm, where: new Map(), done: new Set(), noticed: false, traced: false,
      };
      game.nextId++;
      game.strains.push(strain);
      infect(to, strain, 0.03);
      if (!strain.where.size) return void (game.strains.pop(), news('blocked', { by: p.id, to }));
    },
    medicine(p, { type }) {
      if (!has(B.diseases, type)) return 'Unknown order.';
      if (!p.tech.medicine) return 'Research Medicine first.';
      if (!pay(p, costs.medicine(p))) return 'Not enough money.';
      p.medicines[type] = game.time + B.medicineSeconds;
    },
    share(p, { type, to }) {
      const q = game.players.get(to);
      if (!q || q === p || !allied(p, q)) return 'You can only share medicine with allies.';
      if (!has(B.diseases, type) || !protectedFrom(p, type)) return "You don't have that medicine right now.";
      q.medicines[type] = Math.max(q.medicines[type] ?? 0, p.medicines[type]);
      news('shared', { by: p.id, with: q.id, type });
    },
    offer(p, { kind, to }) {
      const q = game.players.get(to);
      if (!q || q === p || q.out || !['trade', 'alliance'].includes(kind)) return 'Unknown order.';
      const problem = dealProblem(p, q, kind);
      if (problem) return problem;
      if (game.offers.some(o => o.kind === kind && o.from === q.id && o.to === p.id)) return orders.accept(p, { kind, from: q.id });
      if (game.offers.some(o => o.kind === kind && o.from === p.id && o.to === q.id)) return 'You already asked. Waiting for an answer.';
      game.offers.push({ kind, from: p.id, to: q.id, until: game.time + 90 });
    },
    accept(p, { kind, from }) {
      const offer = game.offers.find(o => o.kind === kind && o.from === from && o.to === p.id), q = game.players.get(from);
      if (!offer) return 'That offer has expired.';
      const problem = dealProblem(q, p, kind);
      if (problem) return problem;
      game.offers = game.offers.filter(o => o !== offer);
      if (kind === 'trade') game.trades.push([p.id, q.id]);
      else {
        const group = p.group ?? q.group ?? game.nextId++;
        p.group = q.group = group;
      }
      news(kind === 'trade' ? 'trade' : 'alliance', { by: q.id, with: p.id });
      checkLastStanding();
    },
    decline(p, { kind, from }) { game.offers = game.offers.filter(o => !(o.kind === kind && o.from === from && o.to === p.id)); },
    end(p, { kind, with: id }) {
      const q = game.players.get(id);
      if (kind === 'trade' && q && tradeWith(p, q)) endTrade(p, q);
      else if (kind === 'alliance' && p.group !== null) {
        for (const ally of alive()) if (ally !== p && ally.group === p.group) game.truces.push({ ids: [p.id, ally.id], until: game.time + B.truceSeconds });
        p.group = null;
        p.noDealsUntil = game.time + B.breakSeconds;
        tidyGroups();
        news('left', { by: p.id });
      }
    },
  };
  function dealProblem(p, q, kind) {
    if (p.noDealsUntil > game.time) return `${p.name} recently broke a deal and has to wait.`;
    if (q.noDealsUntil > game.time) return `${q.name} recently broke a deal and has to wait.`;
    if (kind === 'trade') {
      if (tradeWith(p, q)) return 'You already trade with them.';
      if (tradesFull(p) || tradesFull(q)) return `A nation can have ${B.maxTrades} trade deals.`;
      return;
    }
    if (allied(p, q)) return 'You are already allies.';
    if (p.group !== null && q.group !== null) return 'They already belong to another alliance.';
    const group = p.group ?? q.group, size = group === null ? 1 : alive().filter(x => x.group === group).length;
    if (size + 1 > maxAlliance()) return maxAlliance() < 2 ? 'Alliances need at least 4 players in the match.' : `An alliance can have ${maxAlliance()} nations here.`;
  }
  function order(id, msg) {
    const p = game.players.get(id);
    if (!p || p.out || game.over || !has(orders, msg.do)) return 'You can\'t do that now.';
    const problem = orders[msg.do](p, msg) || null;
    if (dev) supply(p);
    return problem;
  }

  // ---------- the course of the match, for the graph at the end ----------
  const MOST_SAMPLES = 240;
  const samples = [], events = []; // {time, of: Map(player id -> [score, income, countries])}, {time, type, by, to}
  let every = 10, nextSample = 0;
  function sample() {
    const now = { time: game.time, of: new Map(alive().map(p => [p.id, [score(p), Math.round(p.income * 1000), p.lands.size]])) };
    if (samples.length && samples.at(-1).time === game.time) samples.pop();
    samples.push(now);
    if (samples.length >= MOST_SAMPLES) { // a dev match can run for hours: keep every second one
      for (let i = samples.length - 2; i > 0; i -= 2) samples.splice(i, 1);
      every *= 2;
    }
    nextSample = game.time + every;
  }
  // Income is in thousands of dollars per match second. from: the number of the player's first sample.
  function history() {
    const players = [...game.players.values()].map(p => {
      const from = samples.findIndex(s => s.of.has(p.id)), own = samples.filter(s => s.of.has(p.id)).map(s => s.of.get(p.id));
      return { id: p.id, name: p.name, out: p.out, from, score: own.map(v => v[0]), income: own.map(v => v[1]), lands: own.map(v => v[2]) };
    });
    return { times: samples.map(s => +s.time.toFixed(1)), players, events };
  }

  // ---------- time ----------
  // Ends the match and lets the numbers decide. Allies are judged together, by their average.
  function end() {
    const teams = new Map();
    for (const p of alive()) { const key = p.group === null ? `p${p.id}` : `g${p.group}`; teams.set(key, [...(teams.get(key) || []), p]); }
    const average = team => team.reduce((sum, p) => sum + score(p), 0) / team.length;
    finish([...teams.values()].sort((a, b) => average(b) - average(a))[0] || []);
  }
  function step(dt) {
    if (game.over) return;
    if (!samples.length) sample();
    game.time += dt;
    for (const p of alive()) {
      if (dev) supply(p);
      if (game.time < B.matchSeconds) p.growth += B.homeGrowth(WEALTH.get(p.home)) * trait(p, 'growth') * (p.shunnedUntil > game.time ? B.shunGrowth : 1) * dt;
      p.income = incomeOf(p).total;
      p.money = Math.max(0, p.money + p.income * dt);
      let rate = B.manpowerRate;
      for (const id of p.lands) if (id !== p.home) rate += B.manpowerLand(SIZE.get(id));
      if (p.manpower < manpowerCap(p)) p.manpower = Math.min(manpowerCap(p), p.manpower + rate * trait(p, 'manpower') * (1 + 0.25 * p.tech.recruiting) * dt);
      if (p.research && game.time >= p.research.done) {
        const { key } = p.research;
        p.tech[key]++;
        p.research = null;
        news('researched', { by: p.id, key, level: p.tech[key] });
        if (key === 'missiles') { p.missiles++; p.missilesMade++; }
        if (key === 'missiles' || key === 'shield') news('armed', { by: p.id, key }); // everyone hears about these
      }
    }
    for (const [id, land] of game.land) {
      if (land.fortDone !== null && game.time >= land.fortDone) { land.fort++; land.fortDone = null; }
      const full = fullGuard(id) * (0.4 + 0.6 * health(id)); // illness thins out the defenders too
      const change = fullGuard(id) * B.guardRecovery * dt;
      land.guard = land.guard < full ? Math.min(full, land.guard + change) : Math.max(full, land.guard - change);
    }
    const due = game.moves.filter(m => m.end <= game.time);
    if (due.length) {
      game.moves = game.moves.filter(m => m.end > game.time);
      due.sort((a, b) => a.end - b.end).forEach(arrive);
    }
    for (const [id, until] of game.fallout) if (until <= game.time) game.fallout.delete(id);
    stepInvasion();
    if (game.over) return;
    stepDiseases(dt);
    game.offers = game.offers.filter(o => o.until > game.time);
    if (!dev && !game.over && game.time >= B.matchSeconds) end();
    if (!game.over && game.time >= nextSample) sample();
  }

  // ---------- what each player may know ----------
  const rough = n => { if (n < 10) return n > 0 ? 10 : 0; const unit = 10 ** Math.floor(Math.log10(n)) / 2; return Math.round(n / unit) * unit; };
  const forces = p => p.units.army + p.units.navy + p.units.air;
  function publicView() {
    const outbreaks = {};
    for (const [id, land] of game.land) {
      let level = 0, type = null; // the worst disease that has been noticed
      for (const [strain, l] of land.sick) if (strain.noticed && l > level) { level = l; type = strain.type; }
      if (level > 0.03) outbreaks[id] = [+level.toFixed(2), type];
    }
    return {
      time: game.time,
      price: price(),
      players: [...game.players.values()].map(p => ({
        id: p.id, name: p.name, home: p.home, out: p.out, lands: p.lands.size, score: score(p), group: p.group, forces: rough(forces(p)), icbm: p.tech.missiles > 0, immune: p.tech.shield > 0, shunned: p.shunnedUntil > game.time,
      })),
      moves: game.moves.map(({ id, by, type, level, size, from, to, start, end }) => ({ id, by, type, level, size: rough(size), from, to, start, end })),
      invasion: game.invasion && Object.entries(game.invasion.kinds).map(([kind, k]) => ({ kind, state: k.state, landsAt: k.landsAt, wave: k.wave, lands: holdings(kind).length })),
      trades: game.trades, outbreaks, fallout: Object.fromEntries(game.fallout),
    };
  }
  const landView = () => Object.fromEntries([...game.land].filter(([, l]) => l.owner !== null).map(([id, l]) => [id, l.owner]));
  function privateView(id) {
    const p = game.players.get(id);
    if (!p) return null;
    const income = incomeOf(p), illness = {};
    for (const land of p.lands) for (const [strain, level] of game.land.get(land).sick) if (strain.noticed || strain.by === p.id) (illness[strain.type] ||= []).push([land, +level.toFixed(2)]);
    const plagues = game.strains.filter(s => s.by !== p.id && s.noticed) // other players' diseases in your countries
      .map(s => ({ id: s.id, name: s.name, type: s.type, by: s.traced ? s.by : null, lands: [...s.where.keys()].filter(l => p.lands.has(l)) })).filter(s => s.lands.length);
    return {
      money: p.money, income, manpower: p.manpower, manpowerCap: manpowerCap(p), units: p.units, tech: p.tech, industry: p.industry,
      research: p.research && { ...p.research }, missiles: p.missiles, shunnedUntil: p.shunnedUntil, labReady: p.labReady, medicines: p.medicines, illness, plagues, noDealsUntil: p.noDealsUntil,
      forts: Object.fromEntries([...p.lands].map(l => { const { fort, fortDone } = game.land.get(l); return [l, { level: fort, done: fortDone, cost: fort < B.fortMax ? costs.fort(l) : null }]; })),
      costs: {
        industry: p.industry < B.industryMax ? costs.industry(p) : null, medicine: costs.medicine(p), missile: costs.missile(p),
        unit: Object.fromEntries(Object.keys(B.units).map(t => [t, costs.unit(p, t)])),
        research: Object.fromEntries(Object.keys(B.research).map(k => [k, [costs.research(p, k), costs.researchTime(p, k)]])),
      },
      offers: game.offers.filter(o => o.to === p.id || o.from === p.id),
      allies: alive().filter(q => q !== p && allied(p, q)).map(q => ({ id: q.id, units: q.units, money: q.money })),
      strains: game.strains.filter(s => s.by === p.id).map(s => ({ name: s.name, type: s.type, countries: s.where.size, noticed: s.noticed, traced: s.traced })),
    };
  }
  // What a player sees when looking at one country. Rivals' defences are only a rough figure.
  function lookAt(id, target) {
    const p = game.players.get(id), land = game.land.get(target);
    if (!p || !land) return null;
    const owner = game.players.get(land.owner), guard = defenders(target, true).total, landGuard = defenders(target, false).total;
    const exact = !owner || allied(p, owner), show = n => (exact ? Math.ceil(n) : rough(n));
    return {
      id: target, guard: show(landGuard), seaGuard: show(guard), defence: land.fort, exact, health: exact ? +health(target).toFixed(2) : null, income: B.landIncome(WEALTH.get(target)),
      reach: Object.fromEntries(Object.keys(B.units).map(t => [t, !!launchPoint(p, t, target)])),
      power: Object.fromEntries(Object.keys(B.units).map(t => [t, strength(p, t)])),
    };
  }

  return { state: game, addPlayer, order, step, end, history, publicView, privateView, landView, lookAt, score, checkLastStanding, landsOf, invadeNow };
}

module.exports = { createGame, COUNTRIES, MAP, distance };
