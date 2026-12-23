// WDG-4. Local +X is the short hood. Dimensions in metres, railhead at Y=0.
import { THREE, V3, PI, Batch, box, cyl, extrude, frameGeo, panel, shapeFrom,
  canvasTex, decal, sideDecal, FONT, flagDraw, rng, springGeo, tubeAlong } from '../lib/util.js';
import { M } from '../lib/materials.js';
import { makeWheelset, addBuffers, addCBC } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';

export const WDG4_LIVERIES = {
  classic: { name:'Blue & Cream · 12378', number:'12378', body:'#1a507a', band:'#ffe8bc', cab:'#ffe7bc', letters:'#cd1016', hoodText:'#cf1117' },
  ubl: { name:'Hubballi (UBL) Blue & Yellow', number:'12654', shed:'UBL', zone:'SWR', body:'#1a3875', band:'#f3c11d', cab:'#1a3875', letters:'#f3c11d', hoodText:'#142959' },
  kjm: { name:'Krishnarajapuram (KJM) Blue & Orange', number:'70512', shed:'KJM', zone:'SWR', body:'#1c3e6b', band:'#ef7622', cab:'#1c3e6b', letters:'#ffffff', hoodText:'#142959' }
};

const sides=[-1,1], deck=1.63, beam=10.035, halfWidth=1.51;
const steel=(color,metalness=.23,roughness=.62)=>new THREE.MeshStandardMaterial({color,metalness,roughness,side:THREE.DoubleSide});
const casting=steel(0x524e4b), edge=steel(0x837d72), bolt=steel(0x998670,.38),
  graphite=steel(0x313234), teal=steel(0x33787b,.12), seat=steel(0x202f45,.04);
