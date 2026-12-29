import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
const stub={name:'drill-camera-boundary',enforce:'pre',transform(_code,id){
  if(id.endsWith('/BodyCamera.ts'))return `export async function startBodyCamera(v,c,g,t,guard,event,legs,profile,framing){window.drillBody={t,guard,event,framing};return()=>{delete window.drillBody}};`;
  if(id.endsWith('/HandCamera.ts'))return `export async function startHandCamera(v,c,i,t){window.drillHand={i,t};return()=>{delete window.drillHand}};`;
}};
const server=await createServer({plugins:[stub],server:{host:'127.0.0.1',port:5231,strictPort:true}});await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try{
 const page=await browser.newPage();await page.setViewport({width:1160,height:850});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.evaluateOnNewDocument(()=>{
  let ms=0,id=0;const pending=new Map();
  Object.defineProperty(performance,'now',{value:()=>ms});
  window.requestAnimationFrame=fn=>{pending.set(++id,fn);return id;};window.cancelAnimationFrame=id=>pending.delete(id);
  window.drillFrames=n=>{for(let i=0;i<n;i++){ms+=40;const frames=[...pending.values()];pending.clear();for(const frame of frames)frame(ms)}};
  Math.random=()=>.34;
  for(const ctor of [WebGLRenderingContext,WebGL2RenderingContext])for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])if(ctor.prototype[k])ctor.prototype[k]=()=>{};
 });
 const tick=n=>page.evaluate(n=>window.drillFrames(n),n);
 const phase=()=>page.$eval('#reaction-drill',e=>e.dataset.phase);
 const action=()=>page.$eval('#lesson-buttons button[aria-pressed="true"]',e=>e.dataset.lesson);
 const state=()=>page.$eval('#drill-report',e=>e.textContent);
 const keyMap={jab:'Space',guard:'ShiftLeft',left:'ArrowLeft',right:'ArrowRight',uppercut:'ArrowUp',belly:'ArrowDown'};
 const press=code=>page.keyboard.press(code==='ShiftLeft'?'Shift':code);
 await page.goto('http://127.0.0.1:5231/src/games/fat-fighter/index.html');await page.waitForSelector('#open-training',{visible:true});
 const save=await page.evaluate(()=>localStorage.getItem('fat-fighter.become-yourself.v1'));
 await page.click('#open-training');await tick(80);assert.equal(await page.$eval('#drill-toggle',e=>e.disabled),false);
 await page.click('#drill-toggle');await tick(24);assert.equal(await phase(),'cue');
 for(let i=0;i<12;i++){
  const a=await action();
  if(i===0){const wrong=Object.keys(keyMap).find(k=>k!==a);await press(keyMap[wrong]);assert.match(await state(),/不匹配 1/);}
  if(i===1){await tick(115);assert.equal(await phase(),'rest');}
  else{await tick(5);await press(keyMap[a]);assert.equal(await phase(),'rest',`cue ${i} ${a}`);}
  await tick(24);
 }
 assert.equal(await phase(),'complete');assert.match(await state(),/正确 11\/12 · 超时 1 · 不匹配 1/);
 assert.equal(await page.$eval('#drill-toggle',e=>e.textContent),'针对性再挑战');
 assert.match(await page.$eval('#drill-details',e=>e.textContent),/首次就正确：10\/12/);
 const focused=[];
 await page.click('#drill-toggle');await tick(24);
 for(let n=0;n<12;n++){const a=await action();focused.push(a);await tick(4);await press(keyMap[a]);assert.equal(await phase(),'rest');await tick(24);}
 assert.equal(await phase(),'complete');assert.equal(new Set(focused).size,6);
 assert(focused.every((a,i)=>!i||a!==focused[i-1]));assert(focused.every(a=>focused.filter(x=>x===a).length<=4));

 assert.equal(await page.evaluate(()=>localStorage.getItem('fat-fighter.become-yourself.v1')),save);
 // Separate upper body / full body / hand callback boundaries; no physical camera claim.
 for(const mode of ['hand','upper','body']){
  await page.click(`[data-training-mode="${mode}"]`);await tick(150);
  assert.equal(await page.$eval('#drill-toggle',e=>e.disabled),true);
  await page.click('#training-camera');await page.waitForFunction(m=>m==='hand'?!!window.drillHand:!!window.drillBody,{polling:30},mode);
  await page.evaluate(m=>{const z=m==='hand'?window.drillHand:window.drillBody;z.t(true);z.framing?.({ready:true,reason:'ready',text:'fixture ready'});},mode);await tick(150);
  await page.click('#drill-toggle');await tick(24);assert.equal(await phase(),'cue');
  const target=await action(); const remaining=await page.$eval('#drill-timer',e=>e.value);
  await page.evaluate(m=>(m==='hand'?window.drillHand:window.drillBody).t(false),mode);await tick(160);
  assert.equal(await page.$eval('#drill-timer',e=>e.value),remaining);assert.equal(await phase(),'cue');
  await page.evaluate(m=>{(m==='hand'?window.drillHand:window.drillBody).t(true);},mode);await tick(2);
  await page.evaluate(({mode,target})=>{
   const parts=target.split('-');
   if(mode==='hand'){const z=window.drillHand.i;if(target==='guard')z.guard(true);else if(['left','right'].includes(target))z.dodge(target);else z.punch(parts[0],parts[1]);}
   else {const z=window.drillBody;if(target==='guard')z.guard(true);else if(['left','right'].includes(target))z.event({type:'gesture',name:'dodge',payload:{direction:target},timestamp:performance.now(),confidence:1,humanId:'fixture'});else z.event({type:'attack',name:(parts[0]==='jab'?'punch':parts[0])+'_'+parts[1],payload:{side:parts[1]},timestamp:performance.now(),confidence:1,humanId:'fixture'});}
  },{mode,target}); assert.equal(await phase(),'rest');assert.match(await state(),/正确 1\/12/);
  await page.click('#drill-toggle');assert.equal(await page.$eval('#drill-progress',e=>e.hidden),true);
 }
 await page.click('#training-exit');assert.equal(await page.$eval('#intro-screen',e=>e.hidden),false);
 assert.equal(await page.evaluate(()=>localStorage.getItem('fat-fighter.become-yourself.v1')),save);
 assert.deepEqual(errors,[]);console.log('REACTION DRILL BROWSER PASS: real keyboard 12 prompts, wrong + timeout, separate mocked hand/upper/body boundaries, tracking pause, exit, unchanged save');
}finally{await browser.close();await server.close();}
