// Exterior fittings for the LHB family. +X points toward the locomotive.
// The flat side extends up to the eaves, leaving room for the route board.
import { THREE, Batch, PI, V3, FONT, box, cyl, panel, tubeAlong, canvasTex, flagDraw, rng, lerp, extrude } from '../lib/util.js';
import { M, LIT, liveryMaterial, bands, oneSided } from '../lib/materials.js';
import { prismShell } from '../lib/shell.js';
import { bogieFIAT } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { addDestinationPlates } from './coachBoards.js';
import { roofForm, roofMaterial, endMaterial, roofRibs, roofUnit, warningBoard, grime } from './roof.js';

const W = 1.62, L = 11.77, EAVE = 3.42, sides = [-1,1];
const types = {
  AC1: ['प्रथम वातानुकूलित','AC FIRST CLASS','H1'],
  AC2: ['वातानुकूलित २ टियर','AC TWO TIER','A1'],
  AC3: ['वातानुकूलित ३ टियर','AC THREE TIER','B1'],
  GEN: ['द्वितीय श्रेणी','SECOND CLASS','GS'],
  SL: ['शयनयान','SLEEPER','S1'],
  PC: ['पैंट्री कार','PANTRY CAR','PC'],
  SLR: ['सामान','LUGGAGE','SLR'],
  EOG: ['जनरेटर यान','POWER CAR','EOG'],
  EC: ['अनुभूति श्रेणी','EXECUTIVE CLASS','E1'],
  CC: ['वातानुकूलित कुर्सी यान','AC CHAIR CAR','C1'],
};
const standard = (color,metalness=.18) => new THREE.MeshStandardMaterial({color,metalness,roughness:.48,side:THREE.DoubleSide});
const silver = oneSided(standard(0xa0a6ab,.24)), graphite = oneSided(standard(0x45474a,.2)), trim = oneSided(standard(0x73777b,.26));
const dusty = new THREE.MeshStandardMaterial({color:0x5d5850,roughness:.88,metalness:.08});
const frost = standard(0xabc8ce), enamel = standard(0x802912), hazard = standard(0xffb912);
// Three-tier coaches need headroom: their roof stands 21 cm higher between the end sections.
const forms = new Map();
function form(kind) {
  const high = kind==='AC3', key = high?'high':'low';
  if(!forms.has(key)) {
    const f = roofForm({L,W,y0:EAVE,rise:4.04-EAVE,hump:high?{h:.21,half:8.02,run:.52}:null});
    const foot=[[W,1.48],[W,1.4],[1.54,1.21],[1.51,1.15]];
    f.parts=[f.shell(),f.cap(L,foot),f.cap(-L,foot)];
    forms.set(key,f);
  }
  return forms.get(key);
}
let shell;
function shellGeometry() {
  if (shell) return shell;
  const half = [[1.51,1.15],[1.54,1.21],[W,1.4],[W,1.48],[W,EAVE]];
  shell = [...prismShell(half.map(([z,y])=>[-z,y]),-L,L,1.15,4.03,{caps:false}),...prismShell([...half].reverse(),-L,L,1.15,4.03,{caps:false})];
  for (const g of shell) g.userData.shared = true;
  return shell;
}

