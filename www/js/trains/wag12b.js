// WAG-12B. Each section faces local +X. The second shell turns about its
// centre, leaving the track pivots and wheel rotation in train coordinates.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, extrude, textDecal, decal, sideDecal, insulatorGeo, tubeAlong, FONT, canvasTex, flagDraw } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell } from '../lib/shell.js';
import { bogieBoBo, makePantograph } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { wornRoof } from './roof.js';

export const WAG12B_LIVERIES = {
  gmo: {
    name: 'Gomoh / Royal Blue Chevrons · 60027', number: '60027', shed: 'GMO', zone: 'ECR',
    body: '#064eb8', lower: '#50befb', sideText: 'INDIAN RAILWAYS', chevrons: true,
  },
  sre: {
    name: 'Saharanpur (SRE) Sky Blue · 60033', number: '60033', shed: 'SRE', zone: 'N.RLY',
    body: '#1584db', lower: '#60cbff', sideText: 'भारतीय रेल',
  },
  sre77: {
    name: 'Saharanpur (SRE) Sky Blue · 60077', number: '60077', shed: 'SRE', zone: 'N.RLY',
    body: '#1584db', lower: '#60cbff', sideText: 'भारतीय रेल',
  }
};

const sides=[-1,1], W2=1.6, L2=9.35, y0=1.51, yTop=4.27;
const rake=y=>.415 + Math.max(0,y-2.66)*.466 + Math.max(0,y-3.95)*.41;
const rows=[[1.51,1.60],[1.57,1.60],[2.12,1.60],[2.65,1.60],[2.66,1.60],
  [2.84,1.6],[3.47,1.6],[3.69,1.6],[3.77,1.59],[3.85,1.55],[3.95,1.42],
  [4.054,1.211],[4.164,.94],[4.21,.81],[4.244,.7],[4.27,.61]];
const red=new THREE.MeshStandardMaterial({color:0xce2421,roughness:.42,metalness:.23});
const rim=new THREE.MeshStandardMaterial({color:0x99a3ae,roughness:.41,metalness:.39});
const iron=new THREE.MeshStandardMaterial({color:0x353942,roughness:.58,metalness:.23,side:THREE.DoubleSide});
const dark=new THREE.MeshStandardMaterial({color:0x151922,roughness:.46,metalness:.12,side:THREE.DoubleSide});
const bolt=(b,x,y,z,side=0,r=.018,m=rim)=>b.add(cyl(r,.022,6),m,x,y,z,side?PI/2:0,0,side?0:PI/2);
const rod=(b,a,c,r,m)=>b.rod(new V3(...a),new V3(...c),r,m,7);

