// Vande Bharat running gear. Positive X points towards the driving cab.
// The chassis lives on the car shell; axle boxes and side frames turn with the bogies.
import { THREE, V3, PI, Batch, box, cyl, panel, extrude, canvasTex, tubeAlong } from '../lib/util.js';
import { M } from '../lib/materials.js';

const sides = [-1, 1];
// Pivot centres leave clearance for the vestibule steps on the 24 m coach.
export const pivotOffset = driving => driving ? 8.25 : 7.75;
const cabinetLayouts = {
  // centre, width, height, fascia
  DTC: [[-5.04,1.04,.58,2],[-3.43,1.84,.76,0],[-1.8,1.12,.58,1],[.02,2.22,.74,2],
    [1.98,1.34,.69,0],[4.83,1.08,.75,1],[6.06,1.01,.58,0]],
  MC: [[-5.47,.72,.5,2],[-4.32,1.32,.76,0],[-2.22,2.44,.69,1],
    [.34,2.22,.62,2],[2.64,1.92,.74,1],[4.57,1.58,.76,0],[5.71,.51,.49,2]],
  TC: [[-5.6,.63,.49,2],[-4.08,1.93,.74,1],[-2.27,1.28,.57,0],
    [-.18,2.48,.74,2],[1.91,1.37,.65,0],[3.64,1.72,.73,1],[5.406,1.12,.67,0]]
};

// Pack vents, locks, fasteners and hazard motifs into one material for the whole rake.
let plates;
function fascia(style) {
  if (!plates) {
    const map = canvasTex(1536,256,c=>{
      for(let i=0;i<3;i++) {
        c.save(); c.translate(i*512,0);
        const paint=c.createLinearGradient(0,0,0,256);
        paint.addColorStop(0,'#30363d'); paint.addColorStop(.24,'#727983'); paint.addColorStop(1,'#494e55');
        c.fillStyle=paint; c.fillRect(0,0,512,256);
        c.strokeStyle='#a3a9ad'; c.lineWidth=3; c.strokeRect(6,6,500,244);
        if(i===2) {
          for(let k=0;k<10;k++) {
            c.fillStyle='#191e24'; c.fillRect(46,42+17*k,420,10);
            c.fillStyle='#9ba1a7'; c.fillRect(46,41+17*k,420,3);
          }
        } else {
          if(i===1) {
            c.fillStyle='#252b30'; c.fillRect(254,8,5,240);
            c.fillStyle='#afbac3'; c.fillRect(233,98,11,63); c.fillRect(270,98,11,63);
          }
          const x=i===0?256:130;
          c.save(); c.translate(x,0); c.scale(i===0 ? .69:.52,1); c.translate(-x,0);
          c.fillStyle='#ffcd19'; c.beginPath(); c.moveTo(x,72); c.lineTo(x-47,160); c.lineTo(x+47,160); c.fill();
          c.fillStyle='#161c25'; c.beginPath(); c.moveTo(x+3,92); c.lineTo(x-14,128); c.lineTo(x,126);
          c.lineTo(x-3,151); c.lineTo(x+16,115); c.lineTo(x+1,118); c.fill(); c.restore();
        }
        for(const x of [25,487]) for(const y of [26,127,230]){
          c.fillStyle='#25272a'; c.fillRect(x-10,y-9,20,22);
          c.fillStyle='#ebb948'; c.fillRect(x-6,y-6,12,13);
        }
        c.restore();
      }
    });
    plates=new THREE.MeshStandardMaterial({map,metalness:.21,roughness:.52});
  }
  const g=new THREE.PlaneGeometry(1,1), uv=g.attributes.uv;
  for(let i=0;i<4;i++) uv.setX(i,(style+.01+.98*uv.getX(i))/3);
  return g;
}

