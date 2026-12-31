// Backface culling of the trains: does any one-sided paint leave a hole? Every train is looked at from fifty places, once with all faces
// drawn and once with the real sides; a pixel that differs is a hole. Needs a server on www (npm run serve) and Playwright.
//   node scripts/back-faces.cjs [part of]        two-sided paint that never shows a back face is listed too ("could be one-sided")
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), [,, PART = 0, OF = 1] = process.argv, URL0 = process.env.URL || 'http://localhost:8080';
const map = fs.readFileSync(path.join(__dirname, '../www/index.html'), 'utf8').match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERROR', e.message));
  await p.route('**/back-faces.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' + map + '<body></body>' })); await p.goto(URL0 + '/back-faces.html');
  const out = await p.evaluate(async ([PART, OF]) => {
    const THREE = await import('three'), { M } = await import('/js/lib/materials.js'), DB = await import('/js/trains/database.js'), names = new Map(Object.entries(M).map(([k, m]) => [m, 'M.' + k]));
    const jobs = [['lhbmail', 'wap7'], ['rajdhani', 'wap7hs'], ['shatabdi', 'wap5'], ['garibrath', 'wap7ad'], ['passenger', 'wdm3a'], ['freight', 'wag9'], ['superfreight', 'wag12b'], ['container', 'wdg4'], ['vb'], ['memu'], ['demu'], ['b28']].filter((j, i) => i % OF === PART);
    const W = 480, H = 200, r = new THREE.WebGLRenderer({ antialias: false }), rt = new THREE.WebGLRenderTarget(W, H), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, W / H, 0.05, 400), A = new Uint8Array(W * H * 4), B = new Uint8Array(W * H * 4), trains = [], back = {}; sc.background = new THREE.Color(0, 0, 0); r.setSize(W, H);
    const flat = (id) => new THREE.ShaderMaterial({ side: 2, uniforms: { c: { value: new THREE.Vector2((id & 255) / 255, (id >> 8) / 255) } }, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec2 c;void main(){gl_FragColor=vec4(c,gl_FrontFacing?1.:.5,1.);}' });
    for (const [f, l] of jobs) {
      const c = DB.buildConsist(f, { loco: l }), seen = new Set(), holes = {}; let all = 0, bad = 0;
      for (const v of c.vehicles) {
        const k = v.kind + '|' + (v.group.children[0]?.children.length || 0) + '|' + (v.label || v.type || ''); if (seen.has(k) || seen.size > 6) continue; seen.add(k); v.group.updateMatrixWorld(true);
        const ids = [null], own = new Map(); v.group.traverse((o) => { if (!o.isMesh) return; const m = o.material; if (Array.isArray(m) || m.transparent || m.alphaTest > 0) { o.visible = false; return; } if (!own.has(m)) { own.set(m, flat(ids.length)); ids.push(m); } o.material = own.get(m); }); sc.add(v.group);
        const bx = new THREE.Box3().setFromObject(v.group), eyes = []; for (const x of [bx.min.x - 5, bx.min.x + 1, 0, bx.max.x - 1, bx.max.x + 5]) for (const [y, z] of [[1.2, 4], [1.2, -4], [2.6, 3.2], [2.6, -3.2], [7, 5], [7, -5], [-0.2, 2.6], [-0.2, -2.6]]) eyes.push([x, y, z, x * 0.8, y > 5 ? 3.5 : y < 0 ? 0.7 : 2, 0]);
        for (const x of [bx.min.x - 6, bx.max.x + 6]) for (const y of [0.6, 2.5, 6]) eyes.push([x, y, 0.4, 0, 2, 0]); for (const x of [-6, 6]) eyes.push([x, 9, 1, x + 1, 3, 0]); eyes.push([30, 5, 22, 0, 2, 0], [-30, 5, -22, 0, 2, 0]);
        const shot = (px) => { r.setRenderTarget(rt); r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, W, H, px); };
        for (const e of eyes) {
          cam.position.set(e[0], e[1], e[2]); cam.lookAt(e[3], e[4], e[5]); cam.updateMatrixWorld(); shot(A); for (const [m, q] of own) q.side = m.side; shot(B); for (const q of own.values()) q.side = 2;
          for (let i = 0; i < A.length; i += 4) { const id = A[i] | A[i + 1] << 8; if (!id) continue; all++; const m = ids[id], n = names.get(m) || '#' + m.color?.getHexString() + (m.map ? '+picture' : '') + ' ' + v.kind; const q = back[n] ||= [0, 0, m.side]; q[A[i + 2] > 200 ? 0 : 1]++; if (A[i] !== B[i] || A[i + 1] !== B[i + 1]) { bad++; holes[n] = (holes[n] || 0) + 1; } }
        }
        sc.remove(v.group);
      }
      trains.push([f, l || '', all, bad, Object.entries(holes).sort((a, b) => b[1] - a[1]).slice(0, 4).map((h) => h.join(' ')).join(', ')]);
    }
    return { trains, back };
  }, [+PART, +OF]);
  for (const [f, l, all, bad, h] of out.trains) { console.log(`${bad / all > 0.0008 ? 'HOLES' : 'ok   '} ${f} ${l}: ${(100 * bad / all).toFixed(3)} % of ${all} pixels differ  (${h})`); if (bad / all > 0.0008) process.exitCode = 1; }
  const could = Object.entries(out.back).filter(([, [a, c, s]]) => s === 2 && a > 40000 && c / a < 0.0005).map(([n]) => n); if (could.length) console.log('could be one-sided:', could.join(', ')); await b.close();
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });
