// The head of a terminus (st.dead, see stationTracks.js): the tracks end at buffer stops, behind them lies a cross platform from the first
// platform to the last, and at the great termini (HEADS) the main building stands across the head with the yard in front of it.
// Building, hall, yard and cross platform come from the same builders as everywhere else: headOf() gives them the station as seen along the
// head, on a line of its own at right angles to the tracks.
import { THREE, PI, FONT, canvasTex } from '../lib/util.js';
import { Kit, civil, lin } from './civil.js';
import { LINE_DS, BUFFER } from './stationTracks.js';
import { TRACK_MAT, CW, MW, SPAN } from './track.js';
import { stopGeo } from './yardTracks.js';
import { callsAt } from './hall.js';

export const WIDE = 14, MID = 1000; // how deep the cross platform is; where the middle of the head lies on its own line
export const railEnd = (st) => (st.dead < 0 ? st.s0 - BUFFER : st.s1 + BUFFER);
export const headEdge = (st) => railEnd(st) + st.dead * 2.3; // where the platforms run into the cross platform
const SEEN = new WeakMap();
// { path, st }: the head as a station of its own. s runs along the head, d < 0 leads away from the tracks. path: the line the station st is seen on
export function headOf(path, st) {
  let H = SEEN.get(st); if (H && H.ox === path.ox && H.oz === path.oz) return H; const e = headEdge(st), p = path.at(e, {}), lo = st.plats[0].a, hi = Math.max(st.plats.at(-1).b, st.rightMax || 0), W = hi - lo, c = path.world(e, (lo + hi) / 2, 0), h = p.h + st.dead * PI / 2, C = Math.cos(h), S = Math.sin(h), O = { x: c.x, z: c.z }, y = p.y;
  const P = { length: 2 * MID, route: path.route, at(s, o = {}) { const u = s - MID; o.x = O.x + C * u; o.z = O.z + S * u; o.y = y; o.h = h; o.g = o.k = 0; return o; }, world(s, d = 0, up = 0, v = new THREE.Vector3()) { const u = s - MID; return v.set(O.x + C * u - S * d, y + up, O.z + S * u + C * d); } };
  const own = { s: MID, s0: MID - W / 2, s1: MID + W / 2, platLen: W, side: 0, main: 1, dead: 0, head: 0, plats: [{ a: -WIDE, b: 0, lo: null, hi: null }], rightMax: 0, bx: 0, bl: undefined, bd: undefined, site: st.site && { ...st.site, bridges: [], offices: [] }, pre: null, fence: null, zone: st.zone, stop: MID }, q = Object.create(st);
  for (const k in own) Object.defineProperty(q, k, { value: own[k], writable: true, enumerable: true, configurable: true });
  SEEN.set(st, H = { path: P, st: q, ox: path.ox, oz: path.oz }); return H;
}

const STEEL = lin('#8d9496'), DARK = lin('#2c2f31');
// the next trains with their platforms, large
function trainBoard(st) {
  const C = callsAt(st), n = st.nLines || 2, t = canvasTex(1024, 384, (g, W, H) => { g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'; g.fillStyle = '#cfe0ea'; g.font = `800 34px ${FONT.bar}`; g.textAlign = 'left'; g.fillText('TRAIN', 20, 28); g.fillText('NAME', 170, 28); g.textAlign = 'right'; g.fillText('TIME', 860, 28); g.fillText('PF', 1000, 28); for (let i = 0; i < 6 && i < C.length; i++) { const [no, name, at] = C[i % C.length], y = 84 + i * 54; g.fillStyle = i & 1 ? '#7fe06a' : '#ffae35'; g.font = `800 40px ${FONT.bar}`; g.textAlign = 'left'; g.fillText(no, 20, y); g.fillText(name, 170, y, 540); g.textAlign = 'right'; g.fillText(at, 860, y); g.fillText(String(1 + (i * 5 + 2) % n), 1000, y); } });
  t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4, vertexColors: true }); m.userData.own = true; m.userData.per = 1; return m;
}

// buffer stops, the portal that holds the ends of the wires, and the great board. D: distance of every track of the station
export function headGen(path, st, D, electrified = true) {
  const g = new THREE.Group(), e = railEnd(st), q = st.dead, p = path.at(e, {}), S = Math.sin(p.h), C = Math.cos(p.h), n = st.nLines, m4 = new THREE.Matrix4(); g.name = 'Head of the tracks';
  const stops = new THREE.InstancedMesh(stopGeo(!st.head), TRACK_MAT.mast, n); for (let i = 0; i < n; i++) { const w = path.world(e, D[i], 0); stops.setMatrixAt(i, m4.makeRotationY(-p.h + (q < 0 ? PI : 0)).setPosition(w.x, p.y, w.z)); } stops.castShadow = stops.receiveShadow = true; stops.name = 'buffer stops'; stops.computeBoundingSphere(); g.add(stops);
  if (!st.head) return g; const V = civil(), K = new Kit(), T = new Kit(), E = headEdge(st), W = (s, d, y) => { const w = path.world(s, d, 0); return [w.x, p.y + y, w.z]; };
  if (electrified) { // a lattice beam over all tracks: posts at the ends and on every second platform
    const s = E - q * 0.35, y0 = 7.35, y1 = 8.05, a = st.plats[0].a + 0.6, z = st.plats.at(-1).b - 0.6, posts = [a, ...st.plats.slice(1, -1).filter((_, i) => i % 2 === 1).map((k) => (k.a + k.b) / 2), z], t0 = e / SPAN - Math.floor(e / SPAN), my = MW - (MW - CW) * 0.893 * 4 * t0 * (1 - t0);
    for (const f of [-0.22, 0.22]) { K.bar(W(s + f, a, y1), W(s + f, z, y1), 0.09, 0.09, STEEL); K.bar(W(s + f, a, y0), W(s + f, z, y0), 0.09, 0.09, STEEL); K.lace(W(s + f, a, y0), W(s + f, z, y0), W(s + f, z, y1), W(s + f, a, y1), STEEL); }
    for (const d of posts) for (const f of [-0.22, 0.22]) K.bar(W(s + f, d, 0), W(s + f, d, y1), 0.1, 0.16, STEEL, { up: [C, 0, S] });
    for (let i = 0; i < n; i++) { const d = D[i]; for (const [y, h] of [[CW, y0 - 0.7], [my, y0]]) K.rod(W(e, d, y), W(s, d, h), 0.012, DARK, 4); K.bar(W(s, d, y0 - 0.75), W(s, d, y0), 0.05, 0.05, STEEL); }
  }
  if (callsAt(st).length) { // seen from the door of the hall and from the platforms
    const H = headOf(path, st), M = trainBoard(st), B = (u, d, y) => { const w = H.path.world(MID + u, d, 0); return [w.x, p.y + y, w.z]; }, hw = 2.9, c = -WIDE * 0.5;
    for (const u of H.st.platLen > 90 ? [-H.st.platLen * 0.24, H.st.platLen * 0.24] : [0]) { for (const f of [-1, 1]) T.quad(M, B(u - f * hw, c + f * 0.12, 3.35), B(u + f * hw, c + f * 0.12, 3.35), B(u + f * hw, c + f * 0.12, 5.5), B(u - f * hw, c + f * 0.12, 5.5), [1, 1, 1], [0, 1, 0, 1]); K.bar(B(u - hw - 0.08, c, 4.42), B(u + hw + 0.08, c, 4.42), 0.22, 2.3, DARK, { ends: true }); }
  }
  for (const [Q, cast] of [[K, true], [T, false]]) if (!Q.empty) Q.build(g, { cast }); return g;
}
