'use strict';
// The awards at the end of a match. game.js counts things in p.did; each award goes to whoever did the most.
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const AWARDS = [ // what is counted, the least that earns it, the title, and what to say
  ['croc', 1, '🐊 Crocodile snack', (n) => `dragged under ${n === 1 ? 'once' : `${n} times`}`],
  ['ambush', 15, '🌿 Best ambush', (n) => `${n} damage straight out of the grass`],
  ['flight', 15, '🦅 Longest flight with a victim', (n) => `${n} metres`],
  ['mammoth', 60, '🦣 Mammoth hunter', (n) => `${n} damage to mammoths`],
  ['smashed', 2, '💥 Demolition expert', (n) => `${many(n, 'tree or stone', 'trees and stones')} bitten in half`],
  ['shot', 18, '🎯 Longest shot', (n) => `${n} metres`],
  ['revenge', 1, '😈 Sweetest revenge', (n) => `got even ${n === 1 ? 'once' : `${n} times`}`],
  ['alpha', 20, '👑 Longest as the Alpha', (n) => `${many(n, 'second')} with the crown`],
  ['bomb', 2, '🪨 Best bombardment', (n) => `${n} hit with one rock`],
  ['trampled', 2, '🐾 Best doormat', (n) => `trampled ${n} times`],
  ['burnt', 2, '🔥 Too close to the volcano', (n) => `burned or squashed ${n} times`],
];
const MOST = 6;
function giveAwards(players) {
  const won = AWARDS.map(([k, least, title, say], order) => {
    const best = players.reduce((a, b) => ((b.did[k] || 0) > (a ? a.did[k] || 0 : 0) ? b : a), null), n = best ? Math.round(best.did[k]) : 0;
    return n >= least ? { id: best.id, title, text: say(n), order } : null;
  }).filter(Boolean), out = [], had = new Set();
  // first one for each player, so that as many as possible get something
  for (const a of won) if (!had.has(a.id) && out.length < MOST) { had.add(a.id); out.push(a); }
  for (const a of won) if (!out.includes(a) && out.length < MOST) out.push(a);
  return out.sort((a, b) => a.order - b.order).map(({ id, title, text }) => ({ id, title, text }));
}
module.exports = { giveAwards };