const rod=(b,p,q,r,m)=>b.rod(new V3(...p),new V3(...q),r,m,6);
const pipe=(b,pts,r,m)=>b.add(tubeAlong(pts.map(p=>new V3(...p)),r,14,6),m);
const stud=(b,x,y,z,r=.018,m=bolt)=>b.add(cyl(r,.017,6),m,x,y,z,PI/2);
function endDisc(b,m,x,y,z,r,depth=.032,n=20) {
  b.add(cyl(r,depth,n),m,x,y,z,0,0,PI/2);
}
function endMark(body,mesh,x,y,z=0) {
  mesh.position.set(x,y,z);
  mesh.rotation.y=Math.sign(x)*PI/2;
  body.add(mesh);
}
function label(text,w,h,color) {
  // Keep number plates and lettering at the same scale even before fonts finish loading.
  const W=Math.round(224*w/h);
  return decal(W,224,c=>{
    c.font='800 220px '+FONT.bar;
    const m=c.measureText(text);
    c.translate(W/2,112);
    c.scale(.97*W/m.width,188/(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent));
    c.fillStyle=color;c.fillText(text,-m.width/2,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
  },h);
}

// Several passes of faded paint, rivet shadows and small chips on the access covers.
function finishes(lv) {
  const r=rng(12378);
  function weathered(color) {
    const m=steel(color,.14,.53);
    m.map=canvasTex(384,384,(c,w,h)=>{
      c.fillStyle='#fff';c.fillRect(0,0,w,h);
      for(let i=0;i<2200;i++){
        c.fillStyle='rgba(74,55,40,'+(r()*.064)+')';
        c.fillRect(r()*w,r()*h,.5+r()*3,1+r()*12);
      }
      for(let i=0;i<100;i++){
        const x=r()*w,y=r()*h;
        c.fillStyle='#48301a58';c.fillRect(x,y,1+r()*3,r()*2);
      }
      const g=c.createLinearGradient(0,0,0,h);
      g.addColorStop(0,'#64412919');g.addColorStop(.12,'#64412900');
      g.addColorStop(.83,'#64412900');g.addColorStop(1,'#64412932');
      c.fillStyle=g;c.fillRect(0,0,w,h);
    });
    m.map.wrapS=m.map.wrapT=THREE.RepeatWrapping;
    m.userData.own=true;
    return m;
  }
  const blue=weathered(lv.body),band=weathered(lv.band);
  return {blue,band,cream:lv.cab===lv.body?blue:weathered(lv.cab)};
}

// The panes face outward only. The driver looks through real apertures.
const glass=new THREE.MeshPhysicalMaterial({color:0x294250,metalness:.16,roughness:.13,
  clearcoat:.65,transparent:true,opacity:.78,depthWrite:false,side:THREE.FrontSide});
const orangeNeedle=new THREE.MeshBasicMaterial({color:0xff9c40});
const guard=new THREE.MeshStandardMaterial({color:0x242629,roughness:.55});
const rake=.62, nose=y=>beam-rake*(y-2.78);
function windscreen(b,geo,m,y,z,offset=0) {
  geo.rotateY(PI/2);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++) p.setX(i,p.getX(i)-p.getY(i)*rake);
  geo.computeVertexNormals();
  b.add(geo,m,nose(y)+offset,y,z);
}
function buildCab(b,body,lv,{blue,cream,band}) {
  const rear=7.02;
  // Hollow below the sill so the driving desk is visible from the cab camera.
  const skirt=extrude([[rear,deck],[9.89,deck],[beam,1.96],[beam,2.78],[rear,2.78]],.083,.012);
  for(const sign of sides)b.add(skirt,cream,0,0,sign*1.4585-.0415);
  b.add(extrude([[9.745,deck],[9.89,deck],[beam,1.96],[beam,2.78],[9.745,2.78]],2.88,.012),cream,0,0,-1.44);
  b.add(box(2.81,.13,2.86),graphite,8.425,1.74,0);
  b.add(box(.1,1.02,2.87),teal,7.081,2.265,0);
  b.add(box(.26,.086,2.88),teal,9.807,2.747,0);
  b.add(box(2.94,.15,3.015),blue,8.48,deck+.036,0);
  b.add(box(.085,1.16,2.98),cream,rear+.035,3.28,0);
  b.add(box(.085,1.02,2.86),teal,rear+.081,3.24,0);
  // Chamfered roof running back to the machine compartment.
  const crown=extrude([[-1.51,3.72],[1.51,3.72],[1.51,3.8],[1.39,3.9],
    [.89,4.11],[.68,4.135],[-.68,4.135],[-.89,4.11],[-1.39,3.9],[-1.51,3.8]],2.5,0);
  crown.rotateY(PI/2);
  const p=crown.attributes.position;
  for(let i=0;i<p.count;i++) if(p.getX(i)>1) p.setX(i,nose(p.getY(i))-rear+.013);
  crown.computeVertexNormals();b.add(crown,cream,rear);
  windscreen(b,box(2.99,.142,.05),cream,2.813,0,-.025);
  windscreen(b,box(2.99,.176,.06),cream,3.698,0,-.03);
  windscreen(b,box(.199,.927,.075),cream,3.25,0,-.037);
  for(const s of sides) {
    const z=s*.743;
    windscreen(b,box(.234,.943,.07),cream,3.25,s*1.405,-.035);
    windscreen(b,frameGeo(1.31,.875,.126,.072,.05),cream,3.25,z,-.035);
    windscreen(b,frameGeo(1.248,.807,.095,.045,.039),M.rubber,3.25,z,.016);
    windscreen(b,frameGeo(1.188,.744,.068,.014,.019),edge,3.25,z,.049);
    windscreen(b,panel(1.19,.75,.074),glass,3.25,z,.032);
    for(const dz of [-.56,-.31,0,.31,.56]) for(const dy of [-.42,.42])
      endDisc(b,bolt,nose(3.25+dy)+.021,3.25+dy,z+dz,.012,.019,6);
    // Fine exterior bars. Face them outward to keep cab sight lines clear.
    for(let i=-9;i<=9;i++)windscreen(b,new THREE.PlaneGeometry(.005,.695),guard,3.25,z+i*.058,.072);
    // Wiper linkage and blade follow the rake of the glazing.
    const arm=(y,u)=>[nose(y)+.093,y,s*u];
    endDisc(b,M.black,nose(2.80)+.066,2.80,s*.79,.049,.081);
    rod(b,arm(2.8,.79),arm(3.106,.26),.011,M.black);
    rod(b,arm(2.8,.82),arm(3.08,.282),.007,graphite);
    rod(b,arm(2.934,.21),arm(3.526,.382),.013,M.black);

    // Trapezoid side light, two sliding panes and barred rear quarter.
    const outer=[[rear,2.77],[beam,2.77],[nose(3.75),3.75],[rear,3.75]];
    const aperture=[[7.24,2.852],[9.315,2.852],[9.39,2.95],[8.985,3.634],[7.24,3.634]];
    const shell=shapeFrom(outer);
    shell.holes.push(shapeFrom(aperture));
    b.add(new THREE.ExtrudeGeometry(shell,{depth:.063,bevelEnabled:false}),cream,0,0,s*1.477-.0315);
    const sidePane=new THREE.ShapeGeometry(shapeFrom(aperture.map(([x,y])=>[s*x,y])));
    b.add(sidePane,glass,0,0,s*1.48,0,s<0?PI:0);
    const line=(x,y,x2,y2,r,m,off=.007)=>rod(b,[x,y,s*(halfWidth+off)],[x2,y2,s*(halfWidth+off)],r,m);
    aperture.forEach(([x,y],i)=>{
      const [a,c]=aperture[(i+1)%aperture.length];
      line(x,y,a,c,.031,M.rubber);
      line(x,y,a,c,.014,edge,.034);
    });
    for(const x of [7.72,8.22,8.77]) {
      b.add(box(.048,.79,.053),M.rubber,x,3.24,s*1.505);
      b.add(box(.022,.79,.055),M.midGrey,x,3.24,s*1.515);
    }
    for(let i=0;i<9;i++) line(7.265+i*.051,2.875,7.265+i*.051,3.62,.01,graphite);
    b.add(box(2.42,.044,.117),cream,8.25,3.737,s*1.515);
    b.add(box(.51,.72,.027),graphite,7.48,3.24,s*1.446);
    line(9.51,3.38,9.51,3.08,.018,graphite);
    b.add(box(.115,.31,.059),M.black,9.54,3.16,s*1.56);
    b.add(box(.63,.57,.018),cream,9.465,2.264,s*1.52);
    for(const x of [9.18,9.75])for(const y of [2.02,2.49]) stud(b,x,y,s*1.538);
    line(7.125,1.78,7.125,2.69,.009,edge);
    line(7.054,2.784,9.997,2.784,.008,edge);
    line(9.141,2.589,9.785,2.589,.008,edge);
    for(const x of [9.141,9.785]) line(x,2.0,x,2.589,.008,edge);
    for(const x of [7.12,7.85,8.51,9.13,9.79]) for(const y of [1.83,2.745]) stud(b,x,y,s*1.518,.012);
  }
  sideDecal(body,label(lv.number,1.02,.372,lv.letters),8.24,2.466,1.515);
  sideDecal(body,label('WDG4',.735,.219,lv.letters),8.24,2.136,1.515);
  // Class and number arranged either side of the central tricolour.
  endMark(body,label('WDG4',.76,.289,lv.letters),10.058,1.991,.754);
  endMark(body,label(lv.number,.86,.289,lv.letters),10.058,1.991,-.759);
  endMark(body,decal(360,210,flagDraw,.221),10.061,1.989);
  endMark(body,decal(360,210,flagDraw,.224),10.061,2.515,.687);
  endMark(body,decal(360,210,flagDraw,.205),10.061,2.601,1.17);
  b.add(box(.025,.016,2.98),edge,10.046,2.192,0);
  b.add(box(.027,.019,2.93),cream,10.049,2.214,0);
  b.add(extrude([[9.879,1.56],[10.048,1.56],[10.048,1.817],[9.879,1.817]],3.018,0),blue,0,0,-1.509);
  if(lv.cab===lv.body)b.add(box(.037,.084,3.01),band,10.049,2.162,0);
  for(const z of [-1.39,-1.06,-.43,.43,1.06,1.39]) for(const y of [2.24,2.764,1.811])
    endDisc(b,bolt,10.057,y,z,.013,.019,6);
  lampsAndHorns(b,cream);
  return controls(body,b);
}

