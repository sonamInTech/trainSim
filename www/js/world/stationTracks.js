// Station track layout shared by the network, the station builder and the town planner.
// Lines L1..Ln sit at fixed offsets; pairs of lines 5.3 m apart are separated by island platforms:
//   PF1 | L1 L2 | island PF2·3 | L3 L4 | island PF4·5 (or side PF4) | L5 L6 | side PF6
export const LINE_DS = Array.from({ length: 26 }, (_, i) => +((i >> 1) * 17.3 + (i & 1) * 5.3).toFixed(2));
export const STATION_LINES = { halt: 2, small: 4, medium: 5, suburban: 6, major: 6, junction: 8, terminal: 10 };
export const MAX_LINES = 24;
export const LADDER = Array.from({ length: 25 }, (_, i) => (i & 1 ? 90 : 60)); // turnout lengths between neighbouring lines (5.3 m and 12 m shifts)
export const LEFT_LADDER = Array.from({ length: 25 }, (_, i) => (i & 1 ? 60 : 90)); // the same to the left of the main line: L1 -> K1 -> K2 ...
export const ladderLen = (n) => LADDER.slice(0, Math.max(0, n - 1)).reduce((a, b) => a + b, 0) + 6 * Math.max(0, n - 2);
const leftLen = (k) => LEFT_LADDER.slice(0, k).reduce((a, b) => a + b, 0) + 6 * Math.max(0, k - 1);
// A big station lies on both sides of the main line, or its points would reach a kilometre out: L1 is the m-th track from the left. The
// tracks right of it are L2, L3 ..., the ones left of it K1, K2 ... counted from the main line outwards.
export const mainAt = (n) => (n < 7 ? 1 : 2 * Math.round((n / 2 - 1) / 2) + 1);
// length of the points of a station with n tracks: the longer of both sides, whose first turnouts stand 72 m apart
export function fans(n, m = mainAt(n)) { const right = ladderLen(n - m + 1), left = m > 1 ? leftLen(m - 1) : 0, shift = left && Math.abs(left - right) < 72 ? right + 72 : left; return { right, left: shift, all: Math.max(right, shift) }; }
// platforms: [a, b] lateral extent; lo / hi = number of the platform face along the low-d / high-d edge
// right: the station building stands on the right of the line and needs a platform there; an odd number of lines leaves the last one
// without, so that line gets a platform on both of its sides
// m: which track from the left the main line is; from: 1 when the platforms are counted from the right
export function platSpecs(n, right = false, m = 1, from = 0) {
  const D = LINE_DS, W = D[m - 1], P = [{ a: -9.5, b: -1.64, lo: null, hi: 1 }];
  if (n <= 2) { if (n === 2) P.push({ a: D[1] + 1.64, b: D[1] + 8.5, lo: 2, hi: null }); }
  else {
    for (let k = 1; k < n; k += 2) {
      if (k + 1 < n) P.push({ a: D[k] + 1.64, b: D[k + 1] - 1.64, lo: k + 1, hi: k + 2 });
      else P.push({ a: D[k] + 1.64, b: D[k] + 9.5, lo: k + 1, hi: null });
    }
    if (right && P.at(-1).hi !== null) P.push({ a: D[n - 1] + 1.64, b: D[n - 1] + 9.5, lo: n, hi: null });
  }
  const no = (k) => (k === null ? null : from ? n + 1 - k : k);
  return m === 1 && !from ? P : P.map((p) => ({ a: +(p.a - W).toFixed(2), b: +(p.b - W).toFixed(2), lo: no(p.lo), hi: no(p.hi) }));
}
// the tracks of a station: name -> platform number, platform number -> lateral place
export function stationLines(n, m = 1, from = 0) {
  const pf = {}, at = []; for (let k = 1; k <= n; k++) { const no = from ? n + 1 - k : k; pf[k >= m ? 'L' + (k - m + 1) : 'K' + (m - k)] = no; at[no - 1] = +(LINE_DS[k - 1] - LINE_DS[m - 1]).toFixed(2); } return { pf, at };
}

// Stations where the tracks end in front of the building (seen on the map: no track goes on at one end). Where a route begins or ends there, the
// rails stop at buffers BUFFER metres beyond the platforms: st.dead = -1 at the start of the route, 1 at its end
export const TERMINI = new Set(['HWH', 'SDAH', 'CSMT', 'MMCT', 'LTT', 'BDTS', 'MAS', 'HYB', 'SML', 'OKHA']);
const HEADS = new Set(['HWH', 'SDAH', 'CSMT', 'MMCT', 'LTT', 'BDTS', 'MAS', 'HYB']); // st.head: the building stands across the head (terminus.js)
export const headed = (st) => (HEADS.has(st.code || st.id) ? 1 : 0), BUFFER = 4;
export const deadEnd = (route, i) => (route.real || route.stations.length < 2 || !TERMINI.has(route.stations[i].code || route.stations[i].id) ? 0 : i === 0 ? -1 : i === route.stations.length - 1 ? 1 : 0);

// how far the tracks and platforms of a station reach to the left of the main line, as a positive number
export const leftReach = (st) => Math.max(9.5, -(st.plats?.[0]?.a ?? -9.5));
// A station as its builders see it: on the line of its leftmost track, whichever of its tracks is the main line of the route.
// at: where that track lies, seen from the main line
export function ownStation(st) {
  const at = st.main > 1 ? -LINE_DS[st.main - 1] : 0; if (!at) return { st, at }; const from = st.numFrom ? 1 : 0;
  return { at, st: { ...st, main: 1, origin: st, plats: platSpecs(st.nLines, !!st.side, 1, from), lines: stationLines(st.nLines, 1, from), rightMax: st.rightMax - at, gD: st.gD === null ? null : st.gD - at } };
}
