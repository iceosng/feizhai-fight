import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cropTurnFrame,croppedFaceTurnVeto,ObservedCroppedFaceTurn,type CropTurnFrame} from '../src/games/fat-fighter/ObservedCroppedFaceTurn';
const s=JSON.parse(readFileSync('test/fixtures/measured-wetsuit-cropped-turn-v166.json','utf8'));
const f:CropTurnFrame[]=s.map((r:any)=>cropTurnFrame(r.sample,r.at));assert(f.every(Boolean));assert(croppedFaceTurnVeto(f,'left'));
const cp=<T>(x:T):T=>JSON.parse(JSON.stringify(x));let seed=166,yes=0,no=0;const j=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(let n=0;n<180;n++){const a=cp(f),m=n%2===1,tx=j()*.008,ty=j()*.001,side=m?'right':'left';
 for(const q of a){q.source+=j()*.2;q.wall+=j()*.3;q.noseY+=ty;q.minEyeY+=ty;q.minEarY+=ty;for(const z of Object.values(q.arms)){for(const v of [z.shoulder,z.wrist]){v.x+=tx;v.y+=ty;if(m)v.x=1-v.x;}}if(m)[q.arms.left,q.arms.right]=[q.arms.right,q.arms.left];}
 assert(croppedFaceTurnVeto(a,side));yes++;
 const reject=(fn:(x:CropTurnFrame[])=>void)=>{const x=cp(a);fn(x);assert(!croppedFaceTurnVeto(x,side));no++;};
 reject(x=>{x.splice(1,1);});reject(x=>{x[2].source=x[1].source;});reject(x=>{x[2].wall+=90;});reject(x=>{x[1].minEyeY=.10;});reject(x=>{x[0].minEarY=.10;});reject(x=>{x[2].eyeWidth=.035;});reject(x=>{x[2].span=x[1].span;});reject(x=>{x[2].arms[side].depth=x[1].arms[side].depth-.2;});reject(x=>{x[2].arms[side].wrist.x=x[1].arms[side].wrist.x;});reject(x=>{x[2].arms[side].confidence=.6;});reject(x=>{x[2].noseY=.25;});reject(x=>{x[2].arms[side].wrist.y=x[1].arms[side].wrist.y-.1;});
}
const h=new ObservedCroppedFaceTurn();for(const r of s)h.update(r.sample,r.at);assert(h.blocks('left'));h.reset();assert(!h.blocks('left'));
const g=new ObservedCroppedFaceTurn();g.update(s[0].sample,s[0].at);g.update(null,s[1].at);g.update(s[2].sample,s[2].at);assert(!g.blocks('left'));
console.log('WETSUIT CROP TURN V166 PASS',yes,'matching',no,'adverse; actual numeric observations; no camera accuracy credit.');
