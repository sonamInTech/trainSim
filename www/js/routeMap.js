import { mappedWays } from './world/railDetail.js';
import { RealData } from './world/real.js';
import { footprint, gridPoint, locationAt, satelliteURL } from './world/corridor.js';

// Independent of the driving world's streaming cache. Browsing Patna while
// paused in Samastipur must not evict the scenery around the train.
const dialog = document.querySelector('#routeMap');
const find = name => dialog.querySelector('[data-map="' + name + '"]');
const canvas = find('canvas'), ctx = canvas.getContext('2d');
const range = find('range'), station = find('station'), link = find('google');
const tile = document.createElement('canvas');
tile.width = tile.height = 384;
let current;
dialog.onclose = () => { current = null; };
dialog.addEventListener('keydown', e => e.stopPropagation());

export async function openRouteMap(route, distance, train = null) {
  const view = current = { route, train, data: new RealData(route.real), revision: 0 };
  find('title').textContent = route.name;
  find('status').textContent = 'Reading the line…';
  find('position').textContent = '';
  link.removeAttribute('href');
  station.replaceChildren(new Option('Along the line', ''));
  station.options[0].disabled = true;
  if (train) station.add(new Option('Train position', 'train'));
  for (const st of route.stations) station.add(new Option(st.name, st.s));
  range.disabled = station.disabled = true;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  dialog.showModal();
  try {
    await view.data.open();
    if (current !== view) return;
    const L = view.data.line;
    range.max = (L.x.length - 1) * L.step;
    range.value = distance;
    range.disabled = station.disabled = false;
    render();
  } catch (err) {
    if (current === view) find('status').textContent = 'Could not load this route.';
    console.error(err);
  }
}

station.onchange = () => {
  range.value = station.value === 'train' ? current.train.s : station.value;
  render();
};
range.oninput = render;
find('zoom').onchange = find('layers').onchange = render;
new ResizeObserver(() => {
  const ratio = Math.min(devicePixelRatio, 2);
  if (dialog.open && (canvas.width !== Math.round(canvas.clientWidth * ratio) ||
      canvas.height !== Math.round(canvas.clientHeight * ratio))) render();
}).observe(canvas);

async function render() {
  const view = current;
  if (!view || range.disabled) return;
  const { route, train, data } = view, L = data.line, s = +range.value;
  const revision = ++view.revision;
  const i = Math.min(L.x.length - 2, Math.floor(s / L.step)), t = s / L.step - i;
  const value = a => a[i] + (a[i + 1] - a[i]) * t;
  const onTrain = train && Math.round(train.s) === s;
  const selected = route.stations.find(st=>st.s===s);
  const [x,z] = onTrain ? [train.x,train.z] : selected ?
    gridPoint(route.real,selected.lat,selected.lon) : [value(L.x),value(L.z)];
  const [lat, lon] = locationAt(route.real, x, z);
  station.value = onTrain ? 'train' : route.stations.some(st => st.s === s) ? String(s) : '';
  range.setAttribute('aria-valuetext', (s / 1000).toFixed(2) + ' km');
  find('position').textContent = (s / 1000).toFixed(2) + ' km · Rail elevation ' +
    Math.round(data.datum + value(L.y)) + ' m · ' + lat.toFixed(5) + '° N  ' + lon.toFixed(5) + '° E';
  link.href = satelliteURL(lat, lon);
  find('status').textContent = 'Loading imagery…';
  // Coalesce fast slider drags before decompressing another 12 km section.
  await new Promise(resolve => setTimeout(resolve, 85));
  if (view !== current || revision !== view.revision) return;
  const keys = data.ahead(s);
  for (const k of data.sec.keys()) if (!keys.includes(k)) data.sec.delete(k);
  try {
    const sections = await Promise.all(keys.map(k => data.load(k)));
    if (view !== current || revision !== view.revision) return;
    draw(data, sections, x, z, route, train);
    find('status').textContent = '';
  } catch (err) {
    if (view === current && revision === view.revision) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      find('status').textContent = 'Imagery unavailable. Try another station.';
    }
    console.error(err);
  }
}

function draw(data, sections, x, z, route, train) {
  const ratio = Math.min(devicePixelRatio, 2), L = data.line;
  const W = canvas.width = Math.round(canvas.clientWidth * ratio);
  const H = canvas.height = Math.round(canvas.clientHeight * ratio);
  const scale = Math.min(W, H) / +find('zoom').value;
  const X = a => W / 2 + (a - x) * scale, Z = b => H / 2 + (b - z) * scale;
  ctx.fillStyle = '#122131';
  ctx.fillRect(0, 0, W, H);
  const F = data.far, far = document.createElement('canvas');
  far.width = F.w; far.height = F.h;
  far.getContext('2d').putImageData(F.sat, 0, 0);
  ctx.drawImage(far, X(F.x0 - F.res / 2), Z(F.z0 - F.res / 2), F.w * F.res * scale, F.h * F.res * scale);
  const size = 3840 * scale;
  for (const D of sections) D.sq.forEach(([a,b], i) => {
    const left = X(a * 3840), top = Z(b * 3840);
    if (left > W || top > H || left + size < 0 || top + size < 0) return;
    const rgba = D.sat.subarray(i * 589824, (i + 1) * 589824);
    tile.getContext('2d').putImageData(new ImageData(rgba, 384), 0, 0);
    ctx.drawImage(tile, left, top, size + 0.5, size + 0.5);
  });
  ctx.lineJoin = 'round';
  if (find('layers').checked) {
    for (const D of sections) {
      ctx.fillStyle = '#2b819a99';
      for (const [kind,,rings] of D.water) {
        if (kind !== 'l') continue;
        ctx.beginPath();
        for (const ring of rings) {
          ctx.moveTo(X(D.o[0]+ring[0]),Z(D.o[1]+ring[1]));
          for (let k=3;k<ring.length;k+=3)
            ctx.lineTo(X(D.o[0]+ring[k]),Z(D.o[1]+ring[k+1]));
          ctx.closePath();
        }
        ctx.fill('evenodd');
      }
      ctx.strokeStyle = '#fff3d6aa';
      for (const road of D.roads) {
        ctx.beginPath();
        for (let j = 1; j < road.length; j += 2)
          ctx.lineTo(X(D.o[0] + road[j]), Z(D.o[1] + road[j + 1]));
        ctx.lineWidth = Math.max(0.7, scale * (12 - 2 * road[0]));
        ctx.stroke();
      }
      ctx.fillStyle = '#f2e2c0ac'; ctx.strokeStyle = '#2b2426a0'; ctx.lineWidth = 0.7;
      for (let j = 0; j < D.bn; j++) {
        const h = footprint(D, j), u = X(h.x), v = Z(h.z), r = h.l * scale;
        if (u < -r || u > W+r || v < -r || v > H+r) continue;
        ctx.save(); ctx.translate(u,v); ctx.rotate(h.a);
        const w = h.w * scale;
        ctx.fillRect(-r/2,-w/2,r,w); ctx.strokeRect(-r/2,-w/2,r,w);
        ctx.restore();
      }
    }
    // Survey traces and platform polygons are drawn separately from
    // the gold playable route. Land stays visible through the platform fill.
    for (const st of route.stations) {
      if (Math.abs(st.s - Number(range.value)) > 4500) continue;
      for (const {kind,points} of mappedWays(route.real,st)) {
        ctx.beginPath();
        for (const [a,b] of points) ctx.lineTo(X(a),Z(b));
        if (kind==='platform' || kind==='building') {
          ctx.fillStyle = kind==='platform' ? '#9af2eeaa' : '#ffe6c2cc';
          if (points.length>2) ctx.fill();
          ctx.strokeStyle = '#164c55';
          ctx.lineWidth = ratio;
        } else {
          ctx.strokeStyle = kind==='bridge' ? '#fff8e5' : kind==='rail' ? '#192732' : '#724436';
          ctx.lineWidth = Math.max(ratio*.75,scale*(kind==='bridge'?3:1.6));
        }
        ctx.stroke();
      }
    }
  }
  ctx.beginPath();
  for (let j = 0; j < L.x.length; j++) ctx.lineTo(X(L.x[j]), Z(L.z[j]));
  ctx.strokeStyle = '#182235'; ctx.lineWidth = 5 * ratio; ctx.stroke();
  ctx.strokeStyle = '#ffc350'; ctx.lineWidth = 2.5 * ratio; ctx.stroke();
  ctx.scale(ratio, ratio);
  const width = W / ratio, height = H / ratio;
  function marker(u,v,label,color) {
    if (u < 0 || v < 0 || u > width || v > height) return;
    ctx.fillStyle = color; ctx.strokeStyle = '#101d2a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(u,v,5,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.font = 'bold 14px Barlow, sans-serif';
    const left = Math.max(5, Math.min(width - ctx.measureText(label).width - 6, u + 10));
    const top = v < 25 ? v + 20 : v - 9;
    ctx.lineWidth = 4; ctx.strokeText(label,left,top); ctx.fillText(label,left,top);
  }
  for (const st of route.stations) {
    const [east,south] = gridPoint(route.real,st.lat,st.lon);
    const u = X(east)/ratio, v = Z(south)/ratio;
    if (train && Math.hypot(u-X(train.x)/ratio,v-Z(train.z)/ratio) < 85) continue;
    marker(u,v,st.name,'#fff');
  }
  if (train) marker(X(train.x)/ratio,Z(train.z)/ratio,'Train','#64f3ea');
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(width/2,height/2,9,0,2*Math.PI); ctx.stroke();
  const metres = +find('zoom').value / 8;
  ctx.fillStyle = '#081623dc'; ctx.fillRect(10,height-42,metres*scale/ratio+22,34);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 12px Barlow, sans-serif';
  ctx.fillText(metres+' m',20,height-24); ctx.fillRect(20,height-17,metres*scale/ratio,2);
  ctx.fillStyle = '#081623dc'; ctx.fillRect(width-45,10,34,28);
  ctx.fillStyle = '#fff'; ctx.fillText('↑ N',width-39,29);
}
