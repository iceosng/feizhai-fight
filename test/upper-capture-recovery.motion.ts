import assert from 'node:assert/strict';
import {UpperCaptureRecovery} from '../src/games/fat-fighter/UpperCaptureRecovery';
import {poseMarginHeight,remapPoseMargin} from '../src/adapters/pose/PoseInputMargin';
for(let i=0;i<100;i++){
  const dt=16+i%51,aspect=.65+(i%40)/100;
  const r=new UpperCaptureRecovery(true);
  let t=1000, switched=0;
  for(;t<1600;t+=dt)if(r.observe(t,false,aspect))switched++;
  assert.equal(switched,1);assert(r.padded);
  for(let k=0;k<60;k++){t+=dt;assert(!r.observe(t,true,aspect));}
  assert(r.padded,'healthy tracking cannot change coordinate systems');
  const before=t;
  for(;t<before+1500;t+=dt)if(r.observe(t,false,aspect))switched++;
  assert.equal(switched,2);assert(!r.padded);
  // A visibility interruption does not accumulate a long fake absence.
  r.interrupt();assert(!r.observe(t+10000,false,aspect));
  const full=new UpperCaptureRecovery(false),wide=new UpperCaptureRecovery(true);
  for(let k=0;k<120;k++){
    assert(!full.observe(k*dt,false,aspect));assert(!wide.observe(k*dt,false,16/9));
  }
  const rotation=new UpperCaptureRecovery(true);rotation.observe(0,false,aspect);
  assert(rotation.observe(240,false,aspect));assert(rotation.beforeFrame(16/9));assert(!rotation.padded);
  const h=300+i,w=320+i,pad=poseMarginHeight(h),scale=pad/h;
  const p=remapPoseMargin({x:.5,y:.4/scale,z:-.21},.94,scale);
  assert(Math.abs(p.raw.y-.4)<1e-9);assert.equal(p.raw.x,.5);assert.equal(p.raw.z,-.21);assert.equal(p.confidence,.94);
  assert.equal(remapPoseMargin({x:.5,y:1.02/scale,z:0},1,scale).confidence,0);
  assert.equal(remapPoseMargin({x:.5,y:1.02,z:0},1,1).confidence,1,'native mode unchanged');
  assert(pad>=h*1.65&&pad%2===0&&w>0);
}
console.log('PORTRAIT RECOVERY: 100 seeded cases; upper portrait loss-only switch, full/wide unchanged, native return and rotation, coordinate remap and off-image confidence.');
