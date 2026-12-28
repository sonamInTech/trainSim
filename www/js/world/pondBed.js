// Copernicus measures the surface, including some roofs and canopies.
// Carve only under the offline lake polygons, retaining islands and leaving
// rail formation, platform and road engineering to RealLand.shape / Roads.
const bucket = v => Math.floor(v / 128);
const key = (a,b) => 65536 * a + b;

export class PondBed {
  cells = new Map();

  *attach(section) {
    const { water, o: [ox,oz] } = section.D;
    section.pondCells = new Set();
    let count = 0;
    for (const [kind,,rings] of water) {
      if (kind !== 'l' || !rings[0]?.length) continue;
      if (++count % 16 === 0) yield;
      const rim = rings[0];
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < rim.length; i += 3) {
        x0 = Math.min(x0, rim[i]); x1 = Math.max(x1, rim[i]);
        z0 = Math.min(z0, rim[i+1]); z1 = Math.max(z1, rim[i+1]);
      }
      const lake = { section, ox, oz, x0, x1, z0, z1, rings, bed: rim[2]/10 - 1.1 };
      for (let a = bucket(ox+x0); a <= bucket(ox+x1); a++) {
        for (let b = bucket(oz+z0); b <= bucket(oz+z1); b++) {
          const k = key(a,b);
          if (!this.cells.has(k)) this.cells.set(k, []);
          this.cells.get(k).push(lake);
          section.pondCells.add(k);
        }
      }
    }
  }

  detach(section) {
    for (const k of section.pondCells || []) {
      const others = this.cells.get(k).filter(p => p.section !== section);
      if (others.length) this.cells.set(k, others);
      else this.cells.delete(k);
    }
  }

  at(x,z) {
    const nearby = this.cells.get(key(bucket(x),bucket(z)));
    if (!nearby) return Infinity;
    for (const p of nearby) {
      const u = x-p.ox, v = z-p.oz;
      if (u < p.x0 || u > p.x1 || v < p.z0 || v > p.z1) continue;
      let inside = false;
      for (const r of p.rings) {
        for (let i = 0, j = r.length-3; i < r.length; j = i, i += 3) {
          if ((r[i+1] > v) !== (r[j+1] > v) &&
              u < r[i] + (v-r[i+1]) * (r[j]-r[i]) / (r[j+1]-r[i+1])) inside = !inside;
        }
      }
      if (inside) return p.bed;
    }
    return Infinity;
  }
}
