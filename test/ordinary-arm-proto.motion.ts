import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observedHipPinnedTrunkHook,observedWeakCrossSweepPunch} from '../src/games/fat-fighter/ArmMotionEvidence';
type F=Parameters<typeof observedHipPinnedTrunkHook>[0][number];type Side='left'|'right';
const rows=JSON.parse(readFileSync('test/fixtures/measured-ordinary-arm-v110.json','utf8')) as {name:string;side:Side;mode:string;frames:F[]}[];
let checks=0,bad=0;
for(const row of rows){
 const f=row.frames.slice(-4),fun=row.name==='467'||row.name==='534'?observedWeakCrossSweepPunch:observedHipPinnedTrunkHook;
 assert(fun(f,row.side),row.name+' measured exact');
 for(let i=0;i<250;i++){
  const t=structuredClone(f),k=.99+(i%5)*.005,dx=(i%5-2)*.001,dy=(i%7-3)*.001;
  for(const q of t)for(const a of Object.values(q.arms)){if(!a)continue;a.screenSpan*=k;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x=p.x*k+dx;p.y=p.y*k+dy;}}
  assert(fun(t,row.side),row.name+' scaled');
  checks++;
  const other=row.side==='left'?'right':'left';
  const m=t.map(q=>{const v=structuredClone(q);v.arms={};for(const s of ['left','right'] as const){const a=q.arms[s];if(!a)continue;const z=structuredClone(a);z.rawWrist!.x=1-z.rawWrist!.x;z.rawShoulder!.x=1-z.rawShoulder!.x;z.metric.x*=-1;z.image.x*=-1;z.elbowImage.x*=-1;if(z.hipImage)z.hipImage.x*=-1;v.arms[s==='left'?'right':'left']=z;}return v;});
  assert(fun(m,other),row.name+' mirror');checks++;
  for(const [seq,side] of [[t,row.side],[m,other]] as [F[],Side][]){
   const opp=side==='left'?'right':'left';const reject=(mut:(a:F[])=>void,label:string)=>{const a=structuredClone(seq);mut(a);assert(!fun(a,side),row.name+' '+label);bad++;};
   reject(a=>a[0].sourceInvalid=true,'source invalid');
   reject(a=>a[1].sourceAt=a[0].sourceAt,'duplicate source');
   reject(a=>delete a[1].arms[side],'active occluded');
   reject(a=>delete a[2].arms[opp],'opposite occluded');
   if(fun===observedHipPinnedTrunkHook){
    reject(a=>delete a[0].arms[side]!.hipImage,'hip not visible');
    reject(a=>a[1].arms[side]!.hipImage!.x+=1,'hand detached from waist');
    reject(a=>a[2].arms[side]!.metric.z-=.7,'real forward travel');
    reject(a=>a[3].arms[side]!.reach+=.4,'real extension');
    reject(a=>a[3].arms[opp]!.rawWrist!.x+=.2,'opp independent motion');
   }else{
    reject(a=>a[1].arms[side]!.segments!.confidence=.94,'trusted active arm');
    reject(a=>a[1].arms[opp]!.projectedElbow=60,'opposite guard');
    reject(a=>a[3].arms[side]!.screenSpan=a[0].arms[side]!.screenSpan,'scale steady');
    reject(a=>a[3].arms[side]!.rawShoulder!.y=a[0].arms[side]!.rawShoulder!.y,'no body lift');
    reject(a=>a[3].arms[side]!.metric.z=a[0].arms[side]!.metric.z,'no weak projection jump');
   }
  }
 }
}
console.log('ORDINARY ARM PROTOTYPE',checks,'matched/mirrored',bad,'adverse variants (not independent video accuracy)');
