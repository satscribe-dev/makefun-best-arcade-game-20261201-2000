// VOID HARVEST — everything the eye sees. One job: draw the game.
// Canvas 2D, no images. Fonts are bundled in game/fonts/ (Orbitron display +
// Rajdhani HUD) — zero network requests at runtime.
// HUD rule, always: score across the top, wave top-left, lives top-right.
import { COLORS, MAX_LIVES, SHOP_ITEMS, SHOP_LAYOUT, VIEW, WAVE_TINTS } from './config.js';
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
    // Parallax starfield: 3 layers, built once so the background never
    // flickers between runs. Layer 3 drifts fastest against the ship.
    this.stars = [];
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 340; i++) {
      this.stars.push({
        x: rnd() * VIEW.w,
        y: rnd() * VIEW.h,
        r: 0.6 + rnd() * 1.9,
        tw: rnd() * TAU,
        layer: 1 + Math.floor(rnd() * 3),
      });
    }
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
    if (game.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    }
    this.drawBackground(ctx, game, time);
    this.drawDebris(ctx, game);
    this.drawShards(ctx, game);
    this.drawPowerups(ctx, game, time);
    this.drawEnemies(ctx, game);
    this.drawOrbs(ctx, game);
    this.drawBullets(ctx, game);
    if (game.player.alive && game.state !== 'over') this.drawPlayer(ctx, game, time);
    this.drawParticles(ctx, game);
    this.drawFloaters(ctx, game);
    ctx.restore();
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
  }

  // --- backdrop -----------------------------------------------------------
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

    // Parallax: stars slide against the ship's position, deeper = slower.
    const px = game.player ? game.player.x - VIEW.w / 2 : 0;
    const py = game.player ? game.player.y - VIEW.h / 2 : 0;
    for (const s of this.stars) {
      const par = s.layer * 0.03;
      let sx = (s.x - px * par) % VIEW.w;
      let sy = (s.y - py * par) % VIEW.h;
      if (sx < 0) sx += VIEW.w;
      if (sy < 0) sy += VIEW.h;
      const a = 0.35 + 0.45 * Math.abs(Math.sin(time * 0.7 + s.tw));
      ctx.globalAlpha = a * (0.55 + s.layer * 0.18);
      ctx.fillStyle = s.layer === 3 ? '#ffffff' : '#cfe8ff';
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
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

  // DRIFTER — armored asteroid-ship: faceted hull + inner armor plate +
  // glowing core + molten cracks. Reads as a rock-ship, not a triangle.
  drawDrifter(ctx, e, time, flash) {
    void time;
    ctx.rotate(e.rot);
    const col = COLORS.drifter;
    const n = e.verts || 8;
    const poly = (scale, rotOff) => {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rotOff;
        const rr = e.r * scale * (0.78 + 0.22 * Math.sin(e.seed * 40 + i * 2.7));
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
    };
    ctx.fillStyle = flash ? '#ffffff' : col;
    ctx.shadowColor = col;
    ctx.shadowBlur = 14;
    poly(1, 0);
    ctx.fill();
    // Inner facet plate — a second, smaller, rotated slab for armor depth.
    ctx.shadowBlur = 0;
    ctx.fillStyle = flash ? '#ffffff' : 'rgba(255,143,160,0.55)';
    poly(0.62, 0.35);
    ctx.fill();
    // Glowing core.
    const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, e.r * 0.34);
    cg.addColorStop(0, '#ffe3e8');
    cg.addColorStop(0.6, flash ? '#ffffff' : col);
    cg.addColorStop(1, 'rgba(255,93,115,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, e.r * 0.34, 0, TAU);
    ctx.fill();
    // Molten cracks — three glowing seams from the core to the hull edge.
    ctx.strokeStyle = 'rgba(255,215,106,0.85)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      const a = e.seed * TAU + k * 2.1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * e.r * 0.3, Math.sin(a) * e.r * 0.3);
      ctx.lineTo(Math.cos(a) * e.r * 0.92, Math.sin(a) * e.r * 0.92);
      ctx.stroke();
    }
    // Rim light.
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.lineWidth = 1.5;
    poly(1, 0);
    ctx.stroke();
  }

  // CHASER — hunter dart: swept fins + gradient fuselage + spine stripe +
  // flickering engine flame + pulsing red sensor eye. Aggressive, unmistakable.
  drawChaser(ctx, e, game, time, flash) {
    const a = Math.atan2(game.player.y - e.y, game.player.x - e.x);
    ctx.rotate(a);
    const col = COLORS.chaser;
    const r = e.r;
    // Engine flame — flickers with time.
    const flame = 7 + Math.sin(time * 40 + e.x) * 2.5;
    ctx.fillStyle = '#ffb13d';
    ctx.shadowColor = '#ff7a3d';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -3);
    ctx.lineTo(-r * 0.8 - flame, 0);
    ctx.lineTo(-r * 0.8, 3);
    ctx.closePath();
    ctx.fill();
    // Swept fins.
    ctx.fillStyle = flash ? '#ffffff' : '#b31d9e';
    ctx.shadowColor = col;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, 0);
    ctx.lineTo(-r * 0.95, r * 1.05);
    ctx.lineTo(-r * 0.55, r * 0.2);
    ctx.closePath();
    ctx.moveTo(-r * 0.1, 0);
    ctx.lineTo(-r * 0.95, -r * 1.05);
    ctx.lineTo(-r * 0.55, -r * 0.2);
    ctx.closePath();
    ctx.fill();
    // Fuselage — sleek hunter dart with a gradient spine.
    const fg = ctx.createLinearGradient(-r, 0, r + 4, 0);
    fg.addColorStop(0, flash ? '#ffffff' : '#a3128f');
    fg.addColorStop(0.55, flash ? '#ffffff' : col);
    fg.addColorStop(1, flash ? '#ffffff' : '#ffc4f2');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(r + 4, 0);
    ctx.lineTo(-r * 0.5, r * 0.55);
    ctx.lineTo(-r * 0.15, 0);
    ctx.lineTo(-r * 0.5, -r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    // Spine stripe.
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, 0);
    ctx.lineTo(r * 0.7, 0);
    ctx.stroke();
    // Sensor eye — pulsing red.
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

  // SPITTER — heavy gunship: chunky hex hull + flank armor + twin cannon
  // barrels that TRACK THE PLAYER + dome turret with orb core + blinking
  // warning lights. Reads heavy and dangerous. (Rotation change is
  // render-only: spitter rot/vr are constant 0 in entities.js.)
  drawSpitter(ctx, e, game, time, flash) {
    const a = Math.atan2(game.player.y - e.y, game.player.x - e.x);
    ctx.rotate(a);
    const col = COLORS.spitter;
    const r = e.r;
    // Chunky hex hull.
    const hg = ctx.createLinearGradient(-r, -r, r, r);
    hg.addColorStop(0, flash ? '#ffffff' : '#e3b8ff');
    hg.addColorStop(0.5, flash ? '#ffffff' : col);
    hg.addColorStop(1, flash ? '#ffffff' : '#6b21a8');
    ctx.fillStyle = hg;
    ctx.shadowColor = col;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU + Math.PI / 6;
      const rr = i % 2 === 0 ? r : r * 0.82;
      if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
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
    // Twin cannon barrels, muzzles glowing.
    ctx.fillStyle = '#2a0a44';
    ctx.strokeStyle = 'rgba(227,184,255,0.8)';
    ctx.lineWidth = 1;
    for (const oy of [-r * 0.35, r * 0.35]) {
      ctx.beginPath();
      ctx.rect(r * 0.35, oy - 2.5, r * 0.85, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLORS.orb;
      ctx.beginPath();
      ctx.arc(r * 1.2, oy, 3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2a0a44';
    }
    // Dome turret + orb core.
    ctx.fillStyle = '#2a0a44';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.45, 0, TAU);
    ctx.fill();
    ctx.fillStyle = COLORS.orb;
    ctx.shadowColor = COLORS.orb;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.2, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Blinking warning lights.
    const blink = Math.sin(time * 5 + (e.seed || 0)) > 0;
    ctx.fillStyle = blink ? '#ffd76a' : 'rgba(255,215,106,0.25)';
    ctx.beginPath();
    ctx.arc(-r * 0.55, r * 0.55, 2.5, 0, TAU);
    ctx.arc(-r * 0.55, -r * 0.55, 2.5, 0, TAU);
    ctx.fill();
  }

  // WEAVER — twin swept wings (front + rear pairs) + slender spine +
  // cockpit slit, green glow. Reads nimble and fast.
  drawWeaver(ctx, e, time, flash) {
    void time;
    const a = Math.atan2(e.vy, e.vx);
    ctx.rotate(a);
    const col = COLORS.weaver;
    const r = e.r;
    // Front wing pair.
    const wg = ctx.createLinearGradient(-r, 0, r + 6, 0);
    wg.addColorStop(0, flash ? '#ffffff' : '#1d9e5f');
    wg.addColorStop(0.6, flash ? '#ffffff' : col);
    wg.addColorStop(1, flash ? '#ffffff' : '#d2ffe2');
    ctx.fillStyle = wg;
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(r + 6, 0);
    ctx.lineTo(-r * 0.5, r * 1.15);
    ctx.lineTo(-r * 0.15, r * 0.25);
    ctx.closePath();
    ctx.moveTo(r + 6, 0);
    ctx.lineTo(-r * 0.5, -r * 1.15);
    ctx.lineTo(-r * 0.15, -r * 0.25);
    ctx.closePath();
    ctx.fill();
    // Rear wing pair (smaller, swept back).
    ctx.fillStyle = flash ? '#ffffff' : '#1d9e5f';
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, 0);
    ctx.lineTo(-r * 1.05, r * 0.7);
    ctx.lineTo(-r * 0.75, r * 0.15);
    ctx.closePath();
    ctx.moveTo(-r * 0.3, 0);
    ctx.lineTo(-r * 1.05, -r * 0.7);
    ctx.lineTo(-r * 0.75, -r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    // Slender fuselage spine.
    ctx.fillStyle = flash ? '#ffffff' : '#0e5c34';
    ctx.beginPath();
    ctx.moveTo(r + 8, 0);
    ctx.lineTo(-r * 0.8, r * 0.3);
    ctx.lineTo(-r * 0.8, -r * 0.3);
    ctx.closePath();
    ctx.fill();
    // Cockpit slit.
    ctx.fillStyle = '#eafff3';
    ctx.beginPath();
    ctx.ellipse(r * 0.25, 0, 4, 1.8, 0, 0, TAU);
    ctx.fill();
  }

  // MAW — void tyrant: three stacked armor plates + curved mandible jaws
  // with teeth + four gun turrets + big pulsing core + gold eyes + rim light.
  drawMaw(ctx, e, time, flash) {
    ctx.rotate(e.rot);
    const col = COLORS.maw;
    const r = e.r;
    const n = 9;
    const poly = (scale, rotOff) => {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * TAU + rotOff;
        const rr = r * scale * (0.78 + 0.22 * Math.sin(e.seed * 40 + i * 2.7));
        if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath();
    };
    // Segmented hull — three stacked armor plates.
    ctx.fillStyle = flash ? '#ffffff' : '#7a0e2e';
    ctx.shadowColor = col;
    ctx.shadowBlur = 18;
    poly(1, 0);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = flash ? '#ffffff' : col;
    poly(0.72, 0.2);
    ctx.fill();
    ctx.fillStyle = flash ? '#ffffff' : '#ff5c7a';
    poly(0.48, -0.15);
    ctx.fill();
    // Mandible jaws — twin curved blades at the front (+x).
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const s of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.45, s * r * 0.38);
      ctx.quadraticCurveTo(r * 0.95, s * r * 0.3, r * 1.08, s * r * 0.1);
      ctx.stroke();
    }
    // Jaw teeth.
    ctx.fillStyle = '#ffe3e8';
    for (const s of [1, -1]) {
      for (let k = 0; k < 3; k++) {
        const tx = r * (0.6 + k * 0.16);
        const ty = s * r * (0.32 - k * 0.07);
        ctx.beginPath();
        ctx.moveTo(tx - 3, ty);
        ctx.lineTo(tx + 3, ty);
        ctx.lineTo(tx, ty - s * 5);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Turrets — four small gun nests with orb cores.
    for (const [tx, ty] of [[-r * 0.35, -r * 0.35], [r * 0.35, -r * 0.35], [-r * 0.35, r * 0.35], [r * 0.35, r * 0.35]]) {
      ctx.fillStyle = '#2a0a44';
      ctx.beginPath();
      ctx.arc(tx, ty, 5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = COLORS.orb;
      ctx.beginPath();
      ctx.arc(tx, ty, 2.2, 0, TAU);
      ctx.fill();
    }
    // Core — big pulsing heart.
    const pulse = 1 + 0.08 * Math.sin(time * 3);
    const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.34 * pulse);
    cg.addColorStop(0, '#fff0f3');
    cg.addColorStop(0.55, flash ? '#ffffff' : col);
    cg.addColorStop(1, 'rgba(255,46,99,0)');
    ctx.fillStyle = cg;
    ctx.shadowColor = col;
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34 * pulse, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Eyes + pupils.
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(-r * 0.28, -r * 0.25, 6, 0, TAU);
    ctx.arc(r * 0.28, -r * 0.25, 6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1a0510';
    ctx.beginPath();
    ctx.arc(-r * 0.28, -r * 0.25, 2.8, 0, TAU);
    ctx.arc(r * 0.28, -r * 0.25, 2.8, 0, TAU);
    ctx.fill();
    // Rim light.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    poly(1, 0);
    ctx.stroke();
  }

  drawOrbs(ctx, game) {
    for (const o of game.orbs) {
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
    ctx.fillStyle = over ? COLORS.overdrive : COLORS.bullet;
    ctx.shadowColor = over ? COLORS.overdrive : COLORS.bullet;
    ctx.shadowBlur = 10;
    for (const b of game.bullets) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.beginPath();
      ctx.roundRect(-9, -2.5, 18, 5, 2.5);
      ctx.fill();
      ctx.restore();
    }
    ctx.shadowBlur = 0;
  }

  // The MOTE — a real ship, not a triangle: swept wings, fuselage spine,
  // glass canopy, twin engine pods with live flames, wingtip lights.
  drawShipIcon(ctx, x, y, scale, angle, time, speed = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    // Twin engine flames
    const flame = 10 + Math.sin(time * 40) * 4 + speed * 0.02;
    ctx.fillStyle = '#ffb13d';
    ctx.shadowColor = '#ff7a3d';
    ctx.shadowBlur = 12;
    for (const oy of [-7, 7]) {
      ctx.beginPath();
      ctx.moveTo(-13, oy - 3);
      ctx.lineTo(-13 - flame, oy);
      ctx.lineTo(-13, oy + 3);
      ctx.closePath();
      ctx.fill();
    }
    // Swept wings
    ctx.fillStyle = '#0e7d99';
    ctx.shadowColor = COLORS.ship;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(-14, 17);
    ctx.lineTo(-9, 4);
    ctx.lineTo(-14, -17);
    ctx.closePath();
    ctx.fill();
    // Fuselage
    const fg = ctx.createLinearGradient(0, -6, 0, 6);
    fg.addColorStop(0, '#8ff8ff');
    fg.addColorStop(0.5, COLORS.ship);
    fg.addColorStop(1, '#0e7d99');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(4, 5.5);
    ctx.lineTo(-14, 4);
    ctx.lineTo(-14, -4);
    ctx.lineTo(4, -5.5);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    // Spine stripe
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-6, -1.2, 20, 2.4);
    // Glass canopy
    ctx.fillStyle = '#e8feff';
    ctx.beginPath();
    ctx.ellipse(8, 0, 5.5, 3.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1b4a66';
    ctx.beginPath();
    ctx.ellipse(9, 0, 3.2, 1.8, 0, 0, TAU);
    ctx.fill();
    // Wingtip lights
    ctx.fillStyle = '#ff5d73';
    ctx.beginPath();
    ctx.arc(-13, 16, 1.8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#7dff5e';
    ctx.beginPath();
    ctx.arc(-13, -16, 1.8, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawPlayer(ctx, game, time) {
    const p = game.player;
    // Engine trail
    for (let i = 0; i < p.trail.length; i++) {
      const t = p.trail[i];
      ctx.globalAlpha = (i / p.trail.length) * 0.35;
      ctx.fillStyle = COLORS.ship;
      ctx.beginPath();
      ctx.arc(t.x, t.y, p.r * 0.45 * (i / p.trail.length), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.save();
    if (p.invuln > 0 && Math.floor(time * 14) % 2 === 0) ctx.globalAlpha = 0.35;
    this.drawShipIcon(ctx, p.x, p.y, 1, p.angle, time, Math.hypot(p.vx, p.vy));
    ctx.restore();
    // Overdrive aura
    if (p.overdriveT > 0) {
      ctx.strokeStyle = `rgba(255,157,46,${0.5 + 0.3 * Math.sin(time * 8)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 9, 0, TAU);
      ctx.stroke();
    }
    // Shield ring
    if (p.shield > 0) {
      ctx.strokeStyle = `rgba(77,166,255,${0.5 + 0.3 * Math.sin(time * 6)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 12, 0, TAU);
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
    for (const pt of game.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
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
    // Top bar backdrop
    ctx.fillStyle = 'rgba(5,8,26,0.55)';
    ctx.fillRect(0, 0, VIEW.w, 64);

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

    // LIVES — top-right, mini ship icons + BEST score
    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(12);
    ctx.fillText('LIVES', VIEW.w - 22, 22);
    for (let i = 0; i < MAX_LIVES; i++) {
      const x = VIEW.w - 34 - i * 30;
      const y = 42;
      ctx.save();
      ctx.globalAlpha = i < game.lives ? 1 : 0.18;
      this.drawShipIcon(ctx, x, y, 0.55, -Math.PI / 2, time, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(12);
    ctx.fillText(`BEST  ${Math.max(game.best, Math.floor(game.score)).toLocaleString('en-US')}`, VIEW.w - 22, 60);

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

    // Iter-5: owned upgrades — small pills under the lives row, so every
    // run's build reads at a glance. Only when something is owned.
    const owned = SHOP_ITEMS.filter((it) => (game.upg[it.id] || 0) > 0);
    if (owned.length > 0) {
      ctx.textAlign = 'right';
      ctx.font = FH(12);
      const text = owned.map((it) => `${it.name} ${'I'.repeat(game.upg[it.id])}`).join('  ·  ');
      const w = ctx.measureText(text).width + 24;
      ctx.fillStyle = 'rgba(255,215,106,0.14)';
      ctx.beginPath();
      ctx.roundRect(VIEW.w - 22 - w, 100, w, 24, 8);
      ctx.fill();
      ctx.fillStyle = COLORS.gold;
      ctx.fillText(text, VIEW.w - 34, 117);
    }

    // Counters row — shard + kill chips under the top bar
    ctx.textAlign = 'left';
    ctx.font = FH(14);
    const shardChip = `◆  ${game.collected} SHARDS`;
    const killChip = `✕  ${game.kills} KILLS`;
    ctx.fillStyle = 'rgba(255,196,77,0.16)';
    ctx.beginPath();
    ctx.roundRect(22, 76, 150, 26, 8);
    ctx.fill();
    ctx.fillStyle = COLORS.shard;
    ctx.fillText(shardChip, 34, 94);
    ctx.fillStyle = 'rgba(255,79,216,0.16)';
    ctx.beginPath();
    ctx.roundRect(182, 76, 130, 26, 8);
    ctx.fill();
    ctx.fillStyle = COLORS.chaser;
    ctx.fillText(killChip, 194, 94);
    // Wave timer chip — how long this wave has been running.
    const wmm = Math.floor((game.waveTime || 0) / 60);
    const wss = Math.floor((game.waveTime || 0) % 60).toString().padStart(2, '0');
    ctx.fillStyle = 'rgba(141,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(322, 76, 120, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#8affff';
    ctx.fillText(`TIME ${wmm}:${wss}`, 334, 94);
    // Iter-5: mutation chip — the wave's twist, visible all wave long.
    let chipX = 452;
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

    // MAW boss bar — full-width, unmissable, when a boss is alive
    const maw = game.enemies.find((e) => e.type === 'maw');
    if (maw) {
      const bw = 520;
      const bx = VIEW.w / 2 - bw / 2;
      const by = 112;
      ctx.textAlign = 'center';
      ctx.fillStyle = COLORS.maw;
      ctx.font = FD(14);
      ctx.fillText('⚠  THE MAW — VOID TYRANT  ⚠', VIEW.w / 2, by + 13);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(bx, by + 20, bw, 10);
      ctx.fillStyle = COLORS.maw;
      ctx.fillRect(bx, by + 20, bw * (maw.hp / maw.maxHp), 10);
      ctx.fillStyle = COLORS.text;
      ctx.font = FH(12);
      ctx.fillText(`${maw.hp} / ${maw.maxHp} HP`, VIEW.w / 2, by + 44);
    }

    // Dash cooldown — bottom-left
    const dashReady = p.dashCd <= 0;
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(12);
    ctx.fillText('DASH  [SHIFT]', 22, VIEW.h - 34);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(22, VIEW.h - 28, 120, 7);
    ctx.fillStyle = dashReady ? COLORS.powerSpread : COLORS.ship;
    ctx.fillRect(22, VIEW.h - 28, 120 * (dashReady ? 1 : 1 - p.dashCd / game.dashCooldown()), 7);
    if (dashReady) {
      ctx.fillStyle = COLORS.powerSpread;
      ctx.font = FH(12);
      ctx.fillText('READY', 150, VIEW.h - 21);
    }

    // Active power-ups — bottom-right
    let py = VIEW.h - 24;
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
    }

    // Slow-time vignette
    if (p.slowT > 0) {
      ctx.strokeStyle = 'rgba(138,255,255,0.35)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, VIEW.w - 6, VIEW.h - 6);
    }
  }

  // --- Iter-5: the SUPPLY DEPOT -------------------------------------------
  // A shopfront, not another centered text screen: a row of five upgrade
  // cards, a big shard bank, and a CONTINUE strip that previews the next
  // wave's mutation. Gold on deep navy — nothing like title/pause/over.
  drawShop(ctx, game, time) {
    void time;
    ctx.fillStyle = 'rgba(4,7,22,0.82)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    // Iter-6: hide the HUD top bar (score/wave/lives) while the depot is
    // open — the depot title used to sit on top of the score digits. The
    // field below stays visible through the dim overlay; the shop shows its
    // own bank + wave line, so nothing is lost.
    ctx.fillStyle = 'rgba(4,7,22,1)';
    ctx.fillRect(0, 0, VIEW.w, 64);
    // Top strip: gold rule + header.
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(0, 0, VIEW.w, 4);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = FD(40);
    ctx.shadowColor = COLORS.gold;
    ctx.shadowBlur = 18;
    ctx.fillText('◆ SUPPLY DEPOT ◆', VIEW.w / 2, 78);
    ctx.shadowBlur = 0;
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
    // Upgrade cards.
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
      ctx.fillStyle = sel ? 'rgba(255,215,106,0.16)' : 'rgba(10,16,48,0.92)';
      ctx.beginPath();
      ctx.roundRect(x, y, L.cardW, L.cardH, 12);
      ctx.fill();
      ctx.lineWidth = sel ? 3 : 1.5;
      ctx.strokeStyle = sel ? COLORS.gold : 'rgba(255,255,255,0.16)';
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = it.color;
      ctx.font = FD(44);
      ctx.fillText(it.icon, x + L.cardW / 2, y + 64);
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
    }
    // CONTINUE strip — selection row 5. Previews the next mutation.
    const bx = VIEW.w / 2 - L.btnW / 2;
    const by = L.btnY;
    const selC = game.shopSel === 5;
    ctx.fillStyle = selC ? 'rgba(255,215,106,0.22)' : 'rgba(10,16,48,0.92)';
    ctx.beginPath();
    ctx.roundRect(bx, by, L.btnW, L.btnH, 12);
    ctx.fill();
    ctx.lineWidth = selC ? 3 : 1.5;
    ctx.strokeStyle = selC ? COLORS.gold : 'rgba(255,255,255,0.16)';
    ctx.stroke();
    ctx.fillStyle = COLORS.text;
    ctx.font = FD(18);
    ctx.textAlign = 'center';
    ctx.fillText(`CONTINUE → WAVE ${game.wave + 1}`, VIEW.w / 2, by + 34);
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
    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(14);
    ctx.textAlign = 'center';
    ctx.fillText('W / S SELECT · ENTER BUY / CONTINUE · 1–5 BUY DIRECT · C CONTINUE · CLICK A CARD', VIEW.w / 2, 606);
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
    ctx.textAlign = 'center';
    const bob = Math.sin(time * 1.6) * 8;
    // Hero ship above the title — the MOTE, large.
    this.drawShipIcon(ctx, VIEW.w / 2, 118 + bob, 2.6, -Math.PI / 2, time, 200);
    ctx.fillStyle = COLORS.ship;
    ctx.font = FD(76);
    ctx.shadowColor = COLORS.ship;
    ctx.shadowBlur = 30;
    ctx.fillText('VOID HARVEST', VIEW.w / 2, 252 + bob);
    ctx.shadowBlur = 0;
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
    ctx.fillText('MOVE  WASD / ARROWS      AIM  MOUSE      FIRE  HOLD SPACE / CLICK', VIEW.w / 2, 412);
    ctx.fillText('DASH  SHIFT / RIGHT-CLICK      PAUSE  P      MUTE  M', VIEW.w / 2, 442);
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
    ctx.fillStyle = COLORS.danger;
    ctx.font = FD(72);
    ctx.shadowColor = COLORS.danger;
    ctx.shadowBlur = 28;
    ctx.fillText('GAME OVER', VIEW.w / 2, 190);
    ctx.shadowBlur = 0;

    ctx.fillStyle = COLORS.dim;
    ctx.font = FH(15);
    ctx.fillText('FINAL SCORE', VIEW.w / 2, 246);
    ctx.fillStyle = COLORS.gold;
    ctx.font = FD(64);
    ctx.fillText(Math.floor(game.score).toLocaleString('en-US'), VIEW.w / 2, 316);

    if (game.score >= game.best && game.score > 0) {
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
    ctx.font = FH(17);
    let y = 390;
    for (const [label, val] of stats) {
      ctx.fillStyle = COLORS.dim;
      ctx.textAlign = 'right';
      ctx.fillText(label, VIEW.w / 2 - 14, y);
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'left';
      ctx.fillText(val, VIEW.w / 2 + 14, y);
      y += 26;
    }

    const blink = Math.floor(time * 2) % 2 === 0;
    if (blink) {
      ctx.fillStyle = COLORS.gold;
      ctx.textAlign = 'center';
      ctx.font = FD(22);
      ctx.fillText('— PRESS R FOR INSTANT RESTART —', VIEW.w / 2, 656);
    }
    void time;
  }

  // Iter-5: pause is a run-report card — wave, score, bank, build, mutation
  // — a different screen from title/shop/over, not the same template.
  drawPaused(ctx, game) {
    ctx.fillStyle = 'rgba(5,8,26,0.72)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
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
  }
}

// Magnet ring radius was a render-time constant; Iter-5 reads it from
// game.magnetRadius() (MAGNET COIL upgrade) instead.
