import { loadReal } from '../world/real.js';
import { soundVehicles, railBridges } from './railSound.js';
import { setDestination, disposeDestination } from '../trains/coachBoards.js';
// A driving session: world + train + physics + railway rules (signals with Kavach SPAD protection,
// speed limits, station stops and dwell, level-crossing horns, timetable) + mission scoring.
import { crowd, dressAnimal, MODE as CMODE } from '../world/creatures.js';
import { THREE, V3, clamp, lerp } from '../lib/util.js';
import { World } from '../world/world.js';
import { speedLimitAt } from '../world/route.js';
import { WEATHER } from '../world/sky.js';
import { buildConsist, TRAINS, FORMATIONS } from '../trains/database.js';
import { TrainOnTrack, TrainPhysics } from './train.js';
import { CameraRig } from './camera.js';
import { PREFAB, VC } from '../world/props.js';
import { OPTIONAL_TEXT } from './missions.js';
import { RailwayNetworkManager } from '../rail/network.js';
import { TrainTrafficManager } from '../rail/traffic.js';
import { readFormation, formationChanged, planStop, evaluateStop, approach, platformFace, STOP_CONFIG } from './stopping.js';
import { TrackGuide } from './trackGuide.js';
import { CAST, personNamed } from '../world/folk.js';

