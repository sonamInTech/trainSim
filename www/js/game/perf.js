// Performance monitor: frame-time statistics (avg / p95 / 1% low), CPU time per subsystem, renderer counters
// (draw calls and triangles for the whole frame, shadow and post passes included), GPU memory objects,
// world streaming state and, where the browser exposes it, true GPU frame time (EXT_disjoint_timer_query).
// Toggle with the F2 key or Settings -> Graphics -> Performance overlay. Everything is also on __app.perf.
export class PerfMonitor {
  constructor(renderer) {
    this.r = renderer; renderer.info.autoReset = false;
    this.N = 300; this.ft = new Float32Array(this.N); this.n = 0; this.i = 0; this.last = 0;
    this.sec = {}; this.acc = {}; this.cur = {}; this.frames = 0; this.t0 = performance.now();
    this.calls = 0; this.tris = 0; this.gpu = null; this.visible = false; this.el = null; this.extra = {};
    const gl = renderer.getContext(); this.gl = gl; this.tq = null;
    try { this.tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch (e) {}
    this.queries = []; this.gpuMs = []; this.qActive = null;
  }
  // frame boundaries
  begin(now) {
    if (this.last) { const d = now - this.last; this.ft[this.i] = d; this.i = (this.i + 1) % this.N; this.n = Math.min(this.N, this.n + 1); }
    this.last = now; this.r.info.reset(); this.frameStart = performance.now();
    if (this.tq && !this.qActive && (this.visible || this.always)) { const q = this.gl.createQuery(); this.gl.beginQuery(this.tq.TIME_ELAPSED_EXT, q); this.qActive = q; }
  }
  end() {
    const info = this.r.info.render; this.calls = info.calls; this.tris = info.triangles; this.frames++;
    this.add('frame', performance.now() - this.frameStart);
    if (this.qActive) { this.gl.endQuery(this.tq.TIME_ELAPSED_EXT); this.queries.push(this.qActive); this.qActive = null; }
    if (this.queries.length) { const gl = this.gl, q = this.queries[0]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { const disjoint = gl.getParameter(this.tq.GPU_DISJOINT_EXT); if (!disjoint) { this.gpuMs.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); if (this.gpuMs.length > 60) this.gpuMs.shift(); } gl.deleteQuery(q); this.queries.shift(); } }
    const t = performance.now(); if (t - this.t0 > 500) { this.flush(t); if (this.visible) this.draw(); }
  }
  resetStats() { this.n = 0; this.i = 0; this.ft.fill(0); this.longSum = {}; }
  // CPU timing of a subsystem: const t = perf.t(); ...; perf.add('world', perf.t() - t)
  t() { return performance.now(); }
  add(k, ms) { this.acc[k] = (this.acc[k] || 0) + ms; }
  flush(t) { const f = Math.max(1, this.frames); for (const k in this.acc) { this.cur[k] = this.acc[k] / f; this.acc[k] = 0; } this.frames = 0; this.t0 = t; }
  stats() {
    const a = Array.from(this.ft.subarray(0, this.n)).filter((x) => x > 0).sort((x, y) => x - y);
    if (!a.length) return { fps: 0, avg: 0, p95: 0, low1: 0 };
    const avg = a.reduce((s, x) => s + x, 0) / a.length, q = (p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
    return { fps: 1000 / avg, avg, p50: q(0.5), p95: q(0.95), p99: q(0.99), low1: 1000 / q(0.99) };
  }
  snapshot() {
    const m = this.r.info.memory, s = this.stats(), heap = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null;
    const gpu = this.gpuMs.length ? this.gpuMs.reduce((x, y) => x + y, 0) / this.gpuMs.length : null;
    return { ...s, calls: this.calls, tris: this.tris, geometries: m.geometries, textures: m.textures, programs: this.r.info.programs ? this.r.info.programs.length : 0, heapMB: heap, gpuMs: gpu, cpu: { ...this.cur }, ...this.extra };
  }
  toggle(v = !this.visible) {
    this.visible = v;
    if (!this.el) { this.el = document.createElement('div'); this.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:60;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#d8f5d0;background:rgba(0,0,0,.62);padding:7px 9px;border-radius:8px;pointer-events:none;white-space:pre;min-width:200px'; document.body.appendChild(this.el); }
    this.el.style.display = v ? 'block' : 'none'; if (v) this.draw();
  }
  draw() {
    const s = this.snapshot(), f = (x, d = 1) => (x == null ? '—' : x.toFixed(d)), c = s.cpu;
    const col = s.fps >= 55 ? '#9f9' : s.fps >= 28 ? '#ff9' : '#f88';
    this.el.innerHTML = `<b style="color:${col}">${f(s.fps, 0)} FPS</b>  ${f(s.avg)} ms  p95 ${f(s.p95)}  1% low ${f(s.low1, 0)} fps\n` +
      `GPU ${s.gpuMs == null ? 'n/a' : f(s.gpuMs) + ' ms'}  draw calls ${s.calls}  tris ${(s.tris / 1e6).toFixed(2)}M\n` +
      `CPU sim ${f(c.session)}  world ${f(c.world)}  traffic ${f(c.traffic)}  render ${f(c.render)} ms\n` +
      `geo ${s.geometries}  tex ${s.textures}  shaders ${s.programs}${s.heapMB ? '  heap ' + f(s.heapMB, 0) + ' MB' : ''}\n` +
      `chunks ${s.chunks ?? '—'}  detail ${s.detail ?? '—'}  towns ${s.towns ?? '—'}  objects ${s.objects ?? '—'}\n` +
      `quality ${s.quality ?? '—'}  res ${f(s.res, 2)}x${s.level != null ? '  adapt L' + s.level : ''}  tex ≈${s.texMB != null ? f(s.texMB, 0) + ' MB/' + s.texN : '—'}\n` +
      `AI trains ${s.ai ?? 0} (${s.aiFull ?? 0} full)  traffic ${s.density ?? '—'}  road vehicles ${s.cars ?? 0}  CPU rail ${f(c.rail)} ms\n` +
      `WebGL 2 · ${(s.gpu || '').slice(0, 46)}\n${s.profile || ''} · WebGPU ${s.webgpu || '—'}`;
  }
}
