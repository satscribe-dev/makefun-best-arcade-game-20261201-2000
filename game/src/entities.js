// VOID HARVEST — entity factories. One job: build the things that fly.
// Plain objects only; the Game class owns all update/collision logic.
import { COLORS, GRAVITY, SNIPER } from './config.js';
import { intRange, pick, range } from './random.js';

// --- player ---------------------------------------------------------------
export function makePlayer(x, y) {
  return {
    kind: 'player',
    x, y, vx: 0, vy: 0,
    angle: -Math.PI / 2,
    r: 14,
    fireCd: 0,
    dashCd: 0,
    dashTime: 0,
    dashX: 0, dashY: 0,
    invuln: 0,
    shield: 0, // seconds of shield left
    spreadT: 0,
    magnetT: 0,
    slowT: 0,
    overdriveT: 0,
    muzzleT: 0, // seconds of muzzle flash left (Step 2)
    isHarvesting: false, // Pillar 3: holding the tractor beam (Space)
    alive: true,
    trail: [], // recent positions for the engine trail
  };
}

// --- pickups --------------------------------------------------------------
export function makeShard(rng, w, h, kind = 'star') {
  const ember = kind === 'ember';
  return {
    kind: 'shard',
    sub: kind,
    x: range(rng, 40, w - 40),
    y: -20,
    vx: range(rng, -24, 24),
    vy: range(rng, 46, 96),
    r: ember ? 12 : 9,
    value: ember ? 150 : 50,
    state: 'falling', // 'falling' | 'collecting' (Step 2 Bézier) — explicit now
    beamed: false, // true if the beam pulled it: +50% payout on touch
    rot: range(rng, 0, Math.PI * 2),
    vr: range(rng, -2.4, 2.4),
    pulse: range(rng, 0, Math.PI * 2),
    color: ember ? COLORS.ember : COLORS.shard,
  };
}

// --- Pillar 3: the black hole ------------------------------------------------
// NOT in the enemies array: it has no HP, no flash, no death. One object,
// owned by Game (game.blackhole), relocated every wave. The visual disk
// (r 80) is bigger than the event horizon (30) on purpose: the disk is the
// warning, the horizon is the danger.
export function makeBlackHole(rng, w, h) {
  return {
    kind: 'blackhole',
    x: w / 2,
    y: h / 2,
    r: GRAVITY.horizonR,
    spin: rng() * Math.PI * 2, // random starting angle for the arcs
  };
}

// --- enemies --------------------------------------------------------------
export function makeDrifter(rng, w, speedScale, big = false) {
  const r = big ? intRange(rng, 46, 58) : intRange(rng, 20, 34);
  return {
    kind: 'enemy', type: big ? 'maw' : 'drifter',
    x: range(rng, 60, w - 60), y: -50,
    vx: range(rng, -40, 40) * speedScale,
    vy: range(rng, 55, 105) * speedScale,
    r,
    hp: big ? 26 : 2,
    maxHp: big ? 26 : 2,
    rot: range(rng, 0, Math.PI * 2),
    vr: range(rng, -1.2, 1.2),
    verts: intRange(rng, 7, 10),
    seed: rng(),
    flash: 0,
    score: big ? 1000 : 100,
  };
}

export function makeChaser(rng, w, speedScale) {
  return {
    kind: 'enemy', type: 'chaser',
    x: pick(rng, [range(rng, 30, 90), range(rng, w - 90, w - 30)]),
    y: -40,
    vx: 0, vy: range(rng, 60, 110) * speedScale,
    r: 16,
    hp: 3, maxHp: 3,
    rot: 0, vr: 0,
    speed: range(rng, 150, 200) * speedScale,
    flash: 0,
    score: 150,
  };
}

export function makeWeaver(rng, w, speedScale) {
  return {
    kind: 'enemy', type: 'weaver',
    x: range(rng, 60, w - 60), y: -40,
    vx: range(rng, -60, 60),
    vy: range(rng, 130, 190) * speedScale,
    r: 13,
    hp: 2, maxHp: 2,
    rot: 0, vr: 0,
    speed: range(rng, 150, 210) * speedScale,
    seed: rng(),
    flash: 0,
    score: 175,
  };
}

export function makeSpitter(rng, w, speedScale) {
  return {
    kind: 'enemy', type: 'spitter',
    x: range(rng, 80, w - 80), y: -40,
    vx: range(rng, -30, 30),
    vy: range(rng, 40, 70) * speedScale,
    r: 18,
    hp: 4, maxHp: 4,
    rot: 0, vr: 0,
    fireCd: range(rng, 1.2, 2.2),
    hoverY: range(rng, 90, 200),
    flash: 0,
    score: 200,
  };
}

