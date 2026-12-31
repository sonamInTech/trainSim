// Roads of the real lines. The map gives a road as a few points; here it gets round bends, a width that leaves room for the road beside
// it, and one smooth level along its length. The land asks apply() for what roads did to it, so a road always lies on its bed and
// never under the ground; plants and houses ask hit(); vehicles ask pose(), which is exactly the surface that is drawn.
import { THREE, clamp, lerp, smooth } from '../lib/util.js';
import { roadTrace, fitWidths, levelProfile } from './roadShape.js';
import { featureMats } from './features.js';
import { stationLand } from './station.js';
import { DECK_ROAD } from './greatBridges.js';
import { ROOF } from './tunnel.js';
import { Kit, civil, CONC, PAINTS, mul } from './civil.js';
import { OUT, roadSeg, roadPier, facing } from './roadDeck.js';

export const UNDER = 6; // a road below a bridge of the railway lies this far under the rails: room for buses and lorries below the girders
export const HALF = [5.4, 4.2, 3.2, 2.2, 1.5]; // half width by class: trunk, main, local, lane, track
const BEND = [70, 45, 28, 16, 9], CELL = 48, REACH = 34, RUN = 6, GONE = 1, DECK = 2, HIGH = 4, RAILS = 8, DEEP = 1.1, WALL = OUT;
const key = (a, b) => (a + 8192) * 16384 + b + 8192;