function shell(H,lv) {
  const {geos,fx}=locoShell({L2,W2,y0,yTop,rc:.22,rf:.06,rake,rakeRear:false,capUV:true,rows,nL:5});
  // Use physical positions for UVs so the raked cab cannot skew the door and stripes.
  const {position,uv}=geos[0].attributes;
  for(let i=0;i<position.count;i++) uv.setX(i,(position.getX(i)+L2)/(2*L2));
  const side=liveryMaterial(y0,yTop,(g,w,h,Y)=>{
    const X=x=>(x+L2)*w/(2*L2);
    const poly=(pts,col)=>{
      g.fillStyle=col;g.beginPath();
      pts.forEach(([x,y],i)=>i?g.lineTo(X(x),Y(y)):g.moveTo(X(x),Y(y)));
      g.closePath();g.fill();
    };
    bands(g,w,Y,lv.body,[[1.51,1.674,lv.lower],[3.68,3.865,lv.lower],[3.88,4.27,'#46505c']]);
    poly([[6.38,3.71],[6.66,2.78],[9,2.78],[9,3.874],[6.38,3.874]],'#171d28');
    poly([[6.35,3.86],[9,3.86],[9,4.28],[6.58,4.28]],lv.body);
    if(lv.chevrons) for(const x of [-8.36,-7.28]){
      poly([[x,1.658],[x+.806,1.658],[x+1.68,2.68],[x+.806,3.71],[x,3.71],[x+.87,2.68]],lv.lower);
    }
    wornRoof(g,w,Y,3.9,yTop,19);
    for(const x of [-9.09,6.38]) {
      g.fillStyle='#103873'; g.fillRect(X(x),Y(3.677),2,Y(1.67)-Y(3.677));
    }
  },{w:3072,h:512,rough:.39,clearcoat:.46});
  const cap=liveryMaterial(y0,yTop,(g,w,h,Y)=>{
    bands(g,w,Y,lv.body,[[1.51,1.56,'#173968']]);
    g.fillStyle='#171d28';g.beginPath();
    for(const [x,y] of [[0,3.88],[1,3.88],[1,2.78],[.67,2.574],[.33,2.574],[0,2.78]])g.lineTo(x*w,Y(y));
    g.closePath();g.fill();
    g.lineWidth=4;g.strokeStyle='#061d43';g.beginPath();
    for(const [x,y] of [[.36,2.58],[.388,2.03],[.398,1.572],[.602,1.572],[.612,2.03],[.64,2.58]])g.lineTo(x*w,Y(y));
    g.stroke();g.beginPath();g.moveTo(.388*w,Y(2.03));g.lineTo(.612*w,Y(2.03));g.stroke();
  },{w:1024,h:768,rough:.39});
  const blue=new THREE.MeshStandardMaterial({color:lv.body,roughness:.38,metalness:.075});
  blue.userData.own=true;
  [side,cap,blue].forEach((m,i)=>{
    const mesh=new THREE.Mesh(geos[i],m);mesh.castShadow=mesh.receiveShadow=true;H.add(mesh);
  });
  return {fx,blue};
}

let glass,vent;
function windowPane(b,w,h,x,y,z,ry) {
  if(!glass) {
    const map=canvasTex(512,384,(c,W,H)=>{
      const g=c.createLinearGradient(0,0,0,H);
      for(const [k,col] of [[0,'#0c1624'],[.44,'#294159'],[.77,'#435b70'],[.8,'#848889'],[.87,'#333b46'],[1,'#121c28']])g.addColorStop(k,col);
      c.fillStyle=g;c.fillRect(0,0,W,H);
      c.fillStyle='#101c29ab';c.beginPath();c.roundRect(153,191,158,114,29);c.fill();
      c.fillStyle='#a7c2d320';c.beginPath();c.moveTo(254,0);c.lineTo(439,0);c.lineTo(206,H);c.lineTo(114,H);c.fill();
      c.fillStyle='#e4d6ae66';c.fillRect(82,33,342,5);
    });
    glass=new THREE.MeshPhysicalMaterial({map,roughness:.18,clearcoat:.65,clearcoatRoughness:.15});
  }
  const g=panel(w,h,.034),{uv,position:p}=g.attributes;
  for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5);
  b.add(g,glass,x,y,z,0,ry);
}

