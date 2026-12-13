import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
const path='/feizhai-fight/';
const port=5221;
const server=await preview({base:path,preview:{host:'127.0.0.1',port,strictPort:true}});
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',
 args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader',
       '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try{
 const base=`http://127.0.0.1:${port}`;
 const page=await browser.newPage(), failures=[], requests=[];
 page.on('pageerror',err=>failures.push(String(err)));
 page.on('response',r=>{const u=new URL(r.url());if(u.origin===base && /\.(task|mp3|wasm)$/.test(u.pathname))requests.push([u.pathname,r.status()]);});
 const entry=base+path+'src/games/fat-fighter/index.html';
 const enter=async()=>{await page.goto(base+path);await page.waitForFunction(target=>location.href===target,{},entry);await page.waitForSelector('#start-btn');};
 await enter();
 assert(await page.evaluate(()=>isSecureContext && !!navigator.mediaDevices?.getUserMedia));
 assert.equal(await page.$eval('.back-link',el=>el.href),base+path+'gie.html');
 await page.click('#start-btn');
 await page.waitForSelector('#game[data-phase=fight]');
 assert.equal(await page.$eval('#npc-name',el=>el.textContent),'外卖巨人');
 const good=suffix=>requests.some(([p,status])=>p.startsWith(path)&&p.endsWith(suffix)&&status===200);
 assert(good('.mp3'),'voice fetched under Pages prefix');
 for (const [mode,artifact] of [['hand','hand_landmarker.task'],['body','pose_landmarker_lite.task']]){
   await enter();
   await page.click(`button[data-mode="${mode}"]`);
   await page.waitForFunction(()=>document.querySelector('#camera-check')?.open && document.querySelector('#webcam').readyState>=2,{timeout:20000});
   const end=Date.now()+20000;
   while(!good(artifact)&&Date.now()<end)await new Promise(r=>setTimeout(r,100));
   assert(good(artifact),mode+' MediaPipe model fetched under Pages prefix');
   await page.click('#camera-check-cancel');
 }
 assert(good('.wasm'),'WASM binary fetched under Pages prefix');
 assert.deepEqual(requests.filter(([p,status])=>!p.startsWith(path)||status>=400),[]);
 assert.deepEqual(failures,[]);
 console.log('Pages smoke: root redirect, battle, voice, prefixed hand/body model and WASM, secure camera prompt.');
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r));}
