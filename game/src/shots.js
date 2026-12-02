// VOID HARVEST — deterministic screenshot states. One job: stage the game
// for the camera. Each shot builds a real mid-game moment from a fixed seed,
// steps the simulation forward so particles and positions settle, then the
// main loop freezes the frame. Nothing here is faked: the same update code
// runs, only the starting state is scripted.
// Iter-2: the four shots are four DIFFERENT moments — menu, boss duel,
// overdrive harvest, game over — not four crops of one fight.
import { mulberry32 } from './random.js';
import { COLORS, MUTATIONS, VIEW } from './config.js';
import {
  makeChaser, makeDrifter, makeFloater, makeOrb, makePowerup, makeShard, makeSpitter, makeWeaver,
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
  game.bannerText = game.plan.name; // else the banner keeps wave 1's name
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
    // Staged skin: the NOVA dart (gold) — the sleekest silhouette at 2.6x.
    game.skinIdx = 2;
    scatterShards(game, 18, 60, 680);
    scatterEnemies(game, 6, 2, 1, 1);
    game.render();
    document.title = 'SHOT-READY';
    return;
  } else if (name === 'action') {
    // WAVE 5 BOSS DUEL under a SWARM mutation, close range: the ship right
    // under the MAW (12/26 HP), boss bar across the HUD, triple shot +
    // overdrive live, orbs inbound — and the sky packed with +40% hostiles.
    // Iter-3: the busiest frame. Iter-5: the mutation banner + chip show.
    baseState(game, 202, 5, 28900, 2, 7);
    game.plan = wavePlan(5, MUTATIONS.swarm);
    game.mutation = game.plan.mutation;
    game.waveTotal = game.plan.total;
    game.objective = game.plan.objective;
    const p = game.player;
    p.x = 640; p.y = 520;
    p.spreadT = 8;
    p.overdriveT = 6;
    game.collected = 214;
    game.kills = 61;
    // Bos 3 Dec 01:56 WIB: "musuhnya ss pas rame" — the action shot is
    // staged at the busiest moment, so the field is packed: 30 scattered
    // hostiles + the extra spitter + the MAW + the close-up trio = 35.
    scatterShards(game, 24, 100, 420);
    scatterEnemies(game, 14, 6, 4, 6);
    const sp = makeSpitter(game.rng, VIEW.w, game.plan.speedScale);
    sp.x = 1050; sp.y = 160; sp.hoverY = 160;
    game.enemies.push(sp);
    game.orbs.push(makeOrb(1050, 180, 640, 500));
    game.orbs.push(makeOrb(980, 200, 660, 520));
    game.orbs.push(makeOrb(220, 180, 620, 500));
    game.orbs.push(makeOrb(300, 240, 700, 540));
    game.input.mouse.x = 900; game.input.mouse.y = 360;
    game.input.mouse.down = true;
    settle(game, 50);
    // Pillar 3: gravity pulls the ship toward the hole during the 50-frame
    // settle — re-pin it to the staged duel position (and zero velocity)
    // so the boss composition holds.
    p.x = 640; p.y = 520; p.vx = 0; p.vy = 0;
    // Wipe settle debris: a hit mid-sim leaves a shield burst + HIT floater
    // on the ship and a random shield drop in the HUD — the staged frame
    // must show the ship solid, with only the two intentional kill bursts.
    game.particles.clear();
    game.floaters = [];
    game.lives = 2;
    p.shield = 0;
    // The MAW is staged AFTER the settle: triple shot + overdrive would
    // otherwise kill it mid-sim and the boss duel would have no boss.
    // Iter-5: staged low (y=430) so the wave banner + mutation line up top
    // never cover the boss.
    // Bos 3 Dec 02:33 WIB: "pesawat player sama boss jangan sedeket itu" —
    // the old spot (640,430) was only 90px from the player, basically
    // touching. Now the MAW sits up-right (960,340), ~370px from the ship,
    // clear of the banner text (ends ~x865) and of the player.
    const maw = makeDrifter(game.rng, VIEW.w, game.plan.speedScale, true);
    maw.x = 960; maw.y = 340;
    maw.hp = 12;
    maw.rot = 0; // eyes on top, mouth facing the camera, for the shot
    game.enemies.push(maw);
    p.spreadT = 8;
    p.overdriveT = 6;
    // Fresh kill evidence, staged after the settle so nothing has faded.
    game.particles.burst(420, 300, COLORS.drifter, 30, 320, 0.8, 5);
    game.particles.burst(860, 340, COLORS.chaser, 24, 300, 0.7, 5);
    game.floaters.push(makeFloater(420, 280, '+100', COLORS.gold, 18));
    game.floaters.push(makeFloater(860, 320, '+150', COLORS.gold, 18));
    // Iter-4: close-up trio — one of each classic hostile staged near the
    // ship so the new enemy sprites read at a glance (pushed after the
    // settle, like the MAW, so they render at exact positions).
    // Iter-5: staged below the banner's mutation line (y=302).
    const d0 = makeDrifter(game.rng, VIEW.w, game.plan.speedScale);
    d0.x = 470; d0.y = 360; d0.rot = 0.6;
    game.enemies.push(d0);
    const c0 = makeChaser(game.rng, VIEW.w, game.plan.speedScale);
    c0.x = 860; c0.y = 380;
    game.enemies.push(c0);
    const s0 = makeSpitter(game.rng, VIEW.w, game.plan.speedScale);
    s0.x = 1020; s0.y = 430; s0.hoverY = 430;
    game.enemies.push(s0);
    // Iter-5: the wave banner stays up for the shot, mutation line included.
    game.bannerT = 1.5;
    // Staged for the camera: owned skills so the SKILLS panel shows filled
    // pips + Lv (not all "—"), and the EMBER gunboat — the bulkiest, most
    // distinct hull — so the bigger player ship reads at a glance. Set
    // AFTER the settle so the sim runs exactly as before.
    game.upg = { fire: 2, dmg: 1, mag: 3, life: 1, dash: 2 };
    game.skinIdx = 1;
  } else if (name === 'power') {
    // Iter-6: THE SUPPLY DEPOT on the FIRST visit — wave 1 cleared, 42
    // shards in the bank, nothing owned yet, so all five tier-1 prices show
    // (35/35/25/50/35) and four of them are affordable right away. MAGNET
    // COIL (cheapest, 25) selected; next wave previewed as SWIFT.
    baseState(game, 303, 1, 12400, 3, 6);
    game.plan = wavePlan(1);
    game.objective = game.plan.objective;
    game.waveTotal = game.plan.total;
    game.collected = 42;
    game.kills = 11;
    game.bank = 42;
    game.upg = {};
    game.shopSel = 2;
    game.nextMutation = MUTATIONS.swift;
    game.enemies = [];
    game.shards = [];
    game.bullets = [];
    game.orbs = [];
    game.powerups = [];
    game.floaters = [];
    game.spawnQueue = [];
    scatterShards(game, 12, 120, 560);
    game.state = 'shop';
    game.bannerT = 0;
    // Staged skin: SPECTRE (stealth) — the frozen HUD's SKINS panel
    // highlights it behind the depot overlay.
    game.skinIdx = 3;
  } else if (name === 'over') {
    // Game over: final score, wave reached, full stat line incl. accuracy +
    // time survived. Iter-5: the run report lists the upgrades bought and
    // the mutations faced.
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
    game.upg = { fire: 2, dmg: 1, mag: 1, life: 1, dash: 0 };
    game.skinIdx = 1; // EMBER gunboat — the HUD life icons read as the bulky hull.
    game.mutationsSeen = 6;
    game.bank = 120;
    game.state = 'over';
    game.time = 4;
    // Pillar 2: the staged shot must show the LANDED count-up, not 0 —
    // gameOver() is never called here (state is set directly), so set the
    // count-up state explicitly. overT = 1 also unlocks the NEW BEST line.
    game.overScore = game.score;
    game.overT = 1;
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
