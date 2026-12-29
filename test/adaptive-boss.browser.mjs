import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const port=5219;
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true}});
await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1100,height:740});
  await page.evaluateOnNewDocument(()=>{
    localStorage.setItem('fat-fighter.adaptive.v1',JSON.stringify({version:1,attacks:Array(10).fill('punch_left'),dodges:Array(6).fill('right'),losses:{}}));
    localStorage.setItem('fat-fighter.voice.v1','off');
    let ms=0,id=0;const pending=new Map();
    Object.defineProperty(performance,'now',{value:()=>ms});
    window.requestAnimationFrame=f=>{pending.set(++id,f);return id};
    window.cancelAnimationFrame=i=>pending.delete(i);
    window.stepAdaptive=()=>{ms+=30;const frames=[...pending.values()];pending.clear();for(const f of frames)f(ms)};
    for(const p of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]) for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']) if(p[k])p[k]=()=>{};
    const set=window.setTimeout.bind(window);window.setTimeout=(f,d,...a)=>set(f,[1510,520].includes(d)?15:d,...a);
    Math.random=()=>.9;
  });
  await page.goto(`http://127.0.0.1:${port}/src/games/fat-fighter/index.html`);
  await page.click('#start-btn');
  await page.waitForFunction(()=>document.querySelector('#game')?.dataset.phase==='fight',{polling:30,timeout:20000});
  await page.evaluate(()=>{
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft',key:'Shift',shiftKey:true}));
    for(let i=0;i<1200;i++){
      window.stepAdaptive();
      const warning=document.querySelector('#telegraph');
      if(warning?.classList.contains('show')&&warning.textContent.includes('防左直拳'))return;
    }
  });
  const warning=await page.$eval('#telegraph',e=>({visible:e.classList.contains('show'),text:e.querySelector('.telegraph-text').textContent}));
  assert(warning.visible);assert.match(warning.text,/防左直拳/);assert.match(warning.text,/向左闪/);
  assert.deepEqual(errors,[]);
  console.log('ADAPTIVE_BOSS_BROWSER PASS: actual campaign HUD shows adaptive defense and correct new dodge direction; synthetic clock, software-render calls suppressed.');
}finally{await browser.close();await server.close()}
