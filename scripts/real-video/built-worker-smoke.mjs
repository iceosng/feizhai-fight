// Smoke the actual production bundle at a GitHub Pages-style subpath.
import {createServer} from 'node:http';
import {createReadStream,statSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import puppeteer from 'puppeteer-core';
const root=resolve(process.env.POSE_BUILT_DIR??''),clip=resolve(process.env.POSE_BUILT_VIDEO??''),out=process.env.POSE_BUILT_REPORT,chrome=process.env.CHROME_BIN;
if(!process.env.POSE_BUILT_DIR||!process.env.POSE_BUILT_VIDEO||!out||!chrome)throw Error('Set POSE_BUILT_DIR/VIDEO/REPORT/CHROME_BIN');
const prefix='/feizhai-fight/',size=statSync(clip).size;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.task':'application/octet-stream','.mp4':'video/mp4','.png':'image/png','.jpg':'image/jpeg','.glb':'model/gltf-binary','.json':'application/json','.ogg':'audio/ogg','.wav':'audio/wav'};
const server=createServer((req,res)=>{
 const u=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(u==='/__clip.mp4'){
  res.setHeader('Content-Type','video/mp4');res.setHeader('Accept-Ranges','bytes');let start=0,end=size-1;
  const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');if(m){start=+m[1];end=m[2]?Math.min(+m[2],end):end;if(start>end){res.statusCode=416;res.end();return;}res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);}
  res.setHeader('Content-Length',end-start+1);createReadStream(clip,{start,end}).pipe(res);return;
 }
 if(!u.startsWith(prefix)){res.statusCode=404;res.end();return;}
 const file=resolve(root,u.slice(prefix.length));if(!file.startsWith(root+sep)){res.statusCode=404;res.end();return;}
 try{
  const st=statSync(file);if(!st.isFile())throw Error('not file');
  res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');res.setHeader('Content-Length',st.size);createReadStream(file).pipe(res);
 }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await puppeteer.launch({executablePath:chrome,headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--autoplay-policy=no-user-gesture-required']});
 const page=await browser.newPage();await page.setViewport({width:900,height:680});
 const workers=[],errors=[],warnings=[],failedRequests=[];page.on('workercreated',w=>workers.push(w.url()));page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='warn')warnings.push(m.text().slice(0,300));});page.on('response',r=>{if(r.status()>=400)failedRequests.push({url:r.url(),status:r.status()});});
 await page.evaluateOnNewDocument(()=>{
  navigator.mediaDevices.getUserMedia=async()=>{
   const v=document.createElement('video');v.muted=true;v.playsInline=true;v.loop=true;v.src='/__clip.mp4';v.style.cssText='position:fixed;left:-1000px;top:0;width:320px;height:240px;pointer-events:none';document.body.append(v);await v.play();return v.captureStream();
  };
 });
 await page.goto('http://127.0.0.1:'+server.address().port+prefix+'src/games/fat-fighter/index.html?poseWorker=1');
 let ready=false,fight=false,error=null;
 try{
  await page.click('button[data-mode="body"]');
  for(let i=0;i<4&&!fight;i++){
   await page.waitForFunction(()=>document.querySelector('#camera-check')?.dataset.state==='ready'||document.querySelector('#game')?.dataset.phase==='fight',{timeout:20000,polling:100});
   ready=true;
   if(await page.evaluate(()=>document.querySelector('#game')?.dataset.phase==='fight')){fight=true;break;}
   await page.click('#camera-check-go');
   try{await page.waitForFunction(()=>document.querySelector('#game')?.dataset.phase==='fight',{timeout:2500,polling:100});fight=true;}catch(e){if(i===3)throw e;}
  }
  if(fight)await new Promise(r=>setTimeout(r,4500));
 }catch(e){error=String(e);}
 const ui=await page.evaluate(()=>({camera:document.querySelector('#camera-check')?.dataset.state,tracking:document.querySelector('#game')?.dataset.tracking,phase:document.querySelector('#game')?.dataset.phase}));
 const result={format:'built-worker-subpath-real-video-smoke',ready,fight,error,ui,workers,errors,warnings,failedRequests};
 await writeFile(out,JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 if(!ready||!fight||errors.length||!workers.some(x=>x.includes('PoseWorkerEntry')))throw Error('Built worker did not reach real camera combat');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
