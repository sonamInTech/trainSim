import {tint} from './surface.mjs';

export const carried = new Set(['duffel','case','purse','tote','flag']);
export function baggage(g,p,m){
  const {box,cord,oval,loft,panel}=g;
  const bag=p.bag, trim=p.trim, dark=0x30282a, brass=0xc8934a;
  const c=[0x764333,0x335d76,0xb75735,0x844056,0x31655a,0x33405a][p.index%6];
  const x=m.grip-.019, palm='hand1', chest='chest';
  if(bag==='pack'){
    const z=-.114*p.build-.084;
    box(0,1.268,z,.289,.398,.184,c,chest,.042);
    box(0,1.194,z-.096,.237,.191,.081,tint(c,.75),chest,.025);
    box(0,1.24,z-.138,.205,.01,.006,trim,chest);
    box(0,1.376,z-.096,.069,.04,.007,0xc89a62,chest);
    cord([[-.058,1.45,z],[-.048,1.502,z],[.048,1.502,z],[.058,1.45,z]],.01,dark,chest);
    for(const side of [-1,1]){
      const a=side*.132*p.build;
      cord([[a,1.356,z],[a,1.487,-.033],[a,1.484,.06],[a,1.376,.124*p.build],
        [side*.162,1.244,.092*p.build],[side*.17,1.156,-.045],[a,1.129,z]],.02,tint(c,.62),chest,9);
      box(a,1.337,.137*p.build,.044,.038,.014,dark,chest);
      cord([[side*.143,1.128,z-.055],[side*.145,1.382,z-.065],[side*.116,1.465,z-.052],[side*.018,1.468,z-.052]],.005,trim,chest);
    }
  } else if(bag==='satchel'){
    const a=-m.hip*2.3;
    cord([[.113,1.498,-.03],[.116,1.47,.092],[.056,1.358,.148],[0,1.276,.152],
      [-.136,1.106,.126,.017,'waist'],[a,.997,.066,.017,'hips']],.017,dark,chest);
    cord([[.113,1.498,-.03],[.018,1.357,-.146],[a,1.009,-.132,.017,'hips']],.016,dark,chest);
    box(a,.921,-.029,.1,.257,.324,c,'hips',.024);
    box(a-.052,.959,-.029,.02,.136,.312,tint(c,1.24),'hips');
    box(a-.067,.906,-.029,.02,.038,.054,brass,'hips');
  } else if(bag==='flag'){
    // The baton extends out beyond the fist. Free edge follows a separate bone.
    cord([[x,.804,-.112],[x,.804,.51]],.012,0xaa7549,palm,10);
    for(let i=0;i<8;i++){
      const at=(k,j)=>[x+.035*Math.sin(k*.85),.802-.035*k,.215+.286*j+.011*k,k<2?palm:'flag'];
      panel([at(i,0),at(i,1),at(i+1,1),at(i+1,0)],0x048343,palm);
    }
  } else if(carried.has(bag)){
    const purse=bag==='purse', tote=bag==='tote', hard=bag==='case';
    const d=hard?.455:purse?.292:tote?.328:.506, w=purse?.135:tote?.163:.22;
    const top=purse?.64:tote?.625:.737, height=hard?.363:purse?.23:tote?.375:.267;
    const base=top-height, mid=top-height/2;
    const col=tote?0xe1c9a4:c;
    const a=x+.03;
    for(const sign of [-1,1]){
      const k=a+sign*w*.32;
      cord([[k,top-.022,-d*.22],[x,.798,-.059],[x,.799,.058],[k,top-.022,d*.22]],.01,dark,palm,8);
    }
    if(!hard&&!purse&&!tote) {
      oval(a,mid,0,w*.59,height*.55,d*.55,c,palm,24,12);
      for(const sign of [-1,1]){
        const z=sign*d*.2;
        const ring=[];
        for(let i=0;i<=20;i++){
          const angle=i*Math.PI/10;
          ring.push([a+w*.552*Math.cos(angle),mid+height*.517*Math.sin(angle),z]);
        }
        cord(ring,.014,dark,palm);
      }
      box(a+w*.55,mid,0,.014,.063,.101,trim,palm);
    } else {
      box(a,mid,0,w,height,d,col,palm,.025);
      if(hard){
        for(let i=-3;i<=3;i++) box(a+w*.49,mid,i*.053,.015,height*.79,.018,tint(c,.72),palm);
        box(a,mid,0,.014,height+.005,d+.006,dark,palm);
        for(const side of [-1,1]) for(const end of [-1,1])
          oval(a+.07*side,base-.013,end*.173,.022,.028,.028,dark,palm,8,6);
      } else if(tote) {
        for(let i=0;i<4;i++) box(a+w*.5,base+.045+i*.026,0,.006,.013,d*.85,i%2?trim:c,palm);
      } else {
        box(a+w*.5,top-.059,0,.022,.117,d*.98,tint(c,1.3),palm);
        box(a+w*.59,top-.11,0,.012,.038,.058,brass,palm);
      }
    }
  }
}