function lampsAndHorns(b,cream) {
  b.add(box(.11,.371,.663),graphite,10.096,2.493,0);
  b.add(box(.154,.039,.72),edge,10.104,2.283,0);
  for(const s of sides) {
    const z=s*.15;
    for(const [x,m,r] of [[10.164,M.black,.147],[10.18,edge,.123],[10.196,M.chrome,.108],[10.21,M.lens,.093]])
      endDisc(b,m,x,2.49,z,r,.024,28);
    b.add(box(.05,.23,.411),casting,10.07,2.362,s*1.195);
    for(const u of [1.1,1.293]){
      endDisc(b,M.black,10.112,2.365,s*u,.097,.067);
      endDisc(b,edge,10.153,2.365,s*u,.079,.021);
      endDisc(b,u>1.2?M.lensRed:M.glass,10.168,2.365,s*u,.062);
    }
  }
  endDisc(b,graphite,9.416,3.906,0,.145,.267,28);
  endDisc(b,M.black,9.56,3.906,0,.113,.026);
  endDisc(b,M.grey,9.579,3.906,0,.045,.021);
  b.add(box(.42,.078,.62),cream,8.513,4.162,0);
  for(const z of [-.199,0,.199]){
    const x=8.82-Math.abs(z)*.42;
    b.add(box(.21,.11,.091),graphite,8.447,4.233,z);
    b.add(cyl(.061,.34,14),casting,8.462,4.293,z,0,0,PI/2);
    b.add(cyl(.041,.232,20,.101),graphite,x-.116,4.293,z,0,0,PI/2);
    endDisc(b,M.black,x,4.293,z,.092,.009);
    endDisc(b,edge,x+.007,4.293,z,.024,.009);
  }
  for(const z of [-.52,.52])b.add(cyl(.081,.043),graphite,7.644,4.162,z);
}