// Paint operations are cached by livery, independently of coach numbering.
const paintCache = new Map();
function paint(livery, lv, kind) {
  const utility = kind === 'SLR' || kind === 'EOG', general = kind === 'GEN';
  const single = kind === 'AC1' || kind === 'PC';
  const key = utility ? 'utility' : livery + (general ? '-gs' : single ? '-single' : '');
  if (!paintCache.has(key)) paintCache.set(key, (g,w,h,Y) => {
    const px = x => (x+L)*w/(2*L);
    if (utility) {
      bands(g,w,Y,'#a4abb0',[[3.16,3.48,'#b32029'],[1.78,2.07,'#1f62a4']]);
    } else {
      if (livery === 'rajdhani') bands(g,w,Y,'#9e2227',[]);
      else {
        // Extend alternate vinyl patterns to the higher eaves.
        lv.draw(g,w,h,y=>Y(1.15+(y-1.15)*1.155));
      }
      bandsOver(g,w,Y,1.15,1.82,'#969da3');
      for (const e of sides) {
        g.fillStyle='#969da3'; g.beginPath();
        g.moveTo(px(e*L),Y(3.42)); g.lineTo(px(e*10.07),Y(1.82)); g.lineTo(px(e*L),Y(1.82)); g.fill();
        if (general) {
          g.fillStyle='#ffcf15';
          for (let j=0;j<8;j++) {
            const x=11.65-.174*j;
            g.beginPath();
            for(const [u,v] of [[x,3.48],[x-.072,3.48],[x-.48,3.0],[x-.408,3.0]]) g.lineTo(px(e*u),Y(v));
            g.fill();
          }
          g.strokeStyle='#0d89d5'; g.lineWidth=h*.036;
          g.beginPath();
          for (const [x,y] of [[0,1.746],[5,1.746],[5.32,1.46],[9.13,1.46]]) g.lineTo(px(e*x),Y(y));
          g.stroke();
        }
      }
    }
    bandsOver(g,w,Y,3.405,4.03,'#8d9296');
    bandsOver(g,w,Y,1.15,1.36,'#6c7074');
    bandsOver(g,w,Y,3.392,3.41,'#535b64');
    // Rolled seams, keeper plates and light staining along the solebar.
    const rand=rng(919);
    for (let i=0;i<92;i++) {
      const x=px(-11.6+i*.255);
      g.fillStyle='#181d244d'; g.fillRect(x,Y(1.33),2,3);
      g.fillStyle='#fff7df85'; g.fillRect(x,Y(1.33),2,1);
      if(i%5===0) {
        g.fillStyle='#1a151929'; g.fillRect(x,Y(3.424),5,9);
        g.fillStyle='#fff7df65'; g.fillRect(x+1,Y(3.42),2,4);
      }
      g.fillStyle='rgba(83,46,19,.06)';
      g.fillRect(x,Y(1.3),rand()*5,rand()*19);
    }
    for (const e of sides) {
      if(general || utility) { g.fillStyle='#ffbd11'; g.fillRect(px(e*11.71)-4,Y(3.47),8,Y(1.36)-Y(3.47)); }
      if(utility ? e>0 : !single || e<0) {
        g.save(); g.translate(px(e*10.5)-13,Y(3.3)); g.scale(.204,.394); flagDraw(g,128,76); g.restore();
      }
    }
    grime(g,w,Y,1.15,3.42);
    g.fillStyle='#d9a21c'; for(const e of sides) g.fillRect(px(e*11.72)-6,Y(3.4),12,Y(1.4)-Y(3.4)); // yellow edge at the couplings
  });
  return liveryMaterial(1.15,4.03,paintCache.get(key),{clearcoat:.3,rough:.44,cache:true,closed:true});
}
function bandsOver(g,w,Y,a,b,color) { g.fillStyle=color; g.fillRect(0,Y(b),w,Y(a)-Y(b)); }

// Map a cropped rectangle of a shared texture onto a rounded panel.
function mappedPanel(w,h,r,u=0,v=0,du=1,dv=1) {
  const geo=panel(w,h,r), {position:p,uv}=geo.attributes;
  for(let i=0;i<p.count;i++) uv.setXY(i,u+(p.getX(i)/w+.5)*du,v+(p.getY(i)/h+.5)*dv);
  return geo;
}