function sidesAndLettering(H,b,lv) {
  if(!vent)vent=new THREE.MeshStandardMaterial({roughness:.67,map:canvasTex(300,512,(c,w,h)=>{
    c.fillStyle='#0b1119';c.fillRect(0,0,w,h);
    for(let i=0;i<w;i+=6){c.fillStyle='#464d56';c.fillRect(i,0,2,h);}
    for(let i=0;i<h;i+=8){c.fillStyle='#343b42';c.fillRect(0,i,w,1);}
  })});
  for(const s of sides){
    const z=s*W2, ry=s>0?0:PI;
    const wall=(geo,m,x,y,d)=>b.add(geo,m,x,y,z+s*d,0,ry);
    wall(box(1.37,2.017,.049),dark,3.42,2.672,.018);
    wall(new THREE.PlaneGeometry(1.275,1.929),vent,3.42,2.672,.045);
    for(const d of [-.631,0,.631])wall(box(.029,1.962,.041),iron,3.42+d,2.672,.061);
    for(const y of [1.695,2.67,3.644])wall(box(1.334,.026,.039),iron,3.42,y,.062);
    for(const x of [2.77,4.07])for(const y of [1.74,2.66,3.61])bolt(b,x,y,z+s*.087,s);
    // Recessed door, quarterlight, latches, mirror arms and boarding steps.
    wall(frameGeo(.848,2.135,.064,.023,.018),dark,7.015,2.625,.006);
    for(const [x,w] of [[7.018,.543],[7.824,.598]]){
      wall(panel(w+.085,.814,.066),M.black,x,3.236,.029);
      windowPane(b,w,.734,x,3.236,z+s*.035,ry);
      wall(frameGeo(w+.074,.79,.062,.018,.028),iron,x,3.236,.04);
    }
    wall(box(.051,.185,.049),rim,7.318,2.389,.048);
    wall(box(.108,.036,.088),rim,7.288,2.438,.079);
    for(const y of [1.787,2.655,3.246])wall(box(.065,.114,.042),iron,6.583,y,.035);
    for(const x of [6.525,7.513]){
      rod(b,[x,1.263,z+s*.115],[x,3.018,z+s*.115],.023,rim);
      for(const y of [1.263,3.018])rod(b,[x,y,z-.048*s],[x,y,z+.115*s],.028,iron);
    }
    for(const y of [.53,.825,1.124,1.418])wall(box(.569,.045,.19),rim,7.03,y,-.017);
    for(const dx of [-.29,.29])wall(box(.049,.987,.188),iron,7.03+dx,1.009,-.02);
    for(const y of [3.029,3.349])rod(b,[8.12,y,z],[8.236,y-.04,s*1.81],.017,iron);
    b.add(box(.108,.42,.164),dark,8.236,3.163,s*1.81,0,s*.34);
    b.add(box(.03,.377,.144),rim,8.179,3.163,s*1.829,0,s*.34);
    for(const x of [-9.092,6.375]) for(const y of [1.78,2.686,3.56])bolt(b,x,y,z+s*.013,s,.022);
    for(const y of [2.105,2.578,3.067])wall(box(.072,.108,.058),iron,-9.116,y,.032);
  }
  function letter(str,x,y,w,h,font='bold 140px Arial',colour='#ffffff'){
    const mesh=decal(Math.round(w/h*224),224,(c,W,H)=>{
      c.font=font;c.textAlign='center';c.textBaseline='middle';c.fillStyle=colour;
      c.fillText(str,W/2,H*.54,W*.978);
    },h);
    sideDecal(H,mesh,x,y,W2+.005);
  }
  letter(lv.sideText,-1.12,3.035,5.89,.839,lv.chevrons?'bold 165px Arial':'bold 160px '+FONT.dev);
  letter(lv.number,-1.12,2.282,2.17,.802,'bold 169px Arial');
  letter('ALSTOM',5.263,3.206,1.465,.41,'bold 171px Arial');
  letter(lv.shed+'  '+lv.zone,7.939,1.841,.717,.171);
  for(const x of [-8.56,-4.88,1.09,4.916,7.986]){
    const plate=decal(360,156,(c,w,h)=>{
      c.fillStyle='#202632';c.fillRect(0,0,w,h);c.fillStyle='#eff2f4';c.font='bold 59px '+FONT.bar;
      c.fillText('WAG-12B',9,65);c.fillText(lv.number+'   25 kV',9,132);
    },.177);
    sideDecal(H,plate,x,1.302,1.591);
  }
}

