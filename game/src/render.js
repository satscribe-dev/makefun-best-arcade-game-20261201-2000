// VOID HARVEST — everything the eye sees. One job: draw the game.
// Canvas 2D, no images. Fonts are bundled in game/fonts/ (Orbitron display +
// Rajdhani HUD) — zero network requests at runtime.
// HUD rule, always: score across the top, wave top-left, lives top-right.
import { BOMB, BOMBER, COLORS, GRAVITY, HUD_PANELS, MAX_LIVES, SHIP_SCALE, SHOP_ITEMS, SHOP_LAYOUT, SKINS, SNIPER, VIEW, WAVE_TINTS } from './config.js';
import { POWERUP_COLOR } from './entities.js';

const TAU = Math.PI * 2;
// Display face for titles/scores, HUD face for labels. Fallbacks only matter
// if the bundled woff2 somehow fails to load.
const FD = (s) => `900 ${s}px Orbitron, 'Rajdhani', sans-serif`;
const FH = (s) => `700 ${s}px Rajdhani, 'Orbitron', sans-serif`;
const FB = (s) => `700 ${s}px Rajdhani, sans-serif`;

export class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    // Pillar 4 Part 1 — starfield, per spec: Small (1px, fast), Medium
    // (2px, medium), Large (3px, slow, with a faint glow). Radius is tied
    // to the layer now, so the three depths read as three depths. Built
    // once with a seeded RNG so the background never flickers.
    this.stars = [];
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 340; i++) {
      const layer = 1 + Math.floor(rnd() * 3);
      this.stars.push({
        x: rnd() * VIEW.w,
        y: rnd() * VIEW.h,
        r: layer + rnd() * 0.4, // 1px / 2px / 3px by layer
        tw: rnd() * TAU,
        layer,
      });
    }
    // Pillar 4 Part 1 — post-processing assets, built ONCE (zero allocation
    // in the render loop). Vignette: transparent center, 0.7 black at the
    // corners. Scanlines: a 1x4 canvas, one dark row + three transparent.
    this.vignette = ctx.createRadialGradient(
      VIEW.w / 2, VIEW.h / 2, 360, VIEW.w / 2, VIEW.h / 2, 780
    );
    this.vignette.addColorStop(0, 'rgba(0,0,0,0)');
    this.vignette.addColorStop(0.65, 'rgba(0,0,0,0)');
    this.vignette.addColorStop(1, 'rgba(0,0,0,0.7)');
    const scan = document.createElement('canvas');
    scan.width = 1; scan.height = 4;
    const sctx = scan.getContext('2d');
    sctx.fillStyle = 'rgba(0,0,0,1)';
    sctx.fillRect(0, 0, 1, 1); // rows 1-3 stay transparent
    this.scanPattern = ctx.createPattern(scan, 'repeat');
    this.nebulae = [
      { x: 220, y: 150, r: 300, c: COLORS.nebulaA },
      { x: 1080, y: 540, r: 340, c: COLORS.nebulaB },
      { x: 900, y: 110, r: 200, c: COLORS.nebulaA },
      { x: 480, y: 620, r: 240, c: '#0f5b6b' },
      { x: 1180, y: 120, r: 180, c: '#6b1145' },
    ];
  }

  draw(game, time) {
    const ctx = this.ctx;
    ctx.save();
    // --- Step 1: trauma shake — summed sines, not Math.random(). Random
    // jitter is white noise; sines at incommensurate frequencies look
    // like a handheld camera. The tiny rotation sells weight that
    // translation alone can't.
    const tr = game.trauma * game.trauma; // square law
    if (tr > 0.001) {
      const t = game.shakeT;
      const mag = tr * 14; // MAX_SHAKE, px at 2560x1440 internal res
      const ox = mag * (Math.sin(t * 47.3) * 0.6 + Math.sin(t * 89.1) * 0.4);
      const oy = mag * (Math.sin(t * 39.7 + 1.3) * 0.6 + Math.sin(t * 83.5 + 2.1) * 0.4);
      ctx.translate(ox, oy);
      ctx.rotate(tr * 0.02 * Math.sin(t * 61.7));
    }
    // --- Step 3: death zoom — ease from 1.0x to 1.3x around the death
    // point over the 1.5s slow-mo. Center is clamped so the zoomed view
    // never shows outside the arena.
    if (game.state === 'dying' && game.deathSlowmoT > 0) {
      const prog = 1 - game.deathSlowmoT / 1.5;
      const ease = 1 - Math.pow(1 - prog, 3); // easeOutCubic
      const s = 1 + 0.3 * ease;
      const cx = Math.max(VIEW.w / (2 * s), Math.min(VIEW.w - VIEW.w / (2 * s), game.deathX));
      const cy = Math.max(VIEW.h / (2 * s), Math.min(VIEW.h - VIEW.h / (2 * s), game.deathY));
      ctx.translate(VIEW.w / 2, VIEW.h / 2);
      ctx.scale(s, s);
      ctx.translate(-cx, -cy);
    }
    this.drawBackground(ctx, game, time);
    this.drawBlackHole(ctx, game, time);
    this.drawDebris(ctx, game);
    this.drawShards(ctx, game);
    this.drawPowerups(ctx, game, time);
    this.drawEnemies(ctx, game);
    this.drawOrbs(ctx, game);
    this.drawBullets(ctx, game);
    if (game.player.alive && game.state !== 'over') this.drawPlayer(ctx, game, time);
    this.drawBeam(ctx, game, time);
    this.drawParticles(ctx, game);
    this.drawFloaters(ctx, game);
    ctx.restore();
    // --- Pillar 4 Part 1: post-processing — vignette + scanlines + MAW tint.
    // Over the world, under the HUD, so the UI stays crisp.
    this.drawPost(ctx, game, time);
    // Combo tier-up flash: a brief gold wash over the whole frame.
    if (game.flashT > 0) {
      ctx.fillStyle = `rgba(255,215,106,${(game.flashT * 0.45).toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    }
    if (game.state === 'title') this.drawTitle(ctx, game, time);
    else if (game.state === 'over') this.drawGameOver(ctx, game, time);
    else this.drawHud(ctx, game, time);
    if (game.state === 'paused') this.drawPaused(ctx, game);
    // Iter-5: the shop draws OVER the frozen HUD — the field, the score and
    // the wave you just cleared stay visible behind the depot.
    if (game.state === 'shop') this.drawShop(ctx, game, time);
    // --- Step 3: death flash — drawn LAST and OUTSIDE the camera
    // shake/zoom, so it covers the entire screen. White at impact, cooling
    // to red as it fades over the 1.5s slow-mo.
    if (game.deathFlashT > 0) {
      const f = game.deathFlashT; // 1 → 0
      const r = 255;
      const g = Math.round(255 - (1 - f) * 215); // 255 → 40
      const b = Math.round(255 - (1 - f) * 215);
      ctx.fillStyle = `rgba(${r},${g},${b},${(f * 0.85).toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    }
  }

  // --- backdrop -----------------------------------------------------------
  // --- Pillar 3: black hole ---------------------------------------------------
  // Drawn right after the background, under everything else — it IS the
  // arena. A real gravitational lens isn't possible in Canvas 2D; what
  // reads as a black hole is: a void (near-black radial), a violet photon
  // ring, three arcs rotating at different speeds (accretion), and a soft
  // outer glow. The spin comes from game.blackhole.spin.
  drawBlackHole(ctx, game, time) {
    const bh = game.blackhole;
    if (!bh) return;
    // Outer glow: violet, additive — the hole lights the field around it.
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(bh.x, bh.y, 40, bh.x, bh.y, 160);
    glow.addColorStop(0, 'rgba(180,92,255,0.16)');
    glow.addColorStop(1, 'rgba(180,92,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(bh.x, bh.y, 160, 0, TAU); ctx.fill();
    // Accretion arcs: three arcs, three radii, three speeds — the swirl.
    ctx.strokeStyle = 'rgba(180,92,255,0.75)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      const r = GRAVITY.horizonR + 22 + i * 11;
      const a0 = bh.spin * (1 + i * 0.4) + i * 2.1;
      ctx.beginPath();
      ctx.arc(bh.x, bh.y, r, a0, a0 + Math.PI * 1.1);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    // Photon ring: the hard edge. A thin white-violet ring around the void.
    ctx.strokeStyle = 'rgba(230,200,255,0.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(bh.x, bh.y, GRAVITY.horizonR + 16, 0, TAU); ctx.stroke();
    // The void itself: near-black, with a faint violet center so it reads
    // as depth, not as a missing texture.
    const voidG = ctx.createRadialGradient(bh.x, bh.y, 0, bh.x, bh.y, GRAVITY.horizonR + 16);
    voidG.addColorStop(0, '#0a0014');
    voidG.addColorStop(0.8, '#05010a');
    voidG.addColorStop(1, '#12001f');
    ctx.fillStyle = voidG;
    ctx.beginPath(); ctx.arc(bh.x, bh.y, GRAVITY.horizonR + 16, 0, TAU); ctx.fill();
  }

  // --- Pillar 3: tractor beam -------------------------------------------------
  // Drawn after the player: a glowing cone from the ship to the centroid
  // of the shards being pulled, plus one additive line per pulled shard
  // (capped at 8 — more lines add noise, not clarity) and a HARVESTING
  // label above the ship. Only while p.isHarvesting.
  drawBeam(ctx, game, time) {
    const p = game.player;
    // A player who dies while holding Space leaves isHarvesting stale —
    // the beam must not float from an invisible ship.
    if (!p.isHarvesting || !p.alive) return;
    const pulled = game.shards.filter((s) => s.beamed && s.state !== 'collecting');
    // Centroid of the pulled shards; if none are in range yet, the beam
    // still shows — it points where the ship is facing, so the player
    // sees it working even before the first shard arrives.
    let tx, ty;
    if (pulled.length > 0) {
      tx = pulled.reduce((a, s) => a + s.x, 0) / pulled.length;
      ty = pulled.reduce((a, s) => a + s.y, 0) / pulled.length;
    } else {
      tx = p.x + Math.cos(p.angle) * 260;
      ty = p.y + Math.sin(p.angle) * 260;
    }
    const pulse = 0.55 + 0.25 * Math.sin(time * 10);
    // Cone: additive, from the ship's nose to the centroid, widening.
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(p.x, p.y, tx, ty);
    g.addColorStop(0, `rgba(255,215,106,${pulse})`);
    g.addColorStop(1, 'rgba(255,215,106,0.05)');
    ctx.fillStyle = g;
    ctx.beginPath();
    const ang = Math.atan2(ty - p.y, tx - p.x);
    const len = Math.hypot(tx - p.x, ty - p.y);
    const w0 = 6, w1 = 46;
    ctx.moveTo(p.x + Math.cos(ang + Math.PI / 2) * w0, p.y + Math.sin(ang + Math.PI / 2) * w0);
    ctx.lineTo(tx + Math.cos(ang + Math.PI / 2) * w1, ty + Math.sin(ang + Math.PI / 2) * w1);
    ctx.lineTo(tx + Math.cos(ang - Math.PI / 2) * w1, ty + Math.sin(ang - Math.PI / 2) * w1);
    ctx.lineTo(p.x + Math.cos(ang - Math.PI / 2) * w0, p.y + Math.sin(ang - Math.PI / 2) * w0);
    ctx.closePath();
    ctx.fill();
    // One line per pulled shard (max 8): the beam visibly grabs them.
    ctx.strokeStyle = `rgba(255,225,140,${pulse})`;
    ctx.lineWidth = 1.5;
    for (const s of pulled.slice(0, 8)) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    // Muzzle pulse + label.
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,215,106,${pulse})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = FH(13);
    ctx.fillText('HARVESTING', p.x, p.y - 28);
  }

  drawBackground(ctx, game, time) {
    const tint = WAVE_TINTS[(game.wave - 1 + WAVE_TINTS.length) % WAVE_TINTS.length] || WAVE_TINTS[0];
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
    g.addColorStop(0, tint.top);
    g.addColorStop(1, tint.bot);
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, VIEW.w + 40, VIEW.h + 40);

    for (const n of this.nebulae) {
      const rg = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
      rg.addColorStop(0, n.c + '4d');
      rg.addColorStop(1, n.c + '00');
      ctx.fillStyle = rg;
      ctx.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
    }
    // Wave glow wash: a soft tint light so the void is never flat black.
    const wg = ctx.createRadialGradient(VIEW.w / 2, VIEW.h / 2, 80, VIEW.w / 2, VIEW.h / 2, 760);
    wg.addColorStop(0, tint.glow + '26');
    wg.addColorStop(1, tint.glow + '00');
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= VIEW.w; x += 80) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, VIEW.h);
    }
    for (let y = 0; y <= VIEW.h; y += 80) {
      ctx.moveTo(0, y);
      ctx.lineTo(VIEW.w, y);
    }
    ctx.stroke();

    // Parallax: stars slide against the ship's position. Small = fast,
    // large = slow — the fast small stars sell velocity, the slow large
    // stars anchor the depth. (Inverted from the old layer*0.03, which
    // made the biggest stars the fastest.)
    const px = game.player ? game.player.x - VIEW.w / 2 : 0;
    const py = game.player ? game.player.y - VIEW.h / 2 : 0;
    for (const s of this.stars) {
      const par = (4 - s.layer) * 0.03; // L1 0.09 fast, L2 0.06, L3 0.03 slow
      let sx = (s.x - px * par) % VIEW.w;
      let sy = (s.y - py * par) % VIEW.h;
      if (sx < 0) sx += VIEW.w;
      if (sy < 0) sy += VIEW.h;
      const a = 0.35 + 0.45 * Math.abs(Math.sin(time * 0.7 + s.tw));
      // Large stars get a faint halo (a bigger, dimmer disc behind the
      // core) instead of shadowBlur — same read, a fraction of the cost.
      if (s.layer === 3) {
        ctx.globalAlpha = a * 0.14;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx, sy, s.r * 2.6, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = a * (0.55 + s.layer * 0.18);
      ctx.fillStyle = s.layer === 3 ? '#ffffff' : '#cfe8ff';
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // --- Pillar 4 Part 1: post-processing -------------------------------------
  // Vignette (cached gradient) + scanlines (cached 1x4 pattern) + a faint
  // red wash while the MAW is alive. All three sit over the world and under
  // the HUD/title/shop, so the UI never gets dimmed. No allocation here —
  // the gradient and the pattern were built once in the constructor.
  drawPost(ctx, game, time) {
    // Vignette: focuses the eye, hides the hard arena border.
    ctx.fillStyle = this.vignette;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    // Scanlines: one dark line in four, at 0.04 alpha — a CRT/sci-fi
    // monitor feel that stays subliminal.
    ctx.globalAlpha = 0.04;
    ctx.fillStyle = this.scanPattern;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.globalAlpha = 1;
    // Dynamic tint: a faint red wash while the MAW boss is on the field.
    // It breathes slowly, so the whole screen feels the boss — not just
    // the health bar.
    const maw = game.enemies.some((e) => e.type === 'maw');
    if (maw) {
      const pulse = 0.04 + 0.02 * Math.sin(time * 2);
      ctx.fillStyle = `rgba(255,46,99,${pulse.toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    }
  }

  // Drifting rocks + meteor streaks — background life, no collision.
  drawDebris(ctx, game) {
    for (const d of game.debris || []) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.fillStyle = 'rgba(120,140,190,0.35)';
      ctx.strokeStyle = 'rgba(170,190,235,0.30)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < d.verts; i++) {
        const a = (i / d.verts) * TAU;
        const rr = d.r * (0.75 + 0.25 * Math.sin(d.seed * 40 + i * 2.7));
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    for (const m of game.meteors || []) {
      const a = Math.max(0, Math.min(1, m.life));
      ctx.strokeStyle = `rgba(255,240,200,${a.toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x - m.vx * 0.12, m.y - m.vy * 0.12);
      ctx.stroke();
      ctx.fillStyle = '#fff8e0';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 3.5, 0, TAU);
      ctx.fill();
    }
  }

  // --- entities -----------------------------------------------------------
  drawShards(ctx, game) {
    for (const s of game.shards) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      const pulse = 0.75 + 0.25 * Math.sin(game.time * 4 + s.pulse);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      const r = s.r;
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.7, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.7, 0);
      ctx.closePath();
      ctx.fill();
      // HD crisper: a thin bright rim so shards read at a glance.
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff8e0';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  drawPowerups(ctx, game, time) {
    for (const p of game.powerups) {
      ctx.save();
      ctx.translate(p.x, p.y + Math.sin(time * 3 + p.x) * 3);
      ctx.rotate(Math.sin(time * 2) * 0.15);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 16;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#081022';
      ctx.font = FH(15);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const glyph = { spread: 'S', shield: 'H', magnet: 'M', slow: 'T', life: '+', overdrive: 'O' }[p.sub];
      ctx.fillText(glyph, 0, 1);
      ctx.restore();
      ctx.font = FH(12);
      ctx.textAlign = 'center';
      ctx.fillStyle = p.color;
      ctx.fillText(p.label, p.x, p.y + 30);
    }
  }

  drawEnemies(ctx, game) {
    const time = game.time || 0;
    for (const e of game.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      const flash = e.flash > 0;
      if (flash) ctx.globalAlpha = 0.85;
      if (e.type === 'drifter') this.drawDrifter(ctx, e, time, flash);
      else if (e.type === 'maw') this.drawMaw(ctx, e, time, flash);
      else if (e.type === 'chaser') this.drawChaser(ctx, e, game, time, flash);
      else if (e.type === 'spitter') this.drawSpitter(ctx, e, game, time, flash);
      else if (e.type === 'weaver') this.drawWeaver(ctx, e, time, flash);
      // Pillar 4 Part 2: the new types.
      else if (e.type === 'bomber') this.drawBomber(ctx, e, time, flash);
      else if (e.type === 'splitter') this.drawSplitter(ctx, e, time, flash);
      else if (e.type === 'mini') this.drawMini(ctx, e, time, flash);
      else if (e.type === 'sniper') this.drawSniper(ctx, e, time, flash);
      // Pillar 4 Part 1: fake-3D shading + greebles, one pass for all types.
      this.shade3D(ctx, e, flash);
      ctx.restore();
      // MAW health bar stays axis-aligned (drawn outside the boss rotation).
      if (e.type === 'maw') {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(e.x - e.r, e.y - e.r - 16, e.r * 2, 5);
        ctx.fillStyle = COLORS.maw;
        ctx.fillRect(e.x - e.r, e.y - e.r - 16, e.r * 2 * (e.hp / e.maxHp), 5);
      }
    }
  }

  // --- Pillar 4 Part 1: fake-3D shading + greebles -------------------------
  // One pass for every enemy type, run inside the enemy's save block after
  // its own draw. Top-light: a soft white radial at the top-left (the key
  // light). Bottom-shade: a soft dark radial at the bottom (occlusion).
  // Greebles: six small dark mechanical spikes around the rim, seeded by
  // e.seed so they never jitter between frames. Skipped on hit-flash —
  // the flash is already pure white, shading would fight it. Note the
  // light is in the enemy's local frame (each type rotates differently),
  // so it reads as a surface sheen, not a fixed world light.
  shade3D(ctx, e, flash) {
    if (flash) return;
    const r = e.r;
    const hg = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 0, -r * 0.3, -r * 0.35, r * 1.1);
    hg.addColorStop(0, 'rgba(255,255,255,0.16)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.1, 0, TAU); ctx.fill();
    const sg = ctx.createRadialGradient(0, r * 0.5, 0, 0, r * 0.5, r * 1.1);
    sg.addColorStop(0, 'rgba(0,0,0,0.28)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.1, 0, TAU); ctx.fill();
    const base = (e.seed || 0) * TAU;
    ctx.fillStyle = 'rgba(10,12,28,0.55)';
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 6; k++) {
      const a = base + (k / 6) * TAU;
      const x0 = Math.cos(a) * r * 0.82, y0 = Math.sin(a) * r * 0.82;
      const x1 = Math.cos(a) * r * 1.06, y1 = Math.sin(a) * r * 1.06;
      const px = Math.cos(a + Math.PI / 2) * r * 0.09, py = Math.sin(a + Math.PI / 2) * r * 0.09;
      ctx.beginPath();
      ctx.moveTo(x0 - px, y0 - py);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x0 + px, y0 + py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // DRIFTER — a jagged crystal arrowhead: sharp nose, barbed edges, dark
  // outline, layered red glass, glowing core, molten cracks. A menacing
  // shard, not a flat diamond. The barb angles are seeded so drifters
  // vary without jittering between frames. No shadowBlur — the outline
  // keeps the edges crisp.
  drawDrifter(ctx, e, time, flash) {
    void time;
    ctx.rotate(e.rot);
    const col = COLORS.drifter;
    const r = e.r;
    const j = (e.seed || 0) * 0.35; // seeded jaggedness, fixed per ship
    // Arrowhead silhouette with barbs (nose +x).
    const poly = (s) => {
      ctx.beginPath();
      ctx.moveTo(r * s, 0);
      ctx.lineTo(r * 0.35 * s, r * 0.62 * s);
      ctx.lineTo(r * 0.12 * s, r * 0.38 * s + j * r);
      ctx.lineTo(-r * 0.35 * s, r * 0.78 * s);
      ctx.lineTo(-r * 0.72 * s, r * 0.3 * s);
      ctx.lineTo(-r * 0.85 * s, 0);
      ctx.lineTo(-r * 0.72 * s, -r * 0.3 * s);
      ctx.lineTo(-r * 0.35 * s, -r * 0.78 * s);
      ctx.lineTo(r * 0.12 * s, -r * 0.38 * s - j * r);
      ctx.lineTo(r * 0.35 * s, -r * 0.62 * s);
      ctx.closePath();
    };
    // Hull — layered red glass, bright at the nose.
    const hg = ctx.createLinearGradient(r, 0, -r, 0);
    hg.addColorStop(0, flash ? '#ffffff' : '#ffc2cb');
    hg.addColorStop(0.45, flash ? '#ffffff' : col);
    hg.addColorStop(1, flash ? '#ffffff' : '#8f1020');
    ctx.fillStyle = hg;
    poly(1);
    ctx.fill();
    ctx.strokeStyle = '#3d0510';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // Inner facet plate — a smaller arrowhead, brighter, for armor depth.
    ctx.fillStyle = flash ? '#ffffff' : 'rgba(255,143,160,0.5)';
    poly(0.6);
    ctx.fill();
    // Glowing core.
    const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.34);
    cg.addColorStop(0, '#ffe3e8');
    cg.addColorStop(0.6, flash ? '#ffffff' : col);
    cg.addColorStop(1, 'rgba(255,93,115,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, TAU);
    ctx.fill();
    // Molten cracks — three glowing seams from the core to the hull edge.
    ctx.strokeStyle = 'rgba(255,215,106,0.9)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      const a = e.seed * TAU + k * 2.1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
      ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
      ctx.stroke();
    }
    // Rim light — a bright edge on the nose side.
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(r * 0.35, r * 0.62);
    ctx.lineTo(r, 0);
    ctx.lineTo(r * 0.35, -r * 0.62);
    ctx.stroke();
  }

  // CHASER — a needle hunter dart: long sharp nose, thin fuselage,
  // notched swept fins, spine stripe, flickering engine flame, pulsing
  // red sensor eye. Aggressive and unmistakable. No shadowBlur — the
  // dark outline keeps it sharp.
  drawChaser(ctx, e, game, time, flash) {
    const a = Math.atan2(game.player.y - e.y, game.player.x - e.x);
    ctx.rotate(a);
    const col = COLORS.chaser;
    const r = e.r;
    // Engine flame — flickers with time.
    const flame = 7 + Math.sin(time * 40 + e.x) * 2.5;
    ctx.fillStyle = '#ffb13d';
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -3);
    ctx.lineTo(-r * 0.8 - flame, 0);
    ctx.lineTo(-r * 0.8, 3);
    ctx.closePath();
    ctx.fill();
    // Swept fins — notched tips, dark outline.
    ctx.fillStyle = flash ? '#ffffff' : '#b31d9e';
    ctx.strokeStyle = '#2a0530';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    for (const s of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.1, 0);
      ctx.lineTo(-r * 0.95, s * r * 1.05);
      ctx.lineTo(-r * 0.7, s * r * 0.8);
      ctx.lineTo(-r * 0.78, s * r * 0.55);
      ctx.lineTo(-r * 0.5, s * r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Fuselage — a long needle with a gradient spine.
    const fg = ctx.createLinearGradient(-r, 0, r + 6, 0);
    fg.addColorStop(0, flash ? '#ffffff' : '#a3128f');
    fg.addColorStop(0.55, flash ? '#ffffff' : col);
    fg.addColorStop(1, flash ? '#ffffff' : '#ffc4f2');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(r + 6, 0); // needle nose
    ctx.lineTo(-r * 0.5, r * 0.5);
    ctx.lineTo(-r * 0.85, r * 0.28);
    ctx.lineTo(-r * 0.85, -r * 0.28);
    ctx.lineTo(-r * 0.5, -r * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2a0530';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Spine stripe.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, 0);
    ctx.lineTo(r * 0.75, 0);
    ctx.stroke();
    // Sensor eye — pulsing red, with a white glint.
    const pulse = 0.6 + 0.4 * Math.sin(time * 6);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ff2e3d';
    ctx.beginPath();
    ctx.arc(r * 0.3, 0, 3.5, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(r * 0.3 + 1, -1, 1.2, 0, TAU);
    ctx.fill();
  }

  // SPITTER — a heavy gunboat: angular hex hull with a dark outline and
  // armor seams, flank plates, twin cannon barrels that TRACK THE PLAYER,
  // a dome turret with an orb core, blinking warning lights, rivets.
  // Reads heavy and dangerous. (Rotation change is render-only: spitter
  // rot/vr are constant 0 in entities.js.) No shadowBlur — the outline
  // and seams carry the armor read.
  drawSpitter(ctx, e, game, time, flash) {
    const a = Math.atan2(game.player.y - e.y, game.player.x - e.x);
    ctx.rotate(a);
    const col = COLORS.spitter;
    const r = e.r;
    // Chunky hex hull, dark outline.
    const hg = ctx.createLinearGradient(-r, -r, r, r);
    hg.addColorStop(0, flash ? '#ffffff' : '#e3b8ff');
    hg.addColorStop(0.5, flash ? '#ffffff' : col);
    hg.addColorStop(1, flash ? '#ffffff' : '#6b21a8');
    ctx.fillStyle = hg;
    ctx.strokeStyle = '#1c0630';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU + Math.PI / 6;
      const rr = i % 2 === 0 ? r : r * 0.82;
      if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Armor seams — two diagonal panel lines across the hull.
    ctx.strokeStyle = 'rgba(28,6,48,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 0.3); ctx.lineTo(r * 0.2, r * 0.75);
    ctx.moveTo(-r * 0.2, -r * 0.75); ctx.lineTo(r * 0.7, r * 0.3);
    ctx.stroke();
    // Flank armor plates.
    ctx.fillStyle = flash ? '#ffffff' : 'rgba(139,63,209,0.85)';
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, r * 0.62);
    ctx.lineTo(-r * 0.75, r * 0.55);
    ctx.lineTo(-r * 0.75, r * 0.95);
    ctx.lineTo(-r * 0.2, r * 0.9);
    ctx.closePath();
    ctx.moveTo(-r * 0.2, -r * 0.62);
    ctx.lineTo(-r * 0.75, -r * 0.55);
    ctx.lineTo(-r * 0.75, -r * 0.95);
    ctx.lineTo(-r * 0.2, -r * 0.9);
    ctx.closePath();
    ctx.fill();
    // Twin cannon barrels — longer, muzzles glowing.
    ctx.fillStyle = '#2a0a44';
    ctx.strokeStyle = 'rgba(227,184,255,0.8)';
    ctx.lineWidth = 1;
    for (const oy of [-r * 0.35, r * 0.35]) {
      ctx.beginPath();
      ctx.rect(r * 0.3, oy - 2.5, r * 1.0, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLORS.orb;
      ctx.beginPath();
      ctx.arc(r * 1.3, oy, 3.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2a0a44';
    }
    // Dome turret + orb core (additive glow, no shadowBlur).
    ctx.fillStyle = '#2a0a44';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.45, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(227,184,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    const og = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.35);
    og.addColorStop(0, '#ffffff');
    og.addColorStop(0.5, COLORS.orb);
    og.addColorStop(1, 'rgba(255,157,245,0)');
    ctx.fillStyle = og;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.35, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // Rivets at the hex corners.
    ctx.fillStyle = 'rgba(227,184,255,0.7)';
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU + Math.PI / 6;
      const rr = i % 2 === 0 ? r * 0.88 : r * 0.72;
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * rr, Math.sin(ang) * rr, 1.5, 0, TAU);
      ctx.fill();
    }
    // Blinking warning lights.
    const blink = Math.sin(time * 5 + (e.seed || 0)) > 0;
    ctx.fillStyle = blink ? '#ffd76a' : 'rgba(255,215,106,0.25)';
    ctx.beginPath();
    ctx.arc(-r * 0.55, r * 0.55, 2.5, 0, TAU);
    ctx.arc(-r * 0.55, -r * 0.55, 2.5, 0, TAU);
    ctx.fill();
  }

  // WEAVER — a fork interceptor: two long forward prongs, swept rear
  // wings, a thin spine, a bright cockpit slit. Nimble and fast.
  // Dark outlines, no shadowBlur.
  drawWeaver(ctx, e, time, flash) {
    void time;
    const a = Math.atan2(e.vy, e.vx);
    ctx.rotate(a);
    const col = COLORS.weaver;
    const r = e.r;
    // Forward prongs — the fork. Long, sharp, outlined.
    const wg = ctx.createLinearGradient(-r, 0, r + 8, 0);
    wg.addColorStop(0, flash ? '#ffffff' : '#1d9e5f');
    wg.addColorStop(0.6, flash ? '#ffffff' : col);
    wg.addColorStop(1, flash ? '#ffffff' : '#d2ffe2');
    ctx.fillStyle = wg;
    ctx.strokeStyle = '#04160c';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    for (const s of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(r + 8, s * r * 0.18); // prong tip
      ctx.lineTo(-r * 0.35, s * r * 1.05); // swept outer edge
      ctx.lineTo(-r * 0.1, s * r * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Rear wing pair (smaller, swept back).
    ctx.fillStyle = flash ? '#ffffff' : '#1d9e5f';
    for (const s of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, 0);
      ctx.lineTo(-r * 1.05, s * r * 0.7);
      ctx.lineTo(-r * 0.75, s * r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Slender fuselage spine, outlined.
    ctx.fillStyle = flash ? '#ffffff' : '#0e5c34';
    ctx.beginPath();
    ctx.moveTo(r + 10, 0);
    ctx.lineTo(-r * 0.8, r * 0.3);
    ctx.lineTo(-r * 0.8, -r * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Cockpit slit — bright, with a white glint.
    ctx.fillStyle = '#eafff3';
    ctx.beginPath();
    ctx.ellipse(r * 0.25, 0, 4.5, 2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(r * 0.3, -0.6, 1.8, 0.8, 0, 0, TAU);
    ctx.fill();
  }

  // MAW — a void dreadnought: layered angular armor with dark outlines
  // and panel seams, rim spikes, curved mandible jaws with teeth, six
  // gun turrets, a big pulsing core, gold eyes. Imposing. No shadowBlur —
  // the core glow is additive ('lighter') instead.
  // MAW — the boss. REWORKED (Bos 3 Dec 02:33 WIB): the old one read as a
  // pink blob — three same-red octagons + one big washing core glow melted
  // into a gumpalan. Now it's a dreadnought with a GIANT central mouth
  // (a dark void ringed with teeth, glowing throat inside), two big eyes,
  // a near-black hull with a hard red rim light, and longer spikes — so it
  // reads as a boss monster from any angle. The mouth is central (a
  // circle), so the slow rotation never hides the read.
  drawMaw(ctx, e, time, flash) {
    ctx.rotate(e.rot);
    const col = COLORS.maw;
    const r = e.r;
    // Rim spikes — 8 long dark blades, drawn FIRST so the hull sits on top.
    ctx.fillStyle = '#160208';
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + Math.PI / 8;
      const x0 = Math.cos(a) * r * 0.8, y0 = Math.sin(a) * r * 0.8;
      const x1 = Math.cos(a) * r * 1.3, y1 = Math.sin(a) * r * 1.3;
      const px = Math.cos(a + Math.PI / 2) * r * 0.06, py = Math.sin(a + Math.PI / 2) * r * 0.06;
      ctx.beginPath();
      ctx.moveTo(x0 - px, y0 - py);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x0 + px, y0 + py);
      ctx.closePath();
      ctx.fill();
    }
    // Layered armor — three stacked octagons, each outlined. The outer
    // hull is near-black now (was mid-red) so the shape has contrast.
    const oct = (scale, rotOff, fill) => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#2a0510';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * TAU + rotOff;
        const rr = r * scale;
        if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    oct(1, 0, flash ? '#ffffff' : '#3d0714');
    oct(0.74, Math.PI / 8, flash ? '#ffffff' : col);
    oct(0.52, 0, flash ? '#ffffff' : '#a31338');
    // Panel seams on the mid plate.
    ctx.strokeStyle = 'rgba(42,5,16,0.7)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * TAU + Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r * 0.56, Math.sin(ang) * r * 0.56);
      ctx.lineTo(Math.cos(ang) * r * 0.98, Math.sin(ang) * r * 0.98);
      ctx.stroke();
    }
    // Rim light — a hard bright-red stroke on the outer edge, so the
    // silhouette pops off the dark field instead of melting into it.
    ctx.strokeStyle = flash ? '#ffffff' : '#ff2e63';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU;
      if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
      else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    ctx.closePath();
    ctx.stroke();
    // Eyes — two BIG glowing eyes above the mouth, with dark pupils.
    // (Old eyes were r=6 on a r~52 body — too small to read.)
    const eyeY = -r * 0.44;
    for (const s of [1, -1]) {
      const ex = s * r * 0.3;
      ctx.globalCompositeOperation = 'lighter';
      const eg = ctx.createRadialGradient(ex, eyeY, 0, ex, eyeY, r * 0.18);
      eg.addColorStop(0, 'rgba(255,215,106,0.85)');
      eg.addColorStop(1, 'rgba(255,215,106,0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(ex, eyeY, r * 0.18, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = flash ? '#ffffff' : '#ffd76a';
      ctx.beginPath();
      ctx.arc(ex, eyeY, r * 0.1, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#160208';
      ctx.beginPath();
      ctx.arc(ex, eyeY, r * 0.05, 0, TAU);
      ctx.fill();
    }
    // Central MOUTH — the maw itself: a dark void ringed with teeth and
    // a glowing throat inside. Contained (not the old full-body wash).
    const mouthR = r * 0.36;
    const pulse = 1 + 0.1 * Math.sin(time * 3);
    ctx.globalCompositeOperation = 'lighter';
    const tg = ctx.createRadialGradient(0, mouthR * 0.2, 0, 0, mouthR * 0.2, mouthR * pulse);
    tg.addColorStop(0, '#fff0f3');
    tg.addColorStop(0.5, flash ? '#ffffff' : col);
    tg.addColorStop(1, 'rgba(255,46,99,0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(0, mouthR * 0.2, mouthR * pulse, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // Mouth void — dark ellipse.
    ctx.fillStyle = flash ? '#ffffff' : '#0d0105';
    ctx.beginPath();
    ctx.ellipse(0, 0, mouthR, mouthR * 0.82, 0, 0, TAU);
    ctx.fill();
    // Teeth ring — 10 white triangles pointing inward around the rim.
    ctx.fillStyle = '#ffe3e8';
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      const bx = Math.cos(a) * mouthR, by = Math.sin(a) * mouthR * 0.82;
      const tx = Math.cos(a) * mouthR * 0.68, ty = Math.sin(a) * mouthR * 0.82 * 0.68;
      const px = Math.cos(a + Math.PI / 2) * 4.5, py = Math.sin(a + Math.PI / 2) * 4.5;
      ctx.beginPath();
      ctx.moveTo(bx - px, by - py);
      ctx.lineTo(bx + px, by + py);
      ctx.lineTo(tx, ty);
      ctx.closePath();
      ctx.fill();
    }
    // Mouth rim — bright ring so the mouth reads as a hole, not a stain.
    ctx.strokeStyle = flash ? '#ffffff' : '#ff5c7a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, mouthR, mouthR * 0.82, 0, 0, TAU);
    ctx.stroke();
    // Turrets — four gun nests at the diagonals, dark base + orb core.
    for (const [tx, ty] of [[-r * 0.58, -r * 0.58], [r * 0.58, -r * 0.58], [-r * 0.58, r * 0.58], [r * 0.58, r * 0.58]]) {
      ctx.fillStyle = '#2a0a44';
      ctx.beginPath();
      ctx.arc(tx, ty, 5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = COLORS.orb;
      ctx.beginPath();
      ctx.arc(tx, ty, 2.2, 0, TAU);
      ctx.fill();
    }
  }

  // BOMBER — a round bomb: dark outlined hull, hazard stripes around
  // the equator, a hot core, and a lit fuse with a flickering spark.
  // When armed (fuse >= 0) it pulses red and swells — the 1.0s warning,
  // drawn, not just timed.
  drawBomber(ctx, e, time, flash) {
    if (flash) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      return;
    }
    const arming = e.fuse >= 0;
    // Swell: grows up to 25% as the fuse burns down.
    const prog = arming ? 1 - Math.max(0, e.fuse) / BOMBER.fuse : 0;
    const scale = 1 + prog * 0.25;
    const pulse = arming ? 0.6 + 0.4 * Math.sin(time * 24) : 1;
    ctx.save();
    ctx.scale(scale, scale);
    // Spikes: 8 dark triangles around the rim.
    ctx.fillStyle = '#1a0d08';
    ctx.strokeStyle = 'rgba(255,77,0,0.6)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + e.seed * TAU;
      const x0 = Math.cos(a) * e.r * 0.7, y0 = Math.sin(a) * e.r * 0.7;
      const x1 = Math.cos(a) * e.r * 1.25, y1 = Math.sin(a) * e.r * 1.25;
      const px = Math.cos(a + Math.PI / 2) * e.r * 0.18, py = Math.sin(a + Math.PI / 2) * e.r * 0.18;
      ctx.beginPath();
      ctx.moveTo(x0 - px, y0 - py);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x0 + px, y0 + py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Hull: a round bomb body, dark outline, metal gradient.
    const hg = ctx.createRadialGradient(-e.r * 0.3, -e.r * 0.3, e.r * 0.1, 0, 0, e.r * 0.9);
    hg.addColorStop(0, '#5a2418');
    hg.addColorStop(0.6, '#2a1210');
    hg.addColorStop(1, '#120806');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(0, 0, e.r * 0.85, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#1a0d08';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Hazard stripes — yellow chevrons around the equator.
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, e.r * 0.85, 0, TAU); ctx.clip();
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 3;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(k * e.r * 0.45 - e.r * 0.2, -e.r * 0.25);
      ctx.lineTo(k * e.r * 0.45 + e.r * 0.2, e.r * 0.25);
      ctx.stroke();
    }
    ctx.restore();
    // Hot core (red and pulsing while armed).
    const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, e.r * 0.7);
    if (arming) {
      cg.addColorStop(0, `rgba(255,60,0,${(0.9 * pulse).toFixed(3)})`);
      cg.addColorStop(1, 'rgba(255,60,0,0)');
    } else {
      cg.addColorStop(0, 'rgba(255,122,61,0.9)');
      cg.addColorStop(1, 'rgba(255,77,0,0)');
    }
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(0, 0, e.r * 0.7, 0, TAU); ctx.fill();
    // Fuse — a curved cord from the top with a flickering spark.
    ctx.strokeStyle = '#8a6d3b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -e.r * 0.85);
    ctx.quadraticCurveTo(e.r * 0.25, -e.r * 1.15, e.r * 0.45, -e.r * 1.0);
    ctx.stroke();
    const spark = 2 + Math.sin(time * 30 + e.seed * 20) * 1;
    ctx.globalCompositeOperation = 'lighter';
    const sg = ctx.createRadialGradient(e.r * 0.45, -e.r * 1.0, 0, e.r * 0.45, -e.r * 1.0, 8);
    sg.addColorStop(0, '#ffffff');
    sg.addColorStop(0.5, '#ffd76a');
    sg.addColorStop(1, 'rgba(255,122,61,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(e.r * 0.45, -e.r * 1.0, spark + 3, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  // SPLITTER — a heavy hex tank: thick beveled armor with a dark outline,
  // corner rivets, panel seams, a darker inner plate, a big glowing core.
  drawSplitter(ctx, e, time, flash) {
    if (flash) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      return;
    }
    const hex = (scale, rotOff) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + e.seed * TAU + rotOff;
        const x = Math.cos(a) * e.r * scale, y = Math.sin(a) * e.r * scale;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    // Outer armor — gradient + dark outline.
    const hg = ctx.createLinearGradient(-e.r, -e.r, e.r, e.r);
    hg.addColorStop(0, '#4a3670');
    hg.addColorStop(0.5, '#241a3d');
    hg.addColorStop(1, '#120a24');
    ctx.fillStyle = hg;
    hex(1, 0);
    ctx.fill();
    ctx.strokeStyle = '#0d0618';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // Beveled top edge — a bright rim on the upper-left faces.
    ctx.strokeStyle = 'rgba(201,166,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + e.seed * TAU;
      if (k === 4 || k === 5) {
        const x = Math.cos(a) * e.r, y = Math.sin(a) * e.r;
        const a2 = ((k + 1) / 6) * TAU + e.seed * TAU;
        const x2 = Math.cos(a2) * e.r, y2 = Math.sin(a2) * e.r;
        ctx.moveTo(x, y); ctx.lineTo(x2, y2);
      }
    }
    ctx.stroke();
    // Corner rivets.
    ctx.fillStyle = 'rgba(201,166,255,0.8)';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + e.seed * TAU;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * e.r * 0.88, Math.sin(a) * e.r * 0.88, 2, 0, TAU);
      ctx.fill();
    }
    // Inner plate (darker, inset, rotated half a step) with seams.
    ctx.fillStyle = '#170f28';
    hex(0.62, Math.PI / 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(157,107,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Glowing core (violet), additive.
    ctx.globalCompositeOperation = 'lighter';
    const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, e.r * 0.45);
    cg.addColorStop(0, 'rgba(201,166,255,0.95)');
    cg.addColorStop(1, 'rgba(157,107,255,0)');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(0, 0, e.r * 0.45, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // MINI — a small fast shard: a sharp arrowhead with tiny fins and a
  // bright core. Reads as the splitter's child, but quick and pointy.
  drawMini(ctx, e, time, flash) {
    if (flash) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      return;
    }
    const a = Math.atan2(e.vy, e.vx);
    ctx.rotate(a);
    const r = e.r;
    // Arrowhead hull, dark outline.
    const hg = ctx.createLinearGradient(r, 0, -r, 0);
    hg.addColorStop(0, '#c9a6ff');
    hg.addColorStop(0.6, '#6b3fb0');
    hg.addColorStop(1, '#3d2a6b');
    ctx.fillStyle = hg;
    ctx.strokeStyle = '#170f28';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 1.1, 0);
    ctx.lineTo(-r * 0.4, r * 0.75);
    ctx.lineTo(-r * 0.7, r * 0.3);
    ctx.lineTo(-r * 0.7, -r * 0.3);
    ctx.lineTo(-r * 0.4, -r * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Tiny fins.
    ctx.fillStyle = '#3d2a6b';
    for (const s of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, s * r * 0.4);
      ctx.lineTo(-r * 0.9, s * r * 0.8);
      ctx.lineTo(-r * 0.6, s * r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Bright core.
    ctx.fillStyle = '#c9a6ff';
    ctx.beginPath(); ctx.arc(r * 0.1, 0, r * 0.32, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(r * 0.15, 0, r * 0.14, 0, TAU); ctx.fill();
  }

  // SNIPER — a long railgun platform: angular hull with side fins, a
  // long thin barrel with a scope glint, a crimson core, and a muzzle
  // that glows brighter as the charge builds. The laser sight is drawn
  // in the enemy's local frame (translated to e.x, e.y), so the aim point
  // is (e.aimX - e.x, e.aimY - e.y). Charge only — the cooldown is silent.
  drawSniper(ctx, e, time, flash) {
    if (flash) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      return;
    }
    const ax = e.aimX - e.x, ay = e.aimY - e.y;
    const prog = e.state === 'charge' ? 1 - Math.max(0, e.stateT) / SNIPER.charge : 0;
    if (e.state === 'charge') {
      // The line thickens and brightens as the 1.5s charge nears zero —
      // the player reads the danger from the line itself. A bright dot
      // marks the aim point (the player's current position).
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,26,77,${(0.25 + prog * 0.6).toFixed(3)})`;
      ctx.lineWidth = 1 + prog * 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(ax, ay);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,26,77,${(0.4 + prog * 0.5).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(ax, ay, 3 + prog * 3, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    // Hull: angular, rotated to face the aim point.
    ctx.save();
    ctx.rotate(Math.atan2(ay, ax));
    // Side fins.
    ctx.fillStyle = '#4a0d20';
    ctx.strokeStyle = '#1c0510';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    for (const s of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(-e.r * 0.2, s * e.r * 0.3);
      ctx.lineTo(-e.r * 0.9, s * e.r * 0.85);
      ctx.lineTo(-e.r * 0.6, s * e.r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    const hg = ctx.createLinearGradient(-e.r, 0, e.r * 1.2, 0);
    hg.addColorStop(0, '#4a0d20');
    hg.addColorStop(0.6, '#2a0d18');
    hg.addColorStop(1, '#ff1a4d');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(e.r * 1.2, 0);
    ctx.lineTo(-e.r * 0.6, e.r * 0.6);
    ctx.lineTo(-e.r * 0.9, 0);
    ctx.lineTo(-e.r * 0.6, -e.r * 0.6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#1c0510';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Barrel — long, thin, past the nose, with rail grooves.
    ctx.strokeStyle = '#ff1a4d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(e.r * 0.8, 0);
    ctx.lineTo(e.r * 1.7, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(e.r * 0.9, -2); ctx.lineTo(e.r * 1.6, -2);
    ctx.moveTo(e.r * 0.9, 2); ctx.lineTo(e.r * 1.6, 2);
    ctx.stroke();
    // Scope glint at the muzzle.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(e.r * 1.7, 0, 1.8, 0, TAU); ctx.fill();
    // Muzzle glow while charging — brighter as the shot nears.
    if (e.state === 'charge' && prog > 0.2) {
      ctx.globalCompositeOperation = 'lighter';
      const mg = ctx.createRadialGradient(e.r * 1.7, 0, 0, e.r * 1.7, 0, 10 + prog * 8);
      mg.addColorStop(0, `rgba(255,26,77,${(0.5 + prog * 0.5).toFixed(3)})`);
      mg.addColorStop(1, 'rgba(255,26,77,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(e.r * 1.7, 0, 10 + prog * 8, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    // Eye (crimson core) with a white glint.
    ctx.fillStyle = '#ff1a4d';
    ctx.beginPath(); ctx.arc(0, 0, e.r * 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(1, -1, e.r * 0.1, 0, TAU); ctx.fill();
    ctx.restore();
  }

  drawOrbs(ctx, game) {
    for (const o of game.orbs) {
      // Pillar 4 Part 2: a sniper bolt is a thin red-white streak, not a
      // plasma ball. Drawn as a line along its velocity (long, bright)
      // with a white core — it reads as a tracer round, instantly distinct
      // from the spitter's slow pink orbs.
      if (o.sniper) {
        const d = Math.hypot(o.vx, o.vy) || 1;
        const nx = o.vx / d, ny = o.vy / d;
        const tx = o.x - nx * 26, ty = o.y - ny * 26;
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(255,26,77,0.85)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
        continue;
      }
      // Pillar 4 Part 1: a fading tail behind the plasma ball, drawn along
      // -velocity with a gradient so it dissolves instead of stopping hard.
      const vx = o.vx || 0, vy = o.vy || 0;
      if (vx !== 0 || vy !== 0) {
        const tx = o.x - vx * 0.06, ty = o.y - vy * 0.06;
        const tg = ctx.createLinearGradient(o.x, o.y, tx, ty);
        tg.addColorStop(0, COLORS.orb);
        tg.addColorStop(1, 'rgba(255,157,245,0)');
        ctx.strokeStyle = tg;
        ctx.lineWidth = o.r * 1.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.fillStyle = COLORS.orb;
      ctx.shadowColor = COLORS.orb;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r * 0.4, 0, TAU);
      ctx.fill();
    }
  }

  drawBullets(ctx, game) {
    const over = game.player && game.player.overdriveT > 0;
    const col = over ? COLORS.overdrive : COLORS.bullet;
    // Layer 1 — outer glow: a wider, additive, translucent bolt. 'lighter'
    // makes overlapping bolts bloom instead of muddying. (Replaces the old
    // shadowBlur, which is a per-element cost every frame.)
    // Pillar 4 Part 3: shotgun pellets (b.shotgun) are larger and plasma
    // purple-pink — the color is set per bullet, so the two kinds read
    // apart even in a dense volley.
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.45;
    for (const b of game.bullets) {
      ctx.fillStyle = b.shotgun ? COLORS.plasma : col;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.beginPath();
      if (b.shotgun) ctx.roundRect(-13, -6, 26, 12, 6);
      else ctx.roundRect(-11, -4.5, 22, 9, 4.5);
      ctx.fill();
      ctx.restore();
    }
    // Layer 2 — white-hot core: narrow, opaque, the part the eye tracks.
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffffff';
    for (const b of game.bullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.beginPath();
      if (b.shotgun) ctx.roundRect(-11, -2.2, 22, 4.4, 2.2);
      else ctx.roundRect(-9, -1.6, 18, 3.2, 1.6);
      ctx.fill();
      ctx.restore();
    }
  }

  // The MOTE — a sleek interceptor, not a triangle: needle nose, notched
  // delta wings, twin tail fins, armored fuselage, gun pods, big glass
  // canopy, twin engine pods with live flames, wingtip lights. Crisp dark
  // outlines throughout — no shadowBlur on the hull, so the silhouette
  // stays sharp at any scale (including the 0.55x HUD life icons).
  drawShipIcon(ctx, x, y, scale, angle, time, speed = 0, shadow = true, skin = SKINS[0]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    // Drop shadow — a soft dark blob under the hull, so the ship floats
    // above the background instead of sitting on it.
    if (shadow) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(3, 7, 20, 9, 0, 0, TAU);
      ctx.fill();
    }
    // Twin engine flames (behind the pods).
    const flame = 10 + Math.sin(time * 40) * 4 + speed * 0.02;
    ctx.fillStyle = skin.flame;
    for (const oy of [-7, 7]) {
      ctx.beginPath();
      ctx.moveTo(-14, oy - 3);
      ctx.lineTo(-14 - flame, oy);
      ctx.lineTo(-14, oy + 3);
      ctx.closePath();
      ctx.fill();
    }
    // Additive engine glow — the pods bloom instead of just flickering.
    // 'lighter' so it adds light, never paints over.
    ctx.globalCompositeOperation = 'lighter';
    const eg = ctx.createRadialGradient(-14, 0, 0, -14, 0, 22);
    eg.addColorStop(0, skin.flameGlowRgba);
    eg.addColorStop(1, skin.flameGlowRgba.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = eg;
    ctx.beginPath(); ctx.arc(-14, 0, 22, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // Shared gradients — every hull shape uses the same wing + fuselage
    // gradients (vertical, so they fit any silhouette).
    const wg = ctx.createLinearGradient(10, 0, -17, 0);
    wg.addColorStop(0, skin.core);
    wg.addColorStop(0.45, skin.hull);
    wg.addColorStop(1, skin.hullDark);
    const fg = ctx.createLinearGradient(0, -6, 0, 6);
    fg.addColorStop(0, skin.hullLight);
    fg.addColorStop(0.5, skin.hull);
    fg.addColorStop(1, skin.hullDark);
    // --- Hull shape dispatch -------------------------------------------
    // Each skin is a different ship, not a recolor. The interceptor is the
    // original needle/delta; gunboat is bulky armor; dart is a long thin
    // needle; stealth is angular with swept-FORWARD wings.
    if (skin.shape === 'gunboat') {
      // Broad armored wings — less sweep, thicker root.
      ctx.fillStyle = wg;
      ctx.strokeStyle = '#04121c';
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-12, s * 22); // wingtip
        ctx.lineTo(-9, s * 18);
        ctx.lineTo(-10, s * 14);
        ctx.lineTo(-8, s * 6);
        ctx.lineTo(2, s * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Armor plate on each wing.
      ctx.fillStyle = 'rgba(4,18,28,0.35)';
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(2, s * 4);
        ctx.lineTo(-8, s * 16);
        ctx.lineTo(-5, s * 17);
        ctx.lineTo(4, s * 6);
        ctx.closePath();
        ctx.fill();
      }
      // Neon accent stripes along the wing leading edges.
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = skin.accent;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(8, 0); ctx.lineTo(-12, 22);
      ctx.moveTo(8, 0); ctx.lineTo(-12, -22);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // Twin gun pods — bigger, under the wings.
      ctx.fillStyle = '#0a2a3a';
      for (const s of [1, -1]) {
        ctx.fillRect(0, s * 12 - 1.6, 14, 3.2);
        ctx.fillStyle = '#e8feff';
        ctx.fillRect(12, s * 12 - 1.6, 3, 3.2);
        ctx.fillStyle = '#0a2a3a';
      }
      // Wide armored fuselage — shorter nose, bulkier body.
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(8, 7);
      ctx.lineTo(-16, 6);
      ctx.lineTo(-16, -6);
      ctx.lineTo(8, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Panel lines — two thin seams along the fuselage.
      ctx.strokeStyle = 'rgba(4,18,28,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(16, 3.5); ctx.lineTo(-13, 3.5);
      ctx.moveTo(16, -3.5); ctx.lineTo(-13, -3.5);
      ctx.stroke();
      // Dome turret on the spine — a gunboat's signature.
      ctx.fillStyle = skin.hullDark;
      ctx.beginPath(); ctx.arc(-2, 0, 4.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(4,18,28,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#0a2a3a';
      ctx.fillRect(0, -1, 8, 2);
      // Glass canopy — smaller, squarer.
      const cg = ctx.createLinearGradient(8, -3, 8, 3);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.5, skin.hull);
      cg.addColorStop(1, skin.hullDark);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(8, 0, 5, 3, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(4,18,28,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(9.5, -1, 1.8, 1, 0, 0, TAU);
      ctx.fill();
      // Wingtip lights.
      ctx.fillStyle = '#ff5d73';
      ctx.beginPath(); ctx.arc(-11, 21, 1.8, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7dff5e';
      ctx.beginPath(); ctx.arc(-11, -21, 1.8, 0, TAU); ctx.fill();
    } else if (skin.shape === 'dart') {
      // Long thin needle wings — very swept, sharp.
      ctx.fillStyle = wg;
      ctx.strokeStyle = '#04121c';
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-20, s * 13); // wingtip
        ctx.lineTo(-17, s * 10);
        ctx.lineTo(-14, s * 8);
        ctx.lineTo(-10, s * 3);
        ctx.lineTo(4, s * 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Neon accent stripes along the wing leading edges.
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = skin.accent;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(12, 0); ctx.lineTo(-20, 13);
      ctx.moveTo(12, 0); ctx.lineTo(-20, -13);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // Thin gun pods.
      ctx.fillStyle = '#0a2a3a';
      for (const s of [1, -1]) {
        ctx.fillRect(4, s * 7 - 1, 12, 2);
        ctx.fillStyle = '#e8feff';
        ctx.fillRect(14, s * 7 - 1, 3, 2);
        ctx.fillStyle = '#0a2a3a';
      }
      // Very long thin needle fuselage.
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(32, 0); // needle nose
      ctx.lineTo(10, 3.5);
      ctx.lineTo(-14, 3);
      ctx.lineTo(-14, -3);
      ctx.lineTo(10, -3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Spine stripe.
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(-4, -1, 22, 2);
      // Long thin canopy slit.
      const cg = ctx.createLinearGradient(12, -2.5, 12, 2.5);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.5, skin.hull);
      cg.addColorStop(1, skin.hullDark);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(12, 0, 7, 2.5, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(4,18,28,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Wingtip lights.
      ctx.fillStyle = '#ff5d73';
      ctx.beginPath(); ctx.arc(-19, 12, 1.8, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7dff5e';
      ctx.beginPath(); ctx.arc(-19, -12, 1.8, 0, TAU); ctx.fill();
    } else if (skin.shape === 'stealth') {
      // Swept-FORWARD wings — the stealth signature, tips ahead of the root.
      ctx.fillStyle = wg;
      ctx.strokeStyle = '#04121c';
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(2, s * 20); // wingtip, FORWARD
        ctx.lineTo(0, s * 16);
        ctx.lineTo(-2, s * 13);
        ctx.lineTo(-8, s * 5);
        ctx.lineTo(0, s * 1.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Neon accent stripes along the forward-swept leading edges.
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = skin.accent;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(6, 0); ctx.lineTo(2, 20);
      ctx.moveTo(6, 0); ctx.lineTo(2, -20);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // Angled gun pods.
      ctx.fillStyle = '#0a2a3a';
      for (const s of [1, -1]) {
        ctx.fillRect(0, s * 9 - 1.2, 12, 2.4);
        ctx.fillStyle = '#e8feff';
        ctx.fillRect(10, s * 9 - 1.2, 3, 2.4);
        ctx.fillStyle = '#0a2a3a';
      }
      // Faceted angular fuselage — kinked sides, flat back.
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(26, 0); // nose
      ctx.lineTo(8, 6); // kink out
      ctx.lineTo(-10, 5);
      ctx.lineTo(-16, 4);
      ctx.lineTo(-16, -4);
      ctx.lineTo(-10, -5);
      ctx.lineTo(8, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Jagged edge plates along the fuselage.
      ctx.fillStyle = 'rgba(4,18,28,0.4)';
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(4, s * 5);
        ctx.lineTo(0, s * 7);
        ctx.lineTo(-4, s * 5);
        ctx.closePath();
        ctx.fill();
      }
      // Angular canopy — a thin diamond slit.
      const cg = ctx.createLinearGradient(10, -2.5, 10, 2.5);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.5, skin.hull);
      cg.addColorStop(1, skin.hullDark);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(10, 2.5);
      ctx.lineTo(4, 0);
      ctx.lineTo(10, -2.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(4,18,28,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Wingtip lights (forward tips).
      ctx.fillStyle = '#ff5d73';
      ctx.beginPath(); ctx.arc(1, 19, 1.8, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7dff5e';
      ctx.beginPath(); ctx.arc(1, -19, 1.8, 0, TAU); ctx.fill();
    } else {
      // Interceptor (VOID) — the original needle/delta.
      // Main delta wings — swept back, notched tips. One path per side.
      ctx.fillStyle = wg;
      ctx.strokeStyle = '#04121c';
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-17, s * 19); // wingtip
        ctx.lineTo(-13.5, s * 15.5); // notch in
        ctx.lineTo(-15.5, s * 12.5); // notch out
        ctx.lineTo(-11, s * 5);
        ctx.lineTo(2, s * 1.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Twin tail fins — small stabilizers at the rear.
      ctx.fillStyle = skin.hullDark;
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(-8, s * 3);
        ctx.lineTo(-18, s * 9);
        ctx.lineTo(-14, s * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Neon accent stripes along the wing leading edges.
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = skin.accent;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(-17, 19);
      ctx.moveTo(10, 0); ctx.lineTo(-17, -19);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // Gun pods — thin barrels under the wings, bright muzzles.
      ctx.fillStyle = '#0a2a3a';
      for (const s of [1, -1]) {
        ctx.fillRect(2, s * 10 - 1.2, 13, 2.4);
        ctx.fillStyle = '#e8feff';
        ctx.fillRect(13, s * 10 - 1.2, 3, 2.4);
        ctx.fillStyle = '#0a2a3a';
      }
      // Fuselage — long needle nose, armored metal gradient.
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(27, 0); // needle nose
      ctx.lineTo(10, 5);
      ctx.lineTo(-15, 4);
      ctx.lineTo(-15, -4);
      ctx.lineTo(10, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Panel lines — two thin seams along the fuselage.
      ctx.strokeStyle = 'rgba(4,18,28,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(20, 2.5); ctx.lineTo(-12, 2.5);
      ctx.moveTo(20, -2.5); ctx.lineTo(-12, -2.5);
      ctx.stroke();
      // Spine stripe.
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(-6, -1.2, 20, 2.4);
      // Glass canopy — bigger, bright cyan glass with a white specular dot.
      const cg = ctx.createLinearGradient(10, -3.8, 10, 3.8);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.5, skin.hull);
      cg.addColorStop(1, skin.hullDark);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(10, 0, 6.5, 3.8, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(4,18,28,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(11.5, -1.2, 2.2, 1.2, 0, 0, TAU);
      ctx.fill();
      // Wingtip lights.
      ctx.fillStyle = '#ff5d73';
      ctx.beginPath();
      ctx.arc(-16, 18, 1.8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#7dff5e';
      ctx.beginPath();
      ctx.arc(-16, -18, 1.8, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawPlayer(ctx, game, time) {
    const p = game.player;
    // Engine trail — dots scale with the visual ship, not the hitbox.
    for (let i = 0; i < p.trail.length; i++) {
      const t = p.trail[i];
      ctx.globalAlpha = (i / p.trail.length) * 0.35;
      ctx.fillStyle = COLORS.ship;
      ctx.beginPath();
      ctx.arc(t.x, t.y, p.r * SHIP_SCALE * 0.45 * (i / p.trail.length), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.save();
    if (p.invuln > 0 && Math.floor(time * 14) % 2 === 0) ctx.globalAlpha = 0.35;
    // The ship draws at SHIP_SCALE (bigger than its p.r hitbox) so it
    // reads at a glance; the hitbox stays p.r.
    this.drawShipIcon(ctx, p.x, p.y, SHIP_SCALE, p.angle, time, Math.hypot(p.vx, p.vy), true, SKINS[game.skinIdx]);
    ctx.restore();
    // Step 2: muzzle flash — drawn in the ship's rotated frame so it
    // tracks the aim. Additive, so it blooms against the dark background
    // instead of painting a yellow blob over the ship.
    if (p.muzzleT > 0) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.globalCompositeOperation = 'lighter';
      // Random scale per frame (±25%) is the whole trick: a static flash
      // looks like a sticker, a jittering one looks alive.
      const s = 0.8 + Math.random() * 0.5;
      // Pillar 4 Part 3: the shotgun's muzzle flash is 60% bigger —
      // the evolution reads at a glance, even mid-fight.
      const evo = game.weaponEvolved ? 1.6 : 1;
      const len = 30 * s * evo, wid = 11 * s * evo;
      // Muzzle at the visual nose tip (skin nose x SHIP_SCALE) — the same
      // point the bullets spawn from, so the flash never sits inside the hull.
      const mx = SKINS[game.skinIdx].nose * SHIP_SCALE;
      ctx.fillStyle = '#fff7c0'; // hot white-yellow core
      ctx.beginPath();
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx + len, -wid / 2);
      ctx.lineTo(mx + len * 0.7, 0);
      ctx.lineTo(mx + len, wid / 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = game.weaponEvolved ? COLORS.plasma : '#ffb347'; // orange halo (plasma when evolved), drawn larger and dimmer
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(mx + len * 0.4, 0, wid * s, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
    }
    // Overdrive aura — radius follows the scaled visual ship, not the hitbox.
    if (p.overdriveT > 0) {
      ctx.strokeStyle = `rgba(255,157,46,${0.5 + 0.3 * Math.sin(time * 8)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * SHIP_SCALE + 9, 0, TAU);
      ctx.stroke();
    }
    // Shield ring — radius follows the scaled visual ship, not the hitbox.
    if (p.shield > 0) {
      ctx.strokeStyle = `rgba(77,166,255,${0.5 + 0.3 * Math.sin(time * 6)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * SHIP_SCALE + 12, 0, TAU);
      ctx.stroke();
    }
    // Magnet ring — Iter-5: radius follows the MAGNET COIL upgrade.
    if (p.magnetT > 0 || game.upg.mag > 0) {
      const mr = game.magnetRadius();
      if (mr > 0) {
        ctx.strokeStyle = 'rgba(255,225,77,0.35)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, mr, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  drawParticles(ctx, game) {
    // Step 2: additive blending for the WHOLE batch — overlapping embers
    // add up to white-hot cores instead of muddy grey. Set once, reset
    // once, never per particle. Size shrinks with remaining life so a
    // particle fades AND cools at the same time.
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of game.particles.items) {
      if (pt.life <= 0) continue;
      const t = pt.life / pt.maxLife; // 1 → 0 over the particle's life
      ctx.globalAlpha = t;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(0.5, pt.size * t), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over'; // MUST reset — HUD text
    // and the shop are drawn after this and must not glow.
  }

  drawFloaters(ctx, game) {
    ctx.textAlign = 'center';
    for (const f of game.floaters) {
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.font = FD(f.size);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  // --- HUD ----------------------------------------------------------------
  drawHud(ctx, game, time) {
    const p = game.player;
    // Pillar 4 Part 1: every HUD glyph gets a 4px dark drop shadow so the
    // text pops off the (now busier) background. Set once here; the pills
    // and bars below get the same shadow and read as floating UI.
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    // No top-bar backdrop during play — the header floats straight over
    // the field. The drop shadow above keeps every glyph readable; the
    // pills carry their own fills. (The shop keeps its own opaque bar.)
    // Three groups, divided: WAVE | SCORE | SHARDS+KILLS/LIVES. The lines
    // are 1px at 12% white — a guide, not a wall. Right divider at 800:
    // the centered score spans ~565-715, the right group starts at ~810.
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(430, 10, 1, 44);
    ctx.fillRect(800, 10, 1, 44);

    // WAVE — top-left: number + name + objective
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(12);
    ctx.fillText('WAVE', 22, 22);
    ctx.fillStyle = COLORS.text;
    ctx.font = FD(28);
    ctx.fillText(String(game.wave).padStart(2, '0'), 22, 50);
    ctx.fillStyle = COLORS.gold;
    ctx.font = FH(14);
    ctx.fillText(game.plan ? game.plan.name : '', 78, 38);
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(12);
    ctx.fillText(game.objective || '', 78, 56);
    // Wave progress: enemies left to clear — thicker bar + live count.
    const left = game.enemies.length + game.spawnQueue.length;
    const total = Math.max(1, game.waveTotal);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(22, 60, 150, 6);
    ctx.fillStyle = COLORS.ship;
    ctx.fillRect(22, 60, 150 * (1 - left / total), 6);
    ctx.fillStyle = COLORS.text;
    ctx.font = FH(12);
    ctx.fillText(`${left} HOSTILES LEFT`, 182, 67);

    // SCORE — top-center
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(12);
    ctx.fillText('S C O R E', VIEW.w / 2, 22);
    ctx.fillStyle = COLORS.gold;
    ctx.font = FD(32);
    ctx.fillText(String(Math.floor(game.displayScore)).padStart(6, '0'), VIEW.w / 2, 54);
    // Combo badge — a pill, not a bare line
    if (game.combo > 1) {
      const label = `COMBO x${game.combo}`;
      ctx.font = FD(15);
      const w = ctx.measureText(label).width + 26;
      const cx = VIEW.w / 2 - w / 2;
      ctx.fillStyle = game.combo >= 5 ? 'rgba(255,122,61,0.9)' : 'rgba(255,196,77,0.9)';
      ctx.beginPath();
      ctx.roundRect(cx, 64, w, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#081022';
      ctx.fillText(label, VIEW.w / 2, 81);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(cx + 6, 92, (w - 12) * (game.comboT / 2.5), 3);
    }

    // RIGHT group: shards + kills pills (top row, right-aligned), lives
    // + BEST (bottom row: labels left, ship icons right). The shard pill's
    // center is stored back on game — the Step 2 Bézier flies to the
    // pill's CURRENT center, even as the count grows and the pill widens.
    ctx.textAlign = 'left';
    ctx.font = FH(14);
    const shardLabel = `◆  ${game.collected} SHARDS`;
    const killLabel = `✕  ${game.kills} KILLS`;
    const sw = ctx.measureText(shardLabel).width + 28;
    const kw = ctx.measureText(killLabel).width + 28;
    const pillY = 12, pillH = 22;
    const shardX = VIEW.w - 22 - sw;
    const killX = shardX - 10 - kw;
    game.shardUiTarget.x = shardX + sw / 2;
    game.shardUiTarget.y = pillY + pillH / 2;
    // Step 2 HUD pop, moved to the pill: scales ~25% on each arrival.
    const pop = game.shardPopT > 0 ? 1 + 0.25 * (game.shardPopT / 0.18) : 1;
    ctx.save();
    ctx.translate(shardX + sw / 2, pillY + pillH / 2);
    ctx.scale(pop, pop);
    ctx.translate(-(shardX + sw / 2), -(pillY + pillH / 2));
    ctx.fillStyle = 'rgba(255,196,77,0.16)';
    ctx.beginPath(); ctx.roundRect(shardX, pillY, sw, pillH, 8); ctx.fill();
    ctx.fillStyle = COLORS.shard;
    ctx.fillText(shardLabel, shardX + 14, pillY + 18);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,79,216,0.16)';
    ctx.beginPath(); ctx.roundRect(killX, pillY, kw, pillH, 8); ctx.fill();
    ctx.fillStyle = COLORS.chaser;
    ctx.fillText(killLabel, killX + 14, pillY + 18);
    // Pillar 4 Part 3: the bomb counter — a pill left of the kills pill.
    // Always visible (dimmed at 0) so the panic button's state is always
    // readable. A text label, not an emoji — the HUD is drawn text glyphs
    // (◆, ✕), and emoji do not render reliably in headless canvas.
    const bombLabel = `BOMB ×${game.bombs}  [E]`;
    const bw = ctx.measureText(bombLabel).width + 28;
    const bombX = killX - 10 - bw;
    ctx.fillStyle = game.bombs > 0 ? 'rgba(255,157,46,0.16)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.roundRect(bombX, pillY, bw, pillH, 8); ctx.fill();
    ctx.fillStyle = game.bombs > 0 ? COLORS.overdrive : COLORS.dim;
    ctx.fillText(bombLabel, bombX + 14, pillY + 18);
    // LIVES — bottom row of the right group: labels left, ship icons right.
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(12);
    ctx.textAlign = 'left';
    ctx.fillText('LIVES', 810, 44);
    ctx.fillText(`BEST  ${Math.max(game.best, Math.floor(game.score)).toLocaleString('en-US')}`, 810, 60);
    ctx.textAlign = 'right';
    for (let i = 0; i < MAX_LIVES; i++) {
      const x = VIEW.w - 34 - i * 30;
      const y = 50;
      ctx.save();
      ctx.globalAlpha = i < game.lives ? 1 : 0.18;
      this.drawShipIcon(ctx, x, y, 0.55, -Math.PI / 2, time, 0, false, SKINS[game.skinIdx]);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Shield bar — under the lives row, only while a shield is live.
    if (p.shield > 0) {
      ctx.fillStyle = COLORS.powerShield;
      ctx.font = FH(12);
      ctx.fillText(`SHIELD ${Math.ceil(p.shield)}s`, VIEW.w - 22, 78);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(VIEW.w - 142, 84, 120, 6);
      ctx.fillStyle = COLORS.powerShield;
      ctx.fillRect(VIEW.w - 142, 84, 120 * Math.min(1, p.shield / 8), 6);
    }

    // (Iter-5 owned-upgrades pill removed — the left SKILLS panel now
    // shows the same build at a glance, and the pill collided with the
    // right SKIN panel once several upgrades were owned.)

    // Counters row — TIME / mutation / streak only now; shards + kills
    // moved into the top bar (see above). Chips start at x=22.
    ctx.textAlign = 'left';
    ctx.font = FH(14);
    // Wave timer chip — how long this wave has been running.
    const wmm = Math.floor((game.waveTime || 0) / 60);
    const wss = Math.floor((game.waveTime || 0) % 60).toString().padStart(2, '0');
    ctx.fillStyle = 'rgba(141,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(22, 76, 120, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#8affff';
    ctx.fillText(`TIME ${wmm}:${wss}`, 34, 94);
    // Iter-5: mutation chip — the wave's twist, visible all wave long.
    let chipX = 152;
    if (game.mutation) {
      const m = game.mutation;
      const label = `⬢ ${m.name}`;
      ctx.font = FH(14);
      const w = ctx.measureText(label).width + 28;
      ctx.fillStyle = m.color + '33';
      ctx.beginPath();
      ctx.roundRect(chipX, 76, w, 26, 8);
      ctx.fill();
      ctx.fillStyle = m.color;
      ctx.fillText(label, chipX + 12, 94);
      chipX += w + 10;
    }
    // Kill-streak chip — only once the streak is worth showing.
    if ((game.streak || 0) >= 5) {
      ctx.fillStyle = 'rgba(255,122,61,0.20)';
      ctx.beginPath();
      ctx.roundRect(chipX, 76, 150, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#ff9d5e';
      ctx.fillText(`STREAK x${game.streak}`, chipX + 12, 94);
    }

    // MAW boss bar — with a damage ghost. The ghost (red gradient,
    // game.bossGhost) lerps toward real HP at 2.0/s, so every hit leaves a
    // fading red wound on the bar while the white instant bar shows the
    // live value — the difference between the two IS the damage.
    const maw = game.enemies.find((e) => e.type === 'maw');
    if (maw) {
      const bw = 560;
      const bh = 16;
      const bx = VIEW.w / 2 - bw / 2;
      const by = 112;
      const pct = maw.hp / maw.maxHp;
      ctx.textAlign = 'center';
      ctx.fillStyle = COLORS.maw;
      ctx.font = FD(14);
      ctx.fillText('⚠  THE MAW — VOID TYRANT  ⚠', VIEW.w / 2, by + 13);
      // Bar backplate + ghost + instant bar, drawn as one unit.
      ctx.beginPath(); ctx.roundRect(bx - 2, by + 19, bw + 4, bh + 4, 6); ctx.fillStyle = 'rgba(10,15,35,0.85)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1; ctx.stroke();
      const gg = ctx.createLinearGradient(bx, by + 21, bx + bw, by + 21);
      gg.addColorStop(0, '#ff4d4d'); gg.addColorStop(1, '#ff8c1a');
      ctx.beginPath(); ctx.roundRect(bx, by + 21, bw * game.bossGhost, bh, 4); ctx.fillStyle = gg; ctx.fill();
      const wg = ctx.createLinearGradient(bx, by + 21, bx + bw, by + 21);
      wg.addColorStop(0, '#ffffff'); wg.addColorStop(1, '#ffd76a');
      ctx.beginPath(); ctx.roundRect(bx, by + 21, bw * pct, bh, 4); ctx.fillStyle = wg; ctx.fill();
      // A 1px white line on the bar's top edge — the bar reads as glowing
      // metal instead of a flat fill, for one line of code.
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(bx, by + 21, bw * pct, 1);
      ctx.fillStyle = COLORS.text;
      ctx.font = FH(12);
      ctx.fillText(`${maw.hp} / ${maw.maxHp} HP`, VIEW.w / 2, by + 52);
    }

    // Dash cooldown — bottom-left, stacked directly above the SKILLS panel
    // (panel top = VIEW.h - 164), so the two never overlap.
    const dashReady = p.dashCd <= 0;
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(12);
    ctx.fillText('DASH  [SHIFT]', 22, VIEW.h - 188);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(22, VIEW.h - 182, 120, 7);
    ctx.fillStyle = dashReady ? COLORS.powerSpread : COLORS.ship;
    ctx.fillRect(22, VIEW.h - 182, 120 * (dashReady ? 1 : 1 - p.dashCd / game.dashCooldown()), 7);
    if (dashReady) {
      ctx.fillStyle = COLORS.powerSpread;
      ctx.font = FH(12);
      ctx.fillText('READY', 150, VIEW.h - 175);
    }

    // Active power-ups — bottom-right, stacked directly above the SKINS
    // panel (panel top = VIEW.h - 254), first line 20px above it.
    let py = VIEW.h - 274;
    ctx.textAlign = 'right';
    ctx.font = FH(13);
    const act = [];
    if (p.spreadT > 0) act.push(['TRIPLE SHOT', p.spreadT, COLORS.powerSpread]);
    if (p.shield > 0) act.push(['SHIELD', p.shield, COLORS.powerShield]);
    if (p.magnetT > 0) act.push(['MAGNET', p.magnetT, COLORS.powerMagnet]);
    if (p.slowT > 0) act.push(['SLOW TIME', p.slowT, COLORS.powerSlow]);
    if (p.overdriveT > 0) act.push(['OVERDRIVE', p.overdriveT, COLORS.overdrive]);
    for (const [label, t, col] of act) {
      ctx.fillStyle = col;
      ctx.fillText(`${label}  ${t.toFixed(0)}s`, VIEW.w - 22, py);
      py -= 20;
    }

    // Objective tracker — bottom-center pill, always visible, translucent so
    // it never hides the action underneath it.
    if (game.objective) {
      ctx.font = FH(13);
      const label = `▸ OBJECTIVE: ${game.objective}`;
      const w = ctx.measureText(label).width + 28;
      ctx.fillStyle = 'rgba(5,8,26,0.55)';
      ctx.beginPath();
      ctx.roundRect(VIEW.w / 2 - w / 2, VIEW.h - 40, w, 26, 13);
      ctx.fill();
      ctx.fillStyle = COLORS.gold;
      ctx.textAlign = 'center';
      ctx.fillText(label, VIEW.w / 2, VIEW.h - 22);
    }

    // HUD side panels — skills (left) + skin changer (right). In-game
    // only; the shop/title/over screens have their own layouts.
    this.drawSkillsPanel(ctx, game);
    this.drawSkinPanel(ctx, game, time);

    // Wave banner
    if (game.bannerT > 0) {
      const a = Math.min(1, game.bannerT * 2);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.fillStyle = COLORS.text;
      ctx.font = FD(44);
      ctx.shadowColor = COLORS.ship;
      ctx.shadowBlur = 24;
      ctx.fillText(`WAVE ${game.wave}`, VIEW.w / 2, 210);
      ctx.shadowBlur = 0;
      ctx.fillStyle = COLORS.gold;
      ctx.font = FD(20);
      ctx.fillText(game.bannerText, VIEW.w / 2, 246);
      ctx.fillStyle = COLORS.dim;
      ctx.font = FH(15);
      ctx.fillText(game.objective || '', VIEW.w / 2, 272);
      // Iter-5: the mutation reads in the banner itself — every wave opens
      // with its twist named out loud.
      if (game.mutation) {
        ctx.fillStyle = game.mutation.color;
        ctx.font = FD(17);
        ctx.fillText(`MUTATION: ${game.mutation.name} — ${game.mutation.tag}`, VIEW.w / 2, 302);
      }
      ctx.globalAlpha = 1;
      // The banner borrowed the shadow for its glow — hand the 4px dark
      // drop shadow back to the rest of the HUD.
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 0;
    }

    // Slow-time vignette
    if (p.slowT > 0) {
      ctx.strokeStyle = 'rgba(138,255,255,0.35)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, VIEW.w - 6, VIEW.h - 6);
    }
    // Reset — the title/shop/over screens set their own shadow.
    ctx.shadowOffsetY = 0;
    ctx.shadowColor = 'transparent';
  }

  // HUD side panel — LEFT: the skills the player owns this run. One row
  // per shop upgrade (short label + level pips, dimmed at 0). Compact and
  // translucent so it never hides the field behind it.
  // HUD side panel — LEFT: owned skill levels. One fixed column grid so
  // every row lines up: label left, pips in a fixed zone, Lv right-aligned.
  // A divider under the title separates the header from the rows.
  drawSkillsPanel(ctx, game) {
    const sp = HUD_PANELS.skills;
    ctx.fillStyle = 'rgba(5,8,26,0.55)';
    ctx.beginPath(); ctx.roundRect(sp.x, sp.y, sp.w, sp.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(11);
    ctx.fillText('SKILLS', sp.x + 12, sp.y + 17);
    // Divider under the title.
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(sp.x + 12, sp.y + 26);
    ctx.lineTo(sp.x + sp.w - 12, sp.y + 26);
    ctx.stroke();
    const SHORT = { fire: 'FIRE', dmg: 'DMG', mag: 'MAG', life: 'HULL', dash: 'DASH' };
    // Fixed columns: label at x+12, pips from x+66 (13px apart), Lv
    // right-aligned at x+w-12. Row tops step 20px from y+30.
    const pipX0 = sp.x + 66, pipStep = 13, lvX = sp.x + sp.w - 12;
    let rowTop = sp.y + 30;
    for (const it of SHOP_ITEMS) {
      const lvl = game.upg[it.id] || 0;
      const maxed = lvl >= it.max;
      ctx.fillStyle = lvl > 0 ? COLORS.text : COLORS.dim;
      ctx.font = FH(12);
      ctx.textAlign = 'left';
      ctx.fillText(SHORT[it.id], sp.x + 12, rowTop + 14);
      // Level pips: filled = owned, hollow = not yet.
      for (let i = 0; i < it.max; i++) {
        ctx.fillStyle = i < lvl ? it.color : 'rgba(255,255,255,0.18)';
        ctx.beginPath(); ctx.arc(pipX0 + i * pipStep, rowTop + 10, 4, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = maxed ? COLORS.gold : COLORS.dim;
      ctx.font = FH(11);
      ctx.textAlign = 'right';
      ctx.fillText(lvl > 0 ? `Lv ${lvl}` : '—', lvX, rowTop + 14);
      rowTop += 20;
    }
  }

  // HUD side panel — RIGHT: the ship skin changer. Big preview of the
  // current ship on top, then one row per skin (icon + name) so every skin
  // is visible at once — click a row to pick that skin directly, click
  // anywhere else on the panel (or press V) to cycle. The game hit-tests
  // the same rows (HUD_PANELS.skin.rowsY / rowH), so the two can never
  // drift apart.
  drawSkinPanel(ctx, game, time) {
    const sp = HUD_PANELS.skin;
    const skin = SKINS[game.skinIdx];
    ctx.fillStyle = 'rgba(5,8,26,0.55)';
    ctx.beginPath(); ctx.roundRect(sp.x, sp.y, sp.w, sp.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(11);
    ctx.fillText('SKINS', sp.x + 12, sp.y + 17);
    // Divider under the title.
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(sp.x + 12, sp.y + 26);
    ctx.lineTo(sp.x + sp.w - 12, sp.y + 26);
    ctx.stroke();
    // BIG preview of the current ship, nose up — scale 1.1, centered.
    this.drawShipIcon(ctx, sp.x + sp.w / 2, sp.y + 60, 1.1, -Math.PI / 2, time, 0, false, skin);
    // Current skin name, centered under the preview.
    ctx.fillStyle = skin.accent;
    ctx.font = FD(14);
    ctx.textAlign = 'center';
    ctx.fillText(skin.name, sp.x + sp.w / 2, sp.y + 102);
    // Divider above the list.
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(sp.x + 12, sp.y + 110);
    ctx.lineTo(sp.x + sp.w - 12, sp.y + 110);
    ctx.stroke();
    // One row per skin: small ship icon + name. The selected row gets a
    // tinted background + accent border + accent name.
    for (let i = 0; i < SKINS.length; i++) {
      const s = SKINS[i];
      const ry = sp.y + sp.rowsY + i * sp.rowH;
      const selected = i === game.skinIdx;
      if (selected) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath(); ctx.roundRect(sp.x + 8, ry + 1, sp.w - 16, sp.rowH - 2, 5); ctx.fill();
        ctx.strokeStyle = s.accent;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      this.drawShipIcon(ctx, sp.x + 26, ry + sp.rowH / 2, 0.42, -Math.PI / 2, time, 0, false, s);
      ctx.fillStyle = selected ? s.accent : COLORS.dim;
      ctx.font = FH(12);
      ctx.textAlign = 'left';
      ctx.fillText(s.name, sp.x + 46, ry + sp.rowH / 2 + 4);
    }
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(11);
    ctx.textAlign = 'center';
    ctx.fillText('V  /  CLICK', sp.x + sp.w / 2, sp.y + sp.h - 8);
  }

  // --- Pillar 2: glassmorphism card ------------------------------------------
  // No backdrop-filter in Canvas 2D — glass is layered fills:
  //   1. translucent dark body  2. top catch-light gradient (the "frost")
  //   3. border, stroked 3x when lit (fake bloom: wide+faint → thin+bright)
  // `lit` 0..1 scales the glow (1 = hovered/selected, 0 = idle).
  glassCard(ctx, x, y, w, h, r, lit, accent) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = 'rgba(20,25,40,0.72)';
    ctx.fill();
    // Frost: a white gradient that is only visible at the top edge, so the
    // card reads as glass catching light instead of flat translucent plastic.
    const g = ctx.createLinearGradient(0, y, 0, y + h * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,0.10)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fill();
    // Neon border: 3 passes when lit (wide faint halo → thin bright edge),
    // a single thin pass when idle. shadowBlur would also glow, but it is
    // a per-element GPU cost every frame; multi-stroke is a fixed cost.
    const passes = lit > 0
      ? [{ w: 7, a: 0.10 }, { w: 3.5, a: 0.28 }, { w: 1.5, a: 0.95 }]
      : [{ w: 1.5, a: 0.16 }];
    for (const p of passes) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.lineWidth = p.w;
      ctx.strokeStyle = lit > 0 ? accent : 'rgba(255,255,255,0.16)';
      ctx.globalAlpha = p.a;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // --- Pillar 2: card iconography --------------------------------------------
  // Drawn paths, not text glyphs — a glyph font renders differently per
  // machine, a path is identical everywhere. All icons draw centered on
  // (cx, cy) inside a ~44px box, in the card's accent color.
  drawCardIcon(ctx, id, cx, cy, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (id === 'fire') {
      // Rapid Fire: three vertical gun barrels, middle one longest.
      for (let i = -1; i <= 1; i++) {
        const len = i === 0 ? 34 : 26;
        ctx.beginPath();
        ctx.roundRect(i * 11 - 3.5, -len / 2, 7, len, 3);
        ctx.fill();
      }
      ctx.beginPath(); // muzzle tips
      ctx.arc(0, -20, 4, 0, TAU); ctx.fill();
    } else if (id === 'dmg') {
      // Heavy Rounds: one big bullet, glowing tip.
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.quadraticCurveTo(10, -8, 8, 6);
      ctx.lineTo(8, 16);
      ctx.lineTo(-8, 16);
      ctx.lineTo(-8, 6);
      ctx.quadraticCurveTo(-10, -8, 0, -22);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter'; // tip blooms
      ctx.fillStyle = '#fff7c0';
      ctx.beginPath(); ctx.arc(0, -14, 5, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    } else if (id === 'life') {
      // Extra Hull: shield outline + cross.
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.quadraticCurveTo(16, -14, 15, 2);
      ctx.quadraticCurveTo(14, 14, 0, 20);
      ctx.quadraticCurveTo(-14, 14, -15, 2);
      ctx.quadraticCurveTo(-16, -14, 0, -20);
      ctx.stroke();
      ctx.lineWidth = 4; // cross
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.lineTo(0, 9);
      ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
      ctx.stroke();
    } else if (id === 'mag') {
      // Magnet Coil: classic horseshoe, tips in white (polarity caps).
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, -2, 13, Math.PI, 0); // the U
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13, -2); ctx.lineTo(-13, 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(13, -2); ctx.lineTo(13, 14); ctx.stroke();
      ctx.fillStyle = '#ffffff'; // pole caps
      ctx.fillRect(-17, 12, 8, 6);
      ctx.fillRect(9, 12, 8, 6);
    } else if (id === 'dash') {
      // Swift Dash: three chevrons pointing right, staggered.
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 12;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(ox - 5, -14); ctx.lineTo(ox + 6, 0); ctx.lineTo(ox - 5, 14);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // --- Iter-5: the SUPPLY DEPOT -------------------------------------------
  // A shopfront, not another centered text screen: a row of five upgrade
  // cards, a big shard bank, and a CONTINUE strip that previews the next
  // wave's mutation. Gold on deep navy — nothing like title/pause/over.
  drawShop(ctx, game, time) {
    void time;
    ctx.fillStyle = 'rgba(4,7,22,0.82)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    // Pillar 4 Part 1: 4px dark drop shadow on the shop text.
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    // Iter-6: hide the HUD top bar (score/wave/lives) while the depot is
    // open — the depot title used to sit on top of the score digits. The
    // field below stays visible through the dim overlay; the shop shows its
    // own bank + wave line, so nothing is lost.
    ctx.fillStyle = 'rgba(4,7,22,1)';
    ctx.fillRect(0, 0, VIEW.w, 64);
    // Header.
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = FD(40);
    ctx.shadowColor = COLORS.gold;
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 0; // a glow must not be offset — it would smear
    ctx.fillText('◆ SUPPLY DEPOT ◆', VIEW.w / 2, 78);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(16);
    ctx.fillText(`WAVE ${game.wave} CLEAR — SPEND SHARDS, THEN FACE WAVE ${game.wave + 1}`, VIEW.w / 2, 108);
    // Bank — top-right, big.
    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.shard;
    ctx.font = FD(26);
    ctx.fillText(`◆ ${game.bank}`, VIEW.w - 68, 76);
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(13);
    ctx.fillText('SHARDS BANK', VIEW.w - 68, 98);
    // Upgrade cards — glassmorphism + hover scale. Scale is drawn by
    // translating to the card center and scaling the context, so the text
    // itself grows (a font-size change would reflow the wrapped desc).
    const L = SHOP_LAYOUT;
    for (let i = 0; i < SHOP_ITEMS.length; i++) {
      const it = SHOP_ITEMS[i];
      const x = L.x0 + i * (L.cardW + L.gap);
      const y = L.y;
      const level = game.upg[it.id] || 0;
      const maxed = level >= it.max;
      const cost = maxed ? 0 : it.costs[level];
      const afford = !maxed && game.bank >= cost;
      const sel = game.shopSel === i;
      const hov = game.shopHover === i;
      const sc = game.cardScale[i];
      ctx.save();
      ctx.translate(x + L.cardW / 2, y + L.cardH / 2);
      ctx.scale(sc, sc);
      ctx.translate(-(x + L.cardW / 2), -(y + L.cardH / 2));
      const lit = (sel || hov) ? 1 : 0;
      this.glassCard(ctx, x, y, L.cardW, L.cardH, 12, lit, lit > 0 ? it.color : COLORS.gold);
      ctx.textAlign = 'center';
      // The drawn icon IS the card's visual anchor — it replaces the old
      // text glyph (it.icon, now deleted from config).
      this.drawCardIcon(ctx, it.id, x + L.cardW / 2, y + 60, it.color);
      ctx.fillStyle = COLORS.text;
      ctx.font = FD(16);
      ctx.fillText(it.name, x + L.cardW / 2, y + 100);
      ctx.fillStyle = COLORS.dim;
      ctx.font = FH(13);
      this.wrapText(ctx, it.desc, x + L.cardW / 2, y + 126, L.cardW - 24, 18);
      for (let k = 0; k < it.max; k++) {
        const px = x + L.cardW / 2 - (it.max * 22) / 2 + k * 22 + 8;
        ctx.fillStyle = k < level ? it.color : 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.arc(px, y + 208, 6, 0, TAU);
        ctx.fill();
      }
      ctx.font = FD(20);
      if (maxed) {
        ctx.fillStyle = COLORS.powerSpread;
        ctx.fillText('MAXED', x + L.cardW / 2, y + 252);
      } else {
        ctx.fillStyle = afford ? COLORS.gold : COLORS.danger;
        ctx.fillText(`◆ ${cost}`, x + L.cardW / 2, y + 252);
      }
      ctx.fillStyle = COLORS.dim;
      ctx.font = FH(12);
      ctx.fillText(`[ ${i + 1} ]`, x + L.cardW / 2, y + 280);
      ctx.restore();
    }
    // CONTINUE strip — selection row 5. Previews the next mutation.
    const bx = VIEW.w / 2 - L.btnW / 2;
    const by = L.btnY;
    const selC = game.shopSel === 5;
    const hovC = game.shopHover === 5;
    const scC = game.cardScale[5];
    ctx.save();
    ctx.translate(VIEW.w / 2, by + L.btnH / 2);
    ctx.scale(scC, scC);
    ctx.translate(-VIEW.w / 2, -(by + L.btnH / 2));
    const litC = (selC || hovC) ? 1 : 0;
    this.glassCard(ctx, bx, by, L.btnW, L.btnH, 12, litC, COLORS.gold);
    ctx.fillStyle = COLORS.text;
    ctx.font = FD(18);
    ctx.textAlign = 'center';
    ctx.fillText(`CONTINUE → WAVE ${game.wave + 1}`, VIEW.w / 2, by + 34);
    ctx.restore();
    if (game.nextMutation) {
      const m = game.nextMutation;
      const label = `NEXT: ${m.name} — ${m.tag}`;
      ctx.font = FH(14);
      const w = ctx.measureText(label).width + 28;
      const mx = bx + L.btnW + 16;
      ctx.fillStyle = m.color + '33';
      ctx.beginPath();
      ctx.roundRect(mx, by + 6, w, 42, 10);
      ctx.fill();
      ctx.fillStyle = m.color;
      ctx.textAlign = 'left';
      ctx.fillText(label, mx + 14, by + 33);
    }
    // Pillar 4 Part 3: the bomb pill — a special shop item, not a 6th
    // card. Row 6 (shopSel === 6): W/S reaches it, Enter buys, B buys
    // direct, click buys. Shows the count and the cost; MAXED at 3.
    const bombX = VIEW.w / 2 - L.bombW / 2;
    const bombY = L.bombY;
    const bombMaxed = game.bombs >= BOMB.max;
    const bombAfford = !bombMaxed && game.bank >= BOMB.cost;
    const selB = game.shopSel === 6;
    const hovB = game.shopHover === 6;
    const scB = game.cardScale[6];
    ctx.save();
    ctx.translate(VIEW.w / 2, bombY + L.bombH / 2);
    ctx.scale(scB, scB);
    ctx.translate(-VIEW.w / 2, -(bombY + L.bombH / 2));
    const litB = (selB || hovB) ? 1 : 0;
    this.glassCard(ctx, bombX, bombY, L.bombW, L.bombH, 12, litB, litB > 0 ? COLORS.overdrive : COLORS.gold);
    ctx.font = FD(16);
    ctx.textAlign = 'center';
    if (bombMaxed) {
      ctx.fillStyle = COLORS.powerSpread;
      ctx.fillText(`BOMB ×${game.bombs} — MAXED`, VIEW.w / 2, bombY + 26);
    } else {
      ctx.fillStyle = bombAfford ? COLORS.gold : COLORS.danger;
      ctx.fillText(`[ B ]  BUY BOMB ×${game.bombs} → ×${game.bombs + 1}   ◆ ${BOMB.cost}`, VIEW.w / 2, bombY + 26);
    }
    ctx.restore();
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(14);
    ctx.textAlign = 'center';
    ctx.fillText('W / S SELECT · ENTER BUY / CONTINUE · 1–5 BUY DIRECT · C CONTINUE · B BUY BOMB · CLICK A CARD', VIEW.w / 2, 606);
    ctx.shadowOffsetY = 0;
    ctx.shadowColor = 'transparent';
  }

  // Word-wrap a short string, centered on cx, starting at y.
  wrapText(ctx, text, cx, y, maxW, lineH) {
    const words = text.split(' ');
    let line = '';
    let yy = y;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, cx, yy);
        line = w;
        yy += lineH;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, cx, yy);
  }

  // --- screens ------------------------------------------------------------
  drawTitle(ctx, game, time) {
    ctx.fillStyle = 'rgba(5,8,26,0.62)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    // Pillar 4 Part 1: 4px dark drop shadow on the body text.
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    ctx.textAlign = 'center';
    const bob = Math.sin(time * 1.6) * 8;
    // Hero ship above the title — the MOTE, large.
    this.drawShipIcon(ctx, VIEW.w / 2, 118 + bob, 2.6, -Math.PI / 2, time, 200, true, SKINS[game.skinIdx]);
    ctx.fillStyle = COLORS.ship;
    ctx.font = FD(76);
    ctx.shadowColor = COLORS.ship;
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 0; // a glow must not be offset — it would smear
    ctx.fillText('VOID HARVEST', VIEW.w / 2, 252 + bob);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.fillStyle = COLORS.gold;
    ctx.font = FD(20);
    ctx.fillText('HARVEST THE STARS. DODGE THE VOID.', VIEW.w / 2, 292 + bob);

    // Mini legend row
    const items = [
      ['◆', COLORS.shard, 'SHARDS +50'],
      ['◆', COLORS.ember, 'EMBERS +150'],
      ['⬢', COLORS.spitter, 'SPITTERS SHOOT'],
      ['✦', COLORS.weaver, 'WEAVERS ZIGZAG'],
      ['O', COLORS.overdrive, 'OVERDRIVE x2 FIRE'],
    ];
    ctx.font = FH(16);
    let x = VIEW.w / 2 - 420;
    for (const [glyph, col, label] of items) {
      ctx.fillStyle = col;
      ctx.fillText(glyph, x, 348);
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'left';
      ctx.fillText(label, x + 22, 348);
      ctx.textAlign = 'center';
      x += 175;
    }

    ctx.fillStyle = COLORS.text;
    ctx.font = FH(19);
    // PILLAR 3: Space is the tractor beam now, not fire — the title must say
    // so, or a new player holds Space expecting bullets and gets none.
    ctx.fillText('MOVE  WASD / ARROWS      AIM  MOUSE      FIRE  HOLD CLICK      HARVEST  HOLD SPACE      BOMB  E / X', VIEW.w / 2, 412);
    ctx.fillText('DASH  SHIFT / RIGHT-CLICK      PAUSE  P      MUTE  M      SKIN  V', VIEW.w / 2, 442);
    // Iter-5: the new systems get one line on the title itself.
    ctx.fillStyle = COLORS.gold;
    ctx.font = FH(15);
    ctx.fillText('NEW — SUPPLY DEPOT BETWEEN WAVES · EVERY WAVE ROLLS A MUTATION', VIEW.w / 2, 378);
    ctx.fillStyle = COLORS.dim;
    ctx.font = FB(15);
    ctx.fillText('Chain shards fast to build your combo — grab shards near enemies for a BRAVE bonus.', VIEW.w / 2, 482);
    ctx.fillText('Dash through danger. A wave is clear when every hostile is gone.', VIEW.w / 2, 506);

    const blink = Math.floor(time * 2) % 2 === 0;
    if (blink) {
      ctx.fillStyle = COLORS.gold;
      ctx.font = FD(24);
      ctx.fillText('— PRESS ENTER TO LAUNCH —', VIEW.w / 2, 556);
    }
    if (game.best > 0) {
      ctx.fillStyle = COLORS.gold;
      ctx.font = FD(17);
      ctx.fillText(`★  BEST  ${game.best.toLocaleString('en-US')}  ★`, VIEW.w / 2, 596);
    }
  }

  drawGameOver(ctx, game, time) {
    ctx.fillStyle = 'rgba(10,4,18,0.78)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.textAlign = 'center';
    // Pillar 4 Part 1: 4px dark drop shadow on the body text.
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = COLORS.danger;
    ctx.font = FD(72);
    ctx.shadowColor = COLORS.danger;
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 0; // a glow must not be offset — it would smear
    ctx.fillText('GAME OVER', VIEW.w / 2, 190);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    ctx.shadowColor = 'rgba(0,0,0,0.85)';

    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(15);
    ctx.fillText('FINAL SCORE', VIEW.w / 2, 246);
    // Count-up: overScore eases 0 → score over 1.0s (updateUi). The floor
    // matters: a fractional intermediate would flicker between two
    // numbers every frame while easing.
    ctx.fillStyle = COLORS.gold;
    ctx.font = FD(64);
    ctx.fillText(Math.floor(game.overScore).toLocaleString('en-US'), VIEW.w / 2, 316);

    // NEW BEST only after the count-up lands (overT >= 1) — a "new best"
    // flashing while the score is still ticking up reads as a bug.
    if (game.score >= game.best && game.score > 0 && game.overT >= 1) {
      ctx.fillStyle = COLORS.powerSpread;
      ctx.font = FD(20);
      ctx.fillText('★ NEW BEST ★', VIEW.w / 2, 352);
    }

    // Stats grid — now with accuracy + run time + Iter-5 upgrades/mutations.
    const acc = game.stats.shots > 0 ? Math.round((game.stats.hits / game.stats.shots) * 100) : 0;
    const mm = Math.floor((game.runTime || 0) / 60);
    const ss = Math.floor((game.runTime || 0) % 60).toString().padStart(2, '0');
    const upgText = SHOP_ITEMS.filter((it) => (game.upg[it.id] || 0) > 0)
      .map((it) => `${it.name} ${'I'.repeat(game.upg[it.id])}`).join(' · ') || 'NONE';
    const stats = [
      ['WAVE REACHED', String(game.wave)],
      ['SHARDS HARVESTED', String(game.collected)],
      ['ENEMIES DOWN', String(game.kills)],
      ['BEST COMBO', `x${game.maxCombo}`],
      ['BRAVE BONUSES', String(game.brave)],
      ['ACCURACY', `${acc}%`],
      ['TIME SURVIVED', `${mm}:${ss}`],
      ['UPGRADES', upgText],
      ['MUTATIONS FACED', String(game.mutationsSeen || 0)],
    ];
    let y = 384;
    for (const [label, val] of stats) {
      ctx.font = FH(13);
      ctx.fillStyle = COLORS.dim;
      ctx.textAlign = 'right';
      ctx.fillText(label, VIEW.w / 2 - 14, y);
      ctx.font = FD(17);
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'left';
      if (label === 'UPGRADES') {
        // The upgrade list is the only value that can run off the right
        // edge (five maxed upgrades ≈ 700px at FD(17)). Wrap it into the
        // right column (max 586px wide) instead of letting it clip.
        const parts = val.split(' · ');
        const maxW = VIEW.w - (VIEW.w / 2 + 14) - 40;
        let line = '';
        let ly = y;
        for (const part of parts) {
          const test = line ? `${line} · ${part}` : part;
          if (ctx.measureText(test).width > maxW && line) {
            ctx.fillText(line, VIEW.w / 2 + 14, ly);
            line = part;
            ly += 20;
          } else {
            line = test;
          }
        }
        if (line) ctx.fillText(line, VIEW.w / 2 + 14, ly);
        y = ly + 26;
      } else {
        ctx.fillText(val, VIEW.w / 2 + 14, y);
        y += 26;
      }
      // 1px hairline between rows: a table, not a wall of text. Skipped
      // after the last row, so there is no stray line under the grid.
      if (label !== 'MUTATIONS FACED') {
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.fillRect(VIEW.w / 2 - 200, y - 6, 400, 1);
      }
    }

    // Pulsing restart pill — a sin alpha, never a hard blink (a hard blink
    // looks like a rendering bug; a pulse looks like breathing). Placed
    // below the grid (which grows if UPGRADES wraps), never overlapping it.
    const pulse = 0.6 + 0.4 * Math.sin(time * 3);
    const pillW = 420;
    const pillX = VIEW.w / 2 - pillW / 2;
    const pillY = y + 22;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(255,215,106,0.14)';
    ctx.beginPath(); ctx.roundRect(pillX, pillY, pillW, 44, 22); ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,106,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = COLORS.gold;
    ctx.textAlign = 'center';
    ctx.font = FD(22);
    ctx.fillText('— PRESS R FOR INSTANT RESTART —', VIEW.w / 2, pillY + 29);
    ctx.globalAlpha = 1;
    void time;
  }

  // Iter-5: pause is a run-report card — wave, score, bank, build, mutation
  // — a different screen from title/shop/over, not the same template.
  drawPaused(ctx, game) {
    ctx.fillStyle = 'rgba(5,8,26,0.72)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    // Pillar 4 Part 1: 4px dark drop shadow on the report text.
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    const cw = 560;
    const ch = 360;
    const cx = VIEW.w / 2 - cw / 2;
    const cy = VIEW.h / 2 - ch / 2;
    ctx.fillStyle = 'rgba(10,16,48,0.95)';
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, 14);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.ship;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.ship;
    ctx.font = FD(30);
    ctx.fillText('❚❚  PAUSED', VIEW.w / 2, cy + 56);
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(14);
    ctx.fillText('RUN REPORT — YOUR BUILD SO FAR', VIEW.w / 2, cy + 84);
    const upgText = SHOP_ITEMS.filter((it) => (game.upg[it.id] || 0) > 0)
      .map((it) => `${it.name} ${'I'.repeat(game.upg[it.id])}`).join(' · ') || 'NONE YET — VISIT THE DEPOT';
    const rows = [
      ['WAVE', String(game.wave)],
      ['SCORE', Math.floor(game.score).toLocaleString('en-US')],
      ['SHARDS BANK', `◆ ${game.bank}`],
      ['UPGRADES', upgText],
      ['MUTATION', game.mutation ? `${game.mutation.name} — ${game.mutation.tag}` : '—'],
    ];
    ctx.font = FH(16);
    let y = cy + 128;
    for (const [label, val] of rows) {
      ctx.fillStyle = COLORS.dim;
      ctx.textAlign = 'right';
      ctx.fillText(label, VIEW.w / 2 - 14, y);
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'left';
      ctx.fillText(val, VIEW.w / 2 + 14, y);
      y += 30;
    }
    ctx.fillStyle = COLORS.dim;
    ctx.textAlign = 'center';
    ctx.font = FH(16);
    ctx.fillText('Press P to resume', VIEW.w / 2, cy + ch - 24);
    ctx.shadowOffsetY = 0;
    ctx.shadowColor = 'transparent';
  }
}

// Magnet ring radius was a render-time constant; Iter-5 reads it from
// game.magnetRadius() (MAGNET COIL upgrade) instead.