export class Roads {
  constructor(land) { this.land = land; this.grid = new Map(); this.o = { e: 0, y: 0 }; }
  // round the corners of a drawn line and put a point at least every `step` metres
  static trace(P,k,step) { return roadTrace(P,BEND[k],step); }
  // where the road runs on the upper floor of a railway bridge it follows the middle of the two tracks exactly, and swings there softly
  deckAt(x, z) { const L = this.land, D = (this.decks ||= L.route.bridges.filter((b) => b.type === 'doubledeck')); if (!D.length) return null; const q = L.near(x, z); if (!q || Math.abs(q.d - 2.65) > 24) return null; for (const b of D) if (Math.abs(q.s - b.s) <= b.len / 2) return q; return null; }
  onDeck(T) {
    const n = T.length / 2, L = this.land, off = new Float32Array(n), nx = new Float32Array(n), nz = new Float32Array(n); let any = 0; for (let i = 0; i < n; i++) { const q = this.deckAt(T[i * 2], T[i * 2 + 1]); if (!q) continue; const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), h = L.path.at(q.s, {}).h, tx = T[b * 2] - T[a * 2], tz = T[b * 2 + 1] - T[a * 2 + 1]; if (Math.abs(tx * Math.cos(h) + tz * Math.sin(h)) / (Math.hypot(tx, tz) || 1) < 0.9) continue; off[i] = 2.65 - q.d; nx[i] = -Math.sin(h); nz[i] = Math.cos(h); any++; }
    if (any < 6) return; for (const d of [1, -1]) for (let i = d > 0 ? 1 : n - 2; i > 0 && i < n - 1; i += d) if (!nx[i] && !nz[i] && (nx[i - d] || nz[i - d])) { off[i] = off[i - d] * 0.8; nx[i] = nx[i - d]; nz[i] = nz[i - d]; if (Math.abs(off[i]) < 0.05) { nx[i] = nz[i] = 0; } }
    for (let i = 0; i < n; i++) { T[i * 2] += nx[i] * off[i]; T[i * 2 + 1] += nz[i] * off[i]; }
  }
  // A bridge only displaces a parallel road by the clearance it lacks.
  // Spread the correction in metres along the surveyed centreline. Dense
  // arc samples must not turn a bridge approach into a sideways step.
  aside(T, k) {
    const L=this.land, n=T.length/2;
    this.onDeck(T);
    const long=L.route.bridges.filter(b=>b.len>90 && b.type!=='doubledeck');
    if (!long.length || n<3) return;
    const mid=L.route.double ? 2.65 : 0, clearance=mid+HALF[k]+7.5;
    const dist=new Float64Array(n), push=[];
    for (let i=1;i<n;i++) dist[i]=dist[i-1]+Math.hypot(T[2*i]-T[2*i-2],T[2*i+1]-T[2*i-1]);
    for (let i=1;i<n-1;i++) {
      const q=L.near(T[i*2],T[i*2+1]);
      if (!q || Math.abs(q.d-mid)>=clearance || !long.some(b=>Math.abs(b.s-q.s)<b.len/2+12)) continue;
      const h=L.path.at(q.s,{}).h, tx=T[2*i+2]-T[2*i-2], tz=T[2*i+3]-T[2*i-1];
      if (Math.abs(tx*Math.cos(h)+tz*Math.sin(h))<.93*Math.hypot(tx,tz)) continue;
      const off=q.d-mid, amount=(off<0 ? -clearance : clearance)-off;
      push.push({i,amount,h});
    }
    if (!push.length) return;
    const shifts=new Float32Array(n), angles=new Float32Array(n);
    for (const {i,amount,h} of push) {
      const run=Math.max(32,Math.abs(amount)*9);
      for (const dir of [-1,1]) for (let j=i;j>0 && j<n-1;j+=dir) {
        const along=Math.abs(dist[j]-dist[i]);
        if (along>=run) break;
        const weight=1-smooth(0,run,along);
        const shift=amount*weight*smooth(0,run,Math.min(dist[j],dist[n-1]-dist[j]));
        if (Math.abs(shift)>Math.abs(shifts[j])) { shifts[j]=shift; angles[j]=h; }
      }
    }
    for (let i=1;i<n-1;i++) if (shifts[i]) {
      T[2*i]-=Math.sin(angles[i])*shifts[i];
      T[2*i+1]+=Math.cos(angles[i])*shifts[i];
    }
  }
  make(P, k, id) {
    const T = Roads.trace(P, k, k < 3 ? 9 : 10); if (k < 4) this.aside(T, k); // Deck alignment may collapse consecutive map samples.
    let count=0;
    for (let i=0;i<T.length;i+=2) {
      if (count && Math.hypot(T[i]-T[count-2],T[i+1]-T[count-1])<.25) continue;
      T[count++]=T[i]; T[count++]=T[i+1];
    }
    const n=count/2; if (n < 2) return null; const R = { id, k, n, X: new Float32Array(n), Z: new Float32Array(n), Y: new Float32Array(n), G: new Float32Array(n), W: new Float32Array(n).fill(HALF[k]), NX: new Float32Array(n), NZ: new Float32Array(n), F: new Uint8Array(n), cum: new Float32Array(n), one: 0, gates: [], piers: [], ready: false };
    for (let i = 0; i < n; i++) { R.X[i] = T[i * 2]; R.Z[i] = T[i * 2 + 1]; if (i) R.cum[i] = R.cum[i - 1] + Math.hypot(R.X[i] - R.X[i - 1], R.Z[i] - R.Z[i - 1]); }
    for (let i = 0; i < n; i++) { // the cross-section halves the angle of the bend, so the edges run parallel
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dir = (p, q) => { const x = R.X[q] - R.X[p], z = R.Z[q] - R.Z[p], l = Math.hypot(x, z) || 1; return [x / l, z / l]; }, u = i ? dir(a, i) : dir(i, b), v = i < n - 1 ? dir(i, b) : u; let x = u[0] + v[0], z = u[1] + v[1]; if (Math.hypot(x,z)<.001) { x=u[0]; z=u[1]; } const l = Math.hypot(x, z); x /= l; z /= l; const s = Math.min(1.35, 1 / Math.max(0.5, x * u[0] + z * u[1])); R.NX[i] = -z * s; R.NZ[i] = x * s;
    }
    fitWidths(R);
    return R;
  }
  indexRibbon(rows) {
    const column=name=>rows.map(p=>p[name]);
    this.enter({n:rows.length, X:column('x'), Z:column('z'), W:column('w'),
      NX:column('nx'), NZ:column('nz'), F:new Uint8Array(rows.length)});
  }
  enter(R, S) {
    for (let i = 0; i < R.n - 1; i += RUN) { const j = Math.min(R.n - 1, i + RUN); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let e = i; e <= j; e++) { x0 = Math.min(x0, R.X[e]); x1 = Math.max(x1, R.X[e]); z0 = Math.min(z0, R.Z[e]); z1 = Math.max(z1, R.Z[e]); }
      const E = [R, i, j], r = this.reach || REACH; for (let a = Math.floor((x0 - r) / CELL); a <= Math.floor((x1 + r) / CELL); a++) for (let b = Math.floor((z0 - r) / CELL); b <= Math.floor((z1 + r) / CELL); b++) { const k = key(a, b); let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(E); S?.roadKeys.add(k); } }
  }
  leave(S) { if (!S.roads) return; const mine = new Set(S.roads); for (const k of S.roadKeys) { const l = this.grid.get(k); if (!l) continue; const r = l.filter((E) => !mine.has(E[0])); if (r.length) this.grid.set(k, r); else this.grid.delete(k); } }
  around(x, z) { return this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); }
  // metres from (x, z) to the edge of the nearest road (negative: on it)
  hit(x, z, high = true) {
    const l = this.around(x, z); if (!l) return 1e9; let m = 1e9;
    for (const [R, a, b] of l) for (let i = a; i < b; i++) { if ((R.F[i] | R.F[i+1]) & GONE || !high && R.F[i] & (HIGH | DECK)) continue; const X = R.X, Z = R.Z, ux = X[i + 1] - X[i], uz = Z[i + 1] - Z[i], t = clamp(((x - X[i]) * ux + (z - Z[i]) * uz) / (ux * ux + uz * uz || 1), 0, 1), e = Math.hypot(x - X[i] - ux * t, z - Z[i] - uz * t) - lerp(R.W[i], R.W[i + 1], t); if (e < m) m = e; }
    return m;
  }
  // Signed clearance of the whole oriented footprint, including road ends.
  // Project each segment onto the two house axes and its own normal. A
  // positive separation on any axis rules out overlap. Expand by the full
  // mitred half-width, so even an oblique corner cannot cut into a lane.
  houseGap(x,z,length,width,angle) {
    const c=Math.cos(angle), s=Math.sin(angle), u=length/2, v=width/2;
    const rx=Math.max(0,Math.abs(c)*u+Math.abs(s)*v+12-REACH);
    const rz=Math.max(0,Math.abs(s)*u+Math.abs(c)*v+12-REACH);
    let gap=Infinity;
    for (let gx=Math.floor((x-rx)/CELL);gx<=Math.floor((x+rx)/CELL);gx++)
      for (let gz=Math.floor((z-rz)/CELL);gz<=Math.floor((z+rz)/CELL);gz++) {
        const group=this.grid.get(key(gx,gz));
        if (!group) continue;
        for (const [R,a,b] of group) {
          const {X,Z,W,NX,NZ,F}=R;
          for (let j=a;j<b;j++) {
            if ((F[j]|F[j+1])&GONE) continue;
            const px=X[j]-x, pz=Z[j]-z, qx=X[j+1]-x, qz=Z[j+1]-z;
            const ax=px*c+pz*s, bx=qx*c+qz*s;
            const dx=Math.max(Math.min(ax,bx),-Math.max(ax,bx))-u;
            if (dx>12) continue;
            const az=pz*c-px*s, bz=qz*c-qx*s;
            const dz=Math.max(Math.min(az,bz),-Math.max(az,bz))-v;
            if (dz>12) continue;
            const tx=bx-ax,tz=bz-az;
            const across=(Math.abs(ax*tz-az*tx)-u*Math.abs(tz)-v*Math.abs(tx))/(Math.hypot(tx,tz)||1);
            const w=Math.max(W[j]*Math.hypot(NX[j],NZ[j]),W[j+1]*Math.hypot(NX[j+1],NZ[j+1]));
            gap=Math.min(gap,Math.max(dx,dz,across)-w);
          }
        }
      }
    return gap;
  }
  // level of a finished road under a point, or null
  level(x, z, not, m = 0.2, flat = false) {
    const l = this.around(x, z); let y = null; if (l) for (const [R, a, b] of l) if (R.ready && R !== not) for (let i = a; i < b; i++) { if ((R.F[i] | R.F[i+1]) & GONE || flat && R.F[i] & HIGH) continue; const X = R.X, Z = R.Z, ux = X[i + 1] - X[i], uz = Z[i + 1] - Z[i], t = clamp(((x - X[i]) * ux + (z - Z[i]) * uz) / (ux * ux + uz * uz || 1), 0, 1), e = Math.hypot(x - X[i] - ux * t, z - Z[i] - uz * t) - lerp(R.W[i], R.W[i + 1], t); if (e < m) { m = e; y = lerp(R.Y[i], R.Y[i + 1], t); } }
    this.o.e = m; return y;
  }
  // The land at (x, z) once the roads are built. c: how far apart the points of the land's mesh are. Every point whose triangles can touch a
  // road stays under it, also where it runs over a bridge; uphill a cutting, downhill a bank. k: how much roads may change here (nothing on the railway's own ground)
  // soft: on a hillside the bank and the cutting run out into the slope, so no step is left where the road's reach ends
  apply(h, x, z, c, k = 1, soft = false) {
    const l = this.around(x, z); if (!l || k <= 0) return h; const C = Math.min(c * 1.25, 22), max = c > 40 ? 3 : 5, steep = !soft && this.land.hilly && this.land.square, far = (this.reach || REACH) - 6; /* reach: how far its banks go, more in a hill town */ let low = 1e9, up = 1e9, fill = -1e9, near = 1e9;
    for (const [R, a, b] of l) { if (!R.ready || R.k >= max) continue; for (let i = a; i < b; i++) { if ((R.F[i] | R.F[i + 1]) & GONE) continue; const air = (R.F[i] | R.F[i + 1]) & (HIGH | DECK), X = R.X, Z = R.Z, ux = X[i + 1] - X[i], uz = Z[i + 1] - Z[i], t = clamp(((x - X[i]) * ux + (z - Z[i]) * uz) / (ux * ux + uz * uz || 1), 0, 1), e = Math.hypot(x - X[i] - ux * t, z - Z[i] - uz * t) - lerp(R.W[i], R.W[i + 1], t); if (e > far) continue; if (e < near) near = e; const y = lerp(R.Y[i], R.Y[i + 1], t) - 0.16; if (air) { if (e < C) low = Math.min(low, y); continue; } if (e < C) low = Math.min(low, y); else up = Math.min(up, y + (e - C) * 0.85); const b = Math.max(0, e - (this.land.hilly ? c * 0.4 : C)); fill = Math.max(fill, y - b * 0.6 - (steep ? Math.max(0, b - 4) * 0.75 : 0)); } }
    let o = Math.min(Math.max(h, fill), low, up); if (soft && near < 1e8) o = lerp(o, h, smooth(C, far, near)); else if (steep && near < 1e8) o = lerp(o, h, smooth(Math.max(C, far - 24), far, near)); /* on a steep hillside the bank may not have met the slope there: it stood as a cliff of up to 26 m */ return k < 1 ? lerp(h, o, k) : o;
  }
  // distance to the nearest railway track, far away where the line is in a tunnel
  rail(x, z) { const L = this.land, q = L.near(x, z); if (!q || Math.abs(q.d) > 170) return 1e9; const { s, d } = q; if (L.route.tunnels.some((t) => s > t.s0 + 9 && s < t.s1 - 9)) return 1e9; return Math.min(L.net.nearTrack(s, d), Math.abs(d)); }

  *build(D, S) {
    const L = this.land, [ox, oz] = D.o, P = L.path; S.roads = []; S.roadKeys = new Set(); let n = 0;
    const X = D.cross.map(([s, k, how, x, z]) => ({ s, k, how, x: x + ox, z: z + oz, top: P.at(s, {}).y, lc: how === 0 ? L.layout.crossings.find((c) => Math.abs(c.s - s) < 14) : null }));
    for (const c of X) { // above a tunnel a road just follows the hill; right before its mouth it spans the cutting; below the line only where the railway has a bridge
      if ((c.how === 2 || c.how === 0 && !c.lc) && L.route.bridges.some((b) => Math.abs(b.s - c.s) < b.len / 2 + 3)) c.how = 1; // seven roads were drawn over the line there (the map's bridge mark belongs to a ditch beside it); the satellite picture shows all of them below
      if (c.how === 1 && L.drowned(c.x, c.z) && L.waterTop > c.top - UNDER) c.how = -1; // the opening is full of water: the road ends at its last junction
      if (c.how === 0 && !c.lc && c.k < 3 && !L.layout.stations.some((st) => c.s > st.s0 - 40 && c.s < st.s1 + 40)) c.how = 2; // a main road does not stop at the line: without gates it goes over it
      const T = L.route.tunnels; if (T.some((t) => c.s > t.s0 + 8 && c.s < t.s1 - 8)) c.how = -1; else if (T.some((t) => c.s > t.s0 - 48 && c.s < t.s1 + 48)) c.how = 2; else if (c.how === 1 && !L.route.bridges.some((b) => Math.abs(b.s - c.s) < b.len / 2 + 3)) c.how = -1;
    }
    const big = [], all = [];
    if (D.net) for (const [q, r] of D.roads.entries()) (r[0] < 3 ? big : all).push([r[0], r.slice(1).map((v, i) => v + (i % 2 ? oz : ox)), q]); // chosen, joined and smoothed on the whole map by scripts/real/roads.py
    else {
    // small roads are only drawn near the line: leave the others out. Main roads are joined into through routes
    const probe = []; for (let s = D.k * 12000 - 600; s < D.k * 12000 + 12600; s += 150) if (s >= 0 && s < P.length) { const w = P.world(s, 0, 0); probe.push(w.x, w.z); }
    const far = (p) => { for (let i = 0; i < probe.length; i += 2) if ((probe[i] - p[0]) ** 2 + (probe[i + 1] - p[1]) ** 2 < 1.21e6) return false; return true; };
    const main = []; for (const r of D.roads) { if (++n % 80 === 0) yield; const p = r.slice(1).map((v, i) => v + (i % 2 ? oz : ox)); if (r[0] > 2) { if (!far(p)) all.push([r[0], p]); } else main.push({ k: r[0], p, used: false }); }
    const ends = new Map(), at = (x, z) => x + ',' + z; for (const m of main) for (const e of [0, 1]) { const q = e ? at(m.p.at(-2), m.p.at(-1)) : at(m.p[0], m.p[1]); (ends.get(q) || ends.set(q, []).get(q)).push([m, e]); }
    const flip = (p) => { const o = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };
    for (const m of main) { if (m.used) continue; if (++n % 8 === 0) yield; m.used = true; let line = m.p; for (let side = 0; side < 2; side++) { for (let g = 0; g < 60; g++) { const e = line.length, tx = line[e - 2] - line[e - 4], tz = line[e - 1] - line[e - 3], tl = Math.hypot(tx, tz) || 1; let best = null, bc = 0.7; for (const [o, w] of ends.get(at(line[e - 2], line[e - 1])) || []) { if (o.used || o.k !== m.k) continue; const q = w ? flip(o.p) : o.p, ux = q[2] - q[0], uz = q[3] - q[1], c = (ux * tx + uz * tz) / ((Math.hypot(ux, uz) || 1) * tl); if (c > bc) { bc = c; best = [o, q]; } } if (!best) break; best[0].used = true; line = line.concat(best[1].slice(2)); } line = flip(line); } big.push([m.k, line]); }
    yield; this.mend(big, all); yield;
    }
    big.sort((a, b) => a[0] - b[0]); all.sort((a, b) => a[0] - b[0]); let id = 0, seen = 0; for (const [k, p, src] of [...big, ...all]) { const R = this.make(p, k, id++); if (R) R.src = src; if ((seen += p.length) > 160) { seen = 0; yield; } if (R) { S.roads.push(R); this.enter(R, S); } }
    // two roads side by side share the room between them; of a pair each carries one direction
    if (!D.net) for (const R of S.roads) { if (R.k > 2) break; let left = 0, right = 0; for (let i = 0; i < R.n; i++) { if (++n % 60 === 0) yield; const x = R.X[i], z = R.Z[i], nx = R.NX[i], nz = R.NZ[i]; let gap = 1e9, side = 0; for (const [O, a, b] of this.around(x, z) || []) { if (O === R || O.k > 2) continue; for (let j = a; j < b; j++) { const ux = O.X[j + 1] - O.X[j], uz = O.Z[j + 1] - O.Z[j], l = Math.hypot(ux, uz) || 1; if (Math.abs(ux * nz - uz * nx) / l < 0.95) continue; const t = ((x - O.X[j]) * ux + (z - O.Z[j]) * uz) / (l * l); if (t < -0.05 || t > 1.05) continue; const dx = O.X[j] + ux * t - x, dz = O.Z[j] + uz * t - z, e = Math.hypot(dx, dz); if (e < gap) { gap = e; side = dx * nx + dz * nz; } } } if (gap < 24) { side > 0 ? right++ : left++; } if (gap < 2 * R.W[i] + 0.8) R.W[i] = clamp(gap / 2 - 0.35, 1.9, R.W[i]); }
      if (Math.max(left, right) > R.n * 0.55) R.one = right > left ? 1 : -1; const W = R.W; for (let q = 1; q < R.n; q++) W[q] = Math.min(W[q], W[q - 1] + (R.cum[q] - R.cum[q - 1]) * 0.05); for (let q = R.n - 2; q >= 0; q--) W[q] = Math.min(W[q], W[q + 1] + (R.cum[q + 1] - R.cum[q]) * 0.05); }
    for (const R of S.roads) { yield* this.profile(R, X, !!D.net); R.ready = true; yield; this.share(R, S); }
    if (D.net) for (const R of S.roads) { this.mouths(R); yield; }
    for (const R of S.roads) if (R.k < 3 && R.cum[R.n - 1] > 160) S.lanes.push({ kind: 'real', id: 'm' + D.k + '.' + R.id, k: R.k, road: R, gates: R.gates, one: R.one, a: 0, b: R.cum[R.n - 1], d: 0, x: 0 });
  }
  // The map leaves out a piece of a main road here and there: an end that meets nothing runs on to the next road ahead of it
  mend(big, all) {
    const H = new Map(), Q = 24, cell = (x, z) => Math.floor(x / Q) * 100003 + Math.floor(z / Q), lines = [...big, ...all]; lines.forEach(([k, p], n) => { for (let i = 0; i < p.length; i += 2) { const h = cell(p[i], p[i + 1]); let l = H.get(h); if (!l) H.set(h, (l = [])); l.push(p[i], p[i + 1], n, i === 0 || i === p.length - 2 ? 0.5 : 1); } });
    big.forEach((m, n) => { if (m[0] > 2) return; for (let side = 0; side < 2; side++) { const p = m[1], e = p.length, x = p[e - 2], z = p[e - 1], tx = x - p[e - 4], tz = z - p[e - 3], tl = Math.hypot(tx, tz) || 1; let best = null, bd = 12, loose = true;
      for (let a = -4; a <= 4 && loose; a++) for (let b = -4; b <= 4 && loose; b++) { const l = H.get(cell(x + a * Q, z + b * Q)); if (l) for (let i = 0; i < l.length; i += 4) { if (l[i + 2] === n) continue; const dx = l[i] - x, dz = l[i + 1] - z, d = Math.hypot(dx, dz); if (d < 1.5) { loose = false; break; } if (d <= 14 && d * l[i + 3] < bd && (dx * tx + dz * tz) / (d * tl) > 0.94) { bd = d * l[i + 3]; best = [l[i], l[i + 1]]; } } }
      if (loose && best) m[1] = p.concat(best); const o = []; for (let i = m[1].length - 2; i >= 0; i -= 2) o.push(m[1][i], m[1][i + 1]); m[1] = o; } });
  }
  // does another road, finished or not, touch this point of a road?
  meets(R, i, m = 1.5) { const x = R.X[i], z = R.Z[i], l = this.around(x, z); if (l) for (const [O, a, b] of l) if (O !== R) for (let j = a; j < b; j++) { if ((O.F[j] | O.F[j+1]) & GONE) continue; const ux = O.X[j + 1] - O.X[j], uz = O.Z[j + 1] - O.Z[j], t = clamp(((x - O.X[j]) * ux + (z - O.Z[j]) * uz) / (ux * ux + uz * uz || 1), 0, 1); if (Math.hypot(x - O.X[j] - ux * t, z - O.Z[j] - uz * t) < lerp(O.W[j], O.W[j + 1], t) + m) return true; } return false; }
  // does the edge of the road, here on the side sd, lie on another road at the same height? No parapet stands across a junction
  mouth(R, i, sd, t0 = 0) { const at = (j) => { const u = sd * (R.W[j] + WALL / 2); return [R.X[j] + R.NX[j] * u, R.Z[j] + R.NZ[j] * u, R.Y[j]]; }, p = at(i), q = t0 ? at(i - 1) : p, x = lerp(p[0], q[0], t0), z = lerp(p[1], q[1], t0), y = lerp(p[2], q[2], t0); if (this.past(R, i, x, z) < 0) return true; const l = this.around(x, z); if (l) for (const [O, a, b] of l) if (O !== R) for (let j = a; j < b; j++) { if ((O.F[j] | O.F[j + 1]) & GONE) continue; const ux = O.X[j + 1] - O.X[j], uz = O.Z[j + 1] - O.Z[j], t = clamp(((x - O.X[j]) * ux + (z - O.Z[j]) * uz) / (ux * ux + uz * uz || 1), 0, 1); if (Math.abs(lerp(O.Y[j], O.Y[j + 1], t) - y) < 1.5 && Math.hypot(x - O.X[j] - ux * t, z - O.Z[j] - uz * t) < lerp(O.W[j], O.W[j + 1], t) + 0.3) return true; } return false; }
  // the end of a side road slips under the road it joins, also where that one climbs to a gate
  sunk(R, i, x, z, y) { if (Math.min(R.cum[i], R.cum[R.n - 1] - R.cum[i]) > 26) return y; for (const [O, a, b] of this.around(x, z) || []) if (O !== R && O.k <= R.k) for (let j = a; j < b; j++) { if ((O.F[j] | O.F[j + 1]) & GONE) continue; const ux = O.X[j + 1] - O.X[j], uz = O.Z[j + 1] - O.Z[j], t = clamp(((x - O.X[j]) * ux + (z - O.Z[j]) * uz) / (ux * ux + uz * uz || 1), 0, 1), h = lerp(O.Y[j], O.Y[j + 1], t) - O.k * 0.02 - 0.09; if (Math.abs(h - y) < 1.5 && Math.hypot(x - O.X[j] - ux * t, z - O.Z[j] - uz * t) < lerp(O.W[j], O.W[j + 1], t) - 0.1) y = Math.min(y, h); } return y; }
  capEnd(K, p, sd, dir) { const at = (u, h) => [p.x + p.nx * sd * (p.w + u), p.y + h, p.z + p.nz * sd * (p.w + u)]; facing(K, civil().conc, at(0, -0.3), at(WALL, -0.3), at(0.37, 0.86), at(0.19, 0.86), CONC, p.nz * dir, 0, -p.nx * dir); }
  share(R, S) { for (let i = 0; i < R.n - 1; i += 31) { const j = Math.min(R.n - 1, i + 31), m = (i + j) >> 1; this.land.cellAt(S, R.X[m], R.Z[m]).roads.push([R, i, j]); } for (const p of R.piers) this.land.cellAt(S, p.x, p.z).piers.push(p); }

  // where a side road meets a bigger one its edges swing out, as at any real junction
  // (the flatter they meet, the less: a flat one slips out from under the bigger road by itself)
  mouths(R) {
    const { n, cum, W } = R; R.ends = [];
    for (const e of [0, n - 1]) { if (R.F[e] & GONE) continue; const O = this.host(R, e); if (!O) continue; const d = e ? -1 : 1; let j = e; while (j + d >= 0 && j + d < n && Math.abs(cum[j] - cum[e]) < O.w + 9) j += d; const vx = R.X[j] - O.x, vz = R.Z[j] - O.z, a = vx * O.uz - vz * O.ux, side = a < 0 ? -1 : 1, open = Math.abs(a) / (Math.hypot(vx, vz) || 1); if (open < 0.05) continue; R.ends.push({ e, x: O.x, z: O.z, nx: O.uz * side, nz: -O.ux * side, to: O.w + 14, k: O.R.k });
      if (R.k > 3 || R.F[e]) continue; const wide = clamp((open - 0.5) / 0.35, 0, 1); for (let i = e; i >= 0 && i < n; i += d) { const u = Math.abs(cum[i] - cum[e]) - O.w; if (u > 9 || Math.abs(cum[i] - cum[e]) > cum[n - 1] / 2) break; const t = 1 - clamp(u, 0, 9) / 9; W[i] += Math.min(3.2, R.k > 2 ? 2 : 3) * t * t * wide; } }
  }
  // how far a point of a road that ends on another one lies before the middle of that road (below 0: beyond it, where nothing of it may show)
  past(R, i, x, z) { if (R.ends) for (const q of R.ends) if (Math.abs(R.cum[i] - R.cum[q.e]) < q.to) return (x - q.x) * q.nx + (z - q.z) * q.nz; return 1; }
  // the road an end lies on, when it passes there and does not end too
  host(R, i) { const x = R.X[i], z = R.Z[i], l = this.around(x, z); if (l) for (const [O, a, b] of l) if (O !== R) for (let j = a; j < b; j++) { if ((O.F[j] | O.F[j + 1]) & GONE) continue; const ux = O.X[j + 1] - O.X[j], uz = O.Z[j + 1] - O.Z[j], t = clamp(((x - O.X[j]) * ux + (z - O.Z[j]) * uz) / (ux * ux + uz * uz || 1), 0, 1), s = O.cum[j] + t * (O.cum[j + 1] - O.cum[j]); if (Math.hypot(x - O.X[j] - ux * t, z - O.Z[j] - uz * t) < 1.5 && s > 12 && s < O.cum[O.n - 1] - 12) { const m = Math.hypot(ux, uz) || 1; return { R: O, w: O.W[j], x: O.X[j] + ux * t, z: O.Z[j] + uz * t, ux: ux / m, uz: uz / m }; } } return null; }

  *profile(R, cross, net = false) {
    const L = this.land, { X, Z, Y, G, W, F, NX, NZ, cum, n, k } = R, lo = new Float32Array(n).fill(-1e9), hi = new Float32Array(n).fill(1e9), fix = new Float32Array(n).fill(NaN), up = new Uint8Array(n), T = L.route.tunnels; let c = 0;
    // the level of drawn water it runs through (ponds, canals): it lies half a metre above it, on a bank of its own
    const pool = new Float32Array(n).fill(-1e9); for (let i = 0; i < n; i++) { if (++c % 40 === 0) yield; for (const u of [0, -1, 1]) if (L.drowned(X[i] + NX[i] * W[i] * u, Z[i] + NZ[i] * W[i] * u)) pool[i] = Math.max(pool[i], L.waterTop); }
    // where it meets the railway: over it on a bridge, under it, or across the rails between gates
    for (const q of cross) { let bi = -1, bd = 17 * 17, up = 1; for (let i = 0; i < n; i++) { const d = (X[i] - q.x) ** 2 + (Z[i] - q.z) ** 2; if (d < bd) { bd = d; bi = i; } } if (bi < 0) continue; if (q.how >= 0) { const h = L.path.at(q.s, {}).h, side = (i) => (Z[i] - q.z) * Math.cos(h) - (X[i] - q.x) * Math.sin(h); let a = 1e9, b = -1e9; for (let i = 0; i < n; i++) if (Math.abs(cum[i] - cum[bi]) < 40) { a = Math.min(a, side(i)); b = Math.max(b, side(i)); } if (a > (L.route.double ? 9 : 4) || b < -4) continue; up = side(Math.min(n - 1, bi + 2)) > side(Math.max(0, bi - 2)) ? 1 : -1; } if (q.how === 1 && pool.some((y, i) => Math.abs(cum[i] - cum[bi]) < 24 && y > q.top - UNDER)) continue; /* the opening is full of water */ /* it only comes near the place where another road crosses */ if (q.lc) R.gates.push({ at: cum[bi], id: q.lc.id, up }); /* up: it runs from the left of the line to its right */
      for (let i = 0; i < n; i++) { const e = Math.abs(cum[i] - cum[bi]); if (q.how === 2) { if (e < 190) lo[i] = Math.max(lo[i], q.top + 9.35 - Math.max(0, e - 16) * 0.062); } else if (q.how === 1) { if (e < 90) hi[i] = Math.min(hi[i], q.top - UNDER + Math.max(0, e - 9) * 0.07); } else if (q.lc) { const r = e < 80 ? this.rail(X[i], Z[i]) : 1e9; if (e < 9 || r < 3.4) { fix[i] = q.top - 0.06; F[i] |= RAILS; } else if (e < 70) lo[i] = Math.max(lo[i], q.top - 0.15 - Math.min(e - 9, Math.max(0, r - 3.4) * 1.4) * 0.06); if (e < 26 || r < W[i] + 5) F[i] |= RAILS; } } } // a slanting road is longer between the gates
    const crossing = fix.map(y=>Number.isFinite(y) ? 1 : 0);
    // on the upper floor of the bridge: its level is given, and the ramps run up to it from both sides
    { const D = []; for (let i = 0; i < n; i++) { const q = k < 3 ? this.deckAt(X[i], Z[i]) : null; if (q && Math.abs(q.d - 2.65) < 3) { lo[i] = L.path.at(q.s, {}).y + DECK_ROAD; hi[i] = lo[i] + 0.05; up[i] = 1; D.push(i); } } if (D.length > 5) for (let i = 0; i < n; i++) { if (up[i]) continue; const j = i < D[0] ? D[0] : i > D.at(-1) ? D.at(-1) : -1; if (j < 0) continue; const e = Math.abs(cum[i] - cum[j]), y = lo[j] - e * 0.034; if (e < 420) lo[i] = Math.max(lo[i], y); } else for (const i of D) { up[i] = 0; lo[i] = -1e9; hi[i] = 1e9; } }
    // along a bridge of the railway, however it lies to it, a road keeps below the girders
    for (let i = 0; i < n; i++) { if (++c % 40 === 0) yield; if (lo[i] > -1e8 || fix[i] === fix[i]) continue; const q = L.near(X[i], Z[i]); if (!q || Math.abs(q.d - 2.6) > 15 + W[i]) continue; const b = L.route.bridges.find((b) =>  Math.abs(b.s - q.s) < b.len / 2 - W[i] * 0.5); if (b) { const y = L.path.at(q.s, {}).y - UNDER; if (hi[i] > 1e8 && pool[i] > y) continue; if (hi[i] > 1e8 && L.ground0(X[i], Z[i]) > y + 0.7) continue; hi[i] = Math.min(hi[i], y); } }
    const over = lo.slice(); for (let i = 0; i < n; i++) if (pool[i] > -1e8 && hi[i] > 1e8 && !(F[i] & RAILS)) lo[i] = Math.max(lo[i], pool[i] + 0.55);
    // over a tunnel it passes above the bore
    if (T.length) for (let i = 0; i < n; i++) { if (++c % 40 === 0) yield; const q = L.near(X[i], Z[i]); if (q && Math.abs(q.d - L.bore.c) < L.bore.R + 4 + W[i] && T.some((t) => q.s > t.s0 + 6 && q.s < t.s1 - 6)) lo[i] = Math.max(lo[i], L.path.at(q.s, {}).y + ROOF + 0.2); }
    const wet = new Uint8Array(n); for (let i = 0; i < n; i++) { if (++c % 10 === 0) yield; const x = X[i], z = Z[i]; let y = L.ground0(x, z); G[i] = y; if (pool[i] > -1e8) { wet[i] = 1; y = L.raw(x, z) + 2.6; } else { const u = W[i] + 1; y = (y * 2 + L.ground0(x + NX[i] * u, z + NZ[i] * u) + L.ground0(x - NX[i] * u, z - NZ[i] * u)) / 4; } Y[i] = y + 0.12; }
    const soften = (m) => { for (let p = 0; p < m; p++) { let a = Y[0]; for (let i = 1; i < n - 1; i++) { const b = Y[i]; Y[i] = (a + 2 * b + Y[i + 1]) / 4; a = b; } } };
    const raw = Y.slice(), cut = L.hilly ? 2.6 : 1.2; soften(k < 3 ? 14 : 5); for (let i = 0; i < n; i++) Y[i] = clamp(Y[i], raw[i] - cut, raw[i] + (wet[i] ? 9 : cut)); soften(2);
    for (let i = 0; i < n; i++) Y[i] = Math.min(Math.max(Y[i], lo[i]), hi[i]); soften(3); for (let i = 0; i < n; i++) if (lo[i] > -1e8 && Y[i] < lo[i] && lo[i] - raw[i] > 5) Y[i] = Math.max(Y[i], lo[i] - 0.25);
    // the bigger road rules the level where two of them meet; the smaller one runs up or down to it
    // roads close beside each other lie on one level, so that the land between them is even
    let near = 0; for (let i = 0; i < n; i++) { if (i % 24 === 23) yield; if (lo[i] > -1e8 || hi[i] < 1e8 || wet[i]) continue; const y = this.level(X[i], Z[i], R, 16 + W[i], true); if (y !== null && Math.abs(y - Y[i]) < 5) { Y[i] = lerp(Y[i], y, 0.92 * (1 - smooth(W[i] + 6, W[i] + 16, this.o.e))); near++; } } if (near) soften(2);
    yield; for (let i = 0; i < n; i++) { if (up[i]) { fix[i] = lo[i]; continue; } if (!Number.isNaN(fix[i])) continue; const end = i === 0 || i === n - 1, y = this.level(X[i], Z[i], R); if (y !== null && y > lo[i] - 0.5 && y < hi[i] + 0.5 && Math.abs(y - Y[i]) < (end ? 12 : 2.4)) fix[i] = y; if (i % 30 === 29) yield; }
    if (R.y0 !== undefined) fix[0] = R.y0; // it begins on the paving of a yard
    const S = k < 3 ? 60 : 38, next = new Int32Array(n).fill(-1); for (let i = n - 1, m = -1; i >= 0; i--) { if (!Number.isNaN(fix[i])) m = i; next[i] = m; }
    const base = Y.slice(); for (let i = 0, a = -1; i < n; i++) { if (!Number.isNaN(fix[i])) { Y[i] = fix[i]; a = i; continue; } const b = next[i], da = a < 0 ? 1e9 : cum[i] - cum[a], db = b < 0 ? 1e9 : cum[b] - cum[i], va = a < 0 ? 0 : fix[a] - base[a], vb = b < 0 ? 0 : fix[b] - base[b]; Y[i] = base[i] + (da + db < 2 * S ? lerp(va, vb, smooth(0, 1, da / (da + db))) : va * (1 - smooth(0, S, da)) + vb * (1 - smooth(0, S, db))); }
    if (L.net) { let b = 0; const min = new Float32Array(n).fill(-1e9); for (let i = 0; i < n; i++) { if (++c % 20 === 0) yield; if (F[i] & RAILS || hi[i] < 1e8) continue; const q = L.near(X[i], Z[i]); if (!q || Math.abs(q.d) > 15 + W[i] + 3) continue; const u = W[i] + 0.4, g = Math.max(L.ground0(X[i], Z[i]), L.ground0(X[i] + NX[i] * u, Z[i] + NZ[i] * u), L.ground0(X[i] - NX[i] * u, Z[i] - NZ[i] * u)) + 0.12; min[i] = g; if (Y[i] < g) { Y[i] = g; b++; } } if (b) { soften(2); for (let i = 0; i < n; i++) if (Y[i] < min[i]) Y[i] = min[i]; } } // beside the line a road lies on the railway's bank, not in it
    const grade = R.drive ? .14 : (L.hilly ? .105 : .075) + .014*k;
    for (let i=0;i<n;i++) {
      if (up[i] || crossing[i]) {
        lo[i]=hi[i]=fix[i];
      }
    }
    // A short feeder must not climb a viaduct just because its endpoint
    // falls underneath. Pin only joins reachable from the other constraints.
    for (const e of [0,n-1]) if (Number.isFinite(fix[e]) && lo[e]<-1e8 && hi[e]>1e8) {
      let reachable=true;
      for (let i=0;i<n;i++) {
        const reach=Math.abs(cum[i]-cum[e])*grade;
        if (fix[e]+reach<lo[i] || fix[e]-reach>hi[i]) { reachable=false; break; }
      }
      if (reachable) { lo[e]=fix[e]-.035; hi[e]=fix[e]+.035; }
    }
    levelProfile(Y,cum,grade,lo,hi);
    // which parts stand on walls or on pillars, and which are left out because the railway is there
    for (let i = 0; i < n; i++) { if (++c % 16 === 0) yield; const x = X[i], z = Z[i], lift = Y[i] - G[i]; if (F[i] & RAILS) continue; if (up[i]) { F[i] |= DECK | HIGH; continue; } const r = this.rail(x, z), under = hi[i] < 1e8 && Y[i] < hi[i] + 0.6; if (r < W[i] + 4.5 && !under && over[i] < -1e8 && wet[i]) { const q = L.near(x, z); if (Y[i] < L.path.at(q.s, {}).y + 8.5) { F[i] |= GONE; continue; } } /* neither over the rails nor under them */ if (lift > 1 && (over[i] > -1e8 || wet[i] || r < 30)) F[i] |= HIGH; if (wet[i] || F[i] & HIGH && (r < W[i] + 9 || lift > 5)) F[i] |= DECK | HIGH; else if (r < W[i] + 4.5 && !under) F[i] |= GONE;
      if (!(F[i] & HIGH) && over[i] < -1e8 && !R.drive) { const q = L.near(x, z); if (q && L.layout.stations.some((st) => q.s > st.s0 - 30 && q.s < st.s1 + 30 && q.d > stationLand(st)[0] - 2 && q.d < stationLand(st)[1] - 1)) F[i] |= GONE; } }
    // a raised piece that ends beside the track leads nowhere, nor does the stub from there to the last junction: both go
    for (let i = 0; i < n; i++) if (F[i] & GONE) for (const d of [-1, 1]) { let j = i + d; while (j >= 0 && j < n && F[j] & HIGH && !(F[j] & GONE) && over[j] < -1e8) { F[j] |= GONE; j += d; } if (j < 0 || j >= n || F[j] & (GONE | HIGH | RAILS)) continue; let e = j; while (e >= 0 && e < n && Math.abs(cum[e] - cum[j]) < 95 && !(F[e] & (GONE | HIGH | RAILS)) && !this.meets(R, e, -0.4)) e += d; if (e >= 0 && e < n && Math.abs(cum[e] - cum[j]) < 95 && !(F[e] & (GONE | HIGH | RAILS))) for (let a = j; a !== e; a += d) F[a] |= GONE; if (d > 0) i = Math.max(i, Math.min(e, n) - 1); }
    // an end that meets nothing narrows down to a footpath
    if (!net) for (const d of [1, -1]) for (let i = d > 0 ? 0 : n - 1; i >= 0 && i < n; i += d) { if (F[i] & (GONE | HIGH | RAILS)) continue; const b = i - d; if (b >= 0 && b < n && !(F[b] & GONE)) continue; if (this.meets(R, i)) continue; for (let j = i; j >= 0 && j < n && !(F[j] & (GONE | HIGH | RAILS)); j += d) { const e = Math.abs(cum[j] - cum[i]); if (e > 26) break; W[j] = Math.min(W[j], lerp(0.45, W[j], smooth(0, 26, e))); } }
    // Keep the fitted profile through cut ends. The shoulder runs down
    // to the terrain here instead of bending the final few metres of road.
    for (let i = 1; i < n - 1; i++) if (!(F[i] & (DECK | GONE)) && F[i - 1] & DECK) for (let j = i + 1; j < n && cum[j] - cum[i - 1] < 48; j++) if (F[j] & DECK) { for (let e = i; e < j; e++) F[e] |= DECK | HIGH; break; }
    for (let i = 0; i < n; i++) if (F[i] & HIGH) { let e = i, top = 0, deck = 0; for (; e < n && F[e] & HIGH; e++) { top = Math.max(top, Y[e] - G[e]); deck |= F[e] & (DECK | GONE); } if (!deck && top < 1.9) for (let q = i; q < e; q++) F[q] &= ~HIGH; i = e; } // a low rise towards a gate is a bank of earth, not a ramp between walls
    // pillars: some 19 m apart, never within 3.4 m of a track, on another road, or in a platform
    for (let i = 0; i < n; i++) { if (!(F[i] & DECK)) continue; let j = i; while (j + 1 < n && F[j + 1] & DECK) j++; const a = cum[i], b = cum[j], m = Math.round((b - a) / 19); for (let e = 1; e < m; e++) { yield; for (const sh of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10]) { const p = this.pose(R, a + (b - a) * e / m + sh, {}), g = L.ground0(p.x, p.z), h = p.y - DEEP - g; if (h < 1.6) break; const w = p.w * 0.62; let ok = true; for (const u of [-1, -0.5, 0, 0.5, 1]) { const x = p.x + p.nx * w * u, z = p.z + p.nz * w * u; if (this.rail(x, z) < 5.6 || this.clash(x, z, R)) { ok = false; break; } } if (!ok) continue; R.piers.push({ x: p.x, z: p.z, y: p.y - DEEP, g: g - 1.2, nx: p.nx, nz: p.nz, w }); break; } } i = j; }
  }
  clash(x, z, not) { const l = this.around(x, z); if (l) for (const [R, a, b] of l) if (R !== not) for (let i = a; i < b; i++) { if ((R.F[i] | R.F[i+1]) & (GONE | HIGH)) continue; const ux = R.X[i + 1] - R.X[i], uz = R.Z[i + 1] - R.Z[i], t = clamp(((x - R.X[i]) * ux + (z - R.Z[i]) * uz) / (ux * ux + uz * uz || 1), 0, 1); if (Math.hypot(x - R.X[i] - ux * t, z - R.Z[i] - uz * t) < R.W[i] + 1.1) return true; } return false; }

  // the road surface at distance s along a road: place, level, direction, slope, half width
  pose(R, s, o) {
    const C = R.cum; let a = 0, b = R.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (C[m] <= s) a = m; else b = m; } const l = C[b] - C[a] || 1, t = clamp((s - C[a]) / l, 0, 1); let nx = lerp(R.NX[a], R.NX[b], t), nz = lerp(R.NZ[a], R.NZ[b], t); const m = Math.hypot(nx, nz) || 1; nx /= m; nz /= m;
    o.x = lerp(R.X[a], R.X[b], t); o.z = lerp(R.Z[a], R.Z[b], t); o.y = lerp(R.Y[a], R.Y[b], t) - R.k * 0.02; o.nx = nx; o.nz = nz; o.tx = nz; o.tz = -nx; o.w = lerp(R.W[a], R.W[b], t); o.grade = Math.atan2(R.Y[b] - R.Y[a], l); o.gone = !!((R.F[a] | R.F[b]) & GONE); return o;
  }

  *mesh(cell, major) {
    const g = new THREE.Group(), M = Roads.mats(), K = new Kit(), by = new Map(), of = (m) => by.get(m) || by.set(m, { pos: [], nor: [], uv: [], idx: [] }).get(m), L = this.land; let c = 0;
    const quad = (B, a, b, d, e, nx, ny, nz) => { const o = B.pos.length / 3; for (const p of [a, b, d, e]) { B.pos.push(p[0], p[1], p[2]); B.nor.push(nx, ny, nz); B.uv.push(0, 0); } B.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (const [R, i0, i1] of cell.roads) { if ((R.k < 3) !== major) continue; const B = of(M.top[R.k]), E = of(M.side), dy = -R.k * 0.02, { X, Z, Y, W, F, NX, NZ, G, cum } = R; let prev = -1, pe = -1;
      const foot = (i, sd) => { const u = sd * (W[i] + WALL); return Math.min(G[i], L.ground0(X[i] + NX[i] * u, Z[i] + NZ[i] * u)) - 0.9; }, P = (i, u, y) => [X[i] + NX[i] * u, y, Z[i] + NZ[i] * u];
      for (let i = i0; i <= i1; i++) {
        if (++c % 12 === 0) yield; if (F[i] & GONE) { prev = pe = -1; continue; } const y = Y[i] + dy, o = B.pos.length / 3, w = W[i], v = cum[i] / 8; for (const u of [-w, w]) { let x = X[i] + NX[i] * u, z = Z[i] + NZ[i] * u; const cut = this.past(R, i, x, z); if (cut < 0) for (const q of R.ends) if (Math.abs(cum[i] - cum[q.e]) < q.to) { x -= q.nx * cut; z -= q.nz * cut; break; } /* not out on the far side of the road it joins */ B.pos.push(x, this.sunk(R, i, x, z, y), z); const a=Math.max(0,i-1),b=Math.min(R.n-1,i+1);
          const slope=(Y[b]-Y[a])/(cum[b]-cum[a]||1), ny=1/Math.hypot(1,slope);
          const tilt=slope*ny/(Math.hypot(NX[i],NZ[i])||1);
          B.nor.push(-NZ[i]*tilt,ny,NX[i]*tilt); B.uv.push(u < 0 ? 0 : 1, v); }
        const high = F[i] & HIGH; if (prev >= 0) B.idx.push(prev, prev + 1, o, prev + 1, o + 1, o);
        if (!(F[i] & RAILS && !high && this.rail(X[i], Z[i]) < 5.5)) { const e = E.pos.length / 3; for (const sd of [-1, 1]) { const u = sd * w, h = high ? 0.6 : clamp(y - L.channel(L.surface(X[i] + NX[i] * (u + sd), Z[i] + NZ[i] * (u + sd)), X[i] + NX[i] * (u + sd), Z[i] + NZ[i] * (u + sd), 12) + 0.35, 0.6, 7), out = [u + sd * (0.75 + (h - 0.6) * 0.9), -h], rim = [u, 0]; for (const [v, d] of sd < 0 ? [out, rim] : [rim, out]) { E.pos.push(X[i] + NX[i] * v, y + d, Z[i] + NZ[i] * v); E.nor.push(NX[i] * sd * 0.45, 0.9, NZ[i] * sd * 0.45); E.uv.push(d===-h ? .18+Math.min(.8,h/4) : .18, cum[i]/4); } } if (pe >= 0 && !(high && F[i - 1] & HIGH)) for (const sd of [0, 1]) { const S = sd * 2, U = sd ? 1 : -1; const m1 = this.mouth(R, i, U), m0 = this.mouth(R, i - 1, U); if (m1 && m0) continue; /* no edge across a junction */ if (m1 !== m0) { /* it ends where the other road begins */ let a = 0, b = 1; for (let q = 0; q < 5; q++) { const t = (a + b) / 2; if (this.mouth(R, i, U, t) === m1) a = t; else b = t; } const o = E.pos.length / 3; for (const v of [0, 1]) { for (const [A, n] of [[E.pos, 3], [E.nor, 3], [E.uv, 2]]) for (let q = 0; q < n; q++) A.push(lerp(A[(e + S + v) * n + q], A[(pe + S + v) * n + q], (a + b) / 2)); } const [f, g] = m1 ? [pe + S, o] : [o, e + S]; E.idx.push(f, f + 1, g, f + 1, g + 1, g); continue; } E.idx.push(pe + S, pe + S + 1, e + S, pe + S + 1, e + S + 1, e + S); } pe = e; } else pe = -1;
        if (prev >= 0 && (high || F[i - 1] & HIGH)) { // parapets, and under them the wall of the ramp or the side of the bridge
          const j = i - 1, deck = !!(F[i] & DECK && F[j] & DECK), end = (k) => ({ x: X[k], y: Y[k] + dy, z: Z[k], nx: NX[k], nz: NZ[k], w: W[k], s: cum[k], gl: foot(k, -1), gr: foot(k, 1) }), over = deck && this.rail((X[i] + X[j]) / 2, (Z[i] + Z[j]) / 2) < 7, stripe = deck && !over && (i > 1 && !(F[i - 2] & DECK) || i < R.n - 1 && !(F[i + 1] & DECK));
          const sides = [-1, 1].filter((sd) => !this.mouth(R, j, sd) && !this.mouth(R, i, sd)); for (const sd of sides) for (const [a, b] of [[j, i], [i, j]]) { const o = a + a - b; if (o < 0 || o >= R.n || F[o] & GONE || this.mouth(R, o, sd)) this.capEnd(K, end(a), sd, a < b ? -1 : 1); }
          if (sides.length || deck) roadSeg(K, end(j), end(i), { deck, sides, steel: over ? PAINTS[['oxide', 'silver', 'blue', 'green'][(R.id * 7 | 0) & 3]] || PAINTS.silver : null, stripe, depth: DEEP });
        }
        // the face of the abutment where the wall gives way to the bridge, and the ends of the parapets
        if (high) for (const j of [i - 1, i + 1]) { if (j < 0 || j >= R.n) continue; const dir = j > i ? 1 : -1, tx = NZ[i] * dir, tz = -NX[i] * dir; if (F[i] & DECK && !(F[j] & DECK) && !(F[j] & GONE)) facing(K, civil().conc, P(i, -w - WALL, Math.min(foot(i, -1), foot(i, 1))), P(i, w + WALL, Math.min(foot(i, -1), foot(i, 1))), P(i, w + WALL, y - 0.06), P(i, -w - WALL, y - 0.06), mul(CONC, 0.8), -tx, 0, -tz); }
        if (!high && (i === 0 || i === R.n - 1 || F[i - 1] & GONE || F[i + 1] & GONE) && !(F[i] & RAILS) && !(R.ends && R.ends.some((q) => q.e === i && q.k <= R.k))) { // a round end closes the corner where roads meet
          const J = R.k < 3 ? of(M.joint) : B, q = J.pos.length / 3, yj = y - 0.04; const low = (x, z) => this.sunk(R, i, x, z, yj); J.pos.push(X[i], low(X[i], Z[i]), Z[i]); J.nor.push(0, 1, 0); J.uv.push(0.27, v); for (let e = 0; e <= 12; e++) { const a = e / 12 * Math.PI * 2; J.pos.push(X[i] + Math.cos(a) * w, low(X[i] + Math.cos(a) * w, Z[i] + Math.sin(a) * w), Z[i] + Math.sin(a) * w); J.nor.push(0, 1, 0); J.uv.push(0.27 + 0.13 * Math.cos(a), v + Math.sin(a) * w / 8); if (e) J.idx.push(q, q + e + 1, q + e); } // it lies below the roads it joins, and shows plain asphalt
        }
        prev = o;
      }
    }
    if (major) for (const p of cell.piers) { yield; roadPier(K, p.x, p.z, p.y, p.g + 1.2, p.nx, p.nz, p.w / 0.62, { bands: this.rail(p.x, p.z) > 12 }); }
    K.build(g);
    for (const [m, b] of by) if (b.idx.length) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); q.setIndex(b.idx); const o = new THREE.Mesh(q, m); o.receiveShadow = true; g.add(o); }
    return g;
  }
  static mats() {
    if (Roads.M) return Roads.M; const {road:R,lane,gravel} = featureMats(), off = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -k; return m; }, top = [0, 1, 2].map((k) => off(R.clone(), 9 - k * 2)); // the bigger road lies on top where they cross, near and far
    return (Roads.M = { top: [...top, off(lane.clone(), 3.5), off(gravel.clone(), 2.5)], joint: off(lane.clone(), 2), side: off(gravel.clone(), 1.5) });
  }
}
