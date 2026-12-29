// End-to-end exploratory check: real decoded silent pixels travel through a
// media stream into the unmodified production pose provider and game.
// Real browser wall clock and real 3D rendering; no virtual landmark fixture.
// Captured video stream is not a physical webcam. No release accuracy claims.
import {createServer} from 'vite';
import puppeteer from 'puppeteer-core';
import {createReadStream,statSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const input=process.env.PIXEL_GAME_INPUT,output=process.env.PIXEL_GAME_REPORT;
const graphics=process.env.PIXEL_GAME_GRAPHICS??'production';
if(!['production','original'].includes(graphics))throw Error('Invalid graphics comparison');
const profile=process.env.PIXEL_GAME_PROFILE??'full',port=Number(process.env.PIXEL_GAME_PORT??5286);
if(!input||!output||!['full','upper'].includes(profile))throw Error('Specify PIXEL_GAME_INPUT/REPORT, profile full/upper');
const path=resolve(input),size=statSync(path).size;
if(execFileSync('ffprobe',['-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',path]).toString().trim())throw Error('Only silent local video');
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true},plugins:[{
 name:'actual-pixel-game-qa',
 configureServer(s){s.middlewares.use((req,res,next)=>{
  if(req.url!=='/__pixel_game_clip')return next();
  res.setHeader('Content-Type','video/mp4');res.setHeader('Accept-Ranges','bytes');
  let start=0,end=size-1;const r=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');if(r){start=+r[1];end=r[2]?Math.min(+r[2],end):end;if(start>end){res.statusCode=416;return res.end();}res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);}
  res.setHeader('Content-Length',end-start+1);createReadStream(path,{start,end}).pipe(res);
 });},
 transform(src,id){
  if(graphics==='original'&&id.endsWith('/fat-fighter/Arena.ts')){
   // Isolate the old backbuffer policy while retaining CPU pose selection.
   const original=src.replace('antialias: !software','antialias: true').replace('software ? .55 : 1.75','1.75');
   if(original===src)throw Error('Original graphics control no longer matches');
   return original;
  }
  if(id.endsWith('/MediaPipePoseAdapter.ts'))return src+`
  const detect=MediaPipePoseAdapter.prototype.detect;
  MediaPipePoseAdapter.prototype.detect=function(...args){
   const start=performance.now(),sample=detect.apply(this,args);
   window.pixelAudit.frames.push({at:args[1],sourceTime:window.qaVideo?.currentTime,ms:performance.now()-start,delegate:this.opts.delegate,hasPose:!!sample,phase:document.querySelector('#game')?.dataset.phase});
   return sample;
  };`;
  if(id.endsWith('/fat-fighter/Game.ts'))return src+`
   const attack=Game.prototype.onPlayerAttack;
   Game.prototype.onPlayerAttack=function(e){window.pixelAudit.attacks.push({name:e.name,at:e.timestamp,sourceTime:window.qaVideo?.currentTime,ready:this.inputReady,phase:this.state});return attack.call(this,e);};
   const update=Game.prototype.update;
   Game.prototype.update=function(dt){const result=update.call(this,dt);
    window.pixelAudit.state={clock:this.fightClock,ready:this.inputReady,npcHp:this.combat.npcHp,playerHp:this.combat.playerHp,phase:this.state};return result;};`;
  if(id.endsWith('/fat-fighter/Combat.ts'))return src+`
   const contact=Combat.prototype.onPlayerAttack;
   Combat.prototype.onPlayerAttack=function(e,t){const before=this.npcHp,result=contact.call(this,e,t);window.pixelAudit.damage.push({name:e.name,at:e.timestamp,before,after:this.npcHp,sourceTime:window.qaVideo?.currentTime});return result;};`;
 }
}]});
await server.listen();
let browser,report;
try{
 browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN,headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--autoplay-policy=no-user-gesture-required']});
 const page=await browser.newPage();await page.setViewport({width:900,height:680});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.evaluateOnNewDocument(()=>{
  window.pixelAudit={frames:[],attacks:[],damage:[],state:null};localStorage.removeItem('fat-fighter.become-yourself.v1');
  navigator.mediaDevices.getUserMedia=async()=>{
   const v=document.createElement('video');v.muted=true;v.playsInline=true;v.loop=true;v.src='/__pixel_game_clip';v.style.cssText='position:fixed;left:-1000px;top:0;width:320px;height:240px;pointer-events:none';
   document.body.append(v);window.qaVideo=v;
   await v.play();return v.captureStream();
  };
 });
 await page.goto(`http://127.0.0.1:${port}/src/games/fat-fighter/index.html`);
 await page.click(`button[data-mode="${profile==='upper'?'upper':'body'}"]`);
 let ready=false,fight=false,error=null;
 try{
  await page.waitForFunction(()=>document.querySelector('#camera-check')?.dataset.state==='ready',{timeout:20000,polling:100});ready=true;
  await page.click('#camera-check-go');
  await page.waitForFunction(()=>document.querySelector('#game')?.dataset.phase==='fight',{timeout:12000,polling:100});fight=true;
  // Record one complete source lap plus a short lead-in. No sampling
  // or rendering overrides; collect what the real app actually receives.
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,(window.qaVideo.duration+.5)*1000)));
 }catch(e){error=String(e);}
 report=await page.evaluate(()=>({audit:window.pixelAudit,source:{duration:window.qaVideo?.duration,currentTime:window.qaVideo?.currentTime,width:window.qaVideo?.videoWidth,height:window.qaVideo?.videoHeight,videoFrames:window.qaVideo?.getVideoPlaybackQuality()?.totalVideoFrames},ui:{camera:document.querySelector('#camera-check')?.dataset.state,tracking:document.querySelector('#game')?.dataset.tracking,phase:document.querySelector('#game')?.dataset.phase}}));
 Object.assign(report,{format:'feizhai-actual-decoded-pixel-game-v1',sourceSha256:createHash('sha256').update(readFileSync(path)).digest('hex'),profile,graphics,ready,fight,error,pageErrors:errors});
 writeFileSync(output,JSON.stringify(report,null,2));console.log(JSON.stringify({ready,fight,error,source:report.source,frameCount:report.audit.frames.length,phase:report.ui,delegates:[...new Set(report.audit.frames.map(f=>f.delegate))],attacks:report.audit.attacks,damage:report.audit.damage,final:report.audit.state,pageErrors:errors},null,2));
}finally{await browser?.close();await server.close();}