function controls(body,b) {
  // Low turquoise instrument desk with a recessed dial panel, switches and brake levers.
  b.add(box(.70,.154,2.77),teal,9.331,2.43,0);
  b.add(box(.94,.48,2.72),teal,9.453,2.19,0);
  for(const z of [-.51,.3])b.add(box(.32,.018,.644),M.midGrey,9.177,2.508,z);
  b.add(box(.305,.35,2.73),teal,9.524,2.614,0);
  b.add(box(.438,.042,2.78),teal,9.489,2.793,0);
  b.add(box(.424,.42,2.65),teal,9.569,2.221,0);
  for(const z of [-.65,.65]) {
    b.add(box(.44,.148,.507),seat,8.034,2.428,z);
    b.add(box(.116,.788,.519),seat,7.8,2.817,z,0,0,.105);
    b.add(cyl(.089,.64),graphite,8.02,2.048,z);
  }
  const dash=decal(1536,192,(c,w,h)=>{
    c.fillStyle='#132b30';c.fillRect(0,0,w,h);
    for(let i=0;i<8;i++){
      c.save();c.translate(100+i*190,96);
      c.fillStyle='#090f14';c.strokeStyle='#768487';c.lineWidth=6;
      c.beginPath();c.arc(0,0,78,0,2*PI);c.fill();c.stroke();
      for(let j=0;j<=24;j++){
        c.save();c.rotate((j/24-.5)*1.5*PI);
        c.fillStyle=j>21?'#ed663b':'#eee1bb';c.fillRect(-2,-71,4,j%4===0?15:7);
        c.restore();
      }
      c.fillStyle='#fff1c3';c.textAlign='center';c.font='bold 16px '+FONT.sans;
      c.fillText(['MR','BP','km/h','POWER','BRAKE','OIL','TEMP','V'][i],0,44);
      if(i===2)for(let j=0;j<=6;j++){
        const angle=(j/6-.5)*1.5*PI;
        c.fillText(String(j*20),44*Math.sin(angle),-44*Math.cos(angle)+5);
      }
      if(i<2||i>4){
        c.rotate([.69,.11,0,0,0,-.72,.36,-.28][i]);c.fillStyle='#f29254';c.fillRect(-3,-56,6,68);
      }
      c.fillStyle='#adbaa5';c.beginPath();c.arc(0,0,7,0,PI*2);c.fill();
      c.restore();
    }
  },.303,{emissive:true});
  dash.position.set(9.362,2.622,0);dash.rotation.y=-PI/2;body.add(dash);
  const needles=[2,3,4].map(i=>{
    const needle=new THREE.Mesh(box(.007,.108,.008).translate(0,.037,0),orangeNeedle);
    needle.name=['speed','power','brake'][i-2]+'Needle';
    needle.position.set(9.353,2.622,(100+190*i-768)*.303/192);
    needle.rotation.x=-PI*.75;
    needle.userData.keep=true;
    body.add(needle);
    return needle;
  });
  // Compact hooded cab display on the assistant side.
  b.add(box(.118,.307,.418),graphite,9.318,2.734,.884);
  const display=decal(352,224,(c,w,h)=>{
    c.fillStyle='#152830';c.fillRect(0,0,w,h);
    c.font='bold 32px '+FONT.sans;c.fillStyle='#72ead2';c.fillText('WDG4',18,45);
    for(let i=0;i<6;i++){
      c.fillStyle='#294651';c.fillRect(18,72+i*23,310,11);
      c.fillStyle=i===4?'#fca93e':'#7cbab8';c.fillRect(18,72+i*23,[104,155,120,76,192,88][i],11);
    }
  },.238,{emissive:true});
  display.position.set(9.254,2.74,.884);display.rotation.y=-PI/2;body.add(display);
  for(let i=0;i<20;i++){
    const z=-.89+i*.093;
    b.add(box(.089,.03,.072),graphite,9.229,2.519,z);
    b.add(cyl(.018,.053,8),i%5?M.midGrey:M.stripe,9.229,2.548,z);
  }
  for(const s of sides){
    b.add(box(.26,.058,.176),graphite,9.19,2.519,s*1.095);
    rod(b,[9.21,2.53,s*1.094],[9.125,2.703,s*1.094],.02,M.steel);
    b.add(cyl(.041,.144,12),M.black,9.125,2.703,s*1.094,PI/2);
  }
  return needles;
}

// Fan impellers under radial safety cages. The wire mesh uses a shared
// texture so the grilles retain their fine pitch at normal driving distance.
let screen;
function ventMaterial(){
  if(screen)return screen;
  screen=steel(0xffffff,.26,.72);
  screen.map=canvasTex(512,256,(c,w,h)=>{
    c.fillStyle='#11181b';c.fillRect(0,0,w,h);
    for(let x=0;x<w;x+=8){
      c.fillStyle='#545250';c.fillRect(x,0,2,h);
      c.fillStyle='#252c30';c.fillRect(x+2,0,3,h);
    }
    for(let y=0;y<h;y+=5){c.fillStyle='#766c5c70';c.fillRect(0,y,w,1);}
  });
  return screen;
}
function fan(b,x,y,r) {
  b.add(cyl(r,.124,40),graphite,x,y+.056,0);
  b.add(cyl(r-.037,.022,40),M.black,x,y+.124,0);
  const blade=extrude([[.08,-.034],[r*.8,-.13],[r*.9,-.058],[r*.86,.102],[.112,.045]],.018,0);
  blade.rotateX(-PI/2);
  for(let i=0;i<12;i++) b.add(blade,i%2?M.hood:graphite,x,y+.139,0,0,i*PI/6);
  for(const rr of [.5,.82,.96])b.add(new THREE.TorusGeometry(rr*r,.008,4,36),casting,x,y+.179,0,PI/2);
  for(let i=0;i<18;i++) b.add(box(r*1.921,.013,.011),edge,x,y+.181,0,0,i*PI/18);
  b.add(cyl(.135,.053,24),casting,x,y+.184,0);
  b.add(cyl(.045,.025,8),bolt,x,y+.214,0);
}

