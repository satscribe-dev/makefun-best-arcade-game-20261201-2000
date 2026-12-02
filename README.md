# VOID HARVEST

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/satscribe-dev/makefun-best-arcade-game-20261201-2000/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/satscribe-dev/makefun-best-arcade-game-20261201-2000/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

An original arcade game for the [best-arcade-game-20261201-2000 bounty](https://make.fun/bounty/best-arcade-game-20261201-2000): pilot the harvester **MOTE** through a neon void, harvest falling star shards, and survive escalating waves of drifters, hunters, and spitters. **Every run plays differently:** each wave from wave 2 rolls a mutation (SWARM, ARMORED, RICH FIELD, SWIFT, EMBER STORM), and every cleared wave opens the **Supply Depot** — spend harvested shards on permanent upgrades (Rapid Fire, Heavy Rounds, Magnet Coil, Extra Hull, Swift Dash) and build a different ship each run.

## How to play

Open `game/index.html` in a desktop browser — no build step, no network, everything is static files.

| Input | Action |
|---|---|
| WASD / arrows | Fly |
| Mouse | Aim |
| Hold Space / click | Fire |
| Shift / right-click | Dash (brief invulnerability, 1.5 s cooldown) |
| P | Pause (run report) |
| M | Mute |
| W/S or ↑/↓ (in shop) | Pick an upgrade |
| Enter / 1–5 / click (in shop) | Buy · Enter on CONTINUE starts the next wave |
| Enter / R | Start / instant restart |

## The rules, in ten seconds

- **Shards are points.** Catch falling star shards (+50) and embers (+150).
- **Chain them.** Collecting quickly builds a combo multiplier up to ×8.
- **Risk pays.** A shard grabbed within arm's reach of a live enemy scores a **BRAVE** bonus (+100).
- **Waves escalate — and open crowded.** Every wave starts with a six-ship opening squad, spawns drip 2–3x faster, drifters arrive in loose clusters, and spitters fan double orbs. Drifters split when shot, chasers hunt you, spitters shoot back, and every 5th wave brings a big MAW.
- **No two runs play the same.** From wave 2, every wave rolls one **mutation** — SWARM (+40% enemies, −10% HP), ARMORED (+60% HP, −15% speed), RICH FIELD (shard rain ×2, −20% enemies), SWIFT (+35% speed), EMBER STORM (embers everywhere) — shown in a big banner and a HUD chip for the whole wave.
- **Supply Depot between waves.** A cleared wave opens the shop: spend harvested shards on permanent run upgrades — Rapid Fire (+15%/level), Heavy Rounds (+1 damage/level), Magnet Coil (shards drift to you, +40%/level), Extra Hull (+1 life), Swift Dash (−25% cooldown/level). Prices rise per level; owned upgrades show as chips in the HUD and in the pause run-report and game-over stats.
- **HD render.** The canvas draws at 2x internal resolution (2560×1440) and downscales to the 1280×720 display, so text, glow and ship edges stay crisp — no network, no extra draw calls.
- **Rich HUD.** Wave name + objective, hostiles-left progress bar, wave timer, kill-streak chip, shield bar, dash cooldown, active power-up timers, and a bottom-center objective tracker.
- **Power-ups drop from kills:** Triple Shot, Shield, Magnet, Slow Time, OVERDRIVE (2x fire rate, orange rounds), and a rare +1 Life.
- **Five hostiles:** drifters that split when shot, chasers that hunt, spitters that shoot back, weavers that zigzag-dive at you, and the MAW boss (26 HP) every 5th wave.
- **Three lives.** A hit costs one life and resets your combo; a shield absorbs one hit instead.

## Structure

- `game/index.html` — the page: canvas + module entry point, no external references.
- `game/src/config.js` — every tuning number (speeds, scores, wave names).
- `game/src/random.js` — seeded RNG so screenshot states reproduce exactly.
- `game/src/audio.js` — all sound synthesized with WebAudio; no audio files.
- `game/src/input.js` — keyboard + mouse state.
- `game/src/entities.js` — factories for player, shards, enemies, power-ups, particles.
- `game/src/waves.js` — the wave director: composition, pacing, escalation.
- `game/src/game.js` — the Game class: states, physics, collisions, scoring, combo.
- `game/src/render.js` — everything the eye sees: starfield, sprites, HUD, screens.
- `game/src/shots.js` — deterministic screenshot states (`?shot=cover|action|power|over`).
- `game/src/main.js` — boot + frame loop.
- `main.ts` — Node 22 program: copies `game/` + `screenshots/` to `/output` and writes `dossier.json` via `vendor/makefun-game.ts`.

## Screenshots

`1-cover.jpg` is the title screen: hero MOTE ship, Orbitron title, BEST score, legend. `2-action.jpg` is a wave 5 boss duel at close range under a SWARM mutation — the MAW at 12/26 HP with its full-width boss bar, triple shot + OVERDRIVE live, 10+ hostiles, four orbs inbound, fresh explosion bursts, and the mutation banner + chip. `3-power.jpg` is the Supply Depot itself: wave 2 cleared, 650 shards in the bank, Rapid Fire + Magnet Coil owned, Heavy Rounds selected, next wave previewed as SWIFT. `4-over.jpg` is the game-over screen with the final score and full run stats (accuracy, time survived, upgrades bought, mutations faced). All four are real renders of this game's own code, staged deterministically with `?shot=` and captured in headless Chrome.
