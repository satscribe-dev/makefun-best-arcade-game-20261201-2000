// VOID HARVEST — the wave director. One job: decide what each wave throws.
// Escalation is readable: more drifters, hunters from wave 2, spitters from
// wave 3, a big MAW every 5th wave. Shard rain keeps the harvest loop fed.
import { MUTATIONS, WAVE_NAMES, waveObjective } from './config.js';

export function waveName(n) {
  return WAVE_NAMES[(n - 1) % WAVE_NAMES.length];
}

// Iter-5: wave 1 is always clean; every wave from wave 2 rolls ONE mutation.
// The roll happens in the shop (so the shop can preview the next wave).
export function rollMutation(n, rng) {
  if (n < 2) return null;
  const pool = Object.values(MUTATIONS);
  return pool[Math.floor(rng() * pool.length)];
}

// How many of each enemy a wave fields, and how fast the spawner drips them in.
// Iter-3: the skies are CROWDED — wave 1 alone fields 11 drifters, spawns drip
// 2-3x faster, and the first six arrive as one opening squad (see buildQueue).
// Iter-5: the mutation's multipliers apply for real — counts, speed, shard
// rain, ember chance and kill-drop volume all change, never just a label.
export function wavePlan(n, mutation = null) {
  const m = mutation || null;
  const countMul = m ? m.countMul : 1;
  const speedMul = m ? m.speedMul : 1;
  const shardMul = m ? m.shardMul : 1;
  const drifters = Math.round((8 + n * 3) * countMul);
  const chasers = n >= 2 ? Math.round((Math.floor(n / 2) + 2) * countMul) : 0;
  const spitters = n >= 3 ? Math.round((Math.floor((n - 1) / 2) + 1) * countMul) : 0;
  const weavers = n >= 2 ? Math.round((Math.floor(n / 2) + 2) * countMul) : 0;
  // Pillar 4 Part 2: the new types join late, so waves 1-2 stay clean
  // (the economy and the onboarding are unchanged). Bombers from wave 3,
  // splitters and snipers from wave 4. Snipers are rarer — one is a
  // zoning threat, three would be a firing squad.
  const bombers = n >= 3 ? Math.round((Math.floor((n - 1) / 2) + 1) * countMul) : 0;
  const splitters = n >= 4 ? Math.round((Math.floor((n - 2) / 2) + 1) * countMul) : 0;
  const snipers = n >= 4 ? Math.round((Math.floor((n - 2) / 3) + 1) * countMul) : 0;
  const maw = n % 5 === 0 ? 1 : 0;
  return {
    n,
    name: waveName(n),
    objective: waveObjective(n),
    mutation: m,
    hpMul: m ? m.hpMul : 1,
    speedMul,
    dropMul: m ? m.dropMul : 1,
    drifters,
    chasers,
    spitters,
    weavers,
    bombers,
    splitters,
    snipers,
    maw,
    total: drifters + chasers + spitters + weavers + bombers + splitters + snipers + maw,
    spawnInterval: Math.max(0.28, 0.55 - n * 0.05),
    // RETUNE (final integration): rain was 0.7 - n*0.03 — wave 1's whole
    // shard supply (rain + kill drops) was ~15, below the 20 the cheapest
    // shop upgrade costs. 0.5 base = ~40% more rain across all waves.
    shardInterval: Math.max(0.35, 0.5 - n * 0.03) * shardMul,
    speedScale: (1 + (n - 1) * 0.06) * speedMul,
    emberChance: m && m.emberChance != null
      ? m.emberChance
      : Math.min(0.22, 0.06 + n * 0.015),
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
  // Pillar 4 Part 2: the new types join the shuffled deck (MAW still last).
  // Minis are NOT queued — they only spawn from a splitter's death.
  // The || 0 guards an old plan object that lacks the new counts.
  for (let i = 0; i < (plan.bombers || 0); i++) deck.push('bomber');
  for (let i = 0; i < (plan.splitters || 0); i++) deck.push('splitter');
  for (let i = 0; i < (plan.snipers || 0); i++) deck.push('sniper');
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
