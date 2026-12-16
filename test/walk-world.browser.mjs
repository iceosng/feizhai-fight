import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
import { rolldown } from 'rolldown';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const routes=await rolldown({input:'src/games/fat-fighter/WalkRoute.ts',platform:'node'});
const {output} = await routes.generate({format:'esm'});
const {WALK_ROUTE,WALK_LINKS,SIDE_PATHS}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
await routes.close();
const port=Number(process.env.WALK_PORT??5198);
const server=await preview({preview:{host:'127.0.0.1',port,strictPort:true}});
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const url=`http://127.0.0.1:${port}/src/games/fat-fighter/index.html`;
const key='fat-fighter.become-yourself.v1';
const shots=process.env.WALK_SHOTS;
const page=await browser.newPage();
const errors=[];
page.on('pageerror',error=>errors.push(String(error)));
const near=()=>page.$eval('#walk-world',el=>Number(el.dataset.near));
const status=()=>page.$eval('#walk-world',el=>el.dataset.gateState);
const visible=sel=>page.waitForSelector(sel,{visible:true,timeout:15000});
const phase=target=>page.waitForFunction(p=>document.querySelector('#game').dataset.phase===p,{timeout:15000,polling:25},target);
const tickSetup=()=>{
  let now=0,id=0;const frames=new Map();
  Object.defineProperty(performance,'now',{value:()=>now});
  window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
  window.cancelAnimationFrame=i=>frames.delete(i);
  window.__tick=(ms=40)=>{now+=ms;const items=[...frames.values()];frames.clear();items.forEach(cb=>cb(now));};
  for(const Con of [window.WebGLRenderingContext,window.WebGL2RenderingContext])
    for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'])
      if(Con?.prototype[method]){
        const draw=Con.prototype[method];
        Con.prototype[method]=function(...args){if(window.__paint)return draw.apply(this,args);};
      }
  const timer=window.setTimeout.bind(window);
  window.setTimeout=(fn,delay,...args)=>timer(fn,delay>=500?12:delay,...args);
  Math.random=()=>.89;
};
const shot=async(name)=>{
  if(!shots)return;
  await page.evaluate(()=>{
    for(let i=0;i<16;i++)window.__tick();
    window.__paint=true;window.__tick();window.__paint=false;
  });
  await page.screenshot({path:join(shots,name+'.jpg'),type:'jpeg',quality:94});
};
const point=(x,z)=>({x,z});
const walk=points=>page.evaluate(points=>{
  const screen=document.querySelector('#walk-world');
  const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,cancelable:true}));
  const pos=()=>[Number(screen.dataset.avatarX),Number(screen.dataset.avatarZ)];
  for(let i=0;i<2;i++)window.__tick();
  for(const p of points){
    let [x,z]=pos();
    const milestones=Math.max(1,Math.ceil(Math.hypot(x-p.x,z-p.z)/0.82));
    const start=[x,z];
    for(let m=1;m<=milestones;m++){
      const gx=start[0]+(p.x-start[0])*m/milestones,gz=start[1]+(p.z-start[1])*m/milestones;
      for(let t=0;t<4;t++){
        [x,z]=pos();
        const dx=gx-x,dz=gz-z;
        const h=Math.abs(dx)>.128?(dx>0?'KeyD':'KeyA'):null;
        const v=Math.abs(dz)>.128?(dz>0?'KeyS':'KeyW'):null;
        if(!h&&!v)break;
        if(h)key(h,true); if(v)key(v,true);
        window.__tick();
        if(h)key(h,false); if(v)key(v,false);
      }
    }
    // Fine correction uses shorter real movement frames rather than teleporting
    // or treating keyboard-step quantization at the arrival point as a collision.
    for(let t=0;t<14;t++){
      [x,z]=pos();
      const dx=p.x-x,dz=p.z-z;
      const h=Math.abs(dx)>.057?(dx>0?'KeyD':'KeyA'):null;
      const v=Math.abs(dz)>.057?(dz>0?'KeyS':'KeyW'):null;
      if(!h&&!v)break;
      if(h)key(h,true); if(v)key(v,true);
      window.__tick(16);
      if(h)key(h,false); if(v)key(v,false);
    }
    [x,z]=pos();
    if(Math.hypot(p.x-x,p.z-z)>.34)throw new Error('Collision on authored route: '+JSON.stringify({target:p,actual:[x,z]}));
  }
  return Number(screen.dataset.near);
},points);
const hold=(code,n)=>page.evaluate(([code,n])=>{
  window.dispatchEvent(new KeyboardEvent('keydown',{code,cancelable:true}));
  for(let i=0;i<n;i++)window.__tick();
  window.dispatchEvent(new KeyboardEvent('keyup',{code}));
},[code,n]);

