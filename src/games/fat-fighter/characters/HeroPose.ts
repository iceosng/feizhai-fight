import { MathUtils, Vector3 } from 'three';
import type { BoxerModel } from './BoxerModel';

const TAU=2*Math.PI;
const DOWN=new Vector3(0,-1,0);
const socket=new Vector3(0,.16,.022);
const ankle=new Vector3(),axis=new Vector3(),bend=new Vector3(),thigh=new Vector3();
const unit=(n:number)=>MathUtils.clamp(n,0,1);
const smooth=(n:number)=>{const a=unit(n);return a*a*(3-2*a);};

export function poseSupportLeg(rig:BoxerModel,i:number,bendAmount=1) {
  const leg=rig.legs[i], boot=rig.feet[i];
  ankle.copy(socket).multiply(boot.scale).applyQuaternion(boot.quaternion).add(boot.position);
  axis.subVectors(ankle,leg.position);
  const distance=Math.max(.045,axis.length());
  axis.multiplyScalar(1/distance);
  // The knee bends forward perpendicular to the hip–ankle line.
  bend.set(0,0,1).addScaledVector(axis,-axis.z);
  if(bend.lengthSq()<.02)bend.set(0,1,0).addScaledVector(axis,-axis.y);
  bend.normalize();
  const front=Math.sqrt(Math.max(.002,.32*.32-(distance*.51)**2))*bendAmount;
  thigh.copy(axis).multiplyScalar(distance*.51).addScaledVector(bend,front);
  leg.scale.set(1,MathUtils.clamp(thigh.length()/.34,.53,1.37),1);
  leg.quaternion.setFromUnitVectors(DOWN,thigh.normalize());
}

export function gaitStep(cycles:number, i:number, run:number) {
  const phase=MathUtils.euclideanModulo(cycles+i*.5,1);
  const stance=.60-run*.10;
  const reach=.44+run*.12;
  if(phase<stance) {
    const contact=phase/stance;
    return { stride:reach*(1-2*contact), lift:0,
      toe:.19*smooth((contact-.71)/.29)-.17*(1-smooth(contact/.20)) };
  }
  const swing=(phase-stance)/(1-stance);
  return { stride:reach*(2*smooth(swing)-1), lift:Math.sin(Math.PI*swing)*(.16+run*.20),
    toe:.19*(1-swing)-.17*swing };
}

export function poseExplorationHero(rig:BoxerModel, pose:{
  time:number; stride:number; move:number; run:number; jump:number; turn:number; grade:number; slouch:number;
}):{height:number} {
  const {time,stride,move,run,jump,turn,grade,slouch}=pose;
  const gait=stride/TAU, wave=Math.sin(stride)*move;
  const f=unit((jump-.105)/.51), airborne=4*f*(1-f);
  const tucks=Math.sin(Math.PI*f)*airborne;
  const dip=jump<.105?Math.sin(Math.PI*jump/.105)*.13:0;
  const land=jump>.615&&jump<.77?Math.sin(Math.PI*(jump-.615)/.155)*.14:0;
  const load=dip+land;
  const swing=(1-airborne)*(1-Math.min(1,load*5));
  const bob=(.5-.5*Math.cos(stride*2))*move*(.026+run*.027)*swing;
  rig.root.position.y=.77*airborne-load+bob;
  rig.root.rotation.x=(.065*move+.20*run)*(1-airborne) + grade*.15 - airborne*.15 + load*.48;
  rig.body.rotation.y=wave*(.10+run*.13)*swing;
  rig.body.rotation.z=wave*(.045+run*.027)*swing-turn*.085+airborne*.044;
  rig.head.rotation.set(slouch - rig.root.rotation.x*.53 - .13*tucks + load*.23,turn*.20-wave*.074,turn*.072);
  rig.expression(time,land*.9,false,run*.52+airborne*.28);
  rig.deform(load*.50+airborne*-.13,0);
  for(const i of [0,1]){
    const side=i===0?-1:1, rest=rig.footRest[i], step=gaitStep(gait,i,run);
    const forward=step.stride*move*swing;
    const foot=rig.feet[i];
    foot.position.set(rest.x+side*(airborne*.052+land*.31),rest.y+
      step.lift*move*swing+tucks*(i===0?.27:.16)+load+
      MathUtils.clamp(forward*grade*.56,-.19,.26), rest.z+forward+tucks*(i===0?.25:-.17));
    foot.rotation.set(step.toe*move*swing-.28*tucks+grade*.24,side*(.15+airborne*.09),0);
    poseSupportLeg(rig,i,1+load*.44);
    // Arms counter-swing, then both open for the landing.
    const arm=wave*side*swing;
    const glove=rig.gloves[i];
    glove.position.set(side*(.60+land*.85+airborne*.08),.91+.065*arm+run*.12+airborne*.29+load*.16,
      .21-arm*(.23+run*.17)+airborne*.16);
    glove.rotation.set(-.60*run-.63*airborne+arm*.29,.075*side,-side*(.20+airborne*.33+land*.68));
    glove.scale.setScalar(1);
  }
  rig.connectArms();
  return {height:.77*airborne};
}
