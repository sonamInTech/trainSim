// Horizontal fillets in metres. The arc is tangent to both legs, and
// adjacent corners can each consume at most half of their common leg.
export function roadTrace(points, radius, step) {
  const v=[];
  for (let i=0;i<points.length;i+=2) {
    const x=points[i],z=points[i+1];
    if (!Number.isFinite(x+z)) continue;
    if (v.length && Math.hypot(x-v.at(-2),z-v.at(-1))<.55) {
      if (i===points.length-2 && v.length>2) v.splice(-2,2,x,z);
      continue;
    }
    v.push(x,z);
  }
  if (v.length<4) return v;
  // The map is quantised. Discard sub-decimetre doglegs on straights.
  // Never extend a line past either endpoint or shortcut a switchback.
  for (let i=v.length-4;i>=2;i-=2) {
    const ax=v[i]-v[i-2], az=v[i+1]-v[i-1], bx=v[i+2]-v[i], bz=v[i+3]-v[i+1];
    if (ax*bx+az*bz>0 && Math.abs(ax*bz-az*bx)<.095*Math.hypot(ax+bx,az+bz)) v.splice(i,2);
  }
  const out=v.slice(0,2);
  function add(x,z,last=false) {
    const a=out.at(-2),b=out.at(-1),len=Math.hypot(x-a,z-b);
    if (len<.4) {
      if (last && out.length>2) out.splice(-2,2,x,z);
      return;
    }
    const count=Math.ceil(len/step);
    for (let j=1;j<=count;j++) out.push(a+(x-a)*j/count,b+(z-b)*j/count);
  }
  for (let i=2;i<v.length-2;i+=2) {
    const x=v[i],z=v[i+1],ax=x-v[i-2],az=z-v[i-1],bx=v[i+2]-x,bz=v[i+3]-z;
    const la=Math.hypot(ax,az),lb=Math.hypot(bx,bz);
    const turn=Math.atan2(ax*bz-az*bx,ax*bx+az*bz);
    if (Math.abs(turn)<.035) { add(x,z); continue; }
    // A shallow deflection needs a broad curve. Keep tight junctions
    // near the survey point so side streets still reach the through road.
    const extent=Math.min(radius*3.5, radius/Math.min(1,Math.abs(turn)));
    const t=Math.tan(turn/2),leg=Math.min(.48*la,.48*lb,extent*Math.abs(t));
    const r=leg/t,dx=ax/la,dz=az/la;
    const x0=x-dx*leg,z0=z-dz*leg;
    add(x0,z0);
    const n=Math.max(2,Math.ceil(Math.abs(turn)/.105),Math.ceil(Math.abs(r*turn)/step));
    for (let j=1;j<=n;j++) {
      const a=turn*j/n,u=r*Math.sin(a),w=r*(1-Math.cos(a));
      add(x0+dx*u-dz*w,z0+dz*u+dx*w);
    }
  }
  add(v.at(-2),v.at(-1),true);
  return out;
}

// Limit the projection of each mitre along each adjacent segment. When
// inner edges overtake each other the triangles flip and leave a hole.
export function fitWidths({X,Z,W,NX,NZ,cum}) {
  for (let i=1;i<W.length;i++) {
    const j=i-1,dx=X[i]-X[j],dz=Z[i]-Z[j],len2=dx*dx+dz*dz;
    const u=Math.abs(NX[i]*dx+NZ[i]*dz),v=Math.abs(NX[j]*dx+NZ[j]*dz);
    if ((u*W[i]+v*W[j])>.94*len2) {
      const k=.94*len2/(u*W[i]+v*W[j]);
      if (u) W[i]*=k;
      if (v) W[j]*=k;
    }
  }
  // Taper into narrow bends rather than pinching at a single vertex.
  for (let i=1;i<W.length;i++) W[i]=Math.min(W[i],W[i-1]+.18*(cum[i]-cum[i-1]));
  for (let i=W.length-2;i>=0;i--) W[i]=Math.min(W[i],W[i+1]+.18*(cum[i+1]-cum[i]));
}

// Bound longitudinal grade using actual distance, not vertex count. Project
// the lower and upper clearance envelopes in both directions before fitting
// terrain. Crossing heights and bridge decks take priority over ordinary joins.
export function levelProfile(y,dist,grade,lower,upper) {
  const n=y.length;
  if (n<2) return;
  const lo=lower ? lower.slice() : new Float32Array(n).fill(-Infinity);
  const hi=upper ? upper.slice() : new Float32Array(n).fill(Infinity);
  for (let i=n-2;i>=0;i--) {
    const rise=(dist[i+1]-dist[i])*grade;
    lo[i]=Math.max(lo[i],lo[i+1]-rise);
    hi[i]=Math.min(hi[i],hi[i+1]+rise);
  }
  for (let i=0;i<n;i++) {
    if (i) {
      const rise=(dist[i]-dist[i-1])*grade;
      lo[i]=Math.max(lo[i],y[i-1]-rise);
      hi[i]=Math.min(hi[i],y[i-1]+rise);
    }
    const h=lo[i]<=hi[i] ? Math.max(lo[i],Math.min(hi[i],y[i])) : (lo[i]+hi[i])*.5;
    y[i]=lower ? Math.max(lower[i],Math.min(upper[i],h)) : h;
  }
  // Smooth the changes of grade. Interpolate by distance so tightly
  // sampled corners retain the same slope as the approach.
  for (let pass=0;pass<3;pass++) {
    let prev=y[0];
    for (let i=1;i<n-1;i++) {
      const t=(dist[i]-dist[i-1])/(dist[i+1]-dist[i-1] || 1);
      const h=.5*(y[i]+prev+(y[i+1]-prev)*t);
      prev=y[i];
      y[i]=lower ? Math.max(lower[i],Math.min(upper[i],h)) : h;
    }
  }
}

// How far the side road of a level crossing swings along the line at the distance d from it: straight over the rails, then one long easy curve
export const crossBend = (d) => 13 * (1 - Math.cos(Math.min(Math.PI, Math.max(0, Math.abs(d) - 60) / 165)));

// Distance from the track of the road (a, b, d) beside the line at s: its two ends swing away from the line. The land is shaped along the same curve
// (Ground.roadAt): two different ones once left the road in the air.
export const EXIT = 360;
export function roadDAt(a, b, d, s) {
  // a true arc of 140 m, then straight away from the line at 62 degrees: the shape of a built road, never a hook
  const L = Math.min(EXIT, (b - a) / 2), u = Math.max(0, a + L - s, s - b + L), R = 140, m = R * 0.883;
  return d + Math.sign(d || 1) * (u < m ? R - Math.sqrt(R * R - u * u) : R * 0.5305 + (u - m) * 1.8807);
}
