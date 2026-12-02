# Pillar 4 (Iter-8) — Applied

All three Parts applied to the working tree on top of iter-7 (`155f208`).
Code taken verbatim from the chat transcript (side chat `345bb5be-146f-44d4-93b1-e2760d5de5b2`):
Part 1 = assistant message seq 362785, Part 2 = corrected message seq 362971
(also `/tmp/pillar4-part2.txt`, byte-identical), Part 3 = assistant message seq 363071.
Applied in order Part 1 → Part 2 → Part 3. No commit, tag, push, playtest,
screenshots, bundle, or kit check done (parent's job).

## Files changed (7)

`git diff --stat`: 7 files, +886 / −47.

### game/src/config.js — Parts 1, 2, 3
- Part 1: `COLORS.grid` opacity 0.07 → 0.03.
- Part 2: `COLORS` += bomber `#ff4d00`, splitter `#9d6bff`, mini `#c9a6ff`,
  sniper `#ff1a4d`; `SCORE` += bomber 175, splitter 250, mini 75, sniper 225;
  new `BOMBER = { fuse: 1.0, radius: 120, damage: 3, trigger: 150 }`,
  `SNIPER = { charge: 1.5, cooldown: 2.5, boltSpeed: 900 }` after GRAVITY.
- Part 3: `COLORS.plasma = '#e066ff'`; new
  `BOMB = { cost: 30, max: 3, damage: 10 }` after SNIPER;
  `SHOP_LAYOUT` += `bombW: 340, bombH: 40, bombY: 630`.

### game/src/entities.js — Parts 2, 3
- Part 2: import `SNIPER`; new factories `makeBomber`, `makeSplitter`,
  `makeMiniSplitter`, `makeSniper` (after `makeSpitter`, before `makeOrb`).
- Part 3: `makeBullet` gains `dmg: 1` and `shotgun: false`.

### game/src/input.js — Part 3
- New `get bombPressed()` getter (E or X, edge-triggered) after `dashing`.

### game/src/audio.js — Part 3
- New `evolve()` (rising 5-note arpeggio) after `waveClear()`.

### game/src/game.js — Parts 2, 3
- Part 2: imports `BOMBER`, `SNIPER`, `makeBomber`, `makeMiniSplitter`,
  `makeSniper`, `makeSplitter`; `resetRun` += `this.chainKills = []`;
  `spawnOne` += bomber/splitter/sniper; `killEnemy` burst color covers the
  new types + splitter splits into 2 minis; new `explodeBomber()` after
  `killEnemy`; `updateEnemies` += bomber/splitter/mini/sniper branches,
  per-enemy-mass gravity, sniper exempt from pull/eat, armed-bomber touch
  detonates, chain kills processed after the loop.
- Part 3: import `BOMB`; `resetRun` cardScale 6→7 slots, `bombs = 1`,
  `weaponEvolved = false`, shopSel comment gains row 6; `startWave`
  restocks +1 bomb when `n > 1`; new `useBomb()` + `buyBomb()` after
  `explodeBomber`; fire logic gains evolution check + 5-pellet shotgun
  spread; `updateBullets` damage from `b.dmg`; `handleKeys` shop cycles
  0..6, Enter row 6 buys bomb, `b` buys direct, bomb pill click buys,
  E/X bomb key in `playing` only; `updateUi` hover gains bomb pill,
  scale loop runs 7 slots.

### game/src/waves.js — Part 2
- `wavePlan` += bombers (n≥3), splitters (n≥4), snipers (n≥4) + total;
  `buildQueue` += the three types to the shuffled deck (minis never queued).

### game/src/render.js — Parts 1, 2, 3
- Part 1: constructor star layers fixed (radius tied to layer, inverted
  parallax Small-fast/Large-slow) + cached vignette gradient + 1×4
  scanline pattern; `drawBackground` star loop inverted + large-star halo;
  `draw()` calls new `drawPost()` (vignette + scanlines 0.04 + MAW red
  wash) after world restore; `drawShipIcon` gains `shadow` param + drop
  shadow + additive engine glow + neon wing stripes + cyan canopy
  gradient; HUD life icons pass `shadow = false`; new `shade3D()` +
  call in `drawEnemies`; `drawBullets` two-layer (additive glow + white
  core, no shadowBlur); `drawOrbs` fading tail; 4px dark drop shadow on
  HUD/title/game-over/paused/shop body text, with glow titles exempted
  (offset 0) and shadow reset at each screen's end.
- Part 2: import `BOMBER`, `SNIPER`; `drawEnemies` dispatch += the four
  new types; new `drawBomber`, `drawSplitter`, `drawMini`, `drawSniper`
  (after `drawMaw`, before `drawOrbs`); `drawOrbs` sniper-bolt branch
  (red-white tracer streak, `continue`) before the plasma-ball body.
- Part 3: import `BOMB`; `drawHud` bomb counter pill left of kills pill
  (`BOMB ×N  [E]`, text label — no emoji, per the approved deviation);
  `drawBullets` full replacement adding the shotgun branch (larger
  plasma pellets); muzzle flash ×1.6 + plasma when evolved; `drawShop`
  bomb pill before the hint text (glassCard row 6, MAXED at 3) + hint
  gains `B BUY BOMB`; title controls line gains `BOMB  E / X`.

## Deviations from the transcript

1. **Part 3, game.js import (formatting only).** The transcript's OLD shows
   the config import as one line, but after Part 2 the disk import is
   multi-line. Same change applied to the real text: `BOMB` added at the
   start of the first import line. No semantic difference.
2. **Part 2, render.js dispatch (ordering, per the transcript's own note).**
   The transcript's NEW block ends at the weaver line; on disk the Part 1
   `shade3D` call follows it. The four new dispatch lines were inserted
   between the weaver line and the `shade3D` call, so `shade3D` still runs
   after the dispatch for all types — exactly what the transcript's note
   ("the Part 1 shade3D call after the dispatch covers them too") intends.
3. **No other deviations.** Every other edit is verbatim from the
   transcript, including the six Part 3 deviations Bos already approved
   (bombPressed getter, restock `n > 1` guard, weaponEvolved on game,
   flashT gold wash, text-label bomb counter, Triple Shot ignored once
   evolved) and the Part 2 sniper-as-900-px/s-projectile design.

## Verification

`node --check` clean on all 7 changed files (run after Part 1, after
Part 2, and after Part 3 — final run):
- config.js OK, entities.js OK, game.js OK, input.js OK, audio.js OK,
  render.js OK, waves.js OK.

Cross-reference spot-checks (grep): `drawPost` defined + called;
`shade3D` defined + called; `drawBomber/drawSplitter/drawMini/drawSniper`
defined + dispatched; `useBomb/buyBomb` defined + called from handleKeys;
`input.bombPressed` getter defined + read in handleKeys; `sfx.evolve()`
defined + called; `BOMB`/`SNIPER`/`BOMBER` imported everywhere used;
`COLORS.plasma` defined + used in game.js + render.js; `game.bombs`
initialized in `resetRun` and read by HUD + shop pill.

NOT verified here (parent's job): playtest, screenshots, bundle, kit check.
Known playtest watch-items from the transcript: bomber wobble → arm at
150px → 1.0s red pulse/swell → detonation + chain kills; splitter →
2 minis; sniper laser thickens over 1.5s → 900 px/s bolt; bomb E/X clears
orbs + 10 dmg + restock on wave clear; shop W/S cycles 0–6; evolution
after RAPID FIRE L3 + HEAVY ROUNDS L3 → 5 plasma pellets.
