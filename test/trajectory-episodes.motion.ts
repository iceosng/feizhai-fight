import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  observedSettledCrossedGesture as settled, observedSparseCrossedDescent as descent,
  observedDistantTorsoLiftReturn as torso, observedUncorroboratedWristAssociation as association,
  observedUnpairedScaleCollapse as scale, observedPairedObjectTransportFinish as transport, observedPairedOutwardReturn as followReturn
} from '../src/games/fat-fighter/ArmMotionEvidence';
type Obs=Parameters<typeof descent>[0][number]; type Side='left'|'right';
type Arm=NonNullable<Obs['arms']['left']>;
type Kind='settled'|'descent'|'torso'|'association'|'scale'|'transport'|'return';
const kinds=[['descent',3,descent],['torso',4,torso],['association',8,association],['scale',6,scale],['transport',8,transport],['return',4,followReturn]] as const;
const data=JSON.parse(readFileSync('test/fixtures/measured-trajectory-episodes.json','utf8')) as {targets:{source:string;kind:Kind;side:Side;target:number;frames:Obs[];peak?:Arm;rest?:Arm}[]};
const controls=JSON.parse(readFileSync('test/fixtures/measured-ordinary-sparse.json','utf8')) as {traces:{source:string;frames:(Obs|null)[]}[]};
const proof=(k:Kind,f:Obs[],s:Side,p?:Arm,r?:Arm)=>k==='settled'?!!p&&!!r&&settled(f,s,p,r):kinds.find(x=>x[0]===k)![2](f,s);
let perturb=0,adverse=0,otherWindows=0;
const flipSide=(s:Side):Side=>s==='left'?'right':'left';
function transform(v:Arm,u:number,flip:boolean){
  v.screenSpan*=u;
  for(const x of [v.rawWrist!,v.rawShoulder!]){x.x=.7+(x.x-.7)*u*(flip?-1:1);x.y=.5+(x.y-.5)*u;}
  if(flip){v.image.x=-v.image.x;v.metric.x=-v.metric.x;}
}
for(const t of data.targets){
  assert(proof(t.kind,t.frames,t.side,t.peak,t.rest),t.source+' original observation proof');
  for(let n=0;n<200;n++){
    const f=structuredClone(t.frames),u=.99+(n%11)*.002,flip=n%2===1,s=flip?flipSide(t.side):t.side,other=flipSide(s);
    let p=t.peak&&structuredClone(t.peak),r=t.rest&&structuredClone(t.rest);
    for(const h of f){
      for(const side of ['left','right']as const){const v=h.arms[side];if(v)transform(v,u,flip);}
      if(flip){const left=h.arms.left;h.arms.left=h.arms.right;h.arms.right=left;}
    }
    if(p)transform(p,u,flip);if(r)transform(r,u,flip);
    assert(proof(t.kind,f,s,p,r),t.kind+' mirrored tiny scale');perturb++;
    const end=f.length-1,mutations:Array<(v:Obs[])=>void>=[
      v=>{delete v[1].arms[s]},v=>{v[1].sourceAt=undefined},v=>{v[1].sourceInvalid=true},
      v=>{v[end].sourceAt=v[end-1].sourceAt},v=>{v[end].at+=180},
      v=>{v[end].arms[s]!.segments!.confidence=.3},v=>{v[end].arms[s]!.rawWrist!.x=NaN},
      v=>{v[0].arms[s]!.projectedElbow=45+(t.kind==='association'?0:130)},
      ...(t.kind==='scale'?[v=>{v[2].arms[s]!.screenSpan=v[0].arms[s]!.screenSpan},v=>{v[2].arms[other]=structuredClone(v[2].arms[s]!)},v=>{v[end].arms[s]!.image.y=.1}]:
      t.kind==='settled'?[v=>{v[end].arms[s]!.projectedElbow=120},v=>{v[end].arms[other]!.projectedElbow=20},v=>{v[end].arms[s]!.rawWrist!.y+=.1}]:
      t.kind==='descent'?[v=>{v[end].arms[s]!.image.x=0},v=>{v[end].arms[s]!.rawWrist!.y=v[end-1].arms[s]!.rawWrist!.y},v=>{v[end].arms[other]!.projectedElbow=30}]:
      t.kind==='torso'?[v=>{v[end].arms[s]!.metric.z=.0},v=>{v[end].arms[s]!.screenSpan=v[0].arms[s]!.screenSpan},v=>{v[end].arms[other]!.image.y=.1}]:
      t.kind==='association'?[v=>{for(const h of v)h.arms[s]!.projectedElbow=90},v=>{for(const h of v)h.arms[s]!.metric.z=0},v=>{v[end].arms[s]!.rawWrist!.x+=.5}]:
      t.kind==='return'?[v=>{v[end].arms[s]!.metric.z=v[0].arms[s]!.metric.z},v=>{v[end].arms[other]!.metric.z=v[0].arms[other]!.metric.z},v=>{v[end].arms[s]!.rawWrist!.x=v[0].arms[s]!.rawWrist!.x}]:
      [v=>{v[end].arms[s]!.image.y=.1},v=>{v[end].arms[other]!.rawWrist!.y=v[0].arms[other]!.rawWrist!.y},v=>{v[end].arms[s]!.rawWrist!.x=v[0].arms[s]!.rawWrist!.x}])
    ];
    // All adverse variants break a required observation or corroborating condition.
    // Exclude a generic angle mutation for association, where a single angle
    // alone is deliberately not sufficient evidence.
    for(const [i,mutate]of mutations.entries()){if(i===7)continue;const v=structuredClone(f);mutate(v);assert(!proof(t.kind,v,s,p,r),t.kind+' adverse '+i);adverse++;}
  }
}
for(const t of controls.traces)for(const [kind,len,classify]of kinds)for(let i=len-1;i<t.frames.length;i++){
 const f=t.frames.slice(i-len+1,i+1);if(f.some(x=>!x))continue;
 for(const side of ['left','right']as const){
  const expected=data.targets.some(x=>x.kind===kind&&x.side===side&&x.frames.length===f.length&&f.every((v,j)=>v?.sourceAt===x.frames[j].sourceAt&&v?.at===x.frames[j].at&&JSON.stringify(v.arms)===JSON.stringify(x.frames[j].arms)));assert.equal(classify(f as Obs[],side),expected,t.source+' '+f[len-1]?.sourceAt+' '+kind+' '+side);if(!expected)otherWindows++;
 }
}
console.log('TRAJECTORY EPISODES PASS',data.targets.length,'actual targets;',otherWindows,'other measured side-kind windows;',perturb,'perturbations;',adverse,'adverse; not independent accuracy');
