// VOID HARVEST — all sound is synthesized with WebAudio. One job: bleeps.
// No audio files, no network. Safe to call before any user gesture: the
// context is created lazily and every call is guarded.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.16;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  // A short oscillator blip with a pitch slide and an exponential decay.
  blip(freq0, freq1, dur, type = 'square', vol = 1) {
    if (!this.ctx || this.muted || !this.master) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq0), t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {
      // Audio is decoration; never let it break the game.
    }
  }

  shoot() { this.blip(720, 240, 0.07, 'square', 0.5); }
  collect(combo) {
    const base = 520 + Math.min(combo, 8) * 60;
    this.blip(base, base * 1.6, 0.09, 'sine', 0.8);
  }
  brave() { this.blip(880, 1760, 0.12, 'triangle', 0.9); }
  explosion() {
    this.blip(180, 40, 0.28, 'sawtooth', 1);
    this.blip(90, 30, 0.32, 'triangle', 0.8);
  }
  hit() { this.blip(320, 90, 0.22, 'sawtooth', 1); }
  dash() { this.blip(300, 900, 0.12, 'sine', 0.6); }
  powerup() {
    this.blip(440, 660, 0.08, 'sine', 0.8);
    setTimeout(() => this.blip(660, 990, 0.1, 'sine', 0.8), 70);
  }
  waveHorn() {
    this.blip(196, 196, 0.18, 'triangle', 0.9);
    setTimeout(() => this.blip(294, 294, 0.22, 'triangle', 0.9), 140);
  }
  gameOver() {
    [392, 311, 233, 175].forEach((f, i) =>
      setTimeout(() => this.blip(f, f * 0.94, 0.22, 'triangle', 0.9), i * 170),
    );
  }
  waveClear() {
    [523, 659, 784].forEach((f, i) =>
      setTimeout(() => this.blip(f, f, 0.12, 'sine', 0.8), i * 90),
    );
  }

  // Pillar 4 Part 3: weapon evolution — a rising pitch-up arpeggio.
  // Distinct from powerup() (two notes) and waveClear() (three major
  // notes): five notes climbing, the last one the highest. The bomb
  // itself reuses the existing explosion() — no new method needed there.
  evolve() {
    [523, 659, 784, 1047, 1319].forEach((f, i) =>
      setTimeout(() => this.blip(f, f * 1.02, 0.16, 'triangle', 0.9), i * 90),
    );
  }
}