try{
  if(shots)await mkdir(shots,{recursive:true});
  await page.evaluateOnNewDocument(tickSetup);
  await page.setViewport({width:1200,height:790});
  await page.goto(url);
  await page.click('#open-walk');
  await visible('#walk-world');
  assert.equal(await near(),1);
  const porchLight=()=>page.$eval('#walk-world',el=>el.dataset.porchLight);
  assert.equal(await porchLight(),'off','fresh progress leaves the porch dark');
  assert.match(await page.$eval('#walk-venue',el=>el.textContent),/自家门外/);
  await shot('01-家门外的外卖巨人');
  await page.click('#walk-overview');
  await page.evaluate(()=>{for(let i=0;i<20;i++)window.__tick();});
  assert.equal(await page.$eval('#walk-world',el=>el.dataset.mapView),'overview');
  assert.equal(await page.$eval('#walk-overview',el=>el.getAttribute('aria-pressed')),'true');
  await shot('00-习惯之路立体全景');
  await page.keyboard.press('m');
  await page.evaluate(()=>window.__tick());
  assert.equal(await page.$eval('#walk-world',el=>el.dataset.mapView),'follow');
  const originY=await page.$eval('#walk-world',el=>Number(el.dataset.avatarY));
  const loop=SIDE_PATHS.at(-1);
  await walk([...loop].reverse());
  await walk(loop);
  assert.equal(await near(),1,'the park shortcut returns to the front door');
  assert.equal(await status(),'ready','exploration must not progress the save');

  const motion = await page.evaluate(()=>{
    const screen = document.querySelector('#walk-world');
    const key = (code,down) => window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,cancelable:true}));
    const ticks = n => {for(let i=0;i<n;i++)window.__tick();};
    const x = () => Number(screen.dataset.avatarX);
    ticks(2);
    const start=x();
    key('KeyA',true); ticks(3); key('KeyA',false);
    const walk=Math.abs(x()-start), first=screen.dataset.motion;
    key('KeyD',true); ticks(3); key('KeyD',false);
    const returnX=x();
    key('ShiftRight',true); key('KeyA',true); ticks(3);
    const run=Math.abs(x()-returnX), second=screen.dataset.motion;
    key('KeyA',false); key('ShiftRight',false);
    key('ShiftLeft',true);key('KeyD',true); ticks(3);key('KeyD',false);key('ShiftLeft',false);
    const before=x(), z=screen.dataset.avatarZ;
    key('Space',true); ticks(9); key('Space',false);
    const height=Number(screen.dataset.jumpHeight), third=screen.dataset.motion;
    ticks(20);
    const grounded=screen.dataset.motion==='idle' && Number(screen.dataset.jumpHeight)===0;
    const steady= x()===before && screen.dataset.avatarZ===z;
    return {walk,run,first,second,third,height,grounded,steady};
  });
  assert.equal(motion.first,'walk');
  assert.equal(motion.second,'run');
  assert(motion.run > motion.walk * 1.35, 'sprint must cover more distance');
  assert.equal(motion.third,'jump');
  assert(motion.height>.55 && motion.grounded && motion.steady, 'jump rises and lands without horizontal teleport');
  console.log('MAP MOTION: walk, run, jump and stable landing verified', motion);
  await page.evaluate(()=>{document.querySelector('[data-walk-key=Space]').click(); for(let i=0;i<7;i++)window.__tick();});
  assert.equal(await page.$eval('#walk-world',el=>el.dataset.motion),'jump','touch jump button');
  await page.evaluate(()=>{for(let i=0;i<22;i++)window.__tick();});
  await page.click('[data-walk-key=ShiftLeft]');
  assert.equal(await page.$eval('[data-walk-key=ShiftLeft]',el=>el.getAttribute('aria-pressed')),'true');
  await page.click('[data-walk-key=ShiftLeft]');
  assert.equal(await page.$eval('[data-walk-key=ShiftLeft]',el=>el.getAttribute('aria-pressed')),'false');
  // The wall between hall and bedroom blocks walking, even when the player tries to cut through.
  await walk(WALK_LINKS[0].slice(1,5));
  await walk(SIDE_PATHS[0]);
  await walk([point(-11,-3.7)]);
  await hold('KeyW',34);
  const z=await page.$eval('#walk-world',el=>Number(el.dataset.avatarZ));
  assert(z>-5.05 && z<-4.54,'interior partition blocks the direct approach: '+z);
  assert.equal(await near(),0);
  // Running and jumping at the partition cannot bypass the same collider.
  await page.evaluate(()=>{
    const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,cancelable:true}));
    key('ShiftLeft',true); key('Space',true); key('KeyW',true);
    for(let i=0;i<20;i++)window.__tick();
    key('KeyW',false); key('Space',false); key('ShiftLeft',false);
  });
  assert.equal(await page.$eval('#walk-world',el=>Number(el.dataset.avatarZ)),z,'jumping and sprinting respect wall collision');
  await walk([point(-11,-3.7),...WALK_LINKS[0].slice(5)]);
  assert.equal(await near(),2);
  assert.equal(await status(),'locked');
  assert.match(await page.$eval('#walk-venue',el=>el.textContent),/卧室床边/);
  assert.equal(await page.$eval('#walk-enter',el=>el.disabled),true);
  await page.keyboard.press('e');
  assert.equal(await page.$eval('#game',el=>el.dataset.phase),'menu');
  await walk([...WALK_LINKS[0]].reverse());
  assert.equal(await near(),1);
  await page.click('#walk-enter');
  await phase('fight');
  assert.equal(await page.$eval('#round-badge',el=>el.textContent),'1 / 21');
  await shot('02-第一关在家门外开打');
  await page.evaluate(()=>{
    const root=document.querySelector('#game');
    for(let i=0;i<3000&&root.dataset.phase==='fight';i++){
      if(i%13===0)window.dispatchEvent(new KeyboardEvent('keydown',{code:i%2===0?'Space':'ArrowUp'}));
      window.__tick();
    }
  });
  await visible('#walk-world');
  assert.equal(await near(),1);
  assert.equal(await status(),'stamped');
  assert.equal(await porchLight(),'warm','first clear lights the porch in the same return');
  await shot('09-打赢外卖巨人后亮起的门灯');
  await walk(WALK_LINKS[0]);
  assert.equal(await near(),2);
  assert.equal(await status(),'ready');
  assert.match(await page.$eval('#walk-district',el=>el.textContent),/卧室/);
  await shot('03-拐进卧室遇到被窝领主');
  await page.click('#walk-enter');
  await phase('fight');
  assert.match(await page.$eval('#chapter-guide',el=>el.textContent),/家里卧室/);
  await page.evaluate(()=>{
    for(let i=0;i<2500 && document.querySelector('#game').dataset.phase==='fight';i++)window.__tick();
  });
  await visible('#defeat-menu');
  await page.click('#defeat-menu');
  await visible('#walk-world');
  assert.equal(await near(),2);
  assert.equal(await status(),'ready');
  assert.equal(await page.$eval('#walk-count',el=>el.textContent),'已通关 1 / 21');
  assert.equal(await porchLight(),'warm','losing a later round does not undo the first clear');
  console.log('Home passage: door outside, collision with partition, actual turn into bedroom, lock, win, loss and return verified.');

  // A separate QA save starts at the day-20 site. Approach the apartment from
  // ground level, try to bypass the exterior wall, then use the only stair.
  const lockedSeed=JSON.stringify({version:2,next:19,cleared:false,look:'original'});
  await page.evaluate(([key,value])=>localStorage.setItem(key,value),[key,lockedSeed]);
  await page.reload();
  await page.click('#open-walk');
  await visible('#walk-world');
  assert.equal(await porchLight(),'warm','an existing save lights the porch after reload');
  const floor=()=>page.$eval('#walk-world',el=>el.dataset.floor);
  const height=()=>page.$eval('#walk-world',el=>Number(el.dataset.avatarY));
  await walk([point(-13.8,-47.82),point(-7.47,-47.82),point(-7.47,-48.57)]);
  const baseY=await height();
  await shot('06-落日公寓三层外立面');
  await page.evaluate(()=>{
    const event=(down,code)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,cancelable:true}));
    event(true,'KeyW');event(true,'ShiftLeft');event(true,'Space');
    for(let i=0;i<27;i++)window.__tick();
    event(false,'KeyW');event(false,'ShiftLeft');event(false,'Space');
  });
  assert.equal(await floor(),'ground');
  assert((await height())-baseY<.55,'sprinting or jumping against the facade never reaches the roof');
  assert.equal(await near(),0);
  await page.keyboard.press('e');
  assert.equal(await page.$eval('#game',el=>el.dataset.phase),'menu');
  await walk([point(-7.47,-48.57),point(-7.47,-47.82),point(-11.2,-47.82),point(-11.2,-51.0)]);
  assert.equal(await floor(),'stairs');
  assert((await height())-baseY>1.3,'actual intermediate elevation on the staircase');
  await shot('07-从侧门沿楼梯上楼');
  await walk(WALK_LINKS[19].slice(3));
  assert.equal(await floor(),'roof');
  assert((await height())-baseY>4.5,'the rooftop is almost five units above the plaza');
  assert.equal(await near(),21);
  assert.equal(await status(),'locked');
  assert.equal(await page.$eval('#walk-enter',el=>el.disabled),true);
  await walk([point(-5.0,-51.22),point(-5.0,-50.22)]);
  await hold('KeyS',25);
  assert.equal(await floor(),'roof','walking into the rooftop parapet cannot drop the avatar');
  await walk([point(-6.1,-51.22),...WALK_LINKS[19].slice().reverse()]);
  assert.equal(await floor(),'ground');
  assert.equal(await near(),20);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),lockedSeed);
  console.log('Apartment: facade and parapet block shortcuts; traversable stairs, climb, locked gate and descent.');

  const seed=JSON.stringify({version:2,next:20,cleared:false,look:'original'});
  await page.evaluate(([key,seed])=>localStorage.setItem(key,seed),[key,seed]);
  await page.reload();
  await page.click('#open-walk');
  await visible('#walk-world');
  assert.equal(await near(),20,'reopening the map for day 21 starts downstairs');
  await walk(WALK_LINKS[19]);
  assert.equal(await near(),21);
  await page.evaluate(()=>window.__tick());
  const summitY=await page.$eval('#walk-world',el=>Number(el.dataset.avatarY));
  assert(summitY-originY>10,'the apartment roof and hill create distinct layers');
  await shot('05-坡顶落日观景台');
  const repeats=Number(process.env.WALK_ROUTE_REPEATS??1);
  assert(Number.isInteger(repeats)&&repeats>0);
  for(let trial=1;trial<=repeats;trial++){
    const order=trial%2?[...WALK_LINKS.keys()].reverse():[...WALK_LINKS.keys()];
    for(const leg of order){
      const expected=trial%2?leg+1:leg+2;
      const steps=trial%2?[...WALK_LINKS[leg]].reverse():WALK_LINKS[leg];
      if(trial===1){
        stepLoop: for (const step of steps) {
          await walk([step]);
          for (const branch of SIDE_PATHS.slice(1)) {
            if (branch[0].x!==step.x || branch[0].z!==step.z) continue;
            await walk(branch); await walk([...branch].reverse());
            continue stepLoop;
          }
        }
      } else await walk(steps);
      assert.equal(await near(),expected,`arrived at scene ${expected}`);
      assert.equal(await status(),expected===21?'ready':'stamped');
      if(trial===1&&expected===6)await shot('04-河畔夜市的奶茶摊');
    }
    console.log(`Physical traversal ${trial}: visited all 21 encounter sites via the authored bends.`);
  }
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),seed);
  if(await near()!==21){
    await page.reload();
    await page.click('#open-walk');
    await visible('#walk-world');
    await walk(WALK_LINKS[19]);
  }
  assert.equal(await floor(),'roof');
  assert.equal(await status(),'ready');
  await page.click('#walk-enter');
  await phase('fight');
  assert.match(await page.$eval('#chapter-guide',el=>el.textContent),/天台/);
  assert.equal(await page.$eval('#round-badge',el=>el.textContent),'21 / 21');
  await shot('08-第二十一关真实天台擂台');
  const mobileContext=await browser.createBrowserContext();
  const mobile=await mobileContext.newPage();
  mobile.on('pageerror',e=>errors.push(String(e)));
  await mobile.evaluateOnNewDocument(tickSetup);
  await mobile.setViewport({width:390,height:750,isMobile:true,hasTouch:true});
  await mobile.goto(url);
  await mobile.tap('#open-walk');
  await mobile.waitForSelector('#walk-world',{visible:true});
  await mobile.tap('#walk-overview');
  await mobile.evaluate(()=>{for(let i=0;i<20;i++)window.__tick();});
  assert.equal(await mobile.$eval('#walk-world',el=>el.dataset.mapView),'overview','touch toggles the overview');
  await mobile.tap('#walk-overview');
  const right=await (await mobile.$('[data-walk-key="KeyD"]')).boundingBox();
  await mobile.evaluate(()=>window.__tick());
  const before=await mobile.$eval('#walk-world',el=>Number(el.dataset.avatarX));
  await mobile.touchscreen.touchStart(right.x+right.width/2,right.y+right.height/2);
  await mobile.evaluate(()=>{for(let i=0;i<18;i++)window.__tick();});
  await mobile.touchscreen.touchEnd();
  const after=await mobile.$eval('#walk-world',el=>Number(el.dataset.avatarX));
  assert(after>before+3);
  await mobile.evaluate(()=>{for(let i=0;i<5;i++)window.__tick();});
  assert.equal(await mobile.$eval('#walk-world',el=>Number(el.dataset.avatarX)),after);
  assert.equal(await mobile.$eval('#walk-world',el=>el.scrollWidth>el.clientWidth),false);
  assert.deepEqual(errors,[]);
  console.log('Mobile touchscreen movement and release verified.');
} catch(error){
  console.error('Walk failure',await page.evaluate(()=>({...document.querySelector('#walk-world').dataset})).catch(()=>null),errors);
  throw error;
} finally {
  await browser.close();server.httpServer.closeAllConnections?.();await new Promise(resolve=>server.httpServer.close(resolve));
}
