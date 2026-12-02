// VOID HARVEST — boot + frame loop. One job: start the game and keep it ticking.
// Normal play: title screen, rAF loop with a fixed-step accumulator.
// ?shot=cover|action|power|over: stage a deterministic moment, render it once,
// freeze, and announce readiness in the document title for the screenshot run.
import { Game } from './game.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const game = new Game(canvas);
window.__game = game; // debug handle: lets a play-test read state/score/wave

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

window.addEventListener('error', (e) => {
  document.title = `ERR: ${e.message}`;
});

if (shot) {
  game.shotMode = true;
  // Canvas text uses the bundled fonts — wait until they are actually
  // loaded, otherwise the staged frame renders in fallback sans.
  const boot = async () => {
    try {
      await Promise.all([
        document.fonts.load('900 76px Orbitron'),
        document.fonts.load('700 16px Rajdhani'),
      ]);
      await document.fonts.ready;
    } catch { /* fallback fonts still render */ }
    try {
      setupShot(game, shot);
    } catch (err) {
      document.title = `ERR: ${err.message}`;
    }
  };
  boot();
} else {
  // Attract mode: a few shards drift behind the title screen.
  for (let i = 0; i < 10; i++) {
    game.shards.push({
      kind: 'shard', sub: 'star',
      x: 60 + Math.random() * 1160, y: Math.random() * 700,
      vx: 0, vy: 50, r: 9, value: 50,
      rot: 0, vr: 1, pulse: 0, color: '#ffc44d',
    });
  }
  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= STEP) {
      game.handleKeys();
      if (game.state !== 'paused') game.update(STEP);
      game.input.endFrame();
      acc -= STEP;
    }
    if (game.state !== 'paused') game.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
