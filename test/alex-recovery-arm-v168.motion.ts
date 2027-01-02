import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedHingedRecovery} from '../src/games/fat-fighter/ObservedHingedLegExtension';
import {observedRearwardRecoveryArm} from '../src/games/fat-fighter/ArmMotionEvidence';
const m=JSON.parse(readFileSync('test/fixtures/measured-alex-recovery-arm-v168.json','utf8'));
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));let seed=168,yes=0,no=0;
const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
const proof=(q:any,side:'left'|'right')=>observedHingedRecovery(q.legs,side)&&observedRearwardRecoveryArm(q.arms,side);
assert(proof(m,'left'),'observed rearward arm during measured descent');
for(let n=0;n<240;n++){const q=cp(m),mirror=n%2===1,dx=j()*.01,dy=j()*.01;
 for(const f of q.legs){f.source+=j()*.4;f.wall+=j()*.5;for(const p of [f.hip,f.shoulder,...Object.values(f.legs).flatMap((a:any)=>[a.hip,a.knee,a.ankle,a.heel,a.toe])]){p.x+=dx;p.y+=dy;if(mirror)p.x=1-p.x;}
  if(mirror)[f.legs.left,f.legs.right]=[f.legs.right,f.legs.left];
 }
 for(const f of q.arms){f.sourceAt+=j()*.4;f.at+=j()*.5;
  for(const a of Object.values(f.arms) as any[]){a.rawWrist.x+=dx;a.rawShoulder.x+=dx;a.rawWrist.y+=dy;a.rawShoulder.y+=dy;a.borderY+=dy;a.metric.z+=j()*.005;
   if(mirror){a.image.x*=-1;a.metric.x*=-1;a.elbowImage.x*=-1;if(a.hipImage)a.hipImage.x*=-1;a.rawWrist.x=1-a.rawWrist.x;a.rawShoulder.x=1-a.rawShoulder.x;}
  }if(mirror){f.arms.right=f.arms.left;delete f.arms.left;}
 }
 const side=mirror?'right':'left',other=mirror?'left':'right';assert(proof(q,side));yes++;
 const reject=(fn:(z:any)=>void)=>{const z=cp(q);fn(z);assert(!proof(z,side));no++;};
 reject(z=>z.legs.splice(1,1));reject(z=>z.legs[2].source=z.legs[1].source);reject(z=>z.legs[2].wall+=90);
 reject(z=>z.legs[0].legs[side].horiz=.4);reject(z=>z.legs[0].legs[side].confidence=.4);
 reject(z=>z.legs[3].legs[side].ankle.y=z.legs[0].legs[side].ankle.y);reject(z=>z.legs[1].legs[other].heel.x+=.12);
 reject(z=>z.legs[0].shoulder.x=z.legs[0].hip.x);reject(z=>z.arms.splice(1,1));
 reject(z=>z.arms[1].arms[other]=cp(z.arms[1].arms[side]));reject(z=>z.arms[3].arms[side].metric.z=-.6);
 reject(z=>z.arms[3].arms[side].elbow=90);reject(z=>z.arms[3].arms[side].segments.confidence=.5);
 reject(z=>z.arms[3].arms[side].headScreen=z.arms[0].arms[side].headScreen);reject(z=>z.arms[2].sourceInvalid=true);
}
console.log('ALEX RECOVERY ARM V168 PASS',yes,'matching',no,'adverse; actual measured leg descent and arm veto; no reconstructed attack.');
