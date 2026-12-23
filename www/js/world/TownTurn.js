// Connected left turns around one block. Velocities and headings are in track coordinates.
// Two 90-degree arcs touch a straight cross street. Never route across the railway.
export function planTurn(car,junction,other,lane=1.75) {
  const sign=Math.sign(other-car.d);
  if (sign!==-car.dir || Math.sign(other)!==Math.sign(car.d)) return null;
  const span=Math.abs(other-car.d)-2*lane;
  const r=Math.min(6,span/3);
  if(r<3)return null;
  return {s:junction-car.dir*(lane+r),d:car.d+sign*lane,sign,r,other,junction,
    length:span-2*r+Math.PI*r,travel:0};
}
export function sampleTurn(t) {
  const {s,d,sign,r,travel,length,other}=t;
  const a=Math.PI*r/2;
  if(travel<a){
    const k=travel/r;
    return [s-sign*r*Math.sin(k),d+sign*r*(1-Math.cos(k)),k];
  }
  const end=d+sign*(length-Math.PI*r+2*r);
  if(travel>length-a){
    const k=Math.max(0,(length-travel)/r);
    return [s-sign*r*Math.sin(k),end-sign*r*(1-Math.cos(k)),Math.PI-k];
  }
  return [s-sign*r,d+sign*(r+travel-a),Math.PI/2];
}
