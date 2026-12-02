// VOID HARVEST — the wave director. One job: decide what each wave throws.
// Escalation is readable: more drifters, hunters from wave 2, spitters from
// wave 3, a big MAW every 5th wave. Shard rain keeps the harvest loop fed.
import { WAVE_NAMES, waveObjective } from './config.js';

export function waveName(n) {
  return WAVE_NAMES[(n - 1) % WAVE_NAMES.length];
}

// How many of each enemy a wave fields, and how fast the spawner drips them in.
export function wavePlan(n) {
  const drifters = 4 + n * 2;
  const chasers = n >= 2 ? Math.floor(n / 2) + 1 : 0;
  const spitters = n >= 3 ? Math.floor((n - 1) / 2) : 0;
  const weavers = n >= 2 ? Math.floor(n / 2) + 1 : 0;
  const maw = n % 5 === 0 ? 1 : 0;
  return {
    n,
    name: waveName(n),
    objective: waveObjective(n),
    drifters,
    chasers,
    spitters,
    weavers,
    maw,
    total: drifters + chasers + spitters + weavers + maw,
    spawnInterval: Math.max(0.45, 1.15 - n * 0.07),
    shardInterval: Math.max(0.5, 1.05 - n * 0.03),
    speedScale: 1 + (n - 1) * 0.06,
    emberChance: Math.min(0.22, 0.06 + n * 0.015),
  };
}

// Build the spawn queue for a wave: a shuffled deck of enemy types, MAW last.
export function buildQueue(plan, rng) {
  const q = [];
  for (let i = 0; i < plan.drifters; i++) q.push('drifter');
  for (let i = 0; i < plan.chasers; i++) q.push('chaser');
  for (let i = 0; i < plan.spitters; i++) q.push('spitter');
  for (let i = 0; i < plan.weavers; i++) q.push('weaver');
  // Fisher-Yates with the wave's own RNG.
  for (let i = q.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [q[i], q[j]] = [q[j], q[i]];
  }
  for (let i = 0; i < plan.maw; i++) q.push('maw');
  return q;
}
