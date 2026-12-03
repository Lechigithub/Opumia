// When a film is looked at. The moments used to be fixed (2 % to 98 % in equal steps), so a film could be built around them:
// hand Uber marked 22 shots `hard` to keep its transitions off the checked frames, and a rule even asked for it (2026-12-03).
// Now each check moves every moment at random inside its own step: preflight draws new ones each run; the gate draws them
// from the finished film itself, so the same film always gets the same verdict and nobody can know them before the render.
/** A repeatable random number source from text. */
export function rng(seed: string): () => number {
  let h = [...seed].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
/** n moments over L seconds (2–98 %), each moved at random inside its step when a seed is given. */
export function sampleTimes(L: number, n = 60, seed?: string): number[] {
  const r = seed ? rng(seed) : () => 0.5, w = 0.96 / (n - 1);
  return Array.from({ length: n }, (_, i) => Math.round(L * Math.min(0.99, Math.max(0.005, 0.02 + w * (i + r() - 0.5))) * 100) / 100);
}
