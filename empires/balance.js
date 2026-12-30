'use strict';
// Every number that decides how Mistrees of Defence plays. Change things here and restart.
//
// Times are in seconds of a 30-minute match; shorter and longer matches run the same clock faster
// or slower. Prices and incomes are in millions of dollars at the start of the match: everything is
// multiplied by the world price level, which climbs from 1 to about 90. That is what takes
// the numbers from millions to trillions without making early choices worthless.
module.exports = {
  minutes: [10, 20, 30, 45, 60],
  matchSeconds: 1800,
  priceGrowth: 0.0025,      // per second
  startMoney: 50,
  startManpower: 60,
  peaceSeconds: 180,        // players can't attack each other before this

  // ---------- continents: 1 means normal ----------
  continents: {
    Africa: { growth: 1.2, research: 0.85, good: 'Resources grow 20% faster', bad: 'Research is 15% slower' },
    Asia: { growth: 1.1, manpower: 1.15, armyCost: 0.85, catches: 1.2, good: '15% more manpower, army 15% cheaper, resources grow 10% faster', bad: 'Diseases spread 20% faster' },
    Europe: { research: 1.25, growth: 0.95, good: 'Research is 25% faster', bad: 'Resources grow 5% slower' },
    'North America': { growth: 1.1, air: 1.25, trade: 1.75, upkeep: 1.15, good: 'Trade pays 75% more, air force 25% stronger, resources grow 10% faster', bad: 'Forces cost 15% more to keep' },
    'South America': { growth: 1.15, industryCost: 0.75, medicineCost: 0.7, catches: 0.75, navy: 0.8, good: 'Industry 25% and medicines 30% cheaper, resources grow 15% faster, resists disease', bad: 'Navy is 20% weaker' },
    Oceania: { growth: 1.3, startsWith: ['army', 'navy'], navy: 1.3, navyCost: 0.7, arrives: 0.5, army: 0.8, good: 'Starts with a navy that is 30% stronger and 30% cheaper, resources grow 30% faster, fewer diseases arrive', bad: 'Army is 20% weaker, few land borders' },
  },

  // ---------- economy ----------
  // wealth is 0 for the poorest country and 1 for the richest
  homeIncome: wealth => 0.85 + 0.4 * wealth,
  homeGrowth: wealth => 0.0006 * (1.3 - 0.4 * wealth), // poorer countries catch up
  landIncome: wealth => 0.25 + 0.75 * wealth,          // from conquered countries
  landPower: 0.65,          // below 1: each extra country adds a little less
  industryGain: 1.15,       // income is multiplied by this per level
  industryCost: level => 30 * 1.5 ** level,
  industryMax: 15,
  manpowerRate: 0.2,       // per second from the home country
  manpowerLand: size => 0.006 + 0.014 * size, // extra per conquered country
  manpowerCap: lands => 200 + 10 * lands,

  // ---------- forces ----------
  units: {
    army: { name: 'Army', cost: 0.6, manpower: 1, kmPerSecond: 60, minSeconds: 8, attack: 1, defend: 0.5 },
    navy: { name: 'Navy', cost: 1.0, manpower: 1, kmPerSecond: 250, minSeconds: 12, attack: 0.9, defend: 0.4 },
    air: { name: 'Air force', cost: 1.3, manpower: 0.5, kmPerSecond: 500, minSeconds: 6, attack: 0.9, defend: 0.4 },
  },
  maxTravel: 45,
  airRangeKm: 4500,
  upkeep: 0.001,            // per second for each unit
  neutralGuard: (size, t) => (12 + 45 * size) * (1 + t / 900),
  ownGuard: size => 15 + 25 * size,
  homeGuard: 100,
  guardRecovery: 1 / 120,   // share of the full guard that returns per second
  capturedGuard: 0.3,
  // Defence levels, raised country by country. A force has the level of its research. Against a higher
  // defence it is destroyed, against an equal one both are wiped out, otherwise the numbers decide.
  fortMax: 5,               // no higher than the best force, or a country could never be taken
  fortCost: level => 12 * 1.7 ** level,
  fortSeconds: 15,          // to build one level
  breakShare: 0.25,         // an equal force needs this share of the defenders' strength to wipe the defence out

  // ---------- research: time in seconds, both rise per level ----------
  research: {
    economy: { name: 'Economy', max: 5, cost: 24, time: 30, about: 'Income +15% per level' },
    army: { name: 'Army', max: 5, cost: 18, time: 18, about: 'Level 1 unlocks the army, then +15% strength' },
    navy: { name: 'Navy', max: 5, cost: 40, time: 30, needs: ['army', 1], about: 'Level 1 unlocks the navy, then +15% strength' },
    air: { name: 'Air force', max: 5, cost: 70, time: 40, needs: ['navy', 1], about: 'Level 1 unlocks aircraft, then +15% strength' },
    defence: { name: 'Garrisons', max: 4, cost: 25, time: 25, about: 'The guards in all your countries fight 20% better per level' },
    biology: { name: 'Biology', max: 4, cost: 18, time: 22, about: 'Unlocks viruses, bacteria, then parasites, with more design points' },
    medicine: { name: 'Medicine', max: 4, cost: 18, time: 25, about: 'Level 1 unlocks medicines. Each level softens every disease' },
    // Fixed prices: 100000 million is $100B, whatever the world price level.
    missiles: { name: 'ICBMs', max: 1, cost: 100000, fixed: true, time: 30, about: 'Comes with one missile that annexes any country at once' },
    shield: { name: 'Absolute missile defence', max: 1, cost: 150000, fixed: true, time: 20, about: 'Makes all your countries immune to ICBMs' },
    recruiting: { name: 'Recruiting', max: 3, cost: 25, time: 25, about: 'Manpower +25% per level' },
  },
  missileCost: made => 100000 * 1.5 ** made, // each one after the first
  falloutSeconds: 300,      // how long a hit country stays grey
  falloutLoss: 0.1,         // output lost across its whole continent, for each grey country there
  falloutMost: 0.4,
  shunSeconds: 300,         // the launcher earns nothing from trade and grows more slowly
  shunGrowth: 0.5,
  researchCostStep: 1.9,
  researchTimeStep: 1.35,

  // ---------- diseases ----------
  diseases: {
    virus: { name: 'Virus', level: 1, spread: 1.4, harm: 0.8, about: 'Spreads fast, milder' },
    bacteria: { name: 'Bacteria', level: 2, spread: 1, harm: 1.15, about: 'Slower, hits income hard' },
    parasite: { name: 'Parasite', level: 3, spread: 0.7, harm: 1.5, about: 'Slowest, very harmful' },
  },
  designPoints: biology => 4 + 4 * biology,
  maxTrait: 10,
  diseaseCost: points => 10 + 1.5 * points,
  labSeconds: 60,           // before the lab can make another
  growthRate: 0.05,         // inside a country, plus 0.006 per spread point
  jumpRate: 0.0025,         // to each neighbour or trade partner, per second, before spread points
  flightRate: 0.008,        // to anywhere
  recoveryStarts: 120,      // seconds until a country starts to recover by itself
  harm: severity => 0.25 + 0.09 * severity, // share of output lost at full infection
  medicineCost: 18,
  medicineSeconds: 240,     // how long a medicine protects
  medicineCure: 0.05,

  // ---------- diplomacy ----------
  tradeGain: 0.1,           // of the two incomes' middle value, for each side
  maxTrades: 4,
  breakFine: 0.1,           // share of your money lost for breaking a deal
  breakSeconds: 120,        // before you can make another
  truceSeconds: 45,         // no attacks between former allies

  // ---------- the invasion near the end ----------
  invasion: {
    start: 0.8,             // share of the match that has passed when it is announced
    warnSeconds: 45,        // from the announcement to the landing
    single: 0.6,            // chance of one surprise invader; otherwise both come at once
    bothStrength: 0.6,      // each one's strength when they come together
    playersPerWave: 5,      // wiped out, they land again: one landing for each 5 players in the match
    waveSeconds: 15,        // until the next landing
    crowd: 0.8,             // more players, stronger invaders: strength follows players / 6 to this power
    growSeconds: 315,       // how long they keep getting stronger
    // They aim to hold this share of the world when fully grown, climbing there exponentially. Behind that
    // curve they attack harder and more often, ahead of it they ease off, but only within these limits.
    goal: 0.28,
    pressure: [0.3, 2.5],
    levels: [3, 5],         // their force level at the landing and when fully grown
    // Strength of one attack, compared with what the players can put up at the landing: it climbs
    // exponentially from a share of the middle player's defence to a share of the strongest player's.
    // every: seconds between attacks from each country they hold. far: share of attacks that go overseas.
    kinds: {
      zombies: { id: -1, name: 'Zombies', color: '#c4f135', every: 18, travel: 15, first: 0.75, last: 1.15, far: 0.15 },
      aliens: { id: -2, name: 'Aliens', color: '#b79dff', every: 28, travel: 12, first: 0.75, last: 1.15, far: 1 },
    },
    guard: 0.27,            // what guards a country they hold, as a share of one attack
    playersPerRush: 3,      // their landing place attacks once more per turn for each 3 players
    stronghold: 1.7,        // the country they land in is guarded this many times better
    bountySeconds: 12,      // freeing a country pays this many seconds of the average player's income
    bountyPoints: 150,
  },
  loot: 0.1,                // share of the loser's money that comes with a captured country
  lootMost: 0.5,            // once the invasion is announced, the share grows with the country's value, up to this
};
