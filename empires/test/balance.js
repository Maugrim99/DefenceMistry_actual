'use strict';
// Plays fast matches with scripted players and reports how the numbers come out.
//   node empires/test/balance.js [matches] [players]
const { createGame, COUNTRIES, MAP } = require('../game');
const B = require('../balance');
const matches = +process.argv[2] || 20, count = +process.argv[3] || 6;
const pick = list => list[Math.floor(Math.random() * list.length)];

// Not clever, but it uses everything: builds, researches, expands, trades, infects and heals.
function think(g, p, style) {
  const s = g.state, me = g.privateView(p.id), afford = c => c !== null && c < me.money * 0.8;
  const go = msg => g.order(p.id, msg) === null;
  if (!p.research && s.time > 600) for (const key of [...s.players.values()].some(q => q !== p && q.tech.missiles) ? ['shield', 'missiles'] : ['missiles', 'shield']) if (!p.tech[key] && me.money > me.costs.research[key][0] * 1.1 && go({ do: 'research', key })) break;
  if (p.tech.missiles && me.costs.missile < me.money * 0.4) go({ do: 'missile' });
  if (p.missiles) { const open = COUNTRIES.filter(c => { const o = s.players.get(s.land.get(c.id).owner); return o !== p && !(o && o.tech.shield); }); if (open.length) go({ do: 'launch', to: open.map(c => [c.id, g.lookAt(p.id, c.id).income]).sort((a, b) => b[1] - a[1])[0][0] }); }
  if (!p.research) {
    const wanted = !p.tech.army ? ['army'] : style === 'war' ? ['army', 'economy', 'navy', 'recruiting', 'air', 'defence', 'medicine'] : style === 'bio' ? ['economy', 'biology', 'medicine', 'navy', 'army', 'defence'] : ['economy', 'economy', 'navy', 'defence', 'army', 'medicine', 'recruiting'];
    for (const key of wanted) if (p.tech[key] < B.research[key].max && (afford(me.costs.research[key][0]) || !p.tech.army) && go({ do: 'research', key })) break;
  }
  if (p.tech.army && afford(me.costs.industry * (style === 'eco' ? 1 : 1.5))) go({ do: 'industry' });
  for (const id of [p.home, pick([...p.lands])]) if (s.time > 150 && me.forts[id] && me.forts[id].cost !== null && me.forts[id].cost < me.money * (id === p.home ? 0.4 : 0.15)) go({ do: 'fortify', at: id });
  const reach = new Set();
  for (const id of p.lands) for (const n of MAP.get(id).near) if (!p.lands.has(n)) reach.add(n);
  if (p.tech.navy) for (let i = 0; i < 6; i++) { const c = pick(COUNTRIES); if (c.coast && !p.lands.has(c.id)) reach.add(c.id); }
  for (const type of ['army', 'navy', 'air']) {
    const n = Math.floor(Math.min(me.money * 0.35 / me.costs.unit[type], p.manpower / B.units[type].manpower * 0.6));
    if (p.tech[type] && n >= 5) go({ do: 'build', type, count: n });
  }
  const cheap = t => t.guard / t.income * (s.land.get(t.id).owner < 0 ? 0.2 : 1); // invaders first
  if (s.invasion) for (const l of s.land.keys()) if (s.land.get(l).owner < 0 && p.tech.navy) reach.add(l);
  const targets = [...reach].map(id => g.lookAt(p.id, id)).sort((a, b) => cheap(a) - cheap(b));
  for (const t of targets) for (const type of ['army', 'navy']) {
    const power = p.units[type] * t.power[type], need = (type === 'navy' ? t.seaGuard : t.guard) * 1.35;
    if (!t.reach[type] || power < need || t.defence > p.tech[type]) continue;
    if (go({ do: 'attack', type, to: t.id, share: [0.25, 0.5, 0.75, 1].find(x => power * x >= need) })) break;
  }
  const others = [...s.players.values()].filter(q => q !== p && !q.out);
  for (const o of me.offers) if (o.to === p.id) go({ do: 'accept', kind: o.kind, from: o.from });
  if (others.length && Math.random() < 0.1) go({ do: 'offer', kind: 'trade', to: pick(others).id });
  if (style === 'bio' && p.tech.biology && others.length && s.time > B.peaceSeconds && s.time > p.labReady) {
    const n = B.designPoints(p.tech.biology), a = Math.min(10, Math.ceil(n / 2)), b = Math.min(10, n - a), foe = pick(others);
    if (foe.lands.size) go({ do: 'release', type: ['virus', 'bacteria', 'parasite'][Math.min(2, p.tech.biology - 1)], spread: a, severity: b, stealth: 0, to: pick([...foe.lands]) });
  }
  for (const type of Object.keys(me.illness)) if (p.tech.medicine && !(p.medicines[type] > s.time) && afford(me.costs.medicine)) go({ do: 'medicine', type });
}
const continents = Object.keys(B.continents), wins = {}, played = {}, styles = {}, styleWins = {}, money = {}, small = [0, 0];
const inv = { beaten: 0, held: [], strong: [], weak: [], out: [0, 0], early: 0, by: {} };
let knocked = 0, neutral = 0, ended = 0;
const began = Date.now();
for (let m = 0; m < matches; m++) {
  const g = createGame(), style = {};
  for (let i = 1; i <= count; i++) {
    const continent = continents[(m + i) % continents.length];
    while (!g.addPlayer(i, 'P' + i, pick(COUNTRIES.filter(c => c.continent === continent)).id));
    style[i] = ['war', 'eco', 'bio'][(m + i * 7 + Math.floor(m / 3)) % 3];
    played[continent] = (played[continent] || 0) + 1; styles[style[i]] = (styles[style[i]] || 0) + 1;
  }
  let before = null;
  for (let tick = 0; !g.state.over; tick++) {
    g.step(0.5);
    if (!before && g.state.invasion) before = [...g.state.players.values()].filter(p => !p.out).map(p => ({ p, power: g.lookAt(p.id, p.home).guard * g.score(p), lands: p.lands.size })).sort((a, b) => b.power - a.power);
    for (const p of g.state.players.values()) if (!p.out && (tick + p.id * 3) % 12 === 0) think(g, p, style[p.id]);
    if (tick % 600 === 0) (money[tick / 120] ||= []).push(...[...g.state.players.values()].filter(p => !p.out).map(p => [p.money, p.income]));
  }
  if (g.state.time < B.matchSeconds) ended++;
  if (before) {
    const kinds = Object.values(g.state.invasion.kinds), key = kinds.length > 1 ? 'both' : Object.keys(g.state.invasion.kinds)[0], third = Math.max(1, Math.floor(before.length / 3));
    const held = [...g.state.land.values()].filter(l => l.owner < 0).length / COUNTRIES.length, gone = kinds.every(k => k.state === 'beaten');
    const b = inv.by[key] ||= { n: 0, beaten: 0, held: [] };
    b.n++; if (gone) { inv.beaten++; b.beaten++; } else { inv.held.push(held); b.held.push(held); }
    before.slice(0, third).forEach(x => { inv.strong.push(x.p.lands.size / x.lands); inv.out[0] += x.p.out; });
    before.slice(-third).forEach(x => { inv.weak.push(x.p.lands.size / x.lands); inv.out[1] += x.p.out; });
  }
  for (const w of g.state.winners) {
    const p = g.state.players.get(w), c = MAP.get(p.home).continent;
    wins[c] = (wins[c] || 0) + 1; styleWins[style[w]] = (styleWins[style[w]] || 0) + 1;
    small[c && COUNTRIES.filter(x => x.gdp < MAP.get(p.home).gdp).length < 100 ? 0 : 1]++;
  }
  knocked += [...g.state.players.values()].filter(p => p.out).length;
  neutral += [...g.state.land.values()].filter(l => l.owner === null).length;
}
const show = n => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'T' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'B' : n.toFixed(0) + 'M');
const middle = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
console.log(`${matches} matches, ${count} players, ${Date.now() - began} ms`);
console.log('minute: money / income per second', Object.entries(money).map(([k, v]) => `${k}: ${show(middle(v.map(x => x[0])))} / ${show(middle(v.map(x => x[1])))}`).join(' | '));
console.log('wins/played', continents.map(c => `${c} ${wins[c] || 0}/${played[c] || 0}`).join(', '));
console.log('wins by style', JSON.stringify(styleWins), 'played', JSON.stringify(styles), `| poorer half won ${small[0]}, richer half ${small[1]}`);
console.log(`knocked out per match ${(knocked / matches).toFixed(1)}, neutral left ${(neutral / matches).toFixed(0)}, ended early ${ended}`);
const pct = list => (list.length ? `${Math.round(middle(list) * 100)}%` : '-');
console.log(`invasion: beaten ${inv.beaten} of ${matches}, otherwise holds ${pct(inv.held)} of the world. ${Object.entries(inv.by).map(([k, v]) => `${k}: ${v.beaten}/${v.n} beaten, holds ${pct(v.held)}`).join('; ')}`);
console.log(`  countries kept: strongest third ${pct(inv.strong)}, weakest third ${pct(inv.weak)}; knocked out ${inv.out[0]} of ${inv.strong.length} strong, ${inv.out[1]} of ${inv.weak.length} weak`);
