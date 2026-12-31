// Usage: CHROME_BIN=/path/to/chrome POSE_BENCH_INPUT=/path/to/video-folder
// POSE_BENCH_REPORT=/path/to/report.json node scripts/real-video/browser-pose-bench.mjs
// Only local, authorized video clips, with no audio; serve on loopback only.
import {createServer} from 'vite';
import puppeteer from 'puppeteer-core';
import {createReadStream,readFileSync,readdirSync,statSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,extname,basename,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
if(!process.env.POSE_BENCH_INPUT)throw new Error('POSE_BENCH_INPUT must be a local authorized silent video directory');
const root=resolve(process.env.POSE_BENCH_INPUT);
const report=resolve(process.env.POSE_BENCH_REPORT??'pose-pixel-bench.json');
const filter=process.env.POSE_BENCH_FILTER;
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
const modelHashes=Object.fromEntries(['lite','full'].map(q=>[q,createHash('sha256').update(readFileSync(resolve('public/models/pose_landmarker_'+q+'.task'))).digest('hex')]));
const port=Number(process.env.POSE_BENCH_PORT??5210);
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false},plugins:[{name:'local-pose-bench',configureServer(s){
 s.middlewares.use((req,res,next)=>{
  if(req.url==='/__pose_bench'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>Local pose pixel benchmark</title><script type="module" src="/scripts/real-video/browser-pose-bench.ts"></script>');return;}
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
 await page.waitForFunction(()=>typeof window.runPosePixelBenchmark==='function');
 const environment=await page.evaluate(()=>{
  const gl=document.createElement('canvas').getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');
  return {userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency,
   webglRenderer:ext&&gl?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,mp4:document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'),webm:document.createElement('video').canPlayType('video/webm; codecs="vp9"')};
 });
 const profiles=(process.env.POSE_BENCH_PROFILES??'full').split(',');
 const delegates=(process.env.POSE_BENCH_DELEGATES??'CPU,GPU').split(',');
 const qualities=(process.env.POSE_BENCH_QUALITIES??'lite,full').split(',');
 const repeats=Number(process.env.POSE_BENCH_REPEATS??1),warmupMs=Number(process.env.POSE_BENCH_WARMUP_MS??0);
 if(!profiles.every(p=>['full','upper'].includes(p))||!delegates.every(d=>['CPU','GPU','auto'].includes(d))||!qualities.every(q=>['lite','full'].includes(q))||!Number.isInteger(repeats)||repeats<1||!Number.isFinite(warmupMs)||warmupMs<0)throw new Error('Invalid benchmark options');
 function save(){mkdirSync(dirname(report),{recursive:true});writeFileSync(report,JSON.stringify({environment,modelHashes,sourcePtsSemantics:'files.pts normalized; files.mediaPts and returned records.pts on the actual media-track clock',files:files.map(({name,pts,mediaPts,ptsOriginMs,sha256,size})=>({name,pts,mediaPts,ptsOriginMs,sha256,size})),results},null,2));}
 console.log('BROWSER',JSON.stringify(environment));
 for(let rep=0;rep<repeats;rep++)for(let index=0;index<files.length;index++)for(const profile of profiles)for(const delegate of delegates)for(const quality of (rep%2?[...qualities].reverse():qualities)){
  const f=files[index],opts={url:`/__pose_bench_clip/${index}`,quality,delegate,profile,expectedPts:f.mediaPts,warmupMs,primaryTarget:process.env.POSE_BENCH_PRIMARY_TARGET==='1',inputCrop:process.env.POSE_BENCH_INPUT_CROP};logs.length=0;
  try{
   const r=await page.evaluate(o=>window.runPosePixelBenchmark(o),opts);
   const {records,...summary}=r;
   results.push({file:f.name,sourceSha256:f.sha256,rep,...r,warnings:[...logs]});
   console.log(f.name,rep,profile,quality,delegate,JSON.stringify({actual:r.actualDelegate,delivered:r.deliveredFrames,expected:r.sourceFrames,ready:r.ready,Hz:r.effectiveHz,p50:r.inferenceMs.p50,p95:r.inferenceMs.p95,events:records.flatMap(x=>x.events.map(e=>[x.pts,e.name]))}));
  }catch(e){results.push({file:f.name,sourceSha256:f.sha256,rep,profile,delegate,quality,error:String(e),warnings:[...logs]});console.log('FAIL',f.name,profile,quality,delegate,String(e));await page.goto(`http://127.0.0.1:${port}/__pose_bench`);await page.waitForFunction(()=>typeof window.runPosePixelBenchmark==='function');}
  save();
 }
}finally{await browser?.close();await server.close();}
