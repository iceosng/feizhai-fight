import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import { frameSample, syntheticReplay } from '../src/games/fat-fighter/PoseReplays';
import { type BoxerModel } from '../src/games/fat-fighter/characters/BoxerModel';
import { UpperTorso } from '../src/games/fat-fighter/PoseProfile';

for (const profile of ['full','upper'] as const) {
  const p=new PlayerFighter(), upper=new UpperTorso();
  const neutral=syntheticReplay(profile).frames[0];
  let t=1000;
  function feed(kind:'neutral'|'slide'|'lean'|'side'|'return'|'leftKick'|'rightKick') {
    const s=frameSample(neutral,0)!; s.timestamp=t+=33;
    // MediaPipe unmirrored front camera: anatomical left appears on image right.
    for(const [name,j] of Object.entries(s.joints)){
      if(j.confidence<.48)continue;
      if(name!=='nose'&&!name.endsWith('_eye')&&!name.endsWith('_ear'))j.raw.x=1-j.raw.x;
      if(kind==='slide')j.raw.x+=.065;
      if((kind==='leftKick'||kind==='rightKick')&&name.startsWith(kind==='leftKick'?'left_':'right_')&&/_(knee|ankle|heel|foot)$/.test(name)){
        if(name.endsWith('_knee')){j.raw.z-=.085;j.raw.y-=.02;}
        else {j.raw.z-=.20;j.raw.y-=.08;}
      }
      if((kind==='lean'||kind==='side')&&!/_(hip|knee|ankle|heel|foot)$/.test(name)){
        if(kind==='lean')j.raw.z-=.10;
        else j.raw.x+=.075;
      }
    }
    const sample=profile==='upper'?upper.avatar(s,upper.measure(s,s.timestamp)!):s;
    p.observeBody(sample,4/3,profile==='full');p.update(.033,true);
  }
  const hold=(kind:Parameters<typeof feed>[0])=>{for(let i=0;i<35;i++)feed(kind);};
  const up=()=>new Vector3(0,1,0).applyQuaternion(p.model.quaternion);
  hold('neutral');const start=p.model.position.clone();
  hold('slide');const slide=p.model.position.clone().sub(start);
  assert(Math.abs(slide.x)<.02,profile+' lateral camera motion may not move along combat lane '+slide.toArray());
  assert(slide.z>.035,profile+' lateral camera motion must move arena depth '+slide.toArray());
  hold('neutral');
  if(profile==='full'){
    hold('lean'); const forward=up();
    assert(forward.x>.10&&Math.abs(forward.z)<.06,'forward torso must tilt toward BOSS '+forward.toArray());
    hold('neutral');hold('side'); const lateral=up();
    assert(lateral.z>.12&&Math.abs(lateral.x)<.06,'side torso must tilt across arena '+lateral.toArray());
  }
  hold('return');
  if(profile==='full'){
    const rig=(p as unknown as {rig:BoxerModel}).rig;
    const boot=(i:number)=>rig.feet[i].getWorldPosition(new Vector3());
    for(const [index,kind] of ['leftKick','rightKick'].entries()){
      hold('neutral');const a=boot(index),b=boot(1-index);
      hold(kind as 'leftKick'|'rightKick');
      const reach=boot(index).sub(a),support=boot(1-index).sub(b);
      assert(reach.x>.16,'observed '+kind+' moves toward BOSS '+reach.toArray());
      assert(Math.abs(support.x)<.06,'opposite foot must remain planted '+support.toArray());
    }
  }
  hold('return');
  assert(Math.abs(p.model.position.z)<.02,'return to original depth');
  assert(new Vector3(0,0,1).applyQuaternion(p.model.quaternion).x>.98);
  console.log(profile,'camera-local orientation passed',slide.toArray());
}