// --- Pillar 4 Part 2: new enemies ------------------------------------------
// Mass is gravity SUSCEPTIBILITY in this engine (applyGravity scales the
// pull by it): a HIGHER mass means the hole drags it harder. So the
// "light" Bomber gets a high mass (0.6) and the "heavy" Splitter a low
// one (0.18). Do not "fix" this backwards.
export function makeBomber(rng, w, speedScale) {
  return {
    kind: 'enemy', type: 'bomber',
    x: range(rng, 60, w - 60), y: -40,
    vx: 0, vy: range(rng, 60, 100) * speedScale,
    r: 15,
    hp: 2, maxHp: 2,
    rot: 0, vr: 0,
    speed: range(rng, 180, 240) * speedScale, // fast chase
    wob: rng() * Math.PI * 2, // wobble phase (sine drift)
    fuse: -1, // -1 = not armed; >= 0 = arming countdown (seconds left)
    mass: 0.6, // "light" — the hole yanks it hard
    seed: rng(),
    flash: 0,
    score: 175,
  };
}

export function makeSplitter(rng, w, speedScale) {
  return {
    kind: 'enemy', type: 'splitter',
    x: range(rng, 80, w - 80), y: -40,
    vx: 0, vy: range(rng, 40, 60) * speedScale,
    r: 24, // big, tanky
    hp: 8, maxHp: 8,
    rot: 0, vr: 0,
    speed: range(rng, 50, 70) * speedScale, // slow crawl
    mass: 0.18, // "heavy" — the hole barely moves it
    seed: rng(),
    flash: 0,
    score: 250,
  };
}

// Minis are NOT wave-spawned — killEnemy() creates them at the splitter's
// location. Takes (x, y) directly, not a spawn position.
export function makeMiniSplitter(rng, x, y, speedScale) {
  return {
    kind: 'enemy', type: 'mini',
    x, y,
    vx: 0, vy: 0,
    r: 11, // half the big one's size
    hp: 2, maxHp: 2,
    rot: 0, vr: 0,
    speed: range(rng, 140, 190) * speedScale, // 1.5x the big one's speed
    mass: 0.55, // "light" — the hole drags the minis hard
    seed: rng(),
    flash: 0,
    score: 75,
  };
}

export function makeSniper(rng, w, h, speedScale) {
  // Spawns on an edge — top, left, or right. Never the bottom (that is
  // where the player spawns). It locks that position: it does not drift,
  // and the hole does not move it (anchored — see updateEnemies).
  const edge = Math.floor(rng() * 3); // 0 top, 1 left, 2 right
  let x, y;
  if (edge === 0) { x = range(rng, 80, w - 80); y = 60; }
  else if (edge === 1) { x = 40; y = range(rng, 120, h - 200); }
  else { x = w - 40; y = range(rng, 120, h - 200); }
  return {
    kind: 'enemy', type: 'sniper',
    x, y,
    vx: 0, vy: 0,
    r: 14,
    hp: 3, maxHp: 3,
    rot: 0, vr: 0,
    state: 'charge', // 'charge' -> fire -> 'cooldown' -> 'charge'
    stateT: SNIPER.charge, // seconds left in the current state
    aimX: x, aimY: y, // laser target (tracks the player while charging)
    mass: 0.05, // anchored — effectively no gravity (also exempted in updateEnemies)
    seed: rng(),
    flash: 0,
    score: 225,
  };
}

export function makeOrb(x, y, tx, ty, speed = 230) {
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy) || 1;
  return {
    kind: 'orb',
    x, y,
    vx: (dx / d) * speed,
    vy: (dy / d) * speed,
    r: 7,
    life: 6,
  };
}

export function makeBullet(x, y, angle, speed = 760) {
  return {
    kind: 'bullet',
    x, y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: 5,
    life: 1.1,
    dmg: 1, // Pillar 4 Part 3: damage multiplier, set at fire time by
    // updatePlayer (a normal bullet = bulletDamage(), a shotgun pellet =
    // bulletDamage() * 0.75). Defaults to 1 so a bare makeBullet is safe.
    shotgun: false, // Pillar 4 Part 3: true for a PLASMA SHOTGUN pellet
  };
}

