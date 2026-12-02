// VOID HARVEST — keyboard + mouse state. One job: read the player's hands.
// Movement: WASD or arrows. Aim: mouse. Fire: hold Space or mouse button.
// Dash: Shift or right-click. P pause, M mute, R restart, Enter start.
// Mouse maps to LOGICAL 1280x720 space — the canvas backing store is 2x
// (HD supersampling), so canvas.width must never be the mapping target.
import { VIEW } from './config.js';
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 640, y: 300, down: false, rightDown: false };
    this.pressed = new Set(); // edge-triggered keys, consumed by the game each frame
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      const k = e.key.toLowerCase();
      if (!e.repeat) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
      this.mouse.rightDown = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * VIEW.w;
      this.mouse.y = ((e.clientY - r.top) / r.height) * VIEW.h;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 2) this.mouse.rightDown = true;
      else this.mouse.down = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.mouse.rightDown = false;
      else this.mouse.down = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  // True once on the frame the key went down; the game clears the set after use.
  wasPressed(name) {
    return this.pressed.has(name);
  }

  endFrame() {
    this.pressed.clear();
  }

  moveVector() {
    let x = 0;
    let y = 0;
    if (this.down('a', 'arrowleft')) x -= 1;
    if (this.down('d', 'arrowright')) x += 1;
    if (this.down('w', 'arrowup')) y -= 1;
    if (this.down('s', 'arrowdown')) y += 1;
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    return { x, y };
  }

  // Pillar 3: Space is the tractor beam now, NOT fire — mouse is fire
  // only. wasPressed(' ') still works for title/shop (separate path).
  get firing() {
    return this.mouse.down;
  }

  get dashing() {
    return this.down('shift') || this.mouse.rightDown;
  }

  // Pillar 4 Part 3: the bomb (E or X, edge-press). wasPressed() is
  // edge-triggered (cleared by endFrame), so holding E/X does nothing —
  // one press, one bomb. No conflict with Space (beam) or Shift (dash),
  // and neither key is used anywhere else. A getter, like firing/dashing
  // — so the game reads it as input.bombPressed, no parens.
  get bombPressed() {
    return this.wasPressed('e') || this.wasPressed('x');
  }
}
