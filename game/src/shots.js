// VOID HARVEST — deterministic screenshot states. One job: stage the game
// for the camera. Each shot builds a real mid-game moment from a fixed seed,
// steps the simulation forward so particles and positions settle, then the
// main loop freezes the frame. Nothing here is faked: the same update code
// runs, only the starting state is scripted.
import { mulberry32 } from './random.js';
import { VIEW } from './config.js';
import {
  makeChaser, makeDrifter, makePowerup, makeShard, makeSpitter,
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

function scatterEnemies(game, nDrift, nChase, nSpit) {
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
}

export function setupShot(game, name) {
  // NOTE: baseState() calls game.start(), which replaces game.player with a
  // fresh object — so the player handle must be taken AFTER baseState, never
  // before (a stale handle silently stages nothing).
  if (name === 'cover') {
    // Wave 3 mid-fight: the ship firing into a crowd, shards everywhere.
    baseState(game, 101, 3, 12450, 3, 4);
    const p = game.player;
    p.x = 640; p.y = 520;
    scatterShards(game, 12);
    scatterEnemies(game, 5, 2, 1);
    game.input.mouse.x = 760; game.input.mouse.y = 220;
    game.input.mouse.down = true;
    settle(game, 40);
  } else if (name === 'action') {
    // Wave 5, triple shot live, a spitter raining orbs, combo burning.
    baseState(game, 202, 5, 28900, 2, 7);
    const p = game.player;
    p.x = 560; p.y = 480;
    p.spreadT = 8;
    scatterShards(game, 10, 100, 420);
    scatterEnemies(game, 6, 3, 2);
    const maw = makeDrifter(game.rng, VIEW.w, game.plan.speedScale, true);
    maw.x = 950; maw.y = 200;
    game.enemies.push(maw);
    game.input.mouse.x = 980; game.input.mouse.y = 180;
    game.input.mouse.down = true;
    settle(game, 50);
  } else if (name === 'power') {
    // Wave 4: shield + magnet on, shards streaming into the ship.
    baseState(game, 303, 4, 18750, 3, 8);
    const p = game.player;
    p.x = 640; p.y = 420;
    p.shield = 6;
    p.magnetT = 10;
    scatterShards(game, 16, 140, 380);
    scatterEnemies(game, 3, 2, 1);
    game.powerups.push(makePowerup(game.rng, 880, 300, 'life'));
    game.input.mouse.x = 300; game.input.mouse.y = 260;
    game.input.mouse.down = true;
    settle(game, 40);
    // Re-assert after the settle: a chaser may have brushed the shield mid-sim.
    p.shield = 6;
    p.magnetT = 10;
  } else if (name === 'over') {
    // Game over: final score, wave reached, full stat line.
    baseState(game, 404, 7, 41200, 0, 0);
    const p = game.player;
    p.alive = false;
    game.kills = 143;
    game.collected = 386;
    game.maxCombo = 11;
    game.brave = 27;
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
