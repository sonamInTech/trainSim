import { bridgeLayout } from '../world/bridgeLayout.js';

export const runningGear = {
  loco:    {roar:1.05,low:1.13,rattle:.16,slack:.55,impact:1.1,pitch:.88,squeal:'tread'},
  lhb:     {roar:.82,low:.86,rattle:.14,slack:.42,impact:.72,pitch:1.09,squeal:'disc'},
  icf:     {roar:1.12,low:1,rattle:.69,slack:.82,impact:1,pitch:1,squeal:'tread'},
  freight: {roar:1.28,low:1.4,rattle:.94,slack:1,impact:1.23,pitch:.82,squeal:'tread'},
  ts:      {roar:.72,low:.8,rattle:.1,slack:.27,impact:.61,pitch:1.16,squeal:'disc'},
  commuter:{roar:1.03,low:.94,rattle:.46,slack:.39,impact:.92,pitch:1.06,squeal:'tread'},
};

export function soundVehicles(train, id) {
  return train.vehicles.map((v,i) => {
    const off = train.offsets[i], car = v.car?.kind;
    const type = !v.car ? 'loco' : ['boxn','blc'].includes(v.car.type) ? 'freight'
      : ['memu','demu'].includes(id) ? 'commuter' : runningGear[v.car.type] ? v.car.type : 'ts';
    const axles = [];
    for (const bg of v.bogies) for (const wheel of bg.wheelsets) axles.push(off-bg.x-wheel.obj.position.x);
    if (!axles.length) axles.push(off-v.length*.35,off+v.length*.35);
    return {len:v.length,kind:v.kind,type,car,axles,radius:v.wheelsets?.[0]?.R || .46};
  });
}

const heard = {truss:'truss',deck:'truss',plate:'girder',slab:'canal',box:'viaduct',arch:'archviaduct',gallery:'archviaduct',bow:'bowstring'};
export function railBridges(bridges=[]) {
  return bridges.map(b => {
    const {a,z,spans} = bridgeLayout(b);
    return [a,z,heard[b.kind] || b.type,spans];
  }).sort((a,b)=>a[0]-b[0]);
}

const decks = {
  truss:      {body:84, metal:378, boom:.82, ring:.73, decay:.31},
  bowstring:  {body:72, metal:310, boom:.88, ring:.68, decay:.35},
  girder:     {body:102,metal:462, boom:.66, ring:.58, decay:.23},
  viaduct:    {body:68, metal:219, boom:.53, ring:.25, decay:.16},
  archviaduct:{body:74, metal:172, boom:.43, ring:.16, decay:.15},
  canal:      {body:125,metal:240, boom:.28, ring:.17, decay:.11},
};

export function deckProfile(type) { return decks[type] || decks.canal; }

export function prepareTrack(cfg) {
  cfg.irj = [...new Set(cfg.irj || [])].sort((a,b)=>a-b);
  cfg.switches = [...new Set(cfg.switches || [])].sort((a,b)=>a-b);
  cfg.bridgeEnds = [];
  for (const [a,b,type,n=1] of cfg.bridges || []) {
    for(let j=0;j<=n;j++) cfg.bridgeEnds.push({s:a+(b-a)*j/n, type, edge:j===0 || j===n});
  }
  cfg.bridgeEnds.sort((a,b)=>a.s-b.s);
  return cfg;
}

// The audible deck follows wheel loads, including the trailing bogie and coaches.
// Only nearby axles contribute, even in a 72-wagon rake.
export function wheelEnvironment(axles, track, head, listen, dir) {
  let weight=0, onDeck=0, strongest=0, type=null;
  const bridges=track?.bridges;
  if (bridges?.length) {
    for(const [a,b,material] of bridges) {
      if (a>listen+75 || b<listen-75) continue;
      let here=0,total=0;
      for(const axle of axles) {
        const x=head-dir*axle.off, d=x-listen;
        if(Math.abs(d)>75) continue;
        const w=1/(1+d*d/152);
        total+=w;
        if(x>=a && x<=b) here+=w;
      }
      if(here>strongest){strongest=here; type=material;}
      weight=total;onDeck+=here;
    }
  }
  return { type, amount:weight ? Math.min(1,onDeck/weight) : 0 };
}

function lowerBound(a,x) {
  let lo=0,hi=a.length;
  while(lo<hi){const m=(lo+hi)>>1;if((a[m].s ?? a[m])<x)lo=m+1;else hi=m;}
  return lo;
}

// Half-open intervals prevent duplicate knocks on an exact simulation tick.
// fraction is the crossing time within that tick, including in reverse.
export function contacts(track, from, to, emit) {
  if (from===to) return;
  const lo=Math.min(from,to), hi=Math.max(from,to);
  const crossed=x=>to>from ? x>from && x<=to : x<from && x>=to;
  for(let x=Math.ceil(lo/13)*13;x<=hi;x+=13) {
    if (!crossed(x)) continue;
    const joint=track?.joints?.some(([a,b])=>x>=a && x<=b);
    emit(joint?'joint':'weld',x,(x-from)/(to-from),joint ? .47:.108);
  }
  if(!track) return;
  for(const list of [track.switches,track.irj,track.bridgeEnds]) {
    for(let i=lowerBound(list,lo);i<list.length;i++){
      const item=list[i], x=item.s ?? item;
      if(x>hi) break;
      if(!crossed(x)) continue;
      const frac=(x-from)/(to-from);
      if(list===track.bridgeEnds) emit('deck-'+item.type,x,frac,item.edge ? .73:.46);
      else if(list===track.switches) emit('cross',x,frac,.65);
      else emit('joint',x,frac,.43);
    }
  }
}

// A wheel impact excites several inharmonic modes, followed by a quieter
// reflection through the suspension or steelwork. Render once per material.
export function makeRailHit(ctx, material) {
  const deck=material && deckProfile(material);
  const f=deck?.body || 101, steel=deck?.metal || 718, tail=deck?.decay || .061;
  const buf=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*(tail*3.6+.06)),ctx.sampleRate);
  const d=buf.getChannelData(0),tau=2*Math.PI;
  const modes=[
    [f,1,tail*.41],[f*1.61,.54,tail*.32],[steel,.36,tail*.5],
    [steel*1.37,.27,tail*.42],[steel*2.17,.24,tail*.35],
    [1841,.34,.021],[3184,.19,.014],
  ];
  let lp=0,peak=0;
  for(let i=0;i<d.length;i++){
    const t=i/ctx.sampleRate;
    lp+=.52*(Math.random()*2-1-lp);
    let y=lp*(3.1*Math.exp(-t*152)+.73*Math.exp(-t*28));
    for(const [freq,gain,life] of modes) y+=Math.sin(tau*freq*t)*gain*Math.exp(-t/life);
    const delayed=i-Math.floor((deck ? .043:.021)*ctx.sampleRate);
    d[i]=y*(1-Math.exp(-t*4200))+(delayed>=0?d[delayed]*.17:0);
    peak=Math.max(peak,Math.abs(d[i]));
  }
  for(let i=0;i<d.length;i++) d[i]/=peak;
  return buf;
}