const glazing = new Map();
function glass(style) {
  if (!glazing.has(style)) {
    const tex = canvasTex(768,128,(g,w,h)=>{
      const rand=rng(137);
      for(let i=0;i<3;i++) {
        const x0=256*i;
        const reflection=g.createLinearGradient(x0,0,x0+24,h);
        reflection.addColorStop(0,'#080e14'); reflection.addColorStop(.43,'#2c414a');
        reflection.addColorStop(.72,'#111c25'); reflection.addColorStop(1,'#091215');
        g.fillStyle=reflection; g.fillRect(x0,0,256,h);
        // Pleats are part of the smoked glass surface texture.
        const gap = style==='generalGlass' ? 132 : style==='sleeper' ? [57,92,106][i] : style==='general' ? 130 : [8,36,0][i];
        for (let x=0;x<256;x++) {
          if (Math.abs(x-126)<gap) continue;
          const k=.58+.21*Math.cos(x*.39)+.12*Math.sin(x*.77)+rand()*.09;
          const rgb = style==='sleeper' ? [75,109,142] : style==='first' ? [30,44,44] : [30,42,46];
          g.fillStyle='rgb('+rgb.map(c=>Math.round(c*k)).join(',')+')'; g.fillRect(x0+x,0,1,h);
        }
        const glaze=g.createLinearGradient(x0,0,x0,h);
        glaze.addColorStop(0,'#000915c8'); glaze.addColorStop(.28,'#31424c18');
        glaze.addColorStop(.79,'#00000005'); glaze.addColorStop(1,'#00051088');
        g.fillStyle=glaze; g.fillRect(x0,0,256,h);
        g.fillStyle='#ffffff10'; g.beginPath();g.moveTo(x0,9);g.lineTo(x0+255,9);g.lineTo(x0+255,29);g.lineTo(x0,59);g.fill();
      }
    });
    const m=new THREE.MeshPhysicalMaterial({map:tex,clearcoat:1,roughness:.2,clearcoatRoughness:.11,
      emissiveMap:tex,emissive:0xffdbae,emissiveIntensity:0});
    m.userData.litScale=2.1; LIT.add(m); glazing.set(style,m);
  }
  return glazing.get(style);
}

export function pane(b,s,x,y,w,h,style,i,halfWidth=W,frame=null) {
  const z=s*halfWidth, ry=s<0?PI:0;
  b.add(panel(w+.105,h+.115,.146),frame||M.rubber,x,y,z+s*.009,0,ry);
  b.add(panel(w+.043,h+.044,.114),frame?M.rubber:graphite,x,y,z+s*.016,0,ry);
  b.add(mappedPanel(w,h,.096,(i%3)/3+.004,0,.325,1),glass(style),x,y,z+s*.022,0,ry);
  b.add(box(w-.12,.018,.026),M.black,x,y-h/2-.022,z+s*.024);
  if (style==='general' || style==='sleeper') {
    for(const dx of [-.23,.23]) b.add(box(.022,h,.025),M.black,x+dx,y,z+s*.035);
    for(let j=-2;j<=2;j++) b.add(box(w+.025,.018,.019),trim,x,y+j*h/5,z+s*.046);
  }
}
function vent(b,s,x,y,w,h,slats,light=false) {
  b.add(panel(w+.085,h+.085,.054),M.rubber,x,y,s*(W+.01),0,s<0?PI:0);
  for(let j=0;j<slats;j++) b.add(box(w,h/slats*.48,.043),light?silver:graphite,x,y-h/2+(j+.5)*h/slats,s*(W+.034),s*.34);
  b.add(box(.034,h,.029),trim,x,y,s*(W+.061));
}
export function door(b,s,x,finish,utility,halfWidth=W) {
  const z=s*halfWidth, ry=s<0?PI:0;
  b.add(box(1.034,2.18,.058),M.dark,x,2.341,z-s*.022);
  b.add(box(.895,2.016,.035),finish,x,2.314,z+s*.005);
  b.add(box(1.15,.045,.12),graphite,x,3.38,z+s*.044);
  b.add(panel(.524,1.008,.115),M.rubber,x,2.63,z+s*.029,0,ry);
  b.add(panel(.452,.928,.084),M.glass,x,2.63,z+s*.036,0,ry);
  b.add(box(.042,.18,.046),silver,x-.32,2.00,z+s*.048);
  b.add(box(.13,.025,.038),silver,x-.275,2.061,z+s*.082);
  b.add(box(.94,.056,.26),silver,x,1.26,z-s*.05);
  for (const e of sides) {
    const dx=x+e*.586;
    b.add(cyl(.021,1.58,7),utility ? hazard : silver,dx,2.328,z+s*.094);
    for(const y of [1.538,3.118]) b.add(box(.052,.054,.119),trim,dx,y,z+s*.049);
    b.add(box(.042,.86,.203),utility ? hazard : graphite,x+e*.422,.821,z-s*.119);
    for(const y of [1.51,2.01,2.98]) b.add(box(.056,.09,.046),graphite,x+e*.467,y,z+s*.034);
  }
  for(const y of [.444,.716,.988]) b.add(box(.87,.044,.27),utility ? hazard : trim,x,y,z-s*.096);
}

