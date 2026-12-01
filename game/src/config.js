

export const STEP = 1 / 60;

export const TILE = 32;
export const WORLD = { cols: 48, rows: 36 }; // 1536 x 1152 px
export const VIEW = { width: 1280, height: 720, zoom: 1.55 };

export const PLAYER = {
  radius: 14,
  speed: 118, // px per second
  walkStride: 18, // px of ground per step: the walk phase advances π per stride,
  gatherRange: 54,
  gatherTime: 0.55, // seconds per gather hit
  axeGatherTime: 0.32, // a tree falls faster with an axe in hand
  attackRange: 58,
  attackDamage: 25,
  attackCooldown: 0.55,
  axeDamage: 35, // the axe hits harder than the spear, but swings slower
  axeCooldown: 0.7,
  shootCooldown: 0.5, // seconds between arrows
  invulnerable: 1.0,
};


export const BOW = {
  range: 380, // px an arrow flies before it drops
  damage: 20,
  speed: 620, // px per second
  bundle: 3, // arrows per craft
};


export const CRIT = {
  chance: 0.15,
  mult: 2,
  knockback: 30, // extra px a crit throws a wolf
  knockbackNormal: 14, // px a plain hit throws a wolf
};

export const STATS = {
  healthMax: 100,
  hungerMax: 100,
  hungerDrainPerSecond: 100 / 260, // empty belly in ~4m20s
  hungerRegenAbove: 80, // hunger above this heals slowly
  regenPerSecond: 1.1,
  starvePerSecond: 2.2,
  berryHunger: 18,
  meatHunger: 10,
  meatHealthCost: 5, // raw meat is risky
  roastHunger: 42,
  shelterHealPerSecond: 2.0,
};

export const DAY = {
  length: 150, // seconds per full day
  dayEnd: 95, // day ends, dusk begins
  duskEnd: 105,
  nightEnd: 145, // dawn begins
  winDay: 5, // survive this many days to settle the isle
};

export const WOLF = {
  radius: 13,
  hp: 40,
  speed: 74,
  damage: 8,
  attackCooldown: 1.0,
  biteRange: 30,
  fireKeepAway: 165, // px from a lit campfire a wolf will not enter
  spawnPerNight: [1, 1, 2, 2, 3, 3, 4],
};


export const WOLF_TYPES = {
  normal: { hp: 40, speed: 74, damage: 8, radius: 13, scale: 1, body: '#4b5162', belly: '#5b6274', head: '#565d6f', tail: '#333846' },
  swift: { hp: 25, speed: 104, damage: 6, radius: 11, scale: 0.85, body: '#6b5a44', belly: '#7d6c55', head: '#6b5a44', tail: '#4a3d2e' },
  alpha: { hp: 95, speed: 62, damage: 14, radius: 17, scale: 1.3, body: '#2e3442', belly: '#3d4457', head: '#2e3442', tail: '#222634' },
};

export const COSTS = {
  campfire: { wood: 5, stone: 3 },
  torch: { wood: 2, fiber: 1 },
  shelter: { wood: 8, fiber: 4 },
  spear: { wood: 3, stone: 2 },
  bow: { wood: 4, fiber: 2 },
  arrows: { wood: 1, stone: 1 },
  axe: { wood: 2, stone: 2 },
};
export const CRAFT_NAMES = {
  campfire: 'Campfire',
  torch: 'Torch',
  shelter: 'Shelter',
  spear: 'Spear',
  bow: 'Bow',
  arrows: 'Arrows',
  axe: 'Axe',
};
export const FIREWOOD_BURN_SECONDS = 45; // one wood keeps the campfire lit this long

export const RESOURCES = {
  tree: { hits: 3, yields: { wood: 2 } },
  rock: { hits: 3, yields: { stone: 2 } },
  bush: { hits: 2, yields: { berry: 2 }, regrow: 45 },
  tuft: { hits: 1, yields: { fiber: 2 } },
};

export const PALETTE = {
  skyDay: '#8ec9e8',
  skyDusk: '#e8956b',
  skyNight: '#0d1526',
  waterDeep: '#17415f',
  waterMid: '#22648a',
  waterShallow: '#3f9dc2',
  foam: '#d3edf4',
  sand: '#e8d6a6',
  sandDark: '#d5bd8a',
  sandWet: '#c3a877',
  grassDark: '#2f6136',
  grass: '#4a8a48',
  grassLight: '#79b465',
  grassDry: '#8aa85c',
  treeTrunk: '#6b4a2f',
  treeTrunkDark: '#4d3421',
  treeLeaf: '#2c6b3c',
  treeLeafMid: '#3d8749',
  treeLeafLight: '#5da95c',
  rock: '#8d99ae',
  rockDark: '#5f6875',
  rockLight: '#b3bcca',
  berry: '#c62828',
  hudPanel: 'rgba(16, 22, 30, 0.72)',
  hudText: '#f2ead8',
  hudMuted: '#b9b09a',
  health: '#e5534b',
  hunger: '#f2a541',
  night: '#0a1128',
  nightTint: '#6a7fc4', // multiplied over the world at night: moonlit blue, not black
  duskTint: '#c98a5e', // the same multiply at dusk keeps the golden hour warm
  outline: '#241b13',
  ember: '#ff8a3d',
  flame: '#ffb43c',
  flameHot: '#ffe8a6',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';


export const BEST_KEY = 'emberfall-isle.best-days';
