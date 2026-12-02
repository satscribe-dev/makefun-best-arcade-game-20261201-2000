// VOID HARVEST — every tuning number the game balances on lives here.
// One job: constants. No logic, no imports.
export const VIEW = { w: 1280, h: 720 };

export const COLORS = {
  bg0: '#05081a',
  bg1: '#0a1030',
  nebulaA: '#1b2a6b',
  nebulaB: '#4b1160',
  grid: 'rgba(90,140,255,0.03)',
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
  plasma: '#e066ff', // Pillar 4 Part 3: the evolved shotgun's purple-pink
  powerSpread: '#7dff5e',
  powerShield: '#4da6ff',
  powerMagnet: '#ffe14d',
  powerSlow: '#8affff',
  powerLife: '#ff6b9d',
  weaver: '#7dffb0',
  bomber: '#ff4d00', // vivid orange-red — a bomb, not a ship
  splitter: '#9d6bff', // violet-blue tank (distinct from spitter purple)
  mini: '#c9a6ff', // pale violet — the splitter's children
  sniper: '#ff1a4d', // crimson — the zoner, distinct from MAW red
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

// --- Pillar 3: environmental gravity (black hole) + tractor beam ---------
export const GRAVITY = {
  G: 12000000, // pull constant; see applyGravity() for the math
  maxForce: 2400, // clamp: nothing accelerates faster than this, ever
  // RETUNE (final integration playtest): influence was 650 — the hole
  // dominated the whole arena, ate most of wave 1 (enemies + their shards)
  // before the player could engage, and bent cross-hole shots ~21°.
  // At 400 the hole is a LOCAL hazard: it eats what comes close, but
  // drifters/shards off-axis pass freely and the economy survives.
  influence: 400, // beyond this distance the hole does nothing (perf + feel)
  horizonR: 30, // event-horizon radius (visual disk is 80)
  playerMass: 0.45, // the ship is light: it feels the pull but fights it
  // RETUNE: enemy/shard mass 0.7/1.0 -> 0.5 -> 0.35 — slow drifters and
  // falling shards within ~150px still get eaten (the spectacle), but
  // the rest of the wave reaches the player instead of starving the
  // economy. (0.5 still ate 9/11 of wave 1 in ~5s: the wave cleared
  // with bank 11, below the 20 the cheapest upgrade costs. The wave
  // must last long enough to supply ~20 shards of rain + kill drops.)
  enemyMass: 0.35,
  // RETUNE: bullet/orb mass 1.0 -> 0.3 — a bullet passing at ~125px now
  // bends ~5° (visible, compensable with a small lead) instead of ~21°
  // (unhittable). The player and enemies keep their full pull.
  bulletMass: 0.3,
  orbMass: 0.3,
  // RETUNE (final integration): shardMass 0.5 -> 0.35 — rain shards are
  // the economy's main supply, and the hole was eating too many of them
  // before the player could collect or sweep them (wave-1 bank 14).
  shardMass: 0.35,
  beamBonus: 1.5, // beamed shards pay 1.5x — the risk premium
};

// --- Pillar 4 Part 2: new-enemy tuning --------------------------------------
// BOMBER: fuse 1.0s once armed, blast radius 120px, 3 damage to other
// enemies (kills a drifter/chaser/weaver/mini, wounds a spitter/splitter).
// SNIPER: 1.5s charge (laser sight), instant fire, 2.5s cooldown, bolt
// speed 900 px/s (crosses the arena in ~1.4s — dodgeable, but only by
// moving, which is the point).
export const BOMBER = { fuse: 1.0, radius: 120, damage: 3, trigger: 150 };
export const SNIPER = { charge: 1.5, cooldown: 2.5, boltSpeed: 900 };

// --- Pillar 4 Part 3: the active bomb ----------------------------------------
// cost 30 shards in the depot, max 3 carried, 10 damage to every enemy on
// screen (kills most, wounds the MAW's 26 HP).
export const BOMB = { cost: 30, max: 3, damage: 10 };
export const BEAM = {
  radius: 400, // shards within this radius are pulled while the beam is on
  pullSpeed: 620, // px/s toward the ship — faster than the magnet (420)
};

export const SCORE = {
  shard: 50,
  ember: 150,
  drifter: 100,
  chaser: 150,
  spitter: 200,
  bomber: 175,
  splitter: 250,
  mini: 75,
  sniper: 225,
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
    id: 'fire', name: 'RAPID FIRE', color: '#aefcff',
    desc: 'Fire rate +15% per level. More rounds downrange, faster.',
    costs: [35, 300, 500], max: 3,
  },
  {
    id: 'dmg', name: 'HEAVY ROUNDS', color: '#ff9d5e',
    desc: 'Bullet damage +1 per level. Drifters pop in one hit at level 2.',
    costs: [35, 300, 500], max: 3,
  },
  {
    id: 'mag', name: 'MAGNET COIL', color: '#ffe14d',
    desc: 'Pulls shards toward you always (+40% per level). No power-up needed.',
    costs: [20, 250, 450], max: 3,
  },
  {
    id: 'life', name: 'EXTRA HULL', color: '#ff6b9d',
    desc: '+1 life right now, up to the 5-life cap. Survive one more hit.',
    costs: [50, 450], max: 2,
  },
  {
    id: 'dash', name: 'SWIFT DASH', color: '#7dff5e',
    desc: 'Dash cooldown −25% per level. Dodge more, wait less.',
    costs: [35, 300], max: 2,
  },
];

