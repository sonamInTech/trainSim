// How the people of the character pack stand, walk, talk and sit: the movements of character-pack/index.mjs without three.js, straight into
// the numbers the graphics card wants (12 for each joint: the place of a point of the bind pose after the movement). Compared with the pack
// itself in the tests: change both or none.
export const JOINTS = ['hips', 'waist', 'chest', 'neck', 'head', 'jaw', 'lid-1', 'arm-1', 'fore-1', 'hand-1', 'thigh-1', 'shin-1', 'foot-1', 'lid1', 'arm1', 'fore1', 'hand1', 'thigh1', 'shin1', 'foot1', 'flag'];
const UP = [-1, 0, 1, 2, 3, 4, 4, 2, 7, 8, 0, 10, 11, 4, 2, 14, 15, 0, 17, 18, 16], CARRIED = new Set(['duffel', 'case', 'purse', 'tote', 'flag']), TAU = 2 * Math.PI;
export const WIDE = 64; // dots of a row of the picture of the joints: 21 x 3, and one for the colour of the threads
// what follows from who it is
export function gait(p) { const child = p.age < 15; const pace = (child ? 1.18 : 1) * (p.age >= 60 ? 0.82 : 1) * (0.9 + p.index % 5 * 0.038), reach = p.outfit === 'sari' ? 0.175 : p.age >= 60 ? 0.194 : 0.241; return { pace, reach, stride: 4 * reach * p.scale /* metres of one double step */, phase: p.index * 2.399, busy: CARRIED.has(p.bag), flag: p.bag === 'flag', speed: 4 * reach * pace * p.scale }; }
const R = new Float64Array(21 * 9), T = new Float64Array(21 * 3), L = new Float64Array(9);
function turn(j, x, y, z, o, zxy = false) { // rotation of joint j in its parent, then in the world; o = place in the world when it is not carried by the parent
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  if (zxy) { L[0] = c * e - b * d * f; L[1] = -a * f; L[2] = d * e + b * c * f; L[3] = c * f + b * d * e; L[4] = a * e; L[5] = d * f - b * c * e; L[6] = -a * d; L[7] = b; L[8] = a * c; }
  else { L[0] = c * e; L[1] = -c * f; L[2] = d; L[3] = a * f + b * d * e; L[4] = a * e - b * d * f; L[5] = -b * c; L[6] = b * f - a * d * e; L[7] = b * e + a * d * f; L[8] = a * c; }
  const q = UP[j], J = j * 9; if (q < 0) { for (let i = 0; i < 9; i++) R[J + i] = L[i]; return; }
  const Q = q * 9; for (let r = 0; r < 3; r++) { const u = R[Q + r * 3], v = R[Q + r * 3 + 1], w = R[Q + r * 3 + 2]; for (let k = 0; k < 3; k++) R[J + r * 3 + k] = u * L[k] + v * L[3 + k] + w * L[6 + k]; }
  const x0 = o[j * 3] - o[q * 3], y0 = o[j * 3 + 1] - o[q * 3 + 1], z0 = o[j * 3 + 2] - o[q * 3 + 2]; for (let r = 0; r < 3; r++) T[j * 3 + r] = T[q * 3 + r] + R[Q + r * 3] * x0 + R[Q + r * 3 + 1] * y0 + R[Q + r * 3 + 2] * z0;
}
// p: the person of people.json, g: gait(p), t: seconds, step: 0…1 in the double step (walk only), out: at least 252 numbers from `at` on.
// Actions of the pack: idle look talk listen wave walk drive signal; of the game: sit (on a bench, the hands on the knees), flag (stands with the flag held still)
export function pose(p, g, t, action, step, out, at = 0) {
  const o = p.bind, phase = g.phase, u = t + phase, breath = Math.sin(2.2 * u), sit = action === 'sit', walk = action === 'walk', drive = action === 'drive' || sit, chat = action === 'talk', listen = action === 'listen';
  const swing = Math.cos(TAU * step), weight = walk ? Math.sin(TAU * step) : Math.sin(u * 1.27), look = 0.12 * Math.sin(u * 1.64) + 0.055 * Math.cos(u * 0.83), hy = drive ? 0.501 : walk ? 0.913 - 0.043 * swing * swing : 0.923;
  T[0] = (drive ? 0 : walk ? 0.025 : 0.009) * weight; T[1] = hy; T[2] = 0; const hz = weight * (walk ? 0.035 : 0.011) + (drive || walk ? 0 : 0.019 * Math.cos(phase)); turn(0, 0, walk ? -0.065 * swing : look * 0.12, hz, o);
  turn(1, drive ? (sit ? 0.04 : 0.09) : walk ? 0.042 : 0.016 + 0.009 * breath, walk ? 0.115 * swing : 0.28 * look, -hz * 0.77, o); turn(2, -0.012 + breath * 0.009, chat ? 0.085 * Math.sin(3 * u) : 0.3 * look, drive || walk ? 0 : 0.025 * Math.sin(phase + 0.5), o); turn(3, 0, 0.32 * look, 0, o);
  const word = Math.max(0, 0.4 + 0.37 * Math.sin(17 * u) + 0.23 * Math.sin(28 * u)) * (Math.sin(2.1 * u) > -0.65 ? 1 : 0.12);
  turn(4, (chat ? 0.07 * word : listen ? 0.087 * Math.sin(4 * u) : 0.026 * breath) + (drive && !sit ? 0.1 : 0), action === 'look' ? 0.63 * Math.sin(u * 0.9) : look, listen ? 0.076 : 0.035 * Math.sin(u * 1.38), o); turn(5, chat ? 0.115 * word : 0, 0, 0, o);
  const wink = 1 - 0.94 * Math.max(0, Math.cos(u * 1.66 + 1.42)) ** 175;
  for (let k = 0; k < 2; k++) {
    const side = k ? 1 : -1, j = 6 + 7 * k, busy = side === 1 && g.busy, free = side === -1, arm = walk || busy || chat && free;
    turn(j, 0, 0, 0, o); for (const i of [1, 4, 7]) R[j * 9 + i] *= wink; // the eyelid
    let pitch = 0.117 + 0.035 * breath + side * 0.045 * Math.sin(phase + 0.4), spread = 0.009 + 0.019 * Math.sin(phase + side), bend = -0.234 - 0.062 * Math.sin(u * 0.9 + side), roll = -side * 0.038;
    if (walk) { pitch += side * swing * 0.41; bend = -0.24 - 0.085 * side * swing; }
    if (chat && free) { pitch = -0.13 + 0.21 * Math.sin(2.86 * u); bend = -1.12 - 0.28 * Math.sin(3.7 * u); spread = 0.16 + 0.084 * Math.sin(u * 3); roll = -0.34; }
    if (action === 'wave' && free) { pitch = -1.52; spread = 0.40 + 0.19 * Math.sin(5 * t); bend = -1.43; roll = 0.23 * Math.sin(5 * t); }
    if (busy) { spread = 0.184; pitch = 0.043 + (walk ? 0.095 * swing : 0); bend = -0.094; }
    if (drive) { pitch = sit ? -0.29 : -0.61 + 0.06 * Math.sin(2 * u + side); bend = sit ? -0.67 : -0.91; spread = sit ? 0.02 : -0.105; if (sit) roll = -side * 0.42; }
    if (action === 'signal' && side === 1) { spread = 1.05 + 0.31 * Math.sin(3 * t); pitch = -0.24; bend = -0.13; }
    turn(j + 1, pitch, busy ? 0 : -side * 0.075, side * spread, o, true); turn(j + 2, bend, 0, roll, o); turn(j + 3, busy && !drive ? -(pitch + bend) : 0, action === 'signal' && side === 1 ? 1.12 : busy ? 0 : side * 0.21, busy && action !== 'signal' ? -side * spread : 0, o);
    let hip = 0, knee = 0, toe = 0; const rest = !drive && !walk;
    if (walk) { // the foot stands still on the ground for half of the step and swings back for the other
      const v = (step + (side === 1 ? 0 : 0.5)) % 1, a = 0.443, b = 0.386, z = g.reach * (v < 0.5 ? 1 - 4 * v : -Math.cos(TAU * (v - 0.5))), lift = v < 0.5 ? 0 : Math.sin(TAU * (v - 0.5)) ** 2, down = hy - 0.094 - 0.093 * lift;
      knee = Math.acos(Math.max(-1, Math.min(1, (down * down + z * z - a * a - b * b) / (2 * a * b)))); hip = -Math.atan2(z, down) - Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee)); toe = 0.18 * lift;
    } else if (drive) { hip = -1.54; knee = sit ? 1.5 : 1.42; }
    if (rest) { hip = -0.048 * side * Math.cos(phase + 0.25) - 0.033; knee = 0.056 + 0.021 * side; }
    const tz = drive ? side * 0.085 : rest ? side * (0.032 + 0.023 * Math.sin(phase)) - hz : 0; turn(j + 4, hip, 0, tz, o); turn(j + 5, knee, 0, 0, o); turn(j + 6, toe - hip - knee, side * (rest ? 0.139 + 0.046 * side * Math.sin(phase) : 0.077), -hz - tz, o);
  }
  const n = o.length / 3; if (n > 20) turn(20, 0, 0, 0.22 * Math.sin(t * 6.1), o);
  for (let j = 0; j < n; j++) for (let r = 0; r < 3; r++) { const J = j * 9 + r * 3, a = R[J], b = R[J + 1], c = R[J + 2], k = at + j * 12 + r * 4; out[k] = a; out[k + 1] = b; out[k + 2] = c; out[k + 3] = T[j * 3 + r] - a * o[j * 3] - b * o[j * 3 + 1] - c * o[j * 3 + 2]; }
}
