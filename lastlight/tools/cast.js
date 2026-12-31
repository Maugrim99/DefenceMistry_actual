// Who is in the horde, and who fights it. Used by people.js to build the bodies.
// body: man (0 woman, 1 man), age (0 young, 1 old), muscle and weight (0 to 1, 0.5 is average), race [african, asian, caucasian].
// more: MakeHuman's own shape adjustments. jaw: how far the mouth hangs open, in degrees. curl: how far the fingers close.
// wounds: [x, y, z, size, depth] on the standing body, in metres. wide: thicker than life [arms, chest, belly, legs, neck, hands].
const SICK = { 'cheek/l-cheek-volume-decr': 0.9, 'cheek/r-cheek-volume-decr': 0.9, 'cheek/l-cheek-inner-decr': 0.7, 'cheek/r-cheek-inner-decr': 0.7, 'cheek/l-cheek-bones-incr': 0.6, 'cheek/r-cheek-bones-incr': 0.6, 'head/head-fat-decr': 0.8, 'eyes/l-eye-push1-in': 0.35, 'eyes/r-eye-push1-in': 0.35, 'eyes/l-eye-bag-incr': 0.7, 'eyes/r-eye-bag-incr': 0.7, 'forehead/forehead-temple-decr': 0.7, 'mouth/mouth-upperlip-volume-decr': 0.7, 'mouth/mouth-lowerlip-volume-decr': 0.7 };
// bulges: [x, y, z, size, height]: growths that push outwards.
const S = 'system/skins/', C = 'system/clothes/', H = 'system/hair/';
exports.CAST = {
  runner0: { man: 1, age: 0.35, muscle: 0.5, weight: 0.42, race: [0, 0, 1], more: { ...SICK, 'nose/nose-hump-incr': 0.6, 'head/head-rectangular': 0.5 }, jaw: 25, skin: 'middle_man', wear: 'denim', shoes: 'brown', hair: 'short02', wounds: [[0.055, 1.6, 0.075, 0.03, 0.01], [-0.09, 1.28, 0.12, 0.05, 0.014]] },
  runner1: { man: 1, age: 0.1, muscle: 0.6, weight: 0.5, race: [1, 0, 0], more: { ...SICK, 'head/head-oval': 0.5 }, jaw: 19, skin: 'dark_man', wear: 'field', shoes: 'sport', hair: 'short01', wounds: [[-0.05, 1.5, 0.05, 0.045, 0.014], [0.1, 0.72, 0.08, 0.05, 0.012]] },
  runner2: { man: 1, age: 0.75, muscle: 0.4, weight: 0.62, race: [0, 0, 1], more: { ...SICK, 'head/head-square': 0.4, 'neck/neck-double-incr': 0.6 }, jaw: 29, skin: 'old_man', wear: 'office', shoes: 'black', hair: null, wounds: [[-0.045, 1.72, 0.07, 0.035, 0.008], [0.08, 1.12, 0.13, 0.055, 0.016]] },
  runner3: { man: 1, age: 0.45, muscle: 0.72, weight: 0.66, race: [0, 1, 0], more: { ...SICK, 'head/head-round': 0.4 }, jaw: 17, skin: 'asian_man', wear: 'overalls', shoes: 'brown', hair: 'short04', wounds: [[0.06, 1.5, 0.045, 0.045, 0.012], [-0.07, 1.05, 0.14, 0.055, 0.014]] },
  runner4: { man: 1, age: 0.55, muscle: 0.35, weight: 0.3, race: [0, 0, 1], more: { ...SICK, 'nose/nose-scale-vert-incr': 0.5, 'head/head-triangular': 0.4 }, jaw: 35, skin: 'rotten_man', wear: 'tee', shoes: 'sport', hair: 'messy', hairTint: '#6b5a44', wounds: [[0.05, 1.33, 0.12, 0.06, 0.016], [-0.195, 1.02, 0.03, 0.04, 0.01]] },
  runner5: { man: 0, age: 0.3, muscle: 0.5, weight: 0.45, race: [0, 0, 1], more: { ...SICK }, jaw: 28, skin: 'middle_woman', wear: 'blouse', shoes: null, hair: 'bob01', wounds: [[0.05, 1.59, 0.07, 0.035, 0.01], [-0.06, 1.2, 0.12, 0.05, 0.014]] },
  runner6: { man: 1, age: 0.25, muscle: 0.45, weight: 0.4, race: [0.2, 0.4, 0.4], more: { ...SICK, 'nose/nose-width3-incr': 0.5 }, jaw: 22, skin: 'rotten_man', wear: 'shirt', shoes: 'black', hair: 'short03', hairTint: '#54433a', wounds: [[-0.05, 1.62, 0.075, 0.032, 0.01], [0.07, 1.22, 0.13, 0.055, 0.015]] },
  runner7: { man: 0, age: 0.15, muscle: 0.45, weight: 0.38, race: [0.3, 0.2, 0.5], more: { ...SICK, 'head/head-oval': 0.6 }, jaw: 23, skin: 'rotten_woman', wear: 'jeans', shoes: null, hair: 'long01', wounds: [[0.05, 1.5, 0.05, 0.04, 0.012], [0.09, 1.15, 0.1, 0.05, 0.014]] },
  climber0: { man: 1, age: 0.6, muscle: 0.75, weight: 0.02, race: [0, 0, 1], more: { ...SICK, 'torso/torso-vshape-incr': 0.6, 'head/head-triangular': 0.6 }, jaw: 34, curl: 1.25, skin: 'rotten_man', legs: 'cargo', legsTint: '#8a7f70', shoes: null, hair: null, wide: [0.92, 0.95, 0.85, 0.92, 0.9, 1.2], wounds: [[0.05, 1.3, 0.1, 0.045, 0.014]] },
  bloater0: { man: 1, age: 0.5, muscle: 0.2, weight: 1, race: [0, 0.5, 0.5], more: { 'stomach/stomach-pregnant-incr': 1, 'head/head-fat-incr': 1, 'neck/neck-double-incr': 1, 'eyes/l-eye-bag-incr': 1, 'eyes/r-eye-bag-incr': 1 }, jaw: 22, skin: 'bloated', legs: 'cargo', legsTint: '#9a9488', shoes: null, hair: null, wide: [1.15, 1.15, 1.3, 1.12, 1.25, 1.15], bulges: [[0.12, 1.22, 0.24, 0.12, 0.035], [-0.14, 1.05, 0.26, 0.13, 0.04], [0.05, 1.0, 0.3, 0.1, 0.03]], wounds: [[-0.05, 1.18, 0.33, 0.07, 0.02]] },
  spitter0: { man: 1, age: 0.7, muscle: 0.3, weight: 0.25, race: [0, 1, 0], more: { ...SICK, 'neck/neck-double-incr': 1 }, jaw: 40, skin: 'bloated', wear: 'tee', wearTint: '#a9b08c', shoes: null, hair: null, bulges: [[0, 1.485, 0.07, 0.1, 0.055], [0.05, 1.43, 0.09, 0.07, 0.03], [-0.045, 1.42, 0.09, 0.07, 0.035]], wounds: [[0.06, 1.12, 0.12, 0.05, 0.014]] },
  screamer0: { man: 0, age: 0.9, muscle: 0.3, weight: 0.0, race: [0, 0, 1], more: { ...SICK, 'eyes/l-eye-scale-incr': 0.6, 'eyes/r-eye-scale-incr': 0.6 }, jaw: 52, curl: 0.8, skin: 'rotten_woman', wear: 'dress', shoes: null, hair: 'long01', hairTint: '#3a332e', wide: [0.85, 0.9, 0.9, 0.85, 0.9, 1.1], wounds: [[-0.05, 1.5, 0.05, 0.035, 0.01]] },
  riot0: { man: 1, age: 0.3, muscle: 0.7, weight: 0.6, race: [0, 0, 1], more: { ...SICK }, jaw: 22, skin: 'middle_man', wear: 'denim', wearTint: '#5a6068', legs: 'cargo', legsTint: '#50565e', shoes: 'black', hair: null },
  hurler0: { man: 1, age: 0.4, muscle: 1, weight: 0.75, race: [0, 0, 1], more: { 'torso/torso-vshape-incr': 1, 'torso/torso-muscle-dorsi-incr': 1, 'torso/torso-muscle-pectoral-incr': 1, 'eyes/l-eye-bag-incr': 1, 'eyes/r-eye-bag-incr': 1 }, jaw: 22, curl: 1.3, skin: 'hulk', legs: 'cargo', legsTint: '#7f8a94', shoes: 'brown', hair: null, wide: [1.38, 1.15, 1.1, 1.12, 1.25, 1.5], wounds: [[-0.09, 1.3, 0.14, 0.07, 0.02]] },
  brute0: { man: 1, age: 0.4, muscle: 1, weight: 1, race: [0.4, 0, 0.6], more: { 'torso/torso-muscle-dorsi-incr': 1, 'torso/torso-muscle-pectoral-incr': 1, 'neck/neck-scale-horiz-incr': 1, 'chin/chin-width-incr': 1 }, jaw: 24, curl: 1.4, skin: 'hulk', legs: 'cargo', legsTint: '#6a6a70', shoes: 'black', hair: null, wide: [1.72, 1.38, 1.32, 1.3, 1.7, 1.95], shoulders: 0.215, bulges: [[0.2, 1.5, -0.03, 0.14, 0.04], [-0.17, 1.5, -0.05, 0.15, 0.05], [0.25, 1.3, 0, 0.12, 0.025], [-0.25, 1.05, 0, 0.12, 0.03]], wounds: [[0.12, 1.26, 0.24, 0.09, 0.03], [-0.1, 1.05, 0.24, 0.07, 0.02]] },
  butcher0: { man: 1, age: 0.4, muscle: 1, weight: 1, race: [0.4, 0, 0.6], more: { 'torso/torso-muscle-pectoral-incr': 1, 'neck/neck-scale-horiz-incr': 1, 'stomach/stomach-pregnant-incr': 0.5, 'chin/chin-width-incr': 1 }, jaw: 24, curl: 1.5, skin: 'hulk', legs: 'cargo', legsTint: '#5a5048', shoes: 'black', hair: null, wide: [1.72, 1.38, 1.36, 1.35, 1.7, 1.95], shoulders: 0.215, bulges: [[0.2, 1.5, -0.03, 0.14, 0.05], [-0.17, 1.5, -0.05, 0.15, 0.06]], wounds: [[0.12, 1.3, 0.24, 0.08, 0.025]], many: 14000 },
  survivor0: { alive: true, man: 1, age: 0.1, muscle: 0.65, weight: 0.45, race: [0, 0, 1], more: { 'head/head-square': 0.3 }, skin: 'live_man', wear: 'denim_clean', shoes: 'brown', hair: 'short02', hairTint: '#8a7560', curl: 1.75 },
  survivor1: { alive: true, man: 0, age: 0.05, muscle: 0.6, weight: 0.4, race: [0, 0.2, 0.8], more: {}, skin: 'live_woman', wear: 'jeans_clean', shoes: 'sport', hair: 'ponytail01', curl: 1.75 },
  survivor2: { alive: true, man: 1, age: 0.2, muscle: 0.7, weight: 0.5, race: [1, 0, 0], more: {}, skin: 'live_dark', wear: 'field_clean', shoes: 'black', hair: 'afro01', curl: 1.75 },
  survivor3: { alive: true, man: 1, age: 0.15, muscle: 0.55, weight: 0.45, race: [0, 1, 0], more: {}, skin: 'live_asian', wear: 'denim_clean', wearTint: '#b9a78c', shoes: 'sport', hair: 'short04', curl: 1.75 },
};
// The pictures. from: the original. dead: how far gone (0 is alive). tone: what the skin turns towards.
exports.SKINS = {
  middle_man: { from: S + 'middleage_caucasian_male', dead: 0.8, tone: [150, 156, 138] },
  dark_man: { from: S + 'old_african_male', dead: 0.75, tone: [112, 104, 96] },
  old_man: { from: S + 'old_caucasian_male', dead: 0.8, tone: [160, 158, 146] },
  asian_man: { from: S + 'middleage_asian_male', dead: 0.85, tone: [146, 142, 116] },
  rotten_man: { from: S + 'old_asian_male', dead: 1.15, tone: [128, 132, 108] },
  middle_woman: { from: S + 'middleage_caucasian_female', dead: 0.8, tone: [158, 158, 150] },
  bloated: { from: S + 'middleage_asian_male', dead: 1.1, tone: [146, 154, 98] },
  hulk: { from: S + 'old_caucasian_male', dead: 1.2, tone: [140, 118, 104], split: true },
  live_man: { from: S + 'young_caucasian_male', dead: 0 }, live_woman: { from: S + 'young_caucasian_female', dead: 0 }, live_dark: { from: S + 'young_african_male', dead: 0 }, live_asian: { from: S + 'young_asian_male', dead: 0 },
  rotten_woman: { from: 'skins03/skins/sohh_female_zombie_skin', dead: 0.55, tone: [150, 148, 138], bump: 'sohh_Zombie_Female_bump.png' },
};
// worn: how dirty and torn. grey: how much colour is lost. tone: what the cloth is dyed towards.
exports.CLOTHES = {
  denim: { from: C + 'male_casualsuit01', worn: 0.8, grey: 0.25 },
  field: { from: C + 'male_casualsuit05', worn: 0.8, grey: 0.35 },
  office: { from: C + 'male_elegantsuit01', worn: 0.7, grey: 0.1, lift: 1.25 },
  overalls: { from: C + 'male_worksuit01', worn: 1, grey: 0.45, lift: 0.62 },
  tee: { from: C + 'male_casualsuit06', worn: 1, grey: 0.5, lift: 0.75 },
  blouse: { from: C + 'female_elegantsuit01', worn: 0.8, grey: 0.35 },
  shirt: { from: C + 'male_casualsuit03', worn: 0.9, grey: 0.35 },
  jeans: { from: C + 'female_casualsuit01', worn: 0.9, grey: 0.55, lift: 0.7 },
  cargo: { from: 'pants01/clothes/cortu_cargo_pants', worn: 0.9, grey: 0.3, lift: 2.4 },
  dress: { from: 'dress01/clothes/toigo_shift_dress', worn: 1.1, grey: 0.6, lift: 2.6 },
  denim_clean: { from: C + 'male_casualsuit01', worn: 0.35, grey: 0.2, clean: true, lift: 1.15 }, jeans_clean: { from: C + 'female_casualsuit01', worn: 0.35, grey: 0.4, clean: true, lift: 0.8 }, field_clean: { from: C + 'male_casualsuit05', worn: 0.35, grey: 0.2, clean: true },
};
// Small things share a picture, four to each: [from, picture]
exports.BITS = [
  [['eyes', 'system/eyes/materials/grey_eye.png'], ['teeth', 'system/teeth/teeth_base/teeth.png'], ['tongue', 'system/tongue/tongue01/tongue01_diffuse.png'], ['messy', 'hair01/hair/cortu_short_messy_hair/short_messy_diff.png']],
  [['brown', C + 'shoes01/shoes01_diffuse.png'], ['black', C + 'shoes04/shoes04_diffuse.png'], ['sport', C + 'shoes05/shoes05_diffuse.png'], ['short04', H + 'short04/short04_diffuse.png']],
  [['short01', H + 'short01/short01_diffuse.png'], ['short02', H + 'short02/short02_diffuse.png'], ['short03', H + 'short03/short03_diffuse.png'], ['bob01', H + 'bob01/bob01_diffuse.png']],
  [['long01', H + 'long01/long01_diffuse.png'], ['ponytail01', H + 'ponytail01/ponytail01_diffuse.png'], ['afro01', H + 'afro01/afro_diffuse.png'], ['live', 'system/eyes/materials/brown_eye.png']],
];
exports.SHAPES = { eyes: 'system/eyes/low-poly', live: 'system/eyes/low-poly', teeth: 'system/teeth/teeth_base', tongue: 'system/tongue/tongue01', brown: C + 'shoes01', black: C + 'shoes04', sport: C + 'shoes05', messy: 'hair01/hair/cortu_short_messy_hair' };
