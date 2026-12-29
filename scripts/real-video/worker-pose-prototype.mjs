// Local-only proof of MediaPipe's classic-worker CPU compatibility.
// Example: CHROME_BIN=... POSE_WORKER_INPUT=... POSE_WORKER_REPORT=... node ...
import {rolldown} from 'rolldown';
import puppeteer from 'puppeteer-core';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createReadStream,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const input=resolve(process.env.POSE_WORKER_INPUT??''),output=process.env.POSE_WORKER_REPORT,chrome=process.env.CHROME_BIN;
if(!process.env.POSE_WORKER_INPUT||!output||!chrome)throw Error('Set POSE_WORKER_INPUT, POSE_WORKER_REPORT, CHROME_BIN');
if(execFileSync('ffprobe',['-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',input]).toString().trim())throw Error('Silent local source required');
const sourceBytes=await readFile(input);const sourceP=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','frame=best_effort_timestamp_time','-of','json',input],{maxBuffer:20e6})).frames;
const native=sourceP.map(f=>Math.round(+f.best_effort_timestamp_time*1000)),size=sourceBytes.length;
const root=await mkdtemp(join(tmpdir(),'pose-worker-prototype-'));
let server,browser;
try{
  for(const name of ['worker','page']){
    const b=await rolldown({input:'scripts/real-video/worker-pose-prototype-'+name+'.ts',platform:'browser'});
    await b.write({file:join(root,name+'.js'),format:'iife'});await b.close();
  }
  const wasmNames=new Set(['vision_wasm_internal.js','vision_wasm_internal.wasm','vision_wasm_nosimd_internal.js','vision_wasm_nosimd_internal.wasm','vision_wasm_module_internal.js','vision_wasm_module_internal.wasm']);
  server=createServer((req,res)=>{
    const u=new URL(req.url,'http://localhost').pathname;
    if(u==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>Worker pose lab</title><script defer src="/page.js"></script>');return;}
    if(u==='/clip.mp4'){
      res.setHeader('Content-Type','video/mp4');res.setHeader('Accept-Ranges','bytes');let start=0,end=size-1;
      const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');
      if(m){start=+m[1];end=m[2]?Math.min(+m[2],end):end;if(start>end){res.statusCode=416;res.end();return;}res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);}
      res.setHeader('Content-Length',end-start+1);createReadStream(input,{start,end}).pipe(res);return;
    }
    let file,type;
    if(u==='/page.js'||u==='/worker.js'){file=join(root,u.slice(1));type='text/javascript';}
    else if(u==='/models/pose_landmarker_lite.task'){file=resolve('public/models/pose_landmarker_lite.task');type='application/octet-stream';}
    else if(u.startsWith('/wasm/')&&wasmNames.has(u.slice(6))){file=resolve('node_modules/@mediapipe/tasks-vision/wasm',u.slice(6));type=u.endsWith('.wasm')?'application/wasm':'text/javascript';}
    else{res.statusCode=404;res.end();return;}
    res.setHeader('Content-Type',type);res.setHeader('Content-Length',statSync(file).size);createReadStream(file).pipe(res);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await puppeteer.launch({executablePath:chrome,headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const reps=Number(process.env.POSE_WORKER_REPEATS??1),results=[];
  const page=await browser.newPage(),consoleErrors=[];page.on('pageerror',e=>consoleErrors.push(e.message));
  for(let rep=0;rep<reps;rep++)for(const mode of rep%2?['videoframe-latest','videoframe-worker','bitmap-worker','main']:['main','bitmap-worker','videoframe-worker','videoframe-latest']){
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.waitForFunction(()=>typeof window.runWorkerPosePrototype==='function');
    try{
      const r=await page.evaluate(m=>window.runWorkerPosePrototype(m),mode);
      const matched=new Set(r.results.map(f=>native.find(t=>Math.abs(t-f.pts)<=2)).filter(t=>t!==undefined));
      results.push({rep,...r,matchedNativeFrames:matched.size,sourceFrames:native.length});
      console.log(JSON.stringify({rep,mode,accepted:r.accepted,pose:r.pose,source:native.length,Hz:r.effectiveHz,raf:r.renderIntervalMs,latency:r.responseMs,inference:r.inferenceMs,failures:r.failures,stale:r.stale}));
    }catch(error){results.push({rep,mode,error:String(error)});console.log('FAIL',mode,String(error));}
    await (await import('node:fs/promises')).writeFile(output,JSON.stringify({format:'feizhai-worker-compatibility-v1',scope:'Standalone video; not the full game or recognition accuracy',sourceSha256:createHash('sha256').update(sourceBytes).digest('hex'),sourceFrames:native.length,results,consoleErrors},null,2));
  }
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true});}
