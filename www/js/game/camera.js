// Camera rig: train follow (drag to orbit, pinch/wheel zoom), elevated isometric, cab, side tracking,
// free orbit and automatic station-arrival shots. All transitions are smoothed.
import { THREE, V3, clamp, lerp } from '../lib/util.js';
import { turnShift } from '../world/station.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const CAM_MODES = [['follow', 'Follow'], ['iso', 'Isometric'], ['cab', 'Cab'], ['side', 'Side'], ['free', 'Free'], ['arrival', 'Station'], ['aerial', 'Aerial'], ['entrance', 'Entrance']];
export class CameraRig {
  constructor(camera, dom) {
    this.cam = camera; this.dom = dom; this.mode = 'follow';
    this.yaw = 0.38; this.pitch = 0.15; this.dist = 30; this.cur = new V3(); this.look = new V3(); this.init = false;
    this.orbit = new OrbitControls(camera, dom); this.orbit.enabled = false; this.orbit.enableDamping = true; this.orbit.maxPolarAngle = Math.PI * 0.49;
    this.events = new AbortController();
    const listen = (name, fn, opts) => dom.addEventListener(name, fn, { ...opts, signal: this.events.signal });
    this.ptrs = new Map(); this.pinch0 = 0;
    this.cabYaw = 0; this.cabPitch = 0; this.cabZoom = 1; this.held = null; // looking round in the cab; grab / drag / release: hands on its levers (session.js)
    listen('pointerdown', (e) => { if (this.mode === 'free') return; if (this.eff === 'cab' && this.held === null && this.grab && this.grab(e)) { this.held = e.pointerId; dom.setPointerCapture?.(e.pointerId); return; } this.ptrs.set(e.pointerId, [e.clientX, e.clientY]); dom.setPointerCapture?.(e.pointerId); });
    listen('pointermove', (e) => {
      if (e.pointerId === this.held) { this.drag?.(e); return; }
      if (this.mode === 'free' || !this.ptrs.has(e.pointerId)) return;
      const [x0, y0] = this.ptrs.get(e.pointerId); this.ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.eff === 'cab') { if (this.ptrs.size === 1) { this.cabYaw = clamp(this.cabYaw + (e.clientX - x0) * -0.0032 * this.cabZoom, -2.35, 2.35); this.cabPitch = clamp(this.cabPitch + (e.clientY - y0) * 0.0028 * this.cabZoom, -0.75, 0.75); } else if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (this.pinch0) this.cabZoom = clamp(this.cabZoom * this.pinch0 / d, 0.42, 1.2); this.pinch0 = d; } return; }
      if (this.ptrs.size === 1) { this.manualUntil=performance.now()+6000; this.yaw -= (e.clientX - x0) * 0.005; this.pitch = clamp(this.pitch + (e.clientY - y0) * 0.004, -0.05, 1.2); }
      else if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (this.pinch0) this.dist = clamp(this.dist * this.pinch0 / d, 8, 160); this.pinch0 = d; }
    });
    const up = (e) => { if (e.pointerId === this.held) { this.held = null; this.release?.(); } this.ptrs.delete(e.pointerId); if (this.ptrs.size < 2) this.pinch0 = 0; };
    listen('pointerup', up); listen('pointercancel', up);
    listen('wheel', (e) => { if (this.eff === 'cab') this.cabZoom = clamp(this.cabZoom * (1 + Math.sign(e.deltaY) * 0.06), 0.42, 1.2); else if (this.mode !== 'free') this.dist = clamp(this.dist * (1 + Math.sign(e.deltaY) * 0.08), 8, 160); }, { passive: true });
  }
  dispose() { this.events.abort(); this.orbit.dispose(); this.ptrs.clear(); }
  move(dx, dz) { for (const p of [this.cam.position, this.look, this.orbit.target, this.blendFrom, this.blendLook]) if (p) { p.x += dx; p.z += dz; } } // the zero point of the world was moved
  setMode(m) {
    if (m !== this.mode && this.init) { this.blendFrom = this.cam.position.clone(); this.blendLook = this.look.clone(); this.blendT = 0; }
    this.mode = m; this.orbit.enabled = m === 'free'; if (m === 'free') { this.orbit.target.copy(this.look); } if (m === 'cab') { this.cabYaw = this.cabPitch = 0; this.cabZoom = 1; }
  }
  // Positions are computed exactly in the train's own frame every frame (no lag behind a moving train, so no
  // jitter at speed). Only the orbit parameters, the heading on curves and mode changes are spring-smoothed.
  update(dt, ctx) {
    const { path, train, sHead, heading, arrivalS } = ctx;
    const e = (rate) => 1 - Math.exp(-dt * rate);
    if (!this.sm) this.sm = { yaw: this.yaw, pitch: this.pitch, dist: this.dist, head: heading };
    const S = this.sm;
    S.yaw += (this.yaw - S.yaw) * e(9); S.pitch += (this.pitch - S.pitch) * e(9); S.dist += (this.dist - S.dist) * e(7);
    let dh = heading - S.head; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); S.head += dh * e(2.2);
    // Keep exterior views over the train's dispatched line through station loops.
    const trackPoint = (s,d,y,out) => path.world(s, (train.lat?.(s) ?? 0) + d, y, out);
    const head = train.headWorld(new V3()); const mid = trackPoint(sHead - Math.min(train.length * 0.3, 60), 0, 2.2, new V3());
    const pos = new V3(), look = new V3();
    const hdg = S.head, fwd = new V3(Math.cos(heading), 0, Math.sin(heading));
    let mode = this.mode;
    if (mode === 'arrival' && (arrivalS == null)) mode = 'follow';
    if (ctx.tunnel && mode !== 'free') mode = 'cab';
    if (train.cabin && this.eff !== mode && (this.eff === 'cab' || mode === 'cab')) this.blendT = 1; // step straight in and out of a furnished cab, never through its walls
    this.eff = mode; const cabin = train.cabin && mode === 'cab', cab = train.vehicles[0].cab || {};
    { const fov = (mode === 'cab' && (cabin || this.mode === 'cab') ? (cab.fov || 62) * this.cabZoom : mode === 'entrance' ? 54 : 40), near = cabin ? 0.12 : 0.3; if (Math.abs(fov - this.cam.fov) > 0.01 || near !== this.cam.near) { this.cam.fov = fov; this.cam.near = near; this.cam.updateProjectionMatrix(); } }
    // The high ALCO hood would occlude the track from the cab camera.
    const hood = train.vehicles[0].cab?.hood;
    if (hood) hood.visible = mode !== 'cab';
    if (mode === 'follow') {
      const tgt = trackPoint(sHead - 6, 0, 2.6, new V3());
      const a = hdg + Math.PI + S.yaw, cd = Math.cos(S.pitch) * S.dist;
      pos.set(tgt.x + Math.cos(a) * cd, tgt.y + Math.sin(S.pitch) * S.dist + 1.5, tgt.z + Math.sin(a) * cd); look.copy(tgt);
    } else if (mode === 'aerial' || mode === 'entrance') {
      // Hold the platform centre during a stop. Blend back to following
      // the train on the open line, even when passing through at speed.
      look.copy(mid);
      let front, weight;
      for (const st of ctx.platforms || []) {
        const gap = Math.max(0, st.s0 - sHead, sHead - st.s1);
        if (gap >= 300) continue;
        const t = 1 - gap / 300;
        weight = t*t*(3-2*t);
        look.lerp(path.world(st.s, ((st.rightMax || 0) + (st.plats?.[0]?.a ?? -9.5) + 9.5) / 2, 2, new V3()), weight);
        if (mode === 'entrance') front = st;
        break;
      }
      const angle = hdg + S.yaw - 1.03, pitch = Math.min(1.54, S.pitch + .46);
      const range = clamp(S.dist * 8, 64, 600), ground = Math.cos(pitch) * range;
      pos.set(look.x + Math.cos(angle)*ground, look.y + Math.sin(pitch)*range, look.z + Math.sin(angle)*ground);
      if (front) {
        // Work in the entrance frame so reversing a route preserves the street side.
        const turn = front.side ? -1 : 1;
        const shift = front.side ? turnShift(front) : 0;
        const focus = path.world(front.s+(front.bx||0),shift-turn*28,4.2,new V3());
        const az = path.at(front.s,{}).h + S.yaw - .67 - turn*Math.PI/2;
        const el = clamp(S.pitch+.09,.035,1.42), radius = clamp(S.dist*1.25,10,155);
        const eye = new V3(Math.cos(az)*Math.cos(el),Math.sin(el),Math.sin(az)*Math.cos(el));
        pos.lerp(eye.multiplyScalar(radius).add(focus),weight);
        look.lerp(focus,weight);
      }
    } else if (mode === 'iso') {
      look.copy(mid); pos.copy(mid).add(new V3(38, 46, 38).multiplyScalar(S.dist / 34));
    } else if (mode === 'cab') {
      // eyes of the driver: look where the cab points, turned by the drag of a finger
      this.cy = (this.cy ?? 0) + (this.cabYaw - (this.cy ?? 0)) * e(12); this.cp = (this.cp ?? 0) + (this.cabPitch - (this.cp ?? 0)) * e(12); const p = (cab.pitch ?? -0.032) + this.cp, yw = this.cy + (cab.yaw || 0);
      train.cabWorld(pos); const ahead = new V3(Math.cos(p) * Math.cos(yw), Math.sin(p), -Math.cos(p) * Math.sin(yw)).transformDirection(train.vehicles[0].body.matrixWorld); look.copy(pos).addScaledVector(ahead, 50);
      if (!cabin) pos.y += Math.sin(performance.now() / 260) * 0.008 * Math.min(1, Math.abs(ctx.v) / 20);
    } else if (mode === 'side') {
      const s = sHead - train.length * 0.35; pos.copy(trackPoint(s, -16 - S.dist * 0.2, 2.2, new V3())); look.copy(trackPoint(s + 4, 0, 2.0, new V3()));
    } else if (mode === 'arrival') {
      pos.copy(trackPoint(arrivalS + 28, -3.15, 2.65, new V3())); look.copy(head);
    } else if (mode === 'free') {
      const d = new V3().subVectors(head, this.look); this.cam.position.add(d); this.orbit.target.add(d); this.look.copy(head);
      this.orbit.update(); return;
    }
    // Slip inside the canopy edge before entering a platform. Keep orbit/iso fully manual.
    if (mode === 'follow' || mode === 'side') {
      const side = mode === 'side', s = sHead - (side ? train.length * .35 : 6);
      let gap = Infinity;
      for (const st of ctx.platforms || []) gap = Math.min(gap, Math.max(st.s0 - s, s - st.s1));
      const automatic=mode==='side'||!(this.manualUntil>performance.now());
      this.clearance = (this.clearance??1)+((automatic?1:0)-(this.clearance??1))*e(5);
      const t = clamp((116-gap)/92,0,1)*this.clearance;
      if (t > 0) {
        const k = t*t*(3-2*t);
        const d = side ? -3.15 : -3.08 * Math.tanh(6 * Math.sin(S.yaw));
        const offset = side ? -8 : -Math.cos(S.yaw)*clamp(S.dist*.56, 6, 22);
        pos.lerp(trackPoint(s + offset, d, 2.8, new V3()), k);
        look.lerp(trackPoint(s + (side ? 2 : 0), 0, 2.25, new V3()), k);
      }
    }
    if (!this.init) { this.init = true; this.blendT = 1; }
    // keep the camera above the ground and clear of the near terrain
    if (ctx.groundAt && mode !== 'cab') { const gy = ctx.groundAt(pos); if (pos.y < gy + 1.2) pos.y = gy + 1.2; }
    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + dt / 0.9); const k = this.blendT * this.blendT * (3 - 2 * this.blendT);
      if (this.blendFrom) { const moved = new V3().subVectors(head, this.blendLook); this.blendFrom.add(moved); this.blendLook.add(moved); pos.lerpVectors(this.blendFrom, pos, k); look.lerpVectors(this.blendLook, look, k); }
    }
    this.cam.position.copy(pos); this.cam.lookAt(look); this.look.copy(look); this.lookCur = look;
  }
}
