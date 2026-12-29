import { biharRail } from '../data/real/biharRail.js';
import { stationRail } from '../data/real/stationRail.js';
import { gridPoint } from './corridor.js';

// One projection for the map, the 3D yards and the building exclusion test.
export function* mappedWays(id, st) {
  const [x,z] = gridPoint(id,st.lat,st.lon);
  for (const [kind,way,...coords] of (stationRail[id]?.[st.id]?.ways || biharRail[st.id] || [])) {
    const points = [];
    for (let i=0; i<coords.length; i+=2)
      points.push([x+coords[i]/10,z+coords[i+1]/10]);
    yield {kind,way,points};
  }
}

const cell = (x,z) => Math.floor(x/32)*65536 + Math.floor(z/32);

// Build a small tile index for the extra sidings. Never move dispatch
// signals or add disconnected lines to the train routing graph.
export class YardRails {
  tiles = new Map();
  runs = new Map();

  constructor(route, path, layout, net) {
    for (const st of layout.stations) {
      const runs = [];
      for (const {kind,points} of mappedWays(route.real,st)) {
        if (kind !== 'yard') continue;
        let run = [];
        const finish = () => {
          if (run.length > 1 && run.at(-1).u-run[0].u >= 32) {
            runs.push(run);
            for (const p of run) {
              const k = cell(p.x,p.z);
              if (!this.tiles.has(k)) this.tiles.set(k,[]);
              this.tiles.get(k).push(p);
            }
          }
          run = [];
        };
        const origin = path.at(st.s,{});
        const co = Math.cos(origin.h), si = Math.sin(origin.h);
        let u = 0;
        for (let i=1; i<points.length; i++) {
          const [x0,z0] = points[i-1], [x1,z1] = points[i];
          const length = Math.hypot(x1-x0,z1-z0), n = Math.ceil(length/3);
          if (!n) continue;
          for (let j=i===1?0:1; j<=n; j++) {
            const x = x0+(x1-x0)*j/n, z = z0+(z1-z0)*j/n;
            const ds = (x-origin.x)*co+(z-origin.z)*si;
            if (Math.abs(ds)>845) { finish(); continue; }
            // Refine the tangent estimate on curved approaches.
            let s = st.s+ds;
            const p = path.at(s,{});
            s += (x-p.x)*Math.cos(p.h)+(z-p.z)*Math.sin(p.h);
            path.at(s,p);
            const d = (z-p.z)*Math.cos(p.h)-(x-p.x)*Math.sin(p.h);
            const onPlatform = s>st.s0-24 && s<st.s1+24;
            const left = st.side ? -12.5 : -41;
            const right = st.rightMax+(st.side ? 35 : 4);
            if (s<1 || s>=path.length-1 || Math.abs(d)>275 ||
                (onPlatform && d>left && d<right) || net.nearTrack(s,d)<4.8 ||
                route.bridges.some(b=>Math.abs(s-b.s)<b.len/2+7)) {
              finish();
            } else run.push({x,z,u:u+j*length/n,s,d});
          }
          u += length;
        }
        finish();
      }
      if (runs.length) this.runs.set(st.id,runs);
    }
  }

  close(x,z,r=4) {
    for (let a=Math.floor((x-r)/32);a<=Math.floor((x+r)/32);a++) {
      for (let b=Math.floor((z-r)/32);b<=Math.floor((z+r)/32);b++) {
        const points = this.tiles.get(a*65536+b);
        if (points && points.some(p=>(p.x-x)**2+(p.z-z)**2<r*r)) return true;
      }
    }
    return false;
  }
}
