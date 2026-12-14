import * as T from 'three';
import type { Pattern, SignatureCast } from './Signatures';
import { NPC_CHOREOGRAPHY, type Accent } from './fighters/NpcChoreography';

const ink = 0x23334d, ivory = 0xffedbd;
type Outcome='hit'|'guard'|'evade';
const glyph=(kind:Accent):T.BufferGeometry=>{
  switch(kind){
    case 'paper': case 'scan': return new T.PlaneGeometry(.23,kind==='scan'?.055:.30);
    case 'glass': return new T.OctahedronGeometry(.14);
    case 'bead': return new T.SphereGeometry(.084,8,6);
    case 'spark': return new T.TetrahedronGeometry(.15);
    case 'ring': return new T.TorusGeometry(.17,.027,4,14);
    case 'ribbon': return new T.TorusGeometry(.26,.031,4,16,Math.PI*1.21);
    case 'dust': return new T.IcosahedronGeometry(.14,0);
  }
};
function make(pattern: Pattern, tint: number) {
  const node = new T.Group();
  const materials = new Map<number, T.MeshStandardMaterial>();
  const mat = (color: number) => {
    if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({
      color, roughness: .36, emissive: color, emissiveIntensity: .12, metalness: .12
    }));
    return materials.get(color)!;
  };
  const part = (geo: T.BufferGeometry, c: number, x=0, y=0, z=0) => {
    const mesh = new T.Mesh(geo, mat(c));
    mesh.position.set(x,y,z); node.add(mesh); return mesh;
  };
  const box = (w:number,h:number,d:number,c:number,x=0,y=0,z=0) => part(new T.BoxGeometry(w,h,d),c,x,y,z);
  const ball = (r:number,c:number,x=0,y=0,z=0) => part(new T.SphereGeometry(r,16,10),c,x,y,z);
  const drum = (a:number,b:number,h:number,c:number,x=0,y=0,z=0,n=24) => part(new T.CylinderGeometry(a,b,h,n),c,x,y,z);
  const ring = (r:number,w:number,c:number,x=0,y=0,z=0) => part(new T.TorusGeometry(r,w,8,30),c,x,y,z);
  const paper = (x:number,y:number,tilt:number) => {
    box(.48,.7,.035,ivory,x,y).rotation.z = tilt;
    for(let n=0;n<3;n++) box(.24,.025,.018,ink,x,y+.12-n*.11,.028).rotation.z = tilt;
  };

  switch(pattern) {
    case 'slide':
      box(1.48,.96,.91,0xc98042);
      box(1.52,.17,.96,tint,0,.48);
      box(.59,.17,.21,ink,0,.65);
      box(.54,.5,.05,ivory,0,-.05,.47);
      for (const x of [-.49,.49]) box(.085,.87,.035,ink,x,.04,.47);
      break;
    case 'wrap':
      for(const h of [-.19,.0,.19]) drum(.56,.56,.22,h===0?0x8979d3:tint,0,h).rotation.z = Math.PI/2;
      for(const x of [-.46,0,.46]) ring(.56,.034,0xf5d8ff,x,0,0).rotation.y=Math.PI/2;
      ball(.29,ivory,.61,.03,0).scale.set(1.08,.63,1.3);
      break;
    case 'drop':
      drum(.66,.66,.20,ink).rotation.x=Math.PI/2;
      drum(.57,.57,.22,tint,0,0,.055).rotation.x=Math.PI/2;
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6;
        box(.05,.09,.04,ink,Math.sin(a)*.47,Math.cos(a)*.47,.179).rotation.z=-a;
      }
      box(.08,.38,.06,ink,0,.14,.20);
      box(.32,.065,.055,0xff7969,.12,-.075,.21).rotation.z=-.5;
      break;
    case 'shutter':
      for(const [i,x] of [-.53,0,.53].entries()){
        box(.51,.94,.12,ink,x,i%2?.12:0);box(.41,.76,.035,tint,x,i%2?.12:0,.074);
        box(.33,.16,.02,ivory,x,.13,.10);box(.25,.04,.02,0x585abd,x,-.14,.10);
      }
      break;
    case 'press':
      drum(.51,.60,.27,0xc84249,0,-.38,0,6);
      drum(.26,.28,.6,ink,0,.04);
      ball(.36,tint,0,.38).scale.y=.62;
      break;
    case 'scatter':
      drum(.51,.34,.9,0xc58266);drum(.56,.56,.12,ivory,0,.45);
      box(.108,.64,.11,0x74e3ba,.19,.64).rotation.z=-.27;
      for(let i=0;i<7;i++) ball(.13,0x633d47, -.54+i*.177,-.28+Math.sin(i*1.8)*.14,.43);
      break;
    case 'decoy':
      box(.79,.86,.095,0xcb9260);ball(.38,tint,0,.47,.02).scale.z=.21;
      for(const x of [-.22,.22]) ball(.067,ink,x,.5,.09);
      for(const x of [-.54,.54]) box(.32,.25,.075,tint,x,.10).rotation.z=x;
      break;
    case 'sweep':
      drum(.57,.40,.44,ink).rotation.x=Math.PI/2;drum(.46,.46,.13,tint,0,0,.28).rotation.x=Math.PI/2;
      ring(.45,.054,ivory,0,0,.36);
      break;
    case 'pulse':
      for(let i=0;i<3;i++) ring(.39+i*.18,.055,tint,0,0,.12-i*.16);
      ball(.24,ivory);
      break;
    case 'paper':
      paper(-.52,.20,-.24);paper(0,-.16,.22);paper(.52,.17,-.26);
      drum(.15,.15,.7,tint,.39,.50,0).rotation.z=Math.PI/2;
      break;
    case 'split':
      for(const [i,x] of [-.49,0,.49].entries()){
        box(.44,.57,.59,i===1?tint:0xa96847,x,i%2?.24:-.08);
        box(.17,.56,.02,ivory,x,i%2?.24:-.08,.303);
      }
      break;
    case 'reverse':
      ring(.54,.09,tint);
      for(const x of [-.22,.27]) drum(.31,.31,.18,ivory,x,0,.08,3).rotation.x=Math.PI/2;
      break;
    case 'boost':
      box(1.26,.65,.59,ink);box(1.16,.52,.61,tint);box(.18,.29,.40,ivory,.70);
      box(.80,.10,.034,0x54632e,0,.03,.32).rotation.z=.16;
      break;
    case 'stomp':
      box(1.36,.29,1.01,0xa94254,0,-.34);box(.96,.32,.74,tint,0,-.04);
      drum(.22,.27,.50,ivory,0,.28);box(.60,.14,.44,ink,0,.59);
      break;
    case 'dispense':
      for(const [i,x] of [-.46,0,.46].entries()){
        drum(.164,.153,.65,i===1?tint:0x65a58f,x,0,0).rotation.z=(i-1)*-.22;
        drum(.171,.171,.06,ivory,x,.32,0);
        box(.22,.28,.046,ink,x,0,.16);
      }
      break;
    case 'roll':
      ball(.55,tint);
      for(const [x,y] of [[-.18,.18],[.17,.14],[.02,.36]]) ball(.088,ink,x,y,.508);
      for(const x of [-.68,.70]){
        ball(.17,ivory,x,-.19);drum(.073,.15,.32,ivory,x,.035);
        drum(.090,.085,.070,0xd95c75,x,.165);ball(.073,ivory,x,.24);
      }
      break;
    case 'page':
      for(const x of [-.37,.37]){
        box(.74,.96,.14,ink,x,0).rotation.y=x;
        box(.67,.90,.10,ivory,x,0,.095).rotation.y=x;
        for(let i=0;i<4;i++) box(.43,.031,.045,tint,x,.26-i*.16,.167).rotation.y=x;
      }
      break;
    case 'beam':
      box(1.16,.66,.56,ink);drum(.31,.24,.36,tint,0,0,.40).rotation.x=Math.PI/2;
      ring(.23,.052,ivory,0,0,.58);
      for(const x of [-.34,.34]) drum(.26,.26,.09,0x987bd9,x,.42,0);
      break;
    case 'doors':
      for(const x of [-.42,.42]){
        box(.73,1.41,.13,tint,x,0);box(.06,1.30,.05,ivory,x+(x<0?.28:-.28),0,.10);
        box(.16,.18,.04,ink,x,.77);
      }
      break;
    case 'wipe':
      box(1.32,.53,.63,tint,-.18,0).rotation.z=.23;box(.43,.55,.65,0xeef0ff,.50,.16).rotation.z=.23;
      for(const [i,x] of [-.58,-.37,-.16,.05].entries()) ball(.052+i*.007,ivory,x,-.30-i*.045,.37);
      break;
    case 'reflect':
      for(const [i,x] of [-.46,0,.46].entries()){
        const mirror=part(new T.OctahedronGeometry(i===1?.67:.47),i===1?tint:0x7e98f8,x,i===1?.07:-.02);
        mirror.scale.set(.65,1.16,.25);mirror.rotation.z=.16*(i-1);
      }
      break;
  }
  const floorMaterial = new T.MeshBasicMaterial({ color:tint, transparent:true, opacity:.4, depthWrite:false, side:T.DoubleSide });
  const mark = new T.Mesh(new T.RingGeometry(.64,.75,40),floorMaterial);
  mark.rotation.x=-Math.PI/2;
  const accent=NPC_CHOREOGRAPHY[pattern].accent;
  const dust=accent==='dust';
  const flare=new T.Group();
  mark.add(flare); // Ground mark and accents remain one disposable scene object.
  flare.rotation.x=Math.PI/2;
  const bits=Array.from({length:8},(_,i)=>{
    const m=new T.MeshBasicMaterial({color:i%3===0?ivory:tint,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,
      blending:dust||accent==='paper'?T.NormalBlending:T.AdditiveBlending,toneMapped:false});
    const particle=new T.Mesh(glyph(accent),m);
    flare.add(particle);return particle;
  });
  return {node,mark,floorMaterial,flare,bits,accent};
}

