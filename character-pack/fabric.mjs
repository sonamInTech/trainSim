import * as T from 'three';

export const cloth={plain:1,check:2,flower:3,diamond:4,stripe:5};

// Coordinates come from the bind pose, so the printed designs deform with
// the cloth. Fade threads and then motifs as their screen footprint shrinks.
export function dressMaterial(profile) {
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.79,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.thread={value:new T.Color(profile.trim)};
    shader.vertexShader='attribute float fabric; varying vec4 textile;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n textile=vec4(position,fabric);');
    shader.fragmentShader='varying vec4 textile; uniform vec3 thread;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      vec2 st=vec2(textile.x+textile.z*.51,textile.y);
      float px=max(length(fwidth(st)),.0001);
      float kind=textile.w;
      if(kind>.5) {
        float grain=sin(st.x*2378.)*cos(st.y*2715.);
        float ripple=sin(173.*st.y+textile.z*60.)*sin(113.*st.x+84.*st.y);
        diffuseColor.rgb*=1.+.093*grain*(1.-smoothstep(.0005,.0025,px))+.038*ripple;
        vec2 grid=st*vec2(17.,16.);
        vec2 dist=abs(fract(grid)-.5);
        float ink=0.;
        float aa=clamp(px*8.,.008,.15);
        if(kind>1.5 && kind<2.5) {
          vec2 bars=1.-smoothstep(vec2(.09-aa),vec2(.09+aa),dist);
          vec2 lines=1.-smoothstep(vec2(.025-aa),vec2(.025+aa),abs(dist-.23));
          diffuseColor.rgb*=1.-(.22*(bars.x+bars.y)+.17*(lines.x+lines.y))*(1.-smoothstep(.004,.017,px));
          ink=.35*(1.-smoothstep(.02-aa,.02+aa,min(dist.x,dist.y)));
        } else if(kind>2.5 && kind<4.5) {
          grid.x+=.5*mod(floor(grid.y),2.);
          vec2 d=fract(grid)-.5;
          float a=atan(d.y,d.x+.00001);
          float motif=kind<3.5 ? length(d)-.114-.045*cos(a*6.) : abs(abs(d.x)+abs(d.y)-.119)-.033;
          ink=(1.-smoothstep(-aa,aa,motif))*.65;
        } else if(kind>4.5) {
          ink=.27*(1.-smoothstep(.066-aa,.066+aa,dist.y));
        }
        diffuseColor.rgb=mix(diffuseColor.rgb,thread,ink*(1.-smoothstep(.004,.019,px)));
      }`);
  };
  return mat;
}
