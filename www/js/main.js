import { charted } from './world/corridor.js';
import { openRouteMap } from './routeMap.js';
import { stationButton } from './stationPicker.js';
// Indian Railways: The Ultimate Journey: app shell, screens, input and the main loop.
import { THREE, clamp } from './lib/util.js';
import { Session, fmt } from './game/session.js';
import { Showroom } from './game/showroom.js';
import { AudioEngine } from './game/audio.js';
import { Save } from './game/save.js';
import { MISSIONS, RANKS, rankFor, ACHIEVEMENTS, dailyChallenge, OPTIONAL_TEXT } from './game/missions.js';
import { TRAINS, FORMATIONS, COACH_LIBRARY, REFERENCE_MANIFEST, RESEARCH_LIMITS, COACH_LIVERIES } from './trains/database.js';
import { ROUTES as CLASSIC, REAL, registerRoute, resolveRoute } from './world/route.js';
const ROUTES = { ...CLASSIC, ...REAL }; // both worlds; Settings > World decides which one Free Roam offers
import { STATIONS, getStation } from './data/StationDatabase.js';
import { TRAIN_SERVICES } from './data/TrainServiceDatabase.js';
import { planJourney, synthesizeCorridorRoute, setDistances } from './game/RoutePlanner.js';
import { WEATHER, TIMES } from './world/sky.js';
import { CAM_MODES } from './game/camera.js';
import { DEV, UPDATED } from './build.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LightPass } from './game/fx.js';
import { Post } from './game/post.js';
import { Mirror } from './game/mirror.js';
import { FXU } from './world/surface.js';
import { loadReal } from './world/real.js';
import { loadTowns } from './world/townMap.js';
import { PerfMonitor } from './game/perf.js';
import { Adaptive, LADDER } from './game/adaptive.js';
import { Probes } from './world/probes.js';
import { PRESETS, OPTIONS, LABELS, DRAW, SHADOW, detectPreset, detectProfile, resolve, gradeFor, batteryCap, memoryCap } from './game/gfx.js';
import { applyGrime } from './lib/materials.js';
import { grimeMaps } from './world/nature.js';
import { parseOSM, matchStation, osmSave, osmKeys, osmDelete } from './world/city.js';
import { STATION_GEO, GEO_SOURCES } from './data/geo.js';
import { loadBlenderCharacters } from './world/creatures.js';
import { loadFolk } from './world/folk.js';
import { preloadPhotos } from './world/photo.js';
{
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const loadEl = $('#load'), loadMsg = $('#loadMsg');
window.addEventListener('error', (e) => { console.error(e.error || e); loadMsg.textContent = 'Error: ' + e.message; loadEl.classList.remove('done'); });
try { await Promise.all([loadBlenderCharacters(), loadFolk(), Promise.race([preloadPhotos(), new Promise((r) => setTimeout(r, 12000))]), Promise.race([Promise.all(['800 60px "Noto Sans Devanagari"', '800 60px "Noto Sans Gurmukhi"', '700 60px "Barlow Condensed"'].map((f) => document.fonts.load(f, 'अਅA'))), new Promise((r) => setTimeout(r, 2500))])]); } catch (e) {}

const save = Save.load(); setDistances(save.settings.distances);
// Dev build: everything unlocked on every launch (new trains, routes and missions included), max rank, unlimited coins.
function devUnlock() {
  if (!DEV) return;
  save.owned = [...new Set([...save.owned, ...Object.keys(TRAINS), ...Object.keys(FORMATIONS)])];
  save.xp = Math.max(save.xp, RANKS[RANKS.length - 1].xp); save.coins = Math.max(save.coins, 9999999);
  Save.save(); Object.assign(save, Save.data);
}
devUnlock();
{ const v = document.createElement('div'); v.textContent = 'Updated ' + UPDATED; v.className = 'muted'; v.style.cssText = 'font-size:13px;margin-top:4px'; $('#menu .brand').appendChild(v); }
if (DEV) { document.title = '[DEV] ' + document.title; const tag = document.createElement('div'); tag.textContent = 'DEV BUILD · all unlocked'; $('#settings .sheet').appendChild(tag); tag.style.cssText='color:var(--acc);font-size:12px'; }
// With the effects of High and Ultra the picture is smoothed in the game's own buffers. Smoothing the canvas as well would only
// cost memory (70 MB on a tablet), so it is left out; presets without effects then get a small chain of their own.
const canvasAA = !(save.settings.gfx && !save.settings.gfx.auto && resolve(save.settings.gfx).post);
const renderer = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: canvasAA, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
{ const g = grimeMaps().rough; g.repeat.set(6, 2); applyGrime(g); }
const perf = new PerfMonitor(renderer);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 4000);
const app = { renderer, scene, camera, audio: new AudioEngine(), save: Save, session: null, showroom: null, mode: 'menu', paused: false, last: null };
window.__app = app; app.perf = perf; app.THREE = THREE;
addEventListener('keydown', (e) => { if (e.key === 'F2') { perf.toggle(); e.preventDefault(); } });
app.start = (o) => startSession(o);
app.setGfx = (preset, custom) => { save.settings.gfx = custom ? { preset: 'custom', custom: { ...PRESETS[preset], ...custom } } : { preset }; Save.save(); applyQuality(); return resolve(save.settings.gfx); };
// Rendering pipeline driven by the graphics settings. With post-processing, AO or SMAA on, the scene goes
// through: multisampled HDR render -> [ambient occlusion + light in the air, game/fx.js] -> glow, film curve, sRGB and colour grade in one step -> [SMAA] (game/post.js).
let post = null, light = null, gfx = null; const mirror = new Mirror();
let baseRatio = 1, adaptStep = LADDER[0], adaptStable = 0;
let coarsePointer = false; try { coarsePointer = matchMedia('(pointer: coarse)').matches; } catch (e) {}
// runtime quality ladder driven by measured frame times (see game/adaptive.js)
let ultraNote = 0, ultraSlow = 0;
const adaptive = new Adaptive((step, level) => {
  const postChanged = step.post !== adaptStep.post; adaptStep = step; adaptStable = 0;
  renderer.setPixelRatio(baseRatio * step.res); if (postChanged) setupComposer(); resize();
  if (app.session && app.session.world) applyWorldGfx(app.session.world);
});
function currentGfx() {
  const st = save.settings;
  app.profile = detectProfile(renderer);
  if (!st.gfx) st.gfx = { preset: { low: 'low', medium: 'medium' }[st.quality] || detectPreset(renderer), auto: true };
  else if (st.gfx.auto) st.gfx.preset = detectPreset(renderer); // Auto follows the current detection (older saves kept Ultra on laptops)
  let g = resolve(st.gfx); if (st.memSave) g = memoryCap(g);
  return batteryActive() ? batteryCap(g) : g;
}
// Battery saver: 'auto' (default) applies the caps only while unplugged; 'on' always; 'off' never.
function batteryActive() { const m = save.settings.batterySaver || 'auto'; return m === 'on' || (m === 'auto' && !!app.onBattery); }
// Frame-rate limit: 'auto' = 60 fps on battery, unlimited when plugged in. A 120-165 Hz laptop panel otherwise
// makes the GPU draw two to three times more frames than a train simulator needs, which is what drains a battery.
function fpsCap() { const c = save.settings.fpsCap ?? 'auto'; return c === 'auto' ? (batteryActive() ? 60 : 0) : +c || 0; }
function setupComposer() {
  if (post) { post.dispose(); post = light = null; }
  const useBloom = gfx.post && (!gfx.adapt || adaptStep.post), useLight = (gfx.ao || gfx.fx) && (!gfx.adapt || adaptStep.post), ms = gfx.aa === 'off' ? 0 : gfx.samples || 4;
  FXU.relief.value = gfx.relief === false || gfx.adapt && gfx.post && !adaptStep.post ? 0 : 1; if (!gfx.fx) mirror.off();
  if (!gfx.post && !gfx.ao && !gfx.fx && gfx.aa !== 'smaa' && (canvasAA || gfx.aa === 'off')) return;
  if (useLight) { const top = gfx.preset === 'ultra' || gfx.shadows === 'ultra'; light = new LightPass(scene, camera, { samples: ms, ao: gfx.ao, aoN: top ? 16 : 8, fogN: top ? 16 : 9, maxD: top ? 170 : 120 }); }
  post = new Post(renderer, scene, camera, { light, samples: ms, bloom: useBloom, grade: gfx.post, smaa: gfx.aa === 'smaa' });
}
function applyQuality() {
  gfx = currentGfx(); window.__gfx = gfx;
  // never render more pixels than the preset's pixel-ratio cap, whatever the screen's devicePixelRatio
  const dpr = window.devicePixelRatio || 1, cap = gfx.dpr || 1.5;
  baseRatio = Math.min(dpr, cap) * gfx.scale; renderer.setPixelRatio(baseRatio * (gfx.adapt ? adaptStep.res : 1));
  // frame-time targets per device class; Ultra may only trade resolution (ladder steps 0-2), never its effects
  adaptive.enabled = !!gfx.adapt; adaptive.target = Math.max(coarsePointer ? 33.3 : /integrated|^Mac$/.test((app.profile || {}).profile || '') ? 22 : 17.5, fpsCap() ? 1000 / fpsCap() * 1.04 : 0);
  perf.always = !!gfx.adapt; // GPU timer queries feed adaptive quality (tells real GPU load from a browser frame cap)
  adaptive.maxLevel = gfx.preset === 'ultra' ? 2 : undefined; ultraNote = 0;
  renderer.shadowMap.enabled = gfx.shadows !== 'off';
  THREE.Texture.DEFAULT_ANISOTROPY = { low: 2, medium: 4, high: Math.min(16, renderer.capabilities.getMaxAnisotropy()) }[gfx.tex];
  if (app.session && app.session.world) applyWorldGfx(app.session.world);
  setupComposer();
  resize();
}
// battery state (Chromium browsers and Electron; elsewhere the Battery saver setting can be switched on by hand)
(async () => {
  try {
    if (!navigator.getBattery) return; const b = await navigator.getBattery();
    const upd = () => {
      const v = !b.charging; if (v === !!app.onBattery) return; app.onBattery = v;
      if (!gfx) return; applyQuality(); startAdaptive();
      if (app.session && app.mode === 'drive' && (save.settings.batterySaver || 'auto') === 'auto') app.session.flash(v ? 'On battery: battery saver graphics on (60 fps limit)' : 'Plugged in: full graphics restored');
    };
    b.addEventListener('chargingchange', upd); upd();
  } catch (e) { /* no Battery API */ }
})();
function applyWorldGfx(w) {
  if (!w || !gfx) return;
  const SL = ['low', 'medium', 'high', 'ultra'], si = Math.max(0, SL.indexOf(gfx.shadows) - (gfx.adapt ? adaptStep.shadow : 0)), S = SHADOW[SL[si]] || SHADOW.medium;
  w.sky.setShadowQuality(Math.min(S.tile, Math.floor(renderer.capabilities.maxTextureSize / 3)), S.half, { ...S, small: coarsePointer || !!gfx.memory }); // tablets: two bytes a dot, 38 MB in all on High
  const dd = DRAW[gfx.draw], dk = gfx.adapt ? adaptStep.draw : 1; w.setDrawDistance(Math.round(dd[0] * dk), Math.round(dd[1] * dk)); w.weatherFx = gfx.weather; w.lodScale = gfx.adapt ? adaptStep.lod : 1;
  const even = gfx.adapt && gfx.ao && !adaptStep.post ? 0.92 : 1, ex = (gfx.bright || 1) * even; // without the shade in corners the picture would jump brighter each time the ladder steps there
  if (w.sky.exposure !== ex) { w.sky.exposure = ex; w.sky.apply(); }
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (post) post.setSize(innerWidth, innerHeight); { const v = renderer.getDrawingBufferSize(new THREE.Vector2()); mirror.size(v.x, v.y); } }
let shadowTick = 0, shownAt = performance.now();
function drawScene() {
  // battery saver: the shadow map (a second render of everything that casts) is refreshed every Nth frame; the
  // sun barely moves, and the stored shadow matrix keeps last frame's map aligned with the world
  const sm = renderer.shadowMap; if (gfx && gfx.shadowEvery > 1 && sm.enabled && app.mode === 'drive') { sm.autoUpdate = false; if ((++shadowTick % gfx.shadowEvery) === 0) sm.needsUpdate = true; } else sm.autoUpdate = true;
  const live = app.session && app.session.world, fx = gfx && gfx.fx && (!gfx.adapt || adaptStep.fx) && live, tr = live && app.session.train;
  if (fx) mirror.update(renderer, scene, camera, () => [...live.detail.values(), live.sky.rain, live.sky.snow, tr && tr.cone, tr && tr.cabOn && tr.cabin.root]); else mirror.off();
  if (live) (app.probes ||= new Probes()).update(renderer, live, camera, gfx && gfx.shadows !== 'off' && gfx.probes !== false);
  if (light && live) { light.fog = !!fx; const s = app.session.s; light.tune(live.sky, tr, live.ground.height(s, -9), live.sky.t, (live.route.tunnels || []).reduce((k, q) => Math.max(k, clamp(Math.min(s - q.s0, q.s1 - s) / 20 + 0.5, 0, 1)), 0)); } if (tr && tr.cone) tr.cone.visible = !(light && light.fog && tr.beam); // the air itself is lit instead
  if (post) { const w = app.session && app.session.world; post.tune(w ? w.sky.night : 0, w && gradeFor(w.sky), gfx.contrast || 1); post.render(); } else renderer.render(scene, camera);
}
// A tablet reports many sizes while its bars slide or it is turned; every one would build all the picture buffers anew.
let resizeT = 0, seenW = innerWidth, seenH = innerHeight; addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (innerWidth === seenW && innerHeight === seenH) return; seenW = innerWidth; seenH = innerHeight; resize(); }, 160); });
// the showroom without canvas smoothing: through a multisampled buffer
let showAA = null;
function drawShowroom() {
  if (canvasAA || gfx.aa === 'off') { renderer.render(app.showroom.scene, camera); return; }
  const v = renderer.getDrawingBufferSize(new THREE.Vector2());
  if (!showAA || showAA.scene !== app.showroom.scene) { dropShowroomAA(); const c = new EffectComposer(renderer, new THREE.WebGLRenderTarget(v.x, v.y, { type: THREE.HalfFloatType, samples: 4 })); c.setPixelRatio(1); c.addPass(new RenderPass(app.showroom.scene, camera)); c.addPass(new OutputPass()); showAA = { c, scene: app.showroom.scene, w: 0, h: 0 }; }
  if (showAA.w !== v.x || showAA.h !== v.y) { showAA.c.setSize(v.x, v.y); showAA.w = v.x; showAA.h = v.y; }
  // the plain backdrop takes the film curve here too: hand it over so that it comes out as it is
  const bg = app.showroom.scene.background, was = bg && bg.isColor ? bg.getHex() : null; if (was === 0x1b1f24) bg.setRGB(0.0255, 0.0281, 0.0323);
  showAA.c.render(); if (was !== null) bg.setHex(was);
}
function dropShowroomAA() { if (!showAA) return; showAA.c.renderTarget1.dispose(); showAA.c.renderTarget2.dispose(); showAA.c.passes.forEach((p) => p.dispose && p.dispose()); showAA = null; }
// background tab: stop simulation and sound; on return, resume without a giant time step
document.addEventListener('visibilitychange', () => {
  const ctx = app.audio && app.audio.ctx;
  if (document.hidden) { if (ctx && ctx.state === 'running') ctx.suspend(); }
  else { shownAt = prev = performance.now(); perf.resetStats(); adaptive.reset(); if (ctx && ctx.state === 'suspended') ctx.resume(); }
});
// WebGL context loss (common on mobile when memory runs short): keep the page, show a notice, rebuild on restore
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); if (app.contextLost) return; app.contextLost = true;
  // twice in half an hour while the game was in front: the device is short of memory, so the buffers get smaller from now on
  if (!document.hidden && performance.now() - shownAt > 5000) { const st = save.settings, now = Date.now(); st.gfxLoss = [...(st.gfxLoss || []).filter((t) => now - t < 18e5), now]; if (st.gfxLoss.length >= 2 && !st.memSave) { st.memSave = true; st.gfxLoss = []; } Save.save(); }
  keepDrive();
  let n = document.getElementById('ctxLost'); if (!n) { n = document.createElement('div'); n.id = 'ctxLost'; n.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:rgba(10,12,16,.82);color:#fff;font:600 18px system-ui;z-index:99;text-align:center;padding:20px'; n.textContent = 'The device paused the graphics. Bringing you back to your drive…'; document.body.appendChild(n); }
  setTimeout(() => { if (app.contextLost) location.reload(); }, 6000);
});
renderer.domElement.addEventListener('webglcontextrestored', () => { app.contextLost = false; location.reload(); });
app.audio.setVolume(save.settings.volume);
app.audio.setAnnouncementMode(save.settings.annMode || 'bilingual'); app.audio.setRecorded(save.settings.sounds !== 'classic');
let paTimer = null;
app.audio.pa.onCaption = ({ en, hi, duration = 7.5 }) => {
  const box = $('#paBanner');
  if (!box) return;
  const mode = save.settings.annMode || 'bilingual';
  const html = mode === 'en' ? `<b>PA ·</b> ${esc(en)}`
    : mode === 'hi' ? `<b>PA ·</b> ${esc(hi)}`
      : `<b>PA ·</b> ${esc(en)}<br><span style="color:#ffd875">${esc(hi)}</span>`;
  box.innerHTML = html;
  box.style.display = 'block';
  clearTimeout(paTimer);
  paTimer = setTimeout(() => { box.style.display = 'none'; }, duration * 1000);
};
const paPreview = $('#paPreview');
app.audio.pa.onEnd = () => {
  clearTimeout(paTimer);
  $('#paBanner').style.display = 'none';
  paPreview.textContent = 'Preview announcement';
  paPreview.setAttribute('aria-pressed', 'false');
};
paPreview.onclick = () => {
  const playing = paPreview.getAttribute('aria-pressed') === 'true';
  app.audio.pa.clear();
  if (playing) return;
  app.audio.init();
  paPreview.textContent = 'Stop preview';
  paPreview.setAttribute('aria-pressed', 'true');
  app.audio.announce('arrive', { number: '12314', name: 'Sealdah Rajdhani Express', platform: 3 },
    { force: true, preview: true });
};
['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, () => app.audio.init(), { once: false }));

/* ---------------- screens ---------------- */
const show = (id) => { $$('.scr').forEach((s) => s.classList.toggle('on', s.id === id)); };
function goMenu() {
  app.audio.pa.clear();
  app.mode = 'menu'; show('menu'); renderProfile(); renderDaily();
  if (app.showroom) app.showroom.leave(); dropShowroomAA();
  if (!app.session) startAttract();
}
function renderProfile() {
  const r = rankFor(save.xp), nx = RANKS[r + 1];
  const pct = nx ? Math.round((save.xp - RANKS[r].xp) / (nx.xp - RANKS[r].xp) * 100) : 100;
  $('#profile').innerHTML = `<div class="chip"><svg class="glyph" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6L12 11L21 6M3 12L12 17L21 12"/></svg>${esc(RANKS[r].name)}<div class="xpbar"><i style="width:${pct}%"></i></div></div><div class="chip">XP <b>${save.xp}</b></div><div class="chip">₹ <b>${save.coins.toLocaleString('en-IN')}</b></div>`;
  const total = Object.values(save.stars).reduce((a, b) => a + b, 0);
  $('[data-go="career"]').title = `${total} of ${MISSIONS.length * 3} stars`;
}
function renderDaily() {
  const d = dailyChallenge(save), done = save.daily === d.key;
  $('#daily').innerHTML = `<div class="muted" style="font-size:13px">${esc(d.key)}</div><h3>${esc(d.mission.title)}</h3><p class="muted" style="margin:4px 0 10px;font-size:14px">${esc((WEATHER[d.weather] || WEATHER.clear).name)} on ${esc(ROUTES[d.mission.route].name)}. Double rewards${done ? ' (claimed today)' : ''}.</p><button class="pri" id="dailyGo">Play challenge</button>`;
  $('#dailyGo').onclick = () => startMission(d.mission, { weather: d.weather, daily: d.key });
}
$('#aboutBtn').onclick = () => $('#about').showModal();
function showTasks(open) {
  $('#hud .tr').hidden = !open;
  $('#tasks').setAttribute('aria-expanded', String(open));
}
$('#tasks').onclick = () => showTasks($('#hud .tr').hidden);
$$('[data-go]').forEach((b) => b.addEventListener('click', () => {
  const g = b.dataset.go;
  if (g === 'career') openCareer('all'); else if (g === 'timetable') openCareer('timetable'); else if (g === 'freight') openCareer('freight');
  else if (g === 'planner') openPlanner(); else if (g === 'free') openFree(); else if (g === 'collection') openCollection(); else if (g === 'settings') openSettings();
}));
// "Back" leads to the main menu, or from the settings of a paused drive to its pause menu
const goBack = () => { if (app.mode === 'pause') { app.audio.pa.clear(); pause(true); } else goMenu(); };
$$('[data-back]').forEach((b) => b.addEventListener('click', goBack));

/* ---------------- career ---------------- */
let careerFilter = 'all';
function openCareer(filter) {
  careerFilter = filter; show('career');
  $('#careerTitle').textContent = filter === 'timetable' ? 'Timetable services' : filter === 'freight' ? 'Freight duties' : 'Career';
  const tabs = [['all', 'All'], ['punjab', 'Punjab'], ['rajasthan', 'Thar'], ['ghats', 'Ghats'], ['konkan', 'Konkan'], ['himalaya', 'Himalaya'], ['gangetic', 'Gangetic'], ['timetable', 'Timetable'], ['freight', 'Freight'], ['ach', 'Achievements']];
  $('#careerTabs').innerHTML = tabs.map(([k, n]) => `<button data-f="${k}" aria-pressed="${k === filter}">${n}</button>`).join('');
  $$('#careerTabs button').forEach((b) => (b.onclick = () => openCareer(b.dataset.f)));
  if (filter === 'ach') {
    $('#missionGrid').innerHTML = ACHIEVEMENTS.map(([id, n, d]) => `<div class="card ${save.achievements.includes(id) ? '' : 'locked'}"><h3>${esc(n)}</h3><div class="meta">${esc(d)}</div><div>${save.achievements.includes(id) ? '<span class="ok">Unlocked</span>' : 'Locked'}</div></div>`).join('');
    return;
  }
  const list = MISSIONS.filter((m) => filter === 'all' || m.route === filter || (filter === 'timetable' && m.timetable) || (filter === 'freight' && (m.formation === 'freight' || m.formation === 'container' || m.formation === 'superfreight')));
  $('#missionGrid').innerHTML = list.map((m) => {
    const locked = m.rank > rankFor(save.xp), st = save.stars[m.id] || 0, f = FORMATIONS[m.formation];
    return `<button class="card ${locked ? 'locked' : ''}" data-m="${m.id}" ${locked ? 'disabled' : ''}><div class="meta">${esc(ROUTES[m.route].name)} · ${esc(f.name)}${m.loco ? ' · ' + esc(TRAINS[m.loco].name) : ''}</div><h3>${esc(m.title)}</h3><div class="meta">${esc(m.desc)}</div><div class="row" style="justify-content:space-between"><span class="stars">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span><span class="meta">${locked ? 'Requires ' + esc(RANKS[m.rank].name) : `${m.xp} XP · ₹${m.coins}`}</span></div></button>`;
  }).join('');
  $$('#missionGrid [data-m]').forEach((b) => (b.onclick = () => startMission(MISSIONS.find((m) => m.id === b.dataset.m))));
}

/* ---------------- India Network Planner ---------------- */
let plFrom = 'NDLS', plTo = 'SDAH', plChoice = null, activeConnectQueue = null;
const sortedStations = [...STATIONS].sort((a, b) => (b.hub ? 1 : 0) - (a.hub ? 1 : 0) || a.name.localeCompare(b.name));
function openPlanner(fromCode = plFrom, toCode = plTo) {
  plFrom = fromCode; plTo = toCode;
  show('planner');
  const weatherEl = $('#plWeather');
  if (!weatherEl.options.length) {
    weatherEl.innerHTML = Object.entries(WEATHER).map(([k, w]) => `<option value="${k}" ${k === 'clear' ? 'selected' : ''}>${w.name}</option>`).join('');
  }
  const renderPlan = () => {
    stationButton($('#plFrom'), 'Departure station', getStation(plFrom), sortedStations, s => {
      if (s.code === plTo) plTo = plFrom;
      plFrom = s.code; renderPlan();
    });
    stationButton($('#plTo'), 'Destination station', getStation(plTo), sortedStations, s => {
      if (s.code === plFrom) plFrom = plTo;
      plTo = s.code; renderPlan();
    });
    const plan = planJourney(plFrom, plTo);
    const cards = [];
    plan.direct.forEach((d, idx) => {
      cards.push({ kind: 'direct', key: 'd:' + d.service.number, direct: d, label: `${d.service.number} ${d.service.name}` });
    });
    plan.connecting.forEach((c, idx) => {
      cards.push({ kind: 'connect', key: 'c:' + idx, connect: c, label: `${c.legs.length}-leg connection (${c.transfers.join(' → ')})` });
    });
    if (plan.physicalPath) {
      const route = synthesizeCorridorRoute({ fromCode: plFrom, toCode: plTo, formation: 'passenger' });
      cards.push({ kind: 'free', key: 'free', route, label: `Custom Corridor Express (${plFrom} → ${plTo})` });
    }
    plChoice = (plChoice && cards.find((c) => c.key === plChoice.key)) || cards[0] || null;

    const svcBox = $('#plServices');
    if (!cards.length) {
      svcBox.innerHTML = '<div class="card"><h3>Select two different stations</h3><div class="meta">Choose a departure station and destination across India.</div></div>';
      $('#plDetail').innerHTML = ''; $('#plStart').disabled = true; return;
    }

    svcBox.innerHTML = cards.map((c) => {
      const sel = plChoice && plChoice.key === c.key ? 'sel' : '';
      if (c.kind === 'direct') {
        const { service: s, dep, arr, stops, legDistanceKm } = c.direct;
        return `<button class="svcCard ${sel}" data-pk="${esc(c.key)}"><div class="row" style="justify-content:space-between"><span class="badge">${esc(s.category)}</span><span class="meta">${esc(s.days.join(' '))}</span></div><h3>${esc(s.number)} · ${esc(s.name)}</h3><div class="meta">Dep ${esc(dep || '—')} (${esc(plFrom)}) → Arr ${esc(arr || '—')} (${esc(plTo)}) · ${legDistanceKm} km · ${stops.length} stops · ${esc(s.locoName)}</div></button>`;
      }
      if (c.kind === 'connect') {
        const legs = c.connect.legs;
        return `<button class="svcCard ${sel}" data-pk="${esc(c.key)}"><div class="row" style="justify-content:space-between"><span class="badge" >Change at ${esc(c.connect.transfers.map(k => getStation(k).name).join(' · '))}</span><span class="meta">${c.connect.totalKm} km</span></div><h3>${legs.map((l) => esc(l.service.number)).join(' → ')}</h3><div class="meta">${legs.map((l) => `${esc(l.fromCode)}→${esc(l.toCode)}: ${esc(l.service.name)}`).join(' · ')}</div></button>`;
      }
      return `<button class="svcCard ${sel}" data-pk="free"><div class="row" style="justify-content:space-between"><span class="badge">Free Roam Corridor</span><span class="meta">≈${c.route.realDistanceKm} km · ${c.route.stations.length} stations</span></div><h3>Custom Service: ${esc(plan.from.name)} → ${esc(plan.to.name)}</h3><div class="meta">Passenger · All stations · Customize in Free Roam</div></button>`;
    }).join('');

    $$('#plServices [data-pk]').forEach((b) => (b.onclick = () => { plChoice = cards.find((x) => x.key === b.dataset.pk); renderPlan(); }));

    const det = $('#plDetail');
    $('#plStart').disabled = !plChoice;
    if (plChoice.kind === 'direct') {
      const { service: s } = plChoice.direct;
      const route = synthesizeCorridorRoute({ serviceNumber: s.number, fromCode: plFrom, toCode: plTo });
      const f = FORMATIONS[s.formation] || FORMATIONS.passenger;
      const cars = (f.cars || []).slice(0, 14).map((x) => `<span class="chip" style="font-size:11px;padding:2px 6px">${esc(Array.isArray(x) ? x[1] : (x.code || x.t?.toUpperCase()))}</span>`).join('');
      const more = (f.cars || []).length > 14 ? `<span class="muted" style="font-size:12px">+${f.cars.length - 14} more</span>` : '';
      const count = route.scheduledStopIndices.length;
      det.innerHTML = `<h3>${esc(s.number)} · ${esc(s.name)}</h3>
        <div class="meta">${route.realDistanceKm} km · ${esc(s.locoName)} · ${s.vmax} km/h · ${s.confidence === 'published' ? 'Published schedule' : 'Simulation'}</div>
        <div class="row" style="justify-content:space-between;gap:5px">
          <b>${count} stops · ${route.stations.length - count} pass</b>
          <label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="showPass" style="width:16px;height:16px;accent-color:var(--acc)">Show all stations</label>
        </div>
        <div id="serviceStops" style="overflow:auto;min-height:150px;flex:1"></div>
        <details><summary>${esc(s.formationName)} · ${f.cars?.length || 0} cars</summary><div class="row" style="gap:4px">${cars}${more}</div></details>
        <button id="plCustomize" type="button">Customize in Free Roam</button>`;
      const renderStops = () => {
        const all = $('#showPass').checked;
        $('#serviceStops').innerHTML = route.stations.filter(st => all || st.scheduled).map(st =>
          `<div class="stRow ${st.scheduled ? 'stop' : 'pass'}">
            <span style="width:58px;flex:none" class="muted">${st.realKm} km</span>
            <span style="flex:1">${st.scheduled ? '● ' : '· '}${esc(st.name)} <small class="muted">${esc(st.code)}</small></span>
            <span>${st.scheduled ? [st.arr,st.dep].filter(Boolean).join(' – ') : 'Pass'}</span>
          </div>`).join('');
      };
      $('#showPass').onchange = renderStops;
      renderStops();
      $('#plCustomize').onclick = () => { preferredFormation = s.formation; freeRoute = 'india'; freeIndiaFrom = plFrom; freeIndiaTo = plTo; openFree(); };
    } else if (plChoice.kind === 'connect') {
      const c = plChoice.connect;
      det.innerHTML = `<h3>Multi-Leg Connecting Journey (${c.fromCode || plFrom} → ${plTo})</h3>
        <div class="meta">Change trains at ${esc(c.transfers.map(k => getStation(k).name).join(' and '))} · ${c.totalKm} km${c.transfers.includes('KLK') ? ' · Gauge change' : ''}</div>
        <div style="display:flex;flex-direction:column;gap:8px;overflow:auto">${c.legs.map((l, i) => `<div class="card"><div class="row" style="justify-content:space-between"><span class="badge">Leg ${i + 1} · ${esc(l.service.category)}</span><button class="pri" data-leg="${i}" style="min-height:34px;padding:0 12px">Drive Leg ${i + 1}</button></div><b>${esc(l.service.number)} ${esc(l.service.name)}</b><div class="meta">${esc(l.fromCode)} (${esc(l.dep || '—')}) → ${esc(l.toCode)} (${esc(l.arr || '—')}) · ${l.km} km · ${l.stops.length} stops</div>
        ${i && l.dep < c.legs[i - 1].arr ? '<div class="meta">Later departure day</div>' : ''}
        <details><summary>Scheduled stops</summary>${l.stops.map(st => `<div class="stRow"><span>${esc(getStation(st.code).name)}</span><span>${st.arr || st.dep}</span></div>`).join('')}</details></div>`).join('')}</div>`;
      $$('#plDetail [data-leg]').forEach((b) => (b.onclick = () => launchPlannerLeg(c.legs, +b.dataset.leg)));
    } else {
      const route = plChoice.route;
      det.innerHTML = `<h3>All-stops simulation · ${esc(plan.from.name)} → ${esc(plan.to.name)}</h3>
        <div class="meta">${route.changeAtKalka ? 'Gauge change at Kalka simulated as a stop. ' : ''}Approx. ${route.realDistanceKm} km across ${route.stations.length} stations. Electrified: ${route.electrified ? 'Yes (25 kV AC)' : 'Partial/Diesel'} · Double line: ${route.double ? 'Yes' : 'Single/Mixed'}.</div>
        <div class="row"><button id="plCustomize2" type="button" class="pri">Choose Train &amp; Customize Consist in Free Roam</button></div>
        <div style="overflow:auto;max-height:280px;display:flex;flex-direction:column;gap:2px">${route.stations.map((st, idx) => `<div class="stRow ${st.scheduled ? 'stop' : 'pass'}"><span>${esc(st.name)} (${esc(st.code)})</span><span>${st.realKm} km · ${st.platforms} PF · ${esc(st.category)}</span></div>`).join('')}</div>`;
      $('#plCustomize2').onclick = () => { freeRoute = 'india'; freeIndiaFrom = plFrom; freeIndiaTo = plTo; openFree(); };
    }
  };

  const launchPlannerLeg = (legs, startIdx) => {
    const leg = legs[startIdx];
    const s = leg.service;
    const route = registerRoute(synthesizeCorridorRoute({ serviceNumber: s.number, fromCode: leg.fromCode || leg.from, toCode: leg.toCode || leg.to }));
    activeConnectQueue = startIdx + 1 < legs.length ? { legs, nextIdx: startIdx + 1 } : null;
    startSession({
      route: route.id, routeObj: route, service: s,
      from: 0, to: route.stations.length - 1,
      formation: s.formation, loco: TRAINS[s.loco]?.category === 'trainset' ? undefined : s.loco,
      locoLivery: s.livery, weather: $('#plWeather').value || route.weather, time: route.time,
    });
  };

  $('#plStart').onclick = () => {
    if (!plChoice) return;
    if (plChoice.kind === 'direct') {
      const s = plChoice.direct.service;
      const route = registerRoute(synthesizeCorridorRoute({ serviceNumber: s.number, fromCode: plFrom, toCode: plTo }));
      activeConnectQueue = null;
      startSession({
        route: route.id, routeObj: route, service: s,
        from: 0, to: route.stations.length - 1,
        formation: s.formation, loco: TRAINS[s.loco]?.category === 'trainset' ? undefined : s.loco,
        locoLivery: s.livery, weather: $('#plWeather').value || route.weather, time: route.time,
      });
    } else if (plChoice.kind === 'connect') {
      launchPlannerLeg(plChoice.connect.legs, 0);
    } else {
      const route = registerRoute(plChoice.route);
      activeConnectQueue = null;
      startSession({
        route: route.id, routeObj: route, from: 0, to: route.stations.length - 1,
        formation: 'passenger', loco: route.electrified ? 'wap7' : 'wdm3a',
        weather: $('#plWeather').value || route.weather, time: route.time,
      });
    }
  };
  $('#plSwap').onclick = () => { [plFrom, plTo] = [plTo, plFrom]; renderPlan(); };
  renderPlan();
}

/* ---------------- free roam ---------------- */
// Real lines from map data or the classic short ones: the player's choice (also the way back, should the real ones not please)
const realWorld = () => (save.settings.world || 'real') === 'real', freeList = () => (realWorld() ? [...Object.values(REAL), CLASSIC.himalaya, CLASSIC.grand] : Object.values(CLASSIC));
let freeRoute = 'india', freeIndiaFrom = 'NDLS', freeIndiaTo = 'SDAH';
let preferredFormation = null;
let customPlan = null, customEdited = false, editorOpen = false;
const owns = (id) => save.owned.includes(id);
function openFree() {
  show('free');
  { let bar = $('#worldBar'); if (!bar) { bar = document.createElement('div'); bar.id = 'worldBar'; bar.style.cssText = 'display:flex;gap:8px;align-items:center;margin:0 0 10px;font-size:14px;flex-wrap:wrap'; $('#routeCards').before(bar); } bar.innerHTML = `<b>World</b>${[['real', 'Real map'], ['classic', 'Classic']].map(([k, t]) => `<button class="${(k === 'real') === realWorld() ? 'pri' : ''}" data-w="${k}" aria-pressed="${(k === 'real') === realWorld()}">${t}</button>`).join('')}<span class="muted">${realWorld() ? 'True-length lines from map data' : 'The short routes as before'}</span>`; bar.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => { save.settings.world = b.dataset.w; Save.save(); if (freeRoute !== 'india' && !freeList().some((r) => r.id === freeRoute)) freeRoute = freeList()[0].id; openFree(); })); }
  const routeCards = [
    ...freeList(),
    { id: 'india', name: 'All-India Rail Network', from: getStation(freeIndiaFrom)?.name || 'New Delhi', to: getStation(freeIndiaTo)?.name || 'Sealdah', difficulty: 'Custom', unlock: { rank: 0 }, stations: [] },
  ];
  $('#routeCards').innerHTML = routeCards.map((r) => {
    const locked = r.unlock.rank > rankFor(save.xp);
    const tint = {
      india: 'linear-gradient(160deg,#ffb900,#2b5d7e 55%,#13263a)',
      grand: 'linear-gradient(160deg,#e0b865,#6d9444 45%,#4b6852 78%,#2e5754)',
      punjab: 'linear-gradient(160deg,#c9a64a,#6f9a3a 55%,#3d5a2a)',
      rajasthan: 'linear-gradient(160deg,#f0c27b,#c98f5b 55%,#7a5236)',
      ghats: 'linear-gradient(160deg,#7d97ae,#3f6a34 55%,#1f3a22)',
      konkan: 'linear-gradient(160deg,#5b9bd5,#3a7d5c 55%,#7e3d29)',
      himalaya: 'linear-gradient(160deg,#9ec0de,#4e7054 55%,#2b3d32)',
      gangetic: 'linear-gradient(160deg,#e0b865,#6d9444 55%,#2e5754)',
      bhor: 'linear-gradient(160deg,#8fb0c4,#4c7a3e 50%,#2a3b2c)',
    }; const bg = tint[r.id] || tint[r.region] || 'linear-gradient(160deg,#6f8fa8,#3c5a3e)';
    return `<button class="routecard ${freeRoute === r.id ? 'sel' : ''}" data-r="${r.id}" style="--land:${bg}" ${locked ? 'disabled' : ''}><b style="font:700 21px 'Barlow Condensed'">${esc(r.name)}</b><span>${esc(r.from)} to ${esc(r.to)} · ${esc(r.difficulty)}</span><span style="font-size:13px">${locked ? 'Unlocks at ' + esc(RANKS[r.unlock.rank].name) : ''}</span></button>`;
  }).join('');
  $$('#routeCards [data-r]').forEach((b) => (b.onclick = () => { freeRoute = b.dataset.r; openFree(); }));
  const forms = Object.values(FORMATIONS).filter((f) => owns(f.id) || (f.trainset && owns(f.trainset)));
  $('#fFormation').innerHTML = forms.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
  if (preferredFormation && forms.some(f => f.id === preferredFormation)) $('#fFormation').value = preferredFormation;
  preferredFormation = null;
  const isIndia = freeRoute === 'india';
  const r = isIndia ? synthesizeCorridorRoute({ fromCode: freeIndiaFrom, toCode: freeIndiaTo }) : ROUTES[freeRoute];
  if (charted(r)) {
    const btn = document.createElement('button');
    btn.id = 'freeMap'; btn.textContent = 'Satellite map';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.onclick = () => openRouteMap(r, r.stations[+$('#fFrom').value].s);
    $('#worldBar').append(btn);
  }
  if (isIndia || freeRoute === 'grand') { // how far apart the stations are
    const lab = document.createElement('label'), now = save.settings.distances || 'real'; lab.style.cssText = 'display:flex;gap:8px;align-items:center'; lab.innerHTML = `<b>Distances</b><select id="freeDist" style="width:auto">${[['real', 'Real near cities, shorter in open country'], ['full', 'True distance all the way (long drive)'], ['short', 'Short (a few minutes between stations)']].map(([k, t]) => `<option value="${k}" ${k === now ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    $('#worldBar').append(lab); $('#freeDist').onchange = (e) => { save.settings.distances = e.target.value; Save.save(); setDistances(e.target.value); openFree(); };
  }
  const stLabel = (st) => st.state ? `${st.name} (${st.code ? st.code + ' · ' : ''}${st.state})` : st.name;
  if (isIndia) {
    $('#fFrom').innerHTML = sortedStations.map((st) => `<option value="${st.code}" ${st.code === freeIndiaFrom ? 'selected' : ''}>${esc(stLabel(st))}</option>`).join('');
  } else {
    $('#fFrom').innerHTML = r.stations.slice(0, -1).map((st, i) => `<option value="${i}">${esc(stLabel(st))}</option>`).join('');
  }
  const syncTo = (keep) => {
    if (isIndia) {
      freeIndiaFrom = $('#fFrom').value;
      const curTo = keep ? $('#fTo').value : freeIndiaTo;
      $('#fTo').innerHTML = sortedStations.filter((s) => s.code !== freeIndiaFrom).map((st) => `<option value="${st.code}" ${st.code === curTo ? 'selected' : ''}>${esc(stLabel(st))}</option>`).join('');
      freeIndiaTo = $('#fTo').value;
      return;
    }
    const fi = parseInt($('#fFrom').value, 10) || 0;
    const prev = keep ? parseInt($('#fTo').value, 10) : r.stations.length - 1;
    $('#fTo').innerHTML = r.stations.map((st, i) => i > fi ? `<option value="${i}" ${i === prev ? 'selected' : ''}>${esc(stLabel(st))}</option>` : '').join('');
    if (!$('#fTo').value) $('#fTo').selectedIndex = $('#fTo').options.length - 1;
  };
  syncTo(false);
  $('#fWeather').innerHTML = Object.entries(WEATHER).map(([k, w]) => `<option value="${k}" ${k === r.weather ? 'selected' : ''}>${w.name}</option>`).join('');
  $('#fTime').innerHTML = Object.entries(TIMES).map(([k, h]) => `<option value="${h}" ${Math.abs(h - r.time) < 2 ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)} (${fmt(h * 3600).slice(0, 5)})</option>`).join('');

  const locoChoices = Object.values(TRAINS).filter((t) => !t.category.includes('trainset') && owns(t.id));
  $('#teLocoSel').innerHTML = locoChoices.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
  const syncTeLocoLiv = () => {
    const lt = TRAINS[$('#teLocoSel').value] || TRAINS.wap7;
    $('#teLocoLiv').innerHTML = Object.entries(lt.liveries).map(([k, l]) => `<option value="${k}">${esc(l.name)}</option>`).join('');
  };
  $('#teLocoSel').onchange = syncTeLocoLiv;
  syncTeLocoLiv();
  $('#teCoachLiv').innerHTML = Object.entries(COACH_LIVERIES).map(([k, l]) => `<option value="${k}">${esc(l.name)}</option>`).join('');

  const resetCustom = () => {
    const f = FORMATIONS[$('#fFormation').value];
    const lid = f.trainset || $('#fLoco').value, liv = $('#fLivery').value;
    if (f.trainset) customPlan = { trainset: f.trainset, livery: liv, locos: [], cars: f.cars.map(([kind, code]) => ({ kind, code })), rearLocos: [] };
    else {
      const n = lid === 'wag12b' ? 1 : (f.locoCount || 1);
      customPlan = {
        locos: Array.from({ length: n }, () => ({ id: lid, livery: liv })),
        cars: f.cars.map((c) => ({ ...c, livery: c.livery || (c.t === 'lhb' && c.kind === 'EOG' && ['shatabdi', 'rajdhani', 'tejas', 'humsafar'].includes(f.livery) ? 'eog' : f.livery) })),
        rearLocos: [],
      };
    }
    customEdited = false;
  };
  const syncTeControls = () => {
    const isTs = !!(customPlan && customPlan.trainset);
    $('#teLocoRow').style.display = isTs ? 'none' : 'flex';
    $('#teCoachLiv').style.display = isTs ? 'none' : 'inline-block';
    const libs = COACH_LIBRARY.map((item, idx) => ({ item, idx })).filter(({ item }) => isTs ? item[0] === customPlan.trainset + 'car' : !item[0].endsWith('car'));
    $('#teCoachSel').innerHTML = libs.map(({ item, idx }) => `<option value="${idx}">${esc(item[2])}</option>`).join('');
  };
  const renderEditor = () => {
    if (!customPlan) resetCustom();
    syncTeControls();
    const c = customPlan;
    const lenMap = { wap7: 20.56, wap7ad: 20.56, wap7hs: 20.56, wag9: 20.56, wag12b: 38.3, wap5: 18.16, wdm3a: 17.13, wdg4: 21.24, vb: 24, b28: 25.2, memu: 22.3, demu: 23.4, lhb: 24.4, icf: 22.3, boxn: 10.71, blc: 13.6 };
    const chips = [];
    if (c.trainset) {
      c.cars.forEach((car, i) => {
        chips.push(`<span class="chip">${esc(car.kind)} ${esc(car.code || '')}${c.cars.length > 2 ? `<button type="button" data-del="ts:${i}" title="Remove">×</button>` : ''}</span>`);
      });
    } else {
      c.locos.forEach((l, i) => {
        const canDel = c.locos.length + c.rearLocos.length > 1;
        chips.push(`<span class="chip loco">${esc(TRAINS[l.id].name)}${canDel ? `<button type="button" data-del="fl:${i}" title="Remove engine">×</button>` : ''}</span>`);
      });
      c.cars.forEach((car, i) => {
        const lbl = car.t === 'boxn' ? 'BOXN' : car.t === 'blc' ? 'BLC' : `${(car.t || '').toUpperCase()} ${car.code || car.kind}`;
        chips.push(`<span class="chip">${esc(lbl)}<button type="button" data-del="c:${i}" title="Remove coach">×</button></span>`);
      });
      c.rearLocos.forEach((l, i) => {
        const canDel = c.locos.length + c.rearLocos.length > 1;
        chips.push(`<span class="chip rear">Banker ${esc(TRAINS[l.id].name)}${canDel ? `<button type="button" data-del="rl:${i}" title="Remove banker">×</button>` : ''}</span>`);
      });
    }
    $('#teStrip').innerHTML = chips.join('');
    $$('#teStrip [data-del]').forEach((b) => (b.onclick = () => {
      const [grp, idxS] = b.dataset.del.split(':'), idx = +idxS;
      if (grp === 'ts' && customPlan.cars.length > 2) customPlan.cars.splice(idx, 1);
      else if (grp === 'fl' && customPlan.locos.length + customPlan.rearLocos.length > 1) customPlan.locos.splice(idx, 1);
      else if (grp === 'rl' && customPlan.locos.length + customPlan.rearLocos.length > 1) customPlan.rearLocos.splice(idx, 1);
      else if (grp === 'c') customPlan.cars.splice(idx, 1);
      customEdited = true; renderEditor();
    }));
    const allLocos = [...c.locos, ...c.rearLocos];
    const totalLen = c.trainset
      ? c.cars.length * (lenMap[c.trainset] || 23.5)
      : allLocos.reduce((s, l) => s + (lenMap[l.id] || 20), 0) + c.cars.reduce((s, car) => s + (lenMap[car.t] || 22), 0);
    const totalMass = c.trainset
      ? Math.round(c.cars.length * ({ vb: 27, b28: 50 }[c.trainset] || 42))
      : Math.round(allLocos.reduce((s, l) => s + TRAINS[l.id].phys.mass, 0) + c.cars.reduce((s, car) => s + (car.t === 'boxn' ? 81 : car.t === 'blc' ? 68 : 48), 0));
    const vmax = c.trainset ? TRAINS[c.trainset].phys.vmax : (allLocos.length ? Math.min(...allLocos.map((l) => TRAINS[l.id].phys.vmax)) : 120);
    const desc = c.trainset
      ? `${c.cars.length} ${TRAINS[c.trainset].name} cars`
      : `${allLocos.length} ${allLocos.length === 1 ? 'Engine' : 'Engines'} · ${c.cars.length} Coaches/Wagons`;
    const summary = `${desc} · ${Math.round(totalLen)} m · ${totalMass.toLocaleString()} t · Max ${vmax} km/h${customEdited ? ' · Custom' : ''}`;
    $('#teStats').textContent = summary;
    $('#teQuick').textContent = summary;
  };
  const appendCoaches = (count) => {
    const lib = COACH_LIBRARY[+$('#teCoachSel').value]; if (!lib) return;
    const [t, kind] = lib, lv = $('#teCoachLiv').value;
    for (let i = 0; i < count; i++) {
      if (customPlan.trainset) {
        const n = customPlan.cars.length + 1;
        const pos = Math.max(1, customPlan.cars.length - 1);
        customPlan.cars.splice(pos, 0, { kind, code: 'C' + n });
      } else {
        const prefix = ({AC1:'H', AC2:'A', AC3:'B', AC:'B', SL:'S', GEN:'GS', GS:'GS', EC:'E', CC:'C'})[kind];
        const used = new Set(customPlan.cars.map(car => car.code));
        let index = 1;
        while (prefix && used.has(prefix+index)) index++;
        const code = prefix ? prefix+index : kind || 'W'+(customPlan.cars.length+1);
        customPlan.cars.push({t, kind, code, n:String(232001+customPlan.cars.length), livery: (t==='lhb'||t==='icf') ? lv : undefined});
      }
    }
    customEdited = true; renderEditor();
  };
  $('#editTrainBtn').onclick = () => { editorOpen = !editorOpen; $('#trainEditor').classList.toggle('on', editorOpen); };
  $('#trainEditor').classList.toggle('on', editorOpen);
  $('#teAddFront').onclick = () => { if (!customPlan.trainset) { customPlan.locos.push({ id: $('#teLocoSel').value, livery: $('#teLocoLiv').value }); customEdited = true; renderEditor(); } };
  $('#teAddRear').onclick = () => { if (!customPlan.trainset) { customPlan.rearLocos.push({ id: $('#teLocoSel').value, livery: $('#teLocoLiv').value }); customEdited = true; renderEditor(); } };
  $('#teAddCoach').onclick = () => appendCoaches(1);
  $('#teAdd3').onclick = () => appendCoaches(3);
  $('#teRemLast').onclick = () => {
    if (customPlan.trainset) { if (customPlan.cars.length > 2) { customPlan.cars.splice(customPlan.cars.length - 2, 1); customEdited = true; renderEditor(); } }
    else if (customPlan.cars.length) { customPlan.cars.pop(); customEdited = true; renderEditor(); }
  };
  $('#teClear').onclick = () => {
    if (customPlan.trainset) { customPlan.cars = [customPlan.cars[0], customPlan.cars[customPlan.cars.length - 1]]; }
    else customPlan.cars = [];
    customEdited = true; renderEditor();
  };
  $('#teReset').onclick = () => { resetCustom(); renderEditor(); };

  const isNetwork = isIndia || freeRoute === 'grand';
  const selectedRoute = formation => isNetwork ? synthesizeCorridorRoute({
    fromCode: isIndia ? $('#fFrom').value : r.stations[+$('#fFrom').value].code,
    toCode: isIndia ? $('#fTo').value : r.stations[+$('#fTo').value].code,
    formation,
  }) : r;
  const sync = (resetPlan = true) => {
    const f = FORMATIONS[$('#fFormation').value];
    // Changing stations must preserve the selected locomotive and paint scheme.
    if (resetPlan) {
      const locos = f.trainset ? [f.trainset] : f.compatible.filter(owns);
      $('#fLoco').innerHTML = locos.map((id) => `<option value="${id}">${esc(TRAINS[id].name)}</option>`).join('');
      const t = TRAINS[$('#fLoco').value];
      $('#fLivery').innerHTML = Object.entries(t.liveries).map(([k, l]) => `<option value="${k}">${esc(l.name)}</option>`).join('');
      if (f.livery && COACH_LIVERIES[f.livery]) $('#teCoachLiv').value = f.livery;
      resetCustom();
    }
    renderEditor();
    const curRoute = selectedRoute(f.id);
    const leg = isNetwork ? curRoute.stations : r.stations.slice(+$('#fFrom').value, +$('#fTo').value + 1);
    const stops = leg.filter(st => st.scheduled);
    const summary = $('#freeHelp').parentElement.querySelector('summary');
    summary.textContent = isNetwork
      ? `${curRoute.service ? 'Train ' : ''}${curRoute.stopPattern} · ${stops.length} stops · ${leg.length - stops.length} pass`
      : 'Journey details';
    $('#freeHelp').innerHTML = isNetwork
      ? (curRoute.changeAtKalka ? '<b>Change at Kalka</b> · Free Roam simulates the gauge change as a stop.<br>' : '') +
        leg.map(st => `<span style="display:block;opacity:${st.scheduled ? 1 : .65}">${st.scheduled ? '● Stop' : '· Pass'} &nbsp; ${esc(st.name)} · ${st.realKm} km</span>`).join('')
      : esc(f.desc + ' ' + leg.map(st => st.name).join(' → '));
  };
  // Keep the selected route indices used by train setup and the consist editor.
  const renderEndpoints = () => {
    for (const id of ['fFrom','fTo']) {
      const field = $('#'+id);
      const resolve = value => {
        if (isIndia) return getStation(value);
        const st = r.stations[Number(value)];
        return { ...st, code: st.code || st.id, value };
      };
      stationButton($('#'+id+'Pick'), id === 'fFrom' ? 'Departure station' : 'Destination station',
        resolve(field.value), Array.from(field.options, o => resolve(o.value)), st => {
          field.value = isIndia ? st.code : st.value;
          if (id === 'fFrom') syncTo(true);
          else if (isIndia) freeIndiaTo = field.value;
          renderEndpoints(); sync(false);
        }, isIndia);
    }
  };
  renderEndpoints();
  $('#fFormation').onchange = () => sync(true);
  $('#fLoco').onchange = () => {
    const t = TRAINS[$('#fLoco').value];
    $('#fLivery').innerHTML = Object.entries(t.liveries).map(([k, l]) => `<option value="${k}">${esc(l.name)}</option>`).join('');
    if (customPlan && !customPlan.trainset && customPlan.locos.length) customPlan.locos[0] = { id: t.id, livery: $('#fLivery').value };
    renderEditor();
  };
  $('#fLivery').onchange = () => {
    if (customPlan) {
      if (customPlan.trainset) customPlan.livery = $('#fLivery').value;
      else if (customPlan.locos.length) customPlan.locos[0].livery = $('#fLivery').value;
    }
    renderEditor();
  };
  sync(true);
  $('#freeStart').onclick = () => {
    const f = $('#fFormation').value;
    activeConnectQueue = null;
    if (isNetwork) {
      const dyn = registerRoute(selectedRoute(f));
      startSession({
        route: dyn.id, routeObj: dyn, from: 0, to: dyn.stations.length - 1,
        formation: f, loco: FORMATIONS[f].trainset ? undefined : $('#fLoco').value, locoLivery: $('#fLivery').value,
        weather: $('#fWeather').value, time: parseFloat($('#fTime').value),
        custom: customEdited ? JSON.parse(JSON.stringify(customPlan)) : undefined,
      });
      return;
    }
    startSession({
      initialView: freeRoute === requested ? new URLSearchParams(location.search).get('view') : null,
      route: freeRoute, from: parseInt($('#fFrom').value, 10) || 0, to: parseInt($('#fTo').value, 10),
      formation: f, loco: FORMATIONS[f].trainset ? undefined : $('#fLoco').value, locoLivery: $('#fLivery').value,
      weather: $('#fWeather').value, time: parseFloat($('#fTime').value),
      custom: customEdited ? JSON.parse(JSON.stringify(customPlan)) : undefined,
    });
  };
}

