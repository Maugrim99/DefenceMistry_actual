'use strict';
// The awards at the end of a match. game.js counts things in t.did; each goes to whoever did the most.
const s = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const AWARDS = [
  ['stores', 1, 'Demolition crew', (n) => `${s(n, 'store')} blown up`],
  ['defended', 2, 'Best defender', (n) => `${s(n, 'tank')} beaten near the store`],
  ['repaired', 5, 'Master builder', (n) => `${s(n, 'brick')} repaired`],
  ['streak', 3, 'Unstoppable', (n) => `${n} tanks beaten in a row`],
  ['blocked', 3, 'Shell stopper', (n) => `${s(n, 'shell')} shot out of the air`],
  ['accuracy', 25, 'Sharpshooter', (n) => `${n}% of shells hit a tank`],
  ['bricks', 40, 'Wrecking ball', (n) => `${s(n, 'brick')} broken`],
  ['deaths', 5, 'Bravest tank', (n) => `came back ${s(n, 'time')}`],
];
module.exports.giveAwards = (tanks) => {
  const value = (t, k) => Math.round(k === 'stores' ? t.stores : k === 'deaths' ? t.deaths : k === 'accuracy' ? (t.did.shots >= 20 ? 100 * (t.did.hits || 0) / t.did.shots : 0) : t.did[k] || 0);
  const won = AWARDS.map(([k, least, title, say], order) => {
    const best = tanks.reduce((a, t) => (value(t, k) > (a ? value(a, k) : 0) ? t : a), null);
    return best && value(best, k) >= least ? { id: best.id, title, text: say(value(best, k)), order } : null;
  }).filter(Boolean), out = [], had = new Set();
  for (const a of won) if (!had.has(a.id)) { had.add(a.id); out.push(a); } // first one for each player
  for (const a of won) if (!out.includes(a)) out.push(a);
  return out.slice(0, 6).sort((a, b) => a.order - b.order).map(({ id, title, text }) => ({ id, title, text }));
};
