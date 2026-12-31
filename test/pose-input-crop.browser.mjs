import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
// Fixture only: exercise the capture lease and interruption policy, not
// model accuracy. Actual input pixels are tested separately by the benchmark.
const server=await createServer({server:{host:'127.0.0.1',port:6319,strictPort:true},plugins:[{name:'crop-fixture',enforce:'pre',transform(_code,id){
 if(id.endsWith('/MediaPipePoseAdapter.ts'))return `export class MediaPipePoseAdapter{constructor(opts){window.adapterOptions=opts;window.detects=0;}async init(){}detect(){window.detects++;return null;}resetSelection(){}dispose(){window.disposed=true;}}`;
 if(id.endsWith('/PoseFramePump.ts'))return `export function runPoseFramePump(_video,callback){window.deliver=callback;return Object.assign(()=>{}, {check:()=>{},backend:()=> 'main'})}`;
}}]});await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage();await page.goto('http://127.0.0.1:6319/?poseCrop=right&poseWorker=1');
 const outcome=await page.evaluate(async()=>{
  const {openPoseCapture}=await import('/src/games/fat-fighter/PoseCapture.ts');
  const video={videoWidth:854,videoHeight:480},observations=[];
  let profile='full';
  const close=await openPoseCapture(video,x=>observations.push({interrupted:x.interrupted,reason:x.interruptionReason}),()=>profile,{delegate:'CPU'});
  const request=window.adapterOptions.inputCrop; const fire=t=>window.deliver(t,true,false,undefined);
  fire(10);fire(60);video.videoWidth=480;video.videoHeight=640;fire(110);fire(160);
  video.videoWidth=854;video.videoHeight=480;fire(210);fire(260);profile='upper';fire(310);
  const detects=window.detects,reported=close.inputCrop,execution=close.execution;close();
  const disposed=window.disposed;
  const primary=await openPoseCapture(video,()=>{},'full',{delegate:'CPU',primaryTarget:true});
  const combined=window.adapterOptions.inputCrop;primary();
  return {request,reported,execution,observations,detects,disposed,combined,primary:primary.primaryTarget};
 });
 assert.equal(outcome.request,'right');assert.equal(outcome.reported,'right');assert.equal(outcome.execution,'main');
 assert.equal(outcome.detects,4);assert(outcome.observations[2].interrupted);assert.equal(outcome.observations[2].reason,'source');
 assert(outcome.observations[4].interrupted);assert.equal(outcome.observations[4].reason,'source');
 assert(outcome.observations[6].interrupted);assert(outcome.disposed);assert.equal(outcome.combined,undefined);assert(outcome.primary);
 console.log('POSE CROP CAPTURE PASS',JSON.stringify(outcome));
}finally{await browser.close();await server.close();}
