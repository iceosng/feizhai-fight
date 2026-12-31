// Usage: CHROME_BIN=/path/to/chrome HAND_PROBE_INPUT=/path/to/video-folder
// HAND_PROBE_REPORT=/path/to/report.json node scripts/real-video/browser-pose-bench.mjs
// Only local, authorized video clips, with no audio; serve on loopback only.
import {createServer} from 'vite';
import puppeteer from 'puppeteer-core';
import {createReadStream,readFileSync,readdirSync,statSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,extname,basename,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
if(!process.env.HAND_PROBE_INPUT)throw new Error('HAND_PROBE_INPUT must be a local authorized silent video directory');
const root=resolve(process.env.HAND_PROBE_INPUT);
const report=resolve(process.env.HAND_PROBE_REPORT??'pose-pixel-bench.json');
const filter=process.env.HAND_PROBE_FILTER;
const files=readdirSync(root).filter(n=>['.mp4','.webm'].includes(extname(n))&&(!filter||n.includes(filter))).sort().map(n=>{
 const path=resolve(root,n);
 const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','frame=best_effort_timestamp_time','-of','json',path],{maxBuffer:20e6})).frames;
 const t=meta.map(f=>Math.round(Number(f.best_effort_timestamp_time)*1000));
 if(t.some((x,i)=>!Number.isFinite(x)||i>0&&x<=t[i-1]))throw new Error('Nonmonotonic source PTS '+n);
 const audio=execFileSync('ffprobe',['-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',path]).toString().trim();
 if(audio)throw new Error('Expected silent video-only clip: '+n);
 return {name:n,path,pts:t.map(x=>x-t[0]),mediaPts:t,ptsOriginMs:t[0],sha256:createHash('sha256').update(readFileSync(path)).digest('hex'),size:statSync(path).size};
});
if(!files.length)throw new Error('No local authorized silent videos');
const poseRows=new Map();
for(const file of (process.env.HAND_PROBE_POSE_REPORTS??'').split(',').filter(Boolean)){
 for(const r of JSON.parse(readFileSync(file,'utf8')).results){
  if(r.error||r.interruptions?.length||r.unmatchedDelivered||r.records?.length!==r.deliveredFrames)continue;
  const key=r.file+'|'+r.sourceSha256;if(poseRows.has(key))throw new Error('Ambiguous pose input '+key);
  poseRows.set(key,r.records.map(x=>({pts:x.pts,joints:x.joints,handIndex:x.handIndex})));
 }
}
const port=Number(process.env.HAND_PROBE_PORT??5210);
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false},plugins:[{name:'local-pose-bench',configureServer(s){
 s.middlewares.use((req,res,next)=>{
  if(req.url==='/__pose_bench'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>Local pose pixel benchmark</title><script type="module" src="/scripts/real-video/browser-hand-probe.ts"></script>');return;}
  const match=/^\/__pose_bench_clip\/(\d+)$/.exec(req.url??'');if(!match)return next();
  const f=files[Number(match[1])];if(!f){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',extname(f.name)==='.webm'?'video/webm':'video/mp4');res.setHeader('Accept-Ranges','bytes');
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');
  let start=0,end=f.size-1;
  if(range){start=Number(range[1]);end=range[2]?Math.min(end,Number(range[2])):end;if(start>end){res.statusCode=416;return res.end();}res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${f.size}`);}
  res.setHeader('Content-Length',end-start+1);
  createReadStream(f.path,{start,end}).pipe(res);
 });
}}]});
await server.listen();
let browser;
const results=[];
try{
 browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle']});
 const page=await browser.newPage();page.setDefaultTimeout(25000);
 const logs=[];page.on('console',m=>{if(m.type()==='error'||m.type()==='warn')logs.push(m.text().slice(0,500));});
 page.on('pageerror',e=>logs.push(String(e).slice(0,500)));
 await page.goto(`http://127.0.0.1:${port}/__pose_bench`);
 await page.waitForFunction(()=>typeof window.runHandPixelProbe==='function');
 const environment=await page.evaluate(()=>{
  const gl=document.createElement('canvas').getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');
  return {userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency,
   webglRenderer:ext&&gl?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,mp4:document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'),webm:document.createElement('video').canPlayType('video/webm; codecs="vp9"')};
 });
 const modelHash=createHash('sha256').update(readFileSync(resolve('public/models/hand_landmarker.task'))).digest('hex');
 function save(){mkdirSync(dirname(report),{recursive:true});writeFileSync(report,JSON.stringify({environment,modelHash,diagnostic:'Independent actual hand landmark detections, no gameplay and no inferred identity; pose association requires matching source PTS and observed coordinates',files:files.map(({name,pts,mediaPts,ptsOriginMs,sha256,size})=>({name,pts,mediaPts,ptsOriginMs,sha256,size})),results},null,2));}
 for(let index=0;index<files.length;index++){
  const f=files[index];logs.length=0;
  try{
   const rows=poseRows.get(f.name+'|'+f.sha256);if(process.env.HAND_PROBE_POSE_REPORTS&&!rows)throw new Error('No exact valid pose source for '+f.name);
   const r=await page.evaluate(o=>window.runHandPixelProbe(o),{url:`/__pose_bench_clip/${index}`,expectedPts:f.mediaPts,poseRows:rows});
   results.push({file:f.name,sourceSha256:f.sha256,...r,warnings:[...logs]});
   console.log(f.name,r.deliveredFrames,r.matchedNativeFrames,r.records.filter(x=>x.hands.length>0).length,'hand detection frames');
  }catch(e){results.push({file:f.name,sourceSha256:f.sha256,error:String(e),warnings:[...logs]});console.log('FAIL',f.name,String(e));await page.goto(`http://127.0.0.1:${port}/__pose_bench`);await page.waitForFunction(()=>typeof window.runHandPixelProbe==='function');}
  save();
 }
}finally{await browser?.close();await server.close();}
