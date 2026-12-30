// Graphics settings: presets, device auto-detection, and the targets of the colour grade (post.js).
import { THREE } from '../lib/util.js';

export const PRESETS = {
  mobile: { shadows: 'low', scale: 0.9, draw: 'phone', veg: 0.45, tex: 'medium', aa: 'msaa', post: false, ao: false, fx: false, relief: false, weather: 'reduced', bright: 1, contrast: 1, adapt: true, dpr: 1.25 },
  low: { shadows: 'off', scale: 0.75, draw: 'near', veg: 0.3, tex: 'low', aa: 'msaa', post: false, ao: false, fx: false, relief: false, weather: 'reduced', bright: 1, contrast: 1, adapt: true, dpr: 1 },
  medium: { shadows: 'medium', scale: 1, draw: 'medium', veg: 0.6, tex: 'medium', aa: 'msaa', post: false, ao: false, fx: false, relief: true, weather: 'full', bright: 1, contrast: 1, adapt: true, dpr: 1.25 },
  high: { shadows: 'high', scale: 1, draw: 'far', veg: 1, tex: 'high', aa: 'msaa', post: true, ao: true, fx: true, relief: true, weather: 'full', bright: 1, contrast: 1, adapt: true, dpr: 1.5 },
  ultra: { shadows: 'ultra', scale: 1, draw: 'ultra', veg: 1.3, tex: 'high', aa: 'smaa', post: true, ao: true, fx: true, relief: true, weather: 'full', bright: 1, contrast: 1, adapt: false, dpr: 2 },
};
export const OPTIONS = {
  shadows: [['off', 'Off'], ['low', 'Low (1024)'], ['medium', 'Medium (2048)'], ['high', 'High (4096)'], ['ultra', 'Ultra (4096, wide)']],
  scale: [[0.5, '50%'], [0.67, '67%'], [0.75, '75%'], [0.85, '85%'], [1, '100%']],
  draw: [['phone', 'Short (0.6 km, phones)'], ['near', 'Near (0.8 km)'], ['medium', 'Medium (1.3 km)'], ['far', 'Far (1.9 km)'], ['ultra', 'Ultra (2.5 km)']],
  veg: [[0.3, 'Sparse'], [0.6, 'Medium'], [1, 'Dense'], [1.3, 'Very dense']],
  tex: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']],
  aa: [['off', 'Off'], ['msaa', 'MSAA 4x'], ['smaa', 'MSAA + SMAA']],
  post: [[false, 'Off'], [true, 'Bloom + colour grading']],
  ao: [[false, 'Off'], [true, 'On']],
  fx: [[false, 'Off'], [true, 'On']],
  relief: [[false, 'Off'], [true, 'On']],
  weather: [['reduced', 'Reduced'], ['full', 'Full']],
  bright: [[0.85, 'Darker'], [1, 'Normal'], [1.15, 'Brighter'], [1.3, 'Brightest']],
  contrast: [[0.92, 'Soft'], [1, 'Normal'], [1.08, 'Strong']],
  adapt: [[false, 'Off'], [true, 'On (keeps frame rate)']],
  dpr: [[1, '1x'], [1.25, '1.25x'], [1.5, '1.5x'], [2, '2x (sharpest)']],
};
export const LABELS = { shadows: 'Shadow quality', scale: 'Render resolution', draw: 'Draw distance', veg: 'Vegetation density', tex: 'Texture quality', aa: 'Anti-aliasing', post: 'Post-processing', ao: 'Ambient occlusion', fx: 'Sunbeams, mist and reflections', relief: 'Surface depth (parallax)', weather: 'Weather effects', bright: 'Brightness (exposure)', contrast: 'Contrast (with post-processing)', adapt: 'Adaptive quality', dpr: 'Max pixel ratio' };
export const DRAW = { phone: [200, 600], near: [300, 800], medium: [400, 1300], far: [500, 1900], ultra: [600, 2500] }; // metres behind / ahead
// shadows of the sun (world/shadows.js): dots along the side of each of the three maps, half their sides in metres, edge = soft edges by distance, turn = drawn in every n-th picture
export const SHADOW = { low: { tile: 768, half: [30, 95, 300], edge: false, turn: [1, 3, 9] }, medium: { tile: 1280, half: [36, 115, 360], edge: false, turn: [1, 2, 8] }, high: { tile: 2048, half: [42, 130, 400], edge: true, turn: [1, 2, 6] }, ultra: { tile: 2730, half: [50, 150, 420], edge: true, turn: [1, 1, 4] } };

