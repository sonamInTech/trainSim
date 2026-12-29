// Shared representation for streets and classic roads. Rows are sampled once
// per alignment so a streaming boundary cannot reset grade, UV or heading.
import { THREE, clamp, lerp } from '../lib/util.js';
import { fitWidths, levelProfile } from './roadShape.js';

export function roadRows(rows,half,grade=.12) {
  const n=rows.length;
  const X=[], Z=[], NX=[], NZ=[], W=new Float32Array(n).fill(half);
  const cum=[0], y=[], lo=[], hi=[];
  for (let i=0;i<n;i++) {
    const p=rows[i];
    X.push(p.x); Z.push(p.z); y.push(p.y);
    lo.push(p.fixed ? p.y : p.y-.05); hi.push(p.fixed ? p.y : Infinity);
    if (i) cum.push(cum[i-1]+Math.hypot(p.x-X[i-1],p.z-Z[i-1]));
  }
  for (let i=0;i<n;i++) {
    const a=Math.max(0,i-1), b=Math.min(n-1,i+1);
    const dx=X[b]-X[a],dz=Z[b]-Z[a],l=Math.hypot(dx,dz)||1;
    NX.push(-dz/l); NZ.push(dx/l);
  }
  levelProfile(y,cum,grade,lo,hi);
  fitWidths({X,Z,NX,NZ,W,cum});
  for (let i=0;i<n;i++) Object.assign(rows[i],{nx:NX[i],nz:NZ[i],w:W[i],y:y[i],v:cum[i]/8});
  return rows;
}

export function sampleRoad(rows,s) {
  let a=0,b=rows.length-1;
  while (b-a>1) { const mid=(a+b)>>1; if (rows[mid].s<=s) a=mid; else b=mid; }
  const p=rows[a],q=rows[b], t=clamp((s-p.s)/(q.s-p.s||1),0,1);
  const nx=lerp(p.nx,q.nx,t), nz=lerp(p.nz,q.nz,t), l=Math.hypot(nx,nz)||1;
  return {s,x:lerp(p.x,q.x,t),z:lerp(p.z,q.z,t),y:lerp(p.y,q.y,t),
    nx:nx/l,nz:nz/l,w:lerp(p.w,q.w,t),v:lerp(p.v,q.v,t),
    grade:Math.atan2(q.y-p.y,8*(q.v-p.v)),deck:p.deck && q.deck};
}

export function ribbonGeometry(rows) {
  const pos=[],uv=[],idx=[];
  for (const p of rows) {
    // Private shoulder vertices keep the road flat under grazing light.
    for (const side of [-1,1]) {
      const u=side<0 ? 0 : 1;
      const rim=[side*p.w,p.y,u],lip=[side*p.w,p.y,.24];
      const toe=[side*(p.w+(p.deck?0:.65)),p.y-(p.deck ? .18 : 1.65),.12];
      for (const [d,y,t] of side<0 ? [toe,lip,rim] : [rim,lip,toe]) {
        pos.push(p.x+d*p.nx,y,p.z+d*p.nz); uv.push(t,p.v);
      }
    }
  }
  for (let i=0;i<rows.length-1;i++) for (const col of [0,2,4]) {
    const a=i*6+col;
    idx.push(a,a+1,a+6,a+1,a+7,a+6);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}
