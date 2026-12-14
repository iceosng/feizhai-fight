import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';
import {preview} from 'vite';

const ext=process.env.VERSUS_TEST_URL, port=5237;
const base=ext??`http://127.0.0.1:${port}`;
const server=ext?null:await preview({preview:{host:'127.0.0.1',port,strictPort:true}});
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const output=process.env.VERSUS_SHOTS;
const errors=[];
try{
  if(output)await mkdir(output,{recursive:true});
  const a=await (await browser.createBrowserContext()).newPage();
  const b=await (await browser.createBrowserContext()).newPage();
  a.on('pageerror',e=>errors.push(e.message));b.on('pageerror',e=>errors.push(e.message));
  await a.setViewport({width:1240,height:780});
  await b.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  // Keep a real WebGL draw on screenshot, but don't burn CPU between inputs.
  for(const p of [a,b])await p.evaluateOnNewDocument(()=>{
    const calls=[];
    for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
      for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
        if(proto[key]){calls.push([proto,key,proto[key]]);proto[key]=()=>{};}
      }
    }
    window.paint=()=>{for(const [pr,key,fn] of calls)pr[key]=fn;};
    window.holdPaint=()=>{for(const [pr,key] of calls)pr[key]=()=>{};};
    localStorage.setItem('fat-fighter.become-yourself.v1',JSON.stringify({version:2,next:0,cleared:false,look:'original'}));
  });
  const wait=(p,fn,...args)=>p.waitForFunction(fn,{timeout:14000,polling:45},...args);
  const shot=async(p,name)=>{
    if(!output)return;
    await p.evaluate(()=>window.paint());
    await new Promise(r=>setTimeout(r,280));
    await p.screenshot({path:join(output,name+'.jpg'),type:'jpeg',quality:92});
    await p.evaluate(()=>window.holdPaint());
  };
  await a.goto(base+'/src/games/fat-fighter/index.html');
  await a.click('.friend-entry');
  await wait(a,()=>!document.querySelector('#create-room').disabled);
  await a.click('#create-room');
  await a.waitForSelector('#invite-link',{visible:true});
  const invite=await a.$eval('#invite-link',e=>e.value);
  const id=new URL(invite).hash.slice(6);
  assert.match(id,/^[\w-]{24}$/);
  assert(!invite.includes('secret'));
  await shot(a,'01-PC开房');
  await b.goto(invite);
  await wait(b,()=>!document.querySelector('#join-room').hidden&&!document.querySelector('#join-room').disabled);
  await b.tap('#join-room');
  for(const p of [a,b])await p.waitForSelector('#stage',{visible:true});
  await new Promise(r=>setTimeout(r,850));
  const poll=(body,headers={})=>fetch(base+'/api/versus',{
    method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)
  });
  assert.equal((await poll({op:'join',id})).status,409,'third seat refused');
  assert.equal((await poll({op:'action',action:'uppercut',id,secret:'A'.repeat(24)})).status,403);
  assert.equal((await poll({op:'create'},{origin:'https://example.com'})).status,403);
  await a.bringToFront();await a.keyboard.press('Space');
  await wait(b,()=>document.querySelector('#hp1').textContent==='88');
  await wait(a,()=>document.querySelector('#hp1').textContent==='88');
  await b.bringToFront();await b.tap('button[data-move="hook"]');
  await wait(a,()=>document.querySelector('#bout-state').textContent.includes('摆拳'));
  await a.bringToFront();await a.keyboard.down('Shift');
  await wait(a,()=>document.querySelector('#hp0').textContent==='95');
  await a.keyboard.up('Shift');
  await wait(b,()=>document.querySelector('#hp0').textContent==='95');
  await shot(a,'02-PC好友对战');
  await shot(b,'03-手机好友对战');
  await b.reload();
  await b.waitForSelector('#stage',{visible:true});
  await wait(b,()=>document.querySelector('#hp0').textContent==='95'&&document.querySelector('#hp1').textContent==='88');
  // Win by real, server-timed attacks, then the two sides must agree to restart.
  await a.bringToFront();
  for(const hp of [66,44,22,0]){
    await new Promise(r=>setTimeout(r,870));
    await a.keyboard.press('KeyK');
    await wait(b,want=>document.querySelector('#hp1').textContent===want,String(hp));
  }
  await wait(a,()=>document.querySelector('#bout-state').textContent==='你赢了！');
  await wait(b,()=>document.querySelector('#bout-state').textContent==='朋友赢了');
  await a.click('#rematch');
  await wait(b,()=>document.querySelector('#hp1').textContent==='0');
  await b.tap('#rematch');
  for(const p of [a,b])await wait(p,()=>document.querySelector('#hp0').textContent==='100'&&document.querySelector('#hp1').textContent==='100'&&document.querySelector('#badge').textContent.includes('第 2 局'));
  assert.deepEqual(errors,[]);
  await b.tap('#exit-room');
  await wait(a,()=>document.querySelector('#lobby-status').textContent.includes('关闭'));
  for(const p of [a,b]){
    const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('fat-fighter.become-yourself.v1')));
    assert.equal(saved.next,0);
  }
  console.log('Versus: two separate browsers, keyboard and mobile touch, invite, damage, guard, third seat denied, refresh, rematch, leave; campaign intact.');
}finally{
  await browser.close();server?.httpServer.closeAllConnections?.();
  if(server)await new Promise(r=>server.httpServer.close(r));
}
