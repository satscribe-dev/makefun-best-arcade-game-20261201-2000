// VOID HARVEST — the game itself. One job: rules, state, and the update loop.
// States: title → playing → shop → playing → over. P pauses.
import {
  BRAVE_RADIUS, COLORS, COMBO_MAX, COMBO_WINDOW, MAX_LIVES,
  PLAYER, SCORE, SHOP_ITEMS, SHOP_LAYOUT, VIEW,
} from './config.js';
import {
  burst, circleHit, clamp, makeBullet, makeChaser, makeDrifter, makeFloater,
  makeOrb, makePlayer, makePowerup, makeShard, makeSpitter, makeWeaver,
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
    this.resetRun();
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
    this.particles = [];
    this.floaters = [];
    this.spawnQueue = [];
    this.waveTotal = 0;
    this.spawnT = 0;
    this.shardT = 0;
    this.bannerT = 0;
    this.bannerText = '';
    this.objective = '';
    this.shake = 0;
    this.flashT = 0; // combo tier-up screen flash, decays in update()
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
    this.mutation = null; // this wave's rolled mutation (null on wave 1)
    this.nextMutation = null; // rolled in the shop, previewed before the wave
    this.shopSel = 0; // 0..4 = upgrade card, 5 = CONTINUE
    this.shopMouseDown = false;
    this.mutationsSeen = 0;
    this.upgradesBought = []; // names, for the game-over run report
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
  }

  // --- Iter-5: shop + upgrades --------------------------------------------
  // Wave clear opens the SUPPLY DEPOT instead of jumping straight to the
  // next wave. The next wave's mutation is rolled HERE so the shop can
  // preview it ("NEXT: WAVE 4 — SWIFT").
  openShop() {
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
    this.shopMouseDown = false;
    this.nextMutation = rollMutation(this.wave + 1, this.rng);
    this.sfx.powerup();
  }

  shopContinue() {
    this.state = 'playing';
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

  // --- main update ----------------------------------------------------------
  update(rawDt) {
    this.time += rawDt;
    const p = this.player;
    // Slow-time power-up scales the whole world's clock.
    this.slowmo = p.slowT > 0 ? 0.45 : 1;
    const dt = Math.min(rawDt, 0.05) * this.slowmo;

    if (this.bannerT > 0) this.bannerT -= rawDt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - rawDt * 26);
    if (this.flashT > 0) this.flashT = Math.max(0, this.flashT - rawDt);
    if (this.comboT > 0) {
      this.comboT -= rawDt;
      if (this.comboT <= 0) this.combo = 0;
    }
    // Score counts up toward the real total — the HUD always moves.
    this.displayScore += (this.score - this.displayScore) * Math.min(1, rawDt * 10);
    if (this.score - this.displayScore < 1) this.displayScore = this.score;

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

  updatePlayer(dt, rawDt) {
    const p = this.player;
    const input = this.input;
    if (!p.alive) return;

    // Timers tick on real time.
    for (const k of ['fireCd', 'dashCd', 'invuln', 'shield', 'spreadT', 'magnetT', 'slowT', 'overdriveT']) {
      if (p[k] > 0) p[k] -= rawDt;
    }
    if (p.dashTime > 0) p.dashTime -= rawDt;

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
      burst(this.particles, p.x, p.y, COLORS.ship, 10, 200, 0.4, 3);
      this.sfx.dash();
    }

    // Trail for the engine glow.
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 14) p.trail.shift();

    // Fire toward the mouse; triple shot while the power-up lasts.
    // OVERDRIVE: ~2x fire rate and faster rounds. RAPID FIRE shop upgrade
    // stacks on top (fireRate() applies the upgrade multiplier).
    if (input.firing && p.fireCd <= 0) {
      p.fireCd = p.overdriveT > 0 ? this.fireRate() * 0.55 : this.fireRate();
      const bSpeed = p.overdriveT > 0 ? PLAYER.bulletSpeed * 1.35 : PLAYER.bulletSpeed;
      const spread = p.spreadT > 0 ? [-0.16, 0, 0.16] : [0];
      for (const off of spread) {
        const bx = p.x + Math.cos(p.angle) * (p.r + 8);
        const by = p.y + Math.sin(p.angle) * (p.r + 8);
        this.bullets.push(makeBullet(bx, by, p.angle + off, bSpeed));
      }
      this.stats.shots += spread.length;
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
      this.shards.push(makeShard(this.rng, VIEW.w, VIEW.h, chance(this.rng, plan.emberChance) ? 'ember' : 'star'));
    }
  }

  updateBullets(dt) {
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
    }
    this.bullets = this.bullets.filter((b) => b.life > 0 && b.x > -20 && b.x < VIEW.w + 20 && b.y > -20 && b.y < VIEW.h + 20);

    // Bullets vs enemies.
    for (const b of this.bullets) {
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (circleHit(b, e)) {
          b.life = 0;
          e.hp -= this.bulletDamage();
          e.flash = 0.09;
          this.stats.hits += 1;
          burst(this.particles, b.x, b.y, '#ffffff', 3, 120, 0.25, 2);
          // Boss hits shake the screen — every MAW hit lands heavy.
          if (e.type === 'maw') this.shake = Math.min(14, this.shake + 1.5);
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
    const col = e.type === 'maw' ? COLORS.maw : e.type === 'chaser' ? COLORS.chaser : e.type === 'spitter' ? COLORS.spitter : e.type === 'weaver' ? COLORS.weaver : COLORS.drifter;
    // Iter-3: explosions are BIG — nearly double the particles, bigger shake.
    burst(this.particles, e.x, e.y, col, e.type === 'maw' ? 70 : 34, 320, 0.8, 5);
    if (e.type === 'maw') burst(this.particles, e.x, e.y, '#ffffff', 24, 380, 0.6, 4);
    this.shake = Math.min(14, this.shake + (e.type === 'maw' ? 16 : 6));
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
      const n = Math.max(1, Math.round(2 * (this.plan.dropMul || 1)));
      for (let i = 0; i < n; i++) {
        const s = makeShard(this.rng, VIEW.w, VIEW.h, 'star');
        s.x = e.x + range(this.rng, -20, 20);
        s.y = e.y;
        s.vy = 40;
        this.shards.push(s);
      }
    }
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
      }
      // Enemy touches the player: a clear reason for every death.
      // Kill the enemy FIRST so its score lands before damagePlayer() — the
      // game-over best-score save must count the kill that happened on the
      // same frame (iter-2 bug: best saved 150 short of the final score).
      if (p.alive && p.invuln <= 0 && circleHit(e, p)) {
        if (e.type !== 'maw') this.killEnemy(e);
        this.damagePlayer(e.x, e.y);
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0 && e.y < VIEW.h + 80 && e.x > -80 && e.x < VIEW.w + 80);
  }

  updateShards(dt) {
    const p = this.player;
    const magnetR = this.magnetRadius();
    for (const s of this.shards) {
      s.rot += s.vr * dt;
      if (magnetR > 0 && p.alive) {
        const dx = p.x - s.x;
        const dy = p.y - s.y;
        const d = Math.hypot(dx, dy);
        if (d < magnetR && d > 1) {
          s.x += (dx / d) * 420 * dt;
          s.y += (dy / d) * 420 * dt;
        }
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y > VIEW.h + 24 || s.x < -30 || s.x > VIEW.w + 30) continue;
      if (p.alive && circleHit(s, { x: p.x, y: p.y, r: p.r + 10 })) {
        s.y = VIEW.h + 999; // consumed below
        this.collected += 1;
        this.bank += 1; // Iter-5: every shard is shop currency too
        this.bumpCombo();
        const mult = this.comboMult();
        let pts = Math.round(s.value * mult);
        let label = `+${pts}`;
        // BRAVE: the shard sat within arm's reach of a live enemy.
        const near = this.enemies.some((e) => Math.hypot(e.x - s.x, e.y - s.y) < BRAVE_RADIUS + e.r);
        if (near) {
          this.brave += 1;
          pts += SCORE.braveBonus;
          label = `BRAVE +${pts}`;
          this.sfx.brave();
          burst(this.particles, s.x, s.y, '#ffd76a', 10, 180, 0.5, 3);
        } else {
          this.sfx.collect(this.combo);
          burst(this.particles, s.x, s.y, s.color, 6, 140, 0.4, 3);
        }
        this.addScore(pts, s.x, s.y, label);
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
    burst(this.particles, p.x, p.y, u.color, 14, 200, 0.5, 3);
    this.sfx.powerup();
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.98;
      pt.vy *= 0.98;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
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
      burst(this.particles, p.x, p.y, COLORS.powerShield, 22, 260, 0.6, 4);
      this.floaters.push(makeFloater(p.x, p.y - 30, 'SHIELD DOWN', COLORS.powerShield, 18));
      this.shake = Math.min(14, this.shake + 6);
      this.sfx.hit();
      return;
    }
    this.lives -= 1;
    this.combo = 0;
    this.comboT = 0;
    this.streak = 0; // a hit ends the kill-streak
    p.invuln = PLAYER.invulnTime;
    burst(this.particles, p.x, p.y, COLORS.ship, 30, 320, 0.8, 4);
    burst(this.particles, p.x, p.y, COLORS.danger, 16, 220, 0.6, 3);
    this.shake = 14;
    this.sfx.hit();
    if (this.lives <= 0) {
      p.alive = false;
      burst(this.particles, p.x, p.y, COLORS.ship, 60, 420, 1.1, 5);
      this.gameOver();
    } else {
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

  gameOver() {
    this.state = 'over';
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
    const input = this.input;
    if (this.state === 'title' && (input.wasPressed('enter') || input.wasPressed(' '))) {
      this.start();
    } else if (this.state === 'over' && (input.wasPressed('r') || input.wasPressed('enter'))) {
      this.start();
    } else if (this.state === 'shop') {
      // Iter-5 shop controls: W/S or arrows move the selection, Enter buys
      // (or continues on the CONTINUE row), 1-5 buy directly, C continues.
      if (input.wasPressed('w') || input.wasPressed('arrowup')) {
        this.shopSel = (this.shopSel + 5) % 6;
      } else if (input.wasPressed('s') || input.wasPressed('arrowdown')) {
        this.shopSel = (this.shopSel + 1) % 6;
      }
      if (input.wasPressed('enter') || input.wasPressed(' ')) {
        if (this.shopSel === 5) this.shopContinue();
        else if (!this.buyUpgrade(SHOP_ITEMS[this.shopSel].id)) this.sfx.blip(160, 120, 0.1, 'square', 0.6);
      }
      for (let i = 0; i < 5; i++) {
        if (input.wasPressed(String(i + 1))) {
          this.shopSel = i;
          if (!this.buyUpgrade(SHOP_ITEMS[i].id)) this.sfx.blip(160, 120, 0.1, 'square', 0.6);
        }
      }
      if (input.wasPressed('c')) this.shopContinue();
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
      }
    } else if (this.state === 'playing' && input.wasPressed('p')) {
      this.state = 'paused';
    } else if (this.state === 'paused' && input.wasPressed('p')) {
      this.state = 'playing';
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
