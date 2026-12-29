// Requires independently authorized local 30fps upper-body WebM fixtures.
// This is actual browser model inference, not a physical webcam test.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
const dir=process.env.PORTRAIT_FIXTURES;
if(!dir)throw new Error('Set PORTRAIT_FIXTURES to authorized fixture directory');
const names=['orthodoxpunch-1-upper.webm','orthodoxpunch-3-upper.webm','southpawblock-4-upper.webm'];
const port=5293;
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true},plugins:[{
 name:'portrait-local-fixtures',configureServer(s){s.middlewares.use(async(req,res,next)=>{
  const name=req.url?.replace('/portrait-fixture/','');if(!names.includes(name))return next();
  res.setHeader('Content-Type','video/webm');res.end(await readFile(join(dir,name)));
 });}
}]});
await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
 args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+port+'/');
 const outcome=await page.evaluate(async names=>{
  const {MediaPipePoseAdapter}=await import('/src/adapters/pose/MediaPipePoseAdapter.ts');
  const {UpperCaptureRecovery}=await import('/src/games/fat-fighter/UpperCaptureRecovery.ts');
  const {BodyPosePipeline}=await import('/src/games/fat-fighter/BodyPosePipeline.ts');
  const wait=(v,e)=>new Promise((resolve,reject)=>{v.addEventListener(e,resolve,{once:true});v.addEventListener('error',reject,{once:true});});
  const results=[];
  for(const name of names){
   const v=document.createElement('video');v.muted=true;v.preload='auto';document.body.append(v);
   const loaded=wait(v,'loadeddata');v.src='/portrait-fixture/'+name;await loaded;
   for(const mode of ['native','recovery']){
    const adapter=new MediaPipePoseAdapter({delegate:'CPU'});await adapter.init();
    const policy=new UpperCaptureRecovery(mode==='recovery');const pipe=new BodyPosePipeline('upper');
    let poses=0,ready=0,frames=0;const switches=[],attacks=[],ms=[];
    for(let i=0;i<Math.round(v.duration*30);i++){
     const t=Math.round(i*1000/30)+1000;
     const target=Math.min(v.duration-.002,i/30+.004);
     const seek=wait(v,'seeked');v.currentTime=target;await seek;
     const start=performance.now();let sample=adapter.detect(v,t,policy.padded);ms.push(performance.now()-start);frames++;
     const switched=policy.observe(t,!!sample,v.videoWidth/v.videoHeight);
     if(switched){switches.push(t-1000);sample=null;}
     if(sample){poses++;if(sample.imageAspect!==v.videoWidth/v.videoHeight)throw Error('Aspect changed');
       for(const j of Object.values(sample.joints))if(policy.padded&&j.raw.y>1&&j.confidence!==0)throw Error('Margin joint visible');}
     const frame=switched?pipe.interrupt(t):pipe.step(sample,t);
     if(frame.ready)ready++;
     for(const e of frame.events)if(e.type==='attack')attacks.push([t-1000,e.name]);
    }
    ms.sort((a,b)=>a-b);results.push({name,mode,frames,poses,ready,switches,attacks,medianMs:ms[Math.floor(ms.length/2)]});adapter.dispose();
   }
   v.remove();
  }
  return results;
 },names);
 console.log(JSON.stringify(outcome,null,2));
 assert(outcome.every(x=>x.frames>20));
 const n=outcome.filter(x=>x.mode==='native').reduce((s,x)=>s+x.poses,0);
 const r=outcome.filter(x=>x.mode==='recovery').reduce((s,x)=>s+x.poses,0);
 assert(r>n,'portrait recovery should find actual additional poses');
 assert(outcome.filter(x=>x.mode==='recovery').some(x=>x.switches.length));
 console.log('PORTRAIT RECOVERY BROWSER PASS: actual WebM pixels through browser CPU MediaPipe, native vs neutral-margin recovery.');
}finally{await browser.close();await server.close();}
