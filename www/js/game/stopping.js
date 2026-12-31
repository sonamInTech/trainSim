// Distances are track chainage in metres. The leading vehicle stays the reference
// when reversing to correct a stop. Vehicle door offsets already include cab flips.
export const STOP_CONFIG = {
  perfect: .5, good: 1.5, acceptable: 3, stationary: .001, settle: .45,
  phases: [250,150,100,50,20], serviceFraction: .73, reaction: 1.2,
  // a train that stands off its mark, but with at least half of it at the platform, has stopped there all the same: the halt
  // counts after this many seconds (longer in reverse gear, when the driver is setting back). Else its starter stays red for ever.
  offMark: 10, setBack: 25,
};
const roles = { PC:'Pantry', SLR:'Luggage', EOG:'Power', BOXN:'Freight', BLC:'Freight' };
const classes = {AC1:'1A', AC2:'2A', AC3:'3A', AC:'3A', GS:'GEN'};
const clamp = (x,a,b) => Math.max(a,Math.min(x,b));

export function readFormation(vehicles, dir = 1) {
  let length = 0, locoLength = 0, coaches = 0, passengers = 0;
  const cars = vehicles.map((v,i) => {
    const {kind,code,number,type} = v.car || {kind:'LOCO',code:'LOCO'};
    const role = v.car ? roles[kind] || 'Passenger' : 'Locomotive';
    const category = role === 'Locomotive' ? v.name : ['vb', 'vbcar', 'b28', 'b28car'].includes(type) ?
      (code.startsWith('E') ? 'EC' : 'CC') : classes[kind] || kind;
    const offset = length + v.length / 2;
    length += v.length;
    if (!v.car && !coaches) locoLength += v.length;
    if (v.car) coaches++;
    if (role === 'Passenger') passengers++;
    return { position:i+1, code, number:number || code, kind, role, category, type,
      orientation:dir*(v.orientation || 1), length:v.length, offset,
      doors:role === 'Passenger' ? [...v.doors] : [], vehicle:v };
  });
  return { cars, dir, length, locoLength, coaches, passengers };
}

export function formationChanged(f, train) {
  return f.dir !== train.dir || f.cars.length !== train.vehicles.length ||
    f.cars.some((c,i) => {
      const v = train.vehicles[i];
      return c.vehicle !== v || c.length !== v.length || c.orientation !== f.dir*(v.orientation || 1)
        || (v.car && (c.code !== v.car.code || c.kind !== v.car.kind || c.number !== (v.car.number || v.car.code)));
    });
}

// Optional station.stopMarkers, most specific first. 's' is absolute chainage.
// A marker can anchor a particular coach centre, e.g. a first-class bay near the stairs.
export function planStop(st, formation, service = {}, config = STOP_CONFIG) {
  const {dir, length, locoLength, coaches, cars} = formation;
  const span = st.s1 - st.s0, short = length > span + 1e-6;
  const end = dir > 0 ? st.s1 : st.s0;
  const standard = dir > 0 ? st.stop : st.reverseStop ?? st.s0 + (st.s1-st.stop);
  const marker = st.stopMarkers?.find(m => Number.isFinite(m.s)
    && (!m.dir || m.dir === dir) && (!m.service || [service.number,service.category,service.id].includes(m.service))
    && (m.coaches == null || m.coaches === coaches) && length <= (m.maxLength ?? Infinity)
    && length >= (m.minLength ?? 0) && (!m.coach || cars.some(c => c.code === m.coach)));
  const anchor = marker?.coach && cars.find(c => c.code === marker.coach);
  const centred = (st.s0 + st.s1 + dir*(length + locoLength)) / 2;
  // Centre the boarding portion on shorter sets, with a bias toward the local stop board.
  const convention = st.stopConvention || service.stopConvention;
  const bias = convention === 'end' || !formation.passengers ? 1 :
    convention === 'centre' || !locoLength ? 0 : .35;
  const preferred = marker ? marker.s + dir*(anchor?.offset || 0) : centred + bias*(standard-centred);
  const margin = Math.min(config.acceptable + .5, (span-length)/2);
  const target = short ? clamp(standard,st.s0,st.s1) :
    end - dir*clamp(dir*(end-preferred), margin, span-length-margin);
  const positions = cars.map(c => {
    const centre = target - dir*c.offset;
    const doors = c.doors.map(x => centre + dir*x);
    return {...c, centre, doors, outside:centre-c.length/2 < st.s0-1e-6 || centre+c.length/2 > st.s1+1e-6};
  });
  return { st, formation, target, positions, span, short, anchor:anchor || cars[0], config };
}

