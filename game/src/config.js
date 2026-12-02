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