const finishes = new Map();
export function doorPaint(livery) {
  if (!finishes.has(livery)) finishes.set(livery,standard(({
    shatabdi:0x548fc3, duronto:0xe4ad17, garibrath:0x206a31, humsafar:0x183d83,
    tejas:0xa54418, icfblue:0x1f3564, icfbrown:0x793d24, eog:0x939ba8
  })[livery] || 0x9c1f24));
  return finishes.get(livery);
}

function roof(b,kind) {
  const f=form(kind), mat=roofMaterial(), plain=['SL','GEN','SLR'].includes(kind);
  for(const e of sides) {
    b.add(f.rim(e*(L-.01),.022),mat);
    b.add(box(2*L+.02,.05,.045),mat,0,EAVE+.005,e*(W+.008));       // gutter
    b.add(box(2*L-.1,.012,.05),M.dark,0,EAVE+.032,e*(W-.012));
  }
  if(plain) {
    roofRibs(b,f,mat,10.6);
    for(let i=-3;i<=3;i++) for(const s of sides) {                 // low mushroom ventilators
      const x=i*2.97+s*.6, z=s*.62, y=f.top(x,z);
      b.add(cyl(.12,.1,12),mat,x,y+.03,z);
      b.add(cyl(.2,.05,14,.23),mat,x,y+.1,z);
    }
    for(const x of [-10.7,-9.9,9.9,10.7]) { b.add(cyl(.24,.05,16),mat,x,f.top(x,0)+.02,0); b.add(box(.3,.02,.05),trim,x,f.top(x,0)+.05,0); } // water tank lids
    return;
  }
  const power=kind==='EOG', pantry=kind==='PC';
  const units=power ? [-7.4,-3.6,3.6,7.4] : pantry ? [-9.72,-2.2,3.35,9.72] : [-9.72,9.72];
  if(!power && !pantry) {
    roofRibs(b,f,mat,7.75);
    for(const e of sides) for(const s of sides) {                  // fresh-air louvres in the shoulder of the roof
      const x=e*10.98, z=s*1.17, y=f.top(x,z), tilt=s*.52;
      b.add(box(.62,.03,.34),mat,x,y+.004,z,tilt);
      for(let j=-3;j<=3;j++) b.add(box(.022,.02,.27),M.dark,x+j*.075,y+.024,z,tilt);
    }
  }
  for(const x of units) roofUnit(b,f,mat,x,power||pantry?1.7:2.05);
  if (power || pantry) for (const x of power ? [-1.36,1.36] : [-5.45,.34,6.16]) {
    b.add(cyl(.18,.2,12),dusty,x,4.09,.15);
    b.add(cyl(.23,.051,14,.185),M.dark,x,4.2,.15);
  }
}

