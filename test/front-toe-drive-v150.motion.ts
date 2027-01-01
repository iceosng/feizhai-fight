import assert from 'node:assert/strict';
import rows from './fixtures/measured-frontal-toe-drive-v150.json';
import {observedFrontalToeDriveSubtype as accepts} from '../src/games/fat-fighter/BodyLegs';
type S='left'|'right';type F=Parameters<typeof accepts>[0][number];
const other=(s:S):S=>s==='left'?'right':'left';
const flip=(fs:F[])=>fs.map(x=>{const f=structuredClone(x);for(const k of ['feet','legs','supportVisible','supportPoints','frontDepth']as const){const q=f[k];if(q){const t=q.left;q.left=q.right as never;q.right=t as never;}}for(const s of ['left','right']as const){f.feet[s].x=1-f.feet[s].x;f.legs[s].lateral=-f.legs[s].lateral;for(const p of [f.supportPoints![s].heel,f.supportPoints![s].toe])p.x=1-p.x;}return f;});
let match=0,bad=0;
for(const row of rows){const src=row.frames as unknown as F[],side=row.side as S;assert(accepts(src,side),row.file);
 for(let i=0;i<100;i++){
 const j=structuredClone(src);for(const f of j){f.feet.left.x+=(i%9-4)*.00001;f.feet.right.x+=(i%9-4)*.00001;}
 for(const [f,s]of [[j,side],[flip(j),other(side)]] as [F[],S][]){
 assert(accepts(f,s),row.file);match++;
 const no=(fn:(v:F[])=>void)=>{const q=structuredClone(f);fn(q);assert(!accepts(q,s),row.file);bad++;};
 no(q=>q[1].fromSource=false);no(q=>q[2].at=q[1].at);no(q=>q[1].wallAt!+=100);no(q=>delete q[2].frontDepth![s]);no(q=>q[2].frontDepth![s]!.confidence=.30);no(q=>q[2].frontDepth![s]!.worldShin=.01);no(q=>q[2].frontDepth![s]!.rawToe=q[0].frontDepth![s]!.rawToe);no(q=>q[2].legs[s].projected=40);no(q=>q[3].feet[other(s)].x+=.08);no(q=>q[1].supportVisible[other(s)]=false);no(q=>q[0].legs[s].bend=120);no(q=>q[1].legs[other(s)].bend=70);
 }}
}
console.log('V150 frontal toe-drive',match,'matching',bad,'adverse; one actor two crops, subtype only');
