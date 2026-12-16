import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port = 5213;
const origin = process.env.AUDIO_TEST_ORIGIN || `http://127.0.0.1:${port}`;
const app = process.env.AUDIO_TEST_ORIGIN ? null : await preview({preview: {port, host:'127.0.0.1',strictPort:true}});
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  headless: true, pipe: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const page = await browser.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message));
const entry = origin + '/src/games/fat-fighter/index.html';
const phase = p => page.waitForFunction(p => document.querySelector('#game').dataset.phase === p,{polling:30},p);
const theme = x => page.waitForFunction(x => document.querySelector('#game').dataset.music === x,{polling:30},x);
const scheduled = (name, after = 0) => page.waitForFunction((name,after)=>window.__sound.starts.slice(after).some(e=>e.name.includes(name)),{polling:25},name,after);
const count = () => page.evaluate(()=>window.__sound.starts.length);
const setting = async (channel, n) => page.$eval(`[data-mix="${channel}"]`, (el,n)=>{
  el.value=String(n);el.dispatchEvent(new Event('input',{bubbles:true}));
},n);
try {
  await page.evaluateOnNewDocument(() => {
    const files = new WeakMap(), buffers = new WeakMap(), ids = new WeakMap();
    const log = window.__sound = { starts:[], ramps:[], mix:null, context:null, id:0 };
    const array = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function() { const data=await array.call(this); files.set(data,this.url); return data; };
    const decode=AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData=function(bytes,...rest) {
      return decode.call(this,bytes,...rest).then(buffer=>{buffers.set(buffer,files.get(bytes));return buffer;});
    };
    const output=AudioContext.prototype.createDynamicsCompressor;
    AudioContext.prototype.createDynamicsCompressor=function() {
      const node=output.call(this);
      const analyser=this.createAnalyser();
      node.connect(analyser);
      log.mix=analyser; log.context=this;
      return node;
    };
    const gain=AudioContext.prototype.createGain;
    AudioContext.prototype.createGain=function() {
      const node=gain.call(this);ids.set(node.gain,++log.id);return node;
    };
    const target=AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime=function(n,t,dt) {
      log.ramps.push({id:ids.get(this),value:n,at:t,constant:dt});
      return target.call(this,n,t,dt);
    };
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      const name=buffers.get(this.buffer);
      if (name) log.starts.push({name,loop:this.loop,time:this.context.currentTime});
      return start.apply(this,args);
    };
    // Only the game clock is synthetic. AudioContext still runs on its own real clock.
    let ms=0, id=0;
    const frames=new Map();
    Object.defineProperty(performance,'now',{value:()=>ms});
    window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    window.soundTestFrames=n=>{
      for(let i=0;i<n;i++){ms+=30;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(ms));}
    };
    for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype])
      for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])
        if(proto[key])proto[key]=()=>{};
    Math.random=()=>.87;
  });
  await page.setViewport({width:1024,height:745});
  await page.goto(entry);
  assert.equal(await count(),0);
  await page.click('#audio-open'); await theme('menu'); await scheduled('/score/menu.mp3');
  await page.waitForFunction(() => {
    const n=window.__sound.mix;
    if(!n)return false;
    const data=new Float32Array(n.fftSize);n.getFloatTimeDomainData(data);
    return data.some(x=>Math.abs(x)>.001);
  },{polling:30});
  await page.evaluate(async()=>{
    const names=['whiff','hit','heavy','shield','guard','parry','evade','windup','unblockable','success','defeat','stamp','click','step','xiaoman-select'];
    if (!window.__sound.context) throw Error('No context');
    // Check every published sample, even optional actions not exercised below.
    const values=await Promise.all(names.map(async x=>{
      const r=await fetch('/fx/'+x+'.mp3');
      if(!r.ok)throw Error('Missing: '+x);
      return window.__sound.context.decodeAudioData(await r.arrayBuffer());
    }));
    if(values.some(x=>x.duration < .09 || x.duration >= 1))throw Error('Invalid sample duration');
  });
  console.log('Menu PCM confirmed and sound files decoded.');
  await page.click('[data-audio-test]');
  for (const filename of ['hit','shield','parry']) await scheduled('/fx/'+filename+'.mp3');
  await setting('music',0);
  await page.waitForFunction(()=>!document.querySelector('#game').dataset.music,{polling:30});
  await setting('music',66); await theme('menu');
  await setting('effects',0);
  const quiet = await count();
  await page.click('[data-audio-test]');
  await new Promise(r=>setTimeout(r,600));
  assert.equal(await count(),quiet,'muting effects should not schedule a source');
  await setting('effects',78);
  await page.click('#audio-settings button[type="submit"]');
  const beforeHero = await count();
  await page.click('[data-hero-choice="xiaoman"]');
  await scheduled('/fx/xiaoman-select.mp3',beforeHero);
  const afterHero = await count();
  await page.click('[data-hero-choice="xiaoman"]');
  assert(!(await page.evaluate(n=>window.__sound.starts.slice(n).some(e=>e.name.includes('xiaoman-select')),afterHero)));
  await page.click('[data-hero-choice="original"]');
  await page.click('#start-btn');
  await theme('home');
  await scheduled('/voices/delivery-intro-1.mp3');
  await page.waitForFunction(()=>window.__sound.ramps.some(e=>e.constant===.045 && e.value<.3),{polling:30});
  await phase('fight');
  let before = await count();
  const fightMove = (dir, frames) => page.evaluate((dir, frames) => {
    const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type,{code}));
    key('keydown',dir); window.soundTestFrames(frames); key('keyup',dir);
    key('keydown','Space'); window.soundTestFrames(12);
    return document.querySelector('#opponent-cue').dataset.result;
  },dir,frames);
  assert.equal(await fightMove('KeyA',50),'missed');
  await scheduled('/fx/whiff.mp3', before);
  before = await count();
  assert.equal(await fightMove('KeyD',32),'landed');
  await scheduled('/fx/hit.mp3', before);
  console.log('Battle hit and whiff decoded and scheduled from the actual results.');
  await page.click('#audio-open');
  const oldHp = await page.$eval('#player-hp-value',n=>n.textContent);
  await page.evaluate(()=>window.soundTestFrames(300));
  assert.equal(await page.$eval('#player-hp-value',n=>n.textContent),oldHp,'solo audio settings pause round');
  await page.click('#audio-settings button[type="submit"]');
  await page.click('#fight-back');
  await theme('menu');

  for (const [i,name] of [[5,'market'],[11,'tower'],[20,'roof']]) {
    await page.evaluate(i => localStorage.setItem('fat-fighter.become-yourself.v1',JSON.stringify({next:i,version:2,cleared:false,look:'original'})),i);
    await page.reload(); await page.click('#start-btn'); await theme(name);
    await page.waitForFunction(name=>window.__sound.starts.some(x=>x.name.endsWith('/score/'+name+'.mp3')&&x.loop),{polling:35},name);
  }
  await page.reload();
  await page.setViewport({width:360,height:620,isMobile:true,hasTouch:true});
  await page.click('#audio-open');
  assert.equal(await page.$eval('#music-level',el=>el.value),'66');
  assert.ok(await page.$eval('#audio-settings',el=>el.getBoundingClientRect().width<360),'mobile dialog fits');
  assert.deepEqual(errors,[]);
  console.log('PASS actual Web Audio mix renders PCM; 5 loops and 15 decoded FX; menus and crossfades; voice duck, separate mute/persistence; whiff/hit and solo pause; mobile layout');
} finally {
  await browser.close();
  if(app) { app.httpServer.closeAllConnections?.(); await new Promise(r=>app.httpServer.close(r)); }
}
