// VOID HARVEST — everything the eye sees. One job: draw the game.
// Canvas 2D, no images, no fonts from the network (system bold fonts only).
// HUD rule, always: score across the top, wave top-left, lives top-right.
import { COLORS, MAX_LIVES, VIEW } from './config.js';
import { POWERUP_COLOR } from './entities.js';

const TAU = Math.PI * 2;

export class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    // Fixed starfield, built once so the background never flickers between runs.
    this.stars = [];
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 150; i++) {
      this.stars.push({
        x: rnd() * VIEW.w,
        y: rnd() * VIEW.h,
        r: 0.6 + rnd() * 1.7,
        tw: rnd() * TAU,
        layer: rnd() < 0.5 ? 1 : 2,
      });
    }
    this.nebulae = [
      { x: 220, y: 150, r: 260, c: COLORS.nebulaA },
      { x: 1080, y: 540, r: 300, c: COLORS.nebulaB },
      { x: 900, y: 110, r: 180, c: COLORS.nebulaA },
    ];
  }

  draw(game, time) {
    const ctx = this.ctx;
    ctx.save();
    if (game.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    }
    this.drawBackground(ctx, time);
    this.drawShards(ctx, game);
    this.drawPowerups(ctx, game, time);
    this.drawEnemies(ctx, game);
    this.drawOrbs(ctx, game);
    this.drawBullets(ctx, game);
    if (game.player.alive && game.state !== 'over') this.drawPlayer(ctx, game, time);
    this.drawParticles(ctx, game);
    this.drawFloaters(ctx, game);
    ctx.restore();
    if (game.state === 'title') this.drawTitle(ctx, game, time);
    else if (game.state === 'over') this.drawGameOver(ctx, game, time);
    else this.drawHud(ctx, game, time);
    if (game.state === 'paused') this.drawPaused(ctx);
  }

  // --- backdrop -----------------------------------------------------------
  drawBackground(ctx, time) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
    g.addColorStop(0, COLORS.bg1);
    g.addColorStop(1, COLORS.bg0);
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, VIEW.w + 40, VIEW.h + 40);

    for (const n of this.nebulae) {
      const rg = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
      rg.addColorStop(0, n.c + '55');
      rg.addColorStop(1, n.c + '00');
      ctx.fillStyle = rg;
      ctx.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
    }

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

    for (const s of this.stars) {
      const a = 0.35 + 0.45 * Math.abs(Math.sin(time * 0.7 + s.tw));
      ctx.globalAlpha = a * (s.layer === 1 ? 0.7 : 1);
      ctx.fillStyle = '#cfe8ff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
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
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const glyph = { spread: 'S', shield: 'H', magnet: 'M', slow: 'T', life: '+' }[p.sub];
      ctx.fillText(glyph, 0, 1);
      ctx.restore();
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = p.color;
      ctx.fillText(p.label, p.x, p.y + 30);
    }
  }

  drawEnemies(ctx, game) {
    for (const e of game.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.flash > 0) {
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = '#ffffff';
      }
      if (e.type === 'drifter' || e.type === 'maw') {
        ctx.rotate(e.rot);
        const col = e.type === 'maw' ? COLORS.maw : COLORS.drifter;
        ctx.fillStyle = e.flash > 0 ? '#ffffff' : col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        const n = e.verts || 8;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          const rr = e.r * (0.78 + 0.22 * Math.sin(e.seed * 40 + i * 2.7));
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(8,10,34,0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.45, 0, TAU);
        ctx.fill();
        if (e.type === 'maw') {
          ctx.fillStyle = '#ffd76a';
          ctx.beginPath();
          ctx.arc(-e.r * 0.3, -e.r * 0.2, 5, 0, TAU);
          ctx.arc(e.r * 0.3, -e.r * 0.2, 5, 0, TAU);
          ctx.fill();
        }
      } else if (e.type === 'chaser') {
        const a = Math.atan2(game.player.y - e.y, game.player.x - e.x);
        ctx.rotate(a);
        ctx.fillStyle = e.flash > 0 ? '#ffffff' : COLORS.chaser;
        ctx.shadowColor = COLORS.chaser;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(e.r + 4, 0);
        ctx.lineTo(-e.r, e.r * 0.85);
        ctx.lineTo(-e.r * 0.4, 0);
        ctx.lineTo(-e.r, -e.r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(e.r * 0.25, 0, 3.5, 0, TAU);
        ctx.fill();
      } else if (e.type === 'spitter') {
        ctx.rotate(e.rot);
        ctx.fillStyle = e.flash > 0 ? '#ffffff' : COLORS.spitter;
        ctx.shadowColor = COLORS.spitter;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          const rr = i % 2 === 0 ? e.r : e.r * 0.62;
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#2a0a44';
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.42, 0, TAU);
        ctx.fill();
        ctx.fillStyle = COLORS.orb;
        ctx.beginPath();
        ctx.arc(0, 0, e.r * 0.2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      // MAW health bar stays axis-aligned (drawn outside the rock's rotation).
      if (e.type === 'maw') {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(e.x - e.r, e.y - e.r - 16, e.r * 2, 5);
        ctx.fillStyle = COLORS.maw;
        ctx.fillRect(e.x - e.r, e.y - e.r - 16, e.r * 2 * (e.hp / e.maxHp), 5);
      }
    }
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
    ctx.fillStyle = COLORS.bullet;
    ctx.shadowColor = COLORS.bullet;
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
    ctx.translate(p.x, p.y);
    // Blink while invulnerable after a hit
    if (p.invuln > 0 && Math.floor(time * 14) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.rotate(p.angle);
    // Flame
    const flame = 10 + Math.sin(time * 40) * 4 + Math.hypot(p.vx, p.vy) * 0.02;
    ctx.fillStyle = '#ffb13d';
    ctx.shadowColor = '#ff7a3d';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(-p.r * 0.7, 6);
    ctx.lineTo(-p.r * 0.7 - flame, 0);
    ctx.lineTo(-p.r * 0.7, -6);
    ctx.closePath();
    ctx.fill();
    // Hull
    ctx.fillStyle = COLORS.ship;
    ctx.shadowColor = COLORS.ship;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(p.r + 6, 0);
    ctx.lineTo(-p.r * 0.8, p.r * 0.8);
    ctx.lineTo(-p.r * 0.35, 0);
    ctx.lineTo(-p.r * 0.8, -p.r * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.shipCore;
    ctx.beginPath();
    ctx.arc(p.r * 0.15, 0, 4.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Shield ring
    if (p.shield > 0) {
      ctx.strokeStyle = `rgba(77,166,255,${0.5 + 0.3 * Math.sin(time * 6)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 12, 0, TAU);
      ctx.stroke();
    }
    // Magnet ring
    if (p.magnetT > 0) {
      ctx.strokeStyle = 'rgba(255,225,77,0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_MAGNET_R, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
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
      ctx.font = `bold ${f.size}px system-ui, sans-serif`;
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

    // WAVE — top-left
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COLORS.dim;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('WAVE', 22, 26);
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(String(game.wave).padStart(2, '0'), 22, 56);
    // Wave progress: enemies left to clear
    const left = game.enemies.length + game.spawnQueue.length;
    const total = Math.max(1, game.waveTotal);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(78, 40, 120, 8);
    ctx.fillStyle = COLORS.ship;
    ctx.fillRect(78, 40, 120 * (1 - left / total), 8);
    ctx.fillStyle = COLORS.dim;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(left > 0 ? `${left} HOSTILE${left === 1 ? '' : 'S'} LEFT` : 'WAVE CLEAR', 78, 62);

    // SCORE — top-center
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.dim;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('S C O R E', VIEW.w / 2, 24);
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(String(Math.floor(game.displayScore)).padStart(6, '0'), VIEW.w / 2, 56);
    // Combo under the score
    if (game.combo > 1) {
      const cw = 150;
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(VIEW.w / 2 - cw / 2, 66, cw, 5);
      ctx.fillStyle = game.combo >= 5 ? COLORS.ember : COLORS.shard;
      ctx.fillRect(VIEW.w / 2 - cw / 2, 66, cw * (game.comboT / 2.5), 5);
      ctx.fillStyle = game.combo >= 5 ? COLORS.ember : COLORS.shard;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(`COMBO x${game.combo}`, VIEW.w / 2, 88);
    }

    // LIVES — top-right, ship icons
    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.dim;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('LIVES', VIEW.w - 22, 26);
    for (let i = 0; i < MAX_LIVES; i++) {
      const x = VIEW.w - 34 - i * 30;
      const y = 46;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-Math.PI / 2);
      ctx.globalAlpha = i < game.lives ? 1 : 0.18;
      ctx.fillStyle = COLORS.ship;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-9, 8);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-9, -8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Dash cooldown — bottom-left
    const dashReady = p.dashCd <= 0;
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.dim;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('DASH  [SHIFT]', 22, VIEW.h - 34);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(22, VIEW.h - 28, 120, 7);
    ctx.fillStyle = dashReady ? COLORS.powerSpread : COLORS.ship;
    ctx.fillRect(22, VIEW.h - 28, 120 * (dashReady ? 1 : 1 - p.dashCd / 1.5), 7);
    if (dashReady) {
      ctx.fillStyle = COLORS.powerSpread;
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText('READY', 150, VIEW.h - 21);
    }

    // Active power-ups — bottom-right
    let py = VIEW.h - 24;
    ctx.textAlign = 'right';
    ctx.font = 'bold 13px system-ui, sans-serif';
    const act = [];
    if (p.spreadT > 0) act.push(['TRIPLE SHOT', p.spreadT, COLORS.powerSpread]);
    if (p.shield > 0) act.push(['SHIELD', p.shield, COLORS.powerShield]);
    if (p.magnetT > 0) act.push(['MAGNET', p.magnetT, COLORS.powerMagnet]);
    if (p.slowT > 0) act.push(['SLOW TIME', p.slowT, COLORS.powerSlow]);
    for (const [label, t, col] of act) {
      ctx.fillStyle = col;
      ctx.fillText(`${label}  ${t.toFixed(0)}s`, VIEW.w - 22, py);
      py -= 20;
    }

    // Wave banner
    if (game.bannerT > 0) {
      const a = Math.min(1, game.bannerT * 2);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.fillStyle = COLORS.text;
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.fillText(`WAVE ${game.wave}`, VIEW.w / 2, 190);
      ctx.fillStyle = COLORS.gold;
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(game.bannerText, VIEW.w / 2, 224);
      ctx.globalAlpha = 1;
    }

    // Slow-time vignette
    if (p.slowT > 0) {
      ctx.strokeStyle = 'rgba(138,255,255,0.35)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, VIEW.w - 6, VIEW.h - 6);
    }
  }

  // --- screens ------------------------------------------------------------
  drawTitle(ctx, game, time) {
    ctx.fillStyle = 'rgba(5,8,26,0.72)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.textAlign = 'center';
    const bob = Math.sin(time * 1.6) * 8;
    ctx.fillStyle = COLORS.ship;
    ctx.font = 'bold 76px system-ui, sans-serif';
    ctx.shadowColor = COLORS.ship;
    ctx.shadowBlur = 30;
    ctx.fillText('VOID HARVEST', VIEW.w / 2, 210 + bob);
    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('HARVEST THE STARS. DODGE THE VOID.', VIEW.w / 2, 252 + bob);

    // Mini legend row
    const items = [
      ['◆', COLORS.shard, 'SHARDS +50'],
      ['◆', COLORS.ember, 'EMBERS +150'],
      ['⬢', COLORS.spitter, 'SPITTERS SHOOT'],
      ['✚', COLORS.powerSpread, 'POWER-UPS DROP'],
    ];
    ctx.font = 'bold 16px system-ui, sans-serif';
    let x = VIEW.w / 2 - 330;
    for (const [glyph, col, label] of items) {
      ctx.fillStyle = col;
      ctx.fillText(glyph, x, 310);
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'left';
      ctx.fillText(label, x + 22, 310);
      ctx.textAlign = 'center';
      x += 175;
    }

    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('MOVE  WASD / ARROWS      AIM  MOUSE      FIRE  HOLD SPACE / CLICK', VIEW.w / 2, 380);
    ctx.fillText('DASH  SHIFT / RIGHT-CLICK      PAUSE  P      MUTE  M', VIEW.w / 2, 412);
    ctx.fillStyle = COLORS.dim;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('Chain shards fast to build your combo — grab shards near enemies for a BRAVE bonus.', VIEW.w / 2, 452);
    ctx.fillText('Dash through danger. A wave is clear when every hostile is gone.', VIEW.w / 2, 476);

    const blink = Math.floor(time * 2) % 2 === 0;
    if (blink) {
      ctx.fillStyle = COLORS.gold;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.fillText('— PRESS ENTER TO LAUNCH —', VIEW.w / 2, 540);
    }
    if (game.best > 0) {
      ctx.fillStyle = COLORS.dim;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(`BEST  ${game.best.toLocaleString('en-US')}`, VIEW.w / 2, 580);
    }
  }

  drawGameOver(ctx, game, time) {
    ctx.fillStyle = 'rgba(10,4,18,0.78)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.danger;
    ctx.font = 'bold 72px system-ui, sans-serif';
    ctx.shadowColor = COLORS.danger;
    ctx.shadowBlur = 28;
    ctx.fillText('GAME OVER', VIEW.w / 2, 190);
    ctx.shadowBlur = 0;

    ctx.fillStyle = COLORS.dim;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('FINAL SCORE', VIEW.w / 2, 246);
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(Math.floor(game.score).toLocaleString('en-US'), VIEW.w / 2, 316);

    if (game.score >= game.best && game.score > 0) {
      ctx.fillStyle = COLORS.powerSpread;
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('★ NEW BEST ★', VIEW.w / 2, 352);
    }

    // Stats grid
    const stats = [
      ['WAVE REACHED', String(game.wave)],
      ['SHARDS HARVESTED', String(game.collected)],
      ['ENEMIES DOWN', String(game.kills)],
      ['BEST COMBO', `x${game.maxCombo}`],
      ['BRAVE BONUSES', String(game.brave)],
    ];
    ctx.font = 'bold 17px system-ui, sans-serif';
    let y = 410;
    for (const [label, val] of stats) {
      ctx.fillStyle = COLORS.dim;
      ctx.textAlign = 'right';
      ctx.fillText(label, VIEW.w / 2 - 14, y);
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'left';
      ctx.fillText(val, VIEW.w / 2 + 14, y);
      y += 30;
    }

    const blink = Math.floor(time * 2) % 2 === 0;
    if (blink) {
      ctx.fillStyle = COLORS.gold;
      ctx.textAlign = 'center';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText('— PRESS R FOR INSTANT RESTART —', VIEW.w / 2, 600);
    }
    void time;
  }

  drawPaused(ctx) {
    ctx.fillStyle = 'rgba(5,8,26,0.6)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 48px system-ui, sans-serif';
    ctx.fillText('PAUSED', VIEW.w / 2, VIEW.h / 2);
    ctx.fillStyle = COLORS.dim;
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('Press P to resume', VIEW.w / 2, VIEW.h / 2 + 40);
  }
}

// Magnet ring radius is a render-time constant (matches PLAYER.magnetR).
const PLAYER_MAGNET_R = 190;
