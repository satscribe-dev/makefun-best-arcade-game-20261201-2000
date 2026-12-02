// VOID HARVEST — every tuning number the game balances on lives here.
// One job: constants. No logic, no imports.
export const VIEW = { w: 1280, h: 720 };

export const COLORS = {
  bg0: '#05081a',
  bg1: '#0a1030',
  nebulaA: '#1b2a6b',
  nebulaB: '#4b1160',
  grid: 'rgba(90,140,255,0.07)',
  ship: '#35f0ff',
  shipCore: '#e8feff',
  bullet: '#aefcff',
  shard: '#ffc44d',
  ember: '#ff7a3d',
  drifter: '#ff5d73',
  chaser: '#ff4fd8',
  spitter: '#c86bff',
  maw: '#ff2e63',
  orb: '#ff9df5',
  powerSpread: '#7dff5e',
  powerShield: '#4da6ff',
  powerMagnet: '#ffe14d',
  powerSlow: '#8affff',
  powerLife: '#ff6b9d',
  weaver: '#7dffb0',
  overdrive: '#ff9d2e',
  text: '#eaf6ff',
  dim: '#8fa8d8',
  danger: '#ff5470',
  gold: '#ffd76a',
};

export const PLAYER = {
  r: 14,
  accel: 2600,
  maxSpeed: 430,
  drag: 0.88, // velocity kept per 1/60 step
  fireRate: 0.15,
  bulletSpeed: 760,
  bulletR: 5,
  dashSpeed: 980,
  dashTime: 0.16,
  dashCooldown: 1.5,
  invulnTime: 2.0,
  magnetR: 190,
};

export const SCORE = {
  shard: 50,
  ember: 150,
  drifter: 100,
  chaser: 150,
  spitter: 200,
  maw: 1000,
  waveBonus: 250,
  braveBonus: 100, // collecting a shard within BRAVE_RADIUS of a live enemy
  nearMiss: 25, // bullet grazing an enemy without hitting (per pass)
};

export const BRAVE_RADIUS = 95;
export const COMBO_WINDOW = 2.5; // seconds to keep the combo alive
export const COMBO_MAX = 8; // combo multiplier caps at x8
export const MAX_LIVES = 5;

// Wave banner lines, one per wave index (cycles).
export const WAVE_NAMES = [
  'FIRST LIGHT',
  'THE DRIFT THICKENS',
  'HUNTERS WAKE',
  'SPITTER RAIN',
  'THE MAW STIRS',
  'CROSSFIRE',
  'EMBER STORM',
  'NO SAFE SKY',
  'THE LONG NIGHT',
  'HARVEST MOON',
];

// Background tint per wave (cycles): the void shifts colour as waves deepen,
// so late waves never look like a copy of wave 1.
export const WAVE_TINTS = [
  { top: '#0a1030', bot: '#05081a', glow: '#1b2a6b' },
  { top: '#120a30', bot: '#070418', glow: '#4b1160' },
  { top: '#0a2430', bot: '#04141c', glow: '#0f5b6b' },
  { top: '#2b0a1e', bot: '#12040c', glow: '#6b1145' },
  { top: '#0a2b18', bot: '#03140a', glow: '#146b3a' },
];

// Objective line per wave: what the wave asks of the player.
export function waveObjective(n) {
  if (n % 5 === 0) return 'SLAY THE MAW — BOSS WAVE';
  if (n % 3 === 0) return 'HARVEST RUSH — CHAIN SHARDS FAST';
  if (n >= 2) return 'CLEAR ALL HOSTILES — WEAVERS ZIGZAG';
  return 'CLEAR ALL HOSTILES';
}

// --- Iter-5: wave mutations ------------------------------------------------
// Every wave from wave 2 rolls ONE mutation. Each one changes real numbers
// (enemy count / HP / speed / shard rain / ember chance) — never a label
// only — and shows as a big banner + a HUD chip for the whole wave.
export const MUTATIONS = {
  swarm: {
    id: 'swarm', name: 'SWARM', color: '#ff5d73',
    tag: 'ENEMIES +40% · HP −10%',
    countMul: 1.4, hpMul: 0.9, speedMul: 1, shardMul: 1, dropMul: 1, emberChance: null,
  },
  armored: {
    id: 'armored', name: 'ARMORED', color: '#c86bff',
    tag: 'ENEMY HP +60% · SPEED −15%',
    countMul: 1, hpMul: 1.6, speedMul: 0.85, shardMul: 1, dropMul: 1, emberChance: null,
  },
  rich: {
    id: 'rich', name: 'RICH FIELD', color: '#ffd76a',
    tag: 'SHARD RAIN ×2 · ENEMIES −20%',
    countMul: 0.8, hpMul: 1, speedMul: 1, shardMul: 0.5, dropMul: 2, emberChance: null,
  },
  swift: {
    id: 'swift', name: 'SWIFT', color: '#8affff',
    tag: 'ENEMY SPEED +35% · HP −10%',
    countMul: 1, hpMul: 0.9, speedMul: 1.35, shardMul: 1, dropMul: 1, emberChance: null,
  },
  ember: {
    id: 'ember', name: 'EMBER STORM', color: '#ff7a3d',
    tag: 'EMBERS EVERYWHERE · SHARDS +50%',
    countMul: 1, hpMul: 1, speedMul: 1, shardMul: 0.7, dropMul: 1.5, emberChance: 0.4,
  },
};

// --- Iter-5: between-wave shop --------------------------------------------
// Shards harvested during the run are the shop currency. Prices rise per
// level; every upgrade is permanent for the rest of the run.
export const SHOP_ITEMS = [
  {
    id: 'fire', name: 'RAPID FIRE', icon: '»', color: '#aefcff',
    desc: 'Fire rate +15% per level. More rounds downrange, faster.',
    costs: [150, 300, 500], max: 3,
  },
  {
    id: 'dmg', name: 'HEAVY ROUNDS', icon: '✦', color: '#ff9d5e',
    desc: 'Bullet damage +1 per level. Drifters pop in one hit at level 2.',
    costs: [150, 300, 500], max: 3,
  },
  {
    id: 'mag', name: 'MAGNET COIL', icon: '◉', color: '#ffe14d',
    desc: 'Pulls shards toward you always (+40% per level). No power-up needed.',
    costs: [120, 250, 450], max: 3,
  },
  {
    id: 'life', name: 'EXTRA HULL', icon: '+', color: '#ff6b9d',
    desc: '+1 life right now, up to the 5-life cap. Survive one more hit.',
    costs: [250, 450], max: 2,
  },
  {
    id: 'dash', name: 'SWIFT DASH', icon: '»»', color: '#7dff5e',
    desc: 'Dash cooldown −25% per level. Dodge more, wait less.',
    costs: [150, 300], max: 2,
  },
];

// Shop card geometry — shared by the renderer (draw) and the game
// (click hit-testing) so the two can never drift apart.
export const SHOP_LAYOUT = {
  x0: 68, cardW: 216, cardH: 300, gap: 16, y: 168,
  btnW: 340, btnH: 54, btnY: 508,
};
