// Checks the platforms of one built station: a floor at the right height over their whole width, an upright face beside
// every track that serves them, and nothing missing at the ramps. Returns a list of faults in words.
const { THREE } = await import('../www/js/lib/util.js');
const { LINE_DS } = await import('../www/js/world/route.js');
const { platformY } = await import('../www/js/world/platforms.js');
const V = (o) => new THREE.Vector3(o.x, o.y, o.z);
export function deckFaults(path, st, deck, lines = LINE_DS) {
  const out = [], meshes = [], ray = new THREE.Raycaster(); deck.updateMatrixWorld(true);
  deck.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) { if (!o.userData.fine) meshes.push(o); for (const v of o.geometry.attributes.position.array) if (!Number.isFinite(v)) { out.push('broken point'); break; } } });
  const hits = (s, d, y, to) => { const a = V(path.world(s, d, y)), b = V(path.world(s, to[0], to[1])); ray.set(a, b.clone().sub(a).normalize()); ray.far = a.distanceTo(b); return ray.intersectObjects(meshes, false); };
  const L = st.s1 - st.s0; st.plats.forEach((p, i) => {
    for (const s of [st.s0 + 3, st.s0 + 9, st.s0 + L * 0.31, st.s + 7.3, st.s1 - L * 0.23, st.s1 - 9, st.s1 - 3]) {
      const Y = platformY(st, s);
      for (const d of [p.a + 0.337, (p.a + p.b) / 2 + 0.371, p.b - 0.337]) if (!hits(s, d, Y + 0.45, [d, Y - 0.35]).some((h) => Math.abs(0.45 - h.distance) < 0.07)) out.push('platform ' + (i + 1) + ': no floor at ' + (s - st.s).toFixed(0) + ' / ' + d.toFixed(1));
      for (const [e, w] of [[p.a, -1], [p.b, 1]]) { const c = lines.find((l) => Math.abs(l - e - w * 1.64) < 0.12); if (c === undefined) continue; const h = hits(s, c, Y - 0.2, [e - w * 0.6, Y - 0.2])[0]; if (!h || h.distance < 1.5 || h.distance > 1.8) out.push('platform ' + (i + 1) + ': face at ' + (s - st.s).toFixed(0) + ' beside track ' + c + (h ? ' stands ' + h.distance.toFixed(2) + ' m away' : ' is missing')); }
    }
  });
  return out;
}
