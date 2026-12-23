// One picker for both journey planning and route-limited Free Roam.
const photos = ['NDLS','CSMT','JP','HWH','LKO','MAS','SDAH','SBC','ADI'];
const popular = ['NDLS','CSMT','HWH','JP','LKO','MAS','SDAH','SBC','ADI'];
const paths = {
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
  close:'M5 5l14 14M19 5 5 19', down:'M6 9l6 6 6-6', tick:'M4 12l5 5L20 6',
  mark:'M6 21V5q0-2 2-2h8q2 0 2 2v16l-6-4z',
  train:'M5 17V6Q5 3 12 3T19 6V17H5ZM5 11H19M12 4V11M8 14H9M15 14H16M8 17L5 21M16 17L19 21'
};
const icon = k => `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const key = 'rail.stationPicker.v1';
let prefs = { recent:[], saved:[] };
try {
  const data = JSON.parse(localStorage.getItem(key));
  if (Array.isArray(data?.recent) && Array.isArray(data.saved)) prefs = data;
} catch {}
function save() {
  try { localStorage.setItem(key, JSON.stringify(prefs)); } catch {}
}
const dlg = document.createElement('dialog');
dlg.id = 'stationPicker';
dlg.setAttribute('aria-labelledby','stationTitle');
dlg.innerHTML = `<div class="pickHead"><h2 id="stationTitle"></h2>
  <label>${icon('search')}<input type="search" aria-label="Station, code or state" placeholder="Station or code" autocomplete="off" spellcheck="false"></label>
  <button class="pickClose" aria-label="Close">${icon('close')}</button></div>
  <div class="pickTabs"><button>Popular</button><button>Recent</button><button>Favourites</button><button>All</button></div>
  <div class="pickList"></div>`;
document.body.append(dlg);
const input = dlg.querySelector('input'), list = dlg.querySelector('.pickList');
const tabs = [...dlg.querySelectorAll('.pickTabs button')];
let entries, selected, choose, tab;
dlg.querySelector('.pickClose').onclick = () => dlg.close();
dlg.onclick = e => {
  const b = dlg.getBoundingClientRect();
  if (e.target === dlg && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) dlg.close();
};
function render() {
  const q = input.value.trim().toLowerCase();
  const gallery = !q && tab === 0;
  const byCode = new Map(entries.map(x => [x.code, x]));
  const order = [popular, prefs.recent, prefs.saved][tab];
  let items = order ? order.map(code => byCode.get(code)).filter(Boolean) : entries;
  if (q) {
    items = entries.filter(s => [s.name,s.code,s.state,s.hi,s.reg].some(v => v?.toLowerCase().includes(q)));
    const score = s => s.code.toLowerCase() === q ? 3 : s.name.toLowerCase().startsWith(q) ? 2 : s.name.toLowerCase().includes(q) ? 1 : 0;
    items.sort((a,b) => score(b)-score(a));
  }
  tabs.forEach((b,i) => b.setAttribute('aria-pressed', !q && i === tab));
  list.classList.toggle('gallery',gallery);
  list.replaceChildren();
  list.scrollTop = 0;
  if (!items.length) {
    list.textContent = q ? 'No matching stations' : tab === 1 ? 'No recent stations on this route' : 'Use the bookmark to save a station';
    return;
  }
  for (const s of items) {
    const tile = document.createElement('div'), pic = photos.indexOf(s.code);
    const active = s.code === selected, marked = prefs.saved.includes(s.code);
    tile.className = 'stationTile' + (active ? ' chosen' : '');
    tile.innerHTML = `<button class="pickStation"><span class="stationPhoto"></span><b></b><span class="stName"></span>${active ? '<i>'+icon('tick')+'</i>' : ''}</button>
      <button class="bookmark" aria-pressed="${marked}">${icon('mark')}</button>`;
    const photo = tile.querySelector('.stationPhoto');
    if (pic >= 0) photo.style.backgroundPosition = (pic%3*50)+'% '+Math.floor(pic/3)*50+'%';
    else { photo.classList.add('noPhoto'); photo.innerHTML = icon('train'); }
    tile.querySelector('b').textContent = s.code;
    tile.querySelector('.stName').textContent = s.name;
    const [pick, mark] = tile.querySelectorAll('button');
    if (active) pick.setAttribute('aria-current','true');
    pick.onclick = () => {
      prefs.recent = [s.code,...prefs.recent.filter(c => c !== s.code)].slice(0,16);
      save(); dlg.close(); choose(s);
    };
    mark.setAttribute('aria-label','Favourite '+s.name);
    mark.onclick = () => {
      const set = !prefs.saved.includes(s.code);
      prefs.saved = set ? [s.code,...prefs.saved] : prefs.saved.filter(c => c !== s.code);
      save(); mark.setAttribute('aria-pressed',set);
      if (tab === 2 && !q) render();
    };
    list.append(tile);
  }
}
tabs.forEach((b,i) => b.onclick = () => { input.value = ''; tab = i; render(); });
input.oninput = render;
input.onkeydown = e => {
  if (e.key === 'Enter') list.querySelector('.pickStation')?.click();
  if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('.pickStation')?.focus(); }
};
export function stationButton(button, title, station, options, onSelect, network=true) {
  button.className = 'stationButton';
  button.setAttribute('aria-label',title+', '+station.name+' '+station.code);
  button.setAttribute('aria-haspopup','dialog');
  button.innerHTML = '<b></b><span></span>'+icon('down');
  button.querySelector('b').textContent = station.code;
  button.querySelector('span').textContent = station.name;
  button.onclick = () => {
    entries = options; selected = station.code; choose = onSelect;
    tabs[0].hidden = !network;
    tab = network ? 0 : 3;
    dlg.querySelector('h2').textContent = title;
    input.value = ''; render(); dlg.showModal();
    if (matchMedia('(pointer:fine)').matches) input.focus();
  };
}