// Face panels in front elevation. Positive transverse coordinates appear on the viewer's left.
function frontPanel(b,points,depth,m,x){
  b.add(extrude(points.map(([z,y])=>[-z,y]),depth,0),m,x,0,0,0,PI/2);
}
function cab(H,b,lv,fx,lead){
  const nose=fx(2),led=lead?M.lens:M.black;
  function lens(x,y,z,r,m){
    for(const [k,d,mat] of [[1.34,0,dark],[1.16,.014,rim],[1,.026,m]]){
      b.add(cyl(k*r,.024,22),mat,x+d,y,z,0,0,PI/2);
    }
  }
  const yc=3.304, angle=Math.atan(.466), paneH=.942/Math.cos(angle);
  const rack=new THREE.Group(), guard=new Batch();
  rack.position.set(fx(yc),yc,0);rack.rotation.z=angle;H.add(rack);
  for(const s of sides){
    const z=s*.649;
    guard.add(panel(1.241,paneH+.091,.062),M.black,.015,0,z,0,PI/2);
    windowPane(guard,1.153,paneH-.024,.021,0,z,PI/2);
    guard.add(frameGeo(1.234,paneH+.075,.047,.041,.039),iron,.036,0,z,0,PI/2);
    for(let j=0;j<15;j++)guard.add(box(.017,paneH+.019,.011),M.grey,.086,0,z-.554+j*.0791);
    for(const y of [-.431,.431])guard.add(box(.018,.014,1.191),iron,.096,y,z);
    for(const y of [-.516,0,.516])for(const d of [-.593,.593])bolt(guard,.095,y,z+d,0,.016);
    const p=(y,d)=>[.139,y,s*d];
    rod(guard,p(-.639,.587),p(-.032,.169),.022,M.black);
    rod(guard,p(-.623,.641),p(-.046,.231),.011,iron);
    rod(guard,p(-.36,.333),p(.336,.064),.018,M.black);
    guard.add(cyl(.041,.063,12),iron,.122,-.621,s*.603,0,0,PI/2);
    rod(b,[nose+.039,2.592,s*.406],[nose+.019,2.752,s*1.375],.023,dark);
    frontPanel(b,[[s*.854,1.54],[s*.929,1.94],[s*1.524,2.094],[s*1.56,1.546]],.142,dark,nose-.098);
    frontPanel(b,[[s*.927,1.604],[s*.967,1.89],[s*1.477,2.016],[s*1.477,1.604]],.013,iron,nose+.047);
    lens(nose+.069,1.762,s*1.078,.072,lead?led:M.lensRed);
    lens(nose+.069,1.762,s*1.324,.079,led);
    for(const d of [.987,1.45])bolt(b,nose+.07,1.635,s*d);
    b.add(box(.386,.05,1.144),iron,nose+.076,1.493,s*.976);
    for(const y of [1.63,2.095,2.489])bolt(b,nose+.012,y,s*(.248+(y-1.63)*.133));
  }
  guard.add(box(.11,.154,.128),dark,.089,.566,0);
  guard.build(rack);
  // Twin upper searchlight above the brow and two central markers below the mask.
  const top=fx(4.04)-.084;
  b.add(box(.492,.322,.631),dark,top-.025,4.135,0);
  b.add(box(.5,.036,.699),iron,top-.016,4.308,0);
  b.add(panel(.579,.261,.039),M.grey,top+.227,4.135,0,0,PI/2);
  b.add(frameGeo(.65,.328,.049,.026,.027),dark,nose+.014,2.364,0,0,PI/2);
  for(const s of sides){
    lens(top+.242,4.133,s*.145,.103,led);
    lens(nose+.029,2.368,s*.142,.098,lead?M.lens:M.grey);
    b.add(cyl(.109,.398,16,.035),iron,7.778,4.378,s*.549,0,0,-PI/2);
    b.add(cyl(.095,.024,16),M.black,7.982,4.378,s*.549,0,0,-PI/2);
    b.add(cyl(.057,.18,8),M.grey,7.706,4.318,s*.549);
  }
  const put=(mesh,y,z)=>{mesh.position.set(nose+.012,y,z);mesh.rotation.y=PI/2;H.add(mesh);};
  put(decal(300,200,flagDraw,.29),2.345,.89);
  put(textDecal('भारतीय रेल','700 99px '+FONT.dev,'#ffffff',.222),2.348,-.949);
  put(textDecal('WAG12B','700 96px '+FONT.bar,'white',.218),1.794,.606);
  put(textDecal(lv.number,'700 96px '+FONT.bar,'white',.247),1.794,-.591);
  put(textDecal('ALSTOM','bold 90px Arial','#e8f3ff',.092),2.114,0);

  // Continuous sloping pilot and buffer beam, with a separate lower wear strip.
  b.add(box(.658,.502,3.07),iron,nose-.212,1.229,0);
  b.add(box(.182,.092,3.164),dark,nose+.088,1.431,0);
  frontPanel(b,[[-1.49,1.176],[1.49,1.176],[1.49,.495],[1.211,.148],[-1.211,.148],[-1.49,.495]],.411,iron,nose-.387);
  frontPanel(b,[[-1.28,.287],[1.28,.287],[1.147,.137],[-1.147,.137]],.026,M.grey,nose+.028);
  // Knuckle, shank, lock pin, guard cheeks and retainer.
  b.add(box(.409,.208,.214),M.black,nose+.287,1.067,0);
  b.add(box(.134,.357,.49),dark,nose+.339,1.08,0);
  for(const y of [.941,1.212])b.add(box(.259,.054,.436),M.grey,nose+.47,y,0);
  b.add(cyl(.128,.304,12),M.hood,nose+.553,1.075,.077);
  b.add(cyl(.064,.383,10),M.midGrey,nose+.543,1.075,.078);
  b.add(box(.152,.191,.163),iron,nose+.515,1.083,-.126,0,-.34);
  b.add(tubeAlong([new V3(nose+.342,.967,.155),new V3(nose+.419,.76,.017),new V3(nose+.216,.884,-.219)],.018,9,6),M.grey);
  b.add(box(.021,.688,.013),dark,nose+.032,.638,0);
  for(const s of sides) {
    const z=s*.987;
    b.add(box(.213,.433,.476),dark,nose+.141,1.082,z);
    rod(b,[nose+.041,.286,s*.821],[nose+.041,.931,s*1.291],.012,dark);
    rod(b,[nose+.046,.752,0],[nose+.046,.911,s*.732],.014,dark);
    for(const d of sides)for(const k of sides)bolt(b,nose+.258,1.082+d*.172,z+k*.207,0,.023,M.brass);
    b.add(box(.211,.091,.168),M.grey,nose+.145,.847,s*1.374);
    b.add(box(.197,.048,.124),dark,nose+.169,.847,s*1.374);
    for(const [dx,r,d,m] of [[.302,.202,.298,iron],[.492,.164,.126,rim],[.548,.262,.042,rim],[.579,.272,.056,M.hood],[.614,.197,.019,M.grey]]){
      b.add(cyl(r,d,28),m,nose+dx,1.088,z,0,0,PI/2);
    }
    for(const k of [.35,.552]){
      b.add(cyl(.059,.236,10),iron,nose+.217,1.038,s*k,0,0,PI/2);
      b.add(box(.064,.095,.064),red,nose+.343,1.042,s*k);
      b.add(tubeAlong([new V3(nose+.354,1.033,s*k),new V3(nose+.417,.8,s*k),
        new V3(nose+.396,.458,s*(k+.077)),new V3(nose+.089,.335,s*(k+.206))],.033,10,6),M.rubber);
      b.add(cyl(.048,.102,8),M.yellow,nose+.395,.903,s*k,0,0,.23);
      b.add(cyl(.044,.093,8),M.brass,nose+.107,.35,s*(k+.207),0,0,PI/2);
    }
    for(const [y,d] of [[.211,1.038],[.53,1.402],[.815,1.407],[.21,.366],[1.32,.665]])bolt(b,nose+(y>1 ? .188 : y<.3 ? .057 : .034),y,s*d,0,.023,M.brass);
  }
}

