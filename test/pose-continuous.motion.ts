import assert from 'node:assert/strict';
import { BodyPosePipeline } from '../src/games/fat-fighter/BodyPosePipeline';
import { frameSample,syntheticReplay } from '../src/games/fat-fighter/PoseReplays';
let seed=Number(process.env.CAMERA_STREAK_SEED??1006717);
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
for(const profile of ['upper','full'] as const){
  const pipeline=new BodyPosePipeline(profile),clip=syntheticReplay(profile);
  const expected=['punch_left','punch_right','block',...(profile==='full'?['kick_left','kick_right']:[])];
  const rounds=profile==='full'?204:340;
  let epoch=1000,previous=1000,count=0;
  for(let n=0;n<rounds;n++){
    const got:string[]=[];
    const dx=(random()-.5)*.045,dy=(random()-.5)*.027,zoom=.9+random()*.14,cadence=.82+random()*.30;
    // Periodically simulate unplugging/reconnecting; other cycles continue the
    // same live pipeline, without a reload or reset between batches of moves.
    if(n%13===12){epoch+=520;pipeline.step(null,epoch-2);}
    for(const [index,f] of clip.frames.entries()){
      const at=epoch+f.t*cadence;
      const s=frameSample(f,index);
      if(s){
        s.timestamp=at;
        for(const j of Object.values(s.joints)){
          if(!j.confidence)continue;
          j.raw={x:.5+(j.raw.x-.5)*zoom+dx+(random()-.5)*.003,
            y:.45+(j.raw.y-.45)*zoom+dy+(random()-.5)*.003,z:j.raw.z*zoom+(random()-.5)*.004};
        }
      }
      const out=pipeline.step(s,at);
      got.push(...out.events.map(e=>e.name));
      if(profile==='upper')assert.equal(out.walk,0);
      previous=at;
    }
    epoch=previous+36;
    assert.deepEqual(got,expected,`continuous ${profile} clip ${n}`);
    count+=got.length;
  }
  console.log(`CONTINUOUS ${profile}: ${count} events across ${rounds} consecutive clips at ${(previous/60000).toFixed(1)} min simulated time`);
}
