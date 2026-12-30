import { roofsOf } from '../data/real/roofs.js';
import { mappedWays } from './railDetail.js';
import { stationRail } from '../data/real/stationRail.js';

// Art direction for the two offline lines. All distances below are design
// choices in the simulator, constrained by its platform and overhead grid.
// The route supplies the station position, platform count and entrance side.
const silver = '#a8b2bc', oxide = '#b45145', blue = '#527fc1';
const profiles = {
  TRS: { roof: silver, span: 78, split: true, bridges: [0.22] },
  GWH: { roof: silver, span: 110, bridges: [0.01] },
  MBI: { roof: silver, stripe: true, span: 84, bridges: [-0.15], pondSide: true },
  PDW: { roof: silver, bridge: blue, span: 85, split: true, bridges: [0.08] },
  UGNA: { roof: '#b9b8ad', span: 54, split: true, bridges: [] },
  SKI: { roof: '#c0c6c7', stripe: true, span: 154, bridges: [0.24] },
  DBG: { roof: '#aa927e', span: 191, bridges: [-0.28, 0.10] },
  LSI: { roof: '#ad9e91', span: 108, bridges: [-0.12] },
  HYT: { roof: '#b0a596', span: 64, split: true, bridges: [] },
  SPJ: { roof: '#a7a6ac', stripe: true, span: 229, bridges: [-0.29, -0.06, 0.23] },
  KRBP: { roof: '#99a5b4', span: 83, bridges: [0.10] },
  MFP: { roof: '#978f8c', span: 185, bridges: [-0.23, 0.02, 0.29] },
  BNR: { roof: blue, span: 92, split: true, bridges: [-0.09] },
  HJP: { roof: '#8493a3', stripe: true, span: 178, bridges: [-0.30, -0.10, 0.16] },
  SEE: { roof: '#8595a4', stripe: true, span: 198, bridges: [-0.22, 0.06] },
  PPTA: { roof: oxide, span: 171, bridges: [-0.29, 0.14] },
  PWS: { roof: oxide, span: 122, split: true, bridges: [0.12] },
  SCY: { roof: oxide, span: 57, split: true, bridges: [0.23] },
  PNBE: { roof: oxide, span: 226, bridges: [-0.22, -0.035, 0.14] },
};

function profile(route, station) {
  if (route.works !== 'bihar') return null;
  const p = profiles[station.id];
  // The two drives enter the same junction from opposite ends.
  if (station.id === 'SPJ' && route.real === 'r_tirhut')
    return { ...p, bridges: p.bridges.map(f => -f) };
  if (p) return p;
  // A halt without a mapped bridge shouldn't inherit the junction kit.
  if (station.size === 'halt') return { roof: silver, span: 54, split: true, bridges: [] };
  return null;
}

// Match the outer edges of each long platform to its nearest simulated
// deck. Platform counts do not always agree, so never assign a distant
// outline across the yard. Keep operational stopping limits unchanged.
export function stationProfile(route, station, path, plats) {
  if (stationRail[route.real]?.[station.id]) return chartedProfile(route, station, path, plats);
  let p = profile(route,station);
  if (route.works !== 'bihar') return null;
  const at = path.at(station.s,{}), u = Math.cos(at.h), v = Math.sin(at.h);
  const edges = [], anchors = [], offices = [];
  for (const {kind,points} of mappedWays(route.real,station)) {
    if (kind !== 'platform' && kind !== 'bridge' && kind !== 'building') continue;
    const s = points.map(([x,z]) => (x-at.x)*u+(z-at.z)*v);
    const d = points.map(([x,z]) => (z-at.z)*u-(x-at.x)*v);
    const a = Math.min(...s), b = Math.max(...s), left = Math.min(...d), right = Math.max(...d);
    if (kind === 'building' && points.length>=4) offices.push(s.map((x,i)=>[x,d[i]]));
    if (kind === 'platform' && b-a>80) edges.push({a,b,mid:(left+right)/2});
    if (kind === 'bridge' && right-left>16 && b-a<14 && right>0 && left<plats.at(-1).b &&
        Math.abs((a+b)/2)<station.platLen/2-28) anchors.push((a+b)/2);
  }
  if (!p && edges.length)
    p = { roof:silver, span:station.size==='halt'?54:90, split:true, bridges:station.fobs?[.17]:[] };
  if (!p) return null;
  const bridges = [...p.bridges];
  // The closest planned bridge follows the mapped cross-span. Split
  // walkways can have several OSM ways at the same physical crossing.
  for (const s of anchors) {
    const f = s/station.platLen;
    const index = bridges.reduce((k,b,j) => k<0 || Math.abs(f-b)<Math.abs(f-bridges[k]) ? j : k,-1);
    if (index<0) bridges.push(f);
    else if (Math.abs(bridges[index]-f)*station.platLen<85) bridges[index]=f;
  }
  const decks = plats.map(plat => {
    const mid=(plat.a+plat.b)/2;
    const edge=edges.filter(e=>Math.abs(e.mid-mid)<16).sort((a,b)=>Math.abs(a.mid-mid)-Math.abs(b.mid-mid))[0];
    return edge ? [edge.a,edge.b] : null;
  });
  // The fixed-width track ladder can extend past the original wall.
  // Move both wings together, just far enough to clear the last platform.
  if (offices.length) {
    const shift = Math.max(0, plats.at(-1).b+3-Math.min(...offices.flat().map(pt=>pt[1])));
    for (const ring of offices) for (const pt of ring) pt[1]+=shift;
  }
  const lots = offices.map(ring => {
    const x=ring.map(point=>point[0]), z=ring.map(point=>point[1]);
    return [Math.min(...x),Math.max(...x),Math.min(...z),Math.max(...z)];
  });
  return { ...p, bihar:true, bridges, decks, offices, lots };
}

