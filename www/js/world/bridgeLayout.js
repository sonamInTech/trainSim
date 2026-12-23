// Shared by the bridge meshes and the audio contact points.
export function bridgeLayout(br) {
  const spacing = {viaduct:36, archviaduct:20, girder:24, bowstring:45}[br.type] || 30;
  return { a:br.s-br.len/2, z:br.s+br.len/2, spans:Math.max(1,Math.round(br.len/spacing)) };
}