// --- power-ups ------------------------------------------------------------
export const POWERUP_KINDS = ['spread', 'shield', 'magnet', 'slow', 'life', 'overdrive'];
export const POWERUP_LABEL = {
  spread: 'TRIPLE SHOT',
  shield: 'SHIELD',
  magnet: 'MAGNET',
  slow: 'SLOW TIME',
  life: '+1 LIFE',
  overdrive: 'OVERDRIVE',
};
export const POWERUP_COLOR = {
  spread: COLORS.powerSpread,
  shield: COLORS.powerShield,
  magnet: COLORS.powerMagnet,
  slow: COLORS.powerSlow,
  life: COLORS.powerLife,
  overdrive: COLORS.overdrive,
};

export function makePowerup(rng, x, y, kind = null) {
  const k = kind || pick(rng, ['spread', 'shield', 'magnet', 'slow', 'spread', 'shield', 'magnet', 'overdrive']);
  return {
    kind: 'powerup',
    sub: k,
    x, y,
    vx: range(rng, -15, 15),
    vy: range(rng, 30, 55),
    r: 15,
    rot: 0,
    label: POWERUP_LABEL[k],
    color: POWERUP_COLOR[k],
  };
}

// --- particle pool ----------------------------------------------------------
// WHY A POOL: the old code did `parts.push(makeParticle(...))` per particle
// (34 per kill, 70 per MAW) plus `particles.filter()` every frame. That is
// two allocations per particle per frame — exactly the GC spikes that show
// up as micro-stutters mid-wave. The pool pre-allocates 500 plain objects
// once at startup; spawn/update/draw only ever WRITE fields. Zero
// allocation during gameplay, forever. 500 is generous: a MAW kill (70) +
// a wave-clear burst + shard sparkles rarely exceed ~250 live at once.
// If it ever fills, spawn() overwrites the oldest — a dropped ember is
// invisible, a GC pause is not.
export function createParticlePool(size = 500) {
  const items = [];
  for (let i = 0; i < size; i++) {
    // life <= 0 means "dead / free slot". All other fields are scratch.
    items.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, color: '#fff' });
  }
  return {
    items,
    cursor: 0, // ring pointer — next slot to try first
    // Write one particle into a dead slot. Returns false only if the pool
    // is genuinely full (then the caller may overwrite or drop — never throw).
    spawn(x, y, color, speed = 220, life = 0.6, size = 3) {
      for (let k = 0; k < items.length; k++) {
        const pt = items[(this.cursor + k) % items.length];
        if (pt.life <= 0) {
          const a = Math.random() * Math.PI * 2;
          const s = speed * (0.3 + Math.random() * 0.7);
          pt.x = x; pt.y = y;
          pt.vx = Math.cos(a) * s;
          pt.vy = Math.sin(a) * s;
          pt.life = life; pt.maxLife = life;
          pt.size = size * (0.6 + Math.random() * 0.8);
          pt.color = color;
          this.cursor = (this.cursor + k + 1) % items.length;
          return true;
        }
      }
      return false; // pool full — drop it, don't grow
    },
    // Pillar 3: write ONE particle with an explicit velocity (suction
    // stream into the hole). Same slot discipline as spawn() — a dead
    // slot, or false when the pool is full.
    spawnDirected(x, y, vx, vy, color, life = 0.8, size = 3) {
      for (let k = 0; k < items.length; k++) {
        const pt = items[(this.cursor + k) % items.length];
        if (pt.life <= 0) {
          pt.x = x; pt.y = y;
          pt.vx = vx; pt.vy = vy;
          pt.life = life; pt.maxLife = life;
          pt.size = size;
          pt.color = color;
          this.cursor = (this.cursor + k + 1) % items.length;
          return true;
        }
      }
      return false;
    },
    // Same signature as the old free function, so call sites barely change.
    burst(x, y, color, n, speed = 240, life = 0.6, size = 3) {
      for (let i = 0; i < n; i++) this.spawn(x, y, color, speed, life, size);
    },
    // In-place integration. No filter, no new array — dead particles are
    // just skipped by draw(). Friction 0.98/frame is the old value, kept.
    update(dt) {
      for (let i = 0; i < items.length; i++) {
        const pt = items[i];
        if (pt.life <= 0) continue;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.98;
        pt.vy *= 0.98;
        pt.life -= dt;
      }
    },
    // Free every slot (run start / staged-shot wipe). No allocation.
    clear() {
      for (let i = 0; i < items.length; i++) items[i].life = 0;
      this.cursor = 0;
    },
  };
}

export function makeFloater(x, y, text, color, size = 16) {
  return { kind: 'floater', x, y, vy: -46, life: 1.1, text, color, size };
}

// --- shared helpers -------------------------------------------------------
export function circleHit(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const rr = a.r + b.r;
  return dx * dx + dy * dy < rr * rr;
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? v : v;
}
