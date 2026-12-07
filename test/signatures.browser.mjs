import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const snapshots = process.env.SIGNATURE_SHOTS;
if (snapshots) await mkdir(snapshots,{recursive:true});
const port=5192;
const app=await preview({preview:{host:'127.0.0.1',port,strictPort:true}});
const browser=await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', headless:true, pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try {
  const page=await browser.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1100,height:740});
  await page.evaluateOnNewDocument(()=>{
    const next=Number(new URLSearchParams(location.search).get('stage'))||0;
    localStorage.setItem('fat-fighter.become-yourself.v1',JSON.stringify({next,version:2,cleared:false,look:'original'}));
    localStorage.setItem('fat-fighter.voice.v1','off');
    let ms=0, id=0;
    const pending=new Map();
    Object.defineProperty(performance,'now',{value:()=>ms});
    window.requestAnimationFrame = fn=>{ pending.set(++id,fn);return id; };
    window.cancelAnimationFrame=id=>pending.delete(id);
    window.step=()=>{
      ms+=30;
      const list=[...pending.values()];
      pending.clear();
      for (const fn of list) fn(ms);
    };
    const originals=[];
    window.setDraw=on=>{
      for(const [p,key,fn] of originals)p[key]=on?fn:()=>{};
    };
    for (const p of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
      for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
        if(p[key]) originals.push([p,key,p[key]]);
      }
    }
    window.setDraw(false);
    const real=window.setTimeout.bind(window);
    window.setTimeout=(fn,delay,...args)=>real(fn,[1510,520].includes(delay)?18:delay,...args);
    Math.random=()=>.5;
  });
  const firstDamage=[12,14,16,15,16,8,15,17,8,9,7,18,18,8,18,18,8,7,19,19,8];
  const checked=new Set();
  for(let i=0;i<21;i++){
    if(i===18) await page.setViewport({width:390,height:790,isMobile:true,hasTouch:true});
    if(i===19) await page.setViewport({width:1100,height:740});
    await page.goto(`http://127.0.0.1:${port}/src/games/fat-fighter/index.html?stage=${i}`);
    await page.click('#start-btn');
    await page.waitForFunction(()=>document.querySelector('#game')?.dataset.phase==='fight',{polling:30,timeout:15000});
    const warn=await page.evaluate(()=>{
      let text='';
      for(let j=0;j<440;j++){
        window.step();
        const el=document.querySelector('#telegraph');
        text=el.querySelector('.telegraph-text').textContent;
        if(el.classList.contains('signature')&&el.classList.contains('show')&&!text.includes('假动作'))break;
      }
      return {text, pattern:document.querySelector('#game').dataset.signature,
        hp:Number.parseInt(document.querySelector('#player-hp-value').textContent)};
    });
    assert(warn.pattern, `stage ${i+1} should cast`);
    assert.match(warn.text,/^招牌技/);
    assert.match(warn.text,/闪|格挡/);
    assert(!checked.has(warn.pattern),'each show uses a distinct effect key');
    checked.add(warn.pattern);
    if(snapshots && [0,1,15,20].includes(i)){
      await page.evaluate(()=>{
        for(let j=0;j<29;j++)window.step();
        window.setDraw(true);window.step();
      });
      await new Promise(resolve=>setTimeout(resolve,1260));
      await page.screenshot({path:join(snapshots,`${String(i+1).padStart(2,'0')}-${warn.pattern}.jpg`),type:'jpeg',quality:93});
      await page.evaluate(()=>window.setDraw(false));
    }
    const after=await page.evaluate(hp=>{
      for(let j=0;j<65;j++){
        window.step();
        const current=Number.parseInt(document.querySelector('#player-hp-value').textContent);
        if(current!==hp)return current;
      }
      return hp;
    },warn.hp);
    assert.equal(warn.hp-after,firstDamage[i],`stage ${i+1} ${warn.text}`);
    if(i===18)assert.equal(await page.$eval('#game',el=>el.scrollWidth>el.clientWidth),false);
    console.log(`SKILL BROWSER ${i+1}/21 ${warn.text} | HP ${warn.hp} → ${after}`);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  app.httpServer.closeAllConnections?.();
  await new Promise(resolve=>app.httpServer.close(resolve));
}
