import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
// Controlled capture boundary fixture. It tests the real PoseCapture lifecycle,
// not MediaPipe accuracy, actual camera pixels, or a physical camera.
const server=await createServer({server:{host:'127.0.0.1',port:5281,strictPort:true},plugins:[{name:'primary-capture-fixture',enforce:'pre',transform(_code,id){
 if(id.endsWith('/MediaPipePoseAdapter.ts'))return `export class MediaPipePoseAdapter{constructor(opts){window.adapterOptions=opts;window.resets=0;window.padded=[];}async init(){}detect(_v,_t,padded){window.padded.push(padded);return null;}resetSelection(){window.resets++}dispose(){window.disposed=true;}}`;
 if(id.endsWith('/PoseFramePump.ts'))return `export function runPoseFramePump(_video,callback){window.deliver=callback;return Object.assign(()=>{}, {check:()=>{},backend:()=> 'main'})}`;
}}]});await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage();await page.goto('http://127.0.0.1:5281/?poseTarget=primary');
 const outcome=await page.evaluate(async()=>{
  const {openPoseCapture}=await import('/src/games/fat-fighter/PoseCapture.ts');
  const video={videoWidth:480,videoHeight:640};let profile='upper';const observations=[];
  const close=await openPoseCapture(video,x=>observations.push(x),()=>profile,{delegate:'CPU'});
  const fire=(t,interrupted=false,reason)=>window.deliver(t,true,interrupted,reason);
  fire(10);fire(110);fire(220);const first=window.resets;fire(320);const padded=window.padded.at(-1);
  profile='full';fire(420);const profileReset=window.resets;
  fire(530,true,'source');const sourceReset=window.resets;
  close();return {requested:window.adapterOptions.primaryTarget,reported:close.primaryTarget,first,padded,profileReset,sourceReset,disposed:window.disposed,observations:observations.map(x=>({interrupted:x.interrupted,reason:x.interruptionReason}))};
 });
 console.log(outcome);assert(outcome.requested&&outcome.reported,'explicit target option must reach adapter and appear in control');
 assert.equal(outcome.first,1,'portrait-margin state change resets candidate association immediately');
 assert.equal(outcome.padded,true);assert(outcome.profileReset>outcome.first);assert(outcome.sourceReset>outcome.profileReset);assert(outcome.disposed);
 assert(outcome.observations[2].interrupted);assert(outcome.observations[4].interrupted);assert(outcome.observations[5].interrupted);
 console.log('PRIMARY CAPTURE BROWSER PASS: optional mode reaches adapter; portrait margin, profile and source interruptions clear association; disposal verified. Controlled fixture, not physical camera.');
}finally{await browser.close();await server.close();}
