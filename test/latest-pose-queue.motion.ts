import {LatestPoseQueue,type QueuedPose} from '../src/games/fat-fighter/LatestPoseQueue';
const check=(ok:boolean,label:string)=>{if(!ok)throw Error(label);};
class TestFrame {closed=0;transferred=false;close(){check(!this.transferred,'main cannot close transferred ownership');this.closed++;}}
for(let trial=0;trial<1000;trial++){
  let now=1000;
  const sent:QueuedPose<TestFrame,string>[]=[];const events:number[]=[];
  const queue=new LatestPoseQueue<TestFrame,string>(job=>{check(job.frame.closed===0&&!job.frame.transferred,'send actual owned frame once');job.frame.transferred=true;sent.push(job);},()=>now);
  const a=new TestFrame(),b=new TestFrame(),c=new TestFrame();
  queue.offer(a,now,'actual-a');now+=15;queue.offer(b,now,'actual-b');now+=15;queue.offer(c,now,'actual-c');
  check(sent.length===1&&b.closed===1&&c.closed===0&&queue.activeAge===30,'one active, latest replacement closes');
  queue.complete(999,job=>events.push(job.id));check(events.length===0&&sent.length===1,'unknown id cannot complete');
  queue.complete(sent[0].id,job=>events.push(job.id));check(sent.length===2&&sent[1].frame===c&&events.length===1,'latest dispatched after accepted result');
  const d=new TestFrame();now+=5;queue.offer(d,now,'stale-pending');queue.invalidate();check(d.closed===1,'boundary closes queued frame');
  const e=new TestFrame();now+=10;queue.offer(e,now,'new-epoch');
  queue.complete(sent[1].id,job=>events.push(job.id));check(events.length===1&&sent[2].frame===e,'old result ignored; new epoch frame dispatched');
  const f=new TestFrame();now+=5;queue.offer(f,now,'pending-age');now+=46;
  queue.complete(sent[2].id,job=>events.push(job.id));check(events.length===2&&sent.length===3&&f.closed===1,'expired pending observation never dispatched');
  const g=new TestFrame(),h=new TestFrame();now+=2;queue.offer(g,now,'last');queue.offer(h,now+1,'queued');queue.stop();
  check(h.closed===1,'stop closes latest');queue.complete(sent[3].id,job=>events.push(job.id));
  const z=new TestFrame();queue.offer(z,now+1,'after-stop');check(z.closed===1&&events.length===2&&sent.length===4,'late response and future frame ignored');
}
{
 let now=1000;let sent=0;
 const q=new LatestPoseQueue<TestFrame,string>(()=>{sent++;throw Error('transfer failed');},()=>now);
 const a=new TestFrame();
 try{q.offer(a,now,'fail');throw Error('no failure');}catch(e){check(String(e).includes('transfer failed'),'transfer error propagates');}
 check(a.closed===1&&q.activeAge===0&&sent===1,'failed transfer closes ownership');
 const b=new TestFrame();now+=60;q.offer(b,1000,'expired');check(b.closed===1&&sent===1,'already stale frame is never transferred');
}
console.log('POSE WORKER QUEUE PASS: 1,000 replace/epoch/stale/duplicate/close scenarios plus failed transfer.');
