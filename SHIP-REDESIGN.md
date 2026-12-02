# Ship Redesign — Player + All 9 Enemy Types

Visual redesign only, in `game/src/render.js`. No gameplay, physics,
economy, or balance changes. All function signatures unchanged; all
sizes (`r`) unchanged; no other file touched. No commit/tag/push done
(parent's job).

## Why the old ships looked "burik"

The old hulls were filled with `shadowBlur` (12–22px) on nearly every
ship. A per-element blur smears the silhouette — the ships read as soft,
flat, blurry blobs. The redesign removes `shadowBlur` from every ship
hull and replaces it with what actually reads as "designed": a crisp
dark outline, layered gradients, panel lines/seams, and additive
(`'lighter'`) glows for cores and muzzles. The Part 1 `shade3D` pass
still runs after each enemy draw and complements the new shapes.

Remaining `shadowBlur` uses are NOT ships: the black-hole glow, the
player muzzle flash, and the HUD/title/shop text shadows (set once,
not per-enemy).

## Player ship — `drawShipIcon` (signature unchanged, `shadow` kept)

- Longer needle nose (27 vs 20), swept-back delta wings with NOTCHED
  tips, twin tail fins (new), gun pods under the wings with bright
  muzzles (new).
- Hull: dark outline (`#04121c`) + bright metal gradient
  (`#d8fbff` → `#35f0ff` → `#0e7d99`) + panel lines + spine stripe.
- Canopy: bigger (6.5×3.8), brighter cyan gradient, white specular dot.
- Kept: drop shadow (only when `shadow=true`), twin flickering flames,
  additive engine glow, neon wing stripes, red/green wingtip lights.
- Reads clearly at 0.55x (HUD life icons) — verified in screenshots.

## Enemies

- **Drifter** — was a wobbly flat diamond. Now a jagged crystal
  ARROWHEAD: sharp nose, barbed edges (seeded, so drifters vary),
  dark outline, nose-bright red-glass gradient, inner facet plate,
  glowing core, molten gold cracks, nose rim light.
- **Chaser** — was a decent dart. Now a longer NEEDLE: needle nose,
  thinner fuselage, notched swept fins with dark outlines, spine
  stripe, flickering flame, pulsing red sensor eye with glint.
- **Spitter** — was a flat hex. Now a bulky GUNBOAT: outlined hex
  hull, diagonal armor seams, flank plates, longer twin cannons with
  brighter muzzles, dome turret with an additive orb core, corner
  rivets, blinking warning lights.
- **Weaver** — was twin wings + spine. Now a FORK interceptor: two
  long forward prongs, swept rear wings, thin outlined spine, bright
  cockpit slit with a white glint.
- **Maw** (boss) — was three wobbly plates. Now a DREADNOUGHT: three
  layered OCTAGONS with dark outlines and panel seams, 8 rim spikes,
  thicker curved jaws with 4 teeth each, SIX turrets (was 4), pulsing
  core via additive glow, gold eyes with pupils, rim light.
- **Bomber** — was a spiky mine. Now a round BOMB: metal-gradient
  hull with dark outline, yellow hazard chevrons around the equator,
  hot core, and a real lit FUSE (curved cord + flickering spark).
  Arming swell + red pulse unchanged.
- **Splitter** — was a flat dark hex. Now a heavy TANK: gradient armor
  with dark outline, beveled bright top edge, corner rivets, inner
  plate with seams, big additive violet core.
- **Mini** — was a plain diamond. Now a sharp SHARD arrowhead with
  tiny fins, dark outline, bright core + white glint. (Minis are never
  wave-spawned — verified via splitter kill, which births 2 minis.)
- **Sniper** — was a sleek hull + barrel. Now a RAILGUN platform:
  angular hull with side fins, longer barrel with rail grooves, scope
  glint at the muzzle, a muzzle glow that brightens as the charge
  builds, crimson core with glint. Laser sight logic untouched.

## Verification

- `node --check game/src/render.js` — clean.
- Screenshots re-taken into `repo/screenshots/` (cover, action, power,
  over) — 0 JS errors, 0 external requests. Viewed all 4 + 3 zoomed
  crops (MAW, drifters, player) + a staged new-enemies shot
  (bomber/splitter/mini/sniper) + a splitter-only shot.
- Judgement: ships are visibly sharper and more detailed — the player
  ship reads as a sleek interceptor at every scale, drifters as jagged
  crystals, the MAW as an imposing dreadnought, and each enemy type is
  recognizable by silhouette alone. The sniper laser and bomber fuse
  spark read clearly.
- Note: the mini could not be spawned directly (`spawnOne` has no
  `'mini'` case by design) — verified via splitter kill instead.
