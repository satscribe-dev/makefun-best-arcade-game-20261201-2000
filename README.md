# VOID HARVEST

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/satscribe-dev/makefun-best-arcade-game-20261201-2000/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/satscribe-dev/makefun-best-arcade-game-20261201-2000/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

An original arcade game for the [best-arcade-game-20261201-2000 bounty](https://make.fun/bounty/best-arcade-game-20261201-2000): pilot the harvester **MOTE** through a neon void, harvest falling star shards, and survive escalating waves of drifters, hunters, and spitters.

## How to play

Open `game/index.html` in a desktop browser — no build step, no network, everything is static files.

| Input | Action |
|---|---|
| WASD / arrows | Fly |
| Mouse | Aim |
| Hold Space / click | Fire |
| Shift / right-click | Dash (brief invulnerability, 1.5 s cooldown) |
| P | Pause |
| M | Mute |
| Enter / R | Start / instant restart |

## The rules, in ten seconds

- **Shards are points.** Catch falling star shards (+50) and embers (+150).
- **Chain them.** Collecting quickly builds a combo multiplier up to ×8.
- **Risk pays.** A shard grabbed within arm's reach of a live enemy scores a **BRAVE** bonus (+100).
- **Waves escalate.** Drifters split when shot, chasers hunt you, spitters shoot back, and every 5th wave brings a big MAW.
- **Power-ups drop from kills:** Triple Shot, Shield, Magnet, Slow Time, and a rare +1 Life.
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

`1-cover.jpg` is the cover: wave 3 mid-fight with score, lives, and wave on the HUD. `2-action.jpg` is wave 5 with triple shot and the MAW. `3-power.jpg` shows shield + magnet harvesting. `4-over.jpg` is the game-over screen with the final score and run stats. All four are real renders of this game's own code, staged deterministically with `?shot=` and captured in headless Chrome.