function sideVent(b,x,y,z,w,h) {
  const s=Math.sign(z);
  b.add(box(w+.055,h+.061,.066),graphite,x,y,z);
  b.add(box(w,h,.018),ventMaterial(),x,y,z+s*.042);
  const n=Math.ceil(w/.09);
  for(let i=0;i<=n;i++) b.add(box(.014,h,.018),casting,x-w/2+i*w/n,y,z+s*.061);
  for(const k of [-1,1]) b.add(box(w+.064,.025,.05),edge,x,y+k*h/2,z+s*.066);
}
function machinery(b,body,lv,{blue,band}) {
  // Narrow hood, rectangular engine access doors and the continuous belt.
  const a=-5.965, end=7.025;
  b.add(box(end-a,2.272,1.99),blue,(a+end)/2,2.774,0);
  b.add(box(end-a,.589,2.002),band,(a+end)/2,2.758,0);
  b.add(box(end-a,.081,2.074),blue,(a+end)/2,3.918,0);
  for(const s of sides) {
    for(const [left,right,n] of [[a,2.18,15],[4.23,7,5]]) {
      for(let i=0;i<=n;i++){
        const x=left+(right-left)*i/n;
        b.add(box(.012,2.178,.015),graphite,x,2.755,s*1.007);
        if(i===n) continue;
        for(const y of [1.84,3.686]){
          b.add(box(.047,.114,.047),casting,x+.047,y,s*1.015);
          stud(b,x+.048,y,s*1.044,.012);
          stud(b,x+.369,y+.057,s*1.016,.013);
        }
        b.add(box(.031,.092,.028),M.hood,x+.447,2.281,s*1.018);
        b.add(box(.018,.071,.032),edge,x+.459,2.281,s*1.031);
      }
    }
    for(const y of [1.71,3.816]) b.add(box(12.96,.026,.055),blue,.526,y,s*1.003);
    // Forward intake cabinet and dynamic brake cooling compartment.
    b.add(box(.947,2.219,.164),blue,1.69,2.805,s*1.066);
    b.add(box(.951,.589,.167),band,1.69,2.758,s*1.066);
    b.add(box(.996,.328,.198),blue,1.69,3.712,s*1.076);
    for(const x of [1.333,2.047])for(const y of [1.833,3.625]) stud(b,x,y,s*1.182);
    sideVent(b,3.05,2.52,s*1.093,1.484,1.48);
    b.add(box(.46,.245,.046),edge,4.549,2.704,s*1.024);
    b.add(box(.386,.186,.026),graphite,4.549,2.704,s*1.055);
    for(const x of [3.68,5.756])sideVent(b,x,3.558,s*1.164,1.96,.391);
    for(const x of [4.07,6.38]){
      b.add(box(.424,.031,.045),edge,x,2.315,s*1.033);
      for(const dx of [-.166,.166])stud(b,x+dx,2.315,s*1.063,.011);
    }
  }
  sideDecal(body,label('INDIAN RAILWAYS',4.413,.529,lv.hoodText),-2.44,2.758,1.024);
  b.add(box(4.256,.482,2.324),blue,4.73,3.588,0);
  b.add(box(4.312,.086,2.414),blue,4.73,3.935,0);
  for(const x of [3.711,5.714])fan(b,x,3.977,.806);
  for(const x of [-5.92,-4.05,-2.23,-.272,1.22,2.528,4.712,6.864]) {
    b.add(box(.022,.018,2.05),graphite,x,3.964,0);
    for(const s of sides)b.add(cyl(.022,.026,6),bolt,x+.067,3.976,s*.902);
  }
  b.add(box(.868,.11,1.054),blue,1.782,4,0);
  for(const x of [-4.99,-3.153,-1.253,.477]){
    b.add(box(1.231,.028,.845),blue,x,3.97,0);
    for(const z of [-.366,.366])for(const dx of [-.523,.523])
      b.add(cyl(.021,.022,6),bolt,x+dx,3.995,z);
  }
  // Dark exhaust well and flanged silencer outlet.
  for(const x of [-2.874,-2.076]){
    b.add(box(.51,.107,.54),graphite,x,3.982,0);
    b.add(cyl(.18,.128,16),casting,x,4.072,0);
    b.add(cyl(.15,.01,16),M.black,x,4.139,0);
  }
  radiator(b,body,lv,blue);
}

