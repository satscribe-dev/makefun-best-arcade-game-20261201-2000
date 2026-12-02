// VOID HARVEST — the game itself. One job: rules, state, and the update loop.
// States: title → playing → shop → playing → over. P pauses.
import {
  BOMB, BOMBER, BRAVE_RADIUS, COLORS, COMBO_MAX, COMBO_WINDOW, GRAVITY, BEAM,
  HUD_PANELS, MAX_LIVES, PLAYER, SCORE, SHIP_SCALE, SHOP_ITEMS, SHOP_LAYOUT, SKINS, SNIPER, VIEW,
} from './config.js';
import {
  circleHit, clamp, createParticlePool, makeBlackHole, makeBomber, makeBullet,
  makeChaser, makeDrifter, makeFloater, makeMiniSplitter, makeOrb, makePlayer,
  makePowerup, makeShard, makeSniper, makeSplitter, makeSpitter, makeWeaver,
} from './entities.js';
import { buildQueue, rollMutation, waveName, wavePlan } from './waves.js';
import { chance, liveRng, range } from './random.js';
import { Renderer } from './render.js';
import { Sfx } from './audio.js';
import { Input } from './input.js';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    // HD: 2x internal supersampling — the backing store is 2560x1440 while
    // the CSS box stays 1280x720, so the browser downscales and every edge,
    // glow and glyph renders visibly sharper. No network, no extra draw
    // calls; all game code keeps working in 1280x720 logical space.
    const HD = 2;
    canvas.width = VIEW.w * HD;
    canvas.height = VIEW.h * HD;
    this.ctx = canvas.getContext('2d');
    this.ctx.setTransform(HD, 0, 0, HD, 0, 0);
    this.renderer = new Renderer(this.ctx);
    this.input = new Input(canvas);
    this.sfx = new Sfx();
    this.rng = liveRng();
    this.time = 0;
    this.state = 'title';
    this.shotMode = false;
    this.best = 0;
    try {
      this.best = Number(window.localStorage.getItem('void-harvest-best') || 0) || 0;
    } catch { /* storage may be unavailable; best just stays 0 */ }
    // Ship skin — a player preference, NOT run state, so it lives on the
    // game (not in resetRun) and persists across runs via localStorage.
    // cycleSkin() / selectSkin() are the only writers.
    this.skinIdx = 0;
    try {
      const saved = Number(window.localStorage.getItem('void-harvest-skin') || 0) || 0;
      if (saved >= 0 && saved < SKINS.length) this.skinIdx = saved;
    } catch { /* storage may be unavailable; skin just stays VOID */ }
    this.skinMouseDown = false;
    this.skinPressActive = false;
    // Step 2: the particle pool is created ONCE here. resetRun() only
    // clears it — the 500 objects are never re-allocated per run.
    this.particles = createParticlePool(500);
    this.resetRun();
  }

  // Cycle to the next ship skin (V key or clicking the HUD skin panel
  // outside a skin row). Cosmetic only — no stat change. Persists
  // across runs.
  cycleSkin() {
    this.selectSkin((this.skinIdx + 1) % SKINS.length);
  }

  // Pick a skin directly (clicking its row in the HUD skin panel).
  // Same persistence + floater + blip as cycleSkin; a no-op when the
  // clicked row is already the current skin.
  selectSkin(idx) {
    if (idx === this.skinIdx) return;
    this.skinIdx = idx;
    try {
      window.localStorage.setItem('void-harvest-skin', String(this.skinIdx));
    } catch { /* storage may be unavailable; the skin still changes now */ }
    this.floaters.push(makeFloater(VIEW.w / 2, VIEW.h - 120, `SKIN: ${SKINS[this.skinIdx].name}`, COLORS.gold, 16));
    this.sfx.blip(660, 880, 0.08, 'sine', 0.5);
  }

  resetRun() {
    this.player = makePlayer(VIEW.w / 2, VIEW.h - 130);
    this.score = 0;
    this.displayScore = 0;
    this.lives = 3;
    this.wave = 0;
    this.combo = 0;
    this.comboT = 0;
    this.maxCombo = 0;
    this.kills = 0;
    this.collected = 0;
    this.brave = 0;
    this.bullets = [];
    this.enemies = [];
    this.shards = [];
    this.orbs = [];
    this.powerups = [];
    this.particles.clear(); // pool, pre-allocated in the constructor — never reassigned
    this.floaters = [];
    this.spawnQueue = [];
    this.waveTotal = 0;
    this.spawnT = 0;
    this.shardT = 0;
    this.bannerT = 0;
    this.bannerText = '';
    this.objective = '';
    // --- Pillar 1: juice state ---------------------------------------------
    // Trauma (0..1) drives screen shake. Squared falloff is deliberate: a
    // trauma of 0.2 barely moves the camera, 1.0 slams it.
    this.trauma = 0;
    this.shakeT = 0; // noise clock — advances even during hit stop, so the
                     // screen keeps trembling while the world is frozen
    // Hit stop: seconds of frozen simulation. Decremented by rawDt (real
    // time), never by the scaled dt, so it works identically in slow-mo.
    this.hitStopT = 0;
    this.flashT = 0; // combo tier-up screen flash, decays in update()
    // Shard fly-to-UI: the HUD chip the shards fly toward — Pillar 2 moved
    // the chip into the top bar, so the target is the top-bar pill center
    // (drawHud stores the live center on game every frame; this is only
    // the fallback before the first HUD draw).
    this.shardUiTarget = { x: VIEW.w - 97, y: 23 };
    this.shardPopT = 0;
    // --- Pillar 2: UI state -------------------------------------------------
    // Hover is VISUAL only — it never changes shopSel (keyboard selection
    // stays independent). -1 = nothing hovered; 0-4 = card, 5 = CONTINUE.
    this.shopHover = -1;
    // Per-element scale, lerped toward 1.05 when hovered/selected, 1.0 else.
    // Seven slots: 5 cards + CONTINUE + BOMB (row 6). Numbers, never
    // objects — no allocation.
    this.cardScale = [1, 1, 1, 1, 1, 1, 1];
    // Boss ghost bar: 1.0 = full. Lerps toward real HP at 2.0/s (full bar
    // catches up in 0.5s). Reset to 1 whenever no MAW is alive.
    this.bossGhost = 1;
    // Game-over count-up: 0 → score over 1.0s, eased. Set in gameOver().
    this.overScore = 0;
    this.overT = 0;
    // --- Pillar 3: black hole + tractor beam --------------------------------
    // Wave 1: the hole sits dead center. startWave() relocates it on
    // every later wave. Created here (not in the constructor) so a new
    // run always starts with a fresh, centered hole.
    this.blackhole = makeBlackHole(this.rng, VIEW.w, VIEW.h);
    this.spaceArmed = false; // Space must be released once after run start
    this.bhSpawnT = 0; // suction-particle timer
    // Death sequence (Step 3): zoom center + slow-mo/flash timers.
    this.deathX = 0;
    this.deathY = 0;
    this.deathSlowmoT = 0;
    this.deathFlashT = 0;
    this.clearT = 0;
    this.runTime = 0;
    this.slowmo = 1;
    this.debris = []; // drifting rocks — visual life, no collision
    this.meteors = []; // occasional background streaks
    this.debrisT = 0;
    this.meteorT = 4;
    this.lastSpawnX = null;
    this.lastSpawnType = null;
    this.waveTime = 0; // seconds since this wave started (HUD wave timer)
    this.streak = 0; // kills since last damage (HUD kill-streak)
    this.stats = { shots: 0, hits: 0 };
    // Iter-5: between-wave economy + per-wave variety.
    this.bank = 0; // spendable shards (collected minus spent)
    this.spent = 0;
    this.upg = { fire: 0, dmg: 0, mag: 0, life: 0, dash: 0 };
    // Pillar 4 Part 3: the bomb (starts at 1, max 3) and the weapon
    // evolution flag (once per run — set the first time both RAPID FIRE
    // and HEAVY ROUNDS hit max).
    this.bombs = 1;
    this.weaponEvolved = false;
    this.mutation = null; // this wave's rolled mutation (null on wave 1)
    this.nextMutation = null; // rolled in the shop, previewed before the wave
    this.shopSel = 0; // 0..4 = upgrade card, 5 = CONTINUE, 6 = BOMB
    this.shopMouseDown = false;
    this.mutationsSeen = 0;
    this.upgradesBought = []; // names, for the game-over run report
    // Pillar 4 Part 2: enemies the bomber's blast kills. Collected during
    // updateEnemies (never killEnemy() mid-iteration — it splices the
    // array being iterated) and processed after the loop. Cleared every
    // frame (length = 0 reuses the same array — no allocation).
    this.chainKills = [];
  }

  start() {
    this.resetRun();
    this.state = 'playing';
    this.startWave(1);
    this.sfx.unlock();
    this.sfx.waveHorn();
  }

  startWave(n, mutation = null) {
    this.wave = n;
    // Pillar 4 Part 3: a bomb restocks on every wave clear. startWave is
    // called for wave 1 too, so the n > 1 guard keeps the run starting
    // at 1 bomb (not 2).
    if (n > 1) this.bombs = Math.min(BOMB.max, this.bombs + 1);
    const plan = wavePlan(n, mutation);
    this.plan = plan;
    this.mutation = plan.mutation;
    if (plan.mutation) this.mutationsSeen += 1;
    this.spawnQueue = buildQueue(plan, this.rng);
    this.waveTotal = plan.total;
    this.spawnT = 0.4;
    this.shardT = 0.2;
    this.bannerText = plan.name;
    this.objective = plan.objective;
    this.bannerT = 2.4;
    this.clearT = 0;
    this.waveTime = 0;
    // Opening squad: the first six queued enemies arrive at once — wave 1
    // opens with 6+ hostiles on screen, not a one-by-one trickle.
    let opened = 0;
    while (this.spawnQueue.length > 0 && opened < 6) {
      this.spawnOne(this.spawnQueue.shift());
      opened++;
    }
    // Pillar 3, Part 2: the hole relocates every wave — the arena's
    // gravity center is never the same twice. Wave 1 keeps the center
    // (the default); waves 2+ wander inside a safe box (never on top of
    // the player's spawn, never under the HUD).
    if (n > 1) {
      this.blackhole = makeBlackHole(this.rng, VIEW.w, VIEW.h);
      this.particles.burst(this.blackhole.x, this.blackhole.y, '#b45cff', 24, 240, 0.7, 4);
    }
  }

  // --- Iter-5: shop + upgrades --------------------------------------------
  // Wave clear opens the SUPPLY DEPOT instead of jumping straight to the
  // next wave. The next wave's mutation is rolled HERE so the shop can
  // preview it ("NEXT: WAVE 4 — SWIFT").
  openShop() {
    // Step 2: pay out shards already flying to the HUD first — they were
    // earned, and the sweep below must not double-count them.
    this.flushCollectingShards();
    // Iter-6: sweep uncollected field shards into the bank — shards the
    // player already earned don't vanish when the depot opens. Bank-only
    // (no score, no combo): the currency is preserved, the score is not
    // inflated for shards never flown to.
    for (const s of this.shards) {
      this.collected += 1;
      this.bank += 1;
    }
    this.shards.length = 0;
    this.state = 'shop';
    this.shopSel = 0;
    // (A1) shop-entry auto-buy fix: the player is usually still HOLDING
    // the mouse button from firing when the wave clears. The click
    // detector in handleKeys treats a held button as a fresh click on the
    // shop's first frame, buying whatever card (or CONTINUE) sits under
    // the cursor. Seeding shopMouseDown=true makes the held button
    // "already seen" — only a genuinely NEW press after release can buy.
    this.shopMouseDown = true;
    this.nextMutation = rollMutation(this.wave + 1, this.rng);
    this.sfx.powerup();
  }

  shopContinue() {
    this.state = 'playing';
    this.spaceArmed = false; // Pillar 3: re-arm the beam for the new wave
    const mut = this.nextMutation;
    this.nextMutation = null;
    this.startWave(this.wave + 1, mut);
    this.sfx.waveHorn();
  }

  buyUpgrade(id) {
    const item = SHOP_ITEMS.find((s) => s.id === id);
    if (!item) return false;
    const level = this.upg[id];
    if (level >= item.max) return false;
    const cost = item.costs[level];
    if (this.bank < cost) return false;
    this.bank -= cost;
    this.spent += cost;
    this.upg[id] += 1;
    if (id === 'life') this.lives = Math.min(MAX_LIVES, this.lives + 1);
    this.upgradesBought.push(item.name);
    this.sfx.powerup();
    return true;
  }

  // Effective stats with shop upgrades applied (base values live in config).
  fireRate() {
    return PLAYER.fireRate * Math.pow(0.85, this.upg.fire);
  }

  bulletDamage() {
    return 1 + this.upg.dmg;
  }

  dashCooldown() {
    return PLAYER.dashCooldown * Math.pow(0.75, this.upg.dash);
  }

  magnetRadius() {
    // MAGNET COIL pulls shards always (no power-up needed); the power-up
    // magnet uses the full coil-boosted radius.
    if (this.player.magnetT > 0) return PLAYER.magnetR * Math.pow(1.4, this.upg.mag);
    return this.upg.mag > 0 ? 95 * Math.pow(1.4, this.upg.mag) : 0;
  }

  // Spawn one queued enemy. Consecutive drifters arrive in a loose cluster
  // (a squad formation), not scattered at random.
  spawnOne(type) {
    const plan = this.plan;
    let e = null;
    if (type === 'drifter') e = makeDrifter(this.rng, VIEW.w, plan.speedScale);
    else if (type === 'chaser') e = makeChaser(this.rng, VIEW.w, plan.speedScale);
    else if (type === 'spitter') e = makeSpitter(this.rng, VIEW.w, plan.speedScale);
    else if (type === 'weaver') e = makeWeaver(this.rng, VIEW.w, plan.speedScale);
    else if (type === 'maw') e = makeDrifter(this.rng, VIEW.w, plan.speedScale, true);
    // Pillar 4 Part 2: the new types. The sniper needs the height too
    // (it spawns on the top/left/right edges).
    else if (type === 'bomber') e = makeBomber(this.rng, VIEW.w, plan.speedScale);
    else if (type === 'splitter') e = makeSplitter(this.rng, VIEW.w, plan.speedScale);
    else if (type === 'sniper') e = makeSniper(this.rng, VIEW.w, VIEW.h, plan.speedScale);
    if (!e) return;
    // Iter-5: the wave mutation scales enemy HP for real (ARMORED = +60%).
    const hpMul = plan.hpMul || 1;
    if (hpMul !== 1) {
      e.maxHp = Math.max(1, Math.round(e.maxHp * hpMul));
      e.hp = e.maxHp;
    }
    if (type === 'drifter' && this.lastSpawnType === 'drifter' && this.lastSpawnX != null) {
      e.x = clamp(this.lastSpawnX + range(this.rng, -170, 170), 60, VIEW.w - 60);
    }
    this.enemies.push(e);
    this.lastSpawnX = e.x;
    this.lastSpawnType = type;
  }

  // --- scoring ------------------------------------------------------------
  addScore(n, x, y, label) {
    this.score += n;
    if (label) this.floaters.push(makeFloater(x, y, label, COLORS.gold, 16));
  }

  bumpCombo() {
    const before = this.combo;
    this.combo = Math.min(this.combo + 1, 99);
    this.comboT = COMBO_WINDOW;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    // Combo tier-up: every 5th chain flashes the screen gold + a big floater.
    if (this.combo % 5 === 0 && this.combo > before) {
      this.flashT = 0.35;
      this.floaters.push(makeFloater(VIEW.w / 2, 200, `COMBO x${this.combo}!`, COLORS.gold, 26));
    }
  }

  comboMult() {
    return 1 + Math.min(this.combo, COMBO_MAX * 10) * 0.1 > COMBO_MAX
      ? COMBO_MAX
      : 1 + Math.min(this.combo, COMBO_MAX * 10) * 0.1;
  }

  // --- Pillar 1, Step 1: trauma shake + hit stop ---------------------------
  // Add trauma, clamped. Call sites pass small numbers for routine events
  // and big ones for rare events — the square law does the rest.
  addTrauma(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  // Freeze the simulation for `seconds` (0.03–0.05 is the sweet spot).
  // The next update() calls return early until this drains.
  addHitStop(seconds) {
    // Take the max, don't add: two kills on the same frame shouldn't stack
    // into a 0.1s freeze — that reads as a stutter, not an impact.
    this.hitStopT = Math.max(this.hitStopT, seconds);
  }

  // --- main update ----------------------------------------------------------
  update(rawDt) {
    this.time += rawDt;
    this.shakeT += rawDt;

    // --- Pillar 2: UI interpolation — runs FIRST, before the hit-stop
    // check, on rawDt. Hit stop freezes the world, never the UI.
    this.updateUi(rawDt);

    // --- Pillar 3: the black hole is environment, not simulation — its
    // spin and its suction stream keep animating during hit stop.
    this.blackhole.spin += rawDt * 0.6;
    this.bhSpawnT -= rawDt;
    if (this.bhSpawnT <= 0) {
      this.bhSpawnT = 0.12;
      this.spawnSuctionParticles();
    }

    // --- Hit stop (Step 1): freeze the WORLD, not the presentation.
    // render() still runs every frame and audio keeps playing, so the
    // freeze reads as an impact beat, not a crash. Checked FIRST so a
    // death hit-stop resolves before the slow-mo sequence begins.
    if (this.hitStopT > 0) {
      this.hitStopT -= rawDt;
      return;
    }

    const p = this.player;
    // Slow-time power-up scales the whole world's clock.
    this.slowmo = p.slowT > 0 ? 0.45 : 1;
    const dt = Math.min(rawDt, 0.05) * this.slowmo;

    if (this.bannerT > 0) this.bannerT -= rawDt;
    // Trauma decays linearly (~0.8s from full to zero). Linear decay of a
    // squared magnitude feels like a fast punch with a soft tail.
    if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - rawDt * 1.25);
    if (this.flashT > 0) this.flashT = Math.max(0, this.flashT - rawDt);
    if (this.shardPopT > 0) this.shardPopT = Math.max(0, this.shardPopT - rawDt);
    if (this.comboT > 0) {
      this.comboT -= rawDt;
      if (this.comboT <= 0) this.combo = 0;
    }
    // Score counts up toward the real total — the HUD always moves.
    this.displayScore += (this.score - this.displayScore) * Math.min(1, rawDt * 10);
    if (this.score - this.displayScore < 1) this.displayScore = this.score;

    // --- Death sequence (Step 3): the world runs at 15% speed for 1.5s
    // while the camera zooms in and the flash fades. No player input, no
    // spawning, no wave-clear — only the world drifting in slow motion.
    // Then the real game-over screen takes over.
    if (this.state === 'dying') {
      this.deathSlowmoT -= rawDt;
      this.deathFlashT = Math.max(0, this.deathFlashT - rawDt / 1.5);
      const sdt = Math.min(rawDt, 0.05) * 0.15; // death scale REPLACES slow-time (0.45 * 0.15 would nearly stop the world)
      this.updateDebris(sdt);
      this.updateBullets(sdt);
      this.updateEnemies(sdt);
      this.updateShards(sdt);
      this.updateOrbs(sdt);
      this.updatePowerups(sdt);
      this.updateParticles(sdt);
      this.updateFloaters(sdt);
      if (this.deathSlowmoT <= 0) this.gameOver();
      return;
    }

    if (this.state !== 'playing') {
      this.updateAmbient(dt);
      return;
    }
    this.runTime += rawDt;
    this.waveTime += rawDt;

    this.updatePlayer(dt, rawDt);
    this.updateSpawning(dt);
    this.updateDebris(dt);
    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.updateShards(dt);
    this.updateOrbs(dt);
    this.updatePowerups(dt);
    this.updateParticles(dt);
    this.updateFloaters(dt);
    this.checkWaveClear(dt);
  }

  // Title / game-over backdrop keeps drifting so the screens feel alive.
  updateAmbient(dt) {
    for (const s of this.shards) {
      s.y += s.vy * dt * 0.4;
      s.rot += s.vr * dt;
      if (s.y > VIEW.h + 30) {
        s.y = -20;
        s.x = range(this.rng, 40, VIEW.w - 40);
      }
    }
    this.updateParticles(dt);
    this.updateFloaters(dt);
    if (this.state === 'title' && this.shards.length < 14) {
      this.shards.push(makeShard(this.rng, VIEW.w, VIEW.h, chance(this.rng, 0.15) ? 'ember' : 'star'));
    }
    this.updateDebris(dt);
  }

  // Drifting rocks (visual only, no collision) + occasional meteors streaking
  // across the background — the void never sits still.
  updateDebris(dt) {
    this.debrisT -= dt;
    if (this.debrisT <= 0 && this.debris.length < 12) {
      this.debrisT = range(this.rng, 0.5, 1.2);
      this.debris.push({
        x: range(this.rng, 0, VIEW.w), y: -30,
        r: range(this.rng, 6, 16),
        vx: range(this.rng, -12, 12), vy: range(this.rng, 18, 42),
        rot: range(this.rng, 0, Math.PI * 2), vr: range(this.rng, -0.6, 0.6),
        verts: 6 + Math.floor(this.rng() * 3), seed: this.rng(),
      });
    }
    for (const d of this.debris) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += d.vr * dt;
      if (d.y > VIEW.h + 30) {
        d.y = -30;
        d.x = range(this.rng, 0, VIEW.w);
      }
    }
    this.meteorT -= dt;
    if (this.meteorT <= 0) {
      this.meteorT = range(this.rng, 6, 12);
      const fromLeft = this.rng() < 0.5;
      this.meteors.push({
        x: fromLeft ? -40 : VIEW.w + 40,
        y: range(this.rng, 60, 300),
        vx: (fromLeft ? 1 : -1) * range(this.rng, 420, 620),
        vy: range(this.rng, 120, 220),
        life: range(this.rng, 1.2, 1.8),
      });
    }
    for (const m of this.meteors) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt;
    }
    this.meteors = this.meteors.filter((m) => m.life > 0);
  }

  // --- Pillar 3: gravity ------------------------------------------------------
  // Pure math, no state writes on the hole: f = G * mass / d², clamped.
  // The squared early-out (d² > influence²) skips the sqrt for everything
  // far away — most entities, most frames. Deterministic: no rng, no
  // Math.random, so replays and staged shots behave identically.
  applyGravity(e, dt, mass) {
    const bh = this.blackhole;
    const dx = bh.x - e.x, dy = bh.y - e.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > GRAVITY.influence * GRAVITY.influence || d2 < 1) return;
    const d = Math.sqrt(d2);
    const f = Math.min(GRAVITY.maxForce, (GRAVITY.G * mass) / d2);
    e.vx += (dx / d) * f * dt;
    e.vy += (dy / d) * f * dt;
  }

  // Suction stream: 2 particles per 0.12s, spawned on a ring at r 100-140
  // with an inward + tangential velocity — they spiral into the hole.
  // 2 per 0.12s = ~17/s, each living 0.8s: ~14 alive at once. Cheap.
  spawnSuctionParticles() {
    const bh = this.blackhole;
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 100 + Math.random() * 40;
      const x = bh.x + Math.cos(a) * r;
      const y = bh.y + Math.sin(a) * r;
      const inward = 260 + Math.random() * 120;
      const tang = 140 + Math.random() * 80;
      const vx = -Math.cos(a) * inward - Math.sin(a) * tang;
      const vy = -Math.sin(a) * inward + Math.cos(a) * tang;
      this.particles.spawnDirected(x, y, vx, vy, '#b45cff', 0.8, 2.5);
    }
  }

  updatePlayer(dt, rawDt) {
    const p = this.player;
    const input = this.input;
    if (!p.alive) return;

    // Timers tick on real time.
    for (const k of ['fireCd', 'dashCd', 'invuln', 'shield', 'spreadT', 'magnetT', 'slowT', 'overdriveT', 'muzzleT']) {
      if (p[k] > 0) p[k] -= rawDt;
    }
    if (p.dashTime > 0) p.dashTime -= rawDt;

    // Pillar 3, Part 1: Space is the tractor beam. Arming rule: Space must
    // be released once after a run/wave starts, so a player holding Space
    // through the title screen doesn't open wave 1 with the beam on and
    // the gun silent. (shopContinue() re-arms per wave.)
    if (!this.spaceArmed && !input.down(' ')) this.spaceArmed = true;
    p.isHarvesting = this.spaceArmed && input.down(' ') && this.state === 'playing';

    // Aim at the mouse; movement with WASD/arrows.
    p.angle = Math.atan2(input.mouse.y - p.y, input.mouse.x - p.x);
    const mv = input.moveVector();
    if (p.dashTime > 0) {
      p.vx = p.dashX * PLAYER.dashSpeed;
      p.vy = p.dashY * PLAYER.dashSpeed;
    } else {
      p.vx += mv.x * PLAYER.accel * dt;
      p.vy += mv.y * PLAYER.accel * dt;
      const drag = Math.pow(PLAYER.drag, dt * 60);
      p.vx *= drag;
      p.vy *= drag;
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > PLAYER.maxSpeed) {
        p.vx = (p.vx / sp) * PLAYER.maxSpeed;
        p.vy = (p.vy / sp) * PLAYER.maxSpeed;
      }
    }
    p.x = clamp(p.x + p.vx * dt, 20, VIEW.w - 20);
    p.y = clamp(p.y + p.vy * dt, 84, VIEW.h - 20);
    if (p.x <= 20 || p.x >= VIEW.w - 20) p.vx = 0;
    if (p.y <= 84 || p.y >= VIEW.h - 20) p.vy = 0;

    // Pillar 3, Part 2: the hole pulls the ship, and touching the horizon
    // hurts. The invuln guard is load-bearing: damagePlayer() has NO
    // invuln guard of its own (its callers guard), so without it the
    // horizon would eat all 3 lives in 3 frames. One hit + a 600 px/s
    // knockback away from the center, then the invuln window blocks the
    // chain while the knockback carries the ship clear.
    // EJECT (playtest finding, final integration): a 600 px/s knockback
    // alone CANNOT escape the hole — gravity at the horizon is ~1080
    // px/s² (clamped), so the ship is sucked straight back in and dies
    // on the next touch after invuln expires. The hit therefore also
    // throws the ship 200px clear of the hole along the knockback
    // direction (clamped to the arena). At 200px the pull is ~135 px/s²
    // and the ship's thrust beats it comfortably.
    this.applyGravity(p, dt, GRAVITY.playerMass);
    const bh = this.blackhole;
    const dbh = Math.hypot(bh.x - p.x, bh.y - p.y);
    if (p.invuln <= 0 && dbh < GRAVITY.horizonR + p.r) {
      this.damagePlayer(bh.x, bh.y);
      const kd = Math.hypot(p.x - bh.x, p.y - bh.y) || 1;
      const ex = kd > 1 ? (p.x - bh.x) / kd : 0;
      const ey = kd > 1 ? (p.y - bh.y) / kd : -1;
      p.x = clamp(bh.x + ex * 200, 20, VIEW.w - 20);
      p.y = clamp(bh.y + ey * 200, 84, VIEW.h - 20);
      p.vx = ex * 600;
      p.vy = ey * 600;
    }

    // Dash: a burst of speed plus brief invulnerability, on a cooldown.
    if (input.dashing && p.dashCd <= 0 && p.dashTime <= 0) {
      const dx = mv.x !== 0 || mv.y !== 0 ? mv.x : Math.cos(p.angle);
      const dy = mv.x !== 0 || mv.y !== 0 ? mv.y : Math.sin(p.angle);
      const d = Math.hypot(dx, dy) || 1;
      p.dashX = dx / d;
      p.dashY = dy / d;
      p.dashTime = PLAYER.dashTime;
      p.dashCd = this.dashCooldown();
      p.invuln = Math.max(p.invuln, 0.25);
      this.particles.burst(p.x, p.y, COLORS.ship, 10, 200, 0.4, 3);
      this.sfx.dash();
    }

    // Trail for the engine glow.
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 14) p.trail.shift();

    // Fire toward the mouse; triple shot while the power-up lasts.
    // OVERDRIVE: ~2x fire rate and faster rounds. RAPID FIRE shop upgrade
    // stacks on top (fireRate() applies the upgrade multiplier).
    // Pillar 3: while the beam is on the gun is SILENT — the trade-off.
    // A press that started on the HUD skin panel suppresses firing for
    // as long as it is held (the press cycled the skin instead — set by
    // handleKeys until mouse-up).
    if (!p.isHarvesting && input.firing && !this.skinPressActive && p.fireCd <= 0) {
      p.fireCd = p.overdriveT > 0 ? this.fireRate() * 0.55 : this.fireRate();
      const bSpeed = p.overdriveT > 0 ? PLAYER.bulletSpeed * 1.35 : PLAYER.bulletSpeed;
      // Pillar 4 Part 3: the evolution check lives in the fire logic —
      // the moment both RAPID FIRE and HEAVY ROUNDS are maxed, the
      // weapon becomes the PLASMA SHOTGUN. Once per run (the flag).
      // It triggers on the first shot after the second max is bought,
      // so the banner and the jingle land exactly when the shotgun does.
      if (!this.weaponEvolved && this.upg.fire >= 3 && this.upg.dmg >= 3) {
        this.weaponEvolved = true;
        this.floaters.push(makeFloater(VIEW.w / 2, 200, 'WEAPON EVOLVED: PLASMA SHOTGUN!', COLORS.plasma, 30));
        this.particles.burst(p.x, p.y, COLORS.plasma, 30, 320, 0.8, 4);
        this.addTrauma(0.4);
        this.sfx.evolve();
      }
      // The PLASMA SHOTGUN replaces the Triple Shot spread (it IS the
      // spread): 5 pellets at -15/-7.5/0/+7.5/+15 degrees. Each pellet
      // does 75% of a maxed heavy round (4 -> 3), but 5 x 3 = 15 total
      // vs 4 — massive DPS. The Triple Shot power-up is ignored once
      // evolved (the shotgun outclasses it).
      const spread = this.weaponEvolved
        ? [-0.2618, -0.1309, 0, 0.1309, 0.2618]
        : p.spreadT > 0 ? [-0.16, 0, 0.16] : [0];
      for (const off of spread) {
        // Bullets spawn from the visual nose tip (skin nose x SHIP_SCALE)
        // — the same point the muzzle flash draws from, so a shot never
        // appears to come out of the middle of the hull.
        const nose = SKINS[this.skinIdx].nose * SHIP_SCALE;
        const bx = p.x + Math.cos(p.angle) * nose;
        const by = p.y + Math.sin(p.angle) * nose;
        const b = makeBullet(bx, by, p.angle + off, bSpeed);
        b.dmg = this.bulletDamage() * (this.weaponEvolved ? 0.75 : 1);
        b.shotgun = this.weaponEvolved;
        this.bullets.push(b);
      }
      this.stats.shots += spread.length;
      // Step 1+2: every shot thumps the camera a touch and lights the muzzle.
      this.addTrauma(0.08);
      p.muzzleT = 0.05;
      this.sfx.shoot();
    }
  }

  updateSpawning(dt) {
    const plan = this.plan;
    if (!plan) return;
    if (this.spawnQueue.length > 0) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = plan.spawnInterval * range(this.rng, 0.75, 1.25);
        this.spawnOne(this.spawnQueue.shift());
      }
    }
    // Shard rain never stops — the harvest loop is the game's heartbeat.
    this.shardT -= dt;
    if (this.shardT <= 0) {
      this.shardT = plan.shardInterval * range(this.rng, 0.7, 1.3);
      // PILLAR 3 / RETUNE 3: rain falls in pairs. The black hole eats ~40%
      // of lone rain shards and an 8s wave-1 only spawns ~17, so one shard
      // per tick starved the first shop (bank 6-14 across 8 playtest runs).
      // A pair per tick doubles the supply without a denser tick rate, and
      // a cluster is exactly what the tractor beam is for.
      const s1 = makeShard(this.rng, VIEW.w, VIEW.h, chance(this.rng, plan.emberChance) ? 'ember' : 'star');
      const s2 = makeShard(this.rng, VIEW.w, VIEW.h, chance(this.rng, plan.emberChance) ? 'ember' : 'star');
      s2.x = Math.min(VIEW.w - 40, Math.max(40, s1.x + range(this.rng, -60, 60)));
      this.shards.push(s1, s2);
    }
  }

  updateBullets(dt) {
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
    }
    // Pillar 3: bullets bend toward the hole — and die in it. The filter
    // below already drops life <= 0, so setting life = 0 IS the removal.
    const bh = this.blackhole;
    for (const b of this.bullets) {
      this.applyGravity(b, dt, GRAVITY.bulletMass);
      if (Math.hypot(bh.x - b.x, bh.y - b.y) < GRAVITY.horizonR + 4) {
        b.life = 0;
        this.particles.burst(b.x, b.y, '#b45cff', 4, 120, 0.4, 3);
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0 && b.x > -20 && b.x < VIEW.w + 20 && b.y > -20 && b.y < VIEW.h + 20);

    // Bullets vs enemies.
    for (const b of this.bullets) {
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (circleHit(b, e)) {
          b.life = 0;
          e.hp -= b.dmg || this.bulletDamage();
          e.flash = 0.09;
          this.stats.hits += 1;
          this.particles.burst(b.x, b.y, '#ffffff', 3, 120, 0.25, 2);
          // Boss hits shake the screen — every MAW hit lands heavy.
          if (e.type === 'maw') this.addTrauma(0.5);
          if (e.hp <= 0) this.killEnemy(e);
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
  }

  killEnemy(e) {
    const idx = this.enemies.indexOf(e);
    if (idx >= 0) this.enemies.splice(idx, 1);
    this.kills += 1;
    this.streak += 1; // kill-streak counts up until the player takes a hit
    this.addScore(e.score, e.x, e.y, `+${e.score}`);
    const col = e.type === 'maw' ? COLORS.maw : e.type === 'chaser' ? COLORS.chaser : e.type === 'spitter' ? COLORS.spitter : e.type === 'weaver' ? COLORS.weaver : e.type === 'bomber' ? COLORS.bomber : e.type === 'splitter' ? COLORS.splitter : e.type === 'mini' ? COLORS.mini : e.type === 'sniper' ? COLORS.sniper : COLORS.drifter;
    // Iter-3: explosions are BIG — nearly double the particles, bigger shake.
    this.particles.burst(e.x, e.y, col, e.type === 'maw' ? 70 : 34, 320, 0.8, 5);
    if (e.type === 'maw') this.particles.burst(e.x, e.y, '#ffffff', 24, 380, 0.6, 4);
    // Step 1: kill trauma + hit stop. Hit stop only during live play — a
    // kill inside the death slow-mo must not freeze the dying countdown.
    this.addTrauma(e.type === 'maw' ? 0.6 : 0.25);
    if (this.state === 'playing') this.addHitStop(0.04);
    this.sfx.explosion();
    // A drifter splits into two small ones — the field never thins for free.
    if (e.type === 'drifter' && e.r > 26) {
      for (let i = 0; i < 2; i++) {
        const small = makeDrifter(this.rng, VIEW.w, this.plan.speedScale);
        small.x = e.x + (i === 0 ? -14 : 14);
        small.y = e.y;
        small.r = 13;
        small.hp = 1;
        small.maxHp = 1;
        small.vx = (i === 0 ? -1 : 1) * range(this.rng, 90, 160);
        small.vy = range(this.rng, 40, 110);
        small.score = 50;
        this.enemies.push(small);
      }
    }
    // Pillar 4 Part 2: a splitter dies into TWO minis at its location.
    // They burst outward so they don't stack on top of each other. Minis
    // do NOT split further (no recursion — the field thins eventually).
    if (e.type === 'splitter') {
      for (let i = 0; i < 2; i++) {
        const mini = makeMiniSplitter(this.rng, e.x + (i === 0 ? -16 : 16), e.y, this.plan.speedScale);
        mini.vx = (i === 0 ? -1 : 1) * range(this.rng, 100, 170);
        mini.vy = range(this.rng, 30, 90);
        this.enemies.push(mini);
      }
    }
    // Drops: kills pay out power-ups often enough to matter (iter-3: more
    // triple-shot drops) and shower extra shards, so every kill feeds the
    // harvest loop instead of just clearing the field.
    const roll = this.rng();
    if (e.type === 'maw') {
      this.powerups.push(makePowerup(this.rng, e.x, e.y, 'life'));
      this.powerups.push(makePowerup(this.rng, e.x + 30, e.y, 'shield'));
    } else if (roll < 0.22) {
      this.powerups.push(makePowerup(this.rng, e.x, e.y));
    } else if (roll < 0.30) {
      this.shards.push(makeShard(this.rng, VIEW.w, VIEW.h, 'ember'));
      const s = this.shards[this.shards.length - 1];
      s.x = e.x;
      s.y = e.y;
      s.vy = 30;
    } else if (roll < 0.6) {
      // Iter-5: RICH FIELD doubles kill shard drops (dropMul on the plan).
      // Final integration: 2 -> 3 base stars — wave 1's supply was ~15
      // against the 20 the cheapest upgrade costs; kills must feed the
      // harvest loop, not just clear the field.
      // PILLAR 3 / RETUNE 2: kills are the active player's income. Wave 1
      // yields only ~7-10 kills and the rain supply is capped by the short
      // wave, so 3 stars/kill (~0.9 avg) starved the first shop (bank 6-14
      // across 6 playtest runs; a passive 55s wave proved the rain CAN
      // supply 29, but only when a stalled orbiter stretches the wave).
      // 6 stars/kill (~1.8 avg) puts an active player at ~13-18 from kills
      // + ~10 rain = 23-28, clearing the 20-shard cheapest tier-1 (Magnet)
      // without touching prices.
      const n = Math.max(1, Math.round(6 * (this.plan.dropMul || 1)));
      for (let i = 0; i < n; i++) {
        const s = makeShard(this.rng, VIEW.w, VIEW.h, 'star');
        s.x = e.x + range(this.rng, -20, 20);
        s.y = e.y;
        s.vy = 40;
        this.shards.push(s);
      }
    }
  }

  // --- Pillar 4 Part 2: bomber detonation -----------------------------------
  // The blast is an AoE, not a death: the bomber itself scores NOTHING
  // (it killed itself — no killEnemy() call for it). The player takes 1
  // life if inside 120px and not invulnerable; OTHER enemies take 3
  // damage (kills a drifter/chaser/weaver/mini, wounds a spitter/splitter).
  // Chain kills are collected, not executed here — killEnemy() splices
  // this.enemies, and explodeBomber() runs mid-iteration.
  explodeBomber(e) {
    e.hp = 0; // the filter drops it; no score, no drops for the bomber
    const p = this.player;
    // 40-particle burst from the pool (the "massive explosion" the spec
    // asks for) + heavy trauma + a white flash core.
    this.particles.burst(e.x, e.y, COLORS.bomber, 40, 380, 0.9, 5);
    this.particles.burst(e.x, e.y, '#ffffff', 12, 300, 0.5, 4);
    this.addTrauma(0.6);
    this.sfx.explosion();
    // The player: 1 life if inside the blast and not invulnerable.
    const dp = Math.hypot(p.x - e.x, p.y - e.y);
    if (p.alive && p.invuln <= 0 && dp < BOMBER.radius + p.r) {
      this.damagePlayer(e.x, e.y);
    }
    // Other enemies: 3 damage in the blast radius. A kill here is a
    // CHAIN kill — collected for after the loop, never executed inline.
    for (const o of this.enemies) {
      if (o === e || o.hp <= 0) continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y);
      if (d < BOMBER.radius + o.r) {
        o.hp -= BOMBER.damage;
        o.flash = 0.09;
        if (o.hp <= 0) this.chainKills.push(o);
      }
    }
  }

  // --- Pillar 4 Part 3: the active bomb -------------------------------------
  // The panic button. Consumes 1 bomb: clears every enemy bullet on
  // screen, deals 10 damage to every enemy (kills most, wounds the MAW),
  // full trauma + hit stop + full-screen flash + a particle ring + the
  // explosion SFX. The dead are collected into chainKills (the Part 2
  // array, reused — no allocation) and processed right here. useBomb
  // runs from handleKeys, not mid-iteration, so processing inline is
  // safe — but the array is still reused, never a fresh one.
  useBomb() {
    if (this.bombs <= 0 || this.state !== 'playing') return;
    this.bombs -= 1;
    this.orbs.length = 0; // every enemy bullet, sniper bolts included
    for (const e of this.enemies) {
      e.hp -= BOMB.damage;
      e.flash = 0.15;
      if (e.hp <= 0) this.chainKills.push(e);
    }
    for (const dead of this.chainKills) {
      if (this.enemies.includes(dead)) this.killEnemy(dead);
    }
    this.chainKills.length = 0;
    this.addTrauma(1.0);
    this.addHitStop(0.08);
    this.flashT = 0.3; // full-screen flash — the existing gold wash
    // (the combo tier-up flash), reused, not a second flash system.
    const p = this.player;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      this.particles.spawnDirected(p.x, p.y, Math.cos(a) * 520, Math.sin(a) * 520, '#ffffff', 0.7, 4);
    }
    this.particles.burst(p.x, p.y, COLORS.overdrive, 24, 300, 0.6, 4);
    this.sfx.explosion();
    this.floaters.push(makeFloater(p.x, p.y - 40, 'BOMB!', COLORS.overdrive, 24));
  }

  // Pillar 4 Part 3: buy a bomb in the depot. 30 shards, max 3 carried.
  // Returns false when it cannot buy (maxed or broke) so the caller can
  // play the error blip — same contract as buyUpgrade.
  buyBomb() {
    if (this.bombs >= BOMB.max) return false;
    if (this.bank < BOMB.cost) return false;
    this.bank -= BOMB.cost;
    this.bombs += 1;
    this.sfx.powerup();
    return true;
  }

  updateEnemies(dt) {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.flash > 0) e.flash -= dt;
      e.rot += (e.vr || 0) * dt;
      if (e.type === 'drifter' || e.type === 'maw') {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vx += Math.sin(this.time * 0.8 + e.seed * 20) * 6 * dt;
      } else if (e.type === 'weaver') {
        // Zigzag hunter: fast sine sweep while diving at the player.
        e.x += e.vx * dt + Math.sin(this.time * 6 + e.seed * 30) * 150 * dt;
        e.y += e.vy * dt;
        const dx = p.x - e.x;
        e.vx += Math.sign(dx) * 40 * dt;
        e.vx = Math.max(-140, Math.min(140, e.vx));
      } else if (e.type === 'chaser') {
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.vx += (dx / d) * e.speed * dt * 2.2;
        e.vy += (dy / d) * e.speed * dt * 2.2;
        const sp = Math.hypot(e.vx, e.vy);
        const max = e.speed * 1.15;
        if (sp > max) {
          e.vx = (e.vx / sp) * max;
          e.vy = (e.vy / sp) * max;
        }
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else if (e.type === 'spitter') {
        e.y += e.vy * dt;
        if (e.y > e.hoverY) {
          e.y = e.hoverY;
          e.vy = 0;
          e.x += Math.sin(this.time * 1.3 + e.x) * 24 * dt;
          e.fireCd -= dt;
          if (e.fireCd <= 0 && p.alive) {
            // Iter-3: spitters shoot ~2x as often, and a third of the time
            // they fan two orbs at once — the sky stays full of bullets.
            e.fireCd = range(this.rng, 0.9, 1.5);
            this.orbs.push(makeOrb(e.x, e.y + e.r, p.x, p.y));
            if (this.rng() < 0.35) this.orbs.push(makeOrb(e.x, e.y + e.r, p.x + 90, p.y - 40));
            this.sfx.shoot();
          }
        }
      } else if (e.type === 'bomber') {
        // Pillar 4 Part 2: fast, erratic chase — a sine wobble across the
        // chase direction, so it never flies a straight line at the player.
        // Once armed (fuse >= 0) it STOPS dead: the 1.0s flash is the
        // warning, and the fuse burns down regardless of where the player
        // goes. Shooting it dead while armed defuses it (no explosion).
        // The arming visual is driven by e.fuse in drawBomber — no flash
        // flag here, or the white hit-flash would fight the red pulse.
        if (e.fuse >= 0) {
          e.vx = 0; e.vy = 0;
          e.fuse -= dt;
          if (e.fuse <= 0) this.explodeBomber(e);
        } else {
          const dx = p.x - e.x, dy = p.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          e.vx += (dx / d) * e.speed * dt * 2.2;
          e.vy += (dy / d) * e.speed * dt * 2.2;
          // Perpendicular wobble: amplitude 120 px/s^2 across the chase line.
          const wob = Math.sin(this.time * 5 + e.wob) * 120;
          e.vx += (-dy / d) * wob * dt;
          e.vy += (dx / d) * wob * dt;
          const sp = Math.hypot(e.vx, e.vy);
          const max = e.speed * 1.15;
          if (sp > max) { e.vx = (e.vx / sp) * max; e.vy = (e.vy / sp) * max; }
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          // Arm: within 150px of a living player, the fuse lights.
          if (p.alive && d < BOMBER.trigger) e.fuse = BOMBER.fuse;
        }
      } else if (e.type === 'splitter') {
        // Slow, steady crawl at the player. No wobble, no tricks — it is
        // a wall that walks at you, and the threat is what it becomes.
        const dx = p.x - e.x, dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.vx += (dx / d) * e.speed * dt * 2.2;
        e.vy += (dy / d) * e.speed * dt * 2.2;
        const sp = Math.hypot(e.vx, e.vy);
        const max = e.speed * 1.15;
        if (sp > max) { e.vx = (e.vx / sp) * max; e.vy = (e.vy / sp) * max; }
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else if (e.type === 'mini') {
        // The splitter's children: same pursuit as a chaser, faster.
        const dx = p.x - e.x, dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.vx += (dx / d) * e.speed * dt * 2.2;
        e.vy += (dy / d) * e.speed * dt * 2.2;
        const sp = Math.hypot(e.vx, e.vy);
        const max = e.speed * 1.15;
        if (sp > max) { e.vx = (e.vx / sp) * max; e.vy = (e.vy / sp) * max; }
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else if (e.type === 'sniper') {
        // Anchored: it does not move. The state machine runs here.
        // Charge 1.5s (laser tracks the player) -> fire -> cooldown 2.5s.
        e.stateT -= dt;
        if (e.state === 'charge') {
          // The laser sight follows the player's CURRENT position — the
          // only counter is to keep moving, because the aim is live.
          e.aimX = p.x; e.aimY = p.y;
          if (e.stateT <= 0 && p.alive) {
            // FIRE: a very fast bolt along the aim line. It is an orb
            // (so gravity bends it and the existing collision applies),
            // flagged sniper so the renderer draws a red streak, not a
            // plasma ball. Speed 900: ~1.4s across the arena.
            const bolt = makeOrb(e.x, e.y, e.aimX, e.aimY, SNIPER.boltSpeed);
            bolt.sniper = true;
            bolt.r = 5;
            this.orbs.push(bolt);
            e.flash = 0.15; // muzzle flash
            this.sfx.shoot();
            e.state = 'cooldown';
            e.stateT = SNIPER.cooldown;
          } else if (e.stateT <= 0) {
            // Player dead mid-charge: just re-charge, don't fire at a ghost.
            e.stateT = SNIPER.charge;
          }
        } else if (e.state === 'cooldown') {
          if (e.stateT <= 0) {
            e.state = 'charge';
            e.stateT = SNIPER.charge;
          }
        }
      }
      // Pillar 3, Part 2: the hole pulls every enemy — and eats them.
      // Eaten silently: no score, no shards, no floater. The spitter at
      // hover is exempt (it never moves), the SNIPER is exempt (anchored),
      // and the MAW is exempt from being EATEN (it still gets pulled — a
      // slow boss spiral is the point). Gravity uses the enemy's own mass
      // (susceptibility) when it has one, else the default 0.35.
      if (e.type !== 'spitter' && e.type !== 'sniper') {
        this.applyGravity(e, dt, e.mass || GRAVITY.enemyMass);
        const dbh = Math.hypot(this.blackhole.x - e.x, this.blackhole.y - e.y);
        if (dbh < GRAVITY.horizonR + e.r && e.type !== 'maw') {
          e.hp = 0; // eaten: the filter below drops it, no payout
          this.particles.burst(e.x, e.y, '#b45cff', 10, 180, 0.5, 4);
        }
      }
      // Enemy touches the player: a clear reason for every death.
      // Kill the enemy FIRST so its score lands before damagePlayer() — the
      // game-over best-score save must count the kill that happened on the
      // same frame (iter-2 bug: best saved 150 short of the final score).
      // e.hp > 0: a dead enemy (e.g. a bomber that just detonated) cannot
      // touch the player — without this the blast would double-hit.
      if (p.alive && p.invuln <= 0 && e.hp > 0 && circleHit(e, p)) {
        // Pillar 4 Part 2: an ARMED bomber that touches the player
        // detonates (AoE, no score) instead of dying for points.
        if (e.type === 'bomber' && e.fuse >= 0) {
          this.explodeBomber(e);
        } else {
          if (e.type !== 'maw') this.killEnemy(e);
          this.damagePlayer(e.x, e.y);
        }
      }
    }
    // Pillar 4 Part 2: process the bomber's chain kills AFTER the loop.
    // killEnemy() splices this.enemies, so calling it mid-iteration would
    // corrupt the loop. These enemies were already reduced to hp <= 0 by
    // the blast; killEnemy() awards their score and drops here. (A chain-
    // killed splitter spawns its minis here too — after the loop, safe.)
    for (const dead of this.chainKills) {
      if (this.enemies.includes(dead)) this.killEnemy(dead);
    }
    this.chainKills.length = 0;
    this.enemies = this.enemies.filter((e) => e.hp > 0 && e.y < VIEW.h + 80 && e.x > -80 && e.x < VIEW.w + 80);
  }

    // Step 2 edge cases: shards mid-flight to the HUD must never be lost.
  // Pays them out immediately (score + bank, no visual) — called from the
  // death sequence and from openShop's sweep, which both end live play.
  // Shares the arrival payout exactly, minus the burst/sound/pop.
  flushCollectingShards() {
    for (const s of this.shards) {
      if (s.state !== 'collecting') continue;
      this.collected += 1;
      this.bank += 1;
      this.addScore(s.pts, this.shardUiTarget.x, this.shardUiTarget.y - 10, s.label);
    }
    this.shards = this.shards.filter((s) => s.state !== 'collecting');
  }

  updateShards(dt) {
    const p = this.player;
    const magnetR = this.magnetRadius();
    const bh = this.blackhole;
    for (const s of this.shards) {
      s.rot += s.vr * dt;
      // --- Step 2: collecting shards fly a Bézier to the HUD counter.
      // 0.45s, fixed schedule — t goes 0 → 1 and the shard ALWAYS arrives.
      // During flight the shard ignores drift, magnet, and despawn.
      if (s.state === 'collecting') {
        s.collectT += dt / 0.45;
        const t = Math.min(1, s.collectT);
        const u = 1 - t;
        // Quadratic Bézier: B(t) = u²·start + 2u·t·control + t²·target.
        // Cheap (a dozen multiplies), no allocation, no tween library.
        s.x = u * u * s.sx + 2 * u * t * s.cx + t * t * this.shardUiTarget.x;
        s.y = u * u * s.sy + 2 * u * t * s.cy + t * t * this.shardUiTarget.y;
        if (t >= 1) {
          // ARRIVAL: this is the payday. Score, bank, combo floater,
          // sound, and the HUD pop all fire here — the UI visibly gets fed.
          this.collected += 1;
          this.bank += 1;
          this.addScore(s.pts, this.shardUiTarget.x, this.shardUiTarget.y - 10, s.label);
          if (s.label.startsWith('BRAVE')) this.sfx.brave();
          else this.sfx.collect(this.combo);
          this.particles.burst(this.shardUiTarget.x, this.shardUiTarget.y, '#ffd76a', 6, 140, 0.4, 3);
          this.shardPopT = 0.18;
          s.y = VIEW.h + 999; // consumed below by the existing filter
        }
        continue; // skip drift / magnet / touch while flying
      }
      if (magnetR > 0 && p.alive) {
        const dx = p.x - s.x;
        const dy = p.y - s.y;
        const d = Math.hypot(dx, dy);
        if (d < magnetR && d > 1) {
          s.x += (dx / d) * 420 * dt;
          s.y += (dy / d) * 420 * dt;
        }
      }
      // Pillar 3: gravity bends every shard's drift, and the beam yanks
      // them at 620 px/s (faster than the magnet's 420). A shard the beam
      // touches is MARKED beamed — the mark is what pays 1.5x at touch.
      this.applyGravity(s, dt, GRAVITY.shardMass);
      if (p.isHarvesting && p.alive) {
        const dx = p.x - s.x, dy = p.y - s.y;
        const d = Math.hypot(dx, dy);
        if (d < BEAM.radius && d > 1) {
          s.x += (dx / d) * BEAM.pullSpeed * dt;
          s.y += (dy / d) * BEAM.pullSpeed * dt;
          s.beamed = true;
        }
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      // Pillar 3: the horizon EATS drifting shards silently — no payout,
      // no floater, just a violet gulp. The y = VIEW.h + 999 trick is the
      // same one the arrival branch uses: the filter below drops it.
      if (Math.hypot(bh.x - s.x, bh.y - s.y) < GRAVITY.horizonR + s.r) {
        this.particles.burst(s.x, s.y, '#b45cff', 4, 120, 0.4, 3);
        s.y = VIEW.h + 999;
        continue;
      }
      if (s.y > VIEW.h + 24 || s.x < -30 || s.x > VIEW.w + 30) continue;
      if (p.alive && circleHit(s, { x: p.x, y: p.y, r: p.r + 10 })) {
        // TOUCH: don't collect yet — launch the shard toward the HUD.
        // Everything decided NOW (points, BRAVE) is stored on the shard,
        // because by arrival time the enemy that made it BRAVE is gone.
        s.state = 'collecting';
        s.collectT = 0;
        s.sx = s.x; s.sy = s.y; // flight start
        // Control point: midpoint pushed sideways, so the path arcs instead
        // of cutting straight. Random side per shard = organic, non-uniform.
        const tx = this.shardUiTarget.x, ty = this.shardUiTarget.y;
        const mx = (s.x + tx) / 2, my = (s.y + ty) / 2;
        const dx = tx - s.x, dy = ty - s.y;
        const len = Math.hypot(dx, dy) || 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const bend = (60 + Math.random() * 60) * side;
        s.cx = mx + (-dy / len) * bend;
        s.cy = my + (dx / len) * bend;
        // Score math happens HERE (touch time), payout happens on arrival.
        // Pillar 3: a beamed shard pays 1.5x — the risk premium, locked in
        // at touch so the flush path (death/shop) pays the same amount.
        this.bumpCombo();
        const mult = this.comboMult();
        s.pts = Math.round(s.value * mult * (s.beamed ? GRAVITY.beamBonus : 1));
        const near = this.enemies.some((e) => Math.hypot(e.x - s.x, e.y - s.y) < BRAVE_RADIUS + e.r);
        if (near) {
          this.brave += 1;
          s.pts += SCORE.braveBonus;
          s.label = s.beamed ? `BRAVE BEAM +${s.pts}` : `BRAVE +${s.pts}`;
        } else {
          s.label = s.beamed ? `BEAM +${s.pts}` : `+${s.pts}`;
        }
        // Tiny sparkle on touch — the shard is "caught", not yet banked.
        // Beamed catches sparkle harder: 10 particles, not 4.
        this.particles.burst(s.x, s.y, s.color, s.beamed ? 10 : 4, 120, 0.3, 2);
      }
    }
    this.shards = this.shards.filter((s) => s.y < VIEW.h + 30 && s.x > -30 && s.x < VIEW.w + 30);
  }

  updateOrbs(dt) {
    const p = this.player;
    for (const o of this.orbs) {
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.life -= dt;
      if (p.alive && p.invuln <= 0 && circleHit(o, p)) {
        o.life = 0;
        this.damagePlayer(o.x, o.y);
      }
    }
    // Pillar 3: orbs bend toward the hole — and die in it.
    const bh = this.blackhole;
    for (const o of this.orbs) {
      this.applyGravity(o, dt, GRAVITY.orbMass);
      if (Math.hypot(bh.x - o.x, bh.y - o.y) < GRAVITY.horizonR + 6) {
        o.life = 0;
        this.particles.burst(o.x, o.y, '#b45cff', 4, 120, 0.4, 3);
      }
    }
    this.orbs = this.orbs.filter((o) => o.life > 0 && o.x > -20 && o.x < VIEW.w + 20 && o.y > -20 && o.y < VIEW.h + 20);
  }

  updatePowerups(dt) {
    const p = this.player;
    for (const u of this.powerups) {
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      u.rot += dt;
      if (p.alive && circleHit(u, { x: p.x, y: p.y, r: p.r + 8 })) {
        u.y = VIEW.h + 999;
        this.applyPowerup(u);
      }
    }
    this.powerups = this.powerups.filter((u) => u.y < VIEW.h + 30);
  }

  applyPowerup(u) {
    const p = this.player;
    if (u.sub === 'spread') p.spreadT = 10;
    else if (u.sub === 'shield') p.shield = 8;
    else if (u.sub === 'magnet') p.magnetT = 12;
    else if (u.sub === 'slow') p.slowT = 6;
    else if (u.sub === 'overdrive') p.overdriveT = 8;
    else if (u.sub === 'life') {
      this.lives = Math.min(MAX_LIVES, this.lives + 1);
      this.addScore(250, p.x, p.y - 30, '+1 LIFE');
    }
    this.floaters.push(makeFloater(p.x, p.y - 34, u.label, u.color, 18));
    this.particles.burst(p.x, p.y, u.color, 14, 200, 0.5, 3);
    this.sfx.powerup();
  }

  updateParticles(dt) {
    // Step 2: the pool updates in place — the old filter() allocated a
    // new array every frame. Dead particles are just skipped by draw().
    this.particles.update(dt);
  }

  updateFloaters(dt) {
    for (const f of this.floaters) {
      f.y += f.vy * dt;
      f.life -= dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  damagePlayer(fromX, fromY) {
    const p = this.player;
    if (p.shield > 0) {
      p.shield = 0;
      p.invuln = 1.2;
      this.particles.burst(p.x, p.y, COLORS.powerShield, 22, 260, 0.6, 4);
      this.floaters.push(makeFloater(p.x, p.y - 30, 'SHIELD DOWN', COLORS.powerShield, 18));
      this.addTrauma(0.4); // blocked hit — lighter than a real one
      this.sfx.hit();
      return;
    }
    this.lives -= 1;
    this.combo = 0;
    this.comboT = 0;
    this.streak = 0; // a hit ends the kill-streak
    p.invuln = PLAYER.invulnTime;
    this.particles.burst(p.x, p.y, COLORS.ship, 30, 320, 0.8, 4);
    this.particles.burst(p.x, p.y, COLORS.danger, 16, 220, 0.6, 3);
    this.sfx.hit();
    if (this.lives <= 0) {
      // --- Step 3: death sequence. Hit stop FIRST (0.08s frozen impact),
      // then 1.5s of slow-mo with the camera zooming in. gameOver() is NOT
      // called here — the dying branch in update() ends the sequence.
      p.alive = false;
      this.particles.burst(p.x, p.y, COLORS.ship, 60, 420, 1.1, 5);
      this.addHitStop(0.08);
      this.addTrauma(1.0);
      this.deathX = p.x;
      this.deathY = p.y;
      this.deathSlowmoT = 1.5;
      this.deathFlashT = 1.0;
      this.flushCollectingShards();
      this.state = 'dying';
    } else {
      this.addTrauma(0.7);
      this.floaters.push(makeFloater(p.x, p.y - 30, `HIT — ${this.lives} ${this.lives === 1 ? 'LIFE' : 'LIVES'} LEFT`, COLORS.danger, 18));
    }
    void fromX;
    void fromY;
  }

  checkWaveClear(dt) {
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      if (this.clearT === 0) {
        const bonus = SCORE.waveBonus * this.wave;
        this.addScore(bonus, VIEW.w / 2, 300, `WAVE BONUS +${bonus}`);
        this.sfx.waveClear();
        this.clearT = 3.0;
      }
      this.clearT -= dt;
      // Iter-5: a cleared wave opens the SUPPLY DEPOT (shop) instead of
      // jumping straight to the next wave — the run's one breathing room.
      if (this.clearT <= 0) this.openShop();
    }
  }

  // --- Pillar 2: UI interpolation -------------------------------------------
  // Runs on rawDt, BEFORE the hit-stop check and outside the slow-mo
  // scaling — hover, ghost bars, and count-ups never freeze with the world
  // and never slow down with it. (shardPopT decay already lives in update(),
  // so it is not duplicated here.)
  updateUi(rawDt) {
    // --- Shop hover + card scales (only while the depot is open)
    if (this.state === 'shop') {
      const mx = this.input.mouse.x, my = this.input.mouse.y;
      let hov = -1;
      for (let i = 0; i < 5; i++) {
        const cx = SHOP_LAYOUT.x0 + i * (SHOP_LAYOUT.cardW + SHOP_LAYOUT.gap);
        if (mx >= cx && mx <= cx + SHOP_LAYOUT.cardW && my >= SHOP_LAYOUT.y && my <= SHOP_LAYOUT.y + SHOP_LAYOUT.cardH) hov = i;
      }
      const bx = VIEW.w / 2 - SHOP_LAYOUT.btnW / 2;
      if (mx >= bx && mx <= bx + SHOP_LAYOUT.btnW && my >= SHOP_LAYOUT.btnY && my <= SHOP_LAYOUT.btnY + SHOP_LAYOUT.btnH) hov = 5;
      // Pillar 4 Part 3: the bomb pill (row 6).
      const bombX = VIEW.w / 2 - SHOP_LAYOUT.bombW / 2;
      if (mx >= bombX && mx <= bombX + SHOP_LAYOUT.bombW && my >= SHOP_LAYOUT.bombY && my <= SHOP_LAYOUT.bombY + SHOP_LAYOUT.bombH) hov = 6;
      // Sound ONLY on change — a blip every frame while hovering would
      // be a dentist's drill. Entering a card = one soft tick.
      if (hov !== this.shopHover && hov >= 0) this.sfx.blip(880, 1320, 0.06, 'sine', 0.35);
      this.shopHover = hov;
      for (let i = 0; i < 7; i++) {
        const target = (i === this.shopHover || i === this.shopSel) ? 1.05 : 1;
        // Lerp, don't snap: ~12/s approaches the target in ~0.15s, which
        // feels responsive without popping.
        this.cardScale[i] += (target - this.cardScale[i]) * Math.min(1, rawDt * 12);
      }
    }
    // --- Boss ghost bar: linear catch-up at 2.0/s (full bar in 0.5s).
    // Linear, not exponential — exponential never quite arrives, and the
    // ghost visibly lagging forever looks broken. Linear arrives exactly.
    const maw = this.enemies.find((e) => e.type === 'maw');
    if (maw) {
      const target = maw.hp / maw.maxHp;
      this.bossGhost += Math.max(-rawDt * 2, Math.min(rawDt * 2, target - this.bossGhost));
    } else {
      this.bossGhost = 1; // no boss: re-arm full for the next one
    }
    // --- Game-over count-up: easeOutCubic over 1.0s.
    if (this.state === 'over') {
      this.overT += rawDt;
      const t = Math.min(1, this.overT / 1.0);
      const e = 1 - Math.pow(1 - t, 3);
      this.overScore = this.score * e;
    }
  }

  gameOver() {
    this.state = 'over';
    this.overScore = 0; // count-up starts at 0, runs in updateUi()
    this.overT = 0;
    this.sfx.gameOver();
    if (this.score > this.best) {
      this.best = Math.floor(this.score);
      try {
        window.localStorage.setItem('void-harvest-best', String(this.best));
      } catch { /* ignore */ }
    }
  }

  // --- input-driven transitions, called from the main loop ------------------
  handleKeys() {
    // Step 3: no input is accepted while the death cinematic plays.
    if (this.state === 'dying') return;
    const input = this.input;
    if (this.state === 'title' && (input.wasPressed('enter') || input.wasPressed(' '))) {
      this.start();
    } else if (this.state === 'over' && (input.wasPressed('r') || input.wasPressed('enter'))) {
      this.start();
    } else if (this.state === 'shop') {
      // Iter-5 shop controls: W/S or arrows move the selection, Enter buys
      // (or continues on the CONTINUE row), 1-5 buy directly, C continues.
      // Pillar 4 Part 3: 7 rows now (0..6) — the bomb pill is row 6.
      if (input.wasPressed('w') || input.wasPressed('arrowup')) {
        this.shopSel = (this.shopSel + 6) % 7;
      } else if (input.wasPressed('s') || input.wasPressed('arrowdown')) {
        this.shopSel = (this.shopSel + 1) % 7;
      }
      if (input.wasPressed('enter') || input.wasPressed(' ')) {
        if (this.shopSel === 6) {
          if (!this.buyBomb()) this.sfx.blip(160, 120, 0.1, 'square', 0.6);
        } else if (this.shopSel === 5) this.shopContinue();
        else if (!this.buyUpgrade(SHOP_ITEMS[this.shopSel].id)) this.sfx.blip(160, 120, 0.1, 'square', 0.6);
      }
      for (let i = 0; i < 5; i++) {
        if (input.wasPressed(String(i + 1))) {
          this.shopSel = i;
          if (!this.buyUpgrade(SHOP_ITEMS[i].id)) this.sfx.blip(160, 120, 0.1, 'square', 0.6);
        }
      }
      if (input.wasPressed('c')) this.shopContinue();
      // Pillar 4 Part 3: B buys a bomb direct (and selects the pill, so
      // the hover state matches what the player just did).
      if (input.wasPressed('b')) {
        this.shopSel = 6;
        if (!this.buyBomb()) this.sfx.blip(160, 120, 0.1, 'square', 0.6);
      }
      // Mouse click on a card buys it; click on CONTINUE starts the wave.
      const clicked = input.mouse.down && !this.shopMouseDown;
      this.shopMouseDown = input.mouse.down;
      if (clicked) {
        const mx = input.mouse.x;
        const my = input.mouse.y;
        for (let i = 0; i < 5; i++) {
          const cx = SHOP_LAYOUT.x0 + i * (SHOP_LAYOUT.cardW + SHOP_LAYOUT.gap);
          if (mx >= cx && mx <= cx + SHOP_LAYOUT.cardW && my >= SHOP_LAYOUT.y && my <= SHOP_LAYOUT.y + SHOP_LAYOUT.cardH) {
            this.shopSel = i;
            if (!this.buyUpgrade(SHOP_ITEMS[i].id)) this.sfx.blip(160, 120, 0.1, 'square', 0.6);
          }
        }
        const bx = VIEW.w / 2 - SHOP_LAYOUT.btnW / 2;
        if (mx >= bx && mx <= bx + SHOP_LAYOUT.btnW && my >= SHOP_LAYOUT.btnY && my <= SHOP_LAYOUT.btnY + SHOP_LAYOUT.btnH) {
          this.shopContinue();
        }
        // Pillar 4 Part 3: click the bomb pill buys a bomb.
        const bombX = VIEW.w / 2 - SHOP_LAYOUT.bombW / 2;
        if (mx >= bombX && mx <= bombX + SHOP_LAYOUT.bombW && my >= SHOP_LAYOUT.bombY && my <= SHOP_LAYOUT.bombY + SHOP_LAYOUT.bombH) {
          this.shopSel = 6;
          if (!this.buyBomb()) this.sfx.blip(160, 120, 0.1, 'square', 0.6);
        }
      }
    } else if (this.state === 'playing' && input.wasPressed('p')) {
      this.state = 'paused';
    } else if (this.state === 'paused' && input.wasPressed('p')) {
      this.state = 'playing';
    }
    // Pillar 4 Part 3: the bomb (E or X, edge-press). 'playing' only —
    // never in the shop, title, pause, or game over. input.bombPressed
    // is a getter (like firing/dashing), so no parens.
    if (this.state === 'playing' && input.bombPressed) this.useBomb();
    // Ship skin — V cycles, or click the skin panel in the HUD (right
    // side). 'playing' only. Clicking a skin ROW picks that skin
    // directly; clicking anywhere else on the panel cycles. A press that
    // STARTS on the panel must NOT fire the gun for as long as it is
    // held, so it sets skinPressActive until mouse-up; updatePlayer's
    // fire check reads it.
    if (this.state === 'playing') {
      if (input.wasPressed('v')) this.cycleSkin();
      const skinClicked = input.mouse.down && !this.skinMouseDown;
      this.skinMouseDown = input.mouse.down;
      if (!input.mouse.down) this.skinPressActive = false;
      if (skinClicked) {
        const sp = HUD_PANELS.skin;
        const mx = input.mouse.x;
        const my = input.mouse.y;
        if (mx >= sp.x && mx <= sp.x + sp.w && my >= sp.y && my <= sp.y + sp.h) {
          // Which row, if any? Rows start at sp.y + sp.rowsY, each
          // sp.rowH tall, one per skin — the same numbers the renderer
          // draws, so a click on a row always lands on that skin.
          const row = Math.floor((my - sp.y - sp.rowsY) / sp.rowH);
          if (row >= 0 && row < SKINS.length) this.selectSkin(row);
          else this.cycleSkin();
          this.skinPressActive = true;
        }
      }
    } else {
      this.skinMouseDown = input.mouse.down;
    }
    if (input.wasPressed('m')) {
      const muted = this.sfx.toggleMute();
      this.floaters.push(makeFloater(VIEW.w / 2, VIEW.h - 120, muted ? 'MUTED' : 'SOUND ON', COLORS.dim, 15));
    }
    if (this.state === 'title' && input.mouse.down) {
      this.start();
    }
  }

  render() {
    this.renderer.draw(this, this.time);
  }
}