// The other lines from map data: footbridges and the length of every platform after the map; roofs are plain sheets on posts, short at
// halts and wayside stations, longer the bigger the station is. The station building itself comes from StationGenerator.
const sheets = { r_punjab:'#8fa0ab', r_rajasthan:'#b3aa98', r_ghats:'#9fa9ae', bhor:'#9fa9ae', r_konkan:'#a5a69c', r_gangetic:'#97a2a8', r_kashmir:'#8e5148' };
function chartedProfile(route, station, path, plats) {
  const at = path.at(station.s,{}), u = Math.cos(at.h), v = Math.sin(at.h), edges = [];
  for (const {kind,points} of mappedWays(route.real,station)) if (kind === 'platform') {
    const s = points.map(([x,z]) => (x-at.x)*u+(z-at.z)*v).sort((a,b)=>a-b), d = points.map(([x,z]) => (z-at.z)*u-(x-at.x)*v);
    edges.push({ a:s[0], b:s.at(-1), mid:(Math.min(...d)+Math.max(...d))/2 });
  }
  const decks = plats.map(plat => {
    const mid = (plat.a+plat.b)/2, e = edges.filter(e=>Math.abs(e.mid-mid)<9).sort((a,b)=>Math.abs(a.mid-mid)-Math.abs(b.mid-mid))[0];
    return e ? [e.a,e.b] : null;
  });
  const L = station.platLen, span = { halt:44, small:74, medium:120, major:200 }[station.size] ?? 60;
  return { roof:sheets[route.real], ...roofsOf(station.code || station.id), span:Math.min(span,L/2-14), split:station.size==='halt'||station.size==='small',
    bridges:stationRail[route.real][station.id].at.map(m=>m/L), decks, offices:[], lots:[] };
}

// Intersect each shelter with the clear zones around the footbridge stairs.
// Use these same intervals for the sheet, its supports and hanging signs.
export function shelterRuns(st, platform, bridges, gap) {
  const p = st.site;
  const entrance = st.side ? st.plats.at(-1) : st.plats[0];
  const edge = p.decks?.[st.plats.indexOf(platform)];
  const lo = Math.max(-st.platLen/2+12,edge ? edge[0]+6 : -Infinity);
  const hi = Math.min(st.platLen/2-12,edge ? edge[1]-6 : Infinity);
  const usable = hi-lo>55;
  const half = Math.min(usable ? (hi-lo)/2 : st.platLen/2-12, p.span * (platform === entrance ? 1 : 0.82));
  // at a terminus the roofs begin at the cross platform
  const centreS = st.head ? (st.dead < 0 ? st.s0 - 5.9 + half : st.s1 + 5.9 - half) : st.s + (usable ? (lo+hi)/2 : 0);
  let runs = p.split ? [-0.78, 0, 0.78].map(k => {
    const centre = centreS + k * half, r = Math.min(13, half * 0.21);
    return [centre - r, centre + r];
  }) : [[centreS - half, centreS + half]];
  for (const s of bridges) {
    runs = runs.flatMap(([a,b]) => [[a, Math.min(b,s-gap)], [Math.max(a,s+gap), b]])
      .filter(([a,b]) => b-a >= 9);
  }
  return runs;
}

// Keep procedural buildings, trees and car parks clear of custom halls.
export function officeAt(st,s,d,r=0) {
  return st.site?.lots?.some(([a,b,c,e]) =>
    s-st.s>=a-r && s-st.s<=b+r && d>=c-r && d<=e+r);
}