function radiator(b,body,lv,blue) {
  const x=-7.751;
  b.add(box(3.583,1.439,2.13),blue,x,2.353,0);
  // Profile seen from the rear. The intake overhangs both walkways.
  const profile=[[-1.064,2.99],[-1.11,3.16],[-1.346,3.655],[-1.346,3.779],
    [-.951,3.961],[-.49,4.005],[.49,4.005],[.951,3.961],[1.346,3.779],
    [1.346,3.655],[1.11,3.16],[1.064,2.99]];
  b.add(extrude(profile,3.6,.012),blue,-9.55,0,0,0,PI/2);
  for(const s of sides) {
    for(const dx of [-.822,.822])sideVent(b,x+dx,2.271,s*1.085,1.554,1.119);
    b.add(box(3.58,.106,.175),blue,x,2.966,s*1.109);
    for(let i=0;i<6;i++)b.add(box(3.465,.068,.098),i%2?M.black:graphite,x,3.19+i*.083,s*(1.158+i*.039));
    b.add(box(3.643,.088,.11),blue,x,3.697,s*1.32);
    for(const dx of [-1.732,-.58,.58,1.732]){
      b.add(box(.042,.586,.051),graphite,x+dx,3.402,s*1.27,s*.449);
      stud(b,x+dx,3.691,s*1.384);
    }
    for(const dx of [-1.155,0,1.155])
      b.add(box(1.08,.04,.381),ventMaterial(),x+dx,3.89,s*1.155,s*.44);
    // Vertical screens at the end of the long hood.
    b.add(box(.068,1.112,.925),graphite,-9.562,2.207,s*.507);
    b.add(box(.014,1.012,.831),ventMaterial(),-9.604,2.213,s*.507);
    for(let j=0;j<=14;j++) b.add(box(.02,1.03,.012),casting,-9.623,2.215,s*(.095+j*.059));
    b.add(box(.06,1.141,.044),blue,-9.63,2.218,s*.982);

    for(const y of [2.776,2.944,3.214,3.493]) endDisc(b,bolt,-9.578,y,s*.859,.017,.019,6);
    endDisc(b,M.grey,-9.704,3.824,s*.075,.071);
    endDisc(b,M.lens,-9.726,3.824,s*.075,.052);
  }
  b.add(box(.035,.02,1.94),graphite,-9.568,3.135,0);
  for(const fx of [-8.89,-7.75,-6.61])fan(b,fx,4.004,.536);
  b.add(box(.14,.212,.354),M.black,-9.626,3.824,0);
  endDisc(b,edge,-9.618,3.533,0,.096,.126);
  endDisc(b,M.lensRed,-9.699,3.533,0,.065);
  endMark(body,label('WDG4',.68,.221,'white'),-9.576,3.611,-.685);
  endMark(body,label(lv.number,.795,.221,'white'),-9.576,3.611,.685);
}

function frameAndTank(b,blue) {
  b.add(box(20.058,.231,3.024),graphite,0,deck-.119,0);
  b.add(box(20.087,.064,3.05),blue,0,deck-.041,0);
  b.add(box(19.1,.24,1.66),M.black,0,1.318,0);
  // Wide belly tank with rolled lower corners and retaining bands.
  const tank=[[-1.239,1.058],[1.239,1.058],[1.239,.49],[1.193,.32],
    [1.057,.192],[.872,.15],[-.872,.15],[-1.057,.192],[-1.193,.32],[-1.239,.49]];
  b.add(extrude(tank,4.015,.036),graphite,-2.063,0,0,0,PI/2);
  for(const x of [-1.93,-.973,.873,1.829])
    b.add(extrude(tank.map(([u,v])=>[u*1.018,v-.011]),.064,.006),M.dark,x,0,0,0,PI/2);
  for(const s of sides) {
    const z=s*1.476;
    b.add(box(18.76,.087,.124),blue,0,1.398,s*1.361);
    for(const x of [-8.91,-5.1,-3.424,3.424,5.1,8.91])
      b.add(box(.291,.166,.287),casting,x,1.341,s*1.193);
    b.add(box(16.627,.044,.056),edge,-1.325,deck+.011,z);
    // Split reservoirs, battery boxes, pipework and fuel filler.
    for(const x of [-1.01,.91]) {
      b.add(cyl(.177,1.656,24),M.hood,x,1.247,s*1.116,0,0,PI/2);
      for(const dx of [-.704,.704]) b.add(cyl(.185,.052),M.dark,x+dx,1.247,s*1.116,0,0,PI/2);
      for(const dx of [-.831,.831])endDisc(b,casting,x+dx,1.247,s*1.116,.142,.043);
    }
    for(const x of [-2.594,2.493]){
      b.add(box(1.037,.934,1.08),M.dark,x,.843,s*.679);
      b.add(box(.901,.713,.077),casting,x,.811,s*1.235);
      b.add(box(.825,.065,.117),edge,x,1.159,s*1.242);
      for(const dx of [-.318,.318]) for(const y of [.576,1.054])stud(b,x+dx,y,s*1.287);
    }
    // End saddles, seams and fuel tank access hardware.
    for(const u of [-1.921,-.96,.883,1.838]){
      for(const y of [.458,.93]) stud(b,u,y,s*1.283,.016);
      b.add(box(.055,.657,.024),M.hood,u,.713,s*1.276);
    }
    b.add(cyl(.108,.097),casting,.108,.843,s*1.264,PI/2);
    b.add(cyl(.072,.108),M.black,.108,.843,s*1.279,PI/2);
    pipe(b,[[-3.48,1.361,s*1.18],[-3.11,1.24,s*1.29],[-2.998,.54,s*1.288],[-2.6,.407,s*1.215]],.023,M.brass);
    pipe(b,[[3.95,1.362,s*1.14],[3.19,1.227,s*1.3],[3.04,.652,s*1.298],[2.42,.402,s*1.195]],.029,M.rubber);

    // Keep the long top rail just below the lettering, rising at the steps.
    const railY=2.49;
    for(const x of [-8.95,-7.05,-5.1,-3.54,-1.85,-.13,1.36,2.815,4.546,5.852,6.964]){
      rod(b,[x,1.492,z],[x,railY,z],.018,casting);
      b.add(box(.082,.113,.055),edge,x,1.622,z);
    }
    for(const y of [2.057,railY])rod(b,[-9.695,y,z],[6.985,y,z],.017,y===railY?M.yellow:casting);
    pipe(b,[[-9.063,railY,z],[-9.42,2.787,z],[-9.797,2.787,z],[-9.953,2.667,z],[-9.953,2.234,z],[-9.953,1.446,z]],.024,M.yellow);
    for(const x of [-9.841,-9.477,3.03,3.439,6.98])
      rod(b,[x,1.605,z],[x,x<-9?2.779:railY,z],.021,M.yellow);
    for(const x of [-9.492,9.521]){
      b.add(box(.688,.815,.062),graphite,x,.98,s*1.187);
      for(const dx of [-.322,.322])b.add(box(.051,1.003,.307),graphite,x+dx,.937,s*1.329);
      for(const y of [.459,.786,1.111,1.436])b.add(box(.683,.047,.345),casting,x,y,s*1.342);
    }
  }
  rod(b,[-9.953,2.785,-1.465],[-9.953,2.785,1.465],.022,M.yellow);
  for(const z of [-.905,0,.905]) rod(b,[-9.947,1.63,z],[-9.947,2.782,z],.018,graphite);
}