function addCabinet(b,[x,w,h,style]) {
  const bottom=1.053-h, y=bottom+h/2;
  b.add(box(w,h,2.42),M.dark,x,y,0);
  b.add(box(w+.038,.052,2.51),M.black,x,bottom,0);
  b.add(box(w-.12,.027,1.9),M.hood,x,bottom-.03,0);
  const plate=fascia(style);
  for(const s of sides) {
    const depth=style===2?1.31:1.38;
    b.add(box(w-.042,h-.044,.38),M.grey,x,y,s*(depth-.19));
    b.add(plate,plates,x,y,s*(depth+.003),0,s<0?PI:0,0,w-.08,h-.075,1);
    for(const d of sides) {
      const a=x+d*(w/2-.09);
      b.add(box(.086,.16,.16),M.steel,a,1.012,s*1.24);
      b.add(box(.055,.03,2.48),M.grey,a,bottom-.04,0);
    }
  }
  b.add(plate,plates,x,bottom-.053,0,PI/2,0,0,w-.29,1.08,1);
}

function addSteps(b,x,w) {
  for(const s of sides) {
    b.add(box(w,.70,.12),M.black,x,.738,s*1.245);
    for(const d of sides) b.add(box(.058,.75,.32),M.midGrey,x+d*(w/2-.03),.741,s*1.42);
    for(const y of [.378,.70,1.028]) {
      b.add(box(w,.054,.32),M.grey,x,y,s*1.426);
      b.add(box(w,.026,.026),M.roofGrey,x,y+.01,s*1.59);
    }
    for(const d of [-.23,.23]) b.add(box(.061,.632,.065),M.grey,x+d*w,.714,s*1.34);
  }
}

export function underframe(b,kind,doors) {
  const cab=kind==='DTC', offset=cab ? .5 : 0;
  const center=cab?-.85:0, length=cab?21.69:23.42;
  // Deep webs behind the equipment, longitudinal rails and transverse bearers.
  b.add(box(length,.18,2.84),M.dark,center,1.018,0);
  b.add(box(12.67,.5,1.87),M.black,offset,.737,0);
  for (const s of sides) {
    b.add(box(length,.098,.134),M.hood,center,1.035,1.475*s);
    b.add(box(length,.037,.15),M.midGrey,center,1.089,s*1.486);
    b.add(box(12.52,.135,.102),M.dark,offset,.496,s*1.04);
    for(const [y,z,r,m] of [[.898,1.392,.04,M.black],[.96,1.424,.021,M.steel],[.56,.98,.036,M.grey]]){
      b.add(cyl(r,12.32,8),m,offset,y,s*z,0,0,PI/2);
    }
    for(let i=-5;i<=5;i++) b.add(box(.064,.121,.068),M.midGrey,offset+i*1.13,.93,s*1.41);
    for(const x of [-pivotOffset(cab)+offset,pivotOffset(cab)+offset]) {
      b.add(box(3.67,.204,.635),M.black,x,.827,s*.3175);
      b.add(box(3.56,.119,.145),M.grey,x,.943,s*1.25);
    }
  }
  for(let i=-5;i<=5;i++) b.add(box(.094,.126,2.83),M.grey,offset+i*1.154,.934,0);
  for(const pack of cabinetLayouts[kind] || cabinetLayouts.MC) addCabinet(b,pack);
  // Air reservoirs strapped into the gaps and pipes running below the cabinets.
  for(const x of cab?[-10.46,3.67]:[-10.98,10.98]){
    for (const s of sides) {
      b.add(cyl(.232,.986,16),M.grey,x,.691,s*.819,0,0,PI/2);
      for(const d of sides) {
        b.add(cyl(.25,.058,16),M.midGrey,x+d*.32,.691,s*.819,0,0,PI/2);
        b.add(cyl(.14,.1,10),M.dark,x+d*.5,.691,s*.819,0,0,PI/2);
      }
    }
  }
  for(const s of sides) {
    for(let i=0;i<2;i++){
      const z=s*(1.08+.091*i);
      for(const [x0,x1] of [[-6,-4.72],[-4.72,4.72],[4.72,6]]) {
        const h=x=>Math.abs(x)>5 ? .5:.328;
        b.rod(new V3(offset+x0,h(x0),z),new V3(offset+x1,h(x1),z),.024,i?M.grey:M.steel,6);
      }
    }
    for(let i=-3;i<=3;i++) b.add(box(.059,.23,.223),M.dark,offset+i*1.91,.374,s*1.124);
    for(const x of [-5.05,-2.96,2.8,5.15]){
      b.add(box(.108,.102,.201),M.grey,offset+x,.912,s*1.427);
      b.add(box(.043,.043,.017),M.brass,offset+x,.919,s*1.539);
    }
    if(cab) {
      b.add(box(1.72,.43,1.81),M.hood,-10.692,.83,0);
      b.add(box(1.558,.106,.264),M.grey,-10.702,.868,s*1.225);
      b.add(tubeAlong([new V3(-10.81,.627,s*1.33),new V3(-10.29,.469,s*1.32),new V3(-9.682,.819,s*1.255)],.038,7,5),M.black);
      b.add(box(.872,.56,.57),M.dark,-10.855,.739,s*1.165);
      b.add(box(.803,.409,.052),M.grey,-10.855,.741,s*1.465);
      b.add(cyl(.078,.075,10),M.midGrey,-10.855,.734,s*1.50,PI/2);
      b.add(box(.78,.277,1.04),M.dark,10.28,.843,s*.574);
    }
  }
  for(const s of sides) {
    for(const z of [.67,.785]){
      b.add(cyl(.027,12,6),M.midGrey,offset,.273,s*z,0,0,PI/2);
    }
    for(let i=-3;i<=3;i++) b.add(box(.084,.146,.544),M.grey,offset+i*1.8,.325,s*.846);
  }
  for(const x of doors) addSteps(b,x,cab?1.01:1.246);
}