// Pick a sensible preset for this device; never Ultra automatically.
// Device profile from the GPU name, input type and screen: picks the starting preset. Adaptive quality then tunes
// it from measured frame times, so a wrong guess corrects itself within a few seconds.
export function detectProfile(renderer) {
  let coarse = false; try { coarse = matchMedia('(pointer: coarse)').matches; } catch (e) {}
  const small = Math.min(innerWidth, innerHeight) < 700, ua = navigator.userAgent || '';
  const ipad = /iPad|Macintosh/.test(ua) && 'ontouchend' in document, iphone = /iPhone|iPod/.test(ua), android = /Android/.test(ua);
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
  let gpu = ''; try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER)); } catch (e) {}
  const T = (re) => re.test(gpu);
  const soft = T(/SwiftShader|llvmpipe|Software|Basic Render/i);
  const highDesk = T(/RTX [2-9]\d{3}|RTX A\d|RX [67]\d{3}|RX 9\d{3}|Radeon Pro W|Apple M[1-9] (Pro|Max|Ultra)|Arc A7/i);
  const midDesk = T(/GTX 1[0-6]\d{2}|RTX|Radeon RX|Radeon Pro|Arc|Apple M\d|Quadro/i);
  const integ = T(/Iris|UHD|Radeon\(TM\) Graphics|Radeon Graphics|Vega \d/i), oldInteg = T(/Intel\(R\) HD Graphics [2-5]\d{2}|HD Graphics [2-5]\d{3}|Mali-4|Mali-T|Adreno \(TM\) [2-5]\d{2}|PowerVR/i);
  const flagMobile = T(/Adreno \(TM\) (7[3-9]\d|8\d{2})|Mali-G7[1-9]|Mali-G[7-9]\d{2}|Immortalis|Xclipse/i);
  let preset, profile;
  if (soft) { preset = 'low'; profile = 'Software renderer'; }
  else if (iphone || (coarse && small)) { preset = flagMobile || iphone ? 'mobile' : oldInteg ? 'low' : 'mobile'; profile = iphone ? 'iPhone' : 'Phone'; }
  else if (ipad) { preset = 'medium'; profile = 'iPad'; }
  else if (coarse || android) { preset = oldInteg ? 'low' : flagMobile ? 'medium' : 'mobile'; profile = 'Tablet'; }
  else if (oldInteg) { preset = 'low'; profile = 'Older laptop'; }
  else if (highDesk) { preset = 'ultra'; profile = /Apple/.test(gpu) ? 'Apple Silicon (Pro/Max)' : 'Gaming PC'; }
  else if (midDesk) { preset = 'high'; profile = /Apple/.test(gpu) ? 'Apple Silicon Mac' : 'Gaming laptop / desktop'; }
  else if (integ || /Apple GPU/.test(gpu)) { preset = mem <= 4 || cores <= 4 ? 'low' : 'medium'; profile = /Apple/.test(gpu) ? 'Mac' : 'Laptop (integrated graphics)'; }
  else { preset = mem <= 4 || cores <= 4 ? 'medium' : 'high'; profile = 'Desktop'; }
  return { preset, profile, gpu: gpu.replace(/ANGLE \(|\)$|Direct3D11 vs_5_0 ps_5_0, D3D11|, OpenGL.*$/g, '').trim() };
}
// Battery saver: caps applied on top of any preset while the device runs on battery (or always, if chosen).
// A laptop GPU on battery gets a small fraction of its plugged-in power, so the expensive full-screen work goes
// first: pixel ratio 1, no AO/air light/reflections/SMAA/bloom (no off-screen HDR chain at all), 2048 shadows refreshed every second
// frame, medium draw distance, and adaptive quality always on. Vegetation and texture quality are left alone.
const SH_ORDER = ['off', 'low', 'medium', 'high', 'ultra'], DR_ORDER = ['phone', 'near', 'medium', 'far', 'ultra'];
export function batteryCap(g) {
  const c = { ...g, battery: true };
  c.dpr = Math.min(g.dpr || 1, 1); c.post = false; c.ao = false; c.fx = false; if (c.aa === 'smaa') c.aa = 'msaa';
  if (SH_ORDER.indexOf(c.shadows) > 2) c.shadows = 'medium';
  if (DR_ORDER.indexOf(c.draw) > 2) c.draw = 'medium';
  c.adapt = true; c.shadowEvery = 2;
  return c;
}
// Memory saver: only after the device has taken the graphics away twice in half an hour (tablets short of memory). Every effect
// stays; the buffers behind them get smaller.
export function memoryCap(g) {
  const c = { ...g, memory: true, samples: 2 }; c.dpr = Math.min(g.dpr || 1, 1.25); if (SH_ORDER.indexOf(c.shadows) > 2) c.shadows = 'medium'; return c;
}
export function detectPreset(renderer) { return detectProfile(renderer).preset; }
// Resolve the stored settings into a full option set.
export function resolve(st) {
  const preset = st.preset && st.preset !== 'custom' ? st.preset : 'high';
  const base = PRESETS[preset] || PRESETS.high;
  return st.preset === 'custom' ? { ...base, ...(st.custom || {}), preset: 'custom' } : { ...base, preset };
}

// Grade targets by time of day and weather (night: cool and desaturated; golden hour: warm; rain: cool, flat).
export function gradeFor(sky) {
  const n = sky.night, w = sky.weatherId || 'clear', gold = sky.gold || 0;
  let sat = 1.06, con = 1.04, tint = [1, 1, 1], lift = [0.0, 0.0, 0.0];
  tint = [1.03 + gold * 0.01, 1.004, 0.96 + gold * 0.005]; // a trace of warmth by day
  if (w === 'rain' || w === 'monsoon' || w === 'storm') { sat = 0.86; con = 1.0; tint = [0.97, 0.99, 1.03]; }
  if (w === 'fog') { sat = 0.82; con = 0.94; lift = [0.02, 0.02, 0.025]; }
  if (w === 'cloudy') { sat = 0.95; con = 1.0; }
  sat = sat * (1 - n * 0.28); tint = tint.map((t, i) => t * (1 - n * [0.1, 0.04, -0.06][i]));
  return { sat, con, tint, lift, vig: 0.08 + n * 0.18 };
}
