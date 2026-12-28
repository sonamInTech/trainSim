// The way from the lit scene to the screen on High and Ultra, on the library "postprocessing" (vendor/postprocessing, Zlib licence).
//   LightPass (fx.js)   draws the scene with depth, adds contact shadows (N8AO) and light in the air
//   one full-screen step glow, film curve, sRGB and colour grade together: every full-size picture in between costs a tablet dear
//   SMAA                Ultra only, on the finished colours
import { THREE } from '../lib/util.js';
import { EffectComposer, EffectPass, Effect, Pass, RenderPass, BloomEffect, SMAAEffect, SMAAPreset, BlendFunction } from 'postprocessing';

// One invalid pixel (NaN or infinity from any shader) is spread by the blur of the glow into a big black square. The glow therefore
// reads the picture through this guard; it looks at the bits, because GPUs may optimise isnan() away.
const SAFE = 'vec4 safeTexel(sampler2D t, vec2 uv) { vec4 c = texture2D(t, uv); uvec4 e = floatBitsToUint(c) & uvec4(0x7f800000u); return any(equal(e, uvec4(0x7f800000u))) ? vec4(0.0, 0.0, 0.0, 1.0) : clamp(c, 0.0, 200.0); }\n';
function guard(mat) { const was = mat.fragmentShader; mat.fragmentShader = was.replace('void main()', SAFE + 'void main()').replace('texture2D(inputBuffer,vUv)', 'safeTexel(inputBuffer,vUv)'); if (!mat.fragmentShader.includes('safeTexel(inputBuffer')) console.error('post.js: the guard of the glow found no place'); mat.needsUpdate = true; }

// film curve (the project's own, look.js), sRGB, then what a photo lab does: white balance, contrast, saturation, vignette, fine grain
class FilmEffect extends Effect {
  constructor(graded) {
    super('Film', `#include <tonemapping_pars_fragment>
uniform float sat, contrast, vignette, grain; uniform vec3 tint, lift;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 col = ACESFilmicToneMapping(max(inputColor.rgb, 0.0)); col = mix(pow(col, vec3(0.41666)) * 1.055 - 0.055, col * 12.92, vec3(lessThanEqual(col, vec3(0.0031308))));
  #ifdef GRADED
  col *= tint; col += lift * (1.0 - col); col = (col - 0.5) * contrast + 0.5; float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(vec3(l), col, sat);
  vec2 q = uv - 0.5; col *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(q, q) * 2.2);
  col += (fract(sin(dot(gl_FragCoord.xy + grain, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * (0.006 + 0.012 * (1.0 - smoothstep(0.0, 0.5, l))); // also keeps mist and night sky free of colour steps
  #endif
  outputColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`, { blendFunction: BlendFunction.SRC, defines: new Map(graded ? [['GRADED', '1']] : []), uniforms: new Map(Object.entries({ sat: 1.05, contrast: 1.03, vignette: 0.1, grain: 0, tint: new THREE.Vector3(1, 1, 1), lift: new THREE.Vector3() }).map(([k, v]) => [k, new THREE.Uniform(v)])) });
  }
}
class LightStep extends Pass { constructor(light) { super('Light'); this.light = light; this.needsSwap = false; } render(renderer, input) { this.light.render(renderer, null, input); } setSize(w, h) { this.light.setSize(w, h); } dispose() { this.light.dispose(); } }

export class Post {
  // light: a LightPass or null; samples: for a scene drawn without it
  constructor(renderer, scene, camera, { light = null, samples = 4, bloom = false, grade = false, smaa = false } = {}) {
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: light ? 0 : samples, depthBuffer: !light }); renderer.autoClear = true; // the library switches it off for all
    this.composer.addPass(light ? new LightStep(light) : new RenderPass(scene, camera)); this.bloom = null;
    if (bloom) { this.bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 0.95, luminanceSmoothing: 0.25, intensity: 0.3, radius: 0.6, levels: 6 }); guard(this.bloom.luminanceMaterial); this.bloom.luminancePass.resolution.scale = 0.5; } // a soft glow needs no full-size picture of its own
    this.film = new FilmEffect(grade); this.graded = grade; const add = (...fx) => { const p = new EffectPass(camera, ...fx); p.encodeOutput = false; this.composer.addPass(p); }; // the film step writes finished colours itself
    add(...(this.bloom ? [this.bloom, this.film] : [this.film])); if (smaa) add(new SMAAEffect({ preset: SMAAPreset.HIGH }));
  }
  tune(night, g, contrast) {
    if (this.bloom) { this.bloom.intensity = 0.3 + night * 0.35; this.bloom.luminanceMaterial.threshold = 0.95 - night * 0.12; }
    if (this.graded && g) { const u = this.film.uniforms, k = 0.06, to = (n, v) => { u.get(n).value += (v - u.get(n).value) * k; }; to('sat', g.sat); to('contrast', g.con * contrast); to('vignette', g.vig); u.get('tint').value.lerp(new THREE.Vector3(...g.tint), k); u.get('lift').value.lerp(new THREE.Vector3(...g.lift), k); u.get('grain').value = (performance.now() * 0.06) % 97; }
  }
  setSize(w, h) { this.composer.setSize(w, h, false); }
  render() { this.composer.render(); }
  dispose() { this.composer.dispose(); }
}
