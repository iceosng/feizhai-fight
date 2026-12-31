import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {ElevatedSupportKnee} from '../src/games/fat-fighter/ElevatedSupportKnee';
import {observedDistantFoldedPlacementHook,observedDistantForeshortenedGuard} from '../src/games/fat-fighter/ArmMotionEvidence';
type O=Parameters<typeof observedDistantForeshortenedGuard>[0];
const data=JSON.parse(readFileSync('test/fixtures/measured-far-guard-static-knee-v104.json','utf8')) as {guard:{name:string;frames:O}[];negative:{name:string;frames:O}[];hook:O;static:PoseSample[]};
const staticProof=(frames:PoseSample[])=>{const g=new ElevatedSupportKnee();for(const f of frames)g.update(f,f.timestamp);return g.rejects('right');};
assert(staticProof(data.static),'stationary elevated shoe at first visible frame');
assert(observedDistantFoldedPlacementHook(data.hook,'right'),'measured false hook');
for(const x of data.guard)assert(observedDistantForeshortenedGuard(x.frames),x.name);
for(const x of data.negative)assert(!observedDistantForeshortenedGuard(x.frames),x.name+' folded balancing start not a guard');
let good=0,bad=0;
// Real normalized samples retain source clocks. Perturb spatial data in
// a matched coordinate frame, not fabricated action events.
for(let i=0;i<240;i++){
 const s=.98+(i%9)*.005,dx=(i%7-3)*.001,dy=(i%11-5)*.001;
 for(const x of data.guard){
  const z=structuredClone(x.frames);
  for(const f of z)for(const a of Object.values(f.arms)){
   if(!a)continue;
   a.screenSpan*=s;
   for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*s+dx;p.y=p.y*s+dy;}
  }
  assert(observedDistantForeshortenedGuard(z));good++;
  for(const v of [
   (f:O)=>{for(const r of f)r.sourceAt=undefined;},
   (f:O)=>{f[1].sourceAt=f[0].sourceAt;},
   (f:O)=>{for(const r of f)r.arms.left!.segments!.confidence=.7;},
   (f:O)=>{for(const r of f)r.arms.right!.elbow=75;},
   (f:O)=>{for(const r of f)r.arms.left!.metric.z=NaN;},
   (f:O)=>{for(const r of f){r.arms.left!.metric.y=.1;r.arms.right!.metric.y=.1;}},
   (f:O)=>{f[3].arms.left!.rawWrist!.x+=.08;},
   (f:O)=>{f[3].arms.right=undefined;},
  ]){const y=structuredClone(z);v(y);assert(!observedDistantForeshortenedGuard(y));bad++;}
 }
 const h=structuredClone(data.hook);
 for(const f of h)for(const a of Object.values(f.arms)){if(!a)continue;a.screenSpan*=s;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*s+dx;p.y=p.y*s+dy;}}
 assert(observedDistantFoldedPlacementHook(h,'right'));good++;
 for(const v of [
  (f:O)=>{for(const r of f)r.sourceInvalid=true;},
  (f:O)=>{for(const r of f)r.arms.right!.segments!.confidence=.95;},
  (f:O)=>{f[5].arms.right!.projectedElbow=85;},
  (f:O)=>{f[5].arms.right!.rawWrist!.x+=.12;},
  (f:O)=>{f[5].arms.left!.rawWrist!.y+=.03;},
  (f:O)=>{f[5].arms.right!.metric.z=-.95;},
 ]){const y=structuredClone(h);v(y);assert(!observedDistantFoldedPlacementHook(y,'right'));bad++;}
 const k=structuredClone(data.static);
 for(const f of k)for(const j of Object.values(f.joints)){j.raw.x=.5+(j.raw.x-.5)*s+dx;j.raw.y=.5+(j.raw.y-.5)*s+dy;}
 assert(staticProof(k));good++;
 for(const v of [
  (f:PoseSample[])=>{for(const a of f)a.observationTimeInvalid=true;},
  (f:PoseSample[])=>{f[f.length-1].joints.right_foot.confidence=.4;},
  (f:PoseSample[])=>{f[f.length-1].joints.right_knee.raw.y-=.1;},
  (f:PoseSample[])=>{f[f.length-1].joints.right_ankle.raw.y-=.1;},
  (f:PoseSample[])=>{for(let j=0;j<f.length;j++)f[j].joints.right_heel.raw.x+=j*.016;},
  (f:PoseSample[])=>{for(const j of f)j.joints.left_hip.raw.y=NaN;},
 ]){const y=structuredClone(k);v(y);assert(!staticProof(y));bad++;}
}
console.log('FAR GUARD / STATIC KNEE V104 PASS',good,'measured perturbations',bad,'adverse controls; not independent real accuracy');
