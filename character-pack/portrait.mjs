import {tint,blend,tau} from './surface.mjs';

const clamp=x=>Math.max(0,Math.min(x,1));
const bell=x=>Math.exp(-x*x);
const bump=(x,y)=>bell(x)*bell(y);

// Hermite interpolation of measured sections in local millimetres. The face,
// lids, lips, brows and hair all query the same continuous contour.
function section(rows,y) {
  let i=1;
  while(i<rows.length-1 && y>rows[i][0]) i++;
  const a=rows[i-1], b=rows[i], prev=rows[Math.max(i-2,0)], next=rows[Math.min(i+1,rows.length-1)];
  const d=b[0]-a[0], t=clamp((y-a[0])/d);
  return a.slice(1).map((v,j)=>{
    const k=j+1, u=d*(b[k]-prev[k])/(b[0]-prev[0]), w=d*(next[k]-v)/(next[0]-a[0]);
    return v+(b[k]-v)*t*t*(3-2*t)+t*(1-t)*(u*(1-t)-w*t);
  });
}

export function portrait(g,p,m) {
  const {skin,hair,headScale:s}=m, f=p.female, child=p.age<15;
  const variation=k=>Math.sin((p.index+1)*k+1.8);
  const w=s*(1+.054*variation(2.91))*(f?.955:1);
  const Y=y=>1.52+(y-1.52)*s, h='head', brow=tint(hair,.73);
  const ball=(x,y,z,a,b,c,col,j=h,n=12)=>g.oval(x*w,Y(y),z*s,a*w,b*s,c*s,col,j,n,12);
  const line=(pts,r,col,j=h,n)=>g.cord(pts.map(([x,y,z,k])=>[x*w,Y(y),z*s,k===undefined?undefined:k*s]),r*s,col,j,n);
  const rings=(rows,c,j=h,n=32,shape)=>g.loft(rows.map(([y,a,b,z=0,x=0,bone=j])=>
    [Y(y),a*w,b*s,z*s,x*w,bone]),c,j,n,shape);
  const point=(x,y,z,c,bone=h)=>[x*w/1000,Y(1.52+y/1000),z*s/1000,c,bone];
  const age=clamp((p.age-32)/35), jaw=(f?.978:1)*(1+.042*variation(4.32));
  const cheeks=3.2+(p.build-1)*6+(child?1.6:0);
  const chin=child?26:18+variation(5.6)*3;
  const outline=[
    [chin,4,6,65],[chin+3,23*jaw,26,51],[chin+10,37*jaw,46,36],
    [49,(child?50:56)*jaw,67,15],[65,(child?60:63)*jaw,76,9],[80,68*jaw,84,4],
    [99,72,92,-2],[110,73,94,-4],[124,73,94,-5],
    [141,76,98,-5],[161,77,99,-7],[187,73,94,-10],
    [208,60,74,-10],[221,42,51,-11],[229,23,30,-12],[232,2,3,-12]
  ];
  const eyeY=child?118:123, spacing=31+variation(1.8)*1.8;
  const noseY=child?90:84+variation(1.1)*2.4;
  const noseW=(child?.88:1)+variation(2.48)*.104;
  const projection=(child?.71:f?.91:1)+variation(3.3)*.083;
  const mouthY=child?69:60+variation(.748)*2, mouthW=(child?19:23)+variation(5.93)*2;
  const smile=1.8+variation(2.52)*1.6+(child?1.4:0);
  const seam=x=>mouthY+smile*(x/mouthW)**2+.66*Math.sin(Math.abs(x)*.39)-.48;
  const moustache=/grey|beard|moustache/.test(p.face), beard=moustache&&!p.face.includes('moustache');
  function features(x,y){
    const u=Math.abs(x), eye=u-spacing, dy=y-eyeY, nx=u/noseW, ny=y-noseY;
    const my=y-mouthY;
    return (
      // Zygomatic arch, recessed orbits, brow ridge and temples.
      cheeks*bump((u-43)/23,(dy+21)/21)+2.3*bump((u-49)/19,dy/31)
      -6.8*bump(eye/20,dy/12)+3.4*bump(eye/14,dy/6)
      +(f?2.6:4)*bump((eye+3)/22,(dy-12)/7)
      -1.8*bump((u-59)/11,(dy-10)/15)
      -1.24*age*bump(eye/16,(dy+10-.013*eye*eye)/2.4)
      // Bridge, tip, columella, alae and the soft recess behind each wing.
      +projection*(14.6*bump(nx/(8+.083*Math.max(0,ny)),(ny-21)/23)
        +17*bump(nx/10,(ny-4)/10)+6*bump(nx/4,(ny+4)/5)
        +9*bump((nx-12)/6.2,ny/6.8)-2*bump((nx-18)/3,ny/6))
      -2.6*bump((nx-8)/6,(ny+5)/2.5)
      +1.4*bump((u-4)/2.9,(my-11)/7)
      +4.7*bump(u/27,my/17)+2.3*bump(u/16,(my+23)/9)
      -1.5*bump(u/15,(my+11)/4)
      -(.67+age*1.44)*bump((u-21+.41*(my-12))/3.6,(my-9)/15)
      -1.8*bump((u-mouthW)/4,my/4)
    );
  }
  function surface(x,y) {
    const [width,d,z]=section(outline,y);
    const cos=Math.sqrt(clamp(1-(x/width)**2));
    return z+d*cos+features(x,y)*clamp(cos*3);
  }
  const rows=[];
  for(let y=chin;y<232;y+=y<45?2:y<144?1.75:y<205?4:2) rows.push([y,...section(outline,y)]);
  rows.push(outline.at(-1));
  const count=116;
  g.loft(rows,skin,h,count,(v,a,i)=>{
    const [y,width,d,z]=rows[i];
    // Concentrate vertices at the features facing +Z.
    const t=a-.65*Math.sin(a), x=width*Math.sin(t), cs=Math.cos(t), u=Math.abs(x);
    const front=clamp(cs*3), eye=u-spacing, dy=y-eyeY;
    const cheek=bump((u-42)/21,(dy+22)/15)*front;
    const socket=bump(eye/21,dy/11)*front;
    const shade=.76+.24*clamp((y-chin)/17)-.32*socket-.25*bump(x/17,(y-noseY+5)/4)*front;
    const tone=tint(skin,shade+.023*variation(i*143+t*19));
    if(age>.24 && y>146 && y<180) {
      const crease=bell((y-158+2*Math.cos(x*.07))/1.05)+bell((y-166+2*Math.cos(x*.065))/1.21);
      tone.multiplyScalar(1-.23*age*crease*front*bell(x/42));
    }
    tone.r*=1+.105*cheek; tone.g*=1-.099*cheek-.095*socket; tone.b*=1-.08*cheek;
    if(beard && y<126) {
      const limit=mouthY-12+Math.pow(u/71,2.9)*65+variation(i*3+t*50)*2;
      tone.lerp(tint(hair,.89+.26*Math.sin(83*t+Math.cos(i*7+t*91)*3)),clamp((limit-y)/10)*clamp((cs+.25)*4));
    }
    const bone=blend(h,'jaw',clamp((mouthY+2-y)/12)*clamp(cs+.63));
    const vertex=point(x,y,z+d*cs+features(x,y)*front,tone,bone);
    for(let k=0;k<5;k++)v[k]=vertex[k];
  });

  for(const side of [-1,1]) {
    const eye=side*spacing, lid='lid'+side;
    const span=(child?14.4:14)+variation(1.41)*.95;
    const aperture=(child?4.72:f?4.25:3.8)+variation(1.65)*.47-age*.65;
    // A curved palpebral opening. Iris and pupil are clipped by the eye
    // contour, with a shaded upper lid and a thin moist lower rim.
    function lens(q,r) {
      const x=eye+side*q*span, arch=Math.max(0,1-q*q)**.78;
      const y=eyeY+1.15*q+arch*aperture*(r-.15*q+.15);
      const z=surface(x,y)+.65+arch*(2.7-1.2*r*r);
      return [x,y,z];
    }
    g.sheet(38,14,(u,v)=>{
      const q=(u*2-1)*side, r=v*2-1;
      const [x,y,z]=lens(q,r);
      const rad=Math.hypot(x-eye,y-eyeY-.65);
      const shade=(.32+.52*(1-q*q))*(1-.61*v**2);
      const tone=tint(rad<3.18?0x140f0c:rad<5.4?0x4d3020:rad<6.22?0x25171a:0xe6d5c2,shade);
      return point(x,y,z,tone,lid);
    });
    for(const edge of [-1,1]){
      const top=edge>0;
      g.sheet(28,6,(u,v)=>{
        const q=(u*2-1)*side, [x,y,z]=lens(q,edge);
        const dy=v*(1+(1-q*q)*(top?5.8:4.25))*edge;
        const dz=(z-surface(x,y))*(1-v)+.22+Math.sin(v*Math.PI)*1.1;
        const c=top&&v<.19?brow:tint(skin,top&&v>.74?.53:!top&&v<.1?.58:.98);
        return point(x,y+dy,surface(x,y+dy)+dz,c,blend(lid,h,v));
      });
    }
    const [gx,gy,gz]=lens(-side*.148,.44);
    ball(gx/1000,1.52+gy/1000,gz/1000,.00093,.0009,.00052,0xfff5db,lid,8);
    g.sheet(32,5,(u,v)=>{
      const t=side===1?u:1-u;
      const x=eye+side*(t*43-20);
      const y=eyeY+(f?14:12)+4.3*Math.sin(3.55*t)-.94*Math.cos(5*t)
        +(v-.5)*(f?4.7:6.6)*Math.sin(Math.PI*t)**.54+.245*Math.cos(49*t+v);
      const c=tint(brow,.86+.29*Math.sin(t*125-v*3)).lerp(tint(skin,.7),.57*(2*v-1)**4+.29*t**5);
      return point(x,y,surface(x,y)+.56,c);
    });
    g.sheet(12,4,(u,v)=>{
      const q=2*u-1, x=side*noseW*8.6+q*4.4;
      const y=noseY-4.6+side*q+(v-.5)*3.1*(1-q*q);
      return point(x,y,surface(x,y)+.39,tint(skin,.095+.41*q*q));
    });
    // Rolled helix around a recessed concha.
    ball(side*.073,1.622,-.004,.01,.026,.014,tint(skin,.83));
    const rim=[];
    for(let i=0;i<=28;i++){
      const t=tau*i/28;
      rim.push([side*(.079+.004*Math.cos(t)),1.624+.022*Math.cos(t),-.005+.012*Math.sin(t)-.004*Math.cos(t)]);
    }
    line(rim,.0033,skin);
    line([[.081*side,1.613,.001],[.085*side,1.629,-.004],[.084*side,1.639,.002,.001]],.0024,skin);
    if(f&&!child)ball(side*.078,1.599,.001,.0034,.005,.0034,0xebb751);
    if(age>.3) {
      for(let j=0;j<3;j++)g.sheet(12,2,(u,v)=>{
        const x=eye+side*(11+u*14),y=eyeY-1-(j-1)*u*5-1.8+(v-.5);
        return point(x,y,surface(x,y)+.2,tint(skin,.92-age*.36*Math.sin(u*Math.PI)));
      });
    }
    if(p.face.includes('specs')) {
      const frame=0x30252a, loop=[];
      for(let i=0;i<=40;i++){
        const a=tau*i/40,r=Math.cos(a);
        loop.push([eye*.001+.023*r,1.642+.016*Math.sin(a),.106-.005*side*r]);
      }
      line(loop,.0012,frame);
      line([[eye*.001+side*.022,1.646,.101],[side*.078,1.643,.056],[side*.084,1.642,-.01]],.00155,frame);
    }
  }
  if(p.face.includes('specs')) line([[-.012,1.644,.111],[0,1.648,.113],[.012,1.644,.111]],.00155,0x30252a);
  if(p.face.includes('bindi')) ball(0,1.67,surface(0,150)*.001,.00295,.0031,.00082,0x9e1122);

  // Paired lip surfaces and a dark flexible inner seam. The lower edge
  // follows the jaw, including the chin and beard during conversation.
  for(const sign of [-1,0,1]) g.sheet(36,7,(u,v)=>{
    const q=2*u-1,x=q*mouthW, taper=(1-q*q)**.86;
    const height=sign>0?5.8+1.8*bell((Math.abs(x)-6)/3):7.4;
    const y=seam(x)+taper*(sign===0?.59*(2*v-1):sign*(.14+height*v));
    const c=tint(skin,sign===0?.075:sign===1?.65:.95);
    c.g*=f?.45:.62;c.b*=.76;
    if(sign)c.lerp(tint(skin,.8),v**4);
    else if(v>.71 && v<.98 && Math.abs(q)<.81) {
      c.set(0xc9afa0).multiplyScalar(.72+.09*Math.cos(x*.94));
    }
    const z=surface(x,y)+.49+taper*(sign===0?.92:2.3*(1-v)+1.44*Math.sin(v*Math.PI));
    return point(x,y,z,c,blend(h,'jaw',sign>0?0:sign<0?taper:(1-v)*taper));
  });
  if(moustache) for(const side of [-1,1]){
    g.sheet(34,7,(u,v)=>{
      const q=side>0?u:1-u, x=side*(.1+29*q), y=mouthY+4-8*q**3+
        (9+2*Math.sin(q*4))*v*(1-q**5)+.61*Math.sin(q*121+v);
      return point(x,y,surface(x,y)+1+2*Math.sin(v*Math.PI),tint(hair,1+.36*Math.sin(112*q+v*5)));
    });
  }


  const cap=p.role==='master',style=p.hair;
  const cover=style==='scarf', turban=style==='turban',base=cover?p.trim:hair;
  const bald=style==='bald', curls=style==='curls';
  // Follow the skull from the temple and nape to the crown, with parting,
  // directional locks, and a hairline that varies at the temples.
  const length=cap?2:style==='crop'?4:curls?18:f?8:11;
  const part=f?-.09:.49;
  const locks=Array.from({length:26},(_,i)=>[i,1,1]);
  g.loft(locks,base,h,152,(v,a,i,sn,cs)=>{
    const t=i/25, front=Math.max(0,cs), temple=bell((front-.29)/.1)*sn**2;
    const root=90+40*sn**2+87*front**2-22*temple+8*front*sn
      +1.96*Math.sin(a*11)+.94*Math.cos(a*35)+(bald?92*front:0);
    const y=Math.min(232,root)+(232-Math.min(232,root))*Math.sin(t*1.569);
    const [width,d,z]=section(outline,y);
    const strand=a+.43*t*(1-t)+.07*Math.sin(3*a+4*t)+(curls?.077*Math.sin(12*a-19*t):0);
    const split=bell((sn-part)/.023)*front;
    const ridge=.48*Math.sin(strand*37)+.34*Math.sin(strand*64)+.18*Math.cos(strand*18);
    const vol=(bald?clamp((231-root)/44):1)*(1+length*(.88+(.37*front-.3*sn*front-.52*split)*(1-t*t))+ridge*(curls?10:1.45)*(1-t*t))*Math.min(1,i*.63);
    const radius=vol*Math.cos(1.57*t);
    const c=tint(base,(1+.36*ridge+.1*Math.cos(a*57))*(.88+.12*Math.sin(9*t+a)));
    if(!cover&&!turban) c.lerp(tint(skin,.51),Math.max(split*.32,i===0?.31:0));
    const xyz=point((width+radius)*sn,y+vol*Math.sin(1.57*t),z+(d+radius)*cs,c);
    for(let k=0;k<5;k++)v[k]=xyz[k];
  });
  if(style==='bun') ball(0,1.67,-.111,.056,.052,.049,hair);
  if(style==='pony' || style==='braid' || style==='tails') {
    for(const side of style==='tails'?[-1,1]:[0]){
      const x=.075*side,z=side?-.057:-.117;
      line([[x,1.681,z+.024],[x*1.17,1.674,z-.009],[x*1.32,1.65,z-.016],[x*1.37,1.614,z-.023,.022],[x*1.34,1.567,z-.032,.018],[x*1.24,1.498,z-.028,.008]],.022,hair);
      ball(x*1.14,1.663,z-.01,.024,.006,.024,p.trim);
      if(style==='braid') for(let i=0;i<10;i++) ball(.009*(i%2?1:-1),1.631-i*.021,-.151,.019,.023,.02,hair);
    }
  }
  if(style==='bob'||cover) {
    // Open a continuous curtain of hair around the face.
    g.sheet(78,17,(u,v)=>{
      const a=1.01+u*(tau-2.02), k=1-v;
      const wave=1.7*Math.sin(41*a+v*5)+1.2*Math.cos(19*a-v*3);
      const rad=1-.34*v**5+.06*Math.sin(4*v);
      const x=(82+wave)*Math.sin(a)*rad;
      const z=(105+wave)*Math.cos(a)*rad-12-12*k;
      const y=209-(cover?222:163)*k+2.5*wave*k**4;
      return point(x,y,z,tint(base,.98+wave*.101));
    });
  }
  if(turban) {
    const fabric=p.trim;
    ball(0,1.723,-.007,.098,.079,.116,fabric,h,48);
    const folds=Array.from({length:38},(_,j)=>[j,1,1]);
    g.loft(folds,fabric,h,76,(v,a,i,x,z)=>{
      const t=i/37, front=Math.max(0,z);
      const drape=front**3*(.028*Math.abs(x)-.022+.012*x*(t-.5));
      const y=1.693+.094*t+drape*(1-t)+.012*x*(t-.54);
      const pleat=Math.sin(35*t+3*x*front+1.4*Math.sin(a*2));
      const r=.89+.147*Math.sin(Math.PI*t)-.22*t**4+.017*pleat;
      v[0]=.101*r*x*w;v[1]=Y(y);v[2]=(-.007+.123*r*z)*s;
      v[3]=tint(fabric,1+.15*pleat);
    });
  }
  if(cap){
    rings([[1.684,.088,.104],[1.715,.09,.106],[1.733,.109,.122],[1.757,.105,.117],[1.766,.084,.091]],0x202939);
    rings([[1.699,.092,.108],[1.706,.093,.11]],0xe5bb61);
    ball(0,1.687,.079,.09,.008,.071,0x111721);
    ball(0,1.721,.119,.011,.013,.004,0xe2b04a);
  }
}
