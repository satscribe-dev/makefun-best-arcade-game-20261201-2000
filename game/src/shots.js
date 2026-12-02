// VOID HARVEST — deterministic screenshot states. One job: stage the game
// for the camera. Each shot builds a real mid-game moment from a fixed seed,
// steps the simulation forward so particles and positions settle, then the
// main loop freezes the frame. Nothing here is faked: the same update code
// runs, only the starting state is scripted.
// Iter-2: the four shots are four DIFFERENT moments — menu, boss duel,
// overdrive harvest, game over — not four crops of one fight.
import { mulberry32 } from './random.js';
import { COLORS, VIEW } from './config.js';
import {
  burst, makeChaser, makeDrifter, makeFloater, makeOrb, makePowerup, makeShard, makeSpitter, makeWeaver,
} from './entities.js';
import { wavePlan } from './waves.js';

// Step the game forward a fixed number of frames at 60fps so motion blur,
// particles and bullet trails look lived-in instead of posed.
function settle(game, frames = 45) {
  for (let i = 0; i < frames; i++) game.update(1 / 60);
}

function baseState(game, seed, wave, score, lives, combo) {
  game.rng = mulberry32(seed);
  game.start();
  game.wave = wave;
  game.plan = wavePlan(wave);
  game.objective = game.plan.objective;
  game.waveTotal = game.plan.total;
  game.score = score;
  game.displayScore = score;
  game.lives = lives;
  game.combo = combo;
  game.comboT = 2.0;
  game.maxCombo = Math.max(game.maxCombo, combo);
  game.bannerT = 0;
  game.enemies = [];
  game.shards = [];
  game.bullets = [];
  game.orbs = [];
  game.powerups = [];
  game.floaters = [];
  game.spawnQueue = [];
}

function scatterShards(game, n, yMin = 120, yMax = 520) {
  const rng = game.rng;
  for (let i = 0; i < n; i++) {
    const s = makeShard(rng, VIEW.w, VIEW.h, rng() < 0.2 ? 'ember' : 'star');
    s.x = 80 + rng() * (VIEW.w - 160);
    s.y = yMin + rng() * (yMax - yMin);
    s.vy = 40 + rng() * 50;
    game.shards.push(s);
  }
}

function scatterEnemies(game, nDrift, nChase, nSpit, nWeave = 0) {
  const rng = game.rng;
  for (let i = 0; i < nDrift; i++) {
    const e = makeDrifter(rng, VIEW.w, game.plan.speedScale);
    e.x = 100 + rng() * (VIEW.w - 200);
    e.y = 100 + rng() * 320;
    game.enemies.push(e);
  }
  for (let i = 0; i < nChase; i++) {
    const e = makeChaser(rng, VIEW.w, game.plan.speedScale);
    e.x = 120 + rng() * (VIEW.w - 240);
    e.y = 110 + rng() * 260;
    game.enemies.push(e);
  }
  for (let i = 0; i < nSpit; i++) {
    const e = makeSpitter(rng, VIEW.w, game.plan.speedScale);
    e.x = 150 + rng() * (VIEW.w - 300);
    e.y = 110 + rng() * 120;
    game.enemies.push(e);
  }
  for (let i = 0; i < nWeave; i++) {
    const e = makeWeaver(rng, VIEW.w, game.plan.speedScale);
    e.x = 150 + rng() * (VIEW.w - 300);
    e.y = 90 + rng() * 200;
    game.enemies.push(e);
  }
}