function headstock(b,body,e) {
  // Clipped pilot, opposed diagonal warning bands and service cut-outs.
  const plate=[[-1.478,1.453],[1.478,1.453],[1.478,.412],[1.32,.181],[-1.32,.181],[-1.478,.412]];
  b.add(extrude(plate,.214,.012),graphite,e*(beam-.229),0,0,0,e*PI/2);
  const hazard=decal(1536,173,(c,w,h)=>{
    c.fillStyle='#202124';c.fillRect(0,0,w,h);
    for(const s of sides){
      c.save();c.translate(w/2,0);c.scale(s,1);
      for(let x=12;x<w/2;x+=236){
        c.fillStyle='#e6ae13';c.beginPath();
        c.moveTo(x,0);c.lineTo(x+115,0);c.lineTo(x+207,h);c.lineTo(x+92,h);c.fill();
      }
      c.restore();
    }
  },.301);
  endMark(body,hazard,e*10.045,.342);
  for(const s of sides){
    for(const z of [.301,.635,1.391]) for(const y of [.623,1.313])
      endDisc(b,bolt,e*10.05,y,z*s,.024,.022,6);
    endDisc(b,casting,e*10.498,1.04,s*.978,.263,.049,32);
    endDisc(b,graphite,e*10.527,1.04,s*.978,.239,.024,32);
    endDisc(b,M.hood,e*10.546,1.04,s*.978,.131,.016,28);
    for(const z of [.345,.527]){
      const h=z<.4?.393:.534;
      endDisc(b,M.brass,e*10.105,.964,s*z,.042,.148,8);
      pipe(b,[[e*10.178,.962,s*z],[e*10.218,.754,s*(z-.023)],[e*10.302,h,s*(z-.062)],[e*10.245,h-.061,s*(z-.192)]],.024,M.rubber);
      endDisc(b,edge,e*10.262,h-.054,s*(z-.184),.043,.056,8);
      b.add(box(.049,.091,.035),z<.4?M.stripe:M.brass,e*10.165,1.008,s*z);
    }
    if(e<0){
      b.add(box(.09,.162,.289),M.black,-10.067,1.493,s*.814);
      endDisc(b,M.lensRed,-10.128,1.493,s*.814,.074);
      endDisc(b,M.lensRed,-10.068,1.493,s*1.286,.042);
    }
  }
  b.add(box(.088,.581,.544),M.black,e*10.041,.987,0);
  b.add(box(.131,.413,.468),casting,e*10.114,.986,0);
  // Bake both ends into the same material batches.
  const fittings=new Batch();
  addBuffers(fittings,0,{white:false,y:1.04});
  addCBC(fittings,.039,{reach:.388,y:1});
  const matrix=new THREE.Matrix4().makeRotationY(e<0?PI:0).setPosition(e*(beam-.092),0,0);
  for(const [mat,geos] of fittings.map)for(const geo of geos){
    b.addM(geo,mat,matrix); geo.dispose();
  }
  b.add(box(.159,.339,.154),casting,e*10.535,.999,e*.116);
  b.add(box(.076,.155,.149),casting,e*10.559,.918,-e*.071);
  endDisc(b,M.black,e*10.598,.933,-e*.07,.033,.016,10);
  pipe(b,[[e*10.161,.87,e*.16],[e*10.203,.642,e*.14],[e*10.298,.552,0],[e*10.442,.624,-e*.126],[e*10.472,.833,-e*.107]],.019,edge);
  b.add(cyl(.055,.38,8),edge,e*10.534,1,e*.12);
  endDisc(b,bolt,e*10.623,.967,e*.13,.028,.018,8);
}