// Shop card geometry — shared by the renderer (draw) and the game
// (click hit-testing) so the two can never drift apart.
export const SHOP_LAYOUT = {
  x0: 68, cardW: 216, cardH: 300, gap: 16, y: 168,
  btnW: 340, btnH: 54, btnY: 508,
  bombW: 340, bombH: 40, bombY: 630, // Pillar 4 Part 3: the bomb pill
};

// Ship skins — cosmetic only, never affect stats. The player cycles them
// with V or by clicking the skin panel in the HUD. The default (VOID) is
// the original cyan ship. drawShipIcon reads these fields.
// Player ship visual scale — the ship is drawn bigger than its hitbox
// (p.r = 14) so it reads at a glance. The hitbox stays 14 (gameplay);
// the muzzle, bullet spawn, aura and shield rings all follow the visual
// nose / scaled radius, so nothing spawns from inside the hull.
export const SHIP_SCALE = 1.25;
export const SKINS = [
  // `shape` is the hull silhouette — each skin is a DIFFERENT ship, not
  // just a recolor. interceptor = needle/delta (the original), gunboat =
  // bulky armored, dart = long thin needle, stealth = angular swept-forward.
  // `nose` is the nose-tip x in local coords (the muzzle / bullet origin).
  { id: 'void', name: 'VOID', shape: 'interceptor', nose: 27, hull: '#35f0ff', hullDark: '#0e7d99', hullLight: '#8ff8ff', core: '#e8feff', flame: '#ffb13d', flameGlow: '#ff7a3d', flameGlowRgba: 'rgba(255,122,61,0.35)', accent: '#35f0ff' },
  { id: 'ember', name: 'EMBER', shape: 'gunboat', nose: 22, hull: '#ff7a3d', hullDark: '#7a1e05', hullLight: '#ffc46b', core: '#fff3e0', flame: '#35f0ff', flameGlow: '#0e7d99', flameGlowRgba: 'rgba(53,240,255,0.35)', accent: '#ff7a3d' },
  { id: 'nova', name: 'NOVA', shape: 'dart', nose: 32, hull: '#ffd76a', hullDark: '#7a5c05', hullLight: '#fff3b0', core: '#fffbe0', flame: '#ff5d73', flameGlow: '#ff2e63', flameGlowRgba: 'rgba(255,93,115,0.35)', accent: '#ffd76a' },
  { id: 'spectre', name: 'SPECTRE', shape: 'stealth', nose: 26, hull: '#c86bff', hullDark: '#3d0a5c', hullLight: '#e0b3ff', core: '#f5e8ff', flame: '#7dffb0', flameGlow: '#1e9e5b', flameGlowRgba: 'rgba(125,255,176,0.35)', accent: '#c86bff' },
];

// HUD side panels (in-game only) — shared by the renderer (draw) and the
// game (skin click hit-testing) so the two can never drift apart.
// x aligns with the header margins (22 / VIEW.w-22); y clears the chips
// row (which ends at y=102) with a 10px gap.
// Skin panel: big preview of the current ship on top, then one row per
// skin (icon + name) — click a row to pick that skin directly. rowsY is
// the offset of the first row from the panel top, rowH the row height.
// HUD side panels — bottom corners (Bos 3 Dec 01:56 WIB: "taruh pojok
// bawah kanan kiri"). Skills bottom-left, skins bottom-right; both sit
// 22px off the edges, anchored to the bottom so the top stays clean.
// The dash bar + active power-up timers stack directly above their panel.
export const HUD_PANELS = {
  skills: { x: 22, y: VIEW.h - 22 - 142, w: 160, h: 142 },
  skin: { x: VIEW.w - 22 - 168, y: VIEW.h - 22 - 232, w: 168, h: 232, rowsY: 118, rowH: 24 },
};
