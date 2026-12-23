import { THREE, PI, box, boxUV, cyl } from '../lib/util.js';

// All components go into the station's existing static batch. Front is z=0.
export function concourse(b,S,plan,L,D,y0) {
  const {wall,trim,motif,levels,bay,code}=plan;
  const ivory='#f3e6ce', slate='#34485a', brass='#cc9843';
  const H=4.8+3.6*(levels-1), top=y0+H, center=-D/2;
  const solid=(geo,x,y,z,color,rx=0,ry=0,rz=0)=>b.add(geo,S.plain,x,y,z,rx,ry,rz,1,1,1,new THREE.Color(color));
  const bar=(x,y,z,w,h,d,c,angle=0)=>solid(box(w,h,d),x,y,z,c,0,0,angle);
  const arch=(x,y,z,r,c)=>{
    solid(new THREE.TorusGeometry(r,.22,5,18,PI),x,y,z,c);
    for(const dir of [-1,1])bar(x+r*dir,(y+y0)/2,z,.42,y-y0,.55,c);
  };
  const dome=(x,y,r,c)=>{
    solid(cyl(r*.9,1.4,12),x,y+.7,center,ivory);
    solid(new THREE.SphereGeometry(r,14,8,0,2*PI,0,PI/2),x,y+1.4,center,c);
    solid(new THREE.ConeGeometry(.27,1.6,8),x,y+r+2.2,center,brass);
  };
  const tower=(x,h,w,c)=>{
    bar(x,top+h/2,center,w,h,D,c);
    for (const i of [0,h-.48,h]) bar(x,top+i,center,w+1,.31,D+.86,ivory);
    for(const [z,dir] of [[.25,1],[-D-.25,-1]]) {
      const y=top+h*.6;
      solid(new THREE.CircleGeometry(1.58,24),x,y,z,ivory,0,dir===1?0:PI);
      solid(new THREE.TorusGeometry(1.58,.13,5,24),x,y,z,slate);
      for(let i=0;i<12;i++){
        const a=i*PI/6;
        bar(x+1.32*Math.sin(a),y+1.32*Math.cos(a),z+dir*.06,.09,.22,.06,slate,-a);
      }
      bar(x+.32,y+.23,z+dir*.11,.86,.11,.09,slate,.62);
      bar(x-.38,y+.43,z+dir*.13,1.24,.095,.09,slate,-.85);
    }
  };
  const pitch=(x,y,w,d,rise,c)=>{
    const a=Math.atan2(rise,d/2);
    for(const dir of [-1,1])solid(box(w,.32,Math.hypot(d/2,rise)),x,y+rise/2,center+dir*d/4,c,dir*a);
    bar(x,y+rise,center,w+.2,.32,.38,c);
    const shape=new THREE.Shape([new THREE.Vector2(-d/2,0),new THREE.Vector2(d/2,0),new THREE.Vector2(0,rise)]);
    solid(new THREE.ExtrudeGeometry(shape,{depth:w-1.4,bevelEnabled:false}),x-w/2+.7,y,center,wall,0,PI/2);
  };
  b.add(boxUV(L,H,D,4),S.wall,0,y0+H/2,center,0,0,0,1,1,1,new THREE.Color(wall));
  const entrance=Math.min(22,L*.42);
  for (const [z,dir] of [[0,1],[-D,-1]]) {
    for(let floor=0;floor<levels;floor++){
      const y=y0+floor*3.6;
      const ribbon=motif==='ribbon';
      bar(0,y+4.5,z+dir*.23,L+.6,ribbon?1.12:.4,.64,trim);
      if(ribbon) bar(0,y+3.88,z+dir*.4,L+.9,.19,1.06,ivory);
      for(let x=bay/2;x<L/2-.9;x+=bay)for(const side of [-1,1]){
        if (!floor && x<entrance/2) continue;
        const xx=x*side, h=floor?2.1:3.05;
        b.add(box(Math.min(bay-1,L-2*x),h,.23),S.glass,xx,y+2.38,z+dir*.12);
        bar(xx,y+2.38,z+dir*.27,.11,h,.1,ivory);
        if(motif==='arcade'&&!floor) arch(xx,y+2.7,z+dir*.42,bay*.34,trim);
        if(motif==='fins'||motif==='timber'||motif==='tawi')bar(xx-side*bay*.5,y+2.54,z+dir*.45,.28,3.75,.95,trim);
      }
    }
    b.add(box(entrance,4.2,.27),S.glass,0,y0+2.1,z+dir*.16);
    for(let i=-3;i<=3;i++)bar(entrance*i/6,y0+2.1,z+dir*.39,.23,4.2,.25,ivory);
    if(['tawi','arcade','minarets','pediment'].includes(motif)){
      for(let i=-1;i<=1;i++)arch(i*entrance/3,y0+2.6,z+dir*.6,entrance*.15,trim);
    }
    if(motif==='mural'||motif==='ribbon'){
      for(let i=-12;i<=12;i++)for(const dir2 of [-1,1])
        bar(i*.85+dir2*.208,top-.96,z+dir*.59,.58,.57,.18,i%3?trim:brass,PI/4);
    }
    if(motif==='wave'){
      for(let k=0;k<16;k++){
        const a=PI*(k+.5)/16;
        bar(Math.cos(a)*12,y0+4+4*Math.sin(a),z+dir*1.1,2.5,.52,2.9,trim,Math.atan2(-4*Math.cos(a),12*Math.sin(a)));
      }
    }
  }
  if(['veranda','timber','pavilion','clock'].includes(motif))pitch(0,top,L+2,D+2.5,3,trim);
  if(motif==='pavilion'){
    bar(0,top+1.6,center,18,3.2,D,wall);
    pitch(0,top+3.2,20,D+3,3.8,trim);
  }
  if(motif==='pediment'||motif==='tawi'){
    const gable=new THREE.Shape([new THREE.Vector2(-13,0),new THREE.Vector2(13,0),new THREE.Vector2(0,4.3)]);
    solid(new THREE.ExtrudeGeometry(gable,{depth:D+1,bevelEnabled:false}),0,top,-D-.5,wall);
    for(const s of [-1,1])bar(6.75*s,top+2.2,center,14.4,.48,D+1.6,trim,-s*.32);
  }
  if(['tawi','clock'].includes(motif)||['MYS','ST'].includes(code)){
    tower(0,code==='CBE'?12:8,code==='JAT'?6:8,code==='CBE'?'#edb347':trim);
    if(code==='JAT'||code==='PUNE')pitch(0,top+8.2,9,D+1.5,2.6,trim);
  }
  if(motif==='cupola'||motif==='minarets'){
    if (code!=='MYS') dome(0,top,4,trim);
    for (const s of [-1,1]){
      const x=(L/2-4)*s;
      bar(x,top+2.2,center,5,4.4,6,wall);
      dome(x,top+4.4,2.58,trim);
    }
  }
  if(motif==='spire')for(let i=0;i<(code==='MDU'?3:7);i++)bar(0,top+.62+i*1.22,center,15-i*1.8,1.24,D*(1-i*.13),i%2?trim:wall);
  if(motif==='ribbon'){
    for(let i=-5;i<=5;i++)bar(i*3.6,top+1.5,center,.3,3,D,trim);
    bar(0,top+3,center,42,.62,D+2,ivory);
    for(const x of [-L*.37,L*.37])bar(x,top+1.6,center,6,3.2,D,trim);
  }
  if(motif==='wave' || code==='ERS'){
    const w=code==='VSKP'?21:code==='PRYJ'?17:13;
    for(const [z,dir] of [[.82,1],[-D-.82,-1]]){
      solid(new THREE.TorusGeometry(1,.066,6,32,PI),0,top-.4,z,trim);
      b.add(new THREE.TorusGeometry(1,.062,5,32,PI),S.plain,0,top-.4,z,0,0,0,w,7,12,new THREE.Color(trim));
      for(let i=-8;i<=8;i++){
        const h=Math.sqrt(1-(i/9)**2)*7;
        bar(i*w/9,top+h/2-.4,z,.2,h,.4,ivory);
      }
    }
    b.add(new THREE.CylinderGeometry(w,w,D+1.4,24,1,false,-PI/2,PI),S.glass,0,top-.42,center,-PI/2,0,0,1,1,7/w);
  }
  if (motif==='mural' || code==='DHN') {
    for(const side of [-1,1]){
      const x=side*(L*.33);
      bar(x,top+1.2,center,bay*3,2.4,D+.4,trim);
      for(const z of [.48,-D-.48])for(let i=-3;i<=3;i++)bar(x+i*1.6,top+1.2,z,.94,.94,.4,ivory,PI/4);
    }
    if(code==='RNC'||code==='DHN')pitch(0,top,bay*6,D+2,5,trim);
  }
  if(code==='MYS'||code==='NGP')for(let j=-2.5;j<=2.5;j++){
    solid(cyl(.51,5.2,10,.63),j*4,y0+2.6,-D-5.2,ivory);
    bar(j*4,y0+4.9,-D-5.2,1.4,.5,1.4,ivory);
  }
  return top+(motif==='ribbon'?1.55:-1.15);
}
