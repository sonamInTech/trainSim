// Train sound, modelled on how Indian trains actually sound. Recordings of real trains (recorded.js) carry the wheels, joints, diesels,
// fans, horn, rain, thunder and crowd; the voices below, built from oscillators, filtered noise and synthesized impacts, make everything
// else, and stand in for the recordings until they are loaded. The simulation drives both each frame.
//
//  Locomotives (one voice per traction type, picked from the traction id):
//   - ALCO WDM-3A: 16-cyl 4-stroke 251-B, 400-1050 rpm. Uneven "lumpy" firing, loud exhaust bark, lazy turbo that
//     howls in a few seconds after notching up.
//   - EMD WDG-4: 16-cyl 2-stroke 710, 269-904 rpm. Smoother deep drone and a strong turbocharger whine.
//   - DEMU: 12-cyl underfloor power car engine at 600-1800 rpm, plus the traction motor whine of its electric drive.
//   - Three-phase electrics (WAP-7, WAP-5, WAG-9, WAG-12B): traction motor blowers and cooling fans that run even
//     at a stand, 100 Hz transformer hum, the inverter's carrier tone when starting, then a motor whine that rises
//     with speed (also in regenerative braking).
//   - MEMU and Vande Bharat: the same drive spread under the coaches, quieter, higher pitched; the MEMU's inverter
//     steps through a scale as it starts ("singing" EMU).
//   - Compressor duty cycles (after brake releases and every few minutes), the vacuum-circuit-breaker clunk on
//     starting, and air horns with each loco's own tones.
//  Track and coaches:
//   - Rolling roar and rumble that grow with speed, louder for ICF coaches and freight, softer for LHB and VB.
//   - Every axle of the rake clicks over rail welds, insulated joints at signals and fish-plated joints in station
//     areas (the "dhak-dhak ... dhak-dhak" of each bogie), and clatters over the crossings of every turnout it takes.
//     Each click is placed where that axle is and attenuated by its distance to the listener.
//   - Hollow boom on girder bridges, flange squeal on sharp curves, body rattle on ICF coaches and empty wagons.
//   - Coupler slack running out down the train on starting, and running in on a brake application.
//   - Brake application and release from the driver's valve, disc squeal (LHB) or tread-brake screech (ICF, freight)
//     in the last few metres.
//  Other trains passing nearby (roar, engine and an occasional horn, with a Doppler shift), plus wind, rain, crossing
//  bells, station crowd, chimes, the guard's whistle and thunder. The station PA has its own ducking bus.
import { firingLoop, drives } from './tractionSound.js';
import { runningGear, deckProfile, prepareTrack, wheelEnvironment, contacts, makeRailHit } from './railSound.js';
import { AnnouncementManager } from './AnnouncementManager.js';
import { Recorded } from './recorded.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DIESEL = {
  wdm3a: { cyl: 16, stroke: 4, idle: 400, max: 1050, irr: 0.45, exF: 300, exQ: 1.1, turbo: [900, 2600], turboG: 0.05, mech: 0.11, ex: 0.34, lag: 3.2, rate: 75 },
  wdg4: { cyl: 16, stroke: 2, idle: 269, max: 904, irr: 0.12, exF: 220, exQ: 0.9, turbo: [1300, 3600], turboG: 0.06, mech: 0.12, ex: 0.24, lag: 2.2, rate: 95 },
  demu: { cyl: 12, stroke: 4, idle: 600, max: 1800, irr: 0.1, exF: 450, exQ: 1.0, turbo: [1800, 4200], turboG: 0.025, mech: 0.07, ex: 0.15, lag: 1.4, rate: 260 },
};
// carrier: inverter tone at low speed (Hz); k1/k2: motor tone Hz per m/s; blower/tone: levels
const ELECTRIC = {
  wap7: { carrier: 620, k1: 21, k2: 47, blower: 0.08, tone: 0.05, hum: 0.03 },
  wap7hs: { carrier: 650, k1: 22, k2: 49, blower: 0.08, tone: 0.05, hum: 0.03 },
  wap7ad: { carrier: 640, k1: 21.5, k2: 48, blower: 0.08, tone: 0.05, hum: 0.03 },
  wap5: { carrier: 780, k1: 26, k2: 58, blower: 0.065, tone: 0.045, hum: 0.025 },
  wag9: { carrier: 560, k1: 24, k2: 52, blower: 0.085, tone: 0.055, hum: 0.032 },
  wag12b: { carrier: 470, k1: 19, k2: 41, blower: 0.095, tone: 0.06, hum: 0.04 },
  memu: { carrier: 0, k1: 30, k2: 66, blower: 0.03, tone: 0.05, hum: 0.012, steps: true },
  vb: { carrier: 1150, k1: 34, k2: 72, blower: 0.025, tone: 0.035, hum: 0.01 },
  b28: { carrier: 1300, k1: 26, k2: 56, blower: 0.02, tone: 0.022, hum: 0.008 },
  demu: { carrier: 900, k1: 28, k2: 60, blower: 0.02, tone: 0.025, hum: 0 },
};
const MOTOR = 1.35, id2soft = (id) => (id === 'vb' ? .55 : id === 'b28' ? .4 : 1); // the trainset's motors hang under the floor and sing softer
const HORN = 4.6, WHEELS = .72; // levels of the recorded horn and wheels against the voices they replace
export class AudioEngine {
  constructor() { this.ctx = null; this.vol = 0.8; this.enabled = true; this.pa = new AnnouncementManager(this); this.trainCfg = null; this.trackCfg = null; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; return; }
    const c = this.ctx;
    this.limiter = c.createDynamicsCompressor(); this.limiter.threshold.value = -10; this.limiter.knee.value = 8; this.limiter.ratio.value = 6; this.limiter.attack.value = 0.004; this.limiter.release.value = 0.2;
    this.master = c.createGain(); this.master.gain.value = this.vol; this.master.connect(this.limiter); this.limiter.connect(c.destination);
    this.ambience = c.createGain(); this.ambience.connect(this.master);
    // exterior sounds pass a filter that closes when the camera is in the cab; tunnels add a short echo
    this.ext = c.createGain(); this.cabLP = c.createBiquadFilter(); this.cabLP.type = 'lowpass'; this.cabLP.frequency.value = 18000; this.ext.connect(this.cabLP); this.cabLP.connect(this.ambience);
    this.echo = c.createDelay(0.5); this.echo.delayTime.value = 0.085; this.echoFb = c.createGain(); this.echoFb.gain.value = 0; this.echoWet = c.createGain(); this.echoWet.gain.value = 0;
    this.cabLP.connect(this.echo); this.echo.connect(this.echoFb); this.echoFb.connect(this.echo); this.echo.connect(this.echoWet); this.echoWet.connect(this.ambience);
    // pink-ish noise (2 s) and brown noise for rumbles
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2) * 0.6 + w * 0.1; }
    this.noiseBuf = buf;
    const wbuf = c.createBuffer(1, len, c.sampleRate), wd = wbuf.getChannelData(0); for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1; this.whiteBuf = wbuf;
    const bbuf = c.createBuffer(1, len, c.sampleRate), bd = bbuf.getChannelData(0); let br = 0; for (let i = 0; i < len; i++) { br = (br + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = br * 3.5; } this.brownBuf = bbuf;
    this.impacts = this.makeImpacts();
    // environment
    this.wind = this.band('lowpass', 300, 0.5, this.ambience); this.rain = this.band('highpass', 1800, 0.4, this.ambience); this.crowd = this.band('bandpass', 900, 1.2, this.ambience);
    // track voice: low rumble, wheel roar, high hiss, bridge boom, flange squeal
    this.rumble = this.band('lowpass', 140, 0.9, this.ext); this.roll = this.band('bandpass', 500, 0.8, this.ext); this.hiss = this.band('highpass', 2600, 0.5, this.ext, this.whiteBuf);
    this.boom = this.band('bandpass', 110, 2.2, this.ext); this.ring = this.band('bandpass', 410, 4.2, this.ext);
    this.fittings = this.band('bandpass', 870, 1.1, this.ext, this.whiteBuf);
    this.coachAir = this.band('bandpass', 305, .65, this.ext);
    this.generator = this.osc('sine', 75, this.ext);
    this.generator.o.setPeriodicWave(this.wave([.28,1,.62,.23,.25,.15,.06]));
    this.generatorNoise = this.band('bandpass', 185, 1.1, this.ext);
    this.railStereo = [-1,1].map(side=>{
      const pan=c.createStereoPanner(); pan.pan.value=.76*side; pan.connect(this.ext);
      return this.band('bandpass',640,.74,pan,this.whiteBuf);
    });
    this.pendingHits=new Set();
    this.squeal = this.osc('sine', 3900, this.ext); this.squeal2 = this.band('bandpass', 2900, 11, this.ext, this.whiteBuf);
    this.brakeSq = this.osc('sine', 2300, this.ext); this.brakeGrind = this.band('bandpass', 1800, 3, this.ext, this.whiteBuf);
    this.airHiss = this.band('bandpass', 2250, 0.52, this.ambience, this.whiteBuf); this.applyHiss = this.band('bandpass', 2600, 0.8, this.ambience, this.whiteBuf);
    // compressor: twin-cylinder thump at ~8 Hz amplitude-modulating a low noise band
    this.comp = this.band('lowpass', 320, 1, this.ext); this.compLfo = c.createOscillator(); this.compLfo.type = 'square'; this.compLfo.frequency.value = 7.6; this.compDepth = c.createGain(); this.compDepth.gain.value = 0;
    this.compLfo.connect(this.compDepth); this.compDepth.connect(this.comp.g.gain); this.compLfo.start(); this.compState = { on: false, t: 0, next: 30 + Math.random() * 60 };
    // other trains passing: roar, engine buzz
    this.otherPan=c.createStereoPanner(); this.otherPan.connect(this.ext);
    this.oRoar = this.band('bandpass',420,.7,this.ext);
    this.oLow = this.band('lowpass',150,.9,this.ext);
    this.oEng = this.band('lowpass',120,.7,this.otherPan,this.brownBuf);
    this.oTone = this.osc('sine',600,this.otherPan);
    this.enginePan=c.createStereoPanner(); this.enginePan.connect(this.ext);
    this.hornBus=c.createGain(); this.hornBus.connect(this.enginePan);
    this.bellT = 0; this.prevBrake = 0; this.prevV = 0; this.prevS = null; this.slackT = 0; this.rattleT = 0; this.otherHornT = 0; this.vcbDone = false;
    this.cacheBridgeHits();
    this.buildTrain();
    this.loadRecordings();
  }
  // Settings > Train sounds: recordings of real trains, or only the voices made in code
  setRecorded(on) {
    this.recorded = !!on; if (!this.ctx) return;
    if (on) return this.loadRecordings();
    if (!this.rec) return;
    for (const b of Object.values(this.beds)) { b.s.stop(); b.s.disconnect(); b.g.disconnect(); }
    this.rec = this.beds = null; this.hornOff(); this.buildTrain();
  }
  loadRecordings() {
    if (this.recorded === false || this.rec || this.recLoading) return; this.recLoading = true; const rec = new Recorded(this.ctx);
    rec.load().then(() => { if (this.recorded !== false) this.useRecordings(rec); }, (e) => console.warn('recorded sounds:', e.message)).finally(() => { this.recLoading = false; });
  }
  useRecordings(rec) {
    this.rec = rec; this.beds = { fast: rec.voice('wheelsFast', this.ext), slow: rec.voice('wheelsSlow', this.ext), inside: rec.voice('inside', this.ambience), rainH: rec.voice('rainHeavy', this.ambience), rainL: rec.voice('rainLight', this.ambience), crowd: rec.voice('crowd', this.ambience), other: rec.voice('wheelsFast', this.otherPan) };
    this.buildTrain();
  }
  // how much of a voice made in code is left beside the recording that takes over from it
  left(share) { return this.rec ? share : 1; }
  // ---------- building blocks ----------
  band(type, f, q, dest, buf) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = buf || this.noiseBuf; s.loop = true; s.loopStart = 0; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(dest); s.start(0, Math.random() * 1.9); return { s, g, fl };
  }
  osc(type, f, dest, lp) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.value = f; const g = c.createGain(); g.gain.value = 0;
    if (lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); fl.connect(g); } else o.connect(g);
    g.connect(dest); o.start(); return { o, g };
  }
  wave(amps) { const re = new Float32Array(amps.length + 1), im = new Float32Array(amps.length + 1); amps.forEach((a, i) => { im[i + 1] = a; }); return this.ctx.createPeriodicWave(re, im, { disableNormalization: false }); }
  set(g, v, t = 0.15) { if (!this.ctx) return; g.gain.setTargetAtTime(v, this.ctx.currentTime, t); }
  freq(p, f, t = 0.1) { p.setTargetAtTime(f, this.ctx.currentTime, t); }
  // short impact sounds rendered once into buffers: rail joint, weld tick, crossing clatter, coupler clank, body rattle
  makeImpacts() {
    const c = this.ctx, sr = c.sampleRate;
    const make = (dur, fn) => { const n = Math.floor(sr * dur), b = c.createBuffer(1, n, sr), d = b.getChannelData(0); fn(d, n, sr); let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] /= m || 1; return b; };
    const lp = (x, a) => { let y = 0; return () => (y += a * (x() - y)); };
    return {
      joint: makeRailHit(c),
      // weld / insulated joint on welded rail: softer, duller
      weld: make(0.1, (d, n, sr) => { const nz = lp(() => Math.random() * 2 - 1, 0.18); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = nz() * Math.exp(-t * 110) * 0.6 + Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t * 40) * 0.7; } }),
      // crossing nose / switch: heavier metallic clang with ringing partials
      cross: make(0.35, (d, n, sr) => { const nz = lp(() => Math.random() * 2 - 1, 0.5); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = nz() * Math.exp(-t * 45) * 0.8 + Math.sin(2 * Math.PI * 82 * t) * Math.exp(-t * 18) + (Math.sin(2 * Math.PI * 640 * t) + 0.6 * Math.sin(2 * Math.PI * 1530 * t) + 0.35 * Math.sin(2 * Math.PI * 2710 * t)) * Math.exp(-t * 14) * 0.3; } }),
      // coupler slack: clank of buffers / CBC knuckles
      slack: make(0.5, (d, n, sr) => { const nz = lp(() => Math.random() * 2 - 1, 0.4); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = nz() * Math.exp(-t * 40) * 0.7 + Math.sin(2 * Math.PI * 150 * t) * Math.exp(-t * 12) * 0.9 + (Math.sin(2 * Math.PI * 930 * t) + 0.5 * Math.sin(2 * Math.PI * 2240 * t)) * Math.exp(-t * 9) * 0.25; } }),
      // body / fittings rattle
      rattle: make(0.06, (d, n, sr) => { const nz = lp(() => Math.random() * 2 - 1, 0.7); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = nz() * Math.exp(-t * 160) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 1900 * t)); } }),
      // vacuum circuit breaker closing
      vcb: make(0.4, (d, n, sr) => { const nz = lp(() => Math.random() * 2 - 1, 0.25); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = nz() * Math.exp(-t * 30) + Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t * 10) * 0.8; } }),
    };
  }
  hit(kind, gain, delay=0, rate=1, dest=this.ext, pan=0) {
    if(!this.ctx || gain < .003) return;
    const c=this.ctx, src=c.createBufferSource();
    if(!this.impacts[kind] && kind.startsWith('deck-'))
      this.impacts[kind]=makeRailHit(c,kind.slice(5));
    const joint=kind==='joint' && this.rec ? this.rec.joints : null;
    src.buffer=joint ? joint[Math.random()*joint.length|0] : this.impacts[kind]; if(joint) gain*=1.25;
    src.playbackRate.value=rate*(.972+Math.random()*.056);
    const g=c.createGain();
    g.gain.value=Math.min(1,gain);
    src.connect(g);
    if(Math.abs(pan)>.02) {
      const p=c.createStereoPanner();
      p.pan.value=clamp(pan,-1,1);
      g.connect(p);p.connect(dest);
    } else g.connect(dest);
    this.pendingHits.add(src);
    src.onended=()=>this.pendingHits.delete(src);
    src.start(c.currentTime+delay);
  }
  cancelHits() {
    for(const src of this.pendingHits) src.stop();
    this.pendingHits.clear();
  }
  // ---------- train configuration ----------
  // cfg: { id, sound, horn, vehicles: [{ len, kind: 'loco'|'coach'|'wagon'|'car', type: 'lhb'|'icf'|'freight'|'ts', axles: [offsets from the head, m] }] }
  setTrain(cfg) { this.trainCfg = cfg; if (this.ctx) this.buildTrain(); }
  // cfg: { switches: [s...] (turnouts on the line), joints: [[s0, s1]...] (fish-plated zones), irj: [s...] (insulated joints), bridges: [[s0, s1, type]] }
  setTrack(cfg) {
    this.trackCfg=cfg && prepareTrack(cfg);
    this.prevS=null;
    if (this.ctx) this.cacheBridgeHits();
  }
  cacheBridgeHits() {
    for(const [,,type] of this.trackCfg?.bridges || []) {
      const key='deck-'+type;
      if(!this.impacts[key]) this.impacts[key]=makeRailHit(this.ctx,type);
    }
  }
  disposeVoice(v) { if (!v) return; for (const n of v.nodes || []) { try { n.stop && n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} } }
  buildTrain() {
    const c = this.ctx, cfg = this.trainCfg; if (!c) return;
    this.disposeVoice(this.eng); this.disposeVoice(this.elec); this.eng = this.elec = null; this.vcbDone = false; this.rpm = null; this.boost = 0;
    this.cancelHits();
    this.prevS=null; this.prevBrake=null; this.prevV=0; this.decelS=0;
    this.valve=0; this.ventTime=0; this.slackT=0; this.fanLoad=0;
    this.compState={on:false,t:0,next:32+Math.random()*30};
    if (!cfg) return;
    const id = cfg.id || '', sound = cfg.sound || 'electric';
    this.engBus = c.createGain(); this.engBus.gain.value = 0; this.engBus.connect(this.enginePan);
    if (sound === 'diesel' || DIESEL[id]) this.eng = this.buildDiesel(DIESEL[id] || DIESEL.wdm3a);
    if (sound !== 'diesel' || id === 'demu') this.elec = this.buildElectric(ELECTRIC[id] || (sound === 'emu' ? ELECTRIC.memu : ELECTRIC.wap7));
    if (this.rec) { // recorded engine voices of this type
      const add = (v, k, name) => { const r = this.rec.voice(name, this.engBus); v[k] = r; v.nodes.push(r.s, r.g); };
      if (this.eng) { add(this.eng, 'recIdle', id === 'wdg4' ? 'emdIdle' : 'dieselIdle'); add(this.eng, 'recLoad', 'dieselLoad'); }
      if (this.elec && id !== 'demu') { add(this.elec, 'recFan', id === 'vb' || id === 'memu' || id === 'b28' ? 'electric2' : 'electric'); add(this.elec, 'recMotor', 'motor'); add(this.elec, 'recHum', 'pullHum'); }
    }
    (this.eng || this.elec).nodes.push(this.engBus);
    // axle and coupler offsets for track impacts and slack action
    const cars=cfg.vehicles || [];
    this.axles=[]; this.couplers=[]; this.cars=[];
    let off=0;
    for(const v of cars) {
      const profile=runningGear[v.type] || runningGear.lhb;
      this.cars.push({...v,profile,off:off+v.len/2});
      for(const x of v.axles) this.axles.push({off:x,profile});
      off+=v.len;
      this.couplers.push({off,profile});
    }
    this.couplers.pop();
    this.trainLen=off;
    this.drive=drives[id] || drives.wap7;
    this.radius=cars[0]?.radius || .55;
  }
  buildDiesel(p) {
    const c = this.ctx, nodes = [];
    // one engine cycle = 2 revolutions (4-stroke) or 1 (2-stroke); every cylinder fires once per cycle
    const H = p.cyl * 4, mech = [], pulse = [];
    for (let k = 1; k <= H; k++) {
      const fire = k % p.cyl === 0, half = k % (p.cyl / 2) === 0;
      mech.push((fire ? 1 / Math.sqrt(k / p.cyl) : 0) + p.irr * (half ? 0.45 : 0.12 * (0.5 + Math.sin(k * 7.3) * 0.5)) / Math.sqrt(k));
      pulse.push((fire ? 1 : 0) + p.irr * (half ? 0.6 : 0.2 * Math.abs(Math.sin(k * 3.1))));
    }
    const o1 = c.createOscillator(); o1.setPeriodicWave(this.wave(mech)); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180; lp.Q.value = 0.5;
    const mg = c.createGain(); mg.gain.value = 0; o1.connect(lp); lp.connect(mg); mg.connect(this.engBus);
    o1.frequency.value=p.idle/(p.stroke===4?120:60);
    o1.start();
    const fire=c.createBufferSource(), bark=c.createGain(), manifold=c.createBiquadFilter();
    fire.buffer=firingLoop(c,p); fire.loop=true;
    manifold.type='lowpass'; manifold.frequency.value=790; manifold.Q.value=.35;
    bark.gain.value=0;
    fire.connect(manifold);manifold.connect(bark);bark.connect(this.engBus);fire.start();
    // combustion is never perfectly even: wobble the engine speed a little, randomly
    const jit = c.createBufferSource(); jit.buffer = this.whiteBuf; jit.loop = true; const jl = c.createBiquadFilter(); jl.type = 'lowpass'; jl.frequency.value = 6; const jg = c.createGain(); jg.gain.value = 0;
    jit.connect(jl); jl.connect(jg); jg.connect(o1.frequency); jit.start(0, Math.random());
    // exhaust bark: noise band amplitude-modulated by the firing pulses
    const ns = c.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = p.exF; bp.Q.value = p.exQ;
    const eg = c.createGain(); eg.gain.value = 0; ns.connect(bp); bp.connect(eg); eg.connect(this.engBus); ns.start(0, Math.random());
    const o2 = c.createOscillator(); o2.setPeriodicWave(this.wave(pulse)); o2.frequency.value=o1.frequency.value; const depth = c.createGain(); depth.gain.value = 0; o2.connect(depth); depth.connect(eg.gain); o2.start();
    // block rumble under it all
    const rb = c.createBufferSource(); rb.buffer = this.noiseBuf; rb.loop = true; const rl = c.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 90; const rg = c.createGain(); rg.gain.value = 0; rb.connect(rl); rl.connect(rg); rg.connect(this.engBus); rb.start(0, Math.random());
    // turbocharger: whine plus a narrow rushing band
    const to = c.createOscillator(); to.type = 'sine'; to.frequency.value = p.turbo[0]; const tg = c.createGain(); tg.gain.value = 0; to.connect(tg); tg.connect(this.engBus); to.start();
    const tn = c.createBufferSource(); tn.buffer = this.whiteBuf; tn.loop = true; const tb = c.createBiquadFilter(); tb.type = 'bandpass'; tb.frequency.value = p.turbo[0]; tb.Q.value = 3.5; const tng = c.createGain(); tng.gain.value = 0; tn.connect(tb); tb.connect(tng); tng.connect(this.engBus); tn.start(0, Math.random());
    nodes.push(fire,bark,manifold,o1,lp,mg, jit, jl, jg, ns, bp, eg, o2, depth, rb, rl, rg, to, tg, tn, tb, tng);
    return { p, nodes, fire,bark,manifold,o1, o2, lp, mg, jg, bp, eg, depth, rg, to, tg, tb, tng };
  }
  buildElectric(p) {
    const c = this.ctx, nodes = [];
    // blowers and cooling fans: broadband whoosh plus a fan-blade hum band
    // (a big loco blower is a low, soft roar, not a hiss: the noise is brown and cut off well below 1 kHz)
    const bl = c.createBufferSource(); bl.buffer = this.brownBuf; bl.loop = true; const bf = c.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 260; bf.Q.value = 0.5; const bg = c.createGain(); bg.gain.value = 0; bl.connect(bf); bf.connect(bg); bg.connect(this.engBus); bl.start(0, Math.random());
    // fan blade-pass hum: a low tone that breathes slowly
    const fb = c.createOscillator(); fb.type = 'sine'; fb.frequency.value = 96; const fbl = c.createOscillator(); fbl.frequency.value = 0.31; const fbd = c.createGain(); fbd.gain.value = 3; fbl.connect(fbd); fbd.connect(fb.frequency); fbl.start();
    const ff = c.createBiquadFilter(); ff.type = 'lowpass'; ff.frequency.value = 200; const fg = c.createGain(); fg.gain.value = 0; fb.connect(ff); ff.connect(fg); fg.connect(this.engBus); fb.start();
    // transformer magnetostriction: 100 Hz and its harmonics
    const hum = c.createOscillator(); hum.setPeriodicWave(this.wave([0, 1, 0, 0.45, 0, 0.25, 0, 0.12])); hum.frequency.value = 50; const hg = c.createGain(); hg.gain.value = 0; hum.connect(hg); hg.connect(this.engBus); hum.start();
    // inverter carrier (start-up tone) with a slight warble
    const car = c.createOscillator(); car.type = 'square'; car.frequency.value = p.carrier || 350; const cf = c.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = p.carrier || 350; cf.Q.value = 3; const cg = c.createGain(); cg.gain.value = 0;
    const wob = c.createOscillator(); wob.frequency.value = 5.5; const wg = c.createGain(); wg.gain.value = (p.carrier || 500) * 0.006; wob.connect(wg); wg.connect(car.frequency); wob.start();
    car.connect(cf); cf.connect(cg); cg.connect(this.engBus); car.start();
    // traction motor magnetic whine (two orders) rising with speed
    const t1 = c.createOscillator(); t1.type = 'triangle'; const t1f = c.createBiquadFilter(); t1f.type = 'lowpass'; t1f.frequency.value = 1600; const t1g = c.createGain(); t1g.gain.value = 0; t1.connect(t1f); t1f.connect(t1g); t1g.connect(this.engBus); t1.start();
    const t2 = c.createOscillator(); t2.type = 'sine'; const t2g = c.createGain(); t2g.gain.value = 0; t2.connect(t2g); t2g.connect(this.engBus); t2.start();
    // gear mesh: faint high tone
    const gr = c.createOscillator(); gr.type = 'triangle'; const gg = c.createGain(); gg.gain.value = 0; gr.connect(gg); gg.connect(this.engBus); gr.start();
    // Motor rotation modulates the inverter. Its sidebands separate as speed rises.
    const mod=c.createOscillator(), depth=c.createGain();
    depth.gain.value=0;mod.connect(depth);depth.connect(car.frequency);mod.start();
    const mesh=this.band('bandpass',420,3.5,this.engBus);
    const fanAir=this.band('bandpass',533,.83,this.engBus);
    nodes.push(mod,depth,mesh.s,mesh.g,mesh.fl,fanAir.s,fanAir.g,fanAir.fl,bl, bf, bg, fb, fbl, fbd, ff, fg, hum, hg, car, cf, cg, wob, wg, t1, t1f, t1g, t2, t2g, gr, gg);
    return { p, nodes, mod,depth,mesh,fanAir,fb,bg, bf, fg, hg, car, cf, cg, t1, t1g, t2, t2g, gr, gg };
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  // ---------- per frame ----------
  // st: { v, throttle, notch, brake, profile, id, s (head), listenS, listenLat, dLoco, curv, bridge, tunnel, cab, rain, station, bell, others }
  // Blend the fittings of the nearest cars. A power car has its own generator
  // and an AC coach keeps its fans running when the train stands at a platform.
  coachMix(st, v, lat) {
    const offset=((st.s ?? 0)-(st.listenS ?? 0))*(st.dir || 1);
    let closest=Infinity, profile=runningGear.lhb, generator=0, air=0, open=0, pulse=0;
    const gain=1/Math.sqrt(1+lat*lat/144);
    for(const car of this.cars) {
      const delta=offset-car.off;
      if(Math.abs(delta)>65) continue;
      const d=Math.max(0,Math.abs(delta)-car.len*.35);
      const w=1/(1+d*d/62);
      if(Math.abs(delta)<closest){closest=Math.abs(delta);profile=car.profile;}
      if(car.car==='EOG') generator+=w;
      else if(['SL','GS','GEN','SLR'].includes(car.car)) open+=w;
      else if(car.type==='lhb' || car.type==='ts' || car.car==='AC') air+=w;
      for(const x of car.axles) pulse+=1/(1+((offset-x)/3.2)**2);
    }
    const proximity=1/Math.sqrt(1+(Math.max(0,-offset,offset-this.trainLen)/16)**2);
    this.set(this.coachAir.g, Math.min(1,air)*gain*.074,.4);
    this.set(this.generator.g, Math.min(1,generator)*gain*.064,.26);
    this.freq(this.generator.o.frequency,74.4+.65*Math.sin(this.ctx.currentTime*1.9),.16);
    this.set(this.generatorNoise.g,Math.min(1,generator)*gain*.33,.32);
    const speed=Math.min(1,v/29);
    this.set(this.fittings.g, (.044*profile.rattle+.036*Math.min(1,open))*speed*gain*proximity);
    this.freq(this.fittings.fl.frequency,490+v*21);
    const pass=.7+.24*Math.min(2,pulse);
    this.railStereo.forEach((band,i)=>{
      this.freq(band.fl.frequency,355+v*(i?19:15));
      this.set(band.g, this.left(.3)*.12*speed*pass*gain*proximity*profile.roar,.075);
    });
    const dir=st.dir || 1;
    const deck=wheelEnvironment(this.axles,this.trackCfg,st.s,st.listenS,dir);
    const material=deckProfile(deck.type);
    const k=Math.pow(Math.min(1,v/40),.81)*gain*proximity*pass;
    this.railGain=gain*proximity;
    this.freq(this.boom.fl.frequency,material.body,.08);
    this.freq(this.ring.fl.frequency,material.metal,.08);
    this.set(this.boom.g,k*deck.amount*material.boom*1.23,.115);
    this.deckReflection=material.ring*deck.amount;
    this.set(this.ring.g,k*deck.amount*material.ring*1.46,.105);
    this.freq(this.roll.fl.frequency,st.tunnel?260:295+v*13,.2);
    this.set(this.roll.g,this.left(.22)*k*.37*profile.roar*(st.tunnel?1.42:1),.095);
    this.set(this.rumble.g,this.left(.4)*k*.33*profile.low*(1+.23*deck.amount),.115);
    this.set(this.hiss.g,this.left(.25)*k*speed*(.018+.011*Math.min(1,open)));
    this.set(this.wind.g,Math.pow(speed,1.75)*.126*gain*proximity*(st.cab ? .35:1));
    if(this.rec) { // wheels of real trains: the slow recording hands over to the fast one, each a little higher or lower with the speed
      const B=this.beds, f=ease(6,19,v), loud=k*(.75+.25*profile.roar)*(st.tunnel?1.35:1);
      this.set(B.slow.g,loud*(1-f)*1.5*WHEELS,.1); this.freq(B.slow.s.playbackRate,clamp(.74+v*.036,.7,1.3),.15);
      this.set(B.fast.g,loud*f*WHEELS,.1); this.freq(B.fast.s.playbackRate,clamp(.74+v*.0098,.74,1.2),.15);
      this.set(B.inside.g,st.cab ? Math.pow(Math.min(1,v/36),.8)*.2*(st.tunnel?1.3:1) : 0,.2); this.freq(B.inside.s.playbackRate,clamp(.8+v*.009,.8,1.15),.2);
    }
    this.coach=profile;
    return profile;
  }
  update(dt, st) {
    if (!this.ctx || !dt) return;
    // Every voice here is made for speeds up to 180 km/h. Above that the pitch climbs only a quarter as fast, or the motors of the test train whistle.
    const c=this.ctx.currentTime, real=Math.abs(st.v || 0), v=real>50 ? 50+(real-50)*.25 : real, thr=clamp(st.throttle || 0,0,1), brake=st.brake || 0;
    const cab=!!st.cab, lat=st.listenLat ?? (cab?0:6), dLoco=st.dLoco ?? (cab?0:12);
    if(!this.trainCfg) {
      if(!st.profile) return;
      this.setTrain({id:st.id || '',sound:st.profile,vehicles:[]});
    }
    const C=this.coachMix(st,v,lat);
    // cab: exterior muffled, engine room up close; tunnel echo
    this.freq(this.cabLP.frequency, cab ? 1700 : 18000, 0.2);
    this.set(this.echoFb,st.tunnel ? .38 : this.deckReflection*.27,.15);
    this.set(this.echoWet,st.tunnel ? .55 : this.deckReflection*.42,.13);
    const near=1/Math.sqrt(1+dLoco*dLoco/202);
    this.set(this.engBus,near*(cab ? .86:1),.14);
    this.freq(this.enginePan.pan,.7*(st.enginePan || 0),.085);
    this.set(this.hornBus,cab ? .74 : Math.sqrt(near),.1);
    const load=clamp(st.effort ?? thr,0,1);
    const regen=!this.eng && v>2 ? brake*.54 : 0;
    if(this.eng) this.updateDiesel(dt,st,thr,v);
    if(this.elec) this.updateElectric(dt,Math.max(load,regen),v);
    if(!this.vcbDone && !this.eng) {this.vcbDone=true;this.hit('vcb',.21*near,.3);}
    this.updateCompressor(dt,brake,near,cab);
    // flange squeal on tight curves at moderate speed, coming and going
    const curv = Math.abs(st.curv || 0), sq = curv > 1 / 900 && v > 2 && v < 26 ? Math.min(1, (curv - 1 / 900) * 1800) * (0.5 + 0.5 * Math.sin(c * 1.7) * Math.sin(c * 0.63)) : 0;
    const proximity=this.railGain;
    const friction=sq*proximity*(.6+.4*Math.sin(9.2*c));
    this.freq(this.squeal.o.frequency,2740+100*Math.sin(c*2.3)+11*v,.073);
    this.set(this.squeal.g,friction*.009,.085);
    this.set(this.squeal2.g,friction*.119,.1);
    // brakes: shoe/disc squeal in the last few metres, application and release hiss from the driver's valve
    const decel = (this.prevV - v) / dt; this.decelS += (decel-this.decelS)*(1-Math.exp(-dt*6)); // smoothed: only while actually slowing down
    const slow = brake > 0.25 && v > 0.25 && v < 7 && this.decelS > 0.08 ? (1 - v / 7) * Math.min(1, brake * 1.5) : 0;
    const disc=C.squeal==='disc', rub=slow*proximity*(.75+.25*Math.sin(14*c));
    this.freq(this.brakeSq.o.frequency,disc ? 3680+80*Math.sin(c*4) : 1930+96*Math.sin(c*5.1),.1);
    this.set(this.brakeSq.g, rub*(disc ? .008 : .013),.08);
    this.freq(this.brakeGrind.fl.frequency,disc ? 2190 : 1030);
    this.set(this.brakeGrind.g, (disc ? .042 : .13)*rub+brake*Math.min(1,v/9)*proximity*.045,.09);
    // Brake cylinder pressure changes gradually. Use its rate, independent
    // of frame time, and latch the coupler knock once per application.
    const rate=this.prevBrake==null ? 0 : (brake-this.prevBrake)/dt;
    const valve=rate>.04 ? 1 : rate<-.04 ? -1 : 0;
    const air=cab?1:near;
    // Initial vent followed by a quieter, falling jet as pressure equalises.
    this.ventTime=valve<0 ? (this.ventTime || 0)+dt : 0;
    const vent=Math.exp(-this.ventTime*3.2);
    this.freq(this.airHiss.fl.frequency,1370+2100*vent,.06);
    this.set(this.airHiss.g,valve<0 ? Math.min(.085,-rate*.19)*(.46+.69*vent)*air : 0,valve<0 ? .024:.16);
    this.set(this.applyHiss.g,valve>0 ? Math.min(.12,rate*.2)*air : 0,valve>0 ? .05:.17);
    if(valve<0) this.compState.need=true;
    if(this.prevV<.05 && v>=.05 && thr>.05) this.slack(false,st,lat);
    if(valve===1 && this.valve!==1 && v>.8 && v<18 && this.slackT<=0) this.slack(true,st,lat);
    this.valve=valve;
    this.slackT -= dt;
    // body rattle (ICF, freight)
    this.rattleT -= dt * v * C.rattle * 0.29;
    if (this.rattleT <= 0) { this.rattleT = 0.4 + Math.random() * 1.6; if (v > 3) this.hit('rattle', 0.09 * C.rattle * proximity * Math.min(1, v / 20) * (cab ? 0.4 : 1), Math.random() * 0.1, 0.8 + Math.random() * 0.6); }
    this.trackImpacts(st,v,lat,dt);
    // ----- environment -----
    const wet = st.tunnel ? 0 : st.rain || 0;
    this.set(this.rain.g, this.left(0) * wet * 0.12); this.set(this.crowd.g, this.left(0) * (st.station || 0) * 0.12 * (cab ? 0.4 : 1));
    if (this.rec) { const B = this.beds, h = ease(.35, .95, wet), q = cab ? .6 : 1; this.set(B.rainH.g, h * .27 * q, .5); this.set(B.rainL.g, ease(.02, .4, wet) * (1 - .6 * h) * .26 * q, .5); this.set(B.crowd.g, (st.station || 0) * .2 * (cab ? .35 : 1), .5); }
    this.updateOthers(dt, st);
    this.updateNature(dt, st, v, cab);
    this.prevBrake = brake; this.prevV = v;
    if (st.bell) { this.bellT -= dt; if (this.bellT <= 0) { this.bellT = 0.5; this.beep(680, 0.25, 0.05); this.beep(1360, 0.18, 0.015); } }
  }
  updateDiesel(dt, st, thr, v) {
    const e = this.eng, p = e.p, notch = st.notch != null && st.notch > 0 ? st.notch : Math.round(thr * 8);
    const governor=clamp(notch/8,0,1);
    const target=p.idle+(p.max-p.idle)*governor+Math.sin(this.ctx.currentTime*1.75)*p.idle*.008;
    this.rpm ??= p.idle;
    this.rpm+=clamp(target-this.rpm,-p.rate*1.7*dt,p.rate*1.36*dt);
    const rn=clamp((this.rpm-p.idle)/(p.max-p.idle),0,1);
    const loadN=clamp((st.effort ?? thr)*.75+thr*.25,0,1);
    this.freq(e.fire.playbackRate,this.rpm/p.idle,.045);
    this.freq(e.manifold.frequency,900+860*loadN+480*rn,.12);
    this.set(e.bark,this.left(.3)*(p.stroke===4 ? .24:.16)*(.78+.85*loadN+.21*rn),.075);
    if(e.recIdle) { // standing and pulling hard are two recordings; the crank speed sets the pitch of both
      const up=ease(.06,.5,rn), two=p.stroke===2, small=p.cyl<16, turn=this.rpm/p.idle;
      this.set(e.recIdle.g,(two ? .42 : .4)*(1-.72*up)*(small ? .5 : 1)*(1+.35*loadN),.2); this.freq(e.recIdle.s.playbackRate,clamp((small ? 1.35 : 1)*Math.pow(turn,two ? .34 : .5),.8,2.1),.1);
      this.set(e.recLoad.g,up*(.4+.7*loadN)*(two ? .6 : small ? .32 : .85),.2); this.freq(e.recLoad.s.playbackRate,clamp(small ? this.rpm/980 : two ? .62+.62*rn : this.rpm/e.recLoad.info.rpm,.5,1.9),.08);
    }
    this.boost += ((rn * (0.35 + 0.65 * loadN)) - this.boost) * Math.min(1, dt / p.lag);
    const cycle = this.rpm / 60 / (p.stroke === 4 ? 2 : 1); // engine cycles per second
    this.freq(e.o1.frequency, cycle, 0.05); this.freq(e.o2.frequency, cycle, 0.05);
    this.freq(e.lp.frequency, 120 + cycle * p.cyl * 0.9, 0.2); this.set({ gain: e.jg.gain }, cycle * 0.05, 0.5);
    this.freq(e.bp.frequency, p.exF * (0.8 + 0.7 * rn), 0.3);
    // labouring: exhaust is loudest when the governor has opened up but the turbo hasn't caught up (black smoke)
    const labour = clamp(loadN - this.boost, 0, 1);
    const ex = p.ex * (0.3 + 0.5 * rn + 0.3 * loadN * rn + 0.5 * labour);
    this.set({ gain: e.eg.gain }, this.left(.25) * ex * .66, 0.2); this.set({ gain: e.depth.gain }, this.left(.25) * ex * .7, 0.2);
    this.set(e.mg, this.left(.35) * p.mech * 0.29 * (0.55 + 0.45 * rn), 0.25); this.set(e.rg, this.left(.5) * (0.068 + 0.065 * rn), 0.3);
    const tf = p.turbo[0] + (p.turbo[1] - p.turbo[0]) * this.boost;
    this.freq(e.to.frequency, tf, 0.25); this.freq(e.tb.frequency, tf * 0.97, 0.25);
    this.set(e.tg, p.turboG * 0.08 * Math.pow(this.boost, 1.5), 0.3); this.set(e.tng, p.turboG * 1.4 * this.boost, 0.3);
  }
  updateElectric(dt, load, v) {
    const e=this.elec, p=e.p, drive=this.drive;
    const wheel=v/(2*Math.PI*this.radius), motor=wheel*drive.ratio;
    const mesh=wheel*drive.teeth;
    // Cooling fans spin up under sustained traction and run on after power closes.
    this.fanLoad+=(load-this.fanLoad)*(1-Math.exp(-dt/(load>this.fanLoad?1.35:6.4)));
    const fan=.68+.56*this.fanLoad, spin=Math.min(1,v/1.8);
    this.freq(e.fb.frequency,drive.fan*(.9+.24*this.fanLoad),.42);
    this.set(e.bg,this.left(.45)*p.blower*1.15*fan*drive.mass,.4);
    if(e.recFan) { this.set(e.recFan.g,p.blower*5.6*fan*drive.mass,.4); this.freq(e.recFan.s.playbackRate,(.86+.22*this.fanLoad)*(drive.fan/95)**.35,.5); }
    this.freq(e.bf.frequency,224+126*this.fanLoad,.33);
    if(e.recMotor) { // motors and gears of a real electric, at the pitch of this speed: strongest under power, still there when coasting
      const soft=p.steps ? 1 : id2soft(this.trainCfg.id);
      this.freq(e.recMotor.s.playbackRate,clamp(p.k1*v/e.recMotor.info.f,.12,2.6),.06);
      this.set(e.recMotor.g,ease(.8,7,v)*(1-.35*ease(24,42,v))*(.1+.62*Math.sqrt(load))*MOTOR*soft,.14);
      this.set(e.recHum.g,(.035+.3*load*(1-.75*ease(3,16,v)))*MOTOR*soft,.22);
    }
    this.set(e.fg,p.blower*.105*fan,.3);
    this.set(e.fanAir.g,this.left(.35)*p.blower*1.15*fan,.35);
    this.freq(e.fanAir.fl.frequency,370+drive.fan+this.fanLoad*330,.18);
    this.set(e.hg,p.hum*(.41+.43*load),.17);
    const stages=drive.stages;
    const stage=stages[Math.min(stages.length-1,Math.floor(v/(p.steps?2.24:3.5)))];
    const carrier=stage+motor*(p.steps?4.2:2.3);
    this.freq(e.car.frequency,carrier,.055);
    this.freq(e.cf.frequency,carrier,.055);
    this.freq(e.mod.frequency,8+motor*2,.06);
    this.set(e.depth,8+motor*2.8+load*26,.06);
    const power=p.tone*Math.sqrt(load);
    this.set(e.cg,power*.29*clamp((13-v)/8,0,1),.08);
    this.freq(e.t1.frequency,Math.max(27,p.k1*v),.06);
    this.freq(e.t2.frequency,Math.max(58,p.k2*v),.065);
    this.set(e.t1g,this.left(.3)*power*.31*spin,.11);
    this.set(e.t2g,this.left(.3)*power*.105*spin,.115);
    this.freq(e.gr.frequency,Math.max(45,mesh*2),.056);
    this.set(e.gg,Math.min(1,v/8)*(.0014+.0021*load),.12);
    this.freq(e.mesh.fl.frequency,Math.max(115,mesh),.08);
    this.set(e.mesh.g,spin*(.049+.25*load)*drive.mass,.095);
  }
  updateCompressor(dt, brake, near, cab) {
    const s = this.compState; s.t += dt;
    if (!s.on && (s.t > s.next || (s.need && s.t > 4))) { s.on = true; s.t = 0; s.dur = 14 + Math.random() * 12; s.need = false; }
    if (s.on && s.t > s.dur) { s.on = false; s.t = 0; s.next = 120 + Math.random() * 90; }
    const g = s.on ? (cab ? 0.09 : 0.07) * near * Math.min(1, s.t / 1.5) * Math.min(1, (s.dur - s.t) / 1.5) : 0;
    this.set(this.comp.g, g * 0.5, 0.3); this.set(this.compDepth, g * 0.5, 0.3);
  }
  slack(runIn,st,lat) {
    this.slackT=3;
    let delay=0;
    for(const {off,profile} of this.couplers) {
      delay+=profile.slack>.9 ? .095:.057;
      const d=st.s-off*(st.dir || 1)-st.listenS;
      const gain=profile.slack*.36/(1+(d*d+lat*lat)/70);
      if(gain>.008) this.hit('slack',gain,delay,runIn?1.09:.91,this.ext,(st.panScale || 0)*Math.tanh(d/8));
    }
  }
  trackImpacts(st,v,lat,dt) {
    const s=st.s, ps=this.prevS, dir=st.dir || 1;
    this.prevS=s;
    if(ps==null || s==null || Math.abs(s-ps)>20 || s===ps || v<.18) return;
    const power=Math.min(1,v/14)**.67*(.62+.38*Math.min(1,v/30));
    const listen=st.listenS ?? s-10;
    let n=0;
    for(const {off,profile} of this.axles) {
      const x=s-dir*off;
      if(Math.abs(x-listen)>60) continue;
      contacts(this.trackCfg,ps-dir*off,x,(kind,at,frac,level)=>{
        const ds=at-listen, dist=Math.hypot(ds,lat);
        const gain=level*profile.impact*power/(1+dist*dist/61);
        if(gain<.006 || n>=24 || v>50 && Math.random()*(4*v-150)>50) return; // not more knocks a second than at 180 km/h
        const pan=(st.panScale || 0)*ds/(dist+2);
        const delay=frac*Math.min(dt,.065)+dist/343;
        const rate=kind.startsWith('deck-') ? 1 : profile.pitch*(.91+Math.min(.18,v/180));
        this.hit(kind,gain,delay,rate,this.ext,pan);
        if (kind==='joint' || kind.startsWith('deck-')) {
          // A brighter second contact from the opposite rail and a
          // staggered, softer knock transmitted through the bogie.
          this.hit('weld',gain*.46,delay+.005,rate*1.32,this.ext,pan);
          if(profile.rattle>.5) this.hit('rattle',gain*.16,delay+.046,rate,this.ext,pan);
        }
        if(kind==='cross') this.hit('joint',gain*.42,delay+.58/v,rate*1.14,this.ext,pan);
        n++;
      });
    }
  }
  // Keep the passing locomotive separate from its longer rolling noise.
  updateOthers(dt,st) {
    let roar=0,low=0,lead=null;
    for(const o of st.others || []) {
      const kv=Math.min(1,o.v/30)**.9, a=1/(1+o.d*o.d/260);
      roar+=kv*a*.35; low+=kv*a*.3;
      if(!lead || o.dLoco<lead.dLoco) lead=o;
    }
    const dop=343/(343-clamp(lead?.radial || 0,-96,96));
    const eng=lead ? .12/(1+lead.dLoco**2/400) : 0;
    this.freq(this.otherPan.pan,clamp(lead?.pan || 0,-.85,.85),.068);
    this.freq(this.oRoar.fl.frequency,420*dop+6*(lead?.v || 0),.15);
    this.set(this.oRoar.g,this.left(.25)*Math.min(.5,roar),.15);
    this.set(this.oLow.g,this.left(.5)*Math.min(.5,low),.15);
    if(this.rec) { this.set(this.beds.other.g,Math.min(.6,roar*1.8),.15); this.freq(this.beds.other.s.playbackRate,clamp((.76+.0095*(lead?.v || 0))*dop,.6,1.5),.12); }
    this.freq(this.oEng.fl.frequency,(lead?.diesel ? 182 : 120)*dop,.08);
    this.set(this.oEng.g,eng*(lead?.diesel ? 1.65 : .75),.09);
    const order=ELECTRIC[lead?.model]?.k1 || 22;
    this.freq(this.oTone.o.frequency,(lead?.diesel ? 91 : order*(lead?.v || 0))*dop,.08);
    this.set(this.oTone.g,eng*(lead?.diesel ? .185 : .047),.09);
    this.otherHornT-=dt;
    if(lead?.radial>0 && lead.v>6 && lead.dLoco<700 && this.otherHornT<=0) {
      this.otherHornT=8+Math.random()*14;
      if(Math.random()<.6) this.hornBlast(lead.horn || [311,370,466],.9+Math.random()*1.2,.22/(1+lead.dLoco**2/9000),dop);
    }
  }
  click(delay) { this.hit('joint', 0.28, delay); }
  beep(f, dur, vol) { const c = this.ctx; if (!c) return; const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = f; const t = c.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur); }
  // air horn: each tone a slightly detuned pair of harmonic voices through the bell's resonance, with the pitch
  // scooping up as the air builds and a breath of air noise
  hornVoice(freqs, gain, pitch = 1, bus=this.otherPan) {
    if (this.rec) { // the two-tone horn of an Indian engine, set to this engine's own pitch; the note rises as the air comes in
      const h = this.rec.voice('horn', bus), t = this.ctx.currentTime, r = freqs[0] * pitch / h.info.f; h.s.playbackRate.setValueAtTime(r * .95, t); h.s.playbackRate.exponentialRampToValueAtTime(r, t + .14);
      h.g.gain.setValueAtTime(0, t); h.g.gain.linearRampToValueAtTime(gain * HORN, t + .08); return { g: h.g, os: [h.s] };
    }
    const c = this.ctx, t = c.currentTime, g = c.createGain(), bell = c.createBiquadFilter(), lp = c.createBiquadFilter(); bell.type = 'peaking'; bell.frequency.value = freqs[0] * 2.2 * pitch; bell.gain.value = 9; bell.Q.value = 1.2;
    lp.type = 'lowpass'; lp.frequency.value = 3200; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.09);
    bell.connect(lp); lp.connect(g); g.connect(bus);
    const os = [];
    for (const f of freqs) for (const [type, det, a] of [['sine', -3,.91], ['triangle', 5,.46]]) {
      const o = c.createOscillator(), og = c.createGain(); o.type = type; o.detune.value = det; og.gain.value = a / freqs.length;
      if(type==='sine') o.setPeriodicWave(this.wave([1,.54,.29,.23,.15,.13,.11,.055]));
      o.frequency.setValueAtTime(f * pitch * .956, t); o.frequency.exponentialRampToValueAtTime(f * pitch, t + 0.12);
      o.connect(og); og.connect(bell); o.start(t+.018*freqs.indexOf(f)); os.push(o);
    }
    const n = c.createBufferSource(); n.buffer = this.whiteBuf; n.loop = true; const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2500; nf.Q.value = 0.8; const ng = c.createGain(); ng.gain.value = 0.25 / freqs.length;
    n.connect(nf); nf.connect(ng); ng.connect(bell); n.start(t, Math.random()); os.push(n);
    return { g, os };
  }
  hornOn(freqs) {
    if (!this.ctx || this.horn) return;
    this.horn = this.hornVoice(freqs || [311, 370, 466], .18,1,this.hornBus);
  }
  hornOff() { if (!this.horn) return; const { g, os } = this.horn, t = this.ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.07); os.forEach((o) => { for (const x of [o]) { try { x.frequency && x.frequency.setTargetAtTime(x.frequency.value * 0.96, t, 0.1); } catch (e) {} } o.stop(t + 0.5); }); this.horn = null; }
  hornBlast(freqs, dur, gain, pitch) { if (!this.ctx || gain < 0.01) return; const h = this.hornVoice(freqs, gain, pitch), t = this.ctx.currentTime; h.g.gain.setTargetAtTime(0, t + dur, 0.08); h.os.forEach((o) => o.stop(t + dur + 0.6)); }
  chime() { if (!this.ctx) return; [784, 659, 523].forEach((f, i) => { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f; const t = c.currentTime + i * 0.45; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1); }); }
  whistle() { if (!this.ctx) return; const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'sine'; o.frequency.value = 2900; const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 28; lg.gain.value = 120; lfo.connect(lg); lg.connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.08, t + 0.05); g.gain.setValueAtTime(0.08, t + 0.9); g.gain.linearRampToValueAtTime(0, t + 1.1); o.connect(g); g.connect(this.master); o.start(t); lfo.start(t); o.stop(t + 1.2); lfo.stop(t + 1.2); }
  // birds by day and crickets after dark, heard when the train is slow or standing: short, irregular calls, never a held tone
  updateNature(dt, st, v, cab) {
    const N = st.nature; if (!N) return;
    const quiet = Math.max(0, 1 - v / 16) * (cab ? 0.35 : 1) * (st.tunnel ? 0 : 1) * (1 - Math.min(1, (st.rain || 0) * 1.6)) * (1 - 0.6 * (st.station || 0));
    this.birdT = (this.birdT ?? 2) - dt; this.cricketT = (this.cricketT ?? 1) - dt;
    if (this.birdT <= 0) { this.birdT = 1.2 + Math.random() * 5 / Math.max(0.2, N.birds); if (quiet > 0.08 && N.night < 0.4 && N.birds > 0) this.birdCall(quiet * 0.028 * (0.4 + Math.random() * 0.6)); }
    if (this.cricketT <= 0) { this.cricketT = 0.55 + Math.random() * 0.9; if (quiet > 0.08 && N.night > 0.6 && N.birds > 0) this.cricket(quiet * 0.009 * (0.4 + Math.random() * 0.6)); }
  }
  chirpVoice(gain, pan) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); p.pan.value = pan; g.gain.value = 0; o.type = 'sine'; o.connect(g); g.connect(p); p.connect(this.ambience); o.onended = () => { o.disconnect(); g.disconnect(); p.disconnect(); };
    return { o, note: (t, d, f0, f1, k = 1) => { o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * k, t + d * 0.3); g.gain.linearRampToValueAtTime(0, t + d); } }; }
  birdCall(gain) {
    const V = this.chirpVoice(gain, Math.random() * 1.6 - 0.8), q = Math.random(), R = (a, b) => a + Math.random() * (b - a); let t = this.ctx.currentTime + 0.02; const t0 = t;
    if (q < 0.4) { const f = R(2500, 3500), n = 2 + Math.floor(R(0, 5)); for (let i = 0; i < n; i++) { V.note(t, R(0.05, 0.09), f * R(0.94, 1.06), f * R(1.12, 1.4), R(0.6, 1)); t += R(0.1, 0.2); } }            // bulbul / sparrow chatter
    else if (q < 0.7) { const f = R(1700, 2300), n = 3 + Math.floor(R(0, 3)); for (let i = 0; i < n; i++) { const up = i % 2; V.note(t, R(0.08, 0.15), f * (up ? 1.3 : 1), f * (up ? 1 : 1.22), R(0.6, 1)); t += R(0.14, 0.26); } }      // myna
    else if (q < 0.88) { const f = R(520, 600); for (let i = 0; i < 3; i++) { V.note(t, i === 1 ? 0.3 : 0.17, f * 1.05, f * 0.93, 1.3); t += i === 1 ? 0.42 : 0.26; } }                                                              // dove
    else { let f = R(760, 840); const n = 3 + Math.floor(R(0, 3)); for (let i = 0; i < n; i++) { V.note(t, 0.24, f, f * 1.38, 0.5 + 0.14 * i); t += 0.62; f *= 1.045; } }                                                               // koel, rising
    V.o.start(t0); V.o.stop(t + 0.3);
  }
  cricket(gain) { const V = this.chirpVoice(gain, Math.random() * 1.8 - 0.9), f = 4100 + Math.random() * 700, n = 3 + Math.floor(Math.random() * 3); let t = this.ctx.currentTime + 0.02; V.o.start(t); for (let i = 0; i < n; i++) { V.note(t, 0.024, f, f * 0.985); t += 0.042; } V.o.stop(t + 0.05); }
  thunder() { if (!this.ctx) return;
    if (this.rec) { const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), l = this.rec.claps; s.buffer = l[Math.random() * l.length | 0]; s.playbackRate.value = .85 + Math.random() * .25; g.gain.value = .75 + Math.random() * .35; s.connect(g); g.connect(this.ambience); s.start(c.currentTime + Math.random() * 1.2); return; }
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; const g = c.createGain(), t = c.currentTime; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + 3.5); s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 3.6); }
  setAnnouncementMode(mode) { this.pa.setMode(mode); }
  announce(kind, data = {}, opts = {}) {
    return this.pa.announce(kind, data, opts);
  }
  silence() {
    if (this.pa) this.pa.clear(); if (!this.ctx) return;
    for (const n of [this.roll, this.wind, this.rain, this.crowd, this.rumble, this.hiss, this.boom, this.ring, this.squeal, this.squeal2, this.brakeSq, this.brakeGrind, this.comp, this.oRoar, this.oLow, this.oEng, this.oTone, this.applyHiss,this.airHiss,this.coachAir,this.generator,this.generatorNoise,this.fittings,...this.railStereo]) if (n) this.set(n.g, 0, 0.2);
    if (this.beds) for (const b of Object.values(this.beds)) this.set(b.g, 0, .2);
    if (this.engBus) this.set(this.engBus, 0, 0.3); this.set(this.compDepth, 0, 0.2);
    this.cancelHits();
    this.set(this.hornBus,0,.04);
    this.set(this.echoWet,0,.06);
    this.hornOff(); this.prevS=null; this.prevBrake=null;
  }
}