function interSection(b,blue){
  const x=-L2;
  b.add(box(.13,2.38,1.437),dark,x-.061,2.733,0);
  b.add(box(.095,2.193,1.255),blue,x-.147,2.729,0);
  b.add(box(.45,.321,1.938),iron,x,1.325,0);
  b.add(box(.412,.295,.42),dark,x,1.018,0);
  b.add(box(.138,.077,2.881),M.grey,x-.052,1.527,0);
  for(const s of sides){
    b.add(box(.212,2.367,.122),iron,x-.1,2.721,s*.782);
    for(const y of [1.821,2.681,3.674])b.add(box(.078,.083,.167),M.grey,x-.159,y,s*.671);
    b.add(box(.102,.322,.447),dark,x-.048,1.788,s*1.256);
    b.add(cyl(.073,.052,12),M.lensRed,x-.105,1.791,s*1.231,0,0,PI/2);
    for(const d of [.851,1.281]){
      rod(b,[x-.114,1.06,s*d],[x-.114,3.75,s*d],.022,rim);
      for(const y of [1.089,3.739])rod(b,[x, y,s*d],[x-.114,y,s*d],.027,iron);
    }
    for(let i=0;i<10;i++)rod(b,[x-.114,1.128+i*.275,s*.851],[x-.114,1.128+i*.275,s*1.281],.019,iron);
    b.add(tubeAlong([new V3(x,.998,s*.514),new V3(x-.172,.584,s*.56),new V3(x-.06,.789,s*1.139)],.032,8,6),M.black);
    b.add(box(.097,.096,.082),M.yellow,x-.108,.949,s*.537);
  }
}

