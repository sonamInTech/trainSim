// Train collection showroom: studio-lit display track on a polished floor with real reflections.
// Only the selected model is resident; the previous one is disposed on every change.
import { SunShadow, cascades } from '../world/shadows.js';
import { THREE, V3, PI, Batch, box, disposeTree, lerp } from '../lib/util.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TRAINS, FORMATIONS, buildConsist, buildLibraryItem } from '../trains/database.js';
import { buildVBCar } from '../trains/vandebharat.js';
import { buildB28Car } from '../trains/b28.js';
import { buildMEMUCar } from '../trains/memu.js';
import { buildDEMUCar } from '../trains/demu.js';
import { M } from '../lib/materials.js';
import { initTrackMaterials, TRACK_MAT } from '../world/track.js';

export class Showroom {
  constructor(app) {
    this.app = app; const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x1b1f24);
    s.environment = new THREE.PMREMGenerator(app.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.7;
    s.fog = new THREE.Fog(0x1b1f24, 70, 160);
    s.add(new THREE.HemisphereLight(0xdfe8ff, 0x302820, 0.8));
    const key = new THREE.DirectionalLight(0xfff1de, 2.6); key.position.set(18, 26, -16); key.castShadow = true;
    key.shadow = new SunShadow({ tile: 1024, half: [16, 34, 90], small: true }); key.shadow.aim(new V3(18, 26, -16).normalize(), { near: new V3(0, 1, 0), ahead: new V3() }); cascades(app.renderer);
    s.add(key);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.2); rim.position.set(-20, 12, 22); s.add(rim);
    const refl = new Reflector(new THREE.CircleGeometry(90, 64), { textureWidth: 1024, textureHeight: 1024, color: 0x777777, clipBias: 0.003 });
    refl.rotation.x = -PI / 2; refl.position.y = -0.62; s.add(refl);
    const gloss = new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.78 }));
    gloss.rotation.x = -PI / 2; gloss.position.y = -0.6; gloss.receiveShadow = true; s.add(gloss);
    initTrackMaterials();
    const b = new Batch();
    b.add(box(90, 0.5, 4.6), new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.7 }), 0, -0.36, 0);
    b.add(box(90, 0.03, 0.22), M.yellow, 0, -0.1, 2.2); b.add(box(90, 0.03, 0.22), M.yellow, 0, -0.1, -2.2);
    for (let x = -44; x <= 44; x += 0.6) b.add(TRACK_MAT.sleeperGeo, TRACK_MAT.sleeper, x, -0.272, 0);
    for (const z of [-0.874, 0.874]) { b.add(box(90, 0.172, 0.07), TRACK_MAT.rail, 0, -0.086, z); b.add(box(90, 0.004, 0.056), TRACK_MAT.railTop, 0, 0.001, z); }
    b.build(s, { cast: false });
    this.controls = new OrbitControls(app.camera, app.renderer.domElement); this.controls.enabled = false; this.controls.enableDamping = true;
    this.controls.maxPolarAngle = PI * 0.495; this.controls.minDistance = 3; this.controls.maxDistance = 110;
    this.model = null; this.span = 20; this.anim = null; this.t = 0;
  }
  enter() { this.controls.enabled = true; this.app.camera.fov = 36; this.app.camera.updateProjectionMatrix(); if (!this.model) this.view('front34', true); }
  leave() { this.controls.enabled = false; this.app.camera.clearViewOffset(); }
  // item: {type:'train'|'formation'|'coach', id, livery}
  show(item) {
    const old = this.model;
    if (old) { this.scene.remove(old.root); disposeTree(old.root); }
    const root = new THREE.Group(); const list = [];
    if (item.type === 'train' && item.id === 'vb') list.push(buildVBCar('DTC', item.livery || 'blue', 'C1'), buildVBCar('MC', item.livery || 'blue', 'C2'), buildVBCar('TC', item.livery || 'blue', 'C3'));
    else if (item.type === 'train' && item.id === 'b28') list.push(buildB28Car('DTC', 'saffron', 'C1'), buildB28Car('MC', 'saffron', 'C2'), buildB28Car('TC', 'saffron', 'C3'));
    else if (item.type === 'train' && item.id === 'memu') list.push(buildMEMUCar('DMC', item.livery || 'green', 'C1'), buildMEMUCar('MC', item.livery || 'green', 'C2'), buildMEMUCar('TC', item.livery || 'green', 'C3'));
    else if (item.type === 'train' && item.id === 'demu') list.push(buildDEMUCar('DMC', item.livery || 'redblue', 'D1'), buildDEMUCar('TC', item.livery || 'redblue', 'C1'), buildDEMUCar('TC', item.livery || 'redblue', 'C2'));
    else if (item.type === 'train') { const built = TRAINS[item.id].builder(item.livery); if (Array.isArray(built)) list.push(...built); else list.push(built); }
    else if (item.type === 'formation') { const c = buildConsist(item.id, { locoLivery: item.livery, livery: item.coachLivery, loco: item.loco, maxCars: 2 }); list.push(...c.vehicles.slice(0, 3)); }
    else list.push(buildLibraryItem(item.item, item.livery));
    let x = 0; list.forEach((v, i) => { if (i) x -= (list[i - 1].length + v.length) / 2; v.group.position.x = x; root.add(v.group); });
    const total = list.reduce((a, v) => a + v.length, 0);
    root.position.x = -x / 2;
    this.scene.add(root);
    for (const v of list) for (const p of v.pantos) { p.target = 1; p.set(0.0); }
    this.model = { root, list, lead: list[0] };
    this.span = list.length > 1 ? total : list[0].length;
    root.position.y = 0; root.scale.setScalar(1);
    this.intro = 0;
  }
  view(name, instant = false) {
    const L = this.model ? this.model.lead.length : 20, cx = this.model ? this.model.root.position.x + this.model.lead.group.position.x : 0, half = L / 2;
    const aspect = innerWidth / innerHeight;
    const fit = this.inspecting ? 1 / (2 * Math.tan(this.app.camera.fov * PI / 360) * aspect * .91) : 0;
    const V = {
      nose: [[cx + half + 5.6, 2.91, -Math.max(7, 6.1 * fit)], [cx + half - 1.3, 2.14, 0]],
      front34: [[cx + half + 13, 3.4, -13.5], [cx + half * 0.25, 1.9, 0]], front: [[cx + half + Math.max(10.6, 4.6 * fit), 2.3, 0.01], [cx + half, 2.1, 0]],
      side: [[cx, 2.6, -Math.max(14, this.span * .75, 1.7 + this.span * fit)], [cx - (this.span - L) / 2 * 0.5, 2.0, 0]], rear: [[cx - half - 13, 3.4, 13.5], [cx - half * 0.25, 1.9, 0]],
      roof: [[cx + 4, 11.5, -8], [cx, 3.8, 0]], bogie: [[cx + half * 0.62 + 2.4, 0.9, -4.6], [cx + half * 0.6, 0.65, 0]], free: null,
    }[name];
    if (!V) return;
    const p = new V3(...V[0]), t = new V3(...V[1]);
    if (instant) { this.app.camera.position.copy(p); this.controls.target.copy(t); this.controls.update(); return; }
    this.anim = { p0: this.app.camera.position.clone(), t0: this.controls.target.clone(), p, t, k: 0 };
  }
  frame() {
    const W = innerWidth, H = innerHeight, cam = this.app.camera;
    if (this.inspecting) { cam.clearViewOffset(); return; }
    if (W < 900) { cam.clearViewOffset(); cam.setViewOffset(W, H, 0, H * 0.12, W, H); return; }
    const left = Math.min(300, W * 0.4) + 32, right = Math.min(380, W * 0.44) + 32;
    cam.setViewOffset(W, H, (right - left) / 2, 0, W, H);
  }
  update(dt) {
    this.t += dt; this.frame();
    if (this.anim) { const a = this.anim; a.k = Math.min(1, a.k + dt / 1.1); const e = a.k < 0.5 ? 4 * a.k ** 3 : 1 - (-2 * a.k + 2) ** 3 / 2; this.app.camera.position.lerpVectors(a.p0, a.p, e); this.controls.target.lerpVectors(a.t0, a.t, e); if (a.k >= 1) this.anim = null; }
    if (this.model) { for (const v of this.model.list) for (const p of v.pantos) p.update(dt); if (this.intro < 1) { this.intro = Math.min(1, this.intro + dt * 1.6); const e = 1 - (1 - this.intro) ** 3; this.model.root.position.y = (1 - e) * 1.5; } }
    this.controls.update();
  }
}