export class SignatureEffects {
  private live?: ReturnType<typeof make>;
  private cast?: SignatureCast;
  private elapsed = 0;
  private flight = -1;
  private from = new T.Vector3();
  private to = new T.Vector3();
  private result:Outcome='hit';
  private anchor = new T.Vector3();

  constructor(private scene:T.Scene, private reduce:()=>boolean=()=>false) {}

  show(cast: SignatureCast, from: T.Vector3, to: T.Vector3) {
    this.clear();
    this.cast=cast;
    this.elapsed=0;
    this.flight=-1;
    this.result='hit';
    this.from.copy(from).add(new T.Vector3(0,NPC_CHOREOGRAPHY[cast.skill.pattern].sourceY,.67));
    this.to.copy(to).add(new T.Vector3(0,.63,.57));
    this.live=make(cast.skill.pattern,cast.skill.color);
    this.scene.add(this.live.node,this.live.mark);
    this.update(0);
  }

  strike() {
    if(this.live && this.cast && !this.cast.phase.fake)this.flight=0;
  }

  resolve(result:Outcome) {
    if(this.live&&this.flight>=0)this.result=result;
  }

  private animateAccent(live:NonNullable<SignatureEffects['live']>, lead:number, direction:number, contact=-1) {
    const {accent,bits,node,mark,flare}=live;
    const reduce=this.reduce();
    const flying=contact>=0;
    flare.visible=!reduce;
    if(reduce)return;
    // Attach particles to the moving prop, without inheriting its changing scale.
    mark.updateWorldMatrix(true,false);
    this.anchor.copy(node.position);
    mark.worldToLocal(this.anchor);
    flare.position.copy(this.anchor);
    flare.scale.setScalar(1/Math.max(.1,mark.scale.x));
    const burst=flying?contact:0;
    const ray=this.result==='evade'?1.38:this.result==='guard'?.56:1;
    for(const [i,particle] of bits.entries()){
      const a=i*Math.PI*.25+direction*(lead*1.52+burst*.8);
      const r=(flying?.25+burst*1.02:.19+lead*.40)*ray;
      const side=Math.cos(a),rise=Math.sin(a);
      let x=side*r,y=rise*r*.73,z=(i%3-1)*.13+burst*.19;
      if(accent==='dust'){ x=side*r-(i%3)*.15*lead; y=(flying?.07:.03)+Math.abs(rise)*r*.29; z=rise*r*.44; }
      if(accent==='scan'){ x=(i-3.5)*.17+burst*side*.54; y=(i%3-1)*(.10+.35*burst); z=.20; }
      if(accent==='paper'){ x=side*r*1.20; y=rise*r+.07*Math.sin(lead*6+i); z+=.18; }
      if(accent==='ribbon'||accent==='ring'){ x*=.55; z+=rise*r; y*=1.16; }
      if(accent==='bead'){ x=side*r*.90; y=Math.abs(rise)*r*.56-burst*burst*.45; z+=rise*r*.23; }
      particle.position.set(x,y,z);
      particle.rotation.set(a*.7,side*.6,a+burst*2.1*direction);
      particle.scale.setScalar((flying?1.18-burst*.72:.46+.40*lead)*(i%2?.78:1));
      particle.material.opacity=(flying?.67*(1-burst):.18+.30*lead)*(this.cast?.phase.fake ? .51 : 1);
    }
  }

