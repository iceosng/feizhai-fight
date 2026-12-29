import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
const port=5273;
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true}});
await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+port+'/');
  const outcome=await page.evaluate(async()=>{
    const {runPoseFramePump}=await import('/src/games/fat-fighter/PoseFramePump.ts');
    const canvas=document.createElement('canvas');canvas.width=100;canvas.height=100;
    const ctx=canvas.getContext('2d');
    const stream=canvas.captureStream(0),track=stream.getVideoTracks()[0];
    const video=document.createElement('video');video.muted=true;video.playsInline=true;
    video.width=100;video.height=100;video.srcObject=stream;document.body.append(video,canvas);
    const paint=(i)=>{ctx.fillStyle=i%2?'red':'green';ctx.fillRect(0,0,100,100);track.requestFrame();};
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const playing=video.play();paint(0);await playing;
    let actual=0,watchdog=0,staleBefore=0,afterStop=0;
    const stop=runPoseFramePump(video,(_time,fresh)=>{if(fresh)actual++;else watchdog++;});
    for(let i=0;i<12;i++){paint(i);await sleep(70);}
    const healthy=actual,healthyWatchdog=watchdog;
    await sleep(450);staleBefore=watchdog-healthyWatchdog;
    const frozen=actual;paint(12);await sleep(100);
    const recovered=actual>frozen;
    stop();afterStop=actual+watchdog;paint(13);await sleep(230);
    track.stop();video.remove();canvas.remove();
    return {healthy,healthyWatchdog,staleBefore,recovered,frozen,actual,afterStop,sum:actual+watchdog};
  });
  console.log(outcome);
  assert(outcome.healthy>=8&&outcome.healthy<=14,'real presented pipeline should only process requested canvas frames');
  assert(outcome.staleBefore>=1,'frozen stream triggers stale watchdog');
  assert(outcome.recovered,'new presentation recovered');
  assert.equal(outcome.afterStop,outcome.sum,'stopped loop emits nothing');
  console.log('POSE FRAME PUMP BROWSER PASS: actual Chrome synthetic video frame callbacks + frozen/recovery/stop');
}finally{await browser.close();await server.close();}
