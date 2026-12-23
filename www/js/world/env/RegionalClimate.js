// Route metres are compressed. Interpolate land use between geocoded stations,
// retaining full local character inside each station. No network requests.
const local = {
  Gujarat: [.76,.32,.73], Telangana: [.58,.46,.78], Karnataka: [.16,.77,1.1],
  'Tamil Nadu':[.34,.62,.92], 'Andhra Pradesh':[.18,.8,1.04],
  Kerala:[0,1,1.35], Bihar:[.08,.76,1.03], Delhi:[.32,.43,.67],
  Assam:[0,1,1.28], 'West Bengal':[.02,.88,1.12], WB:[.02,.88,1.12],
  Punjab:[.18,.64,1], Rajasthan:[1,.16,.6], Goa:[0,.96,1.28]
};
const fallback=[0,.65,1];
const values=st=>st.state==='Gujarat'&&st.lat<21.3?[.31,.62,.92]:
  st.code==='PUNE'||st.id==='PUNE'||st.id==='TGN'?[.53,.42,.77]:local[st.state]||fallback;
export function localClimate(route,s) {
  const stops=route?.stations;
  if(!stops?.length)return fallback;
  let lo=0,hi=stops.length-1;
  while(hi-lo>1){const mid=(hi+lo)>>1;if(s<stops[mid].s)hi=mid;else lo=mid}
  const a=stops[lo],b=stops[hi],x=values(a),y=values(b);
  if(x===y)return x;
  const f=Math.max(0,Math.min(1,((s-a.s)/Math.max(1,b.s-a.s)-.15)/.7));
  return x.map((v,i)=>v+(y[i]-v)*f*f*(3-2*f));
}
export function weatherAt(weights,climate,month) {
  const wet=(weights.kerala||0)+(weights.konkan||0)+(weights.ghats||0)+(weights.assam||0)+(weights.bengal||0);
  const dry=Math.max(weights.rajasthan||0,climate[0]);
  const winter=month===12||month<3, monsoon=month>=6&&month<=9;
  return {
    rain: Math.min(1.2,.77+wet*.25+climate[1]*.15-dry*.27+(monsoon?.14:0)),
    snow: Math.min(1,(weights.himalaya||0)+(weights.foothill||0)*.06),
    haze:1+dry*.1+wet*.06+(winter?.23*((weights.punjab||0)+(weights.gangetic||0)):0),
    straw:Math.min(.36,dry*.21+(monsoon?0:.09)*(1-wet)+(winter?.12*(weights.punjab||0):0))
  };
}