/* ---------------- collection / showroom ---------------- */
const CATS = [['electric', 'Electric'], ['diesel', 'Diesel'], ['trainset', 'Trainsets'], ['passenger', 'Passenger trains'], ['freight', 'Freight'], ['coaches', 'Coaches & wagons']];
let colCat = 'electric', colSel = null;
function colItems(cat) {
  if (['electric', 'diesel', 'trainset'].includes(cat)) return Object.values(TRAINS).filter((t) => t.category === cat).map((t) => ({ type: 'train', id: t.id, name: t.name, data: t }));
  if (cat === 'coaches') return COACH_LIBRARY.map((c, i) => ({ type: 'coach', id: 'lib' + i, name: c[2], item: c }));
  return Object.values(FORMATIONS).filter((f) => f.category === cat).map((f) => ({ type: 'formation', id: f.id, name: f.name, data: f }));
}
function openCollection() {
  app.mode = 'showroom'; show('collection');
  if (!app.showroom) app.showroom = new Showroom(app);
  app.showroom.enter();
  $('#colTabs').innerHTML = CATS.map(([k, n]) => `<button data-c="${k}" aria-pressed="${k === colCat}">${n}</button>`).join('');
  $$('#colTabs button').forEach((b) => (b.onclick = () => { colCat = b.dataset.c; colSel = null; openCollection(); }));
  const items = colItems(colCat);
  $('#colList').innerHTML = items.map((it) => `<button data-i="${it.id}" aria-pressed="${colSel && colSel.id === it.id}"><span>${esc(it.name)}</span><span class="muted" style="font-size:13px">${it.type === 'coach' ? '' : owns(it.id) ? 'Owned' : 'Locked'}</span></button>`).join('');
  $$('#colList button').forEach((b) => (b.onclick = () => selectItem(items.find((i) => i.id === b.dataset.i))));
  $('#colCams').innerHTML = [['front34', 'Front ¾'], ['nose', 'Cab ¾'], ['front', 'Front'], ['side', 'Side'], ['rear', 'Rear'], ['roof', 'Roof'], ['bogie', 'Bogie'], ['free', 'Free look']].map(([k, n]) => `<button data-v="${k}">${n}</button>`).join('');
  const toggle = document.createElement('button');
  toggle.className = 'pri';
  $('#colCams').prepend(toggle);
  function inspect(active) {
    app.showroom.inspecting = active;
    $('#collection').classList.toggle('inspecting', active);
    toggle.textContent = active ? 'Show details' : 'Inspect';
  }
  inspect(false);
  toggle.onclick = () => inspect(!app.showroom.inspecting);
  $$('#colCams [data-v]').forEach(b => b.onclick = () => {
    inspect(true);
    app.showroom.view(b.dataset.v);
  });
  selectItem(colSel && items.find((i) => i.id === colSel.id) || items[0]);
}
function selectItem(it, livery) {
  colSel = it; $$('#colList button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.i === it.id));
  $('#inspectionTitle').textContent = it.name;
  const t = it.type === 'train' ? it.data : null, f = it.type === 'formation' ? it.data : null;
  const lt = t || (f && TRAINS[f.trainset || f.loco]);
  const lv = livery || (lt ? lt.defaultLivery : undefined);
  app.showroom.show({ type: it.type, id: it.id, livery: lv, item: it.item, loco: f && f.loco });
  app.showroom.view('front34');
  let html = '';
  if (t) {
    html = `<div class="cls">${esc({ electric: 'Electric locomotive', diesel: 'Diesel locomotive', trainset: 'Self-propelled trainset' }[t.category])}</div><h2>${esc(t.name)}</h2><p>${esc(t.desc)}</p>
      <label class="row" style="margin:8px 0">Livery <select id="cLiv">${Object.entries(t.liveries).map(([k, l]) => `<option value="${k}" ${k === lv ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
      <table>${t.specs.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>
      <p class="help">Compatible formations: ${Object.values(FORMATIONS).filter((x) => (x.compatible || []).includes(t.id) || x.trainset === t.id).map((x) => esc(x.name)).join(', ')}.</p>
      <p class="help">${esc(t.notes)}</p><div class="src">${t.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('')}</div>`;
  } else if (f) {
    html = `<div class="cls">${f.category === 'freight' ? 'Freight formation' : f.trainset ? 'Trainset formation' : 'Passenger formation'}</div><h2>${esc(f.name)}</h2><p>${esc(f.desc)}</p>
      <table><tr><td>Default traction</td><td>${esc(TRAINS[f.trainset || f.loco].name)}${f.locoCount > 1 ? ' × ' + f.locoCount : ''}</td></tr><tr><td>Vehicles</td><td>${f.cars.length}</td></tr>${f.livery ? `<tr><td>Livery</td><td>${esc(COACH_LIVERIES[f.livery].name)}</td></tr>` : ''}<tr><td>Compatible locomotives</td><td>${esc((f.compatible || [f.trainset]).map((id) => TRAINS[id].name).join(', '))}</td></tr></table>
      <p class="help">The preview shows the locomotive and the first coaches; the full rake runs in game.</p>`;
  } else html = `<div class="cls">Coach and wagon library</div><h2>${esc(it.name)}</h2><p class="help">Reusable vehicle used by the formations. LHB body 23,540 mm with FIAT bogies; ICF body 21,337 mm with ICF bogies and side buffers; BOXN/BLC with CASNUB bogies.</p>`;
  if (it.type !== 'coach') {
    const u = (t || f).unlock, owned = owns(it.id), rankOk = u.rank <= rankFor(save.xp);
    html += `<div class="row" style="margin-top:10px">${owned ? '<span class="ok">In your collection</span>' : rankOk ? `<button class="pri" id="buy">Unlock for ₹${u.coins.toLocaleString('en-IN')}</button>` : `<span class="muted">Unlocks at ${esc(RANKS[u.rank].name)} (₹${u.coins.toLocaleString('en-IN')})</span>`}</div>`;
  }
  $('#colInfo').innerHTML = html;
  const cl = $('#cLiv'); if (cl) cl.onchange = () => selectItem(it, cl.value);
  const buy = $('#buy'); if (buy) buy.onclick = () => { const u = (t || f).unlock; if (save.coins < u.coins) { buy.textContent = 'Not enough coins'; return; } save.coins -= u.coins; save.owned.push(it.id); if (save.owned.length >= 6) Save.award('collector'); Save.save(); selectItem(it, lv); renderProfile(); };
}

/* ---------------- settings ---------------- */
// Graphics menu: preset (Auto picks for this device) plus every individual option; editing one switches to Custom.
const regrade = () => { applyQuality(); if (app.mode === 'pause') startAdaptive(); }; // during a drive the adaptive steps start anew for the new choice
function renderGfxSettings() {
  const box = $('#gfxBox'), st = save.settings; if (!st.gfx) currentGfx();
  const g = resolve(st.gfx), auto = detectPreset(renderer);
  const sel = (id, opts, val) => `<select id="${id}">${opts.map(([v, t]) => `<option value="${String(v)}"${String(v) === String(val) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  box.innerHTML = `<label>Preset${sel('gPreset', [['auto', 'Auto (' + auto + ')'], ['mobile', 'Mobile performance'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['custom', 'Custom']], st.gfx.auto ? 'auto' : g.preset)}</label>` +
    Object.keys(LABELS).map((k) => `<label>${LABELS[k]}${sel('g_' + k, OPTIONS[k], g[k])}</label>`).join('') +
    `<div style="grid-column:1/-1;display:${app.mode === 'pause' ? 'none' : 'flex'};gap:8px;align-items:center"><button class="btn" id="gBench" type="button">Run benchmark</button><span class="help">Six fixed scenes at your current settings (about 2 minutes). Shows FPS, frame times and memory for this device.</span></div>` +
    `<label>Battery saver${sel('gBattery', [['auto', 'Auto (when unplugged)' + (app.onBattery ? ' · on battery now' : '')], ['on', 'Always on'], ['off', 'Off']], st.batterySaver || 'auto')}</label>` +
    `<label>FPS counter (F3)${sel('gFpsCounter', [['true', 'On'], ['false', 'Off']], String(st.fpsCounter === true))}</label>` +
    `<label>Frame-rate limit${sel('gFps', [['auto', 'Auto (60 on battery)'], ['0', 'Off'], ['30', '30 fps'], ['45', '45 fps'], ['60', '60 fps'], ['90', '90 fps']], String(st.fpsCap ?? 'auto'))}</label>` +
    `<label>World${sel('gWorld', [['real', 'Real map (true length, from map data)'], ['classic', 'Classic (short routes, as before)']], realWorld() ? 'real' : 'classic')}</label>` +
    `<label>Railway traffic${sel('gTraffic', [['low', 'Low (few trains)'], ['normal', 'Normal'], ['busy', 'Busy'], ['vbusy', 'Very busy']], st.traffic || 'normal')}</label>` +
    `<p class="help" style="grid-column:1/-1">Draw distance, shadows, resolution, anti-aliasing and post-processing apply immediately. Vegetation density and texture quality apply from the next run. Ultra is meant for strong desktop GPUs. Battery saver (while unplugged) caps these: pixel ratio 1x, shadows Medium refreshed every other frame, draw distance Medium, no post-processing or AO, nearer grass and tree detail, adaptive quality on.</p>`;
  $('#gWorld').onchange = (e) => { st.world = e.target.value; Save.save(); if (!freeList().some((r) => r.id === freeRoute) && freeRoute !== 'india') freeRoute = freeList()[0].id; };
  $('#gTraffic').onchange = (e) => { st.traffic = e.target.value; Save.save(); };
  $('#gBattery').onchange = (e) => { st.batterySaver = e.target.value; Save.save(); regrade(); renderGfxSettings(); };
  $('#gFpsCounter').onchange = (e) => { st.fpsCounter = e.target.value === 'true'; Save.save(); fpsShow(); };
  $('#gFps').onchange = (e) => { st.fpsCap = e.target.value === 'auto' ? 'auto' : +e.target.value; Save.save(); regrade(); };
  $('#gBench').onclick = () => runBenchmark();
  $('#gPreset').onchange = (e) => { const v = e.target.value; st.memSave = false; st.gfx = v === 'auto' ? { preset: auto, auto: true } : v === 'custom' ? { preset: 'custom', custom: { ...g } } : { preset: v }; Save.save(); regrade(); renderGfxSettings(); };
  for (const k of Object.keys(LABELS)) $('#g_' + k).onchange = (e) => {
    const raw = e.target.value, v = raw === 'true' ? true : raw === 'false' ? false : isNaN(+raw) ? raw : +raw;
    st.memSave = false; st.gfx = { preset: 'custom', custom: { ...resolve(st.gfx), [k]: v } }; Save.save(); regrade(); renderGfxSettings();
  };
}
// Real map data: the page cannot reach map servers itself, so the player exports a small area from
// openstreetmap.org (or Overpass) and imports the file here; it is matched to the nearest route station by its
// coordinates, stored in this browser, and built into that station's surroundings.
async function renderOsm() {
  const box = $('#osmBox'); if (!box) return;
  const keys = new Set(await osmKeys());
  const rows = Object.values(CLASSIC).map((R) => `<div style="margin:6px 0"><b>${esc(R.name)}</b>${R.stations.map((st) => { const g = STATION_GEO[st.id], k = R.id + ':' + st.id, has = keys.has(k);
    return `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin:3px 0"><span style="min-width:150px">${esc(st.name)} <span class="muted">(${esc(g ? g.code : st.id)}${g ? ' · ' + g.lat.toFixed(4) + ', ' + g.lon.toFixed(4) : ''})</span></span>${has ? '<span style="color:#7bd88f">Real OSM data imported</span> <button data-osmdel="' + k + '">Remove</button>' : '<span class="muted">Generated town</span>'}${g ? ` <a href="https://www.openstreetmap.org/export#map=16/${g.lat.toFixed(5)}/${g.lon.toFixed(5)}" target="_blank" rel="noopener">Export area</a>` : ''}</div>`; }).join('')}</div>`).join('');
  box.innerHTML = `<p>Stations show a <b>generated</b> town unless you import real OpenStreetMap data for them. To import: open <i>Export area</i> next to a station, choose <i>Manually select a different area</i> and drag a box of about 1.5 × 1.5 km around the station, press <i>Export</i>, then pick the downloaded <code>map.osm</code> here. For larger areas use <a href="https://overpass-turbo.eu/" target="_blank" rel="noopener">overpass-turbo</a> and export GeoJSON. Buildings use real footprints and heights (or building:levels); missing heights are estimated. Data stays in this browser.</p>
    <div class="row" style="gap:8px;align-items:center"><label class="pri" style="display:inline-block;padding:8px 12px;border-radius:8px;cursor:pointer">Import .osm / .geojson<input id="osmFile" type="file" accept=".osm,.xml,.geojson,.json" style="display:none"></label><span id="osmMsg" class="muted"></span></div>${rows}
    <p class="muted" style="font-size:12px">Sources: ${GEO_SOURCES.map((g) => `${esc(g.what)}: <a href="${g.url}" target="_blank" rel="noopener">${esc(g.who)}</a> (${esc(g.licence)})`).join(' · ')}</p>`;
  $('#osmFile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; const msg = $('#osmMsg'); msg.textContent = 'Reading ' + f.name + '…';
    try {
      const data = parseOSM(await f.text()), m = matchStation(data, Object.values(CLASSIC));
      if (!m) { msg.textContent = 'This file is not within 6 km of any route station.'; return; }
      data.file = f.name; data.imported = new Date().toISOString(); await osmSave(m.route + ':' + m.station, data);
      msg.textContent = `Imported for ${m.name}: ${data.buildings.length} buildings, ${data.roads.length} roads, ${data.water.length + data.waterways.length} water features. It appears on your next run on that route.`;
      renderOsm();
    } catch (err) { msg.textContent = 'Could not read that file: ' + err.message; }
  };
  box.querySelectorAll('[data-osmdel]').forEach((b) => (b.onclick = async () => { await osmDelete(b.dataset.osmdel); renderOsm(); }));
}
function openSettings() {
  const driving = app.mode === 'pause'; // opened from the pause menu: the drive stays as it is, so what would end it is not offered
  $('#setNote').hidden = !driving; $('#osmHead').hidden = $('#osmBox').hidden = driving; $('#settings [data-back]').textContent = driving ? 'Back to the drive' : 'Back';
  if (!driving) renderOsm();
  show('settings'); $('#settings .sheet').scrollTop = 0;
  renderGfxSettings(); $('#sReset').hidden = driving; $('#sVol').value = save.settings.volume;
  $('#sCam').innerHTML = CAM_MODES.filter(([k]) => k !== 'arrival').map(([k, n]) => `<option value="${k}" ${k === save.settings.cam ? 'selected' : ''}>${n}</option>`).join('');
  if ($('#sAnn')) { $('#sAnn').value = save.settings.annMode || 'bilingual'; $('#sAnn').onchange = (e) => { save.settings.annMode = e.target.value; app.audio.setAnnouncementMode(e.target.value); Save.save(); }; }

  $('#sSnd').value = save.settings.sounds === 'classic' ? 'classic' : 'real'; $('#sSnd').onchange = (e) => { save.settings.sounds = e.target.value; app.audio.setRecorded(e.target.value !== 'classic'); Save.save(); };
  $('#sVol').oninput = (e) => { save.settings.volume = +e.target.value; app.audio.setVolume(+e.target.value); Save.save(); };
  $('#sCam').onchange = (e) => { save.settings.cam = e.target.value; Save.save(); if (driving && app.session) { app.session.rig.setMode(e.target.value); camLabel(); } };
  $('#sources').innerHTML = `<p>${esc(RESEARCH_LIMITS)}</p>` + REFERENCE_MANIFEST.map((r) => `<p><b>${esc(r.train)}</b>: ${esc(r.notes)} ${r.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener" style="color:var(--acc2)">${esc(s.title)}</a>`).join(' · ')}</p>`).join('');
  $('#saveNote').textContent = Save.persistent ? 'Progress is saved in this browser.' : 'This browser blocks storage; progress lasts until you close the page.';
  $('#sReset').onclick = () => { Save.reset(); Object.assign(save, Save.data); devUnlock(); renderProfile(); openSettings(); };
}

/* ---------------- sessions ---------------- */
// ---------------- benchmark mode: repeatable scenes at the current graphics settings ----------------
const BENCH = [
  { name: 'Open countryside', route: 'punjab', s: 4800, time: 11, weather: 'clear', v: 25 },
  { name: 'Large station and city', route: 'punjab', s: 760, time: 10, weather: 'clear', v: 0, traffic: 'busy' },
  { name: 'Dense forest (Ghats)', route: 'ghats', s: 8000, time: 11, weather: 'clear', v: 18 },
  { name: 'Junction with AI trains', route: 'punjab', s: 15150, time: 12, weather: 'clear', v: 8, traffic: 'vbusy' },
  { name: 'Monsoon rain', route: 'ghats', s: 5200, time: 16.5, weather: 'monsoon', v: 20 },
  { name: 'Night at a station', route: 'rajasthan', s: 8250, time: 20.5, weather: 'clear', v: 6 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function runBenchmark() {
  if (app.benchRunning) return; app.benchRunning = true; app.benchOn = true;
  const keepAdapt = adaptive.enabled, out = [], t0 = performance.now(); adaptive.enabled = false;
  try {
    for (let i = 0; i < BENCH.length; i++) {
      const sc = BENCH[i];
      loadEl.classList.remove('done'); loadMsg.textContent = `Benchmark ${i + 1}/${BENCH.length}: ${sc.name}…`; await sleep(60);
      disposeSession(); if (app.showroom) app.showroom.leave();
      const S = app.session = new Session(app, { route: sc.route, formation: 'rajdhani', loco: 'wap7', weather: sc.weather, time: sc.time, traffic: sc.traffic });
      S.bench = true; applyWorldGfx(S.world); app.mode = 'loading';
      S.s = S.prevS = sc.s; S.world.preload(sc.s); S.train.place(sc.s, 0); S.benchV = sc.v;
      try { if (renderer.compileAsync) await Promise.race([renderer.compileAsync(scene, camera), sleep(8000)]); } catch (e) {}
      drawScene(); app.mode = 'drive'; show('hud'); setupHud(); loadEl.classList.add('done');
      await sleep(3500); perf.resetStats(); const tm = performance.now(); await sleep(9000);
      const p = perf.snapshot(), real = (performance.now() - tm) / 1000;
      out.push({ scene: sc.name, fps: p.fps, avg: p.avg, p95: p.p95, low1: p.low1, calls: p.calls, tris: p.tris, heap: p.heapMB, gpu: p.gpuMs, ai: p.ai, frames: Math.round(real * p.fps) });
    }
  } catch (e) { out.push({ scene: 'error: ' + e.message }); }
  adaptive.enabled = keepAdapt; app.benchOn = false; app.benchRunning = false;
  disposeSession(); startAttract(); show('menu');
  showBenchResults(out, (performance.now() - t0) / 1000);
}
function showBenchResults(rows, secs) {
  const f = (x, d = 1) => (x == null || !isFinite(x) ? '—' : x.toFixed(d));
  const dev = `${app.profile.profile} · ${app.profile.gpu || 'GPU hidden by browser'} · WebGL 2 · WebGPU ${app.webgpu || '—'}`;
  const cfg = `Preset ${gfx.preset} · render scale ${gfx.scale} · pixel ratio ${renderer.getPixelRatio().toFixed(2)} · ${innerWidth}×${innerHeight} · shadows ${gfx.shadows} · AA ${gfx.aa} · post ${gfx.post ? 'on' : 'off'} · AO ${gfx.ao ? 'on' : 'off'}`;
  const txt = ['Indian Railways benchmark', new Date().toISOString(), navigator.userAgent, dev, cfg, '', 'scene | fps | avg ms | p95 ms | 1% low fps | draw calls | triangles | heap MB',
    ...rows.map((r) => `${r.scene} | ${f(r.fps)} | ${f(r.avg)} | ${f(r.p95)} | ${f(r.low1)} | ${r.calls ?? '—'} | ${r.tris ? (r.tris / 1e6).toFixed(2) + 'M' : '—'} | ${f(r.heap, 0)}`)].join('\n');
  let el = document.getElementById('benchRes'); if (el) el.remove();
  el = document.createElement('div'); el.id = 'benchRes';
  el.style.cssText = 'position:fixed;inset:0;z-index:80;background:rgba(8,12,18,.88);display:flex;align-items:center;justify-content:center;font:13px/1.45 system-ui,sans-serif;color:#e8edf3';
  const rowsH = rows.map((r) => `<tr><td>${esc(r.scene)}</td><td><b style="color:${r.fps >= 55 ? '#8f8' : r.fps >= 28 ? '#fd6' : '#f88'}">${f(r.fps)}</b></td><td>${f(r.avg)}</td><td>${f(r.p95)}</td><td>${f(r.low1)}</td><td>${r.calls ?? '—'}</td><td>${r.tris ? (r.tris / 1e6).toFixed(2) + 'M' : '—'}</td><td>${f(r.heap, 0)}</td></tr>`).join('');
  el.innerHTML = `<div style="background:#141b25;border:1px solid #2b3646;border-radius:12px;padding:18px 20px;max-width:880px;width:92%;max-height:90vh;overflow:auto">
    <div style="font:700 20px 'Barlow Condensed',sans-serif;margin-bottom:4px">Benchmark results</div>
    <div style="opacity:.75;font-size:12px">${esc(dev)}<br>${esc(cfg)}<br>${rows.length} scenes in ${secs.toFixed(0)} s · adaptive quality paused during the run</div>
    <table style="width:100%;border-collapse:collapse;margin:12px 0;font-variant-numeric:tabular-nums"><thead><tr style="text-align:left;opacity:.7"><th>Scene</th><th>FPS</th><th>avg ms</th><th>p95 ms</th><th>1% low</th><th>draw calls</th><th>triangles</th><th>heap MB</th></tr></thead><tbody>${rowsH}</tbody></table>
    <div style="font-size:12px;opacity:.75;margin-bottom:10px">FPS is measured on this device with these settings. Run it again after changing the preset to compare.</div>
    <button class="btn primary" id="benchCopy">Copy results</button> <button class="btn" id="benchClose">Close</button></div>`;
  el.querySelectorAll('td,th').forEach((c) => (c.style.padding = '4px 8px'));
  document.body.appendChild(el);
  el.querySelector('#benchClose').onclick = () => el.remove();
  el.querySelector('#benchCopy').onclick = async () => { try { await navigator.clipboard.writeText(txt); el.querySelector('#benchCopy').textContent = 'Copied'; } catch (e) { const ta = document.createElement('textarea'); ta.value = txt; el.firstChild.appendChild(ta); ta.select(); } };
  app.benchResults = rows; app.benchText = txt;
}
app.runBenchmark = runBenchmark;
function disposeSession() { if (app.session) { app.session.dispose(); app.session = null; $('#stopCars').plan = $('#stopCars').selected = null; $('#stopCars').replaceChildren(); } }
function startAttract() {
  disposeSession();
  app.session = new Session(app, { route: 'konkan', formation: 'rajdhani', loco: 'wap7', weather: 'clear', time: 16.6, attract: true }); applyWorldGfx(app.session.world);
  app.session.s = app.session.prevS = 3320; app.session.phys.v = 22; app.session.controls.brake = 0; app.session.phys.brake = 0; app.session.phys.brakeApplied = 0;
  app.session.world.preload(app.session.s);
}
function startMission(m, extra = {}) {
  startSession({ route: m.route, formation: m.formation, loco: m.loco, mission: m, weather: extra.weather || m.weather, time: m.time, daily: extra.daily });
}
let lastOpts = null;
function startSession(opts) {
  const routeRef = opts.routeObj || resolveRoute(opts.route);
  lastOpts = { ...opts, routeObj: routeRef, resume: undefined }; loadEl.classList.remove('done'); loadMsg.textContent = `Building ${routeRef.name}…`;
  app.audio.init();
  setTimeout(async () => {
    if (routeRef.real) { loadMsg.textContent = 'Reading the real map… © OpenStreetMap contributors · Copernicus · ESA WorldCover'; const st0 = routeRef.stations[(opts.mission ? opts.mission.from : opts.from) || 0]; try { await loadReal(routeRef, opts.resume ? opts.resume.s : st0 ? st0.s : 0); } catch (e) { console.warn('map not loaded', e); loadMsg.textContent = 'The map of this line could not be loaded. Check the connection and try again.'; setTimeout(() => { loadEl.classList.add('done'); goMenu(); }, 3500); return; } loadMsg.textContent = `Building ${routeRef.name}…`; }
    else await loadTowns(routeRef);
    disposeSession(); if (app.showroom) app.showroom.leave();
    dropShowroomAA(); const tb = performance.now(); app.session = new Session(app, { ...opts, route: routeRef }); app.session.daily = opts.daily; startAdaptive(); applyWorldGfx(app.session.world);
    const p0 = renderer.info.programs ? renderer.info.programs.length : 0, buildMs = Math.round(performance.now() - tb);
    // compile shaders behind the loading screen instead of stalling the first frames of the drive
    app.mode = 'loading'; loadMsg.textContent = 'Preparing shaders…'; const tc = performance.now();
    try { if (renderer.compileAsync) await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 8000))]); } catch (e) { /* older browsers: the warm-up render below still compiles */ }
    if (!app.session) return;
    try { drawScene(); } catch (e) {}
    perf.startup = { buildMs, compileMs: Math.round(performance.now() - tc), frames: [], programs0: p0, programsAfterWarmup: renderer.info.programs ? renderer.info.programs.length : 0 };
    app.mode = 'drive'; app.paused = false; show('hud'); setupHud();
    loadEl.classList.add('done');
    if (opts.resume) app.session.flash('Graphics are back. Your drive goes on from here · Release the brakes', 'good');
  }, 60);
}
// The browser can take the graphics away (little memory, or another app in front); the page must then load again. The drive is
// kept across that, in the browser's storage and, where that is closed, in the name of the window.
const RESUME = 'irtuj.resume'; let resumedN = 0, resumedAt = 0;
function keepDrive() {
  const s = app.session; if (!s || s.attract || s.finished || s.failed || app.benchOn || !lastOpts || !['drive', 'pause'].includes(app.mode)) return;
  try {
    const o = {}; for (const k of ['route', 'service', 'priorVbHolds', 'from', 'to', 'formation', 'loco', 'locoLivery', 'livery', 'maxCars', 'custom', 'traffic', 'stopping', 'daily', 'time']) if (lastOpts[k] !== undefined) o[k] = lastOpts[k];
    const r = lastOpts.routeObj, txt = JSON.stringify({ at: Date.now(), n: performance.now() - resumedAt < 45000 ? resumedN + 1 : 1, o, id: r.id, synth: r.synth, mission: lastOpts.mission && lastOpts.mission.id, q: s.snapshot() });
    try { localStorage.setItem(RESUME, txt); } catch (e) {} window.name = RESUME + txt;
  } catch (e) { console.warn('drive not kept', e); }
}
function resumeDrive(requested) {
  let txt = null; try { txt = localStorage.getItem(RESUME); localStorage.removeItem(RESUME); } catch (e) {} if (window.name.startsWith(RESUME)) { txt ||= window.name.slice(RESUME.length); window.name = ''; } if (!txt) return false;
  try {
    const k = JSON.parse(txt); if (Date.now() - k.at > 18e5 || k.n > 3) return false; // too old, or it keeps failing: to the menu
    if (charted(REAL[requested]) && requested !== k.id) return false;
    const route = ROUTES[k.id] || (k.synth && registerRoute(synthesizeCorridorRoute(k.synth))); if (!route) return false;
    const mission = k.mission ? (MISSIONS.find((m) => m.id === k.mission) || null) : undefined; if (mission === null) return false;
    resumedN = k.n; resumedAt = performance.now(); startSession({ ...k.o, route: route.id, routeObj: route, mission, weather: k.q.weather, resume: k.q }); return true;
  } catch (e) { console.warn('drive not resumed', e); return false; }
}

app.endSession = (res) => {
  if (app.mode !== 'drive') return;
  app.mode = 'results'; show('results');
  const m = res.mission;
  let xp = 0, coins = 0;
  if (m && res.done && !res.practice) {
    const mult = app.session.daily && save.daily !== app.session.daily ? 2 : 1;
    xp = Math.round(m.xp * (0.5 + res.stars / 6) * mult); coins = Math.round(m.coins * (0.5 + res.stars / 6) * mult);
    if (mult > 1) save.daily = app.session.daily;
    save.xp += xp; save.coins += coins; save.stars[m.id] = Math.max(save.stars[m.id] || 0, res.stars);
    const newAch = [];
    const aw = (id) => { if (Save.award(id)) newAch.push(ACHIEVEMENTS.find((a) => a[0] === id)[1]); };
    aw('first'); if (res.acc != null && res.acc <= 1) aw('precise'); if (res.violations === 0) aw('clean');
    if (res.hours >= 19 || res.hours < 5.5) aw('night'); if (['monsoon', 'storm'].includes(res.weather)) aw('monsoon');
    if (res.route === 'ghats' && m.to === 3) aw('ghat');
    if (res.route === 'konkan') aw('konkan');
    if (res.route === 'himalaya' && m.to === 3) aw('himalaya');
    if (res.route === 'gangetic') aw('gangetic');
    if (res.formation === 'memu' || res.formation === 'demu') aw('memu');
    if (res.formation === 'freight' || res.formation === 'container' || res.formation === 'superfreight') aw('freight');
    if (rankFor(save.xp) >= 5) aw('express');
    for (const [id, t] of Object.entries(TRAINS)) if (t.unlock.coins === 0 && t.unlock.rank <= rankFor(save.xp) && !owns(id)) save.owned.push(id);
    res.newAch = newAch;
    Save.save();
  }
  const next = m && MISSIONS[MISSIONS.indexOf(m) + 1];
  const connLeg = !m && res.done && activeConnectQueue && activeConnectQueue.legs[activeConnectQueue.nextIdx];
  $('#resBox').innerHTML = `<div class="muted">${m ? esc(m.title) : `Free roam · ${esc(res.routeName || '')} (${esc(res.fromName || '')} → ${esc(res.toName || '')})`}</div><h2>${res.done ? 'Journey complete' : 'Mission failed'}</h2>
    ${res.done ? `<div class="bigstars">${'★'.repeat(res.stars)}${'☆'.repeat(3 - res.stars)}</div>` : `<p style="color:var(--bad);font-weight:600">${esc(res.failed || '')}</p>`}
    <table>${res.lines.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}<tr><td><b>Score</b></td><td></td><td><b>${res.score}</b></td></tr></table>
    ${m ? `<p>${Object.entries(res.opt).map(([k, v]) => `<span class="${v ? 'ok' : 'no'}">${v ? '✓' : '✗'} ${esc(OPTIONAL_TEXT[k])}</span>`).join('<br>')}</p>` : ''}
    ${res.practice ? '<p>Practice run · No career rewards</p>' : m && res.done ? `<p><b>+${xp} XP · +₹${coins}</b> · ${esc(RANKS[rankFor(save.xp)].name)}${(res.newAch || []).length ? ' · Achievement: ' + esc(res.newAch.join(', ')) : ''}</p>` : ''}
    <div class="row">${connLeg ? `<button class="pri" id="rConnNext">Continue Connecting Leg (${esc(connLeg.service.number)}: ${esc(connLeg.fromCode)} → ${esc(connLeg.toCode)})</button>` : ''}${next && !res.practice && res.done && next.rank <= rankFor(save.xp) ? '<button class="pri" id="rNext">Next mission</button>' : ''}<button id="rRetry" class="${res.done && !connLeg ? '' : 'pri'}">Retry</button><button id="rMenu">Menu</button></div>`;
  const rcn = $('#rConnNext');
  if (rcn) rcn.onclick = () => {
    const q = activeConnectQueue, leg = q.legs[q.nextIdx], s = leg.service;
    const route = registerRoute(synthesizeCorridorRoute({ serviceNumber: s.number, fromCode: leg.fromCode || leg.from, toCode: leg.toCode || leg.to }));
    activeConnectQueue = q.nextIdx + 1 < q.legs.length ? { legs: q.legs, nextIdx: q.nextIdx + 1 } : null;
    startSession({ route: route.id, routeObj: route, service: s, priorVbHolds: res.vbHolds, from: 0, to: route.stations.length - 1, formation: s.formation, loco: TRAINS[s.loco]?.category === 'trainset' ? undefined : s.loco, locoLivery: s.livery, weather: res.weather, time: route.time });
  };
  const rn = $('#rNext'); if (rn) rn.onclick = () => startMission(next);
  $('#rRetry').onclick = () => startSession(lastOpts); $('#rMenu').onclick = () => { disposeSession(); goMenu(); };
};

/* ---------------- HUD + controls ---------------- */
const dial = $('#dial');
let dialMax = 180; // the test train has a dial up to its own speed
function drawDial(top = 180) {
  dialMax = top; const fine = top > 200 ? 25 : 10, big = top > 200 ? 50 : 20, text = top > 200 ? 100 : 40;
  let s = '<circle cx="100" cy="100" r="92" fill="#0b0f14" stroke="rgba(255,255,255,.15)" stroke-width="2"/>';
  for (let v = 0; v <= top; v += fine) { const a = (-225 + v / top * 270) * Math.PI / 180, r1 = v % big ? 78 : 72; s += `<line x1="${100 + Math.cos(a) * r1}" y1="${100 + Math.sin(a) * r1}" x2="${100 + Math.cos(a) * 86}" y2="${100 + Math.sin(a) * 86}" stroke="#cfd6dd" stroke-width="${v % big ? 1.5 : 3}"/>`; if (v && v < top && !(v % text)) s += `<text x="${100 + Math.cos(a) * 58}" y="${104 + Math.sin(a) * 58}" fill="#9aa6b2" font-size="15" text-anchor="middle" font-family="Barlow Condensed">${v}</text>`; }
  s += '<path id="limArc" fill="none" stroke="#ff4d4d" stroke-width="6"/><line id="needle" x1="100" y1="100" x2="100" y2="24" stroke="#ffb900" stroke-width="4" stroke-linecap="round"/><circle cx="100" cy="100" r="8" fill="#ffb900"/>';
  s += '<text id="dialNum" x="100" y="146" fill="#eef1f4" font-size="34" text-anchor="middle" font-family="Barlow Condensed" font-weight="800">0</text><text x="100" y="164" fill="#9aa6b2" font-size="12" text-anchor="middle">km/h</text>';
  dial.innerHTML = s; for (const q of ['#needle', '#dialNum', '#limArc']) hudEl.delete(q);
}
const arcPath = (v0, v1) => { const a0 = (-225 + v0 / dialMax * 270) * Math.PI / 180, a1 = (-225 + v1 / dialMax * 270) * Math.PI / 180, r = 90; return `M ${100 + Math.cos(a0) * r} ${100 + Math.sin(a0) * r} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${100 + Math.cos(a1) * r} ${100 + Math.sin(a1) * r}`; };
let camIdx = 0;
function setupHud() {
  const s = app.session; const m = s.mission; const rName = s.world?.route?.name || resolveRoute(s.o.route)?.name || '';
  showTasks(false); if ((s.test ? s.tr.vmax : 180) !== dialMax) drawDial(s.test ? s.tr.vmax : 180);
  $('#hMission').textContent = m ? (s.jumpCount ? 'Practice · ' : '') + m.title : (s.service ? `${s.service.number} · ${s.service.name}` : `Free roam · ${rName}`);
  $('#thr').value = 0; $('#brk').value = s.controls.brake;
  camLabel();
  hudEl.delete('#hProg i');
  $('#stopGuide').hidden = true;
  $('#guideBtn').setAttribute('aria-pressed', save.settings.stopGuide !== false);
  $('#hProg').innerHTML = '<i></i>' + s.hud().stations.map((x) => `<b style="left:${(x * 100).toFixed(1)}%"></b>`).join('');
  $('#lightBtn').setAttribute('aria-pressed', String(s.train.lights)); $('#eb').setAttribute('aria-pressed', 'false'); $('#hbBtn').setAttribute('aria-pressed', 'false'); $('#revBtn').textContent = 'Fwd';
}
const ctl = () => app.session && app.mode === 'drive' ? app.session.controls : null;
$('#thr').addEventListener('input', (e) => { const c = ctl(); if (c) { c.throttle = +e.target.value; if (c.throttle > 0) { c.brake = Math.min(c.brake, 0); $('#brk').value = c.brake; } } });
$('#brk').addEventListener('input', (e) => { const c = ctl(); if (c) { c.brake = +e.target.value; if (c.brake > 0.05) { c.throttle = 0; $('#thr').value = 0; } } });
const hornDown = () => { const c = ctl(); if (c) c.horn = true; }, hornUp = () => { const c = ctl(); if (c) c.horn = false; };
$('#hornBtn').addEventListener('pointerdown', hornDown); ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $('#hornBtn').addEventListener(ev, hornUp));
$('#lightBtn').onclick = () => { const s = app.session; if (!s) return; const on = !s.train.lights; s.train.setLights(on, s.world.night); $('#lightBtn').setAttribute('aria-pressed', on); };
$('#revBtn').onclick = () => { const c = ctl(); if (!c) return; if (Math.abs(app.session.phys.v) > 0.3) { app.session.flash('Stop the train before changing direction'); return; } c.reverser = c.reverser === 1 ? 0 : c.reverser === 0 ? -1 : 1; $('#revBtn').textContent = { 1: 'Fwd', 0: 'Neutral', '-1': 'Rev' }[c.reverser]; };
$('#hbBtn').onclick = () => { const c = ctl(); if (!c) return; c.handbrake = !c.handbrake; $('#hbBtn').setAttribute('aria-pressed', c.handbrake); };
$('#eb').onclick = () => { const c = ctl(); if (!c) return; c.eb = !c.eb; if (c.eb) { c.throttle = 0; $('#thr').value = 0; } $('#eb').setAttribute('aria-pressed', c.eb); };
app.press = (id) => $(id)?.click(); // buttons on the desk of the Vande Bharat cab
function camLabel() { camIdx = Math.max(0, CAM_MODES.findIndex(([k]) => k === app.session.rig.mode)); $('#camBtn span').textContent = CAM_MODES[camIdx][1]; }
const cycleCam = () => { const s = app.session; if (!s) return; camIdx = (camIdx + 1) % CAM_MODES.length; s.rig.setMode(CAM_MODES[camIdx][0]); $('#camBtn span').textContent = CAM_MODES[camIdx][1]; };
$('#camBtn').onclick = cycleCam;
const skipDialog = $('#skipDialog');
function openSkip() {
  const s = app.session;
  if (!s || s.finished || s.failed || skipDialog.open || !['drive','pause'].includes(app.mode)) return;
  const options = s.skipOptions();
  if (!options.length) {
    if (app.mode === 'drive') s.flash('Already on the final approach');
    return;
  }
  const fromDrive = app.mode === 'drive';
  keys.clear();
  s.controls.horn = false;
  if (fromDrive) { pause(true); show('hud'); }
  const list = $('#skipList'), next = (s.mission || s.scheduledMode) && options.find(x => x.call) || options[0];
  let selected;
  function choose(x) {
    selected = x;
    for (const el of list.children) el.setAttribute('aria-pressed',String(+el.dataset.station === x.i));
    const row = list.querySelector('[aria-pressed=true]');
    if (row) row.scrollIntoView({block:'nearest'});
    $('#skipName').textContent = x.name;
    $('#skipDetail').textContent = (x.approach/1000).toFixed(1) + ' km before station · Brakes on';
  }
  list.replaceChildren(...options.map(x => {
    const row = document.createElement('button');
    row.dataset.station = x.i;
    const tag = x.i===s.toIdx ? 'Final' : x.call ? 'Stop' : 'Pass';
    row.className = x.call ? 'call' : 'pass';
    row.innerHTML = '<i></i><b>'+esc(x.name)+'</b><small>'+esc(x.code || '')+'</small><span>'+tag+'</span>';
    row.onclick = () => choose(x);
    return row;
  }));
  $('#skipNext').onclick = () => choose(next);
  $('#skipFinal').onclick = () => choose(options.at(-1));
  $('#skipFinal').hidden = options.at(-1).i !== s.toIdx || next === options.at(-1);
  $('#skipNext').hidden = $('#skipFinal').hidden;
  $('#skipPractice').hidden = !s.mission;
  skipDialog.onclose = () => {
    skipDialog.onclose = null;
    list.replaceChildren();
    $('#skipNext').onclick = $('#skipFinal').onclick = $('#skipGo').onclick = null;
    if (app.mode === 'pause' && fromDrive) pause(false);
  };
  $('#skipCancel').onclick = () => skipDialog.close();
  $('#skipGo').onclick = () => {
    if (app.mode !== 'pause' || s !== app.session) return;
    app.mode = 'loading';
    skipDialog.close();
    loadMsg.textContent = 'Approaching ' + selected.name + '…';
    loadEl.classList.remove('done');
    setTimeout(() => {
      try {
        if (s.skipToStation(selected.i)) {
          setupHud();
          updateHud(.1);
        }
      } finally {
        prev = performance.now();
        app.mode = 'pause';
        pause(false);
        loadEl.classList.add('done');
      }
    }, 80);
  };
  skipDialog.showModal();
  choose(next);
}
$('#skipBtn').onclick = $('#pauseSkip').onclick = openSkip;
function pause(on) {
  if (app.mode !== 'drive' && !(app.mode === 'pause')) return;
  app.paused = on; show(on ? 'pause' : 'hud'); app.mode = on ? 'pause' : 'drive';
  if (on) {
    app.audio.silence();
    const s = app.session;
    $('#pauseMap').hidden = !charted(s.world.route);
    $('#pauseSkip').disabled = !s.skipOptions().length;
    $('#pauseInfo').textContent = s.mission && s.jumpCount ? 'Practice run · No career rewards' : s.mission ? s.mission.desc : 'Free roam. Change the weather or time below.';
    $('#pWeather').innerHTML = Object.entries(WEATHER).map(([k, w]) => `<option value="${k}" ${k === s.weather ? 'selected' : ''}>${w.name}</option>`).join('');
    $('#pTime').innerHTML = Object.entries(TIMES).map(([k, h]) => `<option value="${h}" ${Math.abs(h - s.hours) < 1.5 ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('');
    const lt = TRAINS[s.tr.id], cur = s.o.locoLivery || lt.defaultLivery;
    $('#pLivery').innerHTML = Object.entries(lt.liveries).map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(lt.name)}: ${esc(l.name)}</option>`).join('');
    $('#pLivery').onchange = () => { s.swapLivery($('#pLivery').value); if (lastOpts) lastOpts.locoLivery = $('#pLivery').value; };
    const lockW = !!s.mission; $('#pWeather').disabled = lockW; $('#pTime').disabled = lockW;
    if ($('#pAnn')) { $('#pAnn').value = save.settings.annMode || 'bilingual'; $('#pAnn').onchange = (e) => { save.settings.annMode = e.target.value; app.audio.setAnnouncementMode(e.target.value); Save.save(); }; }
    $('#pWeather').onchange = $('#pTime').onchange = () => { s.weather = $('#pWeather').value; { const h = +$('#pTime').value, H = s.world.hourOf(h); s.hours = H; s.clock = H * 3600 + (H === h ? s.clock % 3600 : 0); } s.world.setTime(s.hours, s.weather); s.train.setLights(s.train.lights, s.world.night); };
  }
}
$('#guideBtn').onclick = () => {
  save.settings.stopGuide = save.settings.stopGuide === false;
  Save.save();
  $('#guideBtn').setAttribute('aria-pressed', save.settings.stopGuide);
  $('#guideBtn').blur();
};
$('#pauseMap').onclick = () => {
  const s = app.session;
  const p = s.world.path.world(s.s, s.train.lat(s.s));
  openRouteMap(s.world.route, s.s, { s: s.s, x: p.x, z: p.z });
};
$('#pauseSet').onclick = openSettings; $('#pauseBtn').onclick = () => pause(true); $('#resume').onclick = () => pause(false);
$('#restart').onclick = () => startSession(lastOpts); $('#quit').onclick = () => { disposeSession(); goMenu(); };
const keys = new Set();
addEventListener('keydown', (e) => {
  if (skipDialog.open) return;
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
  if (e.key.toLowerCase() === 'j' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { openSkip(); return; }
  if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && (app.mode === 'drive' || app.mode === 'pause')) { if ($('#settings').classList.contains('on')) goBack(); else pause(app.mode === 'drive'); return; }
  const c = ctl(); if (!c) return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (k === 'g' && !e.repeat) $('#guideBtn').click();
  if (k === ' ') { e.preventDefault(); $('#eb').click(); }
  if (k === 'h') c.horn = true; if (k === 'l') $('#lightBtn').click(); if (k === 'c') cycleCam(); if (k === 'r') $('#revBtn').click(); if (k === 'x') $('#hbBtn').click();
});
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); keys.delete(k); const c = ctl(); if (c && k === 'h') c.horn = false; });
function keyControls(dt) {
  const c = ctl(); if (!c) return;
  const up = keys.has('w') || keys.has('arrowup'), dn = keys.has('s') || keys.has('arrowdown'), ba = keys.has('d') || keys.has('arrowright'), br = keys.has('a') || keys.has('arrowleft');
  if (up) { c.throttle = Math.min(1, c.throttle + dt * 0.5); if (c.throttle > 0) c.brake = 0; }
  if (dn) c.throttle = Math.max(0, c.throttle - dt * 0.7);
  if (ba) { c.brake = Math.min(1, c.brake + dt * 0.6); c.throttle = 0; }
  if (br) c.brake = Math.max(0, c.brake - dt * 0.6);
  if (up || dn || ba || br) { $('#thr').value = c.throttle; $('#brk').value = c.brake; }
}
let hudT = 0;
// HUD writes go through a cache: elements are looked up once and the DOM is touched only when a value changes
const hudEl = new Map(), hudGet = (q) => hudEl.get(q) || (hudEl.set(q, document.querySelector(q)), hudEl.get(q)); drawDial();
function setT(q, v) { const el = hudGet(q); if (el && el._t !== v) { el._t = v; el.textContent = v; } }
function setH(q, v) { const el = hudGet(q); if (el && el._h !== v) { el._h = v; el.innerHTML = v; } }
function setW(q, v) { const el = hudGet(q); if (!el) return; const x = typeof v === 'number' ? Math.round(v * 2) / 2 + '%' : String(v).replace(/^(\d+\.\d)\d*%$/, '$1%'); if (el._w !== x) { el._w = x; el.style.width = x; } }
function updateStopGuide(g) {
  const panel = hudGet('#stopGuide');
  panel.hidden = !g || save.settings.stopGuide === false;
  if (panel.hidden) return;
  const {plan,face,remaining,starting} = g;
  const gap = Math.abs(remaining), list = hudGet('#stopCars');
  if (list.plan !== plan) {
    list.plan = plan; list.selected = null;
    list.replaceChildren(...plan.positions.map(c => {
      const tag = document.createElement('span');
      tag.textContent = c.code;
      tag.className = c.outside ? 'outside' : c.position === plan.anchor.position ? 'lead' : '';
      tag.onclick = () => {
        list.selected = list.selected === c ? null : c;
        for (const child of list.children) child.classList.toggle('selected', child === tag && !!list.selected);
      };
      tag.title = [c.position, c.category, c.role, c.number, c.length.toFixed(1)+' m',
        c.orientation > 0 ? '→' : '←', c.outside ? 'Outside platform' : ''].filter(Boolean).join(' · ');
      return tag;
    }));
    list.scrollLeft = 0;
  }
  panel.dataset.tone = g.color;
  setT('#stopPF',face ? 'PF '+face.pf : 'PF —');
  setT('#stopPhase',g.status);
  setT('#stopGap',starting ? Math.round(plan.formation.length)+' m' :
    gap.toFixed(gap<10?2:gap<100?1:0)+' m'+(remaining<-.005?' past':''));
  const car = list.selected;
  const aim = plan.short ? 'Short by '+Math.ceil(plan.formation.length-plan.span)+' m · No boarding'
    : car ? '#'+car.position+' · '+car.code+' · '+car.category+' · '+car.length.toFixed(1)+' m'
    : starting ? plan.positions.length+' vehicles' : 'Target · '+plan.anchor.code;
  setT('#stopAim',g.wait ? (g.open ? 'Doors open in ' : 'Halt counts in ')+g.wait+' s' : aim);
  setT('#stopSpeed',starting ? 'Platform '+Math.round(plan.span)+' m' :
    g.speed.toFixed(g.speed<10?1:0)+' → Aim '+g.recommended+' km/h');
  hudGet('.stopMeter i').style.width = (100*clamp(1-gap/g.range,0,1))+'%';
}
function updateHud(dt) {
  { const w = app.session && app.session.world; let osm = false; if (w && w.towns) for (const g of w.towns.values()) if (g.userData.osm) osm = true; if (w && w.townLand && w.townLand.shown()) osm = true; const el = $('#osmAttr'); if (el && el._v !== osm) { el.style.display = osm ? 'block' : 'none'; el._v = osm; } }
  hudT += dt; if (hudT < 0.08) return; hudT = 0;
  const h = app.session.hud();
  { const c = app.session.controls; for (const [id, v] of [['#thr', c.throttle], ['#brk', c.brake]]) { const el = hudGet(id); if (Math.abs(el.value - v) > 0.012 && !el.matches(':active')) el.value = v; } document.body.classList.toggle('incab', !!app.session.train.cabOn); } // levers moved on the desk
  updateStopGuide(h.guidance);
  $('#needle').setAttribute('transform', `rotate(${-135 + Math.min(dialMax, h.kmh) / dialMax * 270} 100 100)`);
  setT('#dialNum', Math.round(h.kmh)); $('#dialNum').setAttribute('fill', h.overspeed ? '#ff4d4d' : '#eef1f4');
  $('#limArc').setAttribute('d', arcPath(Math.min(h.limit, dialMax * 0.989), Math.min(h.limit + dialMax * 0.022, dialMax)));
  setT('#hLim', h.limit);
  setH('#hNL', h.nextLimit ? `Next <b>${h.nextLimit.v}</b> · ${Math.round(h.nextLimit.d)} m` : '');
  const signal = h.signal;
  const box = hudGet('.sigbox');
  box.hidden = !signal;
  if (signal && box.dataset.aspect !== signal.aspect) {
    box.dataset.aspect = signal.aspect;
    $$('.sighead i').forEach(i => i.classList.toggle('on', i.classList.contains(signal.aspect.toLowerCase())));
  }
  if (signal) {
    setT('#hSig', `${({G:'Clear', Y:'Caution', R:'Stop'})[signal.aspect]} · ${Math.max(0, Math.round(signal.d))} m`);
    setT('#hSigD', h.ops?.trafficHold || signal.number + (signal.feather ? ' · Loop' : ''));
  }
  { const o = h.ops || {}, lines = [o.reason, o.platform, o.traffic].filter(Boolean).slice(0, 2); const el = $('#hOps'); const txt = lines.join(' · '); if (el && el.textContent !== txt) el.textContent = txt;
    const ce = hudGet('#hClearEta');
    if (ce) {
      const showEta = h.signal && h.signal.aspect === 'R' && o.clearEta != null && o.clearEta > 0;
      const note = h.signal && h.signal.aspect === 'R' && !showEta && o.clearNote || '', etaTxt = showEta ? `~${Math.floor(o.clearEta / 60)}:${String(Math.floor(o.clearEta % 60)).padStart(2, '0')}` : note;
      if (ce.textContent !== etaTxt) ce.textContent = etaTxt;
      if (ce._v !== !!etaTxt) { ce.style.display = etaTxt ? 'inline-block' : 'none'; ce._v = !!etaTxt; }
    }
  }
  const remaining = Math.max(0, Math.floor(h.timeLeft || 0));
  setT('#hClock', h.timeLeft == null ? h.clock.slice(0, 5) : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')} left`);
  const next = h.next;
  const distance = h.guidance?.remaining < -.005 && !h.guidance.starting ? Math.abs(h.guidance.remaining).toFixed(1)+' m past' : next ? (next.d > 1000 ? (next.d / 1000).toFixed(1) + ' km' : Math.max(0, Math.round(next.d)) + ' m') : '';
  const stop = next ? (next.wait ? 'Signal stop ' : next.stop ? 'Stop ' : 'Pass ') : '';
  setT('#hNext', next?.name || '');
  setT('#hDist', stop + distance);
  setT('#nextDetail', [h.clock, next?.name, stop + distance].filter(Boolean).join(' · '));
  const dueLine = h.due ? `Est ${h.due.name} ${h.due.due.slice(0, 5)} · ${h.due.late > 30 ? Math.round(h.due.late / 60) + 'm late' : 'on time'}` : '';
  const schedLine = h.nextScheduled ? `Stop: ${h.nextScheduled.name} (${h.nextScheduled.code})${h.nextScheduled.arr ? ' · Sched ' + h.nextScheduled.arr : ''}` : '';
  setT('#hDue', schedLine || dueLine);
  setW('#hProg i', Math.max(0, Math.min(100, h.progress * 100)) + '%');
  { const el = hudGet('#eb'); if (el._on !== h.eb) { el._on = h.eb; el.setAttribute('aria-pressed', !!h.eb); } }
  setT('#hThr', h.test ? `${Math.round(h.throttle * h.test)} km/h` : h.notched ? `N${h.notch}` : Math.round(h.throttle * 100) + '%');
  setT('#hBrk', h.eb ? 'E-stop' : Math.round(h.brake * 100) + '%');
  setT('#hRev', [h.eb && (h.test ? 'Stopped · Move the power lever to go on' : 'Emergency brake'), h.slip && 'Wheel slip', h.handbrake && 'Handbrake'].filter(Boolean).join(' · '));
  setT('#hDwell', h.dwell != null ? `Halt: ${Math.ceil(h.dwell)} s` : '');
  setH('#hObj', h.objectives.map((o) => `<li class="${o.done ? 'ok' : ''}">${o.skipped ? '↷ Skipped ·' : o.done ? '✓' : o.req ? '•' : '◦'} ${esc(o.text)}${o.req ? '' : ' <span class="muted">(optional)</span>'}</li>`).join('') || '<li class="muted">Drive anywhere. Stop at platforms to pick up passengers.</li>');
  setH('#toasts', h.toast.map((t) => `<div class="toast ${t.tone}">${esc(t.text)}</div>`).join(''));
}

/* ---------------- loop ---------------- */
applyQuality();
loadMsg.textContent = 'Building the line…';
startAttract();
const requested = new URLSearchParams(location.search).get('route');
if (!resumeDrive(requested)) {
  goMenu();
  if (charted(REAL[requested])) {
    save.settings.world = 'real';
    freeRoute = requested;
    openFree();
  }
}
loadEl.classList.add('done');
let prev = performance.now(), dtS = 1 / 60;
// adaptive quality: fed with raw frame times while driving; the level that stays stable is remembered
// streaming / object counts for the monitor (sampled twice a second)
let perfT = 0;
function perfExtras() {
  const t = performance.now(); if (t - perfT < 500) return; perfT = t;
  const w = app.session && app.session.world, x = perf.extra;
  x.quality = gfx ? gfx.preset + (gfx.battery ? ' (battery saver)' : '') + (fpsCap() ? ' · cap ' + fpsCap() : '') : '—'; x.res = renderer.getPixelRatio();
  if (!w) return; x.chunks = w.chunks.size; x.detail = w.detail.size; x.towns = w.towns.size;
  if (perf.visible || app.benchOn) { let o = 0, inst = 0; scene.traverseVisible((m) => { if (m.isMesh) { o++; if (m.isInstancedMesh) inst += m.count; } }); x.objects = o; x.instances = inst; }
  const T = app.session.traffic; if (T) { x.ai = T.ai.filter((t) => t.state !== 'stabled').length; x.aiFull = T.ai.filter((t) => t.vis).length; x.density = T.density; }
  x.cars = w.traffic ? w.traffic.cars.length : 0; x.profile = app.profile ? app.profile.profile : ''; x.gpu = app.profile ? app.profile.gpu : ''; x.webgpu = app.webgpu || 'checking';
  // texture memory estimate (unique textures in the scene, RGBA8 with mip chain), refreshed every few seconds while the overlay is open
  if ((perf.visible || app.benchOn) && (!x.texT || t - x.texT > 3000)) {
    x.texT = t; const seen = new Set(); let bytes = 0;
    scene.traverse((m) => { const ms = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []; for (const mt of ms) for (const k in mt) { const v = mt[k]; if (v && v.isTexture && !seen.has(v)) { seen.add(v); const im = v.image; if (im && im.width) bytes += im.width * im.height * 4 * (v.generateMipmaps === false ? 1 : 1.33); } } });
    x.texMB = bytes / 1048576; x.texN = seen.size;
  }
}
// WebGPU capability (reported in the overlay and the benchmark; the game itself renders with WebGL 2, see README)
(async () => { try { if (!navigator.gpu) { app.webgpu = 'not available'; return; } const a = await navigator.gpu.requestAdapter(); app.webgpu = a ? 'available (not used)' : 'no adapter'; } catch (e) { app.webgpu = 'error'; } })();
const adaptKey = () => (gfx ? gfx.preset + (gfx.battery ? ':battery' : '') : '');
function startAdaptive() { // each session starts from the level this device last proved stable at
  const lv = ((save.settings.adaptLevel || {})[adaptKey()]) || 0; adaptStep = LADDER[gfx && gfx.adapt ? lv : 0]; adaptive.reset(gfx && gfx.adapt ? lv : 0);
  renderer.setPixelRatio(baseRatio * (gfx && gfx.adapt ? adaptStep.res : 1)); setupComposer(); resize();
}
// Ultra honesty: if this device cannot hold Ultra, say so once instead of pretending it runs smoothly
function ultraCheck(raw) {
  if (!gfx || gfx.preset !== 'ultra' || ultraNote || app.mode !== 'drive' || (app.session.elapsed || 0) < 8) return;
  const s = perf.stats(), fps = Math.round(s.fps || 0);
  if (gfx.adapt) { if ((adaptive.pinned || 0) >= 3) { ultraNote = 1; app.session.flash(`Ultra is above this device's budget (about ${fps} fps). Ultra effects are kept and resolution is lowered; choose High for a steadier frame rate.`, 'warn'); } return; }
  ultraSlow = s.avg > adaptive.target * 1.25 ? ultraSlow + raw : Math.max(0, ultraSlow - raw);
  if (ultraSlow > 20) { ultraNote = 1; app.session.flash(`Ultra is running at about ${fps} fps here. Turn on Adaptive quality to keep Ultra effects with dynamic resolution, or choose High.`, 'warn'); }
}
function adaptResolution(raw) {
  ultraCheck(raw);
  if (!gfx || !gfx.adapt || app.mode !== 'drive' || document.hidden) return;
  if ((app.session.elapsed || 0) < 4) return; // skip the initial streaming burst
  const g = perf.snapshot().gpuMs; adaptive.frame(raw, g, perf.cur.frame);
  // the browser itself is holding the frame rate down (Chrome Energy Saver caps tabs at 30 fps on battery): say so once
  if (adaptive.external >= 3 && !app.capNote && app.session) { app.capNote = 1; app.session.flash('Your browser is limiting the game to about 30 fps (battery/energy saver). In Chrome: Settings → Performance → turn off Energy Saver, or plug in.', 'warn'); }
  adaptStable += raw; if (adaptStable > 30) { adaptStable = 0; const st = save.settings; st.adaptLevel = { ...(st.adaptLevel || {}), [adaptKey()]: adaptive.level }; Save.save(); }
  perf.extra.level = adaptive.level;
}
// FPS counter: small badge at the bottom centre, on by default (Settings → Graphics, or F3). Counts frames actually
// drawn over half-second windows; colour: green ≥ 55, yellow ≥ 30, red below. Hover text names the GPU in use.
const fpsEl = document.createElement('div');
fpsEl.style.cssText = 'position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:70;font:700 13px/1 Barlow,Arial,sans-serif;letter-spacing:.03em;color:#9f9;background:rgba(0,0,0,.55);padding:5px 9px;border-radius:999px;pointer-events:none;white-space:nowrap';
document.body.appendChild(fpsEl);
let fpsN = 0, fpsT = 0;
function fpsShow() { fpsEl.style.display = save.settings.fpsCounter ? 'block' : 'none'; }
fpsShow();
addEventListener('keydown', (e) => { if (e.key === 'F3') { save.settings.fpsCounter = !save.settings.fpsCounter; Save.save(); fpsShow(); e.preventDefault(); } });
function fpsTick(now) {
  fpsN++; if (!fpsT) fpsT = now; const el = now - fpsT; if (el < 500) return;
  const fps = fpsN * 1000 / el; fpsN = 0; fpsT = now; if (fpsEl.style.display === 'none') return;
  const gpu = (app.profile && app.profile.gpu) || '', short = /NVIDIA|GeForce|RTX|GTX/i.test(gpu) ? 'NVIDIA' : /Intel/i.test(gpu) ? 'Intel' : /AMD|Radeon/i.test(gpu) ? 'AMD' : '';
  const cap = fpsCap(); fpsEl.textContent = `${Math.round(fps)} FPS${short ? ' · ' + short : ''}${cap ? ' · cap ' + cap : ''}${gfx && gfx.battery ? ' · battery' : ''}`;
  fpsEl.style.color = fps >= 55 || (cap && fps >= cap * 0.92) ? '#9f9' : fps >= 30 ? '#ffd966' : '#ff8a80';
}
let lastDraw = 0;
const mapDialog = $('#routeMap');
function frame(now) {
  if (mapDialog.open) { prev = now; requestAnimationFrame(frame); return; }
  const cap = fpsCap();
  if (cap) { const iv = 1000 / cap; if (now - lastDraw < iv - 1.5) { requestAnimationFrame(frame); return; } lastDraw = now - lastDraw > iv * 3 ? now : lastDraw + iv; } else lastDraw = now;
  fpsTick(now);
  perf.begin(now);
  // smoothed frame delta: irregular browser frame pacing no longer shows up as jerky motion
  const raw = Math.min(0.1, Math.max(0, (now - prev) / 1000)); prev = now;
  dtS = Math.abs(raw - dtS) > 0.05 ? raw : dtS + (raw - dtS) * 0.2; const dt = Math.min(0.05, dtS);
  if (app.contextLost || document.hidden) { requestAnimationFrame(frame); return; }
  if (app.mode === 'showroom') { app.showroom.update(dt); drawShowroom(); }
  else if (app.session) {
    let t = perf.t();
    if (app.mode !== 'pause' && app.mode !== 'loading') { keyControls(dt); app.session.update(dt); }
    perf.add('session', perf.t() - t);
    if (app.mode === 'drive') updateHud(dt);
    t = perf.t(); if (app.mode !== 'loading') drawScene(); perf.add('render', perf.t() - t);
    adaptResolution(raw);
  }
  if (perf.startup && perf.startup.frames.length < 8 && app.mode === 'drive') { perf.startup.frames.push(Math.round(performance.now() - perf.frameStart)); perf.startup.programs = renderer.info.programs ? renderer.info.programs.length : 0; }
  perfExtras(); perf.end();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
}
