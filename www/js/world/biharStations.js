// Art direction for the two offline lines. All distances below are design
// choices in the simulator, constrained by its platform and overhead grid.
// The route supplies the station position, platform count and entrance side.
const silver = '#a8b2bc', oxide = '#b45145', blue = '#527fc1';
const profiles = {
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

export function stationProfile(route, station) {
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

// Intersect each shelter with the clear zones around the footbridge stairs.
// Use these same intervals for the sheet, its supports and hanging signs.
export function shelterRuns(st, platform, bridges, gap) {
  const p = st.bihar;
  const entrance = st.side ? st.plats.at(-1) : st.plats[0];
  const half = Math.min(st.platLen / 2 - 12, p.span * (platform === entrance ? 1 : 0.82));
  let runs = p.split ? [-0.78, 0, 0.78].map(k => {
    const centre = st.s + k * half, r = Math.min(13, half * 0.21);
    return [centre - r, centre + r];
  }) : [[st.s - half, st.s + half]];
  for (const s of bridges) {
    runs = runs.flatMap(([a,b]) => [[a, Math.min(b,s-gap)], [Math.max(a,s+gap), b]])
      .filter(([a,b]) => b-a >= 9);
  }
  return runs;
}