// Battery boxes, compressor cases, paired reservoirs and longitudinal air pipes.
export function underframe(b,kind,halfLength=L) {
  b.add(box(2*halfLength-.12,.168,2.95),M.dark,0,1.083,0);
  const power = kind==='EOG';
  for (const s of sides) {
    b.add(box(2*halfLength-.18,.108,.075),graphite,0,1.12,s*1.483);
    for (const z of [.64,1.02]) b.add(cyl(.028,2*halfLength-.4,6),M.dark,0,.954,s*z,0,0,PI/2);
    const packs = power ? [[-3.97,1.76,.56],[-.99,3.79,.64],[1.98,1.74,.52],[4,1.94,.621]]
      : [[-4.45,1.18,.45],[-1.02,1.84,.597],[.94,1.77,.54],[4.29,1.36,.51]];
    for(const [x,w,h] of packs) {
      const xx=x*s, y=.997-h/2;
      b.add(box(w,h,.756),graphite,xx,y,s*.968);
      b.add(box(w-.06,h-.064,.036),kind==='PC'?trim:M.grey,xx,y,s*1.356);
      b.add(box(.018,h-.07,.018),M.dark,xx,y,s*1.383);
      b.add(box(w+.052,.042,.82),M.dark,xx,y-h/2,s*.968);
      for(const e of sides) {
        for(const yy of [-1,1]) b.add(box(.036,.038,.022),M.brass,xx+e*(w*.5-.104),y+yy*(h*.5-.094),s*1.382);
        b.add(box(.08,.029,.029),silver,xx+e*.119,y+.02,s*1.388);
      }
    }
    if(!power) for(const x of [-2.93,2.67]) {
      b.add(cyl(.244,1.332,14),M.dark,x*s,.73,s*.966,0,0,PI/2);
      for(const dx of [-.464,.464]) b.add(cyl(.256,.058,14),trim,x*s+dx,.73,s*.966,0,0,PI/2);
    }
    for(const e of sides) {
      const x=e*(halfLength-.549);
      b.add(box(.733,.425,.53),trim,x,.776,s*1.065);
      b.add(box(.657,.35,.027),silver,x,.776,s*1.332);
      b.add(box(.088,.028,.039),M.dark,x,.776,s*1.357);
    }
  }
  for(let i=-5;i<=5;i++) b.add(box(.084,.108,2.86),graphite,i*1.94,.997,0);
}

function bogie(dir) {
  const bg=bogieFIAT({dir}), b=new Batch();
  const frame=extrude([[-1.68,.7],[-1.47,.831],[-.802,.84],[-.51,.61],[.51,.61],[.802,.84],[1.47,.831],[1.68,.7],[1.51,.667],[.882,.686],[.59,.382],[-.59,.382],[-.882,.686],[-1.51,.667]],.088,.012);
  for(const s of sides) {
    b.add(frame,dusty,0,0,s*1.197-.044);
    for(const e of sides) {
      const x=e*1.28;
      b.add(cyl(.166,.183,12),graphite,x,.455,s*1.184,PI/2);
      b.add(cyl(.115,.066,14),dusty,x,.455,s*1.294,PI/2);
      b.add(cyl(.084,.034,14),trim,x,.455,s*1.334,PI/2);
      b.rod(new V3(e*.46,.63,s*1.262),new V3(e*.7,1.04,s*1.262),.036,trim);
      b.rod(new V3(e*.54,.774,s*1.262),new V3(e*.7,1.04,s*1.262),.054,graphite);
      for(const dx of [-.167,.167]) b.add(box(.043,.04,.024),M.brass,x+dx,.747,s*1.25);
    }
    b.add(box(.82,.059,.181),dusty,0,.462,s*1.219);
    b.add(cyl(.062,.783,9),graphite,0,.603,s*1.254,0,0,PI/2);
  }
  b.build(bg.group);
  return {...bg,x:-dir*7.52};
}

