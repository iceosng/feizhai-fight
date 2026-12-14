import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port = 5207;
const base = (process.env.FIGHT_HUD_BASE || `http://127.0.0.1:${port}`).replace(/\/$/,'');
const app = process.env.FIGHT_HUD_BASE ? undefined : await preview({ preview: {host:'127.0.0.1', port, strictPort:true} });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  headless:true, pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e =>errors.push(e.message));
  await page.setViewport({width:1100,height:740});
  await page.evaluateOnNewDocument(()=>{
    localStorage.setItem('fat-fighter.become-yourself.v1',JSON.stringify({
      next:10, version:2, cleared:false, look:'original'
    }));
    localStorage.setItem('fat-fighter.voice.v1','off');
    let ms=0, id=0;
    const pending = new Map();
    Object.defineProperty(performance,'now',{value:()=>ms});
    window.requestAnimationFrame=fn=>{pending.set(++id,fn);return id;};
    window.cancelAnimationFrame=id=>pending.delete(id);
    window.runFightFrames = n=>{
      for(let i=0;i<n;i++){
        ms+=30;
        const f=[...pending.values()]; pending.clear();
        for(const frame of f) frame(ms);
      }
    };
    for(const p of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
      for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
        if(p[key])p[key]=()=>{};
      }
    }
    const real=window.setTimeout.bind(window);
    window.setTimeout=(fn,delay,...args)=>real(fn,[1510,520].includes(delay)?18:delay,...args);
    Math.random=()=>.5;
  });
  const $ = (id, f) => page.$eval('#'+id, f);
  const title=()=> $('opponent-cue-title',el=>el.textContent);
  const detail=()=> $('opponent-cue-detail',el=>el.textContent);
  const attackResult = ()=> $('opponent-cue',el=>el.dataset.result);
  const receipt = ()=> $('opponent-hit-result',el=>el.textContent);
  const coach = ()=> $('telegraph-coach',el=>el.textContent);
  const foe=()=> $('npc-hp-value',el=>Number(el.textContent.split('/')[0]));
  const tick=n=> page.evaluate(n=>window.runFightFrames(n),n);
  const key=(code,down=true)=>page.evaluate((code,down)=>{
    window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{
      code, key:code==='ShiftLeft'?'Shift':code, shiftKey:down&&code==='ShiftLeft'
    }));
  },code,down);
  const hit=async()=>{await key('Space');await tick(12);};
  const stage=async n=>{
    await page.goto(`${base}/src/games/fat-fighter/index.html`);
    await page.select('#chapter-select',String(n));
    await page.click('#start-btn');
    await page.waitForFunction(()=>document.querySelector('#game').dataset.phase==='fight',{polling:30});
    assert.equal(await $('opponent-cue',el=>el.parentElement.contains(document.querySelector('#npc-hp'))),true);
    assert.equal(await $('chapter-guide',el=>getComputedStyle(el).display),'none');
  };
  async function nextImpact(guard=false){
    await page.evaluate(()=>{
      for(let i=0;i<300&&!document.querySelector('#telegraph').classList.contains('show');i++)window.runFightFrames(1);
    });
    assert(await $('telegraph',el=>el.classList.contains('show')));
    const tip=await coach();
    assert.match(tip,/按住格挡|提示变亮/);
    if(guard)await key('ShiftLeft');
    await page.evaluate(()=>{
      for(let i=0;i<90&&document.querySelector('#telegraph').classList.contains('show');i++)window.runFightFrames(1);
    });
    if(guard)await key('ShiftLeft',false);
    assert.equal(await $('telegraph',el=>el.classList.contains('show')),false);
  }
  await stage(0);
  assert.equal(await title(),'可直接出拳');
  await nextImpact(true);
  assert.equal(await title(),'对手露出破绽');
  assert.match(await detail(),/反击伤害更高/);
  await hit();
  assert((await foe())<55);
  assert.equal(await attackResult(),'landed');
  assert.match(await receipt(),/反击命中 · -[0-9]+ 生命/);

  await stage(0);
  await key('KeyA');await tick(50);await key('KeyA',false);
  await hit();
  assert.equal(await foe(),55);
  assert.equal(await attackResult(),'missed');
  assert.equal(await receipt(),'挥空 · 没打到');
  assert.match(await detail(),/靠近一点/);
  await key('KeyD');await tick(32);await key('KeyD',false);
  await hit();
  assert((await foe())<55);
  assert.equal(await attackResult(),'landed');
  assert.match(await receipt(),/^命中 · -[0-9]+ 生命$/);
  assert.doesNotMatch(await detail(),/靠近一点/);
  await tick(32);
  assert.equal(await attackResult(),undefined);
  await stage(1);
  assert.match(await title(),/被他打中会回血/);
  await hit();
  assert.equal(await foe(),47);
  await nextImpact();
  assert.equal(await foe(),55);
  assert.match(await title(),/刚回复 8 点/);
  await tick(54);
  assert.equal(await title(),'被他打中会回血');

  await stage(2);
  assert.equal(await title(),'开局可打');
  await hit();
  assert.equal(await foe(),48);
  await tick(40);
  assert.equal(await title(),'护盾挡伤害');
  const before=await foe();
  await hit();
  assert.equal(await foe(),before);
  assert.equal(await attackResult(),'blocked');
  assert.match(await $('opponent-blocked-hit',el=>el.textContent),/被挡 · 0 伤害/);
  assert.match(await detail(),/先格挡或闪开，再反击/);
  await nextImpact(true);
  assert.equal(await title(),'护盾暂开');
  assert.match(await detail(),/时间到会关盾/);
  await hit();
  assert((await foe())<before);
  assert.equal(await title(),'换手追击');
  await tick(26);
  assert.equal(await title(),'护盾挡伤害');

  await page.setViewport({width:360,height:640});
  await stage(10);
  assert.equal(await title(),'护盾挡伤害');
  assert.match(await detail(),/格挡接住一次包裹；闪避不破盾/);
  await hit();
  assert.equal(await foe(),84);
  assert.equal(await attackResult(),'blocked');
  await page.evaluate(()=>{
    for(let i=0;i<300&&!document.querySelector('#telegraph').classList.contains('show');i++)window.runFightFrames(1);
  });
  assert.equal(await coach(),'现在按住格挡，接住这一击');
  const checkLayout=async()=>{
    const layout=await page.evaluate(()=>{
      const game=document.querySelector('#game'),cam=document.querySelector('#cam-mini');
      // Exercise the camera layout CSS without opening a physical device.
      const oldMode=game.dataset.mode, oldHidden=cam.hidden;
      game.dataset.mode='body';cam.hidden=false;
      const r=document.querySelector('#opponent-cue').getBoundingClientRect(),
        bar=document.querySelector('#npc-hp').getBoundingClientRect(),
        warning=document.querySelector('#telegraph').getBoundingClientRect(),
        preview=cam.getBoundingClientRect();
      const result={fit:r.left>=0&&r.right<=innerWidth,near:r.top>=bar.top&&r.top-bar.bottom<18,
        separate:r.bottom<=warning.top,clearCamera:r.right<=preview.left||r.bottom<=preview.top, clearWarning:warning.right<=preview.left||warning.bottom<=preview.top, rects:[r.bottom,warning.top,preview.top,innerWidth,innerHeight]};
      game.dataset.mode=oldMode;cam.hidden=oldHidden;
      return result;
    });
    const {rects,...checks}=layout; assert.deepEqual(checks,{fit:true, near:true, separate:true, clearCamera:true, clearWarning:true},String(rects));
  };
  await checkLayout();
  await nextImpact(true);
  assert.equal(await title(),'已破盾');
  await tick(51); // Wait past the normal counter opening.
  assert.equal(await title(),'已破盾');
  assert.match(await detail(),/本回合可以直接打/);
  await hit();
  assert((await foe())<84);
  await page.click('#fight-back');
  assert.equal(await $('opponent-cue',el=>el.hidden),true);
  await page.setViewport({width:640,height:440});
  await stage(10);
  assert.equal(await title(),'护盾挡伤害');
  await page.evaluate(()=>{
    for(let i=0;i<300&&!document.querySelector('#telegraph').classList.contains('show');i++)window.runFightFrames(1);
  });
  await checkLayout();
  assert.deepEqual(errors,[]);
  console.log('Opponent HUD: delivery counter, capped duvet heal, clock shield opens/expires, post shield breaks for the round then resets, and small-screen melee HUD verified.');
} finally {
  await browser.close();
  await app?.close();
}
