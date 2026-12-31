import {tint,blend} from './surface.mjs';

import {cloth} from './fabric.mjs';

const gold=0xe8b758, ink=0x242731;
export function tailor(g,p,m) {
  const {loft,oval,cord,box,panel}=g;
  const {skin,shoulder,hip,grip,elbow}=m;
  const {shirt:c,pants,trim,build:b,female:f,outfit:o}=p;
  const chest='chest', pelvis='hips', uniform=o==='uniform', sari=o==='sari';
  const collared=['uniform','shirt','jacket','polo'].includes(o);
  const skirt=['tunic','dress','sari','kurta'].includes(o);
  const wide=['sari','dress'].includes(o);
  const long=['jacket','kurta','tunic','dress'].includes(o);
  const print=uniform?cloth.plain:sari||o==='dress'||o==='tunic'?p.index%2?cloth.flower:cloth.diamond:
    o==='shirt'||o==='kurta'?cloth.check:o==='polo'?cloth.stripe:cloth.plain;
  const half=f?.181:.198, bust=f?.12:.114, waist=(f?.14:.159)*b;
  const cw=half*b, depth=b*bust, we=blend('waist',chest,.45);
  const leather=[0x312a2a,0x35241d,0x212029][p.index%3];

  // Elliptical neck with a flared trapezius, hidden below the shirt collar.
  loft([[1.404,.112,.084,0,0,chest],[1.496,.055,.052,0,0,blend(chest,'neck',.4),tint(skin,.75)],
    [1.546,.046,.048,-.006,0,'neck',tint(skin,.83)],[1.601,.055,.054,-.009,0,'head']],skin,'neck',28,
    (v,t,i,x,z)=>{if(i===2)v[2]+=.004*Math.sin(5*t)*x*Math.max(0,z);});
  for (const side of [-1,1]) {
    const upper='thigh'+side, lower='shin'+side, foot='foot'+side;
    const x=hip*side, a=b*(f?.94:1);
    const fold=blend(lower,upper,.5), trouser=o==='tunic'?1.14:1;
    g.fabric(cloth.plain);
    loft([[.103,.061,.067,-.012,x,lower,tint(pants,.72)],[.119,.065,.071,-.011,x,lower],
      [.151,.059,.065,-.012,x,lower],[.176,.066,.074,-.011,x,lower],[.199,.06,.066,-.018,x,lower],
      [.29,.066,.077,-.019,x,lower],[.363,.074,.081,-.012,x,lower],
      [.433,.064,.072,.002,x,blend(lower,upper,.14)],
      [.471,.069,.078,.007,x,fold],[.49,.07,.077,.009,x,fold],
      [.516,.068,.076,.007,x,blend(lower,upper,.74)],
      [.565,.073,.083,.005,x],[.72,.084,.099,.004,x],[.836,.091,.102,.001,x],
      [.88,.086,.104,-.003,x,blend(upper,pelvis,.64)],[.924,.088,.117,-.006,x,pelvis],
      [.978,.085,.115,-.004,x,pelvis],[1.032,.08,.107,0,x,pelvis]],
      pants,upper,36,(v,t,r,sn,cs)=>{
        const k=a*(r<7?trouser:1)*(skirt&&r>=12?.73:1);
        const crease=.0037*Math.sin(7*t+.25*r)+.002*Math.sin(4*t+r);
        const amount=r===3||r===8||r===10?.005:0;
        v[0]=x+(v[0]-x)*k+(crease+amount)*sn;
        v[2]=v[2]*k+(crease+amount)*cs;
        if(r>1&&r<12)v[1]+=.014*Math.sin(2*t+side+.27*r);
        // As the two legs rise past the crotch, wrap each upper ring
        // around half of the waistband and bring both inseams to x=0.
        if(!skirt && r>=13) {
          const tHip=r===13?.26:r===14?.87:1;
          const arc=Math.asin(Math.max(-.5,side*sn));
          const angle=(arc+Math.PI/6)*.75;
          const radius=[.179,.181,.179,.173,.163][r-13]*b;
          const dx=radius*Math.sin(angle)*side;
          const dz=(sn*side<-.5?cs/.8660254:Math.sign(cs)*Math.cos(angle));
          const depth=[.102,.112,.12,.118,.108][r-13]*b;
          v[0]+=(dx-v[0])*tHip;
          v[2]+=((depth*dz-.004+crease*.5*Math.abs(sn)*cs)-v[2])*tHip;
          if(r===13)v[4]=blend(upper,pelvis,.29);
          v[3]=tint(pants,.94+.06*Math.abs(sn)+crease*10-.34*Math.max(0,-side*sn)**4);
          return;
        }
        const inside=Math.max(0,-sn*side)**3;
        v[3]=tint(pants,(1-.37*inside-.16*(r===2||r===7||r===10))*(1+crease*18));
      });
    g.fabric(0);
    const shoe=p.role==='civilian'&&p.age<32?p.pants:leather;
    const sole=p.role==='civilian'&&p.age<32?0xd6cebb:0x18171a;
    loft([[0,.057,.137,.054,x],[.012,.061,.14,.054,x],[.027,.062,.14,.054,x]],sole,foot,16,null,.68);
    loft([[.025,.061,.14,.054,x],[.048,.061,.14,.054,x],[.068,.057,.13,.049,x],
      [.085,.052,.109,.032,x],[.113,.05,.075,-.006,x],[.148,.045,.056,-.012,x]],shoe,foot,16,null,.73);
    for(let j=0;j<3;j++) cord([[x-.027,.079+j*.009,.123-j*.017],[x,.082+j*.01,.129-j*.018],[x+.027,.079+j*.009,.123-j*.017]],.0027,sole,foot,5);

  }

  // A split-weight hem follows each thigh. The centre pleats interpolate
  // between them, which keeps the skirt closed through a walking cycle.
  if(skirt) {
    const hem=sari?.125:o==='dress'?.33:o==='kurta'?.611:.525;
    const flare=(wide?.258:.224)*b, skirtColor=sari?pants:c;
    const border=sari?trim:tint(trim,.87);
    g.fabric(print);
    loft([[hem,flare,.177*b,0,0,null,border],[hem+.034,flare,.177*b,0,0,null,border],
      [hem+.039,flare,.177*b],[hem+.046,flare,.177*b,0,0,null,border],
      [hem+.052,flare,.177*b],[hem+(.88-hem)*.56,(flare+.211*b)/2,.159*b],
      [.876,.206*b,.142*b],[.958,.19*b,.128*b],[1.058,waist+.013,.111*b]],skirtColor,pelvis,106,(v,t,i,x,z)=>{
        const panel=Math.exp(-((x/.34)**2))*Math.max(0,z);
        const fl=(.012*Math.sin(13*t+.15*i)+.006*Math.cos(8*t-.23*i)
          +panel*.018*Math.sin(36*t+.12*i))*(1-.095*i);
        v[0]+=fl*x;v[2]+=fl*z;
        v[1]+=.007*Math.cos(9*t)+.011*Math.sin(3*t+i*.27);
        v[3]=tint(v[3],.89+fl*8);
        const part=Math.max(0,Math.min(1,.5+x*.95));
        if(i<=4 && hem<.45) v[4]=blend('shin-1','shin1',part);
        else if(i<=5) v[4]=blend('thigh-1','thigh1',part);
        else v[4]=i===6?blend(pelvis,'thigh'+Math.sign(x||1),Math.abs(x)*.4):pelvis;
      });
  }
  g.fabric(print);
  const tucked=uniform||o==='shirt';
  const bottom=tucked?1.024:skirt?1.016:.98;
  loft([[bottom,tucked||skirt?waist:.181*b,tucked||skirt?.098*b:.124*b,0,0,pelvis],
    [1.048,waist+.019,.122*b,0,0,blend(pelvis,'waist',.52)],
    [1.072,waist+.018,.114*b,0,0,'waist'],[1.101,waist+.009,.108*b,0,0,'waist'],
    [1.125,waist+.012,.112*b,0,0,'waist'],
    [1.167,waist+.003,.104*b,0,0,we],[1.225,cw*.92,.107*b,0,0,we],
    [1.308,cw,depth,.003],[1.356,cw,depth,.002],[1.417,cw,.103*b,-.002],
    [1.451,cw*.957,.094*b,-.004],[1.472,cw*.73,.086,-.003],
    [1.501,.079,.072],[1.503,.068,.066]],c,chest,54,(v,t,i,x,z)=>{
      const fold=(.0041*Math.sin(9*t+i*.43)+.003*Math.sin(15*t-i*.34))*Math.min(1,(13-i)/6);
      v[2]+=fold*z;v[0]+=fold*x;
      if(i>=1&&i<=5)v[1]+=.013*Math.sin(t*3+i*.64)+.007*Math.cos(t*5-i*.31);
      if(i>5 && i<11 && f && p.age>=15 && z>0)
        v[2]+=.014*Math.exp(-(((Math.abs(x)-.42)/.33)**2))*Math.sin((i-5)*.61);
      const underarm=Math.abs(x)**6*Math.exp(-(((i-8)/2)**2));
      v[3]=tint(c,(1-.33*underarm+fold*12)*(i===2||i===4?.89:1));
    });
  g.fabric(0);
  if(tucked){
    loft([[1.003,waist+.023,.128*b],[1.041,waist+.023,.128*b]],leather,pelvis,24);
    box(0,1.021,.131*b,.054,.032,.009,uniform?gold:0x9a9388,pelvis);
    box(0,1.021,.137*b,.038,.018,.004,leather,pelvis);
    for(const side of [-1,1]){
      box(side*.078*b,1.022,.118*b,.014,.051,.009,pants,pelvis);
      cord([[side*.109*b,.991,.087*b],[side*.137*b,.952,.073*b],
        [side*.158*b,.9,.049*b]],.0025,tint(pants,.7),pelvis);
    }
    cord([[.012,.996,.104*b],[.012,.94,.116*b],[.009,.904,.11*b],[0,.89,.102*b]],.002,tint(pants,.63),pelvis);
  }
  if(collared) {
    const collar=o==='polo'?trim:tint(c,.86);
    loft([[1.483,.083,.077],[1.518,.071,.066]],collar,chest,22);
    for(const side of [-1,1]){
      const A=[side*.069,1.515,.033], B=[side*.099,1.46,.081], C=[side*.061,1.402,.113*b], D=[side*.005,1.472,.095];
      panel([A,B,C,D],collar,chest);
      cord([B,C,D],.002,tint(collar,.7),chest,5);
    }
    const strip=[[0,1.47,.094],[0,1.417,.109*b],[0,1.353,depth+.009],[0,1.308,depth+.009],
      [0,1.225,.113*b,.006,we],[0,1.16,.112*b,.006,'waist'],[0,1.074,.122*b,.006,'waist']];
    if(o==='polo') strip.length=4;
    if(p.role==='master') strip.length=0;
    if(strip.length) cord(strip,.006,o==='jacket'?trim:tint(c,.77),chest);
    for(const [x,y,z,,j] of strip.slice(1)) oval(x,y,z+.005,.005,.005,.003,uniform?ink:0xe6ddc7,j||chest,7,4);
  } else {
    loft([[1.49,.083,.078],[1.505,.077,.075]],trim,chest);
  }
  if(uniform) {
    for(const side of [-1,1]){
      const x=side*.09*b;
      // Wrap the pocket and flap around the chest rather than using a flat box.
      const at=(u,y,d)=>[side*b*u,y,depth*Math.sqrt(1-(u/half)**2)+d+(f?.012:0)];
      for(const [top,bottom,d,shade] of [[1.377,1.276,.01,.91],[1.379,1.347,.015,.83]]) {
        for(let i=0;i<4;i++) {
          const u=.041+.024*i;
          panel([at(u,bottom,d),at(u+.024,bottom,d),at(u+.024,top,d),at(u,top,d)],tint(c,shade),chest);
        }
      }
      oval(...at(.089,1.357,.017),.005,.005,.003,gold,chest);
      const epaulette=(center,width,rise,color)=>{
        loft([[1.475+rise,width,.029,-.003,center],[1.482+rise,width,.029,-.003,center]],
          color,chest,12,(v)=>{v[1]-=.29*(side*v[0]/b-.115);},.22);
      };
      epaulette(x*1.42,.052*b,0,ink);
      for(let i=0;i<(p.role==='pilot'?2:3);i++)
        epaulette(x*1.42+side*(.038-.014*i)*b,.0033,.003,gold);
    }
    box(-.09*b,1.399,depth-.001,.088,.023,.008,ink,chest);
    for(let i=0;i<5;i++) box(-.115*b+.012*i,1.399,depth+.004,.008,.005,.003,gold,chest);
    if(p.role==='master'){
      loft([[1.151,.001,.002,.125*b,0,we],[1.179,.024,.005,.128*b,0,we],
        [1.306,.017,.005,depth+.025],[1.418,.011,.005,.119*b],
        [1.434,.012,.006,.116*b],[1.455,.018,.008,.111*b],[1.464,.014,.006,.107*b]],trim,chest,10,null,.48);
    } else {
      cord([[-.065,1.5,.055],[-.064,1.4,.126*b],[0,1.247,.134*b],[.064,1.4,.126*b],[.065,1.5,.055]],.006,trim,chest);
      box(0,1.237,.14*b,.061,.087,.006,0xf7f4ed,chest);
      box(0,1.249,.145*b,.031,.036,.004,0x426990,chest);
    }
  }
  if(sari||o==='tunic'||p.hair==='scarf'){
    const drape=sari?c:trim, edge=sari?trim:tint(c,.72);
    // Two selvedges define the width and twist. Gather the cloth at the
    // shoulder and let it fan out over the chest and down the back.
    const path=sari?[
      [-.094,.987,.116, .184,.927,.043,pelvis],
      [-.126,1.038,.105, .171,1.067,.06,'waist'],
      [-.153,1.118,.078, .145,1.176,.079,we],
      [-.167,1.221,.073, .099,1.271,.128,we],
      [-.182,1.325,.064, .041,1.341,.145,chest],
      [-.18,1.423,.053, -.037,1.411,.129,chest],
      [-.174,1.469,.037, -.069,1.477,.082,chest]
    ]:[
      [.14,1.473,-.074, .076,1.478,-.06,chest],
      [.156,1.485,.041, .078,1.496,.023,chest],
      [.144,1.378,.113, .066,1.444,.117,chest],
      [.091,1.332,.137, .046,1.419,.132,chest],
      [.042,1.31,.146,.021,1.404,.138,chest],
      [-.022,1.307,.146,-.017,1.401,.134,chest],
      [-.081,1.329,.139, -.053,1.411,.131,chest],
      [-.153,1.4,.095, -.068,1.453,.117,chest]
    ];
    path.push([-.18,1.474,-.012,-.067,1.502,-.016,chest],
      [-.176,1.406,-.079,-.06,1.423,-.112,chest],
      [-.181,1.197,-.089,-.027,1.221,-.136,we],
      [-.197,.96,-.085,.016,1.011,-.155,pelvis],
      [-.219,.704,-.107,.054,.779,-.187,pelvis]);
    g.fabric(sari?cloth.flower:cloth.diamond);
    g.sheet(40,path.length-1,(u,v)=>{
      const i=Math.round(v*(path.length-1));
      const [x1,y1,z1,x2,y2,z2,j]=path[i];
      const front=i<path.length-5;
      const fold=(sari?1:.52)*(.009*Math.sin(u*32+.4*i)+.004*Math.cos(u*53-.3*i));
      const bow=Math.sin(u*Math.PI);
      const x=(x1+(x2-x1)*u)*b, y=y1+(y2-y1)*u;
      const depth=i===path.length-5?0:front?(sari?.066:.014):-.048;
      const z=z1+(z2-z1)*u+bow*depth+(front?fold:-fold);
      const rim=Math.min(u,1-u);
      const color=rim<.052||Math.abs(rim-.1)<.01||i===path.length-1?edge:drape;
      return [x,y+(i===path.length-5?fold*.18+.004:0),z*b,tint(color,.92+fold*16),j];
    });
    g.fabric(0);
  }
  if(o==='kurta'||o==='tunic') {
    for(const sign of [-1,1]) {
      cord([[sign*.036,1.489,.076],[sign*.022,1.418,.112*b],
        [sign*.022,1.338,depth+.015],[sign*.022,1.288,depth+.013],[0,1.25,.12*b]],.003,trim,chest);
    }
    for(let i=0;i<4;i++) oval(0,1.387-i*.031,depth+.012,.005,.005,.004,gold,chest,7,4);
  }
  for(const side of [-1,1]) {
    const arm='arm'+side, fore='fore'+side, hand='hand'+side;
    const x=side*shoulder, e=side*elbow, a=side*grip;
    const rad=(f?.88:.958)*Math.sqrt(b);
    const joint=blend(fore,arm,.5);
    loft([[.854,.031,.027,0,a,hand],[.898,.032,.029,0,a,blend(hand,fore,.7)],
      [.99,.039,.041,.001,(a+e)/2,fore],[1.066,.049,.05,.003,e+side*.004,fore],
      [1.121,.045,.045,-.002,e,blend(fore,arm,.22)],[1.15,.042,.046,-.003,e,joint],
      [1.184,.049,.049,0,e,blend(fore,arm,.8)],[1.255,.056,.057,0,(x+e)/2],
      [1.336,.049,.054,0,x],[1.383,.045,.05,0,x]],
      skin,arm,22,(v,t,i,sn,cs)=>{
        const center=[a,a,(a+e)/2,e,e,e,e,(x+e)/2,x,x][i];
        v[0]=center+(v[0]-center)*rad;v[2]*=rad;
        v[3]=tint(skin,(1-.13*Math.max(0,-side*sn))*(i>6?.79:i===5?.87:1));
      });
    const sleeve=[[1.282,.067,.075,0,(x+e)/2],[1.301,.068,.077,0,(x+e)/2],[1.304,.067,.076,0,(x+e)/2],[1.38,.073,.087,0,x],
      [1.431,.072,.083,0,x],[1.455,.056,.068,0,x-side*.002,blend(arm,chest,.30)],[1.469,.04,.05,0,x-side*.01,blend(arm,chest,.63)],[1.475,.017,.028,0,x-side*.031,chest]];
    if(long) sleeve.unshift([.878,.042,.04,0,a,fore],[.916,.042,.041,0,a,fore],[.939,.049,.05,0,a,fore],
      [1.067,.064,.064,0,e,fore],[1.145,.058,.062,0,e,joint],[1.202,.064,.065,0,e]);
    for(let i=0;i<2;i++) sleeve[i][6]=o==='polo'||o==='tee'||sari?trim:tint(c,.84);
    g.fabric(print);
    loft(sleeve,c,arm,32,(v,t,i,sn,cs)=>{
      if(i<3)v[1]+=.006*Math.cos(t*2);
      const ripple=.003*Math.sin(7*t+.4*i)+.002*Math.cos(4*t-i);
      const top=i>=sleeve.length-5;
      v[0]+=ripple*sn;v[2]+=ripple*cs;
      if(top)v[1]-=.019*Math.max(0,sn*side);
      if(i>=2&&long&&!top)v[1]+=.012*Math.sin(2*t+i*.4);
      v[3]=tint(v[3],(1+17*ripple)*(1-.24*Math.max(0,-sn*side)));
    });
    g.fabric(0);
    // Thumb on the forward side of the relaxed hand. Four tapered fingers
    // wrap inward where they meet the luggage grip.
    const hold=side===1 && ['duffel','case','purse','tote','flag'].includes(p.bag);
    loft([[.787,.014,.032,.002,a],[.802,.021,.039,.002,a],[.833,.024,.041,.002,a],
       [.858,.026,.034,.001,a],[.883,.029,.026,0,a]],skin,hand,18);
    for(let i=0;i<4;i++) {
      const z=.026-i*.017, tip=.728+.009*Math.abs(i-1.2);
      cord([[a,.822,z,.010],[a+side*.002,.789,z,.009],[a-side*(hold?.021:.012),hold?.782:tip+.018,z,.008],
        [a-side*(hold?.04:.023),hold?.801:tip,z-.002,.006]],.009,skin,hand,7);
    }
    cord([[a-side*.012,.85,.031,.015],[a-side*.022,.818,.046,.012],[a-side*.029,.798,.038,.009]],.012,skin,hand);
    if(!long&&p.age>15) {
      if(f) for(let i=0;i<3;i++) loft([[.89+.009*i,.036,.034,0,a],[.896+.009*i,.036,.034,0,a]],i===1?trim:gold,fore);
      else if(side<0) {
        loft([[.892,.037,.035,0,a],[.918,.037,.035,0,a]],leather,fore);
        oval(a-.036,.905,0,.007,.018,.018,0x879ca1,fore);
      }
    }
  }
}