function ends(b,tail) {
  for (const e of sides) {
    const x=e*L, last=tail && e<0;
    b.add(box(.06,2.152,1.345),trim,x+e*.026,2.367,0);
    b.add(box(.03,.26,.5),trim,x+e*.012,3.74,0);
    for(let j=0;j<6;j++) b.add(box(.03,.018,.45),M.dark,x+e*.026,3.645+j*.038,0);
    b.add(new THREE.PlaneGeometry(.3,.3),warningBoard(),x+e*.02,2.98,-e*1.16,0,e*PI/2);
    b.add(box(.032,2.095,1.272),silver,x+e*.066,2.367,0);
    if (last) {
      for(const a of [-.616,.616]) b.add(box(.041,1.287,.121),hazard,x+e*.103,2.738,0,a);
      b.add(box(.101,.236,.236),M.dark,x+e*.117,1.94,0);
      b.add(cyl(.092,.091,20),M.lensRed,x+e*.192,1.94,0,0,0,PI/2);
      b.add(cyl(.048,.023,16),M.lensRed,x+e*.245,1.94,0,0,0,PI/2);
    } else {
      b.add(box(.024,2.08,.016),M.dark,x+e*.088,2.367,0);
      for(const s of sides) {
        b.add(panel(.411,.899,.085),M.rubber,x+e*.091,2.734,s*.31,0,e*PI/2);
        b.add(panel(.359,.847,.057),M.glass,x+e*.099,2.734,s*.31,0,e*PI/2);
        b.add(box(.412,2.288,.177),M.rubber,x+e*.214,2.393,s*.785);
        for(let k=0;k<5;k++) b.add(box(.039,2.267,.208),M.black,x+e*(.063+k*.08),2.393,s*.785);
        b.add(cyl(.105,2.247,10),M.dark,x+e*.392,2.393,s*.783);
      }
      b.add(box(.416,.211,1.692),M.rubber,x+e*.21,3.51,0);
      b.add(cyl(.117,1.814,12),M.black,x+e*.39,3.488,0,PI/2);
      b.add(box(.413,.055,1.34),graphite,x+e*.208,1.278,0);
    }
    for(const s of sides) {
      b.add(box(.036,.47,.272),trim,x+e*.028,1.644,s*1.095);
      for (let j=0;j<4;j++) b.add(box(.011,.016,.183),graphite,x+e*.053,1.534+j*.062,s*1.095);
      for (const y of [1.277,2.155,3.206]) b.add(box(.051,.1,.08),silver,x+e*.042,y,s*1.48);
    }
    b.add(box(.427,.19,.232),graphite,x+e*.225,1.005,0);
    b.add(box(.211,.256,.312),M.dark,x+e*.381,1.016,0);
    b.add(box(.12,.218,.113),trim,x+e*.456,1.047,.112);
    for(const s of sides) {
      b.add(box(.114,.257,.294),M.dark,x+e*.1,1.045,s*1.031);
      b.add(cyl(.169,.11,16),graphite,x+e*.198,1.045,s*1.031,0,0,PI/2);
      b.add(cyl(.142,.035,16),trim,x+e*.25,1.045,s*1.031,0,0,PI/2);
      b.add(box(.075,.146,.135),hazard,x+e*.123,.974,s*.487);
      b.add(box(.051,.048,.118),M.stripe,x+e*.173,1.021,s*.487);
      b.add(tubeAlong([new V3(x+e*.13,.968,s*.487),new V3(x+e*.268,.433,s*.599),
        new V3(x+e*.236,.368,s*.864),new V3(x+e*.08,.847,s*1.061)],.033,12,6),M.rubber);
      b.add(cyl(.019,1.012,6),trim,x+e*.061,2.125,s*1.295);
      for(const y of [1.619,2.631]) b.add(box(.088,.081,.065),graphite,x+e*.045,y,s*1.295);
    }
  }
}