function chassis(b){
  b.add(box(18.18,.433,3.128),iron,-.243,1.315,0);
  b.add(box(7.19,.477,2.072),dark,0,.833,0);
  for(const s of sides){
    b.add(box(18.19,.054,.092),M.grey,-.239,1.479,s*1.551);
    b.add(box(18.15,.08,.109),dark,-.239,1.129,s*1.532);
    for(let i=0;i<17;i++){
      const x=i*1.051-8.692;
      b.add(box(.117,.078,.034),dark,x,1.329,s*1.574);
      bolt(b,x+.211,1.412,s*1.57,s,.018,M.midGrey);
    }
    for(const x of [-5.87,5.87]){
      b.add(box(4.683,.194,1.25),dark,x,.976,s*.631);
      b.add(box(4.901,.104,.217),M.hood,x,1.037,s*1.289);
    }
    for(const x of [-8.59,8.333]){
      b.add(box(.757,.524,.793),iron,x,.842,s*.916);
      b.add(box(.634,.39,.075),M.hood,x,.823,s*1.335);
      for(const d of sides)bolt(b,x+d*.233,.796,s*1.387,s,.024,M.brass);
    }
    rod(b,[7.99,.316,1.018*s],[8.26,.843,1.147*s],.054,iron);
    rod(b,[8.01,.403,.893*s],[7.876,.978,.893*s],.048,M.grey);
    b.add(box(.566,.117,.165),M.dark,-9.043,.855,s*.719);
    for(const [x,w,h] of [[-3.123,.828,.518],[-1.909,1.327,.727],[-.589,1.118,.68],[.648,1.159,.751],[1.906,1.224,.61],[3.014,.823,.494]]){
      const y=1.064-h/2;
      b.add(box(w,h,1.34),M.hood,x,y,s*.688);
      b.add(box(w-.059,h-.068,.074),M.grey,x,y,s*1.378);
      b.add(box(w+.021,.051,1.351),dark,x,1.067-h,s*.684);
      for(const d of sides){
        b.add(box(.051,.159,.063),M.midGrey,x+d*w*.392,y,s*1.433);
        for(const k of sides)bolt(b,x+d*(w/2-.084),y+k*(h/2-.082),s*1.424,s,.021,M.brass);
      }
      if(Math.abs(x)>2.7){
        for(let k=-2;k<=2;k++)b.add(box(w*.615,.027,.037),iron,x,y+k*.065,s*1.42);
      }else{
        b.add(extrude([[-.081,-.057],[.081,-.057],[0,.082]],.015,0),M.yellow,x,y,s*1.421,0,s>0?0:PI);
        b.add(box(.014,.064,.026),dark,x,y,s*1.439);
      }
    }
    rod(b,[-3.51,.986,s*1.454],[3.51,.986,s*1.454],.027,iron);
    for(const x of [-2.221,.245,2.618])b.add(box(.086,.129,.108),rim,x,1.02,s*1.456);
  }
}
function wheelDetail(bg){
  const b=new Batch();
  const half=[[0,.734],[.532,.775],[.931,1.004],[1.819,1.004],[2.012,.768],[1.799,.714],[1.054,.745],[.621,.467],[0,.422]];
  const casting=extrude([...half,...half.slice(1,-1).reverse().map(([x,y])=>[-x,y])],.124,0);
  for(const s of sides){
    b.add(casting,M.hood,0,0,s*1.245-.062);
    b.add(box(.871,.178,.229),iron,0,.596,s*1.324);
    b.add(box(.566,.117,.097),M.grey,0,.602,s*1.453);
    b.add(box(.953,.043,.224),M.midGrey,0,.446,s*1.341);
    for(const x of [-.44,.44])bolt(b,x,.645,s*1.443,s,.032);

    for(const d of sides){
      b.add(cyl(.166,.113,18),M.hood,d*1.4,.546,s*1.314,PI/2);
      b.add(cyl(.113,.042,14),M.midGrey,d*1.4,.546,s*1.377,PI/2);
      for(let i=0;i<6;i++)bolt(b,d*1.4+.089*Math.cos(i*PI/3),.546+.089*Math.sin(i*PI/3),s*1.405,s,.014,M.grey);
      b.add(cyl(.128,.409,10),M.black,d*1.841,.722,s*1.207);
      for(let i=0;i<6;i++)b.add(cyl(.138,.028,10),M.midGrey,d*1.841,.562+i*.062,s*1.207);
      for(const y of [.515,.925])b.add(box(.369,.054,.371),iron,d*1.841,y,s*1.207);
      b.add(tubeAlong([new V3(d*.571,.699,s*1.37),new V3(d*.889,.429,s*1.354),new V3(d*1.29,.524,s*1.338)],.019,8,5),M.black);
      rod(b,[d*1.387,.521,s*1.326],[d*.763,.608,s*1.326],.042,M.grey);
      rod(b,[d*.426,.527,s*1.341],[d*.895,.933,s*1.341],.032,rim);
      b.add(cyl(.129,.343,10),M.black,d*.36,.889,s*1.19);
      for(let k=0;k<5;k++)b.add(cyl(.136,.029,10),M.midGrey,d*.36,.76+k*.062,s*1.19);
      for(const x of [.554,.927,1.73])bolt(b,d*x,x<.8 ? .59 : .848,s*1.317,s,.029,M.brass);
    }
  }
  b.build(bg.group);
  for(const {obj,R} of bg.wheelsets){
    const w=new Batch();
    for(const s of sides)w.add(new THREE.RingGeometry(R-.033,R-.003,32),rim,0,0,s*.922,0,s>0?0:PI);
    w.build(obj);
  }
}
function roof(H,b){
  b.add(box(15.945,.137,2.12),M.grey,-1.219,4.21,0);
  for(const x of [-8.964,-5.133,-2.241,.525,3.084,5.971]){
    b.add(box(.04,.066,2.03),M.midGrey,x,4.269,0);
    for(const z of [-.877,-.338,.338,.877])b.add(cyl(.03,.038,6),iron,x,4.313,z);
  }
  for(const x of [-3.37,-.74,1.785,6.934]){
    const hvac=x>6;
    b.add(box(hvac?1.37:2.201,.149,1.533),iron,x,4.338,0);
    b.add(box(hvac?1.419:2.22,.038,1.578),M.midGrey,x,4.419,0);
    if(hvac||x< -2){
      for(const s of sides) {
        b.add(box(.976,.034,.574),dark,x,4.446,s*.366);
        for(let i=-6;i<=6;i++)b.add(box(.023,.032,.592),M.grey,x+i*.069,4.462,s*.366);
      }
    }else{
      for(const d of sides)b.add(box(.035,.018,1.507),M.grey,x+d*.836,4.447,0);
    }
  }
  for(const s of sides){
    b.add(box(15.992,.074,.073),dark,-1.168,4.138,s*1.123);
    for(let j=0;j<15;j++)b.add(box(.104,.092,.162),M.hood,-8.812+j*1.071,4.16,s*1.091);
    for(const x of [-1.398,1.201,6.849]){
      b.add(box(.958,.147,.054),M.black,x,4.352,s*.773);
      for(let i=0;i<10;i++)b.add(box(.028,.128,.063),M.midGrey,x-.412+i*.092,4.35,s*.784);
    }
    for(const x of [-7.99,-5.22,-4.138,-2.35,-.795,1.414,2.846,5.556,6.294]){
      b.add(insulatorGeo(.321,5,.044,.086),M.insul,x,4.273,s*.973);
      b.add(cyl(.093,.046,10),rim,x,4.599,s*.973);
    }
    rod(b,[-8.01,4.637,s*.973],[6.321,4.637,s*.973],.022,M.copper);
    for(const x of [-4.659,3.133]){
      b.add(box(.32,.217,.317),M.midGrey,x,4.379,s*.484);
      b.add(tubeAlong([new V3(x,4.472,s*.484),new V3(x,4.598,s*.652),new V3(x,4.639,s*.973)],.024,7,6),iron);
    }
  }
  // One active collector and one stowed spare per section.
  let live;
  for(const x of [-6.569,4.321]){
    b.add(box(2.53,.059,1.642),M.hood,x,4.303,0);
    const p=makePantograph(4.32,{armMat:red,insulH:.148});
    p.group.position.x=x;p.group.rotation.y=x>0?PI:0;
    p.target=x<0?1:0;p.set(p.target);H.add(p.group);
    if(x<0)live=p;
  }
  return live;
}

function buildSection(lv,lead){
  const group=new THREE.Group(),body=new THREE.Group(),H=new THREE.Group();
  group.add(body);body.add(H);
  const {fx,blue}=shell(H,lv), b=new Batch();
  sidesAndLettering(H,b,lv);
  cab(H,b,lv,fx,lead);
  chassis(b);
  interSection(b,blue);
  const live=roof(H,b);
  b.build(H);
  if(!lead)H.rotation.y=PI;
  const bogies=[1,-1].map(dir=>({...bogieBoBo({lifeguard:dir===(lead?1:-1)?dir:0}),x:dir*5.87}));
  for(const bg of bogies)wheelDetail(bg);
  const v=makeVehicle({group,body,bogies,length:19.15,mass:90,kind:'loco',pantos:[live],name:'WAG-12B',
    cab:lead?{x:9.08,y:3.38}:null,height:yTop});
  v.decals=collectDecals(body);
  v.orientation = lead ? 1 : -1;
  return v;
}
export function buildWAG12B(liveryId='gmo'){
  const lv=WAG12B_LIVERIES[liveryId]||WAG12B_LIVERIES.gmo;
  return [buildSection(lv,true),buildSection(lv,false)];
}
