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
const execution=process.env.PIXEL_GAME_EXECUTION??'main';
const inputCrop=process.env.PIXEL_GAME_INPUT_CROP??'none';
if(!['none','left','center','right'].includes(inputCrop))throw Error('Invalid experimental pose crop');
const paintHz=Number(process.env.PIXEL_GAME_PAINT_HZ??0);
const scale=Number(process.env.PIXEL_GAME_SOFTWARE_SCALE??.55);if(!Number.isFinite(scale)||scale<.25||scale>1.0)throw Error('Invalid experimental software scale');
if(paintHz!==0&&(!Number.isFinite(paintHz)||paintHz<10||paintHz>60))throw Error('Invalid experimental paint limit');
if(!['main','worker'].includes(execution))throw Error('Invalid pose execution');
if(!['production','original'].includes(graphics))throw Error('Invalid graphics comparison');
const profile=process.env.PIXEL_GAME_PROFILE??'full',port=Number(process.env.PIXEL_GAME_PORT??5286);
if(!input||!output||!['full','upper'].includes(profile))throw Error('Specify PIXEL_GAME_INPUT/REPORT, profile full/upper');
const path=resolve(input),size=statSync(path).size;
if(execFileSync('ffprobe',['-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',path]).toString().trim())throw Error('Only silent local video');
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false},plugins:[{
 name:'actual-pixel-game-qa',
 configureServer(s){s.middlewares.use((req,res,next)=>{
  if(req.url!=='/__pixel_game_clip')return next();
  res.setHeader('Content-Type','video/mp4');res.setHeader('Accept-Ranges','bytes');
  let start=0,end=size-1;const r=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');if(r){start=+r[1];end=r[2]?Math.min(+r[2],end):end;if(start>end){res.statusCode=416;return res.end();}res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);}
  res.setHeader('Content-Length',end-start+1);createReadStream(path,{start,end}).pipe(res);
 });},
 transform(src,id){
  if(id.endsWith('/fat-fighter/Arena.ts')){
   if(graphics==='production'&&scale!==.55){const scaled=src.replace('software ? .55 : 1.75','software ? '+scale+' : 1.75');if(scaled===src)throw Error('Software scale hook not found');src=scaled;}
   if(graphics==='original'){
     // Isolate the old backbuffer policy while retaining CPU pose selection.
     const original=src.replace('antialias: !software','antialias: true').replace('software ? .55 : 1.75','1.75');
     if(original===src)throw Error('Original graphics control no longer matches');
     src=original;
   }
   return src+`
    const init=Arena.prototype.init;Arena.prototype.init=function(...args){const result=init.apply(this,args);const renderer=this.renderer,draw=renderer.render;renderer.render=function(...drawArgs){const audit=window.pixelAudit,at=performance.now(),observation=audit.lastAppliedFrame;
       audit.paints.push({at,phase:document.querySelector('#game')?.dataset.phase,observationId:observation?.id??null});
       if(observation&&observation.firstPaint===null){observation.firstPaint=at;observation.observationToFirstPaintMs=at-observation.at;}
       for(const event of audit.attacks)if(event.firstPaint===null&&event.appliedAt<=at){event.firstPaint=at;event.applicationToFirstPaintMs=at-event.appliedAt;event.observationToFirstPaintMs=event.observationAt===null?null:at-event.observationAt;}
       return draw.apply(this,drawArgs);};return result;};
    const paint=Arena.prototype.render;
    const paintHz=${paintHz};let lastPaint=-Infinity,paintDt=0;
    Arena.prototype.render=function(dt,...args){
      const at=performance.now();paintDt+=dt;
      if(paintHz&&at-lastPaint<1000/paintHz-1)return;
      lastPaint=at;const elapsed=paintDt;paintDt=0;
      return paint.call(this,elapsed,...args);
    };`;
  }
  if(id.endsWith('/fat-fighter/PoseCapture.ts'))return src.replace(/\bopenPoseCapture\s*\(/g,'originalOpenPoseCapture(').replace('export async function originalOpenPoseCapture(', 'async function originalOpenPoseCapture(')+`
   export async function openPoseCapture(video,observe,profile,options={}){
      const audited=observe.__poseAudit?observe:Object.assign(frame=>{
        const audit=window.pixelAudit;
        if(frame.interrupted){audit.generation++;audit.lastAppliedFrame=null;audit.interruptions.push({at:frame.now,reason:frame.interruptionReason??'boundary',execution:frame.execution??'main',generation:audit.generation});}
        const observation=frame.fresh&&!frame.interrupted?{id:++audit.observationId,generation:audit.generation,at:frame.now,received:frame.deliveryAt??performance.now(),
          sourceTime:window.qaVideo?.currentTime,observedSource:frame.sample?.observationTime??null,ms:frame.ms,execution:frame.execution??'main',paintHz:frame.paintHz??0,hasPose:!!frame.sample,fullCropWaiting:frame.fullCropWaiting===true,phase:document.querySelector('#game')?.dataset.phase,appliedAt:null,firstPaint:null}:null;
        if(observation)audit.frames.push(observation);
        audit.activeObservation=observation;
        try{observe(frame);}finally{if(observation){observation.appliedAt=performance.now();observation.observationToApplyMs=observation.appliedAt-observation.at;audit.lastAppliedFrame=observation;}audit.activeObservation=null;}
      },{__poseAudit:true});
      const inner=await originalOpenPoseCapture(video,audited,profile,{...options,execution:options.execution??'${execution}'});
      window.pixelAudit.captureBackend={execution:inner.execution??'main',delegate:inner.delegate,inputCrop:inner.inputCrop??null};
      return inner;
   }`;
  if(id.endsWith('/fat-fighter/Game.ts'))return src+`
   const attack=Game.prototype.onPlayerAttack;
   Game.prototype.onPlayerAttack=function(e){const audit=window.pixelAudit;
     const matched=audit.activeObservation&&Math.abs(audit.activeObservation.at-e.timestamp)<.01?audit.activeObservation:audit.frames.findLast(f=>f.generation===audit.generation&&Math.abs(f.at-e.timestamp)<.01);
     const at=performance.now();const row={name:e.name,at:e.timestamp,sourceTime:window.qaVideo?.currentTime,observedSource:matched?.observedSource??null,observationId:matched?.id??null,observationAt:matched?.at??null,generation:audit.generation,ready:this.inputReady,phase:this.state,appliedAt:at,firstPaint:null,observationToApplicationMs:matched?at-matched.at:null};
     audit.attacks.push(row);return attack.call(this,e);};
   const update=Game.prototype.update;
   Game.prototype.update=function(dt){window.pixelAudit.render.push({at:performance.now(),phase:this.state});const result=update.call(this,dt);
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
  window.pixelAudit={frames:[],attacks:[],damage:[],state:null,render:[],paints:[],interruptions:[],captureBackend:null,generation:0,observationId:0,activeObservation:null,lastAppliedFrame:null,lap:null};localStorage.removeItem('fat-fighter.become-yourself.v1');
  navigator.mediaDevices.getUserMedia=async()=>{
   const v=document.createElement('video');v.muted=true;v.playsInline=true;v.loop=true;v.src='/__pixel_game_clip';v.style.cssText='position:fixed;left:-1000px;top:0;width:320px;height:240px;pointer-events:none';
   document.body.append(v);window.qaVideo=v;
   await v.play();return v.captureStream();
  };
 });
 await page.goto(`http://127.0.0.1:${port}/src/games/fat-fighter/index.html${inputCrop==='none'?'':'?poseCrop='+inputCrop}`);
 await page.click(`button[data-mode="${profile==='upper'?'upper':'body'}"]`);
 let ready=false,fight=false,error=null,goAttempts=0;
 try{
  await page.waitForFunction(()=>document.querySelector('#camera-check')?.dataset.state==='ready',{timeout:20000,polling:100});ready=true;
  // The actual camera can briefly lose readiness between click and event
  // dispatch; retry only while the same visible preflight remains ready.
  for(let i=0;i<4&&!fight;i++){
   await page.waitForFunction(()=>document.querySelector('#camera-check')?.dataset.state==='ready'||document.querySelector('#game')?.dataset.phase==='fight',{timeout:10000,polling:100});
   if(await page.evaluate(()=>document.querySelector('#game')?.dataset.phase==='fight')){fight=true;break;}
   await page.click('#camera-check-go');goAttempts++;
   try{await page.waitForFunction(()=>document.querySelector('#game')?.dataset.phase==='fight',{timeout:3000,polling:100});fight=true;}catch(e){if(i===3)throw e;}
  }
  // Record one complete source lap plus a short lead-in. No sampling
  // or rendering overrides; collect what the real app actually receives.
  // Keep one controlled source lap after entering fight. Seeking resets the
  // real source timeline; record only observations in the marked monotonic
  // window, do not subtract media seconds from performance.now().
  await page.evaluate(async()=>{const v=window.qaVideo,a=window.pixelAudit;v.loop=false;v.pause();v.currentTime=0;
   if(v.seeking)await new Promise(resolve=>v.addEventListener('seeked',resolve,{once:true}));
   a.generation++;a.lastAppliedFrame=null;a.lap={start:performance.now(),end:null,videoStart:v.currentTime};await v.play();
   await Promise.race([new Promise(resolve=>v.addEventListener('ended',resolve,{once:true})),new Promise(resolve=>setTimeout(resolve,(v.duration+2)*1000))]);
   a.lap.end=performance.now();a.lap.videoEnd=v.currentTime;await new Promise(resolve=>setTimeout(resolve,200));});
 }catch(e){error=String(e);}
 report=await page.evaluate(()=>({audit:window.pixelAudit,source:{duration:window.qaVideo?.duration,currentTime:window.qaVideo?.currentTime,width:window.qaVideo?.videoWidth,height:window.qaVideo?.videoHeight,videoFrames:window.qaVideo?.getVideoPlaybackQuality()?.totalVideoFrames},ui:{camera:document.querySelector('#camera-check')?.dataset.state,cameraHint:document.querySelector('#camera-check-status')?.textContent,legsHint:document.querySelector('#camera-check-legs')?.textContent,tracking:document.querySelector('#game')?.dataset.tracking,phase:document.querySelector('#game')?.dataset.phase}}));
 Object.assign(report,{format:'feizhai-actual-decoded-pixel-game-age-v1',sourceSha256:createHash('sha256').update(readFileSync(path)).digest('hex'),profile,graphics,execution,inputCrop,paintHz,scale,ready,goAttempts,fight,error,pageErrors:errors});
 writeFileSync(output,JSON.stringify(report,null,2));console.log(JSON.stringify({ready,fight,error,source:report.source,frameCount:report.audit.frames.length,phase:report.ui,captureBackend:report.audit.captureBackend,executions:[...new Set(report.audit.frames.map(f=>f.execution))],attacks:report.audit.attacks,damage:report.audit.damage,final:report.audit.state,pageErrors:errors},null,2));
}finally{await browser?.close();await server.close();}
