// Adaptive quality: watches real frame times and walks a ladder of runtime-cheap quality steps.
//   L0 preset as chosen · L1 resolution 85% · L2 resolution 72% + nearer tree impostors · L3 shadows one step
//   down, air light and reflections off (fx) · L4 bloom/AO off (colour grade kept) · L5 resolution 60% + shorter draw distance
// It steps down when the 75th-percentile frame time stays above target for two 2-second windows, and steps
// back up only after a long calm spell (or when the GPU timer shows clear headroom), with a cooldown after
// every change so quality never flickers. The level that proved stable is remembered per preset.
export const LADDER = [
  { res: 1, lod: 1, shadow: 0, post: true, draw: 1, fx: true },
  { res: 0.85, lod: 1, shadow: 0, post: true, draw: 1, fx: true },
  { res: 0.72, lod: 0.75, shadow: 0, post: true, draw: 1, fx: true },
  { res: 0.72, lod: 0.7, shadow: 1, post: true, draw: 1, fx: false },
  { res: 0.72, lod: 0.65, shadow: 1, post: false, draw: 1, fx: false },
  { res: 0.6, lod: 0.55, shadow: 2, post: false, draw: 0.75, fx: false },
];
export class Adaptive {
  constructor(apply, { targetMs = 17.5, start = 0 } = {}) {
    this.apply = apply; this.target = targetMs; this.level = start; this.buf = []; this.winT = 0; this.bad = 0; this.good = 0; this.cool = 3; this.calmT = 0; this.failedUp = {}; this.enabled = true;
  }
  reset(level = this.level) { this.pinned = 0; this.level = Math.min(level, this.maxLevel ?? 99); this.buf.length = 0; this.winT = 0; this.bad = this.good = 0; this.cool = 3; this.calmT = 0; }
  // dt in seconds of the raw frame; gpuMs optional
  // dt: raw frame time (s); gpuMs: measured GPU time per frame when the timer query exists; cpuMs: CPU work per frame
  frame(dt, gpuMs, cpuMs) {
    if (!this.enabled) return;
    this.buf.push(dt * 1000); this.winT += dt; if (this.cool > 0) this.cool -= dt;
    if (this.winT < 2) return;
    const a = this.buf.slice().sort((x, y) => x - y), p75 = a[Math.floor(a.length * 0.75)] || 0; this.buf.length = 0; this.winT = 0;
    if (this.cool > 0) return;
    const T = this.target;
    // slow frames while both the GPU and the CPU are mostly idle: something outside the game (a browser energy-saver
    // frame cap, a background tab) sets the pace. Lowering quality would not help, so it is not counted as load.
    const idle = gpuMs != null && cpuMs != null && gpuMs < T * 0.6 && cpuMs < T * 0.6;
    if (p75 > T * 1.15 && idle) { this.external = (this.external || 0) + 1; this.bad = 0; return; }
    this.external = 0;
    if (p75 > T * 1.15) { this.bad++; this.good = 0; this.calmT = 0; } else { this.bad = 0; if (p75 < T * 1.05) { this.good++; this.calmT += 2; } }
    const maxL = this.maxLevel ?? LADDER.length - 1;
    if (this.bad >= 2 && this.level >= maxL) { this.pinned = (this.pinned || 0) + 1; }
    if (this.bad >= 2 && this.level < maxL) { this.set(this.level + 1); if (this.justUp) this.failedUp[this.level - 1] = 60; this.justUp = false; return; }
    for (const k in this.failedUp) if ((this.failedUp[k] -= 2) <= 0) delete this.failedUp[k];
    // step up: GPU timer shows real headroom, or a long calm spell lets us probe one level up
    const headroom = gpuMs != null && gpuMs < T * 0.55, calm = this.calmT >= 20;
    if (this.level > 0 && !this.failedUp[this.level - 1] && (headroom && this.good >= 3 || calm)) { this.set(this.level - 1); this.justUp = true; }
  }
  set(l) { this.level = l; this.bad = this.good = 0; this.calmT = 0; this.cool = 4; this.apply(LADDER[l], l); }
}