  update(dt: number) {
    const live=this.live, cast=this.cast;
    if(!live || !cast) return;
    this.elapsed+=dt;
    const {pattern}=cast.skill;
    const {node,mark,floorMaterial}=live;
    const direction=cast.phase.direction==='left'?-1:1;
    const lead=T.MathUtils.clamp(this.elapsed/(cast.phase.duration/1000),0,1);
    const motion=this.reduce() ? .41 : 1;
    if(this.flight<0){
      node.position.copy(this.from);
      node.position.y+=.21*Math.sin(lead*Math.PI)+.043*Math.sin(this.elapsed*10)*motion;
      node.rotation.set(.12, .33*direction + .31*Math.sin(this.elapsed*4)*motion, .08*direction);
      node.scale.setScalar(.55+.31*lead);
      if(['drop','press','stomp','doors','reflect','sweep'].includes(pattern)){
        node.position.lerp(this.to,.62+.12*lead);
        node.position.y+=.6+.51*lead;
      }
      if(pattern==='roll' || pattern==='slide') node.position.y=.43;
      if(pattern==='boost') node.position.x-=.33*lead;
      mark.position.set(this.to.x,.031,this.to.z-.24);
      mark.scale.setScalar(.72+lead*.29);
      floorMaterial.opacity=cast.phase.fake ? .16 : .24+lead*.48;
      if (lead < .70) {this.animateAccent(live,lead,direction);return;}
      // The visible prop reaches the contact point exactly when Combat resolves the strike.
      const release = T.MathUtils.smoothstep(lead,.70,1);
      // Fake props visibly pull back without ever arriving at the hitpoint.
      const strike=cast.phase.fake ? Math.sin(release*Math.PI*.85)*.46 : release;
      const arc = Math.sin(strike*Math.PI);
      node.position.lerp(this.to,strike);
      if(pattern==='slide' || pattern==='roll' || pattern==='wipe'){
        node.position.y=.41;node.rotation.z=strike*4.8*direction*motion;
      } else if(pattern==='drop' || pattern==='press' || pattern==='stomp'){
        node.position.y+=arc*.9;node.rotation.y+=strike*.6;
      } else if(pattern==='wrap' || pattern==='page'){
        node.position.y+=.47*arc;node.rotation.x=-strike*2.4*motion;node.scale.x*=1+.62*arc;
      } else if(pattern==='beam' || pattern==='pulse' || pattern==='sweep'){
        node.scale.multiplyScalar(1+arc*.86);node.position.z+=direction*.34*arc;
        node.rotation.y=Math.PI*.44*direction;
      } else if(pattern==='doors' || pattern==='reflect'){
        node.scale.x*=1.8-.99*strike;
        node.rotation.y=direction*strike*(pattern==='reflect'?2.9:.50)*motion;
      } else {
        node.position.y+=arc*(pattern==='boost'?.12:.64);node.rotation.z=-direction*strike*.46;
      }
      this.animateAccent(live,lead,direction);
      return;
    }
    this.flight+=dt;
    if(this.flight>.48){this.clear();return;}
    const t=Math.min(1,this.flight/.48);
    const evade=this.result==='evade', guard=this.result==='guard';
    node.position.x=this.to.x+t*(guard?.48:evade?-.81:-direction*.43);
    node.position.y=(['roll','slide','wipe'].includes(pattern)?.41:this.to.y)+(guard?.48:.23)*Math.sin(t*Math.PI);
    node.position.z=this.to.z+t*(evade?direction*.92:.26);
    node.rotation.z+=dt*direction*2.85*motion;
    node.scale.setScalar(.88-.77*t);
    mark.scale.setScalar(.95+t*(guard?.81:1.52));floorMaterial.opacity=(evade?.33:.62)*(1-t);
    this.animateAccent(live,1,direction,t);
  }

  clear() {
    if(this.live){
      const {node,mark,floorMaterial}=this.live;
      this.scene.remove(node,mark);
      const materials=new Set<T.Material>();
      node.traverse(o=>{
        if(o instanceof T.Mesh){o.geometry.dispose(); materials.add(o.material as T.Material);}
      });
      for(const material of materials) material.dispose();
      mark.geometry.dispose();floorMaterial.dispose();
      for(const particle of this.live.bits){particle.geometry.dispose();particle.material.dispose();}
    }
    this.live=undefined;
    this.cast=undefined;
  }
}
