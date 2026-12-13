import assert from 'node:assert/strict';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port=5213;
const app=await preview({preview:{host:'127.0.0.1',port,strictPort:true}});
const browser=await puppeteer.launch({
 executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
 args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try {
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewport({width:1150,height:760,deviceScaleFactor:1});
 await page.evaluateOnNewDocument(()=>{
   localStorage.setItem('fat-fighter.become-yourself.v1',JSON.stringify({next:10,version:2,cleared:false,look:'original'}));
   localStorage.setItem('fat-fighter.voice.v1','off');
   let time=0,id=0;const q=new Map();
   Object.defineProperty(performance,'now',{value:()=>time});
   window.requestAnimationFrame=fn=>{q.set(++id,fn);return id;};
   window.cancelAnimationFrame=id=>q.delete(id);
   window.step=dts=>{for(const dt of dts){time+=dt;const f=[...q.values()];q.clear();for(const fn of f)fn(time);}};
   const real=window.setTimeout.bind(window);
   window.setTimeout=(fn,ms,...a)=>real(fn,[1510,520].includes(ms)?20:ms,...a);
   const gl = [];
   for (const p of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype])
     for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])
       if(p[k]) gl.push([p,k,p[k]]);
   window.toggleDraw=enabled=>{ for(const [p,k,f] of gl) p[k]=enabled?f:()=>{}; };
   Math.random=()=>.5;
 });
 const begin=async i=>{
   await page.goto(`http://127.0.0.1:${port}/src/games/fat-fighter/index.html`);
   await page.select('#chapter-select',String(i));await page.click('#start-btn');
   await page.waitForSelector('#game[data-phase="fight"]');
 };
 const tick=(n,ds=[16,32,90,9,45])=>page.evaluate(dts=>window.step(dts),Array.from({length:n},(_,i)=>ds[i%ds.length]));
 const hp=()=>page.$eval('#npc-hp-value',el=>el.textContent);
 const pixels=()=>page.$eval('#fight-effects',c=>{
   const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   let alpha=0,cool=0,warm=0;
   for(let i=0;i<d.length;i+=12){const [r,g,b,a]=d.subarray(i,i+4);if(a<32)continue;alpha++;if(b>r+16&&g>95)cool++;if(r>b+16&&r>125)warm++;}
   return {alpha,cool,warm};
 });
 const shot=async filename=>{if(process.env.FX_SHOTS) await page.screenshot({path:join(process.env.FX_SHOTS,filename)});};
 await begin(10);
 assert.equal((await pixels()).alpha,0);
 await page.keyboard.press('Space');
 await tick(2,[28]);assert.equal(await hp(),'84 / 84');
 assert.equal((await pixels()).alpha,0,'no contact flash while the fist is rearing back');
 await tick(3,[44,90,12]);
 assert.equal(await hp(),'84 / 84');
 const shield=await pixels();assert(shield.cool>100&&shield.cool>shield.warm,JSON.stringify(shield));
 await shot('02-shield.png');

 // Hold with both sources. Releasing Shift must not drop a still-held pointer.
 const box=await (await page.$('#touch-pad')).boundingBox();
 await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);
 await page.mouse.down();
 await page.keyboard.down('ShiftLeft');
 await page.waitForFunction(()=>document.querySelector('#touch-pad').classList.contains('guarding'));
 await new Promise(r=>setTimeout(r,330)); // physical pointer hold timer
 await page.keyboard.up('ShiftLeft');
 assert(await page.$eval('#touch-pad',el=>el.classList.contains('guarding')));
 await page.evaluate(()=>window.toggleDraw(false));
 await page.evaluate(()=>{
   for(let i=0;i<125 && document.querySelector('#opponent-cue-title').textContent!=='已破盾';i++)window.step([51]);
 });
 await page.evaluate(()=>window.toggleDraw(true));
 assert.equal(await page.$eval('#opponent-cue-title',e=>e.textContent),'已破盾');
 await page.mouse.up();
 assert(!(await page.$eval('#touch-pad',el=>el.classList.contains('guarding'))));
 await page.keyboard.press('Space');
 await tick(3,[45,78,49]);
 assert.notEqual(await hp(),'84 / 84');
 assert((await pixels()).warm>40,'damage actually draws warm impacts');
 await shot('03-guard-then-hit.png');

 // No sticky guard when the window loses focus while a key remains down.
 await page.keyboard.down('ShiftLeft');
 await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
 assert(!(await page.$eval('#touch-pad',el=>el.classList.contains('guarding'))));
 await page.keyboard.up('ShiftLeft');
 await page.click('#fight-back');
 await tick(1);
 assert.equal((await pixels()).alpha,0,'no previous round effects after exit');
 assert.equal(await page.$eval('#floats',el=>el.childElementCount),0);

 await page.setViewport({width:390,height:740,deviceScaleFactor:2});
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 await begin(10);
 await page.keyboard.press('Space');
 await tick(4,[51,43,79,12]);
 const reduced=await pixels();assert(reduced.cool>30,'shield still readable with reduced motion');
 const overlays=await page.evaluate(()=>{
   const fx=document.querySelector('#fight-effects'),hud=document.querySelector('#hud');
   const caption=document.querySelector('#dialogue').getBoundingClientRect();
   const controls=document.querySelector('#action-panel').getBoundingClientRect();
   return Number(getComputedStyle(fx).zIndex)<Number(getComputedStyle(hud).zIndex)&&getComputedStyle(fx).pointerEvents==='none'
    && caption.bottom<=controls.top;
 });
 assert(overlays);
 await shot('04-phone-reduced.png');
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
 await page.setViewport({width:1150,height:760});
 await begin(0);
 await page.keyboard.press('ArrowUp');
 await tick(7,[25,90,15]);
 assert.notEqual(await hp(),'55 / 55','uppercut in dirty frame cadence');
 await shot('01-uppercut.png');
 assert.deepEqual(errors,[]);
 console.log('PASS actual WebGL: no premature hit, shield/damage pixels, pointer+keyboard overlap, focus loss, scene cleanup, phone reduced-motion, mixed-cadence uppercut');
}finally{await browser.close();await new Promise(r=>app.httpServer.close(r));}
