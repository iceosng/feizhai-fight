import assert from 'node:assert/strict';
import fixture from './abrupt-planted-scale-fixture.json';
import {abruptPlantedScaleJumpVeto} from '../src/games/fat-fighter/BodyLegs';
type J=Parameters<typeof abruptPlantedScaleJumpVeto>[0];
const frames=fixture.frames as J[];
const check=(f:J[],s=fixture.scale)=>abruptPlantedScaleJumpVeto(f[3],f.slice(0,3),s);
assert(check(frames),'measured cut with planted toe');
let good=0,bad=0;
for(let i=0;i<1000;i++){
  const f=structuredClone(frames),factor=.65+i/1000*.7;
  const adjust=(x:number)=>x*factor;
  for(const v of f){v.torso=adjust(v.torso!);v.hip=adjust(v.hip);
    v.feet=v.feet.map(adjust) as [number,number];
    for(const shoe of v.contacts!){shoe.toe.x=adjust(shoe.toe.x);shoe.toe.y=adjust(shoe.toe.y);shoe.heel.x=adjust(shoe.heel.x);shoe.heel.y=adjust(shoe.heel.y);}
  }
  const s=fixture.scale*factor;
  assert(check(f,s));good++;
  const variants:((z:J[])=>void)[]=[
    z=>{z[3].torso=z[2].torso;},z=>{z[3].sourceAt=undefined;},
    z=>{z[2].sourceInvalid=true;},z=>{z[3].contacts=undefined;},
    z=>{z[3].sourceAt=z[2].sourceAt!+100;},z=>{z[3].knees=[150,150];},
    z=>{z[3].contacts![0].toe.y-=.20*s;z[3].contacts![1].toe.y-=.20*s;},
    z=>{z[3].contacts![1].heel.x+=.35*s;},z=>{z[3].hip=z[2].hip;},
    z=>{z[3].contacts![1].toe.y=NaN;},z=>{z[3].at=NaN;},z=>{z[3].at=z[2].at+70;},
  ];
  for(const [idx,mutate] of variants.entries()){const z=structuredClone(f);mutate(z);assert(!check(z,s),"adverse "+idx);bad++;}
}
console.log('ABRUPT PLANTED SCALE PASS',good,'scaled measured samples;',bad,'adverse controls (not accuracy)');
