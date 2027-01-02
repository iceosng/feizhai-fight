import assert from 'node:assert/strict';
import {observedPivotSnapExtension as proof} from '../src/games/fat-fighter/BodyLegs';
import actual from './fixtures/measured-pivot-snap-v177.json';
const clone=<T>(q:T):T=>JSON.parse(JSON.stringify(q));type Row=typeof actual;type Side='left'|'right';const test=(q:Row,s:Side)=>proof(q,s);
assert(test(actual,'right'));assert(!test(actual,'left'));
let matching=0,adverse=0;
for(let n=0;n<240;n++){
 const q=clone(actual),mirror=n%2===1,s:Side=mirror?'left':'right',o:Side=mirror?'right':'left';
 for(const f of q){f.at+=n*5000;f.wallAt+=n*6000;
  if(mirror){for(const k of ['feet','legs','supportPoints','supportVisible','shinDrive','frontDepth']as const){const z=f[k];[z.left,z.right]=[z.right,z.left];}}
  for(const k of ['left','right']as const){const a=f.shinDrive[k];if(mirror){f.legs[k].lateral*=-1;a.imageX*=-1;a.worldX*=-1;for(const b of [f.feet[k],f.supportPoints[k].toe,f.supportPoints[k].heel])b.x=1-b.x;}
   const dx=.001*Math.sin(n),dy=.001*Math.cos(n);for(const b of [f.feet[k],f.supportPoints[k].toe,f.supportPoints[k].heel]){b.x+=dx;b.y+=dy;}}
 }
 assert(test(q,s));assert(!test(q,o));matching++;
 const reject=(fn:(r:Row)=>void)=>{const z=clone(q);fn(z);assert(!test(z,s));adverse++;};
 reject(z=>{z.splice(1,1)});reject(z=>{z[0].fromSource=false});reject(z=>{z[1].at=z[0].at});reject(z=>{z[2].wallAt+=65});reject(z=>{z[2].shinDrive[s].confidence=.7});
 reject(z=>{z[3].supportVisible[o]=false});reject(z=>{z[3].supportPoints[o].heel.y-=.12});reject(z=>{z[3].supportPoints[o].toe.y-=.1});reject(z=>{z[3].feet[o].x+=.2});
 reject(z=>{z[0].shinDrive[s].imageX*= -1});reject(z=>{z[2].shinDrive[s].worldX=0});reject(z=>{z[2].shinDrive[s].imageY=.7});reject(z=>{z[2].legs[s].screenAnkle=.5});
 reject(z=>{z[3].legs[s].ankle=1});reject(z=>{z[3].shinDrive[o].worldY=.4});reject(z=>{z[3].shinDrive[s].worldY=NaN});reject(z=>{z[2].legs[s].projected=z[1].legs[s].projected});
}
console.log('PIVOT SNAP V177 PASS',matching,'matching',adverse,'adverse, measured four source observations; no independent accuracy credit.');
