// Local-only repeatable driving comparison. Serve a frozen checkout and the development tree.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const base = path.resolve(import.meta.dirname,'..');
const exercise = `
async function inspectWorld() {
  const log = document.createElement('pre');
  log.style.cssText = 'position:fixed;bottom:0;left:0;max-width:100%;white-space:pre-wrap;color:white;background:#08141afa;z-index:10000;font:12px monospace;padding:6px;margin:0';
  document.body.append(log);
  const cases = [['grand',920,'clear','Delhi'],['punjab',7530,'clear','Beas'],['punjab',2340,'clear','Village'],['ghats',11750,'monsoon','Lonavala'],['himalaya',11550,'clear','Mountain'],['konkan',3480,'clear','Coast'],['rajasthan',4160,'clear','Desert'],['konkan',13850,'rain','Tropical']];
  const params = new URLSearchParams(location.search);
  if(params.has('views'))cases.splice(0,cases.length,['konkan',3480,'clear','Sea'],['grand',950,'clear','Capital'],['ghats',11900,'monsoon','City'],['punjab',2350,'clear','Rural']);
  const shots=document.createElement('div');
  shots.style.cssText='position:fixed;inset:0;z-index:9999;display:none;background:#12161a;overflow:auto;grid-template-columns:1fr 1fr;align-content:start';
  document.body.append(shots);
  let errs=0;
  const original=console.error;console.error=(...args)=>{errs++;original(...args)};
  try {
   app.benchOn=true; app.benchRunning=true;
   if(params.has('stations')){
    const {buildDistinctStation}=await import('./world/StationGenerator.js');
    const {Path,ROUTES}=await import('./world/route.js');
    const {namedStations}=await import('./world/StationArchitecture.js');
    const T=await import('three');
    const {stations}=await (await fetch('./js/data/stations.json')).json();
    const routePath=new Path(ROUTES.punjab);
    const scene=new T.Scene(), lens=new T.PerspectiveCamera(37,16/9,1,400);
    scene.background=new T.Color('#bccfdc');
    const sun=new T.DirectionalLight(0xffebda,3);sun.position.set(20,40,-30);scene.add(sun,new T.HemisphereLight(0xddefff,0xf1dec8,1.55));
    renderer.setPixelRatio(1);renderer.setSize(640,360,false);
    app.mode='loading';show('none');
    const codes=namedStations.concat(stations.map(s=>s.code).filter(c=>!namedStations.includes(c)));
    for(const code of codes){
      const st={...(stations.find(s=>s.code===code)||ROUTES.ghats.stations.find(s=>s.id===code)),code,id:code,s:900};
      const obj=buildDistinctStation(routePath,st,st.region,st.category?.startsWith('major')?1:.7,Math.random);
      scene.add(obj);
      obj.traverse(o=>{if(o.geometry&&!o.geometry.attributes.position.array.every(Number.isFinite))throw Error(code+' invalid vertex')});
      if(namedStations.includes(code)){
        lens.position.copy(routePath.world(940,-176,32));lens.lookAt(routePath.world(900,-22,10,new T.Vector3()));
        renderer.render(scene,lens);
        const div=document.createElement('div');div.style.color='white';div.textContent=code;
        const img=document.createElement('img');img.alt=code;img.style.width='100%';img.src=renderer.domElement.toDataURL('image/jpeg',.88);div.append(img);shots.append(div);
      }
      scene.remove(obj);
      obj.traverse(o=>{if(o.geometry&&!o.geometry.userData.shared)o.geometry.dispose();if(o.material?.userData?.own){o.material.map?.dispose();o.material.dispose()}});
      log.textContent='Checking '+code;
      if(namedStations.includes(code))await sleep(5);
    }
    shots.style.gridTemplateColumns='repeat(4,1fr)';shots.style.display='grid';
    log.textContent=codes.length+' finite, '+namedStations.length+' renders, '+errs+' errors';
    log.onclick=()=>log.hidden=true;
    return;
   }
   for(const preset of ['medium','mobile']){
    save.settings.gfx={preset};adaptStep=LADDER[0];applyQuality();adaptive.enabled=false;gfx.adapt=false;
    renderer.setPixelRatio(1);renderer.setSize(preset==='mobile'?800:1152,preset==='mobile'?450:648,false);
    camera.aspect=16/9;camera.updateProjectionMatrix();
    log.textContent+=preset+' '+app.profile.gpu+' | fps p95 calls triangles textures'+String.fromCharCode(10);
    for (const [route,s,weather,label] of cases) {
     if(params.has('only')&&label!==params.get('only'))continue;
     disposeSession();app.mode='loading';show('none');
     const a=app.session=new Session(app,{route,loco:'wap7',formation:'rajdhani',time:16,weather});
     a.bench=true;a.benchV=8;applyWorldGfx(a.world);a.s=a.prevS=s;a.world.preload(s);a.train.place(s,0);
     a.rig.pitch=.27;a.rig.dist=45;a.rig.yaw=.53;
     if(params.has('views')){
       const pts={Sea:[-40,49,19,0,-34,3],Capital:[70,-120,49,0,-22,6],City:[28,-112,29,0,-23,8],Rural:[-80,50,20,0,-55,4]};
       const [x,y,z,u,v,w]=pts[label],path=a.world.path;
       a.rig.update=()=>{camera.position.copy(path.world(s+x,y,z));camera.lookAt(path.world(s+u,v,w,camera.position.clone()));};
     }
     app.mode='drive';setupHud();
     await sleep(2200);perf.resetStats();await sleep(3200);
     const p=perf.snapshot();
     log.textContent+=[label,p.fps.toFixed(1),Math.round(p.p95),p.calls,p.tris,p.textures].join(' ')+String.fromCharCode(10);
     drawScene();
     const img=document.createElement('img');img.alt=preset+' '+label;img.style.width='100%';img.src=renderer.domElement.toDataURL('image/jpeg',.88);shots.append(img);
    }
   }
   app.mode='loading';shots.style.display='grid';log.textContent+='Done. Errors '+errs;
   log.onclick=()=>log.hidden=true;
   shots.onclick=e=>{if(e.target.tagName==='IMG'){e.target.style.gridColumn=e.target.style.gridColumn?'':'1/-1'}};
  }catch(e){log.textContent+=e.stack;}
}
inspectWorld();
`;
http.createServer((req,res)=>{
 const [,scope,...parts]=req.url.split('?')[0].split('/');
 if(!['baseline','upgrade','play'].includes(scope)){res.writeHead(404);return res.end()}
 const root=scope==='baseline'?path.resolve(base,process.argv[2]||'sites/indian-railways-preview/dist'):path.join(base,'www');
 const file=path.resolve(root,parts.join('/')||'index.html');
 if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end()}
 fs.readFile(file,(err,data)=>{
  if(err){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Cache-Control':'no-store','Content-Type':{'.js':'text/javascript','.html':'text/html','.json':'application/json','.png':'image/png','.woff2':'font/woff2'}[path.extname(file)]||'application/octet-stream'});
  if(scope!=='play' && file===path.join(root,'js/main.js')) data=data.toString().trimEnd().slice(0,-1)+exercise+'}';
  res.end(data);
 });
}).listen(8197,'127.0.0.1',()=>console.log('http://127.0.0.1:8197/baseline/'));
