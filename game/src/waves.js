// VOID HARVEST — the wave director. One job: decide what each wave throws.
// Escalation is readable: more drifters, hunters from wave 2, spitters from
// wave 3, a big MAW every 5th wave. Shard rain keeps the harvest loop fed.
import { WAVE_NAMES, waveObjective } from './config.js';

export function waveName(n) {
  return WAVE_NAMES[(n - 1) % WAVE_NAMES.length];
}

// How many of each enemy a wave fields, and how fast the spawner drips them in.
// Iter-3: the skies are CROWDED — wave 1 alone fields 11 drifters, spawns drip
// 2-3x faster, and the first six arrive as one opening squad (see buildQueue).
export function wavePlan(n) {
  const drifters = 8 + n * 3;
  const chasers = n >= 2 ? Math.floor(n / 2) + 2 : 0;
  const spitters = n >= 3 ? Math.floor((n - 1) / 2) + 1 : 0;
  const weavers = n >= 2 ? Math.floor(n / 2) + 2 : 0;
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
    spawnInterval: Math.max(0.28, 0.55 - n * 0.05),
    shardInterval: Math.max(0.35, 0.7 - n * 0.03),
    speedScale: 1 + (n - 1) * 0.06,
    emberChance: Math.min(0.22, 0.06 + n * 0.015),
  };
}

// Build the spawn queue for a wave: a shuffled deck of enemy types, MAW last.
// Opening squad: up to six drifters lead the wave, so it opens crowded instead
// of trickling in one by one.
export function buildQueue(plan, rng) {
  const deck = [];
  for (let i = 0; i < plan.drifters; i++) deck.push('drifter');
  for (let i = 0; i < plan.chasers; i++) deck.push('chaser');
  for (let i = 0; i < plan.spitters; i++) deck.push('spitter');
  for (let i = 0; i < plan.weavers; i++) deck.push('weaver');
  // Fisher-Yates with the wave's own RNG.
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const openers = [];
  for (let i = deck.length - 1; i >= 0 && openers.length < 6; i--) {
    if (deck[i] === 'drifter') openers.push(deck.splice(i, 1)[0]);
  }
  const q = [...openers, ...deck];
  for (let i = 0; i < plan.maw; i++) q.push('maw');
  return q;
}
