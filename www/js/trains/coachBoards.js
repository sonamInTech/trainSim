import { THREE, FONT, canvasTex, PI } from '../lib/util.js';

// One texture per journey, shared by both sides of all the coaches.
// The mesh is separate from the paint so cloned AI consists can swap it too.
const plate = new THREE.PlaneGeometry(3.84, .36);
plate.userData.shared = true;
let displayMaterial;

export function destinationMaterial(from, to) {
  const journey = from && to;
  const tex = canvasTex(1152, 108, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#ffdb46'); bg.addColorStop(.76, '#ffbf0b'); bg.addColorStop(1, '#dd8606');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8e420b'; g.lineWidth = 5; g.strokeRect(3, 3, w-6, h-6);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1e150d';
    if (journey) {
      const bilingual = [from, to].every(st => /[\u0900-\u097f]/.test(st.hi || ''));
      [from,to].forEach((st,i) => {
        const x = w * (i ? .749 : .251);
        if (bilingual) {
          g.font = '800 44px ' + FONT.dev;
          g.fillText(st.hi, x, 34, 489);
        }
        g.font = '800 ' + (bilingual ? 51 : 69) + 'px ' + FONT.bar;
        g.fillText((st.name || st.code || st.id).toUpperCase(), x, bilingual ? 77 : 55, 487);
      });
      g.beginPath();
      for (const [x,y] of [[-48,-6],[14,-6],[14,-21],[49,0],[14,21],[14,6],[-48,6]]) g.lineTo(w/2+x,h/2+y);
      g.closePath(); g.fill();
    } else {
      g.font = '800 63px ' + FONT.dev;
      g.fillText('भारतीय रेल    INDIAN RAILWAYS', w/2, 60, w-68);
    }
    g.fillStyle = '#865628';
    for (const x of [14,w-14]) for (const y of [14,h-14]) { g.beginPath(); g.arc(x,y,4,0,2*PI); g.fill(); }
  });
  const material = new THREE.MeshStandardMaterial({ map:tex, roughness:.44, emissiveMap:tex, emissive:0xffffff, emissiveIntensity:.13 });
  material.userData.journey = journey ? [from.code || from.id, to.code || to.id] : [];
  return material;
}

export function addDestinationPlates(body, batch, height, halfWidth, frame) {
  displayMaterial ||= destinationMaterial();
  const boards = [];
  for (const s of [-1,1]) {
    batch.add(new THREE.BoxGeometry(3.94,.407,.055),frame,0,height,s*(halfWidth+.033));
    const mesh = new THREE.Mesh(plate, displayMaterial);
    mesh.name = 'Destination plate';
    mesh.renderOrder = 3;
    mesh.position.set(0,height,s*(halfWidth+.064));
    mesh.rotation.y = s < 0 ? PI : 0;
    boards.push(mesh);
    body.add(mesh);
  }
  return boards;
}

export function setDestination(vehicles, from, to) {
  if (!vehicles.some(v => v.boards?.length)) return null;
  const material = destinationMaterial(from, to);
  for (const v of vehicles) for (const mesh of v.boards || []) mesh.material = material;
  return material;
}

export function disposeDestination(material) {
  if (!material) return;
  material.map.dispose();
  material.dispose();
}
