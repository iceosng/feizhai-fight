import assert from 'node:assert/strict';
import {fixedCombatYaw,resolveCombatHeading,combatLocalToWorld,combatWorldToLocal,stepCombatYaw} from '../src/games/fat-fighter/fighters/ArenaHeading';
import {combatLaneYaw} from '../src/games/fat-fighter/fighters/fighterMotion';
const near=(a:number,b:number)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);
let n=0;
for(const side of ['player','opponent'] as const){
 const expected=side==='player'?Math.PI/2:-Math.PI/2;
 assert.strictEqual(fixedCombatYaw(side),expected);
 assert.strictEqual(combatLaneYaw(side),expected);
 assert.strictEqual(resolveCombatHeading({strategy:'fixed-lane',side,self:{x:6,z:2},target:{x:-4,z:12},previousYaw:17}),expected);
 for(let i=0;i<72;i++){
  const theta=i*Math.PI/36,from={x:1.7,z:-.4};
  const target={x:from.x+Math.sin(theta)*3,z:from.z+Math.cos(theta)*3};
  const yaw=resolveCombatHeading({strategy:'track-opponent',side,self:from,target,previousYaw:theta-.06});
  const forward=combatLocalToWorld({right:0,forward:1},yaw);
  near(forward.x,Math.sin(theta));near(forward.z,Math.cos(theta));
  const local=combatWorldToLocal({x:target.x-from.x,z:target.z-from.z},yaw);
  near(local.right,0);near(local.forward,3);
  const x=combatLocalToWorld({right:.43,forward:-.81},yaw);
  const r=combatWorldToLocal(x,yaw);
  near(r.right,.43);near(r.forward,-.81);n++;
 }
}
const seam=resolveCombatHeading({strategy:'track-opponent',side:'player',self:{x:0,z:0},target:{x:-.01,z:-1},previousYaw:Math.PI-.01});
assert(seam>Math.PI&&seam<Math.PI+.02);
const stop={strategy:'track-opponent' as const,side:'opponent' as const,self:{x:1,z:1},target:{x:1,z:1},previousYaw:.7};
assert.equal(resolveCombatHeading(stop),.7);
assert.equal(resolveCombatHeading({...stop,target:{x:NaN,z:1}}),.7);
assert.equal(resolveCombatHeading({...stop,previousYaw:NaN}),-Math.PI/2);
near(stepCombatYaw(0,Math.PI/2,.1,2),.2);
near(stepCombatYaw(Math.PI-.01,-Math.PI+.01,.1,2),Math.PI+.01);
near(stepCombatYaw(.4,1,0,2),.4);
near(stepCombatYaw(.4,NaN,.1,2),.4);
console.log('ARENA HEADING RESERVE PASS',n,'target direction/round-trip scenarios plus fixed 90-degree, seam, invalid and rate cases; future strategy not enabled.');
