// VOID HARVEST — seeded random numbers. One job: deterministic randomness
// so screenshot states reproduce exactly from a seed.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A live-play RNG seeded from the clock; screenshot mode swaps in a fixed seed.
export function liveRng() {
  return mulberry32((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
}

export function range(rng, min, max) {
  return min + rng() * (max - min);
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function chance(rng, p) {
  return rng() < p;
}

export function intRange(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}
