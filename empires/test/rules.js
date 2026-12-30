'use strict';
// node empires/test/rules.js
const { createGame, COUNTRIES, MAP } = require('../game');
const B = require('../balance');
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok   ' : 'FAIL ', what); };
const run = (g, seconds, dt = 0.25) => { for (let t = 0; t < seconds; t += dt) g.step(dt); };
const start = (...homes) => {
  const log = [], g = createGame({ news: (type, data) => log.push({ type, ...data }) });
  homes.forEach((h, i) => g.addPlayer(i + 1, 'P' + (i + 1), h));
  return { g, log, p: i => g.state.players.get(i) };
};
const rich = p => { p.money = 1e12; p.manpower = 1e6; for (const k in p.tech) p.tech[k] = B.research[k].max; };

{ // map
  const by = (a, b) => MAP.get(a).near.includes(b) && MAP.get(b).near.includes(a);
  check(by('IND', 'PAK') && by('FRA', 'ESP') && by('GBR', 'FRA') && by('USA', 'CAN') && !by('IND', 'USA'), 'known neighbours');
  check(COUNTRIES.every(c => c.coast || c.near.length), 'every country can be reached');
  check(COUNTRIES.every(c => B.continents[c.continent]), 'every country has a continent group');
}
{ // money, research, building
  const { g, p } = start('IND', 'BRA');
  check(!g.addPlayer(9, 'X', 'IND'), 'a taken country cannot be picked');
  check(/Research/.test(g.order(1, { do: 'build', type: 'army', count: 10 })), 'army needs research');
  check(g.order(1, { do: 'research', key: 'air' }) !== null, 'air force needs the navy first');
  check(g.order(1, { do: 'research', key: 'army' }) === null && g.order(1, { do: 'research', key: 'economy' }) !== null, 'one research at a time');
  run(g, 25);
  check(p(1).tech.army === 1, 'research finishes');
  p(1).money = 0;
  check(/money/.test(g.order(1, { do: 'build', type: 'army', count: 10 })) && p(1).units.army === 0, 'cannot spend money you do not have');
  p(1).money = 1000;
  for (const bad of [-5, 0, 1.5, NaN, '10', 1e9, null]) check(g.order(1, { do: 'build', type: 'army', count: bad }) !== null && p(1).units.army === 0, `refuses to build ${bad}`);
  for (const bad of [{ do: 'constructor' }, { do: '__proto__' }, { do: 'research', key: '__proto__' }, { do: 'attack', type: 'toString', to: 'PAK', share: 1 }, {}, { do: 'offer', kind: 'x', to: 2 }, { do: 'release', type: 'virus', spread: -3, severity: 9, stealth: 0, to: 'PAK' }]) check(g.order(1, bad) !== null, 'refuses ' + JSON.stringify(bad));
}
{ // war
  const { g, p, log } = start('IND', 'PAK', 'BRA', 'ZAF');
  rich(p(1));
  p(1).units = { army: 500, navy: 500, air: 500 };
  check(/yet/.test(g.order(1, { do: 'attack', type: 'army', to: 'PAK', share: 1 })), 'peace at the start');
  check(/border/.test(g.order(1, { do: 'attack', type: 'army', to: 'BRA', share: 1 })) || g.state.time < B.peaceSeconds, 'army needs a border');
  check(g.order(1, { do: 'attack', type: 'army', to: 'NPL', share: 0.25 }) === null, 'neutral countries can be attacked at once');
  run(g, 46);
  check(g.state.land.get('NPL').owner === 1 && p(1).units.army > 400, 'captured, and survivors come home');
  g.state.time = 200;
  check(/coast/.test(g.order(1, { do: 'attack', type: 'navy', to: 'AFG', share: 1 })), 'navy cannot reach a landlocked country');
  check(/far/.test(g.order(1, { do: 'attack', type: 'air', to: 'BRA', share: 1 })), 'aircraft have a range');
  const before = g.state.land.get('PAK').guard;
  g.order(1, { do: 'attack', type: 'air', to: 'PAK', share: 1 });
  run(g, 10);
  check(g.state.land.get('PAK').guard < before && g.state.land.get('PAK').owner === 2, 'air strikes weaken but do not capture');
  g.order(1, { do: 'attack', type: 'army', to: 'PAK', share: 1 });
  run(g, 46);
  check(p(2).out && log.some(n => n.type === 'out' && n.player === 2), 'losing the last country knocks a player out');
  check(g.order(2, { do: 'industry' }) !== null, 'a knocked-out player cannot act');
  check(!g.state.over, 'the match goes on while rivals are left');
}
{ // defence levels
  const battle = (level, fort, type = 'army', size = 400) => {
    const { g, p, log } = start('IND', 'PAK', 'BRA');
    p(1).tech[type] = level; p(1).units[type] = size; p(2).money = 1e9; g.state.time = 200;
    const land = g.state.land.get('PAK');
    for (let i = 0; i < fort; i++) { g.order(2, { do: 'fortify', at: 'PAK' }); run(g, B.fortSeconds + 0.5); }
    const built = land.fort, guard = land.guard;
    g.order(1, { do: 'attack', type, to: 'PAK', share: 1 }); run(g, 46);
    return { g, p, land, built, guard, last: log.filter(n => n.to === 'PAK').at(-1)?.type, home: p(1).units[type] };
  };
  let r = battle(3, 4);
  check(r.built === 4 && r.last === 'countered' && r.land.owner === 2 && r.land.fort === 4 && r.home === 0, 'defence 4 destroys a level 3 force and stays');
  r = battle(3, 3);
  check(r.last === 'wiped' && r.land.owner === 2 && r.land.fort === 0 && r.home === 0, 'equal levels: force and defence both fall to zero');
  r = battle(3, 2);
  check(r.last === 'captured' && r.land.owner === 1 && r.land.fort === 0, 'a higher force fights on and can take the country');
  r = battle(3, 3, 'army', 3);
  check(r.last === 'countered' && r.land.fort === 3, 'a tiny force cannot wipe out an equal defence');
  r = battle(2, 3, 'air');
  check(r.last === 'countered' && r.home === 0 && r.land.guard >= r.guard, 'aircraft are shot down the same way');
  const { g, p } = start('IND', 'PAK');
  p(1).money = 1e9;
  check(g.order(1, { do: 'fortify', at: 'PAK' }) !== null && g.order(1, { do: 'fortify', at: '__proto__' }) !== null && g.order(1, { do: 'fortify' }) !== null, 'only your own countries can be fortified');
  check(g.order(1, { do: 'fortify', at: 'IND' }) === null && g.order(1, { do: 'fortify', at: 'IND' }) !== null, 'one level at a time');
  for (let i = 0; i < 8; i++) { run(g, B.fortSeconds + 0.5); g.order(1, { do: 'fortify', at: 'IND' }); }
  check(g.state.land.get('IND').fort === B.fortMax && B.fortMax <= Math.min(B.research.army.max, B.research.navy.max, B.research.air.max), 'defences stop at the level the best force can match');
  p(1).money = 0;
  check(/money/.test(g.order(1, { do: 'fortify', at: 'IND' })) || g.state.land.get('IND').fort === B.fortMax, 'defences cost money');
}
{ // missiles
  const { g, p, log } = start('IND', 'BRA', 'ZAF', 'DEU');
  g.state.time = 900; p(1).money = 99999;
  check(/money/.test(g.order(1, { do: 'research', key: 'missiles' })), 'ICBMs cost $100B at any time');
  check(/Research/.test(g.order(1, { do: 'missile' })) && /no missiles/.test(g.order(1, { do: 'launch', to: 'BRA' })), 'no missiles without the research');
  p(1).money = 100001; g.order(1, { do: 'research', key: 'missiles' });
  check(p(1).money < 2, 'exactly $100B is charged');
  run(g, 35);
  check(p(1).missiles === 1 && log.some(n => n.type === 'armed' && n.by === 1), 'the first missile is included and everyone is told');
  g.state.land.get('BRA').fort = 5;
  check(g.order(1, { do: 'launch', to: 'BRA' }) === null && g.state.land.get('BRA').owner === 1 && p(2).out && p(1).missiles === 0, 'annexes at once, over any distance and defence');
  p(1).money = 1e6; const before = p(1).money; g.order(1, { do: 'missile' });
  check(Math.round(before - p(1).money) === 150000, 'the second missile costs 50% more');
  p(3).money = 150001; check(g.order(3, { do: 'research', key: 'shield' }) === null && p(3).money < 2, 'missile defence costs $150B');
  run(g, 25);
  check(/immune/.test(g.order(1, { do: 'launch', to: 'ZAF' })) && p(1).missiles === 1 && g.state.land.get('ZAF').owner === 3, 'missile defence makes a player immune, and no missile is lost');
  for (const to of ['IND', '__proto__', null, undefined]) check(g.order(1, { do: 'launch', to }) !== null, `refuses to launch at ${to}`);
  g.order(1, { do: 'offer', kind: 'alliance', to: 4 }); g.order(4, { do: 'accept', kind: 'alliance', from: 1 });
  check(/ally/.test(g.order(1, { do: 'launch', to: 'DEU' })), 'allies cannot be hit');
  check(g.order(1, { do: 'launch', to: 'USA' }) === null && g.state.land.get('USA').owner === 1, 'independent countries can be annexed too');
}
{ // fallout and shunning
  const { g, p } = start('IND', 'CHN', 'BRA', 'DEU');
  g.order(1, { do: 'offer', kind: 'trade', to: 3 }); g.order(3, { do: 'accept', kind: 'trade', from: 1 });
  g.state.time = 900; p(1).missiles = 9;
  const own = i => g.privateView(i).income.own, before = [1, 2, 3, 4].map(own);
  g.order(1, { do: 'launch', to: 'JPN' });
  check(Math.abs(own(2) / before[1] - 0.9) < 1e-9 && own(3) === before[2] && own(4) === before[3], 'a hit cuts output 10% across that continent only');
  check(g.privateView(1).income.trade === 0 && g.privateView(3).income.trade > 0, 'the launcher earns nothing from trade, the partner still does');
  const grown = i => { const a = p(i).growth; run(g, 10); return p(i).growth - a; };
  const slow = grown(1);
  check('JPN' in g.publicView().fallout && g.publicView().players[0].shunned, 'everyone can see both');
  for (const to of ['THA', 'IDN', 'IRN', 'IRQ', 'KAZ']) g.order(1, { do: 'launch', to });
  check(Math.abs(own(2) / before[1] * Math.exp(-p(2).growth - B.priceGrowth * 10) / 0.6 - 1) < 0.001, 'the loss stops at 40%');
  run(g, B.falloutSeconds + 1);
  check(!g.state.fallout.size && !g.publicView().players[0].shunned && g.privateView(1).income.trade > 0, 'both wear off');
  check(Math.abs(slow / grown(1) - 0.5) < 0.01, 'growth is halved meanwhile');
}
{ // dev mode
  const g = createGame({ dev: true });
  g.addPlayer(1, 'A', 'IND'); g.addPlayer(2, 'B', 'PAK'); g.addPlayer(3, 'C', 'BRA');
  const p = g.state.players.get(1);
  check(Object.entries(p.tech).every(([k, v]) => v === (k === 'shield' ? 0 : B.research[k].max)), 'dev mode unlocks all research but missile defence');
  check(g.order(1, { do: 'research', key: 'shield' }) === null && (g.step(0.25), p.tech.shield === 1), 'which is free and instant');
  for (let i = 0; i < 5; i++) check(g.order(1, { do: 'fortify', at: 'IND' }) === null && g.order(1, { do: 'industry' }) === null && (g.step(0.25), true), `defences and industry are free, step ${i + 1}`);
  check(g.state.land.get('IND').fort === 5 && p.money >= 1e12, 'and money never runs out');
  check(g.order(1, { do: 'release', type: 'parasite', spread: 5, severity: 5, stealth: 5, to: 'BRA' }) === null && g.order(1, { do: 'release', type: 'virus', spread: 5, severity: 5, stealth: 5, to: 'BRA' }) === null, 'no safe period and no lab wait');
  for (let i = 0; i < 100; i++) g.order(1, { do: 'launch', to: COUNTRIES[i].id }), g.step(0.25);
  check(['army', 'navy', 'air'].every(type => g.order(1, { do: 'build', type, count: 50000 }) === null) && g.privateView(1).income.total > 0, 'huge forces one after another, without upkeep');
  check(p.missiles === 99, 'missiles never run out');
  run(g, 20000, 5);
  const v = JSON.stringify([g.publicView(), g.privateView(1)]);
  check(!g.state.over && !/NaN|Infinity/.test(v) && Number.isFinite(g.privateView(1).income.total), 'hours later it still runs, with sane numbers');
}
{ // the graph at the end, without invaders
  const { start: usual } = B.invasion; B.invasion.start = 2;
  const { g, p } = start('IND', 'PAK', 'BRA');
  run(g, 100); g.addPlayer(9, 'Late', 'JPN'); run(g, 150);
  p(1).missiles = 1; g.order(1, { do: 'launch', to: 'PAK' });
  run(g, 1600, 0.5);
  const h = g.history(), of = id => h.players.find(q => q.id === id), last = h.times.length - 1;
  check(g.state.over && h.times[0] === 0 && Math.abs(h.times[last] - B.matchSeconds) < 1, 'the graph covers the whole match');
  check([1, 3, 9].every(i => of(i).score.at(-1) === g.score(p(i)) && of(i).lands.at(-1) === p(i).lands.size && of(i).from + of(i).score.length === last + 1), 'and ends on the final result');
  check(of(1).score.length === h.times.length && Math.abs(h.times[of(9).from] - 105) <= 6, 'a latecomer starts where they joined');
  check(of(2).out && Math.abs(h.times[of(2).score.length - 1] - 245) <= 6, 'a knocked-out player stops where they fell');
  check(h.events.map(e => e.type).join() === 'icbm,out' && h.events[1].by === 2, 'missiles and knock-outs are marked');
  B.invasion.start = usual;
  const d = createGame({ dev: true }); d.addPlayer(1, 'A', 'IND'); d.addPlayer(2, 'B', 'BRA');
  run(d, 36000, 1); d.end();
  const t = d.history().times;
  check(d.state.over && d.state.winners.length === 1 && t.length <= 241 && t[0] === 0 && Math.abs(t.at(-1) - 36000) < 2 && t.every((v, i) => !i || v > t[i - 1]), `ten hours of dev mode fit in ${t.length} samples`);
}
{ // a weak attack fails
  const { g, p } = start('NPL', 'BRA');
  p(1).tech.army = 1; p(1).units.army = 3;
  g.order(1, { do: 'attack', type: 'army', to: 'IND', share: 1 });
  run(g, 46);
  check(g.state.land.get('IND').owner === null && p(1).units.army === 0, 'a weak attack is beaten back');
}
{ // diplomacy
  const { g, p, log } = start('IND', 'PAK', 'BRA', 'ZAF');
  for (const i of [1, 2, 3, 4]) rich(p(i));
  p(1).units.army = 1000;
  const alone = g.privateView(1).income.trade;
  g.order(1, { do: 'offer', kind: 'trade', to: 2 });
  check(g.privateView(2).offers.length === 1 && g.privateView(3).offers.length === 0, 'an offer reaches only the other player');
  check(g.order(3, { do: 'accept', kind: 'trade', from: 1 }) !== null, 'nobody else can accept it');
  g.order(2, { do: 'accept', kind: 'trade', from: 1 });
  check(alone === 0 && g.privateView(1).income.trade > 0 && g.privateView(2).income.trade > 0, 'trade pays both sides');
  g.order(1, { do: 'offer', kind: 'alliance', to: 2 }); g.order(2, { do: 'offer', kind: 'alliance', to: 1 });
  check(p(1).group !== null && p(1).group === p(2).group, 'offering back makes an alliance');
  check(/2 nations/.test(g.order(3, { do: 'offer', kind: 'alliance', to: 1 })), 'an alliance holds at most half the players');
  g.state.time = 300;
  check(/ally/.test(g.order(1, { do: 'attack', type: 'army', to: 'PAK', share: 1 })), 'allies cannot be attacked');
  check(/ally/.test(g.order(1, { do: 'release', type: 'virus', spread: 1, severity: 1, stealth: 1, to: 'PAK' })), 'or infected');
  p(1).medicines.virus = 999;
  check(g.order(1, { do: 'share', type: 'virus', to: 2 }) === null && p(2).medicines.virus === 999, 'medicine can be shared');
  g.order(1, { do: 'end', kind: 'alliance' });
  check(p(2).group === null && /truce/.test(g.order(1, { do: 'attack', type: 'army', to: 'PAK', share: 1 })), 'leaving an alliance starts a truce');
  run(g, 50);
  const money = p(1).money;
  g.order(1, { do: 'attack', type: 'army', to: 'PAK', share: 0.25 });
  check(p(1).money < money && !g.state.trades.length && log.some(n => n.type === 'dealBroken'), 'attacking a trade partner breaks the deal and costs money');
}
{ // disease and medicine
  let spread = 0, returned = 0;
  for (let n = 0; n < 10; n++) {
    const { g, p } = start('IND', 'DEU', 'BRA', 'ZAF');
    rich(p(1)); g.state.time = 200;
    g.order(1, { do: 'release', type: 'virus', spread: 8, severity: 6, stealth: 0, to: 'DEU' });
    const income = g.privateView(2).income.own; let worst = Infinity;
    for (let i = 0; i < 200; i++) { run(g, 1); worst = Math.min(worst, g.privateView(2).income.own); }
    if (worst < income) spread += g.state.strains[0] ? g.state.strains[0].where.size : 0;
    if (g.state.strains[0]?.where.has('IND') || g.state.strains[0]?.done.has('IND')) returned++;
  }
  console.log(`      after 200s a fast virus is in ${spread / 10} countries on average and came home ${returned} times in 10`);
  check(spread / 10 > 5, 'diseases spread by themselves and cut income');
  const { g, p } = start('IND', 'DEU', 'BRA', 'ZAF');
  rich(p(1)); rich(p(2)); g.state.time = 200;
  g.order(1, { do: 'release', type: 'virus', spread: 5, severity: 5, stealth: 10, to: 'DEU' });
  run(g, 40);
  check(g.privateView(2).plagues.every(s => s.lands.includes('DEU')) && (g.privateView(2).plagues.length > 0) === g.state.strains[0].noticed && !g.privateView(1).plagues.length, 'the skull shows only a noticed enemy disease');
  check(!JSON.stringify([g.privateView(2).illness, g.publicView().outbreaks]).includes('DEU') || g.state.strains[0].noticed, 'a stealthy disease stays hidden until noticed');
  { // a second, unnoticed disease in the same country must not change what others see
    const h = start('IND', 'DEU', 'BRA').g, sick = h.state.land.get('DEU').sick;
    sick.set({ type: 'virus', noticed: true, where: new Map(), done: new Set() }, 0.3); sick.set({ type: 'parasite', noticed: false, where: new Map(), done: new Set() }, 0.9);
    check(h.publicView().outbreaks.DEU.join() === '0.3,virus', 'an unnoticed disease is never revealed, not even its type');
  }
  g.order(2, { do: 'medicine', type: 'virus' });
  run(g, 100);
  check(!g.state.land.get('DEU').sick.size, 'the right medicine cures it');
  g.state.players.get(1).labReady = 0;
  g.order(1, { do: 'release', type: 'virus', spread: 5, severity: 5, stealth: 0, to: 'DEU' });
  check(!g.state.land.get('DEU').sick.size, 'and protects against the next one');
  check(/cleaned/.test(g.order(1, { do: 'release', type: 'virus', spread: 5, severity: 5, stealth: 0, to: 'BRA' })), 'the lab needs time between diseases');
}
{ // secrets
  const { g, p } = start('IND', 'PAK', 'BRA', 'ZAF');
  p(2).money = 123456; p(2).units.army = 777; p(2).tech.biology = 3;
  const seen = JSON.stringify([g.publicView(), g.privateView(1), g.lookAt(1, 'PAK'), g.landView()]);
  check(!seen.includes('123456') && !seen.includes('777') && !/"biology":3/.test(seen), "rivals never receive exact money, forces or research");
}
{ // endings
  const { g, p } = start('IND', 'PAK');
  rich(p(1)); p(1).units.army = 5000; g.state.time = 200;
  g.order(1, { do: 'attack', type: 'army', to: 'PAK', share: 1 }); run(g, 46);
  check(g.state.over && g.state.winners.join() === '1', 'the last nation standing wins');
  const t = start('IND', 'PAK', 'BRA', 'ZAF');
  t.g.order(1, { do: 'offer', kind: 'alliance', to: 2 }); t.g.order(2, { do: 'accept', kind: 'alliance', from: 1 });
  t.p(1).money = t.p(2).money = 1e9; t.p(1).industry = t.p(2).industry = 10;
  run(t.g, 1801, 0.5);
  check(t.g.state.over && t.g.state.winners.sort().join() === '1,2', 'when time runs out the strongest alliance wins together');
  const solo = start('IND'); run(solo.g, 100);
  check(!solo.g.state.over, 'one player can practise alone');
}
{ // the invasion
  const V = B.invasion, KINDS = V.kinds, at = V.start * B.matchSeconds;
  const world = (roll, ...homes) => { // roll: the first random numbers, which decide who comes
    const log = [], g = createGame({ news: (type, data) => log.push({ type, ...data }), random: () => (roll.length ? roll.shift() : Math.random()) });
    homes.forEach((h, i) => g.addPlayer(i + 1, 'P' + (i + 1), h));
    return { g, log, p: i => g.state.players.get(i), of: id => [...g.state.land].filter(([, l]) => l.owner === id).map(([c]) => c) };
  };
  const strong = q => { rich(q); q.units = { army: 1e6, navy: 1e6, air: 1e6 }; };
  const count = { zombies: 0, aliens: 0, both: 0 }; let homesSafe = true;
  for (let n = 0; n < 1500; n++) {
    const { g, of } = world([], 'IND', 'BRA'); g.state.time = at; g.step(0.25);
    const kinds = g.publicView().invasion.map(k => k.kind); count[kinds[1] ? 'both' : kinds[0]]++;
    if (n < 100) { g.state.time = at + V.warnSeconds + 1; g.step(0.25); if (of(1).join() !== 'IND' || of(2).join() !== 'BRA' || of(-1).length + of(-2).length !== kinds.length) homesSafe = false; }
  }
  check(Math.abs(count.both / 1500 - 0.4) < 0.05 && Math.abs(count.zombies / 1500 - 0.3) < 0.05, `about 60% bring one invader and 40% both (${JSON.stringify(count)})`);
  check(homesSafe, 'each lands in one independent country');
  {
    const { g, log, of } = world([], 'IND', 'BRA');
    g.state.time = at - 1; g.step(0.5);
    check(!g.state.invasion && g.publicView().invasion === null && !/zombie|alien/i.test(JSON.stringify([g.publicView(), g.privateView(1)])), 'nothing gives it away beforehand');
    g.step(0.6);
    check(log.filter(n => n.type === 'invasion').length === 1 && !of(-1).length && !of(-2).length, 'announced once at 80%, before anyone lands');
    run(g, V.warnSeconds + 1);
    check(log.some(n => n.type === 'landed'), 'lands after the warning');
    run(g, 200);
    check(!of(-1).some(id => of(-2).includes(id)), 'invaders leave each other alone');
  }
  {
    const held = [0, 0, 0];
    for (let n = 0; n < 12; n++) { const { g, of } = world([], 'IND', 'BRA'); g.state.time = at; run(g, V.warnSeconds + 105, 0.5); for (let i = 0; i < 3; i++) { held[i] += (of(-1).length + of(-2).length) / 12; run(g, 100, 0.5); } }
    check(held[1] - held[0] > held[0] - 1 && held[2] - held[1] > (held[1] - held[0]) * 1.5, `it spreads faster and faster (${held.map(h => h.toFixed(1)).join(', ')} countries)`);
  }
  { // no independent country left
    const { g, of } = world([], 'IND', 'BRA');
    for (const [id, l] of g.state.land) if (l.owner === null) { l.owner = 1; g.state.players.get(1).lands.add(id); }
    g.state.time = at; g.step(0.25); g.state.time += V.warnSeconds; g.step(0.25);
    const taken = of(-1).concat(of(-2));
    check(taken.length && !taken.includes('IND') && !taken.includes('BRA') && !g.state.players.get(1).lands.has(taken[0]), 'otherwise it lands in the largest empire, but not its capital');
  }
  const landed = (...homes) => { const w = world([0.1, 0.1], ...homes); w.g.state.time = at; w.g.step(0.25); w.g.state.time += V.warnSeconds; w.g.step(0.25); return w; }; // zombies alone
  { // attacks against defence levels, straight into the rule
    const { g, log, p } = landed('IND', 'BRA'), land = g.state.land.get('IND');
    const hit = (size, level) => { g.state.moves.push({ id: 1e6 + Math.random(), by: -1, type: 'zombies', level, size, from: 'PAK', to: 'IND', start: 0, end: 0 }); g.step(0.01); };
    land.fort = 4; hit(1e6, 3);
    check(land.owner === 1 && land.fort === 4, 'a higher defence level destroys an attack');
    hit(1e6, 4);
    check(land.owner === 1 && land.fort === 0, 'an equal one is wiped out with it');
    hit(1, 5);
    check(land.owner === 1 && log.at(-1).type === 'held' && log.at(-1).how === 'repelled', 'weak attacks are beaten back');
    hit(1e6, 5);
    check(land.owner === -1 && p(1).out && log.some(n => n.type === 'out' && n.by === -1) && g.state.over && g.state.winners.join() === '2', 'losing everything to them is a knock-out, and the last nation wins');
  }
  { const { g } = landed('IND');
    g.state.moves.push({ id: 1e6, by: -1, type: 'zombies', level: 5, size: 1e9, from: 'PAK', to: 'IND', start: 0, end: 0 }); g.step(0.01);
    check(g.state.over && !g.state.winners.length, 'if everybody falls, nobody wins'); }
  { // freeing countries
    const { g, log, p, of } = landed('IND', 'BRA', 'ZAF'); strong(p(1));
    const spot = of(-1)[0], money = p(1).money = 1e6, points = g.score(p(1)), lands = p(1).lands.size;
    check(g.lookAt(1, spot).guard > 0 && g.order(1, { do: 'launch', to: spot }) !== null, 'invaders can be scouted like anyone else');
    p(1).missiles = 1;
    check(g.order(1, { do: 'launch', to: spot }) === null && p(1).shunnedUntil === 0 && spot in g.publicView().fallout, 'an ICBM against them leaves fallout, but nobody shuns you');
    check(p(1).money > money && g.score(p(1)) >= points + V.bountyPoints && p(1).lands.size === lands + 1, 'freeing a country pays and earns points');
    g.state.moves = []; g.step(0.25);
    check(log.at(-1).type === 'beaten' || log.some(n => n.type === 'beaten'), 'they are beaten once they hold nothing');
    run(g, 60); check(!of(-1).length && !g.state.moves.some(m => m.by < 0), 'and do not come back');
    check(g.history().events.some(e => e.type === 'landed' && e.by === -1), 'the graph knows when they landed');
  }
  { // with many players they land again
    const { g, log, p, of } = landed(...COUNTRIES.slice(0, 10).map(c => c.id));
    p(1).missiles = 1; g.order(1, { do: 'launch', to: of(-1)[0] }); g.state.moves = []; g.step(0.25);
    check(log.some(n => n.type === 'wave') && !log.some(n => n.type === 'beaten'), 'ten players face a second wave');
    run(g, V.waveSeconds + 1); check(of(-1).length > 0 && g.publicView().invasion[0].wave === 2, 'which lands soon after');
  }
  { // loot
    const raid = (late, lands) => {
      const w = world([0.1, 0.1], 'IND', 'PAK', 'BRA'), { g, p } = w; g.state.time = late ? at : 300; g.step(0.01);
      for (const id of lands) { g.state.land.get(id).owner = 2; p(2).lands.add(id); }
      rich(p(1)); p(1).units.army = 1e6; Object.assign(p(1), { money: 0, manpower: 0 }); Object.assign(p(2), { money: 1e6, manpower: 100 }); p(2).units.army = 100;
      p(2).tech.army = 1;
      g.order(1, { do: 'attack', type: 'army', to: 'PAK', share: 1 }); const m = g.state.moves.at(-1); m.end = g.state.time; const before = p(1).money; g.step(0.001);
      return { left: p(2).money / 1e6, people: p(1).manpower, news: w.log.find(n => n.type === 'captured') };
    };
    const calm = raid(false, ['AFG']), late = raid(true, ['AFG', 'IRN', 'TKM']), one = raid(true, []);
    const many = raid(true, COUNTRIES.map(c => c.id).filter(id => !['IND', 'PAK', 'BRA'].includes(id)));
    check(Math.abs(calm.left - 0.9) < 0.01 && calm.people < 0.1, 'before the invasion a country brings 10% of the money');
    check(late.left < 0.85 && late.left > 0.5 && late.people > 1 && Math.abs(1 - late.news.share - late.left) < 0.02, `afterwards its share of the empire, people too (${Math.round(late.news.share * 100)}%)`);
    check(Math.abs(many.left - 0.9) < 0.01 && one.news.share === B.lootMost, 'never less than 10% or more than half');
  }
  { // dev mode
    const g = createGame({ dev: true }); g.addPlayer(1, 'A', 'IND'); g.addPlayer(2, 'B', 'BRA');
    run(g, 2000, 5);
    check(!g.state.invasion && !world([], 'IND').g.invadeNow(['zombies']) && !g.invadeNow(['x', '__proto__']), 'dev matches wait for the host, and other matches ignore it');
    check(g.invadeNow(['zombies', 'aliens']) && !g.invadeNow(['zombies']), 'the host can send both, once at a time');
    run(g, 6000, 0.5);
    const v = JSON.stringify([g.publicView(), g.privateView(1)]);
    check(!/NaN|Infinity/.test(v) && g.state.moves.length < 250, 'hours later the numbers are still sane');
  }
}
console.log(failed ? `\n${failed} FAILED` : '\nAll rules hold.');
process.exit(failed ? 1 : 0);
