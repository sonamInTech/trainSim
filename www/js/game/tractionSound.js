// A loop contains whole firing cycles, not a recording at one throttle.
// The moving crank sets pitch, while manifold pressure and turbo lag set tone.
export function firingLoop(ctx, p) {
  const cycleHz = p.idle / (p.stroke === 4 ? 120 : 60);
  const cycles = Math.round(2.6 * cycleHz), sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1,Math.round(cycles*sr/cycleHz),sr);
  const data = buf.getChannelData(0), gap = data.length/(cycles*p.cyl);
  const alco = p.stroke === 4 && p.cyl === 16;
  const bank = alco ? [1,.55,.77,.27,.91,.31,.72,.44] : [1,.74,.78,.69];
  for(let i=0;i<cycles*p.cyl;i++) {
    // Alternate banks feed the exhaust through unequal pipe lengths.
    const start=Math.round((i+.1+(i%2)*p.irr*.34+Math.random()*.025)*gap);
    const gain=bank[i%bank.length]*(.8+.37*Math.random());
    let noise=0;
    for(let j=0;j<sr*.053;j++) {
      const t=j/sr, attack=1-Math.exp(-t*2200);
      noise+=.23*(2*Math.random()-1-noise);
      const kick=Math.sin(2*Math.PI*(alco?71:89)*t)*Math.exp(-t*105);
      const knock=Math.sin(2*Math.PI*(alco?171:238)*t)*Math.exp(-t*208);
      data[(start+j)%data.length]+=gain*attack*(kick+.65*knock+noise*3.8*Math.exp(-t*142));
    }
  }
  let peak=0;
  for(let i=0;i<data.length;i++) peak=Math.max(peak,Math.abs(data[i]));
  for(let i=0;i<data.length;i++) data[i]/=peak;
  return buf;
}

// WAP-7 and WAG-9 bull gear and pinion counts follow RDSO 6FRA6068.
// Other profiles use tuned drive orders. These are game mixes, not measured spectra.
export const drives = {
  wap7:   {teeth:72, ratio:72/20, fan:91,  stages:[590,460,335], mass:1},
  wap7ad: {teeth:72, ratio:72/20, fan:98,  stages:[645,484,352], mass:1},
  wap7hs: {teeth:69, ratio:3.20,  fan:97,  stages:[648,490,370], mass:.94},
  wap5:   {teeth:73, ratio:3.65,  fan:123, stages:[775,588,437], mass:.85},
  wag9:   {teeth:107,ratio:107/21,fan:83,  stages:[562,418,303], mass:1.14},
  wag12b: {teeth:96, ratio:4.8,   fan:76,  stages:[478,365,275], mass:1.35},
  vb:     {teeth:84, ratio:4.2,   fan:137, stages:[1155,930,740],mass:.66},
  memu:   {teeth:88, ratio:4.65,  fan:118, stages:[350,425,514,627,750],mass:.81},
  demu:   {teeth:82, ratio:4.1,   fan:110, stages:[900,650,477],mass:.84},
};