// Heavy cast side frames: three raised axle arches and two deep spring pockets.
// Only the wheelsets spin. The casting, axle boxes and brake piping follow the pivot.
function truck(x) {
  const group=new THREE.Group(), b=new Batch(), axles=[-2.038,0,2.038], R=.526;
  b.add(box(5.44,.378,1.717),M.dark,0,1.122,0);
  b.add(box(4.35,.244,1.592),casting,0,1.274,0);
  for(const a of axles) {
    b.add(cyl(.284,1.097,16),M.dark,a+.27,.694,0,PI/2);
    b.add(box(.37,.19,1.39),graphite,a,.846,0);
  }
  b.add(cyl(.538,.191),graphite,0,1.323,0);
  const outline=[[-2.952,.604],[-2.876,.919],[-2.59,1.145],[-2.325,1.187],
    [-1.527,1.167],[-1.26,1.078],[-.792,1.078],[-.491,1.17],[.491,1.17],
    [.792,1.078],[1.26,1.078],[1.527,1.167],[2.325,1.187],[2.59,1.145],[2.876,.919],[2.952,.604]];
  for(const a of [...axles].reverse()){
    outline.push([a+.624,.626],[a+.389,.827],[a+.285,.89],[a-.285,.89],[a-.389,.827],[a-.624,.626]);
    if(a!==axles[0])outline.push([a-.754,.51],[a-1.28,.51]);
  }
  const sideFrame=extrude(outline,.224,.019);
  for(const s of sides) {
    b.add(sideFrame,casting,0,0,s*1.136-.112);
    for(const a of axles) {
      b.add(box(.39,.502,.224),M.dark,a,.655,s*1.119);
      b.add(box(.369,.369,.124),casting,a,R,s*1.261);
      for(const [r,z,m] of [[.183,1.336,graphite],[.149,1.36,edge],[.112,1.386,casting],[.056,1.411,M.grey]])
        b.add(cyl(r,.033,20),m,a,R,s*z,PI/2);
      for(let k=0;k<6;k++)stud(b,a+.125*Math.sin(k*PI/3),R+.125*Math.cos(k*PI/3),s*1.385,.014);
      for(const dir of sides) {
        const u=a+dir*.324;
        b.add(box(.234,.055,.265),M.dark,u,.391,s*1.126);
        b.add(springGeo(.078,.378,5,.023),edge,u,.603,s*1.157);
        b.add(box(.219,.048,.25),graphite,u,.822,s*1.146);
        rod(b,[a+dir*.184,.373,s*1.279],[a+dir*.49,.478,s*1.246],.029,casting);
        stud(b,a+dir*.214,1.046,s*1.276,.025);
        b.add(box(.109,.374,.149),M.dark,a+dir*.56,.42,s*.855,0,0,dir*-.246);
      }
      b.add(box(.424,.068,.283),edge,a,1.193,s*1.083);
      b.add(cyl(.145,.168),graphite,a,1.301,s*1.074);
      b.add(cyl(.184,.041),casting,a,1.373,s*1.076);
    }
    for(const u of [-1.019,1.019]){
      b.add(box(.433,.225,.024),graphite,u,.732,s*1.275);
      b.add(box(.36,.139,.031),M.black,u,.736,s*1.28);
      b.add(box(.025,.157,.038),edge,u,.736,s*1.297);
      for(const dx of [-.295,.295]) stud(b,u+dx,.923,s*1.269,.024);
      b.add(box(.46,.044,.28),casting,u,.49,s*1.17);
      b.add(cyl(.094,.37),M.dark,u,.946,s*1.163,0,0,PI/2);
    }
    for(const a of [-2.583,2.583]){
      b.add(cyl(.13,.292),graphite,a,1.061,s*1.234,0,0,PI/2);
      b.add(cyl(.104,.319),casting,a,1.061,s*1.234,0,0,PI/2);
    }
    pipe(b,[[-2.679,.93,s*1.309],[-1.762,1.118,s*1.309],[0,1.073,s*1.309],[1.762,1.118,s*1.309],[2.679,.93,s*1.309]],.017,M.dark);
    rod(b,[-2.74,.362,s*1.04],[2.74,.362,s*1.04],.023,graphite);
  }
  b.build(group);
  const wheelsets=axles.map(a=>{
    const obj=makeWheelset(R,{gearCase:true});
    obj.position.x=a; group.add(obj); return {obj,R};
  });
  return {group,x,wheelsets,R};
}

export function buildWDG4(liveryId='classic'){
  const lv=WDG4_LIVERIES[liveryId]||WDG4_LIVERIES.classic;
  const group=new THREE.Group(),body=new THREE.Group(),b=new Batch(),paint=finishes(lv);
  group.add(body);
  frameAndTank(b,paint.blue);
  const instruments=buildCab(b,body,lv,paint);
  machinery(b,body,lv,paint);
  for(const s of sides)headstock(b,body,s);
  b.build(body);
  const v=makeVehicle({group,body,bogies:[truck(6.104),truck(-6.104)],length:21.24,mass:126,
    kind:'loco',name:'WDG-4',cab:{x:8.067,y:3.185},height:4.16});
  v.decals=collectDecals(body);
  v.updateInstruments=ph=>{
    const fractions=[Math.abs(ph.v)*3.6/120,ph.notch/8,ph.brakeApplied];
    instruments.forEach((needle,i)=>needle.rotation.x=(Math.min(1,Math.max(0,fractions[i]))-.5)*PI*1.5);
  };
  v.exhaust=new V3(-2.076,4.16,0);
  return v;
}