// Gangway recess with a glazed inner door, corrugated seal and flexible connections.
export function gangway(b,end,base,glass,glazedPanel) {
  const f=end, yaw=f*PI/2;
  b.add(box(.158,2.54,1.62),M.rubber,f*11.823,2.426,0);
  b.add(box(.078,2.271,1.089),M.steel,f*11.936,2.348,0);
  b.add(box(.033,2.187,.994),base,f*11.967,2.346,0);
  b.add(panel(.45,.91,.085),M.black,f*11.987,2.65,0,0,yaw);
  b.add(glazedPanel(.391,.84,.065),glass,f*11.99,2.65,0,0,yaw);
  b.add(box(.028,.171,.034),M.steel,f*11.982,2.04,.385);
  b.add(box(.175,.068,1.37),M.midGrey,f*11.886,1.17,0);
  for(let k=0;k<4;k++) {
    const x=f*(11.786+k*.059);
    for(const s of sides) b.add(cyl(.084,2.508,8),k===3?M.dark:M.rubber,x,2.402,s*.812);
    b.add(cyl(.091,1.725,8),M.rubber,x,3.648,0,PI/2);
  }
  b.add(box(.38,.321,.42),M.dark,11.808*f,.786,0);
  b.add(box(.17,.186,1.87),M.black,11.74*f,.984,0);
  for(const s of sides) {
    b.add(box(.05,.206,.286),M.grey,f*11.766,1.42,s*1.21);
    b.add(box(.032,.134,.208),M.lensRed,f*11.796,1.42,s*1.21);
    b.add(box(.03,.282,.204),M.midGrey,f*11.773,1.753,s*1.21);
    b.add(cyl(.052,.058,10),M.black,f*11.791,1.777,s*1.21,0,0,PI/2);
    // Rubber skirts and raised ribs alongside the inner gangway.
    b.add(box(.236,2.598,.126),M.rubber,f*11.867,2.467,s*1.429);
    for(let i=0;i<4;i++) {
      const x=f*(11.775+i*.059);
      b.add(cyl(.036,2.564,8),M.dark,x,2.462,s*1.491);
      b.add(cyl(.036,1.18,8),M.dark,x,3.717,s*.925,PI/2);
    }
    for(const y of [1.272,2.08,3.379])b.add(box(.04,.069,.146),M.steel,f*11.757,y,s*1.067);
    b.add(box(.066,.228,.148),M.steel,f*11.927,.779,s*.276);
    b.add(cyl(.038,.115,8),M.brass,f*11.921,.781,s*.281,0,0,PI/2);
    b.add(cyl(.142,.217,12),M.dark,f*11.857,.887,s*1.23,0,0,PI/2);
    b.add(cyl(.086,.03,10),M.grey,f*11.967,.887,s*1.23,0,0,PI/2);
    b.add(box(.093,.135,.089),M.yellow,f*11.884,.758,s*.538);
    b.add(tubeAlong([new V3(11.87*f,.77,.54*s),new V3(11.87*f,.443,.81*s),new V3(11.75*f,.49,1.10*s),new V3(11.44*f,.897,1.24*s)],.034,9,5),M.black);
    b.add(tubeAlong([new V3(11.448*f,3.85,.56*s),new V3(11.762*f,4.144,.56*s),new V3(11.934*f,3.683,.56*s)],.053,8,6),M.rubber);
  }
}

