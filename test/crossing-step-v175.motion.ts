import assert from 'node:assert/strict';
import {observedCrossingStepJumpVeto as veto} from '../src/games/fat-fighter/BodyLegs';
import data from './fixtures/measured-crossing-step-v175.json';
const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
type Row=typeof data['968'];
const call=(x:Row)=>veto(x.frame,x.history,x.scale);
let matching=0,adverse=0;
for(const original of Object.values(data) as Row[]){
 assert(call(original));
 for(let n=0;n<200;n++){
  const q=clone(original),dx=.001*Math.sin(n),dy=.001*Math.cos(n),mirror=n%2===1;
  for(const f of [q.frame,...q.history]){
   f.at+=n*10000;f.sourceAt+=n*10000;
   if(mirror){f.feet.reverse();f.knees.reverse();f.contacts.reverse();}
   for(const s of f.contacts){for(const p of [s.heel,s.toe]){if(mirror)p.x=1-p.x;p.x+=dx;p.y+=dy;}}
  }
  assert(call(q));matching++;
  const reject=(f:(x:Row)=>void)=>{const x=clone(q);f(x);assert(!call(x));adverse++;};
  reject(x=>{x.frame.sourceInvalid=true});reject(x=>{x.frame.sourceAt=NaN});reject(x=>{x.frame.spread=.9});
  reject(x=>{x.frame.knees[0]=100});reject(x=>{x.history=[]});reject(x=>{x.history.forEach(f=>f.sourceInvalid=true)});
  reject(x=>{x.history.forEach(f=>f.spread=.5)});reject(x=>{x.history.forEach(f=>f.sourceAt=x.frame.sourceAt)});
  reject(x=>{x.history.forEach(f=>f.at-=500)});reject(x=>{x.frame.contacts[0].toe.x+=.1});
  reject(x=>{x.frame.contacts.forEach(c=>{c.toe.y-=.2;c.heel.y-=.2})});
  reject(x=>{x.frame.contacts[1].heel.y=NaN});reject(x=>{x.scale=NaN});
  reject(x=>{x.history.forEach(f=>{f.contacts[0].toe.x=f.contacts[1].toe.x})});
 }
}
console.log('CROSSING STEP V175 PASS',matching,'matching',adverse,'adverse; two measured planted turn sequences; only a jump veto; no independent accuracy.');
