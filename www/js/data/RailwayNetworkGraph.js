// RailwayNetworkGraph.js: India-wide connected railway topology graph for physical paths,
// intermediate passing stations, river/mountain metadata and multi-leg route discovery.
import { STATIONS, STATION_MAP, getStation } from './StationDatabase.js';
import { allCorridorEdges } from './RailwayRouteDatabase.js';

export class RailwayNetworkGraph {
  constructor() {
    this.adj = new Map();
    for (const s of STATIONS) this.adj.set(s.code, []);
    for (const e of allCorridorEdges()) {
      if (!this.adj.has(e.from) || !this.adj.has(e.to)) continue;
      this.adj.get(e.from).push({ ...e, to: e.to, from: e.from });
      this.adj.get(e.to).push({ ...e, from: e.to, to: e.from });
    }
  }

  neighbors(code) {
    return this.adj.get(code) || [];
  }

  // Dijkstra shortest physical railway corridor between any two stations in India
  shortestPhysicalPath(fromCode, toCode) {
    const start = String(fromCode || '').toUpperCase();
    const goal = String(toCode || '').toUpperCase();
    if (!this.adj.has(start) || !this.adj.has(goal)) return null;
    if (start === goal) return { stations: [start], edges: [], distanceKm: 0 };

    const dist = new Map([[start, 0]]);
    const prevEdge = new Map();
    const prevNode = new Map();
    const visited = new Set();
    const pq = [[0, start]];

    while (pq.length) {
      pq.sort((a, b) => a[0] - b[0]);
      const [d, u] = pq.shift();
      if (visited.has(u)) continue;
      visited.add(u);
      if (u === goal) break;
      for (const edge of this.adj.get(u)) {
        if (visited.has(edge.to)) continue;
        const alt = d + edge.km + (edge.detour || 0);
        if (alt < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, alt);
          prevEdge.set(edge.to, edge);
          prevNode.set(edge.to, u);
          pq.push([alt, edge.to]);
        }
      }
    }
    if (!prevNode.has(goal)) return null;

    const stations = [];
    const edges = [];
    let cur = goal;
    while (cur !== start) {
      stations.push(cur);
      edges.push(prevEdge.get(cur));
      cur = prevNode.get(cur);
    }
    stations.push(start);
    stations.reverse();
    edges.reverse();
    return {
      stations,
      edges,
      distanceKm: Math.round(edges.reduce((a, e) => a + e.km, 0) * 10) / 10,
      electrified: edges.every((e) => e.electrified),
      double: edges.every((e) => e.double),
    };
  }

  // Given ordered stops (e.g. a real Rajdhani service stops list), expand through the physical track
  // graph so intermediate non-stopping stations are passed cleanly without making them scheduled stops!
  expandStopsToPhysicalRoute(stopCodes) {
    if (!stopCodes || stopCodes.length < 2) return null;
    const allStations = [stopCodes[0]];
    const allEdges = [];
    let totalKm = 0;
    for (let i = 0; i < stopCodes.length - 1; i++) {
      const seg = this.shortestPhysicalPath(stopCodes[i], stopCodes[i + 1]);
      if (!seg) return null;
      allStations.push(...seg.stations.slice(1));
      allEdges.push(...seg.edges);
      totalKm += seg.distanceKm;
    }
    return {
      stations: allStations,
      edges: allEdges,
      scheduledStops: new Set(stopCodes),
      distanceKm: totalKm,
      electrified: allEdges.every((e) => e.electrified),
      double: allEdges.every((e) => e.double),
    };
  }

  connectedComponentsCount() {
    const seen = new Set();
    let comps = 0;
    for (const s of STATIONS) {
      if (seen.has(s.code)) continue;
      comps++;
      const q = [s.code];
      seen.add(s.code);
      while (q.length) {
        const u = q.shift();
        for (const e of this.adj.get(u) || []) {
          if (!seen.has(e.to)) {
            seen.add(e.to);
            q.push(e.to);
          }
        }
      }
    }
    return comps;
  }
}

export const INDIA_RAIL_GRAPH = new RailwayNetworkGraph();

export function stationSummary(code) {
  const s = getStation(code);
  if (!s) return null;
  return {
    ...s,
    connections: INDIA_RAIL_GRAPH.neighbors(code).map((e) => ({
      code: e.to,
      name: STATION_MAP.get(e.to)?.name || e.to,
      km: e.km,
      corridor: e.corridorName,
      electrified: e.electrified,
    })),
  };
}