export function bogieDetails(bg) {
  const b=new Batch();
  // One swept casting around both journal boxes. The lip and bolt heads
  // remain distinct at the scale of the trackside camera.
  const outline=[[0,.654],[.315,.675],[.772,.886],[1.58,.886],[1.795,.733],[1.72,.612],[1.33,.678],[1.08,.672],[.818,.614],[.486,.374],[0,.342]];
  const beam=extrude([...outline,...outline.slice(1,-1).reverse().map(([x,y])=>[-x,y])],.119,0);
  for(const s of sides) {
    b.add(beam,M.hood,0,0,s*1.22-.0595);
    b.add(box(.78,.116,.24),M.grey,0,.358,1.225*s);
    b.add(box(.51,.213,.182),M.midGrey,0,.52,1.282*s);
    b.add(box(.321,.134,.046),M.dark,0,.516,1.389*s);
    for(const d of sides) {
      const pt=(x,y)=>new V3(d*x,y,s*1.302);
      b.add(box(.152,.062,.242),M.steel,d*.34,.926,1.20*s);
      b.add(cyl(.083,.047,12),M.midGrey,d*.194,.52,s*1.381,PI/2);
      b.rod(pt(.16,.669),pt(.341,.937),.032,M.midGrey,6);
      b.rod(pt(.341,.937),pt(.536,.761),.032,M.midGrey,6);
      b.rod(pt(.304,.46),pt(.906,.722),.026,M.midGrey,6);
      b.rod(pt(.941,.694),pt(1.764,.694),.031,M.dark,6);
      for(const [x,y] of [[.49,.535],[.812,.759],[1.63,.734]])b.add(cyl(.031,.04,6),M.brass,d*x,y,s*1.292,PI/2);
      b.add(tubeAlong([pt(.677,.726),pt(.719,.52),pt(.897,.372),pt(1.267,.373)],.019,8,5),M.midGrey);
      b.add(box(.953,.066,.127),M.grey,d*1.257,.878,s*1.236);
      for(const dx of [-.297,.297]){
        const ax=d*(1.28+dx);
        b.add(cyl(.086,.227,8),M.black,ax,.545,s*1.186);
        for(let i=0;i<4;i++)b.add(cyl(.091,.022,8),M.midGrey,ax,.464+i*.053,s*1.186);
      }
    }
  }
  for(const {obj,R} of bg.wheelsets) {
    const wheel=new Batch(), x=obj.position.x;
    for(const s of sides) {
      wheel.add(new THREE.RingGeometry(R-.042,R-.006,36),M.roofGrey,0,0,s*.922,0,s<0?PI:0);
      wheel.add(new THREE.RingGeometry(R-.076,R-.049,36),M.grey,0,0,s*.91,0,s<0?PI:0);
      b.add(box(.362,.263,.188),M.dark,x,R,1.191*s);
      for(const [r,z,m] of [[.178,1.292,M.black],[.146,1.319,M.midGrey],[.117,1.346,M.grey],[.089,1.37,M.steel]]) {
        b.add(cyl(r,.039,16),m,x,R,s*z,PI/2);
      }
      for(let i=0;i<6;i++) {
        const angle=PI*i/3;
        b.add(cyl(.016,.022,6),M.roofGrey,x+.117*Math.cos(angle),R+.117*Math.sin(angle),s*1.371,PI/2);
      }
      for(const d of sides)b.rod(new V3(x+.14*d,R,s*1.28),new V3(x+.275*d,.7,s*1.28),.036,M.grey,6);
    }
    wheel.build(obj);
  }
  b.build(bg.group);
}