export function platformFace(st, pf) {
  const p = st.plats?.find(p => p.lo === pf || p.hi === pf);
  if (!p) return null;
  const side = p.lo === pf ? 1 : -1, edge = side > 0 ? p.a : p.b;
  return {pf, side, edge, line:edge - side*1.64};
}

export function evaluateStop(plan, head, speed, face, lateral) {
  const {st,formation:f,target,config:c} = plan;
  const shift = head-target, error = shift*f.dir, abs = Math.abs(error);
  const stationary = Math.abs(speed) < c.stationary;
  const onLine = s => !!face && Math.abs(lateral(s)-face.line) < .24;
  const inside = s => s >= st.s0-1e-6 && s <= st.s1+1e-6;
  const fits = !plan.short && inside(head) && inside(head-f.dir*f.length);
  const doors = fits && plan.positions.every(p => p.role !== 'Passenger' ||
    (p.doors.length > 0 && p.doors.every(s => inside(s+shift) && onLine(s+shift))));
  const aligned = fits && doors && onLine(head) && abs <= c.acceptable;
  const operational = stationary && abs <= c.acceptable && onLine(head) && (aligned || plan.short);
  const at = Math.min(Math.max(head, head-f.dir*f.length), st.s1) - Math.max(Math.min(head, head-f.dir*f.length), st.s0);
  const standing = stationary && !operational && at >= Math.min(f.length, st.s1-st.s0)/2;
  const grade = plan.short ? 'Short platform' : abs > c.acceptable ? error > 0 ? 'Overshoot' : 'Short of target'
    : !aligned ? 'Check platform' : abs <= c.perfect ? 'Perfect stop' : abs <= c.good ? 'Good stop' : 'Acceptable stop';
  return {error,abs,stationary,fits,doors,aligned,operational,standing,grade,
    open:standing && !plan.short && !!face && f.passengers > 0,
    board:operational && aligned && f.passengers > 0,
    points:stationary && aligned ? (abs <= c.perfect ? 200 : abs <= c.good ? 150 : 100) : 0};
}

export function approach(plan, result, ph, grade, adhesion, limit, signal) {
  const {config:c,formation:f} = plan, speed = Math.abs(ph.v);
  const decel = Math.max(.1, ph.tr.service*c.serviceFraction*Math.min(1,adhesion+.18) + 9.81*grade*f.dir/1.06);
  const delay = c.reaction + Math.max(0,c.serviceFraction-ph.brakeApplied)/.9;
  const braking = speed*delay + speed*speed/(2*decel);
  const range = Math.max(c.phases[0], braking*1.16);
  const remaining = -result.error;
  const red = signal?.aspect === 'R' && signal.dist >= 0 && signal.dist < remaining;
  const available = Math.max(0,red ? signal.dist-10 : remaining);
  const safe = Math.sqrt((delay*decel)**2 + 2*decel*available) - delay*decel;
  const recommended = result.abs <= c.acceptable ? 0 : Math.max(0,Math.min(limit, Math.floor(3.6*safe)));
  const phase = c.phases.findLastIndex(d => remaining <= d*range/c.phases[0]);
  let status = ['Prepare to brake','Reduce speed','Slow approach','Fine alignment','Precision stop'][phase] || 'Approaching';
  let color = 'yellow';
  if (result.error > c.acceptable) { status = 'Overshoot'; color = 'red'; }
  else if (red) status = 'Signal ahead';
  else if (result.abs <= c.acceptable) {
    if (!result.aligned) { color = 'red'; status = result.grade; }
    else if (result.stationary) { color = 'green'; status = result.grade; }
    else { status = 'Stop now'; if (braking <= remaining+c.acceptable) color = 'green'; }
  } else if (result.stationary && remaining < 50) status = 'Short of target';
  else if (braking > remaining) status = 'Brake now';
  if (plan.short) color = 'red';
  return {recommended,remaining,range,status,color,speed:speed*3.6};
}
