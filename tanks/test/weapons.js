'use strict';
// node tanks/test/weapons.js: fires every weapon many times and compares how strong they are
const { createGame } = require('../game');
const { shoot } = require('../boss');
const { S, WEAPONS, KINDS } = require('../public/shared');
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok   ' : 'FAIL ', what); };
const SHOTS = 120, rows = [], bad = [];
for (const kind of KINDS) {
  let hits = 0, total = 0, most = 0, stuck = 0, crowd = 0, fired = 0;
  for (let i = 0; i < SHOTS; i++) {
    const g = createGame({ seconds: 1e9 }), a = g.join('A', '#fff', 'a'), b = g.join('B', '#fff', 'b');
    g.land.fill(300); g.original.fill(300);
    for (const [t, x] of [[a, 450], [b, 450 + (kind === 'shotgun' ? 100 + Math.random() * 250 : 250 + Math.random() * 450)]]) Object.assign(t, { x, y: 300, chute: false, safeUntil: 0, max: 1e6, hp: 1e6 });
    a.weapons = [kind]; g.step(0.001); g.wind = Math.round((Math.random() * 2 - 1) * S.windMax);
    // aimed about as well as an ordinary player who knows the weapon
    if (shoot(g, a, b, kind, 0.09, Math.random)) fired++;
    for (let t = 0; t < 36 && (t < 4 || g.shots.size); t += 0.05) { g.step(0.05); crowd = Math.max(crowd, g.shots.size); }
    if (g.shots.size) stuck++;
    const d = 1e6 - b.hp; total += d; most = Math.max(most, d); if (d > 0) hits++;
  }
  rows.push({ kind, mean: total / SHOTS, hit: hits / SHOTS, most });
  // a few targets are out of reach in the strongest winds
  if (stuck || fired < SHOTS * 0.8 || crowd > 14 || !hits) bad.push(`${kind} (stuck ${stuck}, fired ${fired}, ${crowd} at once, ${hits} hits)`);
}
rows.sort((a, b) => b.mean - a.mean);
for (const r of rows) console.log(`      ${WEAPONS[r.kind].name.padEnd(16)} ${r.mean.toFixed(1).padStart(5)} a shot, hits ${String(Math.round(r.hit * 100)).padStart(3)}%, at most ${r.most.toFixed(0)}`);
check(KINDS.length >= 30, `${KINDS.length} different weapons`);
check(!bad.length, 'every weapon fires, can hit, and cleans up after itself ' + bad.join('; '));
const middle = rows[rows.length >> 1].mean;
check(rows[0].mean < middle * 2, 'no weapon is far stronger than the rest');
check(rows.at(-1).mean > middle * 0.4, 'and none is useless');
check(rows.every((r) => r.most < 135), 'no single volley does absurd damage');
console.log(failed ? `\n${failed} FAILED` : '\nall good');
process.exit(failed ? 1 : 0);
