// CoastalEnvironmentGenerator.js: Continuous sandy-beach -> turquoise-surf -> deep-ocean
// generator with animated shore-breaking waves, sun-sparkling swells, beachside palms,
// fishing boats (Konkan, Bay of Bengal) and Kerala backwaters + houseboats.
import { THREE, V3, PI, rng, smooth } from '../../lib/util.js';
import { biomeWeightsAt } from '../route.js';
import { coastalInfoAt, SEA_DEPTH } from '../terrain.js';
import { shared } from '../props.js';
import { waterMaterial, waterNormals, initTrees, treeMesh } from '../nature.js';
import { MIRROR_GLSL, mirrorUniforms, reportMirror } from '../surface.js';

let OCEAN_MAT = null;
let BACKWATER_MAT = null;
let BOAT_MATS = null;

function mats() {
  if (!OCEAN_MAT) {
    OCEAN_MAT = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.05,
      transparent: true,
      depthWrite: true,
      normalMap: waterNormals(),
      normalScale: new THREE.Vector2(0.45, 0.45),
      envMapIntensity: 0.55,
    });
    reportMirror(OCEAN_MAT); OCEAN_MAT.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shared.time; mirrorUniforms(sh);
      sh.vertexShader = 'attribute float aShore;\nattribute float aAlong;\nuniform float uTime;\nvarying float vShore;\nvarying float vAlong;\nvarying vec3 vWorldPos;\n' +
        sh.vertexShader
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  vShore = aShore;
  vAlong = aAlong;
  float damp = smoothstep(-2.0, 10.0, aShore);
  float swell1 = sin(aShore * 0.14 + uTime * 2.1 + sin(aAlong * 0.025) * 1.8) * 0.16;
  float swell2 = sin(aShore * 0.31 + uTime * 3.0 - aAlong * 0.04) * 0.07;
  transformed.y += (swell1 + swell2) * damp;`)
          .replace('#include <project_vertex>', '#include <project_vertex>\n  vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');

      sh.fragmentShader = MIRROR_GLSL + 'uniform float uTime;\nvarying float vShore;\nvarying float vAlong;\nvarying vec3 vWorldPos;\n' +
        sh.fragmentShader
          .replace('#include <normal_fragment_maps>', `vec2 wuv = vWorldPos.xz * 0.045;
  vec3 n1 = texture2D(normalMap, wuv + uTime * vec2(0.018, 0.011)).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(normalMap, wuv * 2.4 - uTime * vec2(0.014, 0.022)).xyz * 2.0 - 1.0;
  float waveSlope = cos(vShore*.18+uTime*2.3+sin(vAlong*.025)*1.6+2.4*n1.x) * mix(.16,.024,smoothstep(6.,76.,vShore));
  vec3 mapN = normalize(vec3((n1.xy + n2.xy) * normalScale + vec2(waveSlope, 0.0), 1.0));
  normal = normalize(tbn * mapN);`)
          .replace('#include <color_fragment>', `#include <color_fragment>
  // Depth-based coastal gradient: pale wet edge -> translucent turquoise shallows -> sapphire deep ocean
  float dShore = max(0.0, vShore);
  vec3 shallowCol = vec3(0.14, 0.56, 0.58);
  vec3 midCol     = vec3(0.06, 0.36, 0.52);
  vec3 deepCol    = vec3(0.03, 0.18, 0.35);
  vec3 waterCol   = mix(shallowCol, midCol, smoothstep(4.0, 32.0, dShore));
  waterCol        = mix(waterCol, deepCol, smoothstep(32.0, 140.0, dShore));

  // Animated breaking surf waves rolling onto the sandy beach
  float wPhase = vShore * 0.28 + uTime * 2.4 + sin(vAlong * 0.032) * 2.2 + sin(vAlong * 0.085) * 0.7;
  float crest = pow(clamp(0.5 + 0.5 * sin(wPhase), 0.0, 1.0), 7.0);
  float secondary = pow(clamp(0.5 + 0.5 * sin(vShore * 0.52 + uTime * 3.2 + sin(vAlong * 0.06)), 0.0, 1.0), 10.0);
  float surfZone = smoothstep(-2.0, 1.5, vShore) * (1.0 - smoothstep(18.0, 75.0, vShore));
  float swashEdge = smoothstep(-1.5, 0.6, vShore) * (1.0 - smoothstep(1.2, 5.5, vShore));
  float foamNoise = texture2D(normalMap, vWorldPos.xz*.091+vec2(uTime*.04,-uTime*.01)).r;
  crest *= smoothstep(.18,.74,foamNoise);
  float surfFoam = clamp(swashEdge * (0.55 + 0.45 * foamNoise) + (crest * 0.9 + secondary * 0.45) * surfZone, 0.0, 1.0);

  // Subtle offshore whitecap glints on deep swells
  float whitecap = pow(clamp(sin(vShore * 0.11 + uTime * 1.4 + vAlong * 0.03) * sin(vAlong * 0.09 - uTime * 0.9), 0.0, 1.0), 8.0) * smoothstep(50.0, 160.0, dShore) * 0.17 * smoothstep(.45,.72,foamNoise);

  diffuseColor.rgb = mix(waterCol, vec3(0.94, 0.97, 0.99), clamp(surfFoam + whitecap, 0.0, 1.0));
  diffuseColor.a = mix(0.25, 0.86, smoothstep(-2.0, 4.5, vShore));
  diffuseColor.a = mix(diffuseColor.a, 0.98, smoothstep(10.0, 65.0, dShore));
  diffuseColor.a = max(diffuseColor.a, clamp(surfFoam * 0.95, 0.0, 1.0));`);
    };
    OCEAN_MAT.customProgramCacheKey = () => 'coastal-waves-ocean-v2';
  }
  if (!BACKWATER_MAT) BACKWATER_MAT = waterMaterial(0x1f5f4e, { opacity: 0.95, scale: 0.14, flow: [0.012, 0.008] });
  if (!BOAT_MATS) {
    BOAT_MATS = {
      hull: new THREE.MeshStandardMaterial({ color: 0x5f3822, roughness: 0.85 }),
      cabin: new THREE.MeshStandardMaterial({ color: 0x26658c, roughness: 0.7 }),
      thatch: new THREE.MeshStandardMaterial({ color: 0xa48046, roughness: 0.95 }),
    };
  }
  return { OCEAN_MAT, BACKWATER_MAT, BOAT_MATS };
}

function buildBoat(isHouseboat = false) {
  const { BOAT_MATS: BM } = mats();
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(isHouseboat ? 8.5 : 5.2, 0.7, isHouseboat ? 2.4 : 1.5), BM.hull);
  hull.position.y = 0.25;
  boat.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(isHouseboat ? 1.2 : 0.75, 1.8, 4), BM.hull);
  bow.rotation.z = -PI / 2; bow.rotation.x = PI / 4;
  bow.position.set(isHouseboat ? 5.1 : 3.2, 0.35, 0);
  boat.add(bow);
  if (isHouseboat) {
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 5.4, 10, 1, false, 0, PI), BM.thatch);
    canopy.rotation.z = PI / 2; canopy.rotation.y = PI / 2;
    canopy.position.set(-0.6, 0.75, 0);
    boat.add(canopy);
  } else {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0, 1.15), BM.cabin);
    cabin.position.set(-0.9, 1.05, 0);
    boat.add(cabin);
  }
  return boat;
}

export function buildCoastalChunk(path, ground, region, s0, s1, seed, avoid) {
  const midS = (s0 + s1) / 2;
  const stations = ground.layout && ground.layout.stations;
  const ciMid = coastalInfoAt(ground.route, region, midS, stations);
  if (!ciMid) return null;

  const { OCEAN_MAT: oceanMat, BACKWATER_MAT: backMat } = mats();
  const g = new THREE.Group();
  const r = rng(seed + 71);
  const bw = ground.route && ground.route.biomes ? biomeWeightsAt(ground.route, midS) : { [region]: 1 };

  // Continuous curved ocean mesh spanning from wet beach swash (-10m) out 2200m to horizon
  const sSteps = 14;
  const dProfile = [-10, -2, 3, 9, 17, 28, 42, 60, 86, 130, 210, 360, 620, 1050, 1600, 2200];
  const dCols = dProfile.length;
  const pos = [], uv = [], idx = [], aShore = [], aAlong = [];
  const p = {};

  for (let i = 0; i <= sSteps; i++) {
    const s = s0 + (s1 - s0) * (i / sSteps);
    path.at(s, p);
    const rx = -Math.sin(p.h), rz = Math.cos(p.h);
    const ci = coastalInfoAt(ground.route, region, s, stations) || ciMid;
    const waterY = p.y + SEA_DEPTH;
    for (let j = 0; j < dCols; j++) {
      const sdOff = dProfile[j];
      const d = ci.shoreD + ci.side * sdOff;
      pos.push(p.x + rx * d, waterY, p.z + rz * d);
      uv.push(j / (dCols - 1), i / sSteps);
      aShore.push(sdOff);
      aAlong.push(s);
    }
  }
  for (let i = 0; i < sSteps; i++) {
    for (let j = 0; j < dCols - 1; j++) {
      const a = i * dCols + j, b = a + dCols;
      if (ciMid.side < 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aShore', new THREE.Float32BufferAttribute(aShore, 1));
  geo.setAttribute('aAlong', new THREE.Float32BufferAttribute(aAlong, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const seaMesh = new THREE.Mesh(geo, oceanMat);
  seaMesh.receiveShadow = true;
  g.add(seaMesh);

  // Palm grove lining the upper dry beach berm (-58m .. -38m behind high-tide sand)
  if (ciMid.open > 0.35) {
    initTrees();
    const palms = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), v = new V3(), sc = new V3();
    for (let k = 0; k < 10; k++) {
      const ps = s0 + (0.05 + r() * 0.9) * (s1 - s0);
      const ci = coastalInfoAt(ground.route, region, ps, stations);
      if (!ci || ci.open < 0.35) continue;
      const pd = ci.shoreD - ci.side * (38 + r() * 18);
      if (Math.abs(pd) < 20 || avoid(ps, pd)) continue;
      const py = ground.height(ps, pd);
      const wp = path.world(ps, pd, 0);
      const scale = 0.8 + r() * 0.45;
      eu.set((r() - 0.5) * 0.14, r() * PI * 2, (r() - 0.5) * 0.14);
      q.setFromEuler(eu);
      m4.compose(v.set(wp.x, py - 0.12, wp.z), q, sc.set(scale, scale, scale));
      palms.push(m4.clone());
    }
    if (palms.length) {
      const im = treeMesh('palm', palms.length, 0);
      palms.forEach((mm, idxP) => im.setMatrixAt(idxP, mm));
      im.computeBoundingSphere();
      g.add(im);
    }
  }

  // Fishing boats offshore past the surf line
  if (ciMid.open > 0.4) {
    const nb = ciMid.region === 'konkan' ? 2 : 1;
    for (let k = 0; k < nb; k++) {
      if (r() > 0.6) continue;
      const bs = s0 + (0.2 + r() * 0.6) * (s1 - s0);
      const ci = coastalInfoAt(ground.route, region, bs, stations);
      if (!ci) continue;
      const bd = ci.shoreD + ci.side * (75 + r() * 110);
      const bp = path.world(bs, bd, 0);
      const boat = buildBoat(false);
      boat.position.set(bp.x, bp.y + SEA_DEPTH + 0.05, bp.z);
      boat.rotation.y = -bp.h + (r() - 0.5) * 0.8;
      g.add(boat);
    }
  }

  // Kerala backwater lagoons & houseboats kept safely landward of beaches & ocean
  if (ciMid.region === 'kerala' || ((bw.kerala || 0) > 0.35)) {
    const side = -ciMid.side; // place lagoons mostly on the inland side opposite the ocean
    const ld = side * (55 + r() * 115);
    if (!avoid(midS, ld)) {
      const lp = path.world(midS, ld, 0);
      const gy = ground.height(midS, ld);
      const wRad = 22 + r() * 20;
      const wLen = 58 + r() * 44;
      const lag = new THREE.Mesh(new THREE.CircleGeometry(wRad, 22), backMat);
      lag.scale.set(wLen / wRad, 1, 0.72);
      lag.rotation.x = -PI / 2;
      lag.rotation.z = -lp.h + (r() - 0.5) * 0.4;
      lag.position.set(lp.x, gy + 0.14, lp.z);
      lag.receiveShadow = true;
      g.add(lag);
      if (r() < 0.7) {
        const hb = buildBoat(true);
        hb.position.set(lp.x + (r() - 0.5) * 14, gy + 0.15, lp.z + (r() - 0.5) * 8);
        hb.rotation.y = -lp.h + (r() - 0.5) * 0.4;
        g.add(hb);
      }
    }
  }

  return g.children.length ? g : null;
}
