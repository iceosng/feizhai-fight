import assert from 'node:assert/strict';
import rows from './fixtures/measured-uwiom03-inverted-weak-v144.json';
import {observedInvertedWeakArmLift as accepts} from '../src/games/fat-fighter/FullGeometryAdmission';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
function mirror(fs:F[]):F[]{return fs.map(f=>{const z=structuredClone(f);for(const [key,metric] of [['joints',false],['worldJoints',true]]as const){const source=f[key]!, out=z[key]!;for(const [k,p] of Object.entries(source)){const swap=k.startsWith('left_')?'right_'+k.slice(5):k.startsWith('right_')?'left_'+k.slice(6):k;const q=structuredClone(p);q.raw.x=metric?-q.raw.x:1-q.raw.x;(out as any)[swap]=q;}}return z;});}
let matching=0,adverse=0;
for(const row of rows){const raw=row.frames as unknown as F[],side=row.side as S;assert(accepts(raw,side));for(let j=0;j<100;j++){
 const v=structuredClone(raw);for(const q of v){for(const p of Object.values(q.joints)){p.raw.x+=(j%7-3)*.00004;p.raw.y+=(j%11-5)*.00003;}for(const p of Object.values(q.worldJoints!)){p.raw.x+=(j%7-3)*.00004;p.raw.y+=(j%11-5)*.00003;}}
 for(const [frames,s] of [[v,side],[mirror(v),other(side)]]as [F[],S][]){assert(accepts(frames,s));matching++;
  const no=(mut:(x:F[])=>void)=>{const x=structuredClone(frames);mut(x);assert(!accepts(x,s));adverse++};
  no(x=>x[0].observationTimeInvalid=true);no(x=>x[1].observationTime=x[0].observationTime);no(x=>x[2].timestamp+=100);no(x=>x[1].metricExpected=false);no(x=>x[1].imageAspect=1);
  no(x=>x[0].joints.nose.confidence=.6);no(x=>x[1].joints.left_shoulder.raw.y-=.25);no(x=>x[1].worldJoints!.right_hip.raw.y+=.45);
  no(x=>x[1].joints[`${s}_elbow`].confidence=.85);no(x=>x[1].worldJoints![`${other(s)}_wrist`].confidence=.9);no(x=>x[2].joints[`${s}_wrist`].raw.y=x[2].joints[`${s}_shoulder`].raw.y);no(x=>x[0].joints[`${s}_wrist`].raw.y=x[0].joints[`${s}_shoulder`].raw.y);
 }
}}
console.log('V144 weak inverted lift observed veto',matching,'matching',adverse,'adverse; measured ordinary source, not independent population accuracy');
