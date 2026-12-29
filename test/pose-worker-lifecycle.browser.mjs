// Actual browser callbacks and transferred-frame construction, controlled
// delayed worker replies. Not a real-camera or model-accuracy test.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
const port=5291;
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false},plugins:[{
  name:'worker-delay-fixture',enforce:'pre',transform(_src,id){
    if(id.endsWith('/PoseWorkerClient.ts'))return `
      export async function openPoseWorker(){
        const w={onmessage:null,onerror:null,onmessageerror:null,terminated:false,sent:[],
          postMessage(req,transfer){
            if(w.terminated)throw Error('dead worker dispatch');
            if(transfer.length!==1||transfer[0]!==req.frame)throw Error('not transferred');
            w.sent.push({id:req.id,at:req.at,width:req.width,height:req.height,padded:req.padded});
            req.frame.close();
          },
          reply(i){const x=w.sent[i];if(x)w.onmessage?.({data:{kind:'result',id:x.id,sample:null,ms:12}});},
          terminate(){w.terminated=true;}
        };window.testPoseWorker=w;return w;
      }`;
  }
}]});
await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN,headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+port+'/');
 const result=await page.evaluate(async()=>{
  const {openWorkerPoseCapture}=await import('/src/games/fat-fighter/WorkerPoseCapture.ts');
  const canvas=document.createElement('canvas');canvas.width=240;canvas.height=180;
  const ctx=canvas.getContext('2d'),stream=canvas.captureStream(0),track=stream.getVideoTracks()[0];
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=stream;document.body.append(canvas,video);
  let counter=0;
  const paint=()=>{ctx.fillStyle=++counter%2?'red':'blue';ctx.fillRect(0,0,240,180);track.requestFrame();};
  const timer=setInterval(paint,30);paint();await video.play();
  const wait=async(fn,label)=>{for(let i=0;i<160;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error(label);};
  const events=[];let profile='full',fallbackCount=0,fallbackStops=0,control;
  const fresh=()=>events.filter(e=>e.fresh&&!e.interrupted).length;
  try{
   control=await openWorkerPoseCapture(video,f=>events.push({...f,sample:undefined}),()=>profile,'lite','unused',
      async()=>{fallbackCount++;const stop=()=>{fallbackStops++;};return Object.assign(stop,{check:()=>{},quality:'lite',delegate:'CPU'});});
   const w=window.testPoseWorker;
   await wait(()=>w.sent.length===1,'first actual frame');
   w.reply(0);await wait(()=>fresh()===1,'initial worker callback');
   const deliveredCaptureTime=events.find(e=>e.fresh).now===w.sent[0].at;
   await wait(()=>w.sent.length===2,'second frame in flight');
   // Change profile with an actual in-flight frame. No stale callback may
   // cross the epoch; the next frame is from the newly selected profile.
   profile='upper';control.check();const beforeProfile=fresh();
   w.reply(1);await wait(()=>w.sent.length>=3,'next profile frame');
   const noProfileLeak=fresh()===beforeProfile;w.reply(2);await wait(()=>fresh()>beforeProfile,'new profile delivered');
   await wait(()=>w.sent.length>=4,'frame before hide');
   Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));
   const beforeHidden=fresh();w.reply(3);await new Promise(r=>setTimeout(r,85));const noHiddenLeak=fresh()===beforeHidden;
   Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));
   await wait(()=>w.sent.length>=5,'frame after resume');w.reply(4);await wait(()=>fresh()>beforeHidden,'resume delivers real frame');
   const beforeStale=fresh();await wait(()=>w.sent.length>=6,'frame before stale');
   await new Promise(r=>setTimeout(r,210));control.check();w.reply(5);
   await new Promise(r=>setTimeout(r,25));const noStaleLeak=fresh()===beforeStale;
   // On real error a fresh main backend is requested once.
   w.onerror?.({message:'intentional fixture error'});await wait(()=>fallbackCount===1,'main fallback');
   control();await wait(()=>fallbackStops===1,'fallback disposed');const beforeStop=events.length;w.reply(w.sent.length-1);
   return {deliveredCaptureTime,noProfileLeak,noHiddenLeak,noStaleLeak,fallbackCount,fallbackStops,
     noStopLeak:events.length===beforeStop,terminated:w.terminated,interruptions:events.filter(e=>e.interrupted).map(e=>e.interruptionReason??'boundary')};
  }finally{control?.();clearInterval(timer);track.stop();video.remove();canvas.remove();delete document.hidden;}
 });
 console.log(JSON.stringify(result));for(const key of ['deliveredCaptureTime','noProfileLeak','noHiddenLeak','noStaleLeak','noStopLeak','terminated'])assert.equal(result[key],true,key);
 assert.equal(result.fallbackCount,1);assert.equal(result.fallbackStops,1);
 assert(result.interruptions.includes('hidden')&&result.interruptions.includes('stale'));
 console.log('POSE WORKER BROWSER PASS: actual callback and VideoFrame ownership, delayed profile/hide/stale/stop, single fallback.');
}finally{await browser.close();await server.close();}