// One atlas and one draw for class lettering, running number, roundel
// and coach-position tag, including both sides with outward-facing UVs.
function markings(body,kind,code,number,ink) {
  const [hi,en] = types[kind], utility = kind==='SLR' || kind==='EOG';
  const tex = canvasTex(2048,128,(g,w,h)=>{
    g.fillStyle=ink; g.textAlign='center'; g.textBaseline='middle';
    g.font='800 78px '+FONT.dev; g.fillText(hi,362,69,702);
    g.font='700 94px '+FONT.bar; g.fillText(en,1052,64,624);
    g.fillText(number+'/C',1550,64,340);
    g.fillStyle='#69300e'; g.fillRect(1736,0,172,h);
    g.fillStyle='#ffca19'; g.fillRect(1741,5,162,h-10);
    g.fillStyle='#1b1511'; g.font='800 102px '+FONT.bar; g.fillText(code,1822,66,149);
    for(const [radius,c] of [[62,'#fff6c9'],[56,'#dc2a26'],[38,'#fff5dd'],[26,'#f8af15'],[13,'#154b77']]) {
      g.fillStyle=c;g.beginPath();g.arc(1980,64,radius,0,2*PI);g.fill();
    }
    g.fillStyle='#fff9c0';
    for(let k=0;k<24;k++) g.fillRect(1978+Math.cos(k*PI/12)*47,62+Math.sin(k*PI/12)*47,4,4);
  });
  const m = new THREE.MeshStandardMaterial({map:tex,transparent:true,depthWrite:false,roughness:.53});
  m.userData.own=true;
  const b=new Batch();
  for(const s of sides) {
    const put=(a,len,w,h,x,y,z=.028)=>b.add(mappedPanel(w,h,.003,a/2048,0,len/2048,1),m,x,y,s*(W+z),0,s>0?0:PI);
    const y=utility ? 2.75:3.192;
    put(0,724,utility?2.16:3,.417,utility?-3.53:-4.43,y);
    put(732,640,utility?2.258:2.736,.404,utility?-3.53:5.023,utility?2.387:y);
    put(1372,356,1.508,.406,utility?7.994:-7.91,utility?2.929:y);
    put(1736,172,.396,.306,tagX(kind),2.825,.055);
    put(1916,128,.402,.402,0,1.584,.019);
  }
  for(const child of b.build(body,{cast:false})) {child.renderOrder=3; child.name='Coach markings';}
}

function tagX(kind) {
  if(kind==='AC2' || kind==='AC3') return 1.143;
  if(kind==='GEN'||kind==='SL') return .824;
  if(kind==='PC') return -.322;
  return 0;
}

