// Recordings of real trains (assets/snd/recorded.json, made by scripts/sound/build.py; sources in assets/snd/CREDITS.md): wheels passing,
// joints, a diesel pulling and standing, fans of a standing electric train, an Indian two-tone horn, rain, thunder and a station crowd.
// The engine in audio.js keeps driving them and still makes what no recording gives: motor whine, points, bridges, brakes, slack.
// If the file cannot be had, the sounds made in code carry on alone.
const FULL = /^(wheels|joint|rain)/;
export class Recorded {
  constructor(ctx) { this.ctx = ctx; this.buf = {}; this.info = {}; this.ready = false; }
  async load(url = 'assets/snd/recorded.json') {
    const r = await fetch(url); if (!r.ok) throw new Error('recordings ' + r.status); const J = await r.json();
    let half = this.ctx; try { half = new OfflineAudioContext(1, 1, 22050); } catch (e) { /* full rate then */ } // sounds without high notes are kept at half the rate: half the memory
    for (const [k, v] of Object.entries(J)) { this.buf[k] = await (FULL.test(k) ? this.ctx : half).decodeAudioData(Uint8Array.from(atob(v.d), (c) => c.charCodeAt(0)).buffer); this.info[k] = { ...v, d: null }; } // one after the other: no long stall
    this.joints = Object.keys(this.buf).filter((k) => k.startsWith('joint')).map((k) => this.buf[k]); this.claps = Object.keys(this.buf).filter((k) => k.startsWith('thunder')).map((k) => this.buf[k]); return (this.ready = true);
  }
  // an endless loop, silent until its gain is raised
  voice(name, dest) {
    const c = this.ctx, i = this.info[name], s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf[name]; s.loop = true; s.loopStart = i.a; s.loopEnd = i.a + i.len; g.gain.value = 0; s.connect(g); g.connect(dest); s.start(0, i.a + Math.random() * i.len * 0.9); return { s, g, info: i };
  }
}
