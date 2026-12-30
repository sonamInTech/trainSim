import * as T from 'three';
import {createCharacter,createFamily,roster,actions,families} from './index.mjs';

const $=s=>document.querySelector(s);
const main=$('main'), scene=new T.Scene(), camera=new T.PerspectiveCamera(31,1,.03,35);
const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFSoftShadowMap;
const canvas=renderer.domElement;
main.prepend(canvas);
const key=new T.DirectionalLight(0xfff5e8,2.06);
key.position.set(-3,5,4);key.castShadow=true;
key.shadow.mapSize.set(1024,1024);
Object.assign(key.shadow.camera,{left:-2.4,right:2.4,top:2.5,bottom:-2,near:1,far:14});
key.shadow.normalBias=.004;
const rim=new T.DirectionalLight(0xffedcc,2.3);rim.position.set(2,3,-4);
scene.add(key,rim,new T.HemisphereLight(0xf5faff,0xf9e5ce,1.54));
const floor=new T.Mesh(new T.PlaneGeometry(30,30),new T.ShadowMaterial({opacity:.2}));
floor.receiveShadow=true;floor.rotation.x=-Math.PI/2;floor.position.y=-.006;scene.add(floor);
let actor,role,t=0,paused=false,yaw=0,zoom=1,tilt=.05;
const motion=$('#motion'),person=$('#person');
for(const action of actions)motion.add(new Option(action[0].toUpperCase()+action.slice(1),action));
const labels={civilian:'Civilians',pilot:'Loco pilots',master:'Station masters',family:'Families'};
for(const [r,text] of Object.entries(labels)){
  const btn=document.createElement('button');btn.textContent=text;btn.dataset.role=r;
  btn.onclick=()=>choose(r);$('nav').append(btn);
}
function choose(r){
  role=r;main.classList.toggle('family',r==='family');
  for(const btn of $('nav').children)btn.setAttribute('aria-pressed',btn.dataset.role===r);
  person.replaceChildren();
  if(role==='family') for(const f of families) person.add(new Option(f+' family',f));
  else for(const p of roster.filter(p=>p.role===role))person.add(new Option(p.id.slice(-2)+'   '+p.name,p.id));
  show();
}
function show(){
  actor?.dispose();t=0;
  actor=role==='family'?createFamily(person.value):createCharacter(person.value);
  scene.add(actor.group);
  const p=actor.profile;
  motion.disabled=!p;motion.value=p?.action||'talk';
  $('#number').textContent=p?p.id.replace('-','  /  ').replace('pilot','loco pilot').replace('master','station master'):'Family group';
  $('h1').textContent=p?p.name:person.value;
  $('#detail').textContent=p?p.age+' years · '+Math.round(p.height*100)+' cm'+(p.bag==='-'?'':' · '+p.bag):
    actor.members.map(a=>a.profile.name).join(' · ');
  reset();
}
function reset(){yaw=.13;zoom=1;tilt=.065;}
function cycle(step){person.selectedIndex=(person.selectedIndex+person.length+step)%person.length;show();}
$('#prev').onclick=()=>cycle(-1);$('#next').onclick=()=>cycle(1);person.onchange=show;
$('#reset').onclick=reset;$('#pause').onclick=()=>{paused=!paused;$('#pause').textContent=paused?'Play':'Pause';};
const pointers=new Map();
const distance=()=>{const [a,b]=pointers.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);};
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e);};
canvas.onpointermove=e=>{
  const old=pointers.get(e.pointerId); if(!old)return;
  const d=pointers.size===2?distance():0;
  pointers.set(e.pointerId,e);
  if(d) zoom=T.MathUtils.clamp(zoom*distance()/d,.65,4);
  else {yaw-=(e.clientX-old.clientX)*.009;tilt=T.MathUtils.clamp(tilt+(e.clientY-old.clientY)*.005,-.32,1);}
};
canvas.onpointerup=canvas.onpointercancel=e=>pointers.delete(e.pointerId);
canvas.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.0015),.65,4);};
new ResizeObserver(()=>{
  const w=main.clientWidth,h=main.clientHeight;
  camera.aspect=w/h; camera.updateProjectionMatrix();renderer.setSize(w,h);
}).observe(main);
choose('civilian');
let last=performance.now();
function render(now){
  if(!paused)t+=Math.min(.08,(now-last)/1000);
  last=now;
  actor.update(t,motion.value);
  const family=role==='family', sitting=!family&&motion.value==='drive';
  const height=(actor.profile?.height||1.78)-(sitting?.42:0);
  const dist=Math.max(height*(sitting?2.64:family?2.44:2.14),(family?6.05:motion.value==='signal'?4.95:2.65)/camera.aspect)/zoom;
  const y=height*(.5+.405*T.MathUtils.clamp((zoom-1)/1.75,0,1));
  const x=family&&actor.members.length===4?.3:motion.value==='signal'&&zoom<1.3?.28:0;
  camera.position.set(x+dist*Math.sin(yaw)*Math.cos(tilt),y+dist*Math.sin(tilt),dist*Math.cos(yaw)*Math.cos(tilt));
  camera.lookAt(x,y,0);
  renderer.render(scene,camera);
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
