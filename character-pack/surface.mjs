import * as T from 'three';

export const tau = 2 * Math.PI;
export const tint = (color, k) => new T.Color(color).multiplyScalar(k);
export const blend = (a,b,t) => t<=0 ? a : t>=1 ? b : [a,b,t];

// Build indexed surfaces directly in bind space. Each vertex can bridge two
// joints. Rings have shared seam vertices so normals stay smooth all around.
export function sculpt(joints) {
  const pos=[], rgb=[], indices=[], weights=[], faces=[];
  const colors=new Map(), fabrics=[];
  let currentFabric=0;
  function fabric(kind){currentFabric=kind;}
  function vertex(x,y,z,shade,bone) {
    let c=shade.isColor ? shade : colors.get(shade);
    if (!c) { c=new T.Color(shade); colors.set(shade,c); }
    fabrics.push(currentFabric); pos.push(x,y,z); rgb.push(c.r,c.g,c.b);
    const [a,b,w]=typeof bone==='string' ? [bone,bone,0] : bone;
    indices.push(joints[a],joints[b],0,0); weights.push(1-w,w,0,0);
  }
  function band(start,n) {
    for(let i=0;i<n;i++) {
      const a=start+i,b=start+(i+1)%n;
      faces.push(a,b,b+n,a,b+n,a+n);
    }
  }
  // Each row lists height, half width, half depth, centre Z, centre X,
  // optional joint weights and optional colour.
  function loft(rows,color,bone,n=16,shape=null,power=1) {
    const base=pos.length/3;
    rows.forEach(([y,w,d,z=0,x=0,j=bone,c=color],r)=>{
      for(let i=0;i<n;i++) {
        const a=tau*i/n, sn=Math.sin(a), cs=Math.cos(a);
        const curve=v=>Math.sign(v)*Math.abs(v)**power;
        const v=[x+w*curve(sn),y,z+d*curve(cs),c,j];
        if(shape) shape(v,a,r,sn,cs);
        vertex(...v);
      }
      if(r) band(base+(r-1)*n,n);
    });
    const last=base+(rows.length-1)*n;
    for(let i=1;i<n-1;i++) faces.push(base,base+i+1,base+i,last,last+i,last+i+1);
  }
  function oval(x,y,z,w,h,d,color,bone,n=12,levels=8,shape) {
    const rows=[];
    for(let k=0;k<=levels;k++) {
      const a=(k/levels-.5)*3.139;
      rows.push([y+h*Math.sin(a),w*Math.cos(a),d*Math.cos(a),z,x]);
    }
    loft(rows,color,bone,n,shape);
  }
  function box(x,y,z,w,h,d,color,bone,r=.006) {
    const b=Math.min(r,h*.32,w*.17,d*.17);
    loft([[-h/2,b],[-h/2+b,0],[h/2-b,0],[h/2,b]].map(([dy,k])=>
      [y+dy,w/2-k,d/2-k,z,x]),color,bone,12,null,.23);
  }
  // Sweep a tapered round section along a centreline, with parallel transport.
  function cord(points,r,color,bone,n=7) {
    const base=pos.length/3, p=points.map(v=>new T.Vector3(...v));
    let u=new T.Vector3(1,0,0);
    p.forEach((c,i)=>{
      const t=p[Math.min(i+1,p.length-1)].clone().sub(p[Math.max(i-1,0)]).normalize();
      if(Math.abs(t.dot(u))>.98) u.set(0,1,0);
      if(Math.abs(t.dot(u))>.98) u.set(0,0,1);
      u.addScaledVector(t,-t.dot(u)).normalize();
      const v=u.clone().cross(t);
      const radius=points[i][3]??r;
      for(let k=0;k<n;k++){
        const a=tau*k/n;
        const pt=c.clone().addScaledVector(u,radius*Math.cos(a)).addScaledVector(v,radius*Math.sin(a));
        vertex(pt.x,pt.y,pt.z,color,points[i][4]??bone);
      }
      if(i) band(base+(i-1)*n,n);
    });
    const last=base+(p.length-1)*n;
    for(let i=1;i<n-1;i++) faces.push(base,base+i+1,base+i,last,last+i,last+i+1);
  }
  function panel(points,color,bone) {
    const base=pos.length/3;
    for(const [x,y,z,b=bone] of points) vertex(x,y,z,color,b);
    for(let i=2;i<points.length;i++) faces.push(base,base+i-1,base+i);
  }
  // Open parametric sheet with shared normals, also used for draped cloth.
  function sheet(nx,ny,point) {
    const base=pos.length/3;
    for(let row=0;row<=ny;row++) for(let col=0;col<=nx;col++){
      vertex(...point(col/nx,row/ny));
      if(row && col) {
        const d=base+row*(nx+1)+col,a=d-nx-2;
        faces.push(a,a+1,d,a,d,d-1);
      }
    }
  }
  function finish() {
    const g=new T.BufferGeometry();
    for(const [key,arr,size] of [['position',pos,3],['color',rgb,3],['skinWeight',weights,4]])
      g.setAttribute(key,new T.Float32BufferAttribute(arr,size));
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
    g.setAttribute('fabric',new T.Uint8BufferAttribute(fabrics,1));
    g.setIndex(faces); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
  return {loft,oval,box,cord,panel,sheet,fabric,finish};
}
