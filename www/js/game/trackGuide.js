import { THREE } from '../lib/util.js';

const tones = {green:0x23ff91, yellow:0xffc21c, red:0xff242f};

// A single sign atlas and instanced fittings per active platform. No per-frame
// geometry allocation, and the streamed station meshes can still be unloaded.
export class TrackGuide {
  constructor(scene,path) { this.scene = scene; this.path = path; }
  clear() {
    if (!this.group) return;
    this.scene.remove(this.group);
    for (const m of this.group.children) {
      m.geometry.dispose();
      if (m !== this.confirm) { m.material.map?.dispose(); m.material.dispose(); }
      if (m.isInstancedMesh) m.dispose();
    }
    this.group = this.plan = this.light = this.confirm = null;
  }
  update(g) {
    if (!g?.face) { this.clear(); return; }
    if (this.plan !== g.plan || this.pf !== g.face.pf) {
      this.clear();
      this.build(g.plan,g.face);
    }
    this.light.emissive.setHex(tones[g.color]);
    this.confirm.visible = !g.starting && g.remaining <= g.plan.config.acceptable;
  }
  build(plan,face) {
    this.plan = plan; this.pf = face.pf;
    const group = this.group = new THREE.Group();
    group.name = 'Platform alignment';
    this.scene.add(group);
    const {line,side,edge,pf} = face, {target,st,formation} = plan;
    const {dir} = formation, hardware = [], lamps = [], pads = [];
    const obj = new THREE.Object3D();
    const part = (batch,s,d,y,xSize,ySize,zSize,angle=0) => {
      const p = this.path.world(s,d,y);
      obj.position.copy(p);
      obj.rotation.set(0,-p.h+angle,0);
      obj.scale.set(xSize,ySize,zSize);
      obj.updateMatrix();
      batch.push(obj.matrix.clone());
    };
    const boxes = (batch,mat) => {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),mat,batch.length);
      batch.forEach((matrix,i) => mesh.setMatrixAt(i,matrix));
      group.add(mesh);
      return mesh;
    };
    // Recessed lights between the rails, an unbroken stop line and twin edge beacons.
    for (let m=4; m<=Math.min(300,dir*(target-(dir>0?st.s0:st.s1))-1); m+=m<20?4:m<70?8:15) {
      for (const k of [-1,1]) {
        const s=target-dir*m, d=line+k*.34, a=-dir*k*.56;
        part(hardware,s,d,-.08,.24,.18,.85,a);
        part(lamps,s,d,.022,.16,.034,.78,a);
      }
    }
    part(hardware,target,line,-.064,.57,.17,2.88);
    part(lamps,target,line,.04,.37,.045,2.8);
    for (const k of [-1,1]) {
      const d = line+k*1.36;
      for (let j=-3; j<=3; j++) {
        const s = target + j*.89;
        if (s < st.s0 || s > st.s1) continue;
        part(hardware,s,d,-.06,.86,.18,.21);
        part(lamps,s,d,.045,.7,.045,.14);
      }
    }
    const boards = plan.positions.filter(c => c.centre >= st.s0 && c.centre <= st.s1);
    const canvas = document.createElement('canvas'), cols=4, rows=Math.ceil((boards.length+1)/cols);
    canvas.width = cols*256; canvas.height = rows*144;
    const ctx=canvas.getContext('2d'), vertices=[],uv=[];
    const sign = (s,main,sub,i,stop=false) => {
      const col=i%cols, row=Math.floor(i/cols);
      ctx.save(); ctx.translate(col*256,row*144);
      ctx.fillStyle='#071428'; ctx.fillRect(0,0,256,144);
      ctx.fillStyle=stop?'#fefefe':'#ffbf32';
      ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.font='900 89px Arial'; ctx.fillText(main,128,53,231);
      ctx.fillStyle=stop?'#b91c25':'#164882'; ctx.fillRect(5,99,246,40);
      ctx.fillStyle='#fff'; ctx.font='bold 31px Arial'; ctx.fillText(sub,128,121,230);
      if (!stop) {
        ctx.fillStyle='#c2d8eb'; ctx.font='bold 24px Arial';
        ctx.fillText(String(boards[i-1].position),23,21,30);
      }
      ctx.restore();
      const d=edge+side*(stop ? .82 : 1.07), y=stop?2.53:3.33, w=stop?1.24:1.39, h=w*.56;
      part(hardware,s,d,(y+.8)/2,.07,y-.8,.07);
      part(hardware,s,d,y,.14,h+.07,w+.07);
      if (stop) {
        part(lamps,s,d,y-h/2-.13,.17,.13,w);
        part(lamps,s,d,y+h/2+.13,.17,.13,w);
        part(lamps,s,d,1.38,.092,1.14,.092);
      }
      // Separate faces keep the lettering readable from both directions.
      const p=this.path.world(s,d,y), a=Math.cos(p.h), b=Math.sin(p.h);
      for (const k of [-1,1]) for (const [x,z] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
        const dz=(.5-x)*w*k;
        vertices.push(p.x+k*.085*a-b*dz, p.y+(z-.5)*h, p.z+k*.085*b+a*dz);
        uv.push((col+.01+x*.98)/cols, 1-(row+.99-z*.98)/rows);
      }
    };
    sign(target,'STOP','PF '+pf,0,true);
    boards.forEach((c,i) => {
      sign(c.centre,c.code,'PF '+pf+'  ·  '+c.category,i+1);
      for (const s of c.doors) if (s>=st.s0+.7 && s<=st.s1-.7)
        part(pads,s,edge+side*.44,.831,1.26,.022,.23);
    });
    boxes(hardware,new THREE.MeshStandardMaterial({color:0x283443,roughness:.65}));
    this.light=new THREE.MeshStandardMaterial({color:0x080808,emissiveIntensity:1.45,toneMapped:false});
    boxes(lamps,this.light);
    // The stop bar disappears beneath the cab in the last few metres. A second
    // pair of indicators along the rails keeps confirmation in the windscreen.
    const repeaters = [];
    for (let m=5; m<40; m+=3) {
      const s = target+dir*m;
      if (s<st.s0 || s>st.s1) break;
      for (const k of [-1,1]) part(repeaters,s,line+k*.64,-.04,1.35,.14,.12);
    }
    this.confirm = boxes(repeaters,this.light);
    if (pads.length) boxes(pads,new THREE.MeshBasicMaterial({color:0x65eaff,toneMapped:false}));
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    group.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map,toneMapped:false})));
  }
}
