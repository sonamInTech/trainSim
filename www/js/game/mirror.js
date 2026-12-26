// Planar reflection: the world drawn once more from under a level surface, for the water or the rain-wet platform nearest to the
// camera. Surfaces announce themselves while they are being drawn (reportMirror in world/surface.js), so nothing is spent where no
// water is in sight. The picture is half size, refreshed every second frame, without shadows being redrawn or the grass scatter.
import { THREE } from '../lib/util.js';
import { FXU, mirrorList } from '../world/surface.js';

const RAYS = [[0, -0.25], [-0.55, -0.3], [0.55, -0.3], [0, -0.6], [-0.5, -0.75], [0.5, -0.75], [-0.3, -0.08], [0.3, -0.08]], ray = new THREE.Raycaster(), at = new THREE.Vector2();
const V = THREE.Vector3, up = new V(0, 1, 0), q = new THREE.Vector4(), pl = new THREE.Plane(), clip = new THREE.Vector4(), look = new V(), eye = new V(), BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
export class Mirror {
  constructor() { this.cam = new THREE.PerspectiveCamera(); this.cam.userData.mirror = true; this.rt = null; this.n = 0; this.y = null; this.k = 0; this.miss = 99; this.look = 0; this.level = null; }
  size(w, h) { const k = Math.min(1, 1100 / w) * 0.5; this.w = Math.max(2, Math.round(w * k)); this.h = Math.max(2, Math.round(h * k)); if (this.rt) this.rt.setSize(this.w, this.h); }
  // level of the surface that fills most of the lower picture: a few lines of sight are followed to where they meet the surfaces that
  // were drawn last frame (rivers, the sea and platforms can be in view together, each at its own height)
  pick(cam) {
    const list = [...new Set(mirrorList)]; mirrorList.length = 0; if (!list.length) return null; if (++this.look % 8 && this.level != null) return this.level;
    const votes = []; for (const [x, y] of RAYS) { ray.setFromCamera(at.set(x, y), cam); ray.far = 500; const hit = ray.intersectObjects(list, false)[0]; if (!hit || Math.abs(hit.face.normal.y) < 0.8) continue; const h = hit.point.y, w = 1 / (15 + hit.distance), v = votes.find((o) => Math.abs(o.y - h) < 0.12); if (v) v.w += w; else votes.push({ y: h, w }); }
    votes.sort((a, b) => b.w - a.w); return (this.level = votes.length ? votes[0].y : null);
  }
  update(renderer, scene, cam, hide) {
    const y = this.pick(cam); if (y == null) { this.miss++; } else { this.miss = 0; if (this.y == null || Math.abs(y - this.y) > 0.08) { if (this.k < 0.05 || this.y == null) this.y = y; else this.k = Math.max(0, this.k - 0.12); } }
    const want = this.miss < 20 && y != null && this.y != null && Math.abs(y - this.y) <= 0.08; if (want) this.k = Math.min(1, this.k + 0.06); else if (this.miss >= 20) { this.k = Math.max(0, this.k - 0.1); if (this.k === 0) this.y = null; }
    FXU.mirK.value = this.k; if (this.y == null || this.k <= 0 && !want) return; FXU.mirY.value = this.y; if (this.k > 0.1 && (++this.n & 1)) return;
    if (!this.rt) { this.rt = new THREE.WebGLRenderTarget(this.w || 512, this.h || 320, { type: THREE.HalfFloatType }); FXU.mir.value = this.rt.texture; }
    // the camera turned over at the plane: same picture upside down, so it is built with a normal look-at and read through its own matrix
    const v = this.cam, h = this.y; cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); look.set(0, 0, -1).transformDirection(cam.matrixWorld); up.set(0, 1, 0).transformDirection(cam.matrixWorld);
    v.position.set(eye.x, 2 * h - eye.y, eye.z); look.set(look.x, -look.y, look.z).add(v.position); v.up.set(up.x, -up.y, up.z); v.lookAt(look); v.fov = cam.fov; v.aspect = cam.aspect; v.near = cam.near; v.far = Math.min(cam.far, 5000); v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix);
    FXU.mirM.value.multiplyMatrices(BIAS, v.projectionMatrix).multiply(v.matrixWorldInverse);
    // near plane laid into the surface, so nothing below it is drawn (oblique clipping, Lengyel)
    pl.setComponents(0, 1, 0, -(h - 0.03)).applyMatrix4(v.matrixWorldInverse); clip.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const m = v.projectionMatrix, e = m.elements; q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w; v.projectionMatrixInverse.copy(m).invert();
    const off = hide().filter((o) => o && o.visible); for (const o of off) o.visible = false; const sm = renderer.shadowMap, au = sm.autoUpdate, nu = sm.needsUpdate, old = renderer.getRenderTarget(), kk = FXU.mirK.value; sm.autoUpdate = false; sm.needsUpdate = false; FXU.mirK.value = 0; FXU.mir.value = null;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, v); renderer.setRenderTarget(old); sm.autoUpdate = au; sm.needsUpdate = nu; for (const o of off) o.visible = true; FXU.mirK.value = Math.max(kk, 0.06); this.k = Math.max(this.k, 0.06); FXU.mir.value = this.rt.texture;
  }
  off() { this.k = 0; this.y = null; FXU.mirK.value = 0; mirrorList.length = 0; }
  dispose() { this.off(); if (this.rt) { this.rt.dispose(); this.rt = null; FXU.mir.value = null; } }
}
