// Rain drops bursting on the ground round the viewer: flat rings that open and fade in a third of a second. A fixed set of them is
// used over and over; a few are put down anew every frame.
import { THREE } from '../lib/util.js';

const N = 220, LIFE = 0.34;
export class Splash {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); this.born = new THREE.InstancedBufferAttribute(new Float32Array(N).fill(-9), 1); g.setAttribute('aT', this.born); this.uni = { uT: { value: 0 }, uC: { value: new THREE.Color(0.8, 0.86, 0.92) } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: this.uni,
      vertexShader: `attribute float aT; uniform float uT; varying vec2 vU; varying float vA; void main() { vU = uv * 2.0 - 1.0; vA = clamp((uT - aT) / ${LIFE}, 0.0, 1.0); vec3 p = position * (0.03 + 0.13 * sqrt(vA)); gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0); if (vA >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `uniform vec3 uC; varying vec2 vU; varying float vA; void main() { float r = length(vU), ring = smoothstep(0.62, 0.82, r) * (1.0 - smoothstep(0.84, 1.0, r)) + (1.0 - smoothstep(0.0, 0.3, r)) * step(vA, 0.3); gl_FragColor = vec4(uC, ring * (1.0 - vA) * 0.34); #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }`.replace('; #include', ';\n #include') });
    const im = this.im = new THREE.InstancedMesh(g, m, N); im.frustumCulled = false; im.visible = false; im.renderOrder = 2; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.born.setUsage(THREE.DynamicDrawUsage); scene.add(im); this.k = 0; this.t = 0;
  }
  update(dt, rain, cam, heightAt, night = 0) { // heightAt(x, z): the ground, or null where nothing should splash
    const im = this.im; im.visible = rain > 0; if (!rain) return; this.t += dt; this.uni.uT.value = this.t; this.uni.uC.value.setRGB(0.8, 0.86, 0.92).multiplyScalar(1 - 0.8 * night); const e = cam.matrixWorld.elements, fx = -e[8], fz = -e[10], A = im.instanceMatrix.array; let put = Math.min(18, Math.ceil(N / LIFE * dt * rain));
    while (put-- > 0) { const r = 1.5 + Math.random() ** 1.5 * 24, a = Math.atan2(fz, fx) + (Math.random() - 0.5) * 2.2, x = e[12] + Math.cos(a) * r, z = e[14] + Math.sin(a) * r, y = heightAt(x, z), i = this.k = (this.k + 1) % N; if (y === null || Math.abs(y - e[13]) > 14) continue; A.fill(0, i * 16, i * 16 + 16); A[i * 16] = A[i * 16 + 5] = A[i * 16 + 10] = A[i * 16 + 15] = 1; A[i * 16 + 12] = x; A[i * 16 + 13] = y + 0.03; A[i * 16 + 14] = z; this.born.array[i] = this.t; }
    im.instanceMatrix.needsUpdate = this.born.needsUpdate = true;
  }
  dispose() { this.im.parent && this.im.parent.remove(this.im); this.im.geometry.dispose(); this.im.material.dispose(); this.im.dispose(); }
}
