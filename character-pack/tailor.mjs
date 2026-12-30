import {tint,blend} from './surface.mjs';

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
  const half=f?.181:.198, bust=f?.12:.114, waist=(f?.14:.159)*b;
  const cw=half*b, depth=b*bust, we=blend('waist',chest,.45);
  const leather=[0x312a2a,0x35241d,0x212029][p.index%3];

  // Elliptical neck with a flared trapezius, hidden below the shirt collar.
  loft([[1.404,.112,.084,0,0,chest],[1.496,.054,.052,0,0,blend(chest,'neck',.4)],
    [1.544,.047,.049,0],[1.601,.058,.055,-.006,0,'head']],skin,'neck');
  loft([[.846,.135*b,.089],[.884,.171*b,.113,-.007],[.912,.178*b,.117,-.006],[.962,.172*b,.115,-.006],[1.053,.147*b,.094]],pants,pelvis);
  for (const side of [-1,1]) {
    const upper='thigh'+side, lower='shin'+side, foot='foot'+side;
    const x=hip*side, a=b*(f?.94:1);
    const fold=blend(lower,upper,.5), trouser=o==='tunic'?1.14:1;
    loft([[.103,.061,.067,-.012,x,lower,tint(pants,.72)],[.119,.065,.071,-.011,x,lower],
      [.151,.059,.065,-.012,x,lower],[.185,.06,.066,-.018,x,lower],
      [.29,.066,.077,-.019,x,lower],[.363,.074,.081,-.012,x,lower],
      [.433,.064,.072,.002,x,blend(lower,upper,.14)],
      [.471,.069,.078,.007,x,fold],[.49,.07,.077,.009,x,fold],
      [.516,.068,.076,.007,x,blend(lower,upper,.74)],
      [.565,.073,.083,.005,x],[.72,.084,.099,.004,x],[.836,.092,.112,-.001,x],
      [.913,.088,.108,-.005,x,blend(upper,pelvis,.35)],[.954,.072,.086,-.006,x,pelvis]],
      pants,upper,16,(v,t,r)=>{
        const k=a*(r<7?trouser:1);
        v[0]=x+(v[0]-x)*k; v[2]*=k;
        if(r===3||r===7||r===9) v[1]+=.011*Math.sin(2*t+side);
        if(r>1&&r<11) v[2]+=.003*Math.sin(6*t+.1*r);
        if(r===7) v[2]+=.011*Math.cos(t);
        if(r===8) v[2]+=.009*Math.cos(t);
      });
    const shoe=p.role==='civilian'&&p.age<32?p.pants:leather;
    const sole=p.role==='civilian'&&p.age<32?0xd6cebb:0x18171a;
    loft([[0,.057,.137,.054,x],[.012,.061,.14,.054,x],[.027,.062,.14,.054,x]],sole,foot,16,null,.68);
    loft([[.025,.061,.14,.054,x],[.048,.061,.14,.054,x],[.068,.057,.13,.049,x],
      [.085,.052,.109,.032,x],[.113,.05,.075,-.006,x],[.148,.045,.056,-.012,x]],shoe,foot,16,null,.73);
    for(let j=0;j<3;j++) cord([[x-.027,.079+j*.009,.123-j*.017],[x,.082+j*.01,.129-j*.018],[x+.027,.079+j*.009,.123-j*.017]],.0027,sole,foot,5);
    if(!skirt) {
      cord([[x+side*.083*b,.92,-.005],[x+side*.077*b,.822,.039],[x+side*.072*b,.79,.063]],.002,tint(pants,.64),upper);
    }
  }

  // A split-weight hem follows each thigh. The centre pleats interpolate
  // between them, which keeps the skirt closed through a walking cycle.
  if(skirt) {
    const hem=sari?.125:o==='dress'?.33:o==='kurta'?.611:.525;
    const flare=(wide?.258:.224)*b, cloth=sari?pants:c;
    const border=sari?trim:tint(trim,.87);
    loft([[hem,flare,.177*b,0,0,null,border],[hem+.021,flare,.177*b,0,0,null,border],
      [hem+.027,flare,.177*b],[hem+.037,flare,.177*b,0,0,null,border],
      [hem+.044,flare,.177*b],[hem+(.88-hem)*.56,(flare+.211*b)/2,.159*b],
      [.876,.206*b,.142*b],[.958,.19*b,.128*b],[1.058,waist+.013,.111*b]],cloth,pelvis,48,(v,t,i,x)=>{
        const fl=.009*(1-i/10)*Math.sin(t*15+.4);
        v[2]+=fl; v[1]+=.005*Math.cos(9*t);
        const part=Math.max(0,Math.min(1,.5+x*.95));
        if(i<=4 && hem<.45) v[4]=blend('shin-1','shin1',part);
        else if(i<=5) v[4]=blend('thigh-1','thigh1',part);
        else v[4]=i===6?blend(pelvis,'thigh'+Math.sign(x||1),Math.abs(x)*.4):pelvis;
      });
  }
  const tucked=uniform||o==='shirt';
  const bottom=tucked?1.024:skirt?1.016:.98;
  loft([[bottom,tucked||skirt?waist:.181*b,tucked||skirt?.098*b:.124*b,0,0,pelvis],
    [1.048,waist+.019,.122*b,0,0,blend(pelvis,'waist',.52)],
    [1.072,waist+.018,.114*b,0,0,'waist'],[1.107,waist+.006,.108*b,0,0,'waist'],
    [1.167,waist+.003,.104*b,0,0,we],[1.225,cw*.92,.107*b,0,0,we],
    [1.308,cw,depth,.003],[1.356,cw,depth,.002],[1.417,cw,.103*b,-.002],
    [1.454,cw*.95,.094*b,-.004],[1.475,cw*.79,.086,-.003],
    [1.501,.079,.072],[1.503,.068,.066]],c,chest,28,(v,t,i,x,z)=>{
      if(i<6) {
        v[2]+=.003*Math.sin(t*9+i*.43);
        v[0]*=1+.012*Math.cos(8*t-i*.4);
      }
      if(i===2||i===3) v[1]+=.009*Math.sin(t*3);
      if(i>4 && i<10 && f && z>0) v[2]+=.014*Math.exp(-(((Math.abs(x)-.42)/.33)**2))*Math.sin((i-4)*.61);
      if(i===10||i===11) v[3]=tint(c,.95);
    });
  if(tucked){
    loft([[1.003,waist+.018,.112*b],[1.041,waist+.018,.112*b]],leather,pelvis,24);
    box(0,1.021,.115*b,.054,.032,.009,uniform?gold:0x9a9388,pelvis);
    box(0,1.021,.121*b,.038,.018,.004,leather,pelvis);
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
      box(x*1.42,1.478,-.003,.116,.013,.059,ink,chest);
      for(let i=0;i<(p.role==='pilot'?2:3);i++)
        box(x*1.42+side*(.04-.015*i),1.486,-.003,.007,.004,.056,gold,chest);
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
    const path=sari?[[.12,.976,.072,pelvis],[.106,1.057,.118,'waist'],[0,1.184,.137,we],
      [-.094,1.34,.141,chest],[-.135,1.46,.106,chest],[-.133,1.49,0,chest]]:
      [[.116,1.481,-.071,chest],[.106,1.422,.105,chest],[.043,1.353,.147,chest],[-.052,1.357,.147,chest],[-.131,1.417,.106,chest],[-.137,1.49,.012,chest]];
    path.push([-.131,1.422,-.107,chest],[-.115,1.19,-.14,we],[-.11,.94,-.154,pelvis],[-.102,.76,-.164,pelvis]);
    // Parallel folds of the pallu / dupatta, edged in a woven colour.
    for(let k=-4;k<=4;k++){
      const a=path.map(([x,y,z,j],i)=>[x*b+(sari?.014:.008)*k,y+(i<4&&(sari||i>0)?.009*k:0),z*b+.003*Math.sin(k*2),.011,j]);
      cord(a,.014,Math.abs(k)===4?edge:tint(drape,1-.045*Math.abs(k)),chest,8);
    }
    if(sari) {
      for(let i=1;i<=3;i++) {
        const [x,y,z,j]=path[i];
        for(const k of [-.025,.025]) {
          const dx=x*b+k,dy=y+k*.65;
          panel([[dx-.007,dy,z*b+.014],[dx,dy-.009,z*b+.014],
            [dx+.007,dy,z*b+.014],[dx,dy+.009,z*b+.014]],edge,j);
        }
      }
    }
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
    const rad=(f?.9:1)*Math.sqrt(b);
    const joint=blend(fore,arm,.5);
    loft([[.854,.031,.027,0,a,hand],[.898,.032,.029,0,a,blend(hand,fore,.7)],
      [.979,.042,.04,0,(a+e)/2,fore],[1.069,.052,.049,0,e,fore],
      [1.121,.045,.045,-.002,e,blend(fore,arm,.22)],[1.15,.045,.046,-.002,e,joint],
      [1.184,.049,.049,0,e,blend(fore,arm,.8)],[1.255,.056,.057,0,(x+e)/2],
      [1.336,.049,.054,0,x],[1.383,.045,.05,0,x]],
      skin,arm,14,(v,t,i)=>{ const center=[a,a,(a+e)/2,e,e,e,e,(x+e)/2,x,x,x][i];v[0]=center+(v[0]-center)*rad;v[2]*=rad; });
    const sleeve=[[1.282,.067,.075,0,(x+e)/2],[1.301,.068,.077,0,(x+e)/2],[1.304,.067,.076,0,(x+e)/2],[1.38,.073,.087,0,x],
      [1.431,.072,.083,0,x],[1.455,.056,.068,0,x-side*.002,blend(arm,chest,.30)],[1.469,.04,.05,0,x-side*.01,blend(arm,chest,.63)],[1.475,.017,.028,0,x-side*.031,chest]];
    if(long) sleeve.unshift([.878,.042,.04,0,a,fore],[.916,.042,.041,0,a,fore],[.939,.049,.05,0,a,fore],
      [1.067,.064,.064,0,e,fore],[1.145,.058,.062,0,e,joint],[1.202,.064,.065,0,e]);
    for(let i=0;i<2;i++) sleeve[i][6]=o==='polo'||o==='tee'||sari?trim:tint(c,.84);
    loft(sleeve,c,arm,18,(v,t,i)=>{
      if(i<3)v[1]+=.006*Math.cos(t*2);
      if(i>1)v[2]+=.002*Math.sin(7*t);
    });
    // Thumb on the forward side of the relaxed hand. Four tapered fingers
    // wrap inward where they meet the luggage grip.
    const hold=side===1 && ['duffel','case','purse','tote','flag'].includes(p.bag);
    oval(a,.835,.001,.027,.057,.043,skin,hand);
    for(let i=0;i<4;i++) {
      const z=.026-i*.017, tip=.753+.008*Math.abs(i-1.2);
      cord([[a,.822,z,.010],[a+side*.004,.789,z,.009],[a-side*(hold?.021:.004),hold?.782:tip,z,.008],
        [a-side*(hold?.04:.012),hold?.801:tip+.001,z,.005]],.009,skin,hand,7);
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