const fmt = (sec) => { sec = ((sec % 86400) + 86400) % 86400; const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = Math.floor(sec % 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; };
export { fmt };
export class Session {
  constructor(app, opts) {
    this.app = app; this.o = opts; this.mission = opts.mission || null; this.attract = !!opts.attract;
    const scene = app.scene;
    this.world = new World(scene, app.renderer, opts.route, { s: opts.resume?.s, from: opts.mission ? opts.mission.from : opts.from || 0 });
    const W = this.world, R = W.route;
    this.consist = buildConsist(opts.formation, { loco: opts.loco, locoLivery: opts.locoLivery, livery: opts.livery, maxCars: opts.maxCars, custom: opts.custom });
    const f = FORMATIONS[opts.formation] || this.consist.formation;
    this.tr = this.consist.traction; this.test = !!this.tr.test; // a test run: no limits, no signal at danger, no points lost (B28)
    this.train = new TrainOnTrack(this.consist, W.path, scene);
    const baseCarsN = f && f.cars ? f.cars.length : 16;
    const physMass = f && f.trainset === 'vb' ? Math.round(430 * (this.consist.vehicles.length / Math.max(1, baseCarsN))) : this.consist.mass;
    this.phys = new TrainPhysics(this.tr, physMass);
    this.layout = W.layout; this.stations = W.layout.stations;
    const m = this.mission;
    this.service = this.test ? null : opts.service || R.service || null;
    this.stopConfig = { ...STOP_CONFIG, ...opts.stopping };
    this.refreshStops();
    if (!this.attract) this.guide = new TrackGuide(scene, W.path);
    this.fromIdx = m ? m.from : opts.from || 0; this.toIdx = m ? m.to : (opts.to ?? (this.stations.length - 1));
    this.boardMaterial = setDestination(this.train.vehicles, this.stations[this.fromIdx], this.stations[this.toIdx]);
    this.scheduledMode = !m && !this.test && Array.isArray(R.scheduledStopIndices) && R.scheduledStopIndices.length > 0;
    this.required = m ? [...m.stops, m.to] : this.scheduledMode ? R.scheduledStopIndices.filter((idx) => idx > this.fromIdx && idx <= this.toIdx) : [this.toIdx];
    if (this.scheduledMode && !this.required.includes(this.toIdx)) this.required.push(this.toIdx);
    this.extraLimits = (m && m.extraLimits) || [];
    const start = this.stations[this.fromIdx];
    this.s = this.attract ? 3320 : Math.max((W.net?.lo ?? 0) + this.train.length + 2, start.stop); this.prevS = this.s;
    const back = opts.resume ? this.resumePoint(opts.resume) : null; if (back) this.s = this.prevS = back.s;
    this.weather = opts.weather || (m ? m.weather : R.weather); this.hours = opts.time ?? (m ? m.time : R.time); if (opts.resume) this.hours = (opts.resume.clock / 3600) % 24; else if (!m) this.hours = W.hourOf(this.hours);
    W.setTime(this.hours, this.weather);
    W.sky.onThunder = () => app.audio.thunder();
    this.clock = this.hours * 3600; this.elapsed = 0; this.departAt = this.test ? 0 : 6;
    this.skipped = new Set();
    this.jumpCount = 0;
    this.stopState = new Map(); // station index -> {arrived, dwell, done, accuracy, time}
    if (back) { // the drive goes on after the graphics were taken away: same clock, same stops made
      const q = opts.resume; this.clock = q.clock; this.elapsed = q.elapsed; this.departAt = Math.min(q.elapsed, q.departAt); this.jumpCount = q.jumpCount || 0; for (const i of q.skipped || []) this.skipped.add(i);
      for (const [i, ss] of q.stops || []) if (ss.done) this.stopState.set(i, ss); this.originAnnounced = this.startFlashed = true;
    }
    this.holds = new Map(); this.events = []; this.violations = []; this.hornLog = new Set(); this.hornedLC = new Set(); this.passedLC = new Set();
    this.overspeedT = 0; this.ebUsed = 0; this.failed = null; this.finished = false; this.toast = []; this.announced = new Set();
    this.controls = { throttle: 0, brake: 0, eb: false, horn: false, reverser: 1, handbrake: false };
    this.rig = new CameraRig(app.camera, app.renderer.domElement); this.rig.setMode(this.attract ? 'side' : ['aerial','entrance'].includes(opts.initialView) ? opts.initialView : (app.save.data.settings.cam || 'follow'));
    this.schedule = back && opts.resume.schedule || this.makeSchedule(); if (back && opts.resume.violations) this.violations = opts.resume.violations;
    if (m && m.obstacle) this.makeObstacle(m.obstacle);
    W.preload(this.s);
    // living railway: the network's dispatcher, AI trains and signalling (the player's train is one of the trains)
    this.traffic = new TrainTrafficManager(this, back ? { ...opts, approachIndex: back.next } : opts); W.carsAfar = () => this.traffic.carsAfar();
    if (back) { this.traffic.player.holdsTaken = opts.resume.holds || 0; this.traffic.dispatcher.tick(); W.net.update(); this.computeAspects(); }
    this.train.lat = (s) => this.traffic.player.latAt(s);
    this.train.place(this.s, 0);
    this.train.setLights(true, W.night);
    this.phys.brake = 0.5; this.phys.brakeApplied = 0.5; this.controls.brake = 0.5;
    this.attractT = 0;
    app.audio.init && null;
    this.audioSetup();
  }
  // What is needed to go on with this drive after the page had to be loaded again (see resume in main.js)
  snapshot() {
    const flat = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v === null || typeof v !== 'object' && typeof v !== 'function'));
    return { s: this.s, clock: this.clock, elapsed: this.elapsed, departAt: this.departAt, jumpCount: this.jumpCount, skipped: [...this.skipped], stops: [...this.stopState].map(([i, ss]) => [i, flat(ss)]), schedule: this.schedule.map(flat), violations: this.violations.map((v) => v && typeof v === 'object' ? flat(v) : v), holds: this.traffic.player.holdsTaken, weather: this.weather };
  }
  // Where the train stands again: the same place on the open line. Inside a station the platform road it held is gone, so it
  // waits before the home signal if it still has to call there, or stands clear beyond it. null: it had not left yet
  resumePoint(q) {
    const L = this.train.length, from = this.stations[this.fromIdx], done = new Map(q.stops || []); let s = q.s;
    if (!(s > from.stop + 60)) return null; if (s < from.s1 + 60 + L) s = from.s1 + 60 + L;
    for (let i = this.fromIdx + 1; i <= this.toIdx; i++) {
      const st = this.stations[i], a = st.homeS - 160, b = st.s1 + 60 + L; if (s <= a || s >= b) continue;
      const ss = done.get(i); if (i < this.toIdx && ((ss && ss.done) || !this.required.includes(i))) s = Math.min(b, Math.max(a, this.stations[i + 1].homeS - 160)); else s = Math.max(a, from.stop);
      break;
    }
    const next = this.stations.findIndex((st, i) => i > this.fromIdx && i <= this.toIdx && st.stop > s); return { s, next: next < 0 ? this.toIdx : next };
  }
  // ground height under a world point (projects onto the line to get track-frame coordinates)
  groundAtWorld(p) {
    const P = this.world.path, q = P.at(this.s, {}), fx = Math.cos(q.h), fz = Math.sin(q.h);
    const ds = (p.x - q.x) * fx + (p.z - q.z) * fz, s = clamp(this.s + ds, 0, P.length - 1), r = P.at(s, {});
    const d = -(p.x - r.x) * Math.sin(r.h) + (p.z - r.z) * Math.cos(r.h);
    return this.world.ground.height(s, d);
  }
  refreshStops() {
    const t = this.train, previous = t.formation;
    const atOrigin = this.traffic && Math.abs(this.s-this.stations[this.fromIdx].stop)<.01 && !this.phys.v;
    const f = t.formation = readFormation(t.vehicles, t.dir);
    // Keep the network's standard boards available to AI traffic.
    this.stations = this.layout.stations.map(st => {
      const plan = planStop(st, f, this.service || this.consist.formation, this.stopConfig);
      return {...st, plan, stop:plan.target};
    });
    if (!this.traffic) return;
    if (atOrigin) this.prevS = this.s = Math.max((this.world.net?.lo ?? 0) + f.length + 2, this.stations[this.fromIdx].stop);
    for (const c of previous?.cars || []) if (!t.vehicles.includes(c.vehicle)) t.root.remove(c.vehicle.group);
    for (const v of t.vehicles) if (v.group.parent !== t.root) t.root.add(v.group);
    t.offsets = f.cars.map(c => c.offset);
    this.traffic.player.length = this.consist.length = t.length = f.length;
    const mass = t.vehicles.reduce((sum,v) => sum + v.mass, 0);
    this.phys.massT *= mass / this.consist.mass;
    this.consist.mass = mass;
    t.lat = s => this.traffic.player.latAt(s);
    this.settling = null;
    for (const [i,ss] of this.stopState) if (!ss.done) {
      this.world.stations.get(i)?.endBoarding();
      this.stopState.delete(i);
    }
    disposeDestination(this.boardMaterial);
    this.boardMaterial = setDestination(t.vehicles, this.stations[this.fromIdx], this.stations[this.toIdx]);
    this.audioSetup();
  }
  faceAt(i) {
    const {player,stations} = this.traffic;
    const st = this.stations[i], ln = player.stationLines.get(i), pf = stations.platformOf(player,i) || st.lines?.pf[ln] || Number(ln?.slice(1));
    return platformFace(this.stations[i], pf);
  }
  updateGuidance(dt, grade, adhesion, limit) {
    const origin = this.stations[this.fromIdx];
    const starting = Math.abs(this.s-origin.stop) <= this.stopConfig.acceptable && !this.phys.v;
    const st = starting ? origin : this.stations.find((x,i) => i > this.fromIdx && i <= this.toIdx &&
      (!(this.mission || this.scheduledMode) || this.required.includes(i)) &&
      !this.skipped.has(i) && !this.stopState.get(i)?.done && (this.overrun(x) > this.s || i === this.toIdx));
    this.guidance = null;
    // Fixed station signs remain available on AI lines. On our face the
    // train-specific markers own the exact positions and the visibility toggle.
    const nextFace = st && this.faceAt(st.index);
    const stationAPI = st && this.world.stations.get(st.index);
    if (stationAPI !== this.signStation || nextFace?.pf !== this.signPF) {
      for (const sign of this.replacedSigns || []) sign.visible = true;
      this.signStation = stationAPI;
      this.signPF = nextFace?.pf;
      this.replacedSigns = stationAPI && nextFace ? [
        stationAPI.stopBoards?.get(nextFace.pf),
        stationAPI.cgs?.find(f => f.pf === nextFace.pf)?.group
      ].filter(Boolean) : [];
      for (const sign of this.replacedSigns) sign.visible = false;
    }
    if (!st) { this.settling = null; this.guide.clear(); return; }
    const i = st.index, plan = st.plan, face = nextFace, api = stationAPI;
    // where the train runs through, nothing asks for a stop. One may still halt there: the guide comes once the driver is slow and off power
    if (!starting && !this.calls(i) && i !== this.toIdx && !this.stopState.has(i)) { const k = Math.abs(this.phys.v) * 3.6; this.halting = this.controls.throttle < 0.02 && k < (this.halting === i ? 60 : 45) ? i : -1; if (this.halting !== i) { this.settling = null; this.guide.clear(); return; } }
    const r = evaluateStop(plan, this.s, this.phys.v, face, this.train.lat);
    const g = approach(plan, r, this.phys, grade, adhesion, limit, this.nextSignal());
    if (g.remaining > Math.max(g.range + 100, st.stop-st.s0+240)) { this.settling = null; this.guide.clear(); return; }
    if (starting) {
      g.status = plan.short ? 'Short platform' : 'Departure';
      g.color = r.aligned ? 'green' : 'red';
    } else if (!this.failed) {
      let ss = this.stopState.get(i);
      const off = !r.operational && r.standing && (this.calls(i) || i === this.toIdx); // stopped, but not at the board
      if (!r.operational && !off) {
        this.settling = null;
        // standing with most of the train outside: say what is missing
        const short = r.stationary && this.calls(i) && this.s > st.s0 && r.error < 0; this.shortT = short ? (this.shortT || 0) + dt : 0;
        if (this.shortT > 6 && this.shortT - dt <= 6) this.flash(`Move up ${Math.round(r.abs)} m to the stop board`, 'info');
        if (ss?.arrived && !ss.done && !this.finished) {
          api?.endBoarding();
          this.stopState.delete(i);
          this.toast = this.toast.filter(t => t.stopIndex !== i);
          this.flash('Halt interrupted · Stop again', 'bad');
        }
      } else {
        if (this.settling?.plan !== plan || !!this.settling.wait !== off) {
          this.settling = {plan, t:0, wait:0};
          if (off && !ss) this.flash(`Stopped ${r.abs.toFixed(1)} m ${r.error > 0 ? 'past' : 'before'} the board · ${r.open ? 'Wait for the doors' : 'Wait'}, or ${r.error > 0 ? 'set back' : 'move up'} for full points`, 'info');
        }
        const q = this.settling; q.t += dt; q.wait = off ? this.controls.reverser < 0 ? plan.config.setBack ?? 25 : plan.config.offMark ?? 10 : 0;
        if (!ss && q.t >= (q.wait || plan.config.settle)) {
          ss = {arrived:true, done:false, dwell:0, accuracy:r.error, time:this.clock,
            grade:r.grade, points:r.points, boarding:r.board || r.open};
          this.stopState.set(i,ss);
          this.flash(r.grade + ' · ' + r.abs.toFixed(2) + ' m' + (plan.short ? ' · No boarding' : off && ss.boarding ? ' · Doors open' : ''), r.aligned ? 'good' : 'bad');
          this.toast.at(-1).stopIndex = i;
          if (ss.boarding) api?.board(face.line, this.train);
        }
        if (ss && !ss.done) {
          ss.dwell += dt;
          if (ss.dwell >= this.haltTime(i)) {
            ss.done = true;
            api?.endBoarding();
            this.app.audio.whistle();
            this.flash((ss.boarding ? 'Boarding' : 'Halt') + ' complete · ' + (this.controls.eb ? 'Release the emergency brake' : 'Check starter signal'), 'good');
          }
        }
      }
    }
    this.guidance = {...g,plan,face,starting,open:r.open,wait:this.settling?.wait && !this.stopState.has(i) ? Math.max(1,Math.ceil(this.settling.wait-this.settling.t)) : 0};
    this.guide.update(this.app.save.data.settings.stopGuide !== false ? this.guidance : null);
  }
  // Stop on the approach side of the home signal. The driver still has
  // to obtain a route, enter the assigned platform and make the stop.
  skipOptions() {
    if (this.attract || this.bench || this.finished || this.failed) return [];
    const out = [];
    for (let i=this.fromIdx+1; i<=this.toIdx; i++) {
      const st = this.stations[i];
      const s = Math.min(st.homeS-160, st.stop-1000);
      if (s < this.s+50 || s <= this.stations[i-1].s1+60 || this.stopState.has(i) || this.skipped.has(i)) continue;
      const call = this.calls(i);
      out.push({i, s, name:st.name, code:st.code, approach:st.stop-s, call});
    }
    return out;
  }
  skipToStation(index) {
    const target = this.skipOptions().find(x => x.i === index);
    if (!target) return false;
    const W = this.world, before = this.s, oldTraffic = this.traffic;
    if (W.land && !W.land.ready(target.s)) { if (this.fetching) return true; this.fetching = true; this.flash('Reading the map of ' + target.name + '…', 'info'); loadReal(W.route, target.s).then(() => { this.fetching = false; if (this.world === W && !W.disposed) this.skipToStation(index); }, () => { this.fetching = false; this.flash('The map there could not be loaded. Try again.', 'bad'); }); return true; }
    // Rebuild the dispatcher's view at the new time. Reusing reservations
    // could put an AI train on top of the player or keep a starter locked.
    this.recentre(target.s);
    W.preload(target.s);
    const net = new RailwayNetworkManager(W.route, W.path, W.layout);
    const speed = this.scheduleSpeed();
    let seconds = this.runTime(before, target.s, speed);
    for (let i=this.fromIdx+1; i<index; i++) {
      const ss = this.stopState.get(i);
      if (ss?.done || this.skipped.has(i)) continue;
      if (ss?.arrived) {
        W.stations.get(i)?.endBoarding();
        // Preserve the player's actual stop and end the remaining dwell.
        ss.done = true;
        seconds += Math.max(0, 30-ss.dwell);
      } else if (this.stations[i].stop >= before-60) {
        this.skipped.add(i);
        if (this.required.includes(i)) seconds += 75;
      }
    }
    this.jumpCount++;
    this.clock += seconds;
    this.elapsed += seconds;
    this.hours = (this.clock/3600)%24;
    W.setTime(this.hours, this.weather);
    this.originAnnounced = this.startFlashed = true;
    this.departAt = Math.min(this.elapsed,this.departAt);
    if (this.obstacle && this.obstacle.s <= target.s) {
      this.app.scene.remove(this.obstacle.g);
      this.obstacle = null;
    }
    this.app.audio.silence();
    this.guide.clear();
    this.guidance = this.settling = null;
    this.toast.length = 0;
    this.overspeedT = 0;
    this.s = this.prevS = target.s;
    this.phys = new TrainPhysics(this.tr, this.phys.massT);
    this.phys.brake = this.phys.brakeApplied = .65;
    Object.assign(this.controls,{throttle:0,brake:.65,eb:false,horn:false,reverser:1,handbrake:false});
    oldTraffic.dispose();
    W.net = W.ground.net = net;
    this.traffic = new TrainTrafficManager(this, {...this.o, approachIndex:index});
    this.traffic.player.holdsTaken = oldTraffic.player.holdsTaken;
    this.traffic.dispatcher.tick();
    net.update();
    this.computeAspects();
    this.train.place(this.s,0);
    this.train.setLights(this.train.lights,W.night);
    // The sky and terrain stream around the camera before the usual rig
    // update. Move both now so the first frame shows the new location.
    this.train.vehicles[0].group.updateWorldMatrix(true,false);
    this.rig.sm = null;
    this.rig.blendT = 1;
    this.updateCamera(0);
    this.audioSetup();
    this.flash(target.name+' · Brakes applied. Check the signal.', 'info');
    return true;
  }
  // Far from the zero point the graphics card draws the track on steps of a centimetre and more (see centre in route.js). A jump along the line takes
  // the zero point with it. On a long run without one it follows while the train stands, past 131 km at once: the surroundings are built anew, which
  // takes a moment.
  recentre(s, far) {
    const m = this.world.recentre(s, far); if (!m) return false;
    this.rig.move(...m); if (this.obstacle) { this.obstacle.g.position.x += m[0]; this.obstacle.g.position.z += m[1]; } this.guide?.clear(); return true;
  }
  followFar(dt) {
    if (this.attract || this.bench || (this.farT = (this.farT || 0) + dt) < 2) return; this.farT = 0;
    const halt = [...this.stopState.values()].some((q) => q.arrived && !q.done), still = this.phys.v < 0.02 && !halt && !this.settling;
    if (this.recentre(this.s, still ? 90000 : 131000)) this.world.preload(this.s);
  }
  // seconds from a to b at the average speed v, with the time lost where only a slow run is allowed
  runTime(a, b, v) { let t = (b - a) / v; for (const l of this.layout.limits) { const w = l.v / 3.6 * 0.85, d = Math.min(b, l.s1) - Math.max(a, l.s0); if (d > 0 && w < v) t += d / w - d / v; } return t; }
  scheduleSpeed() {
    return Math.min(this.world.route.lineSpeed, this.tr.vmax) / 3.6 * (this.consist.formation.category === 'freight' ? .62 : .74);
  }
  makeSchedule() {
    const out = [], vavg = this.scheduleSpeed(); let t = this.clock + this.departAt + 20, s = this.stations[this.fromIdx].stop;
    const stopsSet = new Set(this.required);
    for (let i = this.fromIdx + 1; i <= this.toIdx; i++) {
      const st = this.stations[i];
      t += this.runTime(s, st.stop, vavg) + (stopsSet.has(i) ? 45 : 0);
      if (stopsSet.has(i) || i === this.toIdx) out.push({ idx: i, due: t, name: st.name });
      if (stopsSet.has(i)) t += 30;
      s = st.stop;
    }
    return out;
  }
  makeObstacle(s) {
    const g = new THREE.Group(); const p = this.world.path.world(s, 0, 0);
    // the obstacle event: stray cattle wandering on the line (rigged creature models)
    for (const [k, i] of [['buffalo', 0], ['cow', 1], ['cow', 2]]) { const r = () => Math.random(); g.add(crowd(k, [{ x: i * 2.5 - 2.5, y: 0.2, z: (i - 1) * 1.2, yaw: 1.2 + i, mode: i === 1 ? CMODE.walk : CMODE.graze, phase: i * 3, ...dressAnimal(r, k) }])); }
    g.position.set(p.x, p.y - 0.2, p.z); g.rotation.y = -p.h; this.app.scene.add(g);
    this.obstacle = { s, g, cleared: false, stoppedT: 0, off: 0 };
  }
  limitAt(s) { if (this.test) return this.tr.vmax; let v = speedLimitAt(this.world.route, this.layout, s); for (const l of this.extraLimits) if (s >= l.s0 && s <= l.s1) v = Math.min(v, l.v); if (this.traffic) v = Math.min(v, this.traffic.player.secLimitAt(s)); return Math.min(v, this.tr.vmax); }
  trainLimit() { if (this.test) return this.tr.vmax; const head = this.s, tail = this.s - this.train.length; let v = this.limitAt(head); for (const l of [...this.layout.limits, ...this.extraLimits]) if (l.s1 > tail && l.s0 < head) v = Math.min(v, l.v); if (this.traffic) for (const sec of this.traffic.player.occ) v = Math.min(v, sec.vmax); return Math.min(v, this.world.route.lineSpeed, this.tr.vmax); }
  nextLimit() {
    if (this.test) return null;
    let best = null; for (const l of [...this.layout.limits, ...this.extraLimits]) if (l.s0 > this.s && l.s0 - this.s < 2500 && (!best || l.s0 < best.s0)) best = l;
    // turnouts and loop lines on the route the signalman has set
    if (this.traffic) { const cur = this.trainLimit(); for (const sec of this.traffic.player.path) if (sec.s0 > this.s && sec.s0 - this.s < 2500 && sec.vmax < cur && (!best || sec.s0 < best.s0)) { best = { s0: sec.s0, v: sec.vmax }; break; } }
    return best;
  }
  // how long the train halts at station i, and how long until that halt is over (null: it does not stand there yet)
  haltTime(i) { const h = this.stations[i]?.halt; return h ? clamp(h*3,15,25) : 20; }
  haltLeft(i) {
    const ss = this.stopState.get(i), q = this.settling; if (ss?.arrived) return ss.done ? 0 : Math.max(0, this.haltTime(i) - ss.dwell);
    return q && q.plan === this.stations[i]?.plan ? Math.max(0, (q.wait || 0) - q.t) + this.haltTime(i) : null;
  }
  // from here on a train has run past station st: its engine has left the platform, and 60 m past the board at least
  overrun(st) { return Math.max(st.stop + 60, st.s1); }
  watchMissed(st, i) {
    const e = this.overrun(st); if (!(this.mission || this.scheduledMode) || !this.calls(i) || i === this.toIdx || !(this.prevS < e && this.s >= e) || this.stopState.get(i)?.arrived) return;
    (this.missed ||= new Set()).add(i); this.violate('missed', `Missed scheduled stop at ${st.name}`, 300);
  }
  // does this train call at station i? Announcement, display, stopping guide and signalman all ask here
  calls(i) { return this.required.includes(i) && !this.skipped.has(i); }
  // A station the train should run through, but the road is not clear yet: the stop at the signal is announced and shown as one
  watchSignalStop() {
    const i = this.stations.findIndex((st, k) => k > this.fromIdx && k < this.toIdx && this.s < st.s1 + 28 && !this.calls(k)), st = this.stations[i], was = this.signalStop;
    if (!st || this.s < st.s0 - 900 || this.stopState.has(i)) { this.signalStop = null; return; }
    if (this.traffic.through(i)) { if (was === i) { this.signalStop = null; if (this.s < st.s1) this.flash(`Signal clear · Run through ${st.name}`, 'good'); } return; }
    if (was === i || this.s < st.s0 - 450 && this.phys.v > 7) return;
    this.signalStop = i; this.flash(`Signal stop at ${st.name} · ${this.traffic.player.reason || 'Line ahead not clear yet'}`, 'info');
  }
  mustStop(i) { if (this.attract || this.skipped.has(i) || this.missed?.has(i)) return false; // a missed stop is over: the line opens again
    if (this.mission || this.scheduledMode) return this.required.includes(i) || i === this.fromIdx; const st = this.stopState.get(i); return !!(st && st.arrived && !st.done); }
  // signal heads show the network's aspects (R / Y / G) and junction route indicators
  computeAspects() {
    const net = this.world.net;
    for (const [id, api] of this.world.signals) { const sg = net.signals[id]; if (sg) api.set(sg.aspect, sg.feather); }
  }
  nextSignal() { const ns = this.traffic && this.traffic.player.nextSignal(); return ns ? { sig: ns.sig, aspect: ns.sig.aspect, dist: ns.dist } : null; }
  violate(kind, text, pts) { this.violations.push({ kind, text, pts, t: this.elapsed }); this.flash(text, 'bad'); }
  flash(text, tone = 'info') { this.toast.push({ text, tone, t: this.elapsed }); if (this.toast.length > 4) this.toast.shift(); }
  fail(reason) { if (this.failed || this.finished || this.bench) return; this.failed = reason; this.controls.eb = true; this.flash(reason, 'bad'); setTimeout(() => this.app.endSession(this.result()), 3500); }
  update(dt) {
    const W = this.world, c = this.controls, ph = this.phys, app = this.app; this.followFar(dt);
    this.elapsed += dt; this.clock += dt; this.hours = (this.clock / 3600) % 24; W.clock(this.hours); if (W.night !== this.dark) { this.dark = W.night; this.train.setLights(this.train.lights, W.night); }
    if (this.attract) this.autoDrive(dt);
    else if (formationChanged(this.train.formation, this.train)) this.refreshStops();
    if (this.test) { if (c.eb && !ph.eb) this.stopT = this.elapsed; if (c.eb && c.throttle > 0) { if (this.elapsed - this.stopT > 0.6) c.eb = false; else c.throttle = 0; } } // the power lever lets it go on; a finger still on the lever does not
    ph.throttle = c.throttle; ph.brake = c.brake; ph.reverser = c.reverser; ph.handbrake = c.handbrake;
    if (c.eb && !ph.eb && !this.test) this.ebUsed++;
    ph.eb = c.eb;
    const adhesion = (WEATHER[this.weather] || WEATHER.clear).adhesion;
    const grade = W.path.at(this.s - this.train.length / 2, {}).g;
    { const B = this.world.route.bankers, on = B && this.s > B[0] && this.s < B[1]; ph.help = (ph.help || 1) + ((on ? 2.7 : 1) - (ph.help || 1)) * Math.min(1, dt * 0.4); // engines pushing at the rear on the ghat, as every train has there
      if (on && !this.banked && !this.attract && !this.bench) { this.banked = true; this.flash('Ghat section: banking engines are pushing at the rear', 'info'); } }
    ph.step(dt, grade, adhesion);
    if (this.benchV !== undefined) ph.v = this.benchV; // benchmark: hold a constant speed
    this.prevS = this.s;
    const end = Math.min(W.path.length - 3, (W.net?.hi ?? 1e9) - 1.2); this.s = clamp(this.s + ph.v * dt, Math.max(0, W.net?.lo ?? 0) + this.train.length + 2, end);
    if (this.s >= end && ph.v > 0) { ph.v = 0; if (!this.attract && !this.finished) this.flash('End of track buffer', 'info'); else if (this.attract) this.s = this.stations[0].stop; }
    this.train.place(this.s, ph.v);
    this.train.vehicles[0].updateInstruments?.(ph);
    this.train.pantos(dt);
    const pfR = app.perf, tR = pfR ? pfR.t() : 0; const crossed = this.traffic.update(dt); if (pfR) pfR.add('rail', pfR.t() - tR);
    this.computeAspects();
    // SPAD / Kavach: any signal on the player's route passed at danger
    if (!this.attract && !this.test) for (const sg of crossed) if (sg.passAspect === 'R') { this.violate('spad', `Signal ${sg.number} passed at danger. Kavach applied emergency brakes.`, 1000); this.fail('Signal passed at danger'); }
    this.traffic.player.passSignals(crossed);
    // level crossings
    for (const api of W.crossings.values()) api.update(dt, this.s + Math.max(0, ph.v * 14 - 900), this.s - this.train.length, this.traffic.nearCrossing(api.lc.s));
    let bell = false;
    for (const lc of this.layout.crossings) {
      if (this.s > lc.s - 650 && this.s < lc.s && c.horn) this.hornedLC.add(lc.id);
      if (Math.abs(this.s - lc.s) < 350) bell = true;
      if (!this.passedLC.has(lc.id) && this.prevS < lc.s && this.s >= lc.s) { this.passedLC.add(lc.id); if (!this.hornedLC.has(lc.id) && !this.attract && !this.test) this.violate('horn', 'No horn before level crossing', 40); }
    }
    // overspeed
    const lim = this.trainLimit(), kmh = Math.abs(ph.v) * 3.6;
    if (!this.attract && kmh > lim + 4) { this.overspeedT += dt; if (this.overspeedT > 2.5) { this.violate('speed', `Overspeed: ${Math.round(kmh)} in a ${lim} km/h limit`, 60); this.overspeedT = -6; } } else if (this.overspeedT > 0) this.overspeedT = Math.max(0, this.overspeedT - dt);
    // stations: arrival, dwell, boarding, bilingual announcements
    if (!this.attract) { if (!this.test) this.watchSignalStop(); this.updateGuidance(dt, grade, adhesion, lim); }
    this.stations.forEach((st, i) => {
      if (!this.announced.has(i) && i > this.fromIdx && i <= this.toIdx && this.s > st.s0 - 900 && this.s < st.s0 && !this.attract) {
        const pfn = this.faceAt(i)?.pf;
        if (!pfn) return; // Wait for the dispatcher to assign a platform.
        const stop = this.calls(i); if (this.test && !stop && ph.v > 55) return; // gone before the voice has said half of it
        if (!stop && this.signalStop !== i && !this.traffic.through(i)) return; // "will pass" is said once the signals let it
        this.announced.add(i);
        app.audio.announce(stop || this.signalStop === i ? 'arrive' : 'pass', {
          number: this.service ? this.service.number : 'Special',
          name: this.service ? this.service.name : this.consist.formation.name,
          category: this.service ? this.service.category : '',
          platform: pfn,
          station: st.name,
          stationHi: st.hi || st.name,
        });
      }
      const ss = this.stopState.get(i);
      this.watchMissed(st, i);
    });
    if (this.elapsed > 1.8 && !this.originAnnounced && !this.attract) {
      this.originAnnounced = true;
      const st0 = this.stations[this.fromIdx];
      const pfn0 = this.traffic.stations.platformOf(this.traffic.player, this.fromIdx) || 1;
      if (evaluateStop(st0.plan,this.s,ph.v,this.faceAt(this.fromIdx),this.train.lat).board) app.audio.announce('boarding', {
        number: this.service ? this.service.number : (this.mission ? 'Express' : 'Special'),
        name: this.service ? this.service.name : this.consist.formation.name,
        category: this.service ? this.service.category : '',
        platform: pfn0,
        station: st0?.name || '',
        stationHi: st0?.hi || st0?.name || '',
      }, { force: true });
    }
    if (this.elapsed > this.departAt && !this.startFlashed) { this.startFlashed = true; if (!this.attract) { app.audio.whistle(); this.flash(this.test ? 'Test run · Power lever = speed you want · Full brake or STOP = instant stop' : 'Starter signal off. Release brakes and notch up.', 'good'); } }
    // obstacle
    if (this.obstacle && !this.obstacle.cleared) {
      const o = this.obstacle, dist = o.s - this.s;
      if (dist < 700 && dist > 0 && !o.warned) { o.warned = true; this.flash('Cattle on the track ahead! Stop the train.', 'bad'); }
      if (dist < 2.5 && Math.abs(ph.v) > 0.5) { this.violate('hit', 'Collision with cattle', 600); this.fail('Struck cattle on the line'); }
      if (dist > 0 && dist < 400 && Math.abs(ph.v) < 0.1) { o.stoppedT += dt; if (o.stoppedT > 4) { o.cleared = true; this.flash('Line clear. Proceed with caution.', 'good'); } }
    }
    if (this.obstacle && this.obstacle.cleared && this.obstacle.off < 20) { this.obstacle.off += dt * 2; this.obstacle.g.position.add(new V3(-Math.sin(W.path.at(this.obstacle.s, {}).h), 0, Math.cos(W.path.at(this.obstacle.s, {}).h)).multiplyScalar(dt * 2)); }
    // time limit
    if (this.mission && !this.jumpCount && this.mission.timeLimit && this.elapsed - this.departAt > this.mission.timeLimit && !this.finished) this.fail('Out of time');
    // finish
    const dest = this.stopState.get(this.toIdx);
    if (!this.attract && !this.bench && dest && dest.arrived && !this.finished && !this.failed) { this.finished = true; this.flash(`Journey complete! Reached ${this.stations[this.toIdx].name}.`, 'good'); setTimeout(() => app.endSession(this.result()), 2500); }
    // world, camera, audio
    const focus = this.train.headWorld(new V3());
    { const pf = app.perf, t = pf ? pf.t() : 0; W.speed = Math.abs(ph.v); W.update(dt, this.s, focus, app.camera, this.train); const t2 = pf ? pf.t() : 0; this.traffic.render(app.camera); if (pf) { pf.add('railvis', pf.t() - t2); pf.add('world', t2 - t); } }
    { const hz = { fog: 1, monsoon: 0.75, storm: 0.8, rain: 0.45, snow: 0.35, cloudy: 0.08 }[W.sky.weatherId] || 0; const dark = (W.route.tunnels || []).some((t) => this.s > t.s0 - 25 && this.s < t.s1 - 5) ? 0.9 : 0; this.tunK = (this.tunK || 0) + (dark - (this.tunK || 0)) * Math.min(1, dt * 1.5); this.train.updateBeam(Math.max(hz, this.tunK, W.sky.night > 0.5 ? 0 : W.sky.night * 0.6)); }
    // diesel exhaust: idles in thin grey wisps, pours thick dark smoke when notched up
    if (this.tr.sound === 'diesel') {
      const thr = ph.notched ? ph.notch / 8 : ph.throttle; this.exhAcc = (this.exhAcc || 0) + dt * (7 + thr * 48);
      for (const v of this.train.vehicles) { if (!v.exhaust) continue; const p = v.body.localToWorld(v.exhaust.clone());
        let n = this.exhAcc; while (n > 1) { n -= 1; W.smoke.emit(p.x + (Math.random() - 0.5) * 0.2, p.y, p.z + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.5, 2.6 + thr * 4.5, (Math.random() - 0.5) * 0.5, 0.45 + thr * 0.3, 2.6 + thr * 3.5, 2.2 + thr * 2.2, 0.32 + thr * 0.5, 0.36 - thr * 0.22); } }
      this.exhAcc -= Math.floor(this.exhAcc);
    }
    this.updateCamera(dt);
    if (this.train.cabin) { // the furnished cab: seen once the camera has moved inside
      this.train.showCab(this.rig.eff === 'cab' && !(this.rig.blendT < 0.8)); const c = this.controls;
      if (this.train.cabOn) { const seat = this.train.cabin.mate; if (seat && !this.mate?.keep()) { this.mate?.leave(); this.mate = CAST.guest(this.train.cabin.root, personNamed('pilot-0' + (1 + (this.train.vehicles.length * 7 + (this.consist.vehicles[0].length | 0)) % 4)), [seat[0] - 0.12, seat[1] + 0.05, seat[2]], 5 /* sits, hands on the knees */); } /* the assistant loco pilot */ }
      if (this.train.cabOn) this.train.cabin.update(dt, { fast: { kmh: Math.abs(ph.v) * 3.6, throttle: ph.throttle, brake: ph.brakeApplied, brakeCmd: c.brake, reverser: c.reverser ?? ph.reverser, eb: !!ph.eb, night: W.sky.night, rain: (WEATHER[this.weather] || {}).rain || 0, lights: this.train.lights }, slow: () => this.cabState() });
    }
    if(this.attract && this.attractT<12){
      const a=this.attractT, p=app.camera.position;
      const blend=clamp((12-a)/2,0,1);
      const point=W.path.world(this.s+17-.32*a,11+.32*a,4+.21*a,new V3());
      const subject=W.path.world(this.s-10,0,3,new V3());
      p.lerp(point,blend);
      app.camera.lookAt(this.rig.look.clone().lerp(subject,blend));
    }
    this.train.lod(app.camera.position);
    const nearSt = this.stations.some((st) => app.camera.position.distanceTo(W.path.world(st.s, 0, 0, new V3())) < 200) ? 1 : 0;
    app.audio.update(dt, this.audioState({ v: ph.v, throttle: ph.notched ? ph.notch / 8 : ph.throttle, notch: ph.notch, profile: this.tr.sound, brake: ph.brakeApplied, rain: (WEATHER[this.weather] || {}).rain || 0, station: nearSt, nature: W.wild && W.wild.nature, bell: bell && [...W.crossings.values()].some((a) => a.down), cab: this.rig.mode === 'cab' }));
    if (c.horn) app.audio.hornOn(this.tr.horn); else app.audio.hornOff();
  }
  updateCamera(dt) {
    const W = this.world, ph = this.phys;
    const heading = W.path.at(this.s - 8, {}).h;
    let arrivalS = null; if (this.rig.mode === 'arrival') { const nx = this.stations.find((st) => st.stop > this.s - 5 && st.stop - this.s < 700); if (nx) arrivalS = nx.stop; }
    const tun = (W.route.tunnels || []).some((t) => this.s - 30 > t.s0 - 40 && this.s - 60 < t.s1 + 10);
    if (this.train.cabin && !this.rig.grab && !this.attract) this.wireCab();
    this.rig.update(dt, { path: W.path, train: this.train, sHead: this.s, heading, arrivalS, platforms: W.layout.stations, v: ph.v, tunnel: tun, groundAt: this.groundAt || (this.groundAt = (p) => this.groundAtWorld(p)) });
  }
  // sound: the rake's axles (for track clicks), the traction voice, and the fixed track features along the route
  audioSetup() {
    const A = this.app.audio; if (!A || !A.setTrain) return;
    const vehicles = soundVehicles(this.train,this.tr.id);
    A.setTrain({ id: this.tr.id, sound: this.tr.sound, horn: this.tr.horn, vehicles });
    const W = this.world, R = W.route, net = W.net;
    A.setTrack({
      switches: [], joints: this.stations.map((st) => [st.s0 - 150, st.s1 + 150]),
      irj: net ? net.signals.filter((sg) => sg.dir > 0).map((sg) => sg.s) : [],
      bridges: railBridges(R.bridges),
    });
    this.audioT = 0;
  }
  // per-frame sound inputs: where the listener is along the train, turnouts on the player's route, nearby trains
  audioState(base) {
    const A = this.app.audio, cam = this.app.camera.position, tr = this.train, W = this.world;
    // Project the listener onto the nearest vehicle. Continuous distances
    // keep the sound moving past a trackside camera between coach centres.
    const cab = base.cab, dir = tr.dir, right = this.app.camera.matrixWorld.elements;
    let listenS=this.s-dir*3, listenLat=0, dLoco=Infinity, panScale=0, enginePan=0;
    let best=Infinity;
    for(let i=0; i<tr.vehicles.length; i++) {
      const v=tr.vehicles[i], pos=v.group.position;
      if (!v.group.visible) continue;
      const dx=cam.x-pos.x, dz=cam.z-pos.z, dy=cam.y-pos.y-1.4;
      const h=-v.group.rotation.y, tx=Math.cos(h), tz=Math.sin(h);
      const along=dx*tx+dz*tz;
      const excess=Math.max(0,Math.abs(along)-v.length/2);
      const lateral=(dx*tz-dz*tx)**2+dy*dy;
      const dist=lateral+excess*excess;
      if(!v.car || v.car.kind==='MC' || v.car.kind==='DMC') {
        const r=Math.sqrt(dist+along*along*.16);
        if(r<dLoco) {
          dLoco=r;
          enginePan=-(dx*right[0]+dy*right[1]+dz*right[2])/Math.max(4,Math.hypot(dx,dy,dz));
        }
      }
      if(!cab && dist<best) {
        best=dist;
        listenS=this.s-dir*(tr.offsets[i]-along);
        listenLat=Math.sqrt(lateral);
        panScale=(tx*right[0]+tz*right[2])*dir;
      }
    }
    if(cab || !Number.isFinite(dLoco)) { dLoco=0; enginePan=0; }
    // Include only turnouts on the actual dispatched route.
    if (this.elapsed >= this.audioT && A.trackCfg && this.traffic) {
      this.audioT = this.elapsed + .35; const pl = this.traffic.player, sw = new Set();
      for (const sec of [...pl.occ, ...pl.path]) { if (sec.junction) sw.add(Math.round(sec.s1)); if (sec.junctionPrev) sw.add(Math.round(sec.s0)); if (sec.turnout) sw.add(Math.round(sec.s0 + (sec.s1 - sec.s0) * 0.62)); }
      A.trackCfg.switches = [...sw].filter((x) => x > this.s - 1500 && x < this.s + 3000).sort((a, b) => a - b);
    }
    base.tunnel=(W.route.tunnels || []).some(t=>listenS>=t.s0 && listenS<=t.s1);
    const effort=clamp(Math.abs(this.phys.te)/(1000*this.tr.teKN),0,1);

    const curv = W.path.at(Math.max(0, listenS), {}).k || 0;
    const others = [];
    if (this.traffic && this.traffic.enabled !== false) for (const t of this.traffic.ai) {
      if (!t.v || t.state === 'stabled') continue; const lo = Math.min(t.head, t.tail), hi = Math.max(t.head, t.tail);
      const gap = listenS < lo ? lo - listenS : listenS > hi ? listenS - hi : 0; if (gap > 600) continue;
      const p=W.path.at(listenS,{}), pos=W.path.world(listenS,t.latAt(listenS),1.6);
      const lateral=-(pos.x-cam.x)*Math.sin(p.h)+(pos.z-cam.z)*Math.cos(p.h);
      const lat=Math.hypot(lateral,pos.y-cam.y), along=t.head-listenS;
      const d=Math.hypot(gap,lat), dl=Math.hypot(along,lat);
      const model=t.cat.loco || t.cat.formation;
      const radial=((base.v ?? this.phys.v)*dir-t.v*t.dir)*along/Math.max(1,dl);
      const pan=(along*panScale+lateral*(right[2]*Math.cos(p.h)-right[0]*Math.sin(p.h)))/Math.max(3,dl);
      others.push({d,dLoco:dl,v:Math.abs(t.v),radial,pan,model,
        diesel:TRAINS[model]?.phys.sound==='diesel',horn:TRAINS[model]?.phys.horn});
    }
    others.sort((a, b) => a.d - b.d);
    return { ...base, id: this.tr.id, s: this.s, listenS, listenLat, dLoco, curv, dir, effort, panScale, enginePan, others: others.slice(0, 2) };
  }
  swapLivery(lv) {
    const scene = this.app.scene, old = this.train;
    this.o.locoLivery = lv;
    old.dispose(scene);
    for (const v of this.consist.vehicles) v.group.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); const m = o.material; if (m && m.userData && m.userData.own) { if (m.map) m.map.dispose(); m.dispose(); } });
    this.consist = buildConsist(this.o.formation, { loco: this.o.loco, locoLivery: lv, livery: this.o.livery, maxCars: this.o.maxCars, custom: this.o.custom });
    this.train = new TrainOnTrack(this.consist, this.world.path, scene); this.train.lat = old.lat;
    this.refreshStops();
    this.train.place(this.s, this.phys.v); this.train.setLights(old.lights, this.world.night);
  }
  autoDrive(dt) {
    const c = this.controls, v = this.phys.v * 3.6, target = Math.min(90, this.trainLimit() - 5);
    c.brake = v > target + 3 ? 0.4 : 0; c.throttle = v < target - 2 ? 0.8 : v < target ? 0.3 : 0;
    this.attractT += dt; const modes = ['side', 'follow', 'iso', 'follow'];
    const m = modes[Math.floor(this.attractT / 12) % modes.length]; if (this.rig.mode !== m) { this.rig.setMode(m); this.rig.yaw = 0.3 + Math.random() * 1.6; this.rig.dist = 28 + Math.random() * 20; }
    if (this.s > this.world.path.length - 400) { this.s = this.stations[0].stop + 100; this.world.preload(this.s); }
  }
  // Desk of a furnished cab: levers, horn, emergency, light, wiper and reverser can be worked with a finger or the mouse
  wireCab() {
    const app = this.app, rig = this.rig, ray = new THREE.Raycaster(), at = new THREE.Vector2(); let act = null, y0 = 0, v0 = 0;
    rig.grab = (e) => {
      if (!this.train.cabOn || app.paused || this.finished || this.failed) return false; const b = app.renderer.domElement.getBoundingClientRect(), c = this.controls; at.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2); ray.setFromCamera(at, app.camera); act = this.train.cabin.pick(ray.ray); if (!act) return false; y0 = e.clientY;
      if (act === 'power') v0 = c.throttle; else if (act === 'brake') v0 = c.brake; else if (act === 'horn') c.horn = true; else if (act === 'wiper') this.train.cabin.toggleWiper(); else app.press?.({ eb: '#eb', lights: '#lightBtn', rev: '#revBtn' }[act]); return true;
    };
    rig.drag = (e) => { const c = this.controls, v = clamp(v0 + (y0 - e.clientY) / 170, 0, 1); if (act === 'power') { c.throttle = v; if (v > 0) c.brake = 0; } else if (act === 'brake') { c.brake = v; if (v > 0.05) c.throttle = 0; } };
    rig.release = () => { if (act === 'horn') this.controls.horn = false; act = null; };
  }
  cabState() {
    const h = this.hud(), n = h.next, d = n ? n.d : 0, doors = h.dwell != null; let near = false; for (const st of this.stations) if (this.s > st.s0 - 60 && this.s - this.train.length < st.s1 + 60) near = true;
    return { limit: h.limit, nextLimit: h.nextLimit, signal: h.signal, clock: h.clock, overspeed: h.overspeed, doors, atStation: near, flash: h.eb, pantos: true, train: h.service ? `${h.service.number}  ${h.service.name}` : this.tr.name, next: n ? { name: n.name, stop: n.stop, txt: d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.max(0, Math.round(d)) + ' m' } : null };
  }
  hud() {
    const ph = this.phys, ns = this.nextSignal(), nl = this.nextLimit();
    const active = this.guidance && !this.guidance.starting && this.guidance.remaining < 60
      ? this.stations[this.guidance.plan.st.index] : null;
    const nextSt = active || this.stations.find((st, i) => i > this.fromIdx && i <= this.toIdx && st.stop > this.s - 30 && !(this.stopState.get(i) || {}).done) || this.stations[this.toIdx];
    const nextSchedIdx = this.required.find((idx) => idx <= this.toIdx && this.stations[idx].stop > this.s - 60 && !(this.stopState.get(idx) || {}).done);
    const nextSchedSt = nextSchedIdx != null ? this.stations[nextSchedIdx] : this.stations[this.toIdx];
    const sched = this.schedule.find(x => !this.skipped.has(x.idx) && !this.stopState.get(x.idx)?.arrived && this.stations[x.idx].stop > this.s-60);
    const objectives = [];
    if (this.mission) {
      for (const i of this.required) { const st = this.stations[i]; const ss = this.stopState.get(i); objectives.push({ skipped:this.skipped.has(i), text: (i === this.toIdx ? 'Arrive and stop at ' : 'Stop at ') + st.name, done: !!(ss && ss.arrived), req: true }); }
      objectives.push({ text: 'Obey all signals', done: !this.violations.some((v) => v.kind === 'spad'), req: true, live: true });
      if (!this.jumpCount && this.mission.timeLimit) objectives.push({ text: `Arrive within ${Math.round(this.mission.timeLimit / 60)} min`, done: false, req: true, live: true });
      for (const o of this.mission.optional) objectives.push({ text: OPTIONAL_TEXT[o], req: false, live: true });
    } else if (this.scheduledMode) {
      for (const i of this.required) { const st = this.stations[i]; const ss = this.stopState.get(i); objectives.push({ skipped:this.skipped.has(i), text: `${i === this.toIdx ? 'Arrive' : 'Halt'}: ${st.name}${st.arr ? ' (' + st.arr + ')' : ''}`, done: !!(ss && ss.arrived), req: true }); }
      objectives.push({ text: 'Obey all signals', done: !this.violations.some((v) => v.kind === 'spad'), req: true, live: true });
    } else if (!this.attract && this.stations[this.toIdx]) {
      const dst = this.stations[this.toIdx], dss = this.stopState.get(this.toIdx);
      objectives.push({ text: 'Arrive and stop at ' + dst.name, done: !!(dss && dss.arrived), req: !this.test });
      if (this.test) objectives.push({ text: 'Test run: no speed limits, signals always clear', req: true, live: true }); else objectives.push({ text: 'Obey all signals', done: !this.violations.some((v) => v.kind === 'spad'), req: true, live: true });
    }
    return {
      guidance:this.guidance, test: this.test ? this.tr.vmax : 0,
      kmh: Math.abs(ph.v) * 3.6, limit: this.trainLimit(), nextLimit: nl ? { v: nl.v, d: nl.s0 - this.s } : null,
      signal: ns ? { aspect: ns.aspect, d: ns.dist, number: ns.sig.number, feather: ns.sig.feather } : null, ops: this.traffic.info(),
      throttle: ph.throttle, notch: ph.notch, notched: ph.notched, brake: ph.brakeApplied, brakeCmd: this.controls.brake, eb: ph.eb, reverser: ph.reverser, slip: ph.slip, handbrake: ph.handbrake,
      next: nextSt ? { name: nextSt.name, d: nextSt.stop - this.s, stop: this.calls(nextSt.index) || !!active || this.signalStop === nextSt.index, wait: this.signalStop === nextSt.index && !active } : null,
      nextScheduled: nextSchedSt ? { name: nextSchedSt.name, code: nextSchedSt.code || nextSchedSt.id, d: nextSchedSt.stop - this.s, arr: nextSchedSt.arr, dep: nextSchedSt.dep } : null,
      service: this.service ? { number: this.service.number, name: this.service.name, category: this.service.category } : null,
      clock: fmt(this.clock), due: sched ? { name: sched.name, due: fmt(sched.due), late: this.clock - sched.due } : null,
      objectives, toast: this.toast.filter((t) => this.elapsed - t.t < 6), progress: (this.s - this.stations[this.fromIdx].stop) / Math.max(1, this.stations[this.toIdx].stop - this.stations[this.fromIdx].stop),
      overspeed: Math.abs(ph.v) * 3.6 > this.trainLimit() + 4, timeLeft: !this.jumpCount && this.mission && this.mission.timeLimit ? this.mission.timeLimit - Math.max(0, this.elapsed - this.departAt) : null,
      stations: this.stations.slice(this.fromIdx, this.toIdx + 1).map((st) => (st.stop - this.stations[this.fromIdx].stop) / Math.max(1, this.stations[this.toIdx].stop - this.stations[this.fromIdx].stop)),
      dwell: (() => { for (const [i, ss] of this.stopState) if (ss.arrived && !ss.done) return this.haltLeft(i); return null; })(),
    };
  }
  result() {
    const m = this.mission, done = this.finished && !this.failed;
    let score = done ? 1000 : 0; const lines = [];
    if (this.jumpCount) lines.push(['Skip stations', this.skipped.size + ' bypassed', '—']);
    const pen = this.violations.reduce((a, v) => a + v.pts, 0); score -= pen;
    const dest = this.stopState.get(this.toIdx); const acc = dest ? Math.abs(dest.accuracy) : null;
    const scores = [...this.stopState.values()].filter(ss => ss.arrived);
    if (scores.length) {
      const bonus = Math.round(scores.reduce((sum,ss) => sum + ss.points, 0) / scores.length);
      score += bonus;
      lines.push(['Stopping accuracy', dest ? dest.grade + ' · ' + acc.toFixed(2) + ' m' : scores.length + ' stops', '+' + bonus]);
    }
    let late = null;
    if (m && m.timetable) { const arrs = this.schedule.map((x) => { const ss = this.stopState.get(x.idx); return ss?.arrived ? ss.time - x.due : null; }).filter((x) => x != null); if (arrs.length) { late = arrs.reduce((a, x) => a + Math.abs(x), 0) / arrs.length; const p = Math.round(Math.max(0, late - 30) / 10) * 10; score -= p; lines.push(['Timetable accuracy', `${Math.round(late)} s average`, p ? `-${p}` : '+0']); } }
    const spad = this.violations.filter((v) => v.kind === 'spad').length, speed = this.violations.filter((v) => v.kind === 'speed').length, horn = this.violations.filter((v) => v.kind === 'horn').length;
    lines.push(['Signal compliance', spad ? `${spad} SPAD` : 'All signals obeyed', spad ? `-${spad * 1000}` : '+0']);
    lines.push(['Speed limits', speed ? `${speed} overspeed` : 'No overspeeding', speed ? `-${speed * 60}` : '+0']);
    lines.push(['Level-crossing horns', horn ? `${horn} missed` : 'All sounded', horn ? `-${horn * 40}` : '+0']);
    if (this.ebUsed) { score -= 20 * this.ebUsed; lines.push(['Emergency brake', `${this.ebUsed} use`, `-${20 * this.ebUsed}`]); }
    const opt = {};
    if (m) for (const o of m.optional) opt[o] = o === 'noOverspeed' ? speed === 0 : o === 'onTime' ? late != null && late <= 60 : o === 'precise2' ? dest?.points > 0 && acc <= 2 : o === 'precise5' ? dest?.points > 0 && acc <= 5 : o === 'horns' ? horn === 0 : false;
    const optOk = Object.values(opt).filter(Boolean).length, optN = Object.keys(opt).length;
    let stars = 0;
    if (done) { stars = 1; if (score >= 850) stars = 2; if (score >= 950 && optOk === optN) stars = 3; }
    const vbHolds = this.traffic.player.categoryKey === 'vb' ? this.traffic.player.holdsTaken : (this.o.priorVbHolds || 0);
    return { vbHolds, practice: !!m && this.jumpCount>0, mission: m, done, failed: this.failed, score: Math.max(0, score), stars, lines, opt, acc, late, violations: this.violations.length, weather: this.weather, hours: this.hours, route: this.world.route.id, routeName: this.world.route.name, fromName: this.stations[this.fromIdx]?.name, toName: this.stations[this.toIdx]?.name, formation: this.o.formation };
  }
  dispose() {
    this.app.audio.silence();
    disposeDestination(this.boardMaterial);
    this.guide?.clear();
    this.traffic.dispose(); this.world.dispose(); this.train.dispose(this.app.scene);
    if (this.obstacle) this.app.scene.remove(this.obstacle.g);
    this.rig.dispose();
    for (const v of this.consist.vehicles) v.group.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); const m = o.material; if (m && m.userData && m.userData.own) { if (m.map) m.map.dispose(); m.dispose(); } });
  }
}
