// Actual same decoded pixels in main and module-worker CPU MediaPipe.
// Seeked subsample is backend parity evidence, not native real-time accuracy.
import {createServer} from 'vite';
import puppeteer from 'puppeteer-core';
import {createReadStream,statSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const source=resolve(process.env.POSE_PARITY_INPUT??''),out=process.env.POSE_PARITY_REPORT,chrome=process.env.CHROME_BIN;
if(!process.env.POSE_PARITY_INPUT||!out||!chrome)throw Error('Set POSE_PARITY_INPUT/REPORT and CHROME_BIN');
if(execFileSync('ffprobe',['-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',source]).toString().trim())throw Error('Only silent local video');
const pts=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','frame=best_effort_timestamp_time','-of','json',source])).frames.map(x=>Math.round(+x.best_effort_timestamp_time*1000));
const selected=pts.filter((_,i)=>i%5===0),size=statSync(source).size;
const server=await createServer({server:{host:'127.0.0.1',port:5294,strictPort:true,hmr:false},plugins:[{name:'pose-parity-local-video',configureServer(s){s.middlewares.use((req,res,next)=>{
 if(req.url==='/__pose_parity_page'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset=utf-8><title>Worker parity</title>');return;}
 if(req.url!=='/__pose_parity.mp4')return next();res.setHeader('Content-Type','video/mp4');res.setHeader('Accept-Ranges','bytes');let start=0,end=size-1;
 const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');if(m){start=+m[1];end=m[2]?Math.min(+m[2],end):end;if(start>end){res.statusCode=416;res.end();return;}res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);}
 res.setHeader('Content-Length',end-start+1);createReadStream(source,{start,end}).pipe(res);
});}}]});await server.listen();
let browser;
try {
 browser=await puppeteer.launch({executablePath:chrome,headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 const page=await browser.newPage();await page.goto('http://127.0.0.1:5294/__pose_parity_page');
 const result=await page.evaluate(async(times)=>{
  const {MediaPipePoseAdapter}=await import('/src/adapters/pose/MediaPipePoseAdapter.ts');
  const {openPoseWorker}=await import('/src/adapters/pose/PoseWorkerClient.ts');
  const {BodyPosePipeline}=await import('/src/games/fat-fighter/BodyPosePipeline.ts');
  const adapter=new MediaPipePoseAdapter({delegate:'CPU',modelPath:'/models/pose_landmarker_lite.task'});
  await adapter.init();const worker=await openPoseWorker('/models/pose_landmarker_lite.task');
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';video.src='/__pose_parity.mp4';document.body.append(video);
  await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject;});
  const pipes={main:{full:new BodyPosePipeline('full'),upper:new BodyPosePipeline('upper')},worker:{full:new BodyPosePipeline('full'),upper:new BodyPosePipeline('upper')}};
  const records=[],deltas=[],worldDeltas=[];
  let id=0;
  try{
   for(const t of times){
    if(Math.abs(video.currentTime-t/1000)>.0005){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('seek timeout')),3000);video.onseeked=()=>{clearTimeout(timer);resolve();};video.currentTime=t/1000;});}
    // Both run on the same paused decoded image. No extra generated pose.
    const frame=new VideoFrame(video,{timestamp:t*1000});
    const at=t+1000,width=video.videoWidth,height=video.videoHeight;
    const a=adapter.detect(video,at,false);
    const b=await new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>reject(Error('worker frame timeout')),4000);
     worker.onmessage=e=>{clearTimeout(timer);e.data.kind==='result'?resolve(e.data.sample):reject(Error(e.data.message));};
     worker.postMessage({kind:'frame',id:++id,frame,at,width,height,padded:false},[frame]);
    });
    const rec={t,actualMediaTime:video.currentTime,main:!!a,worker:!!b,events:{}};
    for(const [key,pose] of [['main',a],['worker',b]])for(const prof of ['full','upper'])rec.events[key+'_'+prof]=pipes[key][prof].step(pose,at).events.map(x=>x.name);
    const compare=(one,two,target)=>{
      if(!one||!two)return null;
      let max=0;for(const n of Object.keys(one)){
       const p=one[n],q=two[n];if(!q)throw Error('mapped joint mismatch');
       const d=Math.hypot(p.raw.x-q.raw.x,p.raw.y-q.raw.y,p.raw.z-q.raw.z);
       if(!Number.isFinite(d))throw Error('nonfinite mapped joint');
       target.push(d);max=Math.max(max,d);
      }return max;
    };
    if(a&&b){rec.maxImage=compare(a.joints,b.joints,deltas);rec.maxWorld=compare(a.worldJoints,b.worldJoints,worldDeltas);}
    records.push(rec);
   }
  }finally{adapter.dispose();worker.terminate();video.remove();}
  const stats=x=>{x.sort((a,b)=>a-b);return {n:x.length,p50:x[Math.floor((x.length-1)*.5)]??null,p95:x[Math.floor((x.length-1)*.95)]??null,max:x.at(-1)??null};};
  return {records,imageDelta:stats(deltas),worldDelta:stats(worldDeltas),poseMismatch:records.filter(r=>r.main!==r.worker).length,eventsMismatch:records.filter(r=>['full','upper'].some(p=>JSON.stringify(r.events['main_'+p])!==JSON.stringify(r.events['worker_'+p]))).length};
 },selected);
 writeFileSync(out,JSON.stringify({format:'worker-real-pixel-backend-parity-v1',sourceSha256:createHash('sha256').update(readFileSync(source)).digest('hex'),nativeFrames:pts.length,selectedFrames:selected.length,...result},null,2));
 console.log(JSON.stringify({native:pts.length,selected:selected.length,imageDelta:result.imageDelta,worldDelta:result.worldDelta,poseMismatch:result.poseMismatch,eventsMismatch:result.eventsMismatch},null,2));
}finally{await browser?.close();await server.close();}