export function setupShot(game, name) {
  // NOTE: baseState() calls game.start(), which replaces game.player with a
  // fresh object — so the player handle must be taken AFTER baseState, never
  // before (a stale handle silently stages nothing).
  if (name === 'cover') {
    // TITLE SCREEN: the menu itself — hero ship, big Orbitron title, BEST
    // score, legend row, with shards + drifters alive behind the overlay.
    game.rng = mulberry32(101);
    game.state = 'title';
    game.time = 2.0;
    game.best = 41200;
    game.wave = 1;
    game.plan = wavePlan(1);
    game.waveTotal = game.plan.total;
    game.score = 0;
    game.displayScore = 0;
    game.lives = 3;
    game.enemies = [];
    game.shards = [];
    game.bullets = [];
    game.orbs = [];
    game.powerups = [];
    game.floaters = [];
    game.spawnQueue = [];
    game.player.x = 640;
    game.player.y = 590;
    game.player.angle = -Math.PI / 2;
    scatterShards(game, 18, 60, 680);
    scatterEnemies(game, 6, 2, 1, 1);
    game.render();
    document.title = 'SHOT-READY';
    return;
  } else if (name === 'action') {
    // WAVE 5 BOSS DUEL, close range: the ship right under the MAW (12/26 HP),
    // boss bar across the HUD, triple shot + overdrive live, orbs inbound.
    // Iter-3: the busiest frame — 10+ hostiles, 4 orbs, kill floaters and a
    // fresh explosion burst frozen mid-blast.
    baseState(game, 202, 5, 28900, 2, 7);
    const p = game.player;
    p.x = 640; p.y = 520;
    p.spreadT = 8;
    p.overdriveT = 6;
    game.collected = 214;
    game.kills = 61;
    scatterShards(game, 16, 100, 420);
    scatterEnemies(game, 5, 3, 2, 3);
    const sp = makeSpitter(game.rng, VIEW.w, game.plan.speedScale);
    sp.x = 1050; sp.y = 160; sp.hoverY = 160;
    game.enemies.push(sp);
    game.orbs.push(makeOrb(1050, 180, 640, 500));
    game.orbs.push(makeOrb(980, 200, 660, 520));
    game.orbs.push(makeOrb(220, 180, 620, 500));
    game.orbs.push(makeOrb(300, 240, 700, 540));
    game.input.mouse.x = 640; game.input.mouse.y = 240;
    game.input.mouse.down = true;
    settle(game, 50);
    // The MAW is staged AFTER the settle: triple shot + overdrive would
    // otherwise kill it mid-sim and the boss duel would have no boss.
    const maw = makeDrifter(game.rng, VIEW.w, game.plan.speedScale, true);
    maw.x = 640; maw.y = 240;
    maw.hp = 12;
    game.enemies.push(maw);
    p.spreadT = 8;
    p.overdriveT = 6;
    // Fresh kill evidence, staged after the settle so nothing has faded.
    burst(game.particles, 420, 300, COLORS.drifter, 30, 320, 0.8, 5);
    burst(game.particles, 860, 340, COLORS.chaser, 24, 300, 0.7, 5);
    game.floaters.push(makeFloater(420, 280, '+100', COLORS.gold, 18));
    game.floaters.push(makeFloater(860, 320, '+150', COLORS.gold, 18));
    // Iter-4: close-up trio — one of each classic hostile staged near the
    // ship so the new enemy sprites read at a glance (pushed after the
    // settle, like the MAW, so they render at exact positions).
    const d0 = makeDrifter(game.rng, VIEW.w, game.plan.speedScale);
    d0.x = 470; d0.y = 330; d0.rot = 0.6;
    game.enemies.push(d0);
    const c0 = makeChaser(game.rng, VIEW.w, game.plan.speedScale);
    c0.x = 830; c0.y = 300;
    game.enemies.push(c0);
    const s0 = makeSpitter(game.rng, VIEW.w, game.plan.speedScale);
    s0.x = 1020; s0.y = 430; s0.hoverY = 430;
    game.enemies.push(s0);
    game.bannerT = 0;
  } else if (name === 'power') {
    // WAVE 6 OVERDRIVE HARVEST, bottom-right corner staging: combo x14,
    // magnet + shield + overdrive all live, shards streaming into the ship
    // from the right edge, weavers zigzagging in from the left.
    // Iter-3: denser — 26 shards, 13 hostiles, an extra TRIPLE SHOT pickup.
    baseState(game, 303, 6, 47100, 3, 14);
    const p = game.player;
    p.x = 920; p.y = 560;
    p.shield = 6;
    p.magnetT = 10;
    p.overdriveT = 7;
    game.collected = 342;
    game.kills = 98;
    const rng = game.rng;
    for (let i = 0; i < 26; i++) {
      const s = makeShard(rng, VIEW.w, VIEW.h, rng() < 0.25 ? 'ember' : 'star');
      s.x = 980 + rng() * 260;
      s.y = 120 + rng() * 420;
      s.vy = 40 + rng() * 50;
      game.shards.push(s);
    }
    scatterEnemies(game, 4, 2, 2, 5);
    game.powerups.push(makePowerup(game.rng, 1080, 300, 'life'));
    game.powerups.push(makePowerup(game.rng, 1120, 200, 'overdrive'));
    game.powerups.push(makePowerup(game.rng, 1010, 160, 'spread'));
    game.input.mouse.x = 300; game.input.mouse.y = 200;
    game.input.mouse.down = true;
    settle(game, 40);
    // Re-assert after the settle: a chaser may have brushed the shield mid-sim.
    p.shield = 6;
    p.magnetT = 10;
    p.overdriveT = 7;
    game.bannerT = 0;
  } else if (name === 'over') {
    // Game over: final score, wave reached, full stat line incl. accuracy +
    // time survived.
    baseState(game, 404, 7, 41200, 0, 0);
    const p = game.player;
    p.alive = false;
    game.kills = 143;
    game.collected = 386;
    game.maxCombo = 11;
    game.brave = 27;
    game.stats.shots = 812;
    game.stats.hits = 431;
    game.runTime = 287;
    game.state = 'over';
    game.time = 4;
    settle(game, 10);
    game.state = 'over';
  } else {
    baseState(game, 505, 1, 0, 3, 0);
    settle(game, 30);
  }
  // A hit mid-settle leaves the ship blinking on its invulnerability timer;
  // a staged shot must show the ship solid.
  if (game.state === 'playing') game.player.invuln = 0;
  game.render();
  document.title = 'SHOT-READY';
}
