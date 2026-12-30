import {tint,blend,tau} from './surface.mjs';

export function portrait(g,p,m) {
  const {skin,hair,headScale:s}=m, f=p.female, child=p.age<15;
  const width=(.92+.026*(p.index*3%7))*(f?.965:1);
  const w=s*width, Y=y=>1.52+(y-1.52)*s;
  const h='head', brow=tint(hair,.66), lips=tint(skin,.59);
  lips.g*=.6; lips.b*=.8;
  const ball=(x,y,z,a,b,c,col,j=h,n=12)=>g.oval(x*w,Y(y),z*s,a*w,b*s,c*s,col,j,n);
  const line=(pts,r,col,j=h,n)=>g.cord(pts.map(([x,y,z,k])=>[x*w,Y(y),z*s,k===undefined?undefined:k*s]),r*s,col,j,n);
  const rings=(rows,c,j=h,n=24,shape)=>g.loft(rows.map(([y,a,b,z=0,x=0,bone=j])=>
    [Y(y),a*w,b*s,z*s,x*w,bone]),c,j,n,shape);
  const jaw=(child?.92:f?.91:1)*(.96+.023*(p.index%5));
  const chin=blend(h,'jaw',.84);
  rings([
    [1.538,.026,.025,.05,0,chin],[1.545,.042*jaw,.048,.033,0,chin],
    [1.559,.057*jaw,.064,.018,0,blend(h,'jaw',.54)],
    [1.58,.068*jaw,.079,.009,0,blend(h,'jaw',.18)],
    [1.598,.071,.087,.003],[1.617,.077,.094,-.001],
    [1.632,.078,.096,-.003],[1.645,.077,.096,-.005],
    [1.659,.078,.099,-.004],[1.672,.08,.099,-.004],
    [1.704,.081,.097,-.009],[1.73,.073,.081,-.012],
    [1.749,.051,.06,-.012],[1.759,.022,.03,-.012],[1.761,.002,.002,-.012]
  ],skin,h,40,(v,a,i,x,z)=>{
    if(z<0) return;
    const cheek=Math.exp(-(((Math.abs(x)-.48)/.31)**2));
    if(i===5||i===6) v[2]+=.006*s*cheek;
    if(i===7) v[2]-=.004*s*cheek;
    if(i===8||i===9) v[2]+=.003*s*cheek;
    if(i<5) v[2]+=.003*s*(1-Math.abs(x));
    if(i===7) v[3]=tint(skin,.83);
    if(i===5||i===6) {
      const tone=tint(skin,1+.042*cheek);
      tone.g*=1-.075*cheek; tone.b*=1-.05*cheek; v[3]=tone;
    }
  });
  const nose=(f?.91:1)*(.90+.04*(p.index%6));
  rings([[1.596,.004,.004,.095],[1.601,.013*nose,.011,.098],
    [1.607,.012*nose,.014,.101],[1.614,.009*nose,.012,.1],
    [1.633,.007,.009,.095],[1.655,.008,.006,.089],[1.663,.01,.004,.089]],skin,h,14);
  const eyeSep=.031+((p.index%5)-2)*.0012;
  for(const side of [-1,1]) {
    ball(side*.011*nose,1.604,.098,.0075,.006,.008,skin);
    ball(side*.009*nose,1.601,.105,.0034,.0019,.0026,tint(skin,.24));
    ball(side*.078,1.622,-.003,.012,.022,.014,skin);
    ball(side*.084,1.623,.003,.005,.014,.009,tint(skin,.6));
    if(f && !child) ball(side*.081,1.601,.004,.004,.005,.004,0xebb751);
    const eye=side*eyeSep, lid='lid'+side;
    const points=(pts)=>pts.map(([x,y,z,r])=>[eye+side*x,y,z,r]);
    ball(eye,1.643,.084,.0143,.0052,.0063,0xd9c6af,lid,18);
    ball(eye,1.643,.090,.0053,.0051,.0018,0x44251c,lid);
    ball(eye,1.643,.091,.0031,.0034,.0013,0x171317,lid);
    ball(eye-.0015,1.645,.092,.0012,.0012,.0007,0xfff6dc,lid,6);
    line(points([[-.016,1.642,.092,.0007],[-.01,1.647,.092],[0,1.649,.091],[.01,1.647,.088],[.016,1.644,.082,.0005]]),.0015,brow,lid);
    line(points([[-.017,1.658,.096,.001],[0,1.663,.094],[.008,1.664,.09],[.024,1.659,.077,.0006]]),f?.0024:.0034,brow);
    line(points([[-.013,1.641,.09,.0006],[0,1.638,.089],[.011,1.641,.087,.0007]]),.0012,tint(skin,.7),lid);
    if(p.age>=47) {
      line(points([[-.011,1.635,.095,.0004],[.003,1.632,.092],[.018,1.635,.084,.00035]]),.0008,tint(skin,.72));
    }
    if(p.face.includes('specs')) {
      const frame=0x30252a, loop=[];
      for(let i=0;i<=24;i++){
        const a=tau*i/24, r=Math.cos(a);
        loop.push([eye+.022*r,1.641+.016*Math.sin(a),.103-.004*side*r]);
      }
      line(loop,.0015,frame);
      line([[eye+side*.021,1.646,.1],[side*.078,1.643,.056],[side*.084,1.642,-.01]],.0017,frame);
    }
  }
  if(p.face.includes('specs')) line([[-.012,1.644,.108],[0,1.648,.109],[.012,1.644,.108]],.0016,0x30252a);
  if(p.face.includes('bindi')) ball(0,1.668,.098,.0036,.004,.0015,0x991929);
  ball(0,1.581,.091,.018,.0037,.002,0x481e1c);
  line([[-.02,1.584,.088,.001],[-.008,1.585,.093],[0,1.584,.094],[.008,1.585,.093],[.02,1.584,.088,.001]],.0026,lips);
  line([[-.019,1.583,.088,.001],[0,1.578,.093],[.019,1.583,.088,.001]],.003,tint(lips,1.28),'jaw');
  if(/grey|beard|moustache/.test(p.face)) {
    for(const side of [-1,1]){
      line([[0,1.593,.093,.003],[.013*side,1.591,.093],[.024*side,1.585,.085,.004],[.03*side,1.579,.078,.001]],.005,hair);
    }
    if(!p.face.includes('moustache')) {
      rings([[1.528,.014,.022,.05],[1.537,.039,.046,.036],[1.552,.055,.063,.023],
        [1.573,.07,.082,.012],[1.612,.082,.095,0]],hair,'jaw',28,(v,a,i,x,z)=>{
        if(i>=3 && z>0) v[1]-=Math.pow(z,3)*.043*(i-2)*.55*s;
      });
    }
  }
  const cap=p.role==='master', style=p.hair;
  const cover=style==='scarf', turban=style==='turban';
  const base=cover||turban?p.trim:hair;
  const bald=style==='bald', curls=style==='curls';
  const lift=curls?.015:cap?.002:.009;
  rings([[1.61,.081,.099,-.006],[1.665,.085,.104,-.007],[1.71,.085,.102,-.009],
    [1.736+lift,.076,.089,-.011],[1.755+lift,.055,.067,-.012],[1.765+lift,.02,.03,-.012],
    [1.766+lift,.001,.001,-.012]],base,h,32,(v,a,i,x,z)=>{
      const rise=.085*Math.max(0,z)**.6+.019*x*x+.008*x*z;
      if(i<3) v[1]+=s*(rise*(1-i*.36)-.018*Math.max(0,-z));
      if(!bald&&!cap&&!turban&&!cover){
        const part=Math.exp(-(((x-.47)/.12)**2))*Math.max(0,z);
        v[1]+=s*(.009*Math.max(z,0)*(.45-x)-.005*part);
        v[2]+=s*(.006*Math.max(z,0)-.003*part);
        v[3]=tint(base,1-.51*part+.12*Math.cos(a*17+i*.82));
      }
      if(bald) { v[2]-=s*.055*Math.max(z,0); v[1]-=s*.035; }
    });
  if(curls) for(let i=0;i<24;i++){
    const a=i*2.399, k=Math.sqrt((i+.5)/24);
    ball(.073*k*Math.cos(a),1.768-.056*k*k+.018*Math.sin(a)*k,.082*k*Math.sin(a)-.01,.022,.023,.024,tint(hair,.7+.11*(i%5)));
  }
  if(!bald&&!turban&&!cover&&!cap&&!curls) {
    for(const side of [-1,1]) {
      line([[side*.069,1.694,.043,.013],[side*.077,1.666,.024,.009],[side*.077,1.632,.018,.003]],.009,hair);
    }
  }
  if(style==='bun') ball(0,1.67,-.111,.056,.052,.049,hair);
  if(style==='pony' || style==='braid' || style==='tails') {
    for(const side of style==='tails'?[-1,1]:[0]){
      const x=.085*side,z=side?-.057:-.117;
      line([[x,1.681,z+.024],[x*1.28,1.64,z-.024],[x*1.4,1.554,z-.032,.026],[x*1.38,1.46,z-.028,.01]],.032,hair);
      ball(x*1.14,1.66,z,.032,.009,.032,p.trim);
      if(style==='braid') for(let i=0;i<10;i++) ball(.009*(i%2?1:-1),1.631-i*.021,-.151,.019,.023,.02,hair);
    }
  }
  if(style==='bob'||cover) {
    for(const side of [-1,1]) line([[side*.064,1.709,.002],[side*.08,1.651,-.009],[side*.079,1.59,-.013],[side*.072,cover?1.495:1.548,-.031,.024]],.028,base);
    ball(0,1.602,-.079,.084,cover?.127:.08,.052,base);
  }
  if(turban) {
    ball(0,1.724,-.007,.099,.085,.121,base);
    for(let i=0;i<6;i++) line([[-.096,1.711+i*.006,0],[-.07,1.712+i*.009,.071],[0,1.68+i*.014,.108],[.071,1.711+i*.009,.072],[.094,1.71,0]],.011,tint(base,1+i*.04));
  }
  if(cap){
    rings([[1.684,.088,.104],[1.715,.09,.106],[1.733,.109,.122],[1.757,.105,.117],[1.766,.084,.091]],0x202939);
    rings([[1.699,.092,.108],[1.706,.093,.11]],0xe5bb61);
    ball(0,1.687,.079,.09,.008,.071,0x111721);
    ball(0,1.721,.119,.011,.013,.004,0xe2b04a);
  }
}
