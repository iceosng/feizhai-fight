import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {observeForeshortenedTurn,foreshortenedTurnProof,ObservedForeshortenedTurnStraight,type TurnObs} from '../src/games/fat-fighter/ObservedForeshortenedTurnStraight';
const samples=JSON.parse(readFileSync('test/fixtures/measured-kizami-turn-v162.json','utf8'));
const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
let seed=0x1a162,yes=0,no=0;
const jitter=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32-.5;};
for(const case0 of samples){
 const full=case0.profile==='full',raw=case0.frames.filter((r:any)=>r.sample.observationTime>=880&&r.sample.observationTime<=1200);
 const measured:TurnObs[]=raw.map((r:any)=>observeForeshortenedTurn(r.sample,r.at));assert(measured.every(Boolean));assert.equal(foreshortenedTurnProof(measured,full),'left');
 for(let n=0;n<240;n++){
  const mirror=n%2===1,scale=1+jitter()*.04,offsetX=jitter()*.012,offsetY=jitter()*.012;
  const rows=clone(measured);for(const r of rows){r.at+=jitter()*1.2;r.source+=jitter()*.8;r.worldSpan*=scale;r.span*=scale;r.face*=scale;r.cx+=offsetX;r.nx+=offsetX;r.cy+=offsetY;r.ny+=offsetY;
   for(const a of Object.values(r.arms)){a.elbow+=jitter()*.3;a.projected+=jitter()*.3;a.reach+=jitter()*.002;a.metricDepth+=jitter()*.003;a.imageDepth*=scale;a.imageX*=scale;a.imageY*=scale;}
   if(r.support)for(const a of Object.values(r.support)){a.x+=offsetX;a.y+=offsetY;}
   if(mirror){r.axisZ*=-1;r.cx=1-r.cx;r.nx=1-r.nx;[r.arms.left,r.arms.right]=[r.arms.right,r.arms.left];r.arms.left.imageX*=-1;r.arms.right.imageX*=-1;if(r.support){[r.support.left,r.support.right]=[r.support.right,r.support.left];r.support.left.x=4/3-r.support.left.x;r.support.right.x=4/3-r.support.right.x;}}
  }
  const side=mirror?'right':'left',other=mirror?'left':'right';assert.equal(foreshortenedTurnProof(rows,full),side,case0.profile);yes++;
  const reject=(change:(x:TurnObs[])=>void)=>{const x=clone(rows);change(x);assert.equal(foreshortenedTurnProof(x,full),undefined);no++;};
  reject(x=>{x.splice(2,1);});
  reject(x=>{x[2].source=x[1].source;});
  reject(x=>{x[4].at+=110;});
  reject(x=>{x[1].arms[side].elbow=120;});
  reject(x=>{x[2].axisZ=.1;});
  reject(x=>{x[3].arms[side].elbow=105;});
  reject(x=>{x[4].arms[side].metricDepth=-.4;});
  reject(x=>{x[4].arms[side].imageDepth=x[1].arms[side].imageDepth;});
  reject(x=>{x[3].arms[other].metricDepth=-1.2;});
  reject(x=>{x[4].arms[other].imageDepth=-.4;});
  reject(x=>{x[3].arms[side].confidence=.65;});
  reject(x=>{x[4].nx+=.16;});
  reject(x=>{x[3].span=x[1].span;});
  reject(x=>{x[4].arms[side].imageY=x[3].face*2;});
  if(full){reject(x=>{delete x[3].support;});reject(x=>{x[4].support![other].y-=.2;});}
 }
 const h=new ObservedForeshortenedTurnStraight(full);for(const r of raw.slice(0,-1))assert.equal(h.update(r.sample,r.at),undefined);assert.equal(h.update(raw.at(-1).sample,raw.at(-1).at),'left');
 const contact=case0.frames.find((r:any)=>r.sample.observationTime===1280);
 assert.equal(h.update(contact.sample,contact.at),undefined);
 if(!full)assert(h.contactHold(),'actual upper contact follow-through');
 h.reset();assert(!h.contactHold());assert.equal(h.update(contact.sample,contact.at),undefined);assert(!h.contactHold());
 const missing=new ObservedForeshortenedTurnStraight(full);for(const r of raw)missing.update(r.sample,r.at);missing.update(null,contact.at);assert(!missing.contactHold());missing.update(contact.sample,contact.at+1);assert(!missing.contactHold());
 const invalid=new ObservedForeshortenedTurnStraight(full);for(const r of raw)invalid.update(r.sample,r.at);const q=clone(contact.sample);q.observationTimeInvalid=true;invalid.update(q,contact.at);assert(!invalid.contactHold());
}
console.log('KIZAMI TURN V162 PASS',yes,'matching,',no,'adverse; source-time, low-confidence, missing frame, reciprocal depth and short hold; not independent camera accuracy.');