function fittings(kind,livery,tail,doors) {
  const b=new Batch(), utility=kind==='SLR'||kind==='EOG';
  const barred=kind==='GEN'||kind==='SL', first=kind==='AC1';
  for (const s of sides) {
    for(const x of doors) {
      door(b,s,x,utility ? silver : doorPaint(livery),utility);
      if(!utility) {
        const ex=Math.sign(x)*10.985;
        b.add(panel(.736,.974,.092),M.rubber,ex,2.571,s*(W+.012),0,s<0?PI:0);
        b.add(panel(.639,.601,.055),frost,ex,2.432,s*(W+.021),0,s<0?PI:0);
        vent(b,s,ex,2.907,.612,.231,5);
      }
    }
    if (utility) {
      b.add(box(2.57,2.144,.052),M.dark,-6.765,2.343,s*(W+.002));
      for(let j=0;j<25;j++) b.add(box(2.431,.078,.068),j%2?trim:silver,-6.765,1.364+j*.081,s*(W+.047),s*.23);
      for(const dx of [-1.233,0,1.233]) b.add(box(.076,2.073,.096),silver,-6.765+dx,2.34,s*(W+.066));
      if(kind==='EOG') {
        for(const x of [2.074,4.057,6.04]) vent(b,s,x,2.28,1.732,1.293,18,true);
        vent(b,s,-9.712,2.479,1.43,1.15,16,true);
      }
      vent(b,s,8.207,2.366,.928,.551,8,true);
    } else if(kind==='PC') {
      const panes = s>0 ? [-1.32,.72,2.76,5.06,7.1,9.14] : [-1.32,6.703,8.858];
      panes.forEach((x,i)=>pane(b,s,x,2.29,1.297,.631,'generalGlass',i));
      for(const x of s>0?[-4.126]:[-4.399,-6.601]) vent(b,s,x,2.338,1.012,.751,11);
      vent(b,s,10.487,2.454,.565,1.071,14);
    } else {
      const count = ({AC1:8,AC2:7,AC3:7,SL:11,GEN:11,CC:14,EC:12})[kind];
      const width = ({AC1:1.455,AC2:1.465,AC3:1.344,SL:1.266,GEN:1.19,CC:.929,EC:1.068})[kind];
      const style = first?'first':kind==='SL'?'sleeper':barred?'general':'ac';
      for (let i=0;i<count;i++) {
        const span=kind==='AC2'?6.86:kind==='AC3'?7.16:8.24;
        let x=lerp(-span,span,i/(count-1));
        if (first) x=i<4 ? -7.741+i*2.157 : 1.922+(i-4)*2.245;
        if(barred && (i===5 || i===6)) x+=i===5?-.112:.112;
        pane(b,s,x,2.385,width,barred ? .682 : .796,style,i);
      }
    }
    b.add(box(.427,.329,.046),enamel,tagX(kind),2.825,s*(W+.026));
  }
  if (kind==='SLR') {
    const lettering = canvasTex(768,192,(g,w,h)=>{
      g.fillStyle='#0e2650'; g.textAlign='center';g.textBaseline='middle';
      g.font='800 76px '+FONT.dev;g.fillText('भारतीय रेल',w/2,58);
      g.font='800 90px '+FONT.bar;g.fillText('INDIAN RAILWAYS',w/2,144);
    });
    const m = new THREE.MeshStandardMaterial({ map:lettering,transparent:true,depthWrite:false });
    for(const s of sides) b.add(new THREE.PlaneGeometry(3.25,.812),m,2.783,2.587,s*(W+.017),0,s<0?PI:0);
  }
  roof(b,kind); underframe(b,kind); ends(b,tail);
  const group=new THREE.Group();
  for (const mesh of b.build(group)) {
    mesh.geometry.userData.shared = true;
    if(mesh.material.transparent) { mesh.renderOrder=3; mesh.castShadow=false; }
  }
  return group;
}

// Repeat coaches share immutable detail geometry. The mutable boards,
// running numbers and wheelsets are kept outside the template.
const templates=new Map();
export function buildLhbExterior(kind,livery,lv,code,number,tail) {
  if(!Object.hasOwn(types,kind)) kind='AC3';
  const utility=kind==='SLR'||kind==='EOG';
  const doors=utility?[9.739]:kind==='PC'||kind==='AC1'?[-9.673]:[-9.673,9.673];
  const body=new THREE.Group(), group=new THREE.Group();
  group.add(body);
  const mat=paint(livery,lv,kind);
  const add=(geo,m)=>{ const mesh=new THREE.Mesh(geo,m); mesh.castShadow=mesh.receiveShadow=true; body.add(mesh); };
  for(const geo of shellGeometry()) add(geo,mat);
  form(kind).parts.forEach((geo,i)=>add(geo,i?endMaterial():roofMaterial()));
  const key=[kind,utility?'grey':livery,tail].join('/');
  if (!templates.has(key)) templates.set(key,fittings(kind,livery,tail,doors));
  body.add(templates.get(key).clone());
  const ink=utility?'#0b2850':livery==='rajdhani'?'#17182a':lv.text;
  const label=!code || code===kind ? types[kind][2] : code;
  markings(body,kind,label,number,ink);
  const frame = new Batch(), boards = addDestinationPlates(body,frame,3.212,W,enamel);
  frame.build(body);
  const v=makeVehicle({group,body,bogies:[bogie(-1),bogie(1)],length:24.4,mass:kind==='EOG'?60:50,kind:'coach',name:'LHB '+kind,doors});
  v.boards=boards; v.decals=collectDecals(body);
  return v;
}
