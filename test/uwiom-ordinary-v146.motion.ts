import assert from 'node:assert/strict';
import rows from './fixtures/measured-uwiom-ordinary-v146.json';
import {observedShelfReachWithLowCounterarm as shelf,observedLowArmDuringOppositeLift as lift,observedLowHeldArmUnderShelfReach as held,observedDistantPairedCarryRetreat as carry} from '../src/games/fat-fighter/ArmMotionEvidence';
type S='left'|'right';type F=Parameters<typeof shelf>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(fs:F[])=>fs.map(q=>{const z=structuredClone(q);z.arms={};for(const s of ['left','right'] as const){const v=q.arms[s];if(!v)continue;const a=structuredClone(v);a.metric.x=-a.metric.x;a.image.x=-a.image.x;a.elbowImage.x=-a.elbowImage.x;a.rawWrist!.x=4/3-a.rawWrist!.x;a.rawShoulder!.x=4/3-a.rawShoulder!.x;if(a.hipImage)a.hipImage.x=-a.hipImage.x;z.arms[other(s)]=a;}return z;});
let matching=0,adverse=0;
for(const row of rows){const src=row.frames as unknown as F[],s=row.side as S,accept={shelf,lift,held,carry}[row.family as 'shelf'|'lift'|'held'|'carry'];assert(accept(src,s),row.file);
 for(let j=0;j<100;j++){
 const fs=structuredClone(src);for(const f of fs)for(const side of ['left','right']as const){const a=f.arms[side]!;for(const p of [a.rawWrist!,a.rawShoulder!]){p.x+=(j%7-3)*.00003;p.y+=(j%9-4)*.00003;}}
 for(const [f,side]of [[fs,s],[flip(fs),other(s)]] as [F[],S][]){assert(accept(f,side),row.file);matching++;
 const no=(mut:(x:F[])=>void,label:string)=>{const v=structuredClone(f);mut(v);assert(!accept(v,side),row.file+' '+label);adverse++};const n=f.length-1;
 no(x=>x[0].sourceInvalid=true,'invalid');no(x=>x[1].sourceAt=x[0].sourceAt,'duplicate');no(x=>x[1].at+=180,'clock');no(x=>delete x[1].arms[side],'missing active');no(x=>delete x[0].arms[other(side)],'missing opposite');no(x=>x[0].arms[side]!.segments!.confidence=.3,'weak active');no(x=>x[0].arms[other(side)]!.segments!.confidence=.3,'weak opposite');no(x=>x[0].arms[side]!.screenSpan=.2,'close');
 if(row.family==='shelf'){no(x=>x[n].arms[side]!.rawWrist!.y=x[n].arms[side]!.rawShoulder!.y+.08,'no rise');no(x=>x[1].arms[other(side)]!.image.y=.1,'guard');no(x=>x[n].arms[side]!.headScreen=2,'no head level');no(x=>x[n].arms[side]!.projectedElbow=65,'no opening');}
 else if(row.family==='lift'){no(x=>x[n].arms[other(side)]!.rawWrist!.y=x[0].arms[other(side)]!.rawWrist!.y,'no opposite lift');no(x=>x[n].arms[side]!.rawWrist!.y=x[n].arms[side]!.rawShoulder!.y+.02,'actual high punch');no(x=>x[n].arms[side]!.projectedElbow=115,'folded');no(x=>x[n].arms[side]!.rawWrist!.x=x[0].arms[side]!.rawWrist!.x+x[n].arms[side]!.rawShoulder!.x-x[0].arms[side]!.rawShoulder!.x,'no lateral');}
 else if(row.family==='held'){no(x=>x[n].arms[other(side)]!.image.y=.2,'other guard');no(x=>x[n].arms[side]!.metric.z=x[0].arms[side]!.metric.z-.7,'true forward');no(x=>x[n].arms[side]!.screenSpan=x[0].arms[side]!.screenSpan,'no scale change');no(x=>x[n].arms[side]!.rawWrist!.y=x[n].arms[side]!.rawShoulder!.y+.03,'raised fist');}
 else{no(x=>x[n].arms[side]!.screenSpan=x[0].arms[side]!.screenSpan,'no scale retreat');no(x=>x[n].arms[other(side)]!.metric.z=x[0].arms[other(side)]!.metric.z-.4,'opposite thrust');no(x=>x[n].arms[side]!.rawWrist!.y=x[n].arms[side]!.rawShoulder!.y+.02,'raised fist');no(x=>x[n].arms[other(side)]!.image.y=.2,'opposite guard');}
 }
 }
}
console.log('V146 measured placement/reach',matching,'matching',adverse,'adverse; same eight development events, not independent accuracy');
