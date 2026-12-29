import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { preview, createServer } from 'vite';

const stubCameras = {
  name: 'training-camera-callback-fixtures',
  enforce: 'pre',
  transform(_code, id) {
    if (id.endsWith('/HandCamera.ts')) return `
      export async function startHandCamera(v,c,i,t) {
        window.trainingHand = { input:i, tracking:t };
        return () => { delete window.trainingHand; };
      }`;
    if (id.endsWith('/BodyCamera.ts')) return `
      export async function startBodyCamera(v,c,g,t,guard,event,legs,profile,framing,active,reset) {
        window.trainingBody = { tracking:t, guard, event, framing, reset };
        return () => { delete window.trainingBody; };
      }`;
  }
};
const url = '/src/games/fat-fighter/index.html';
const app = await preview({ preview: {host:'127.0.0.1',port:5195,strictPort:true} });
const mock = await createServer({ plugins: [stubCameras], server:{host:'127.0.0.1',port:5196,strictPort:true} });
await mock.listen();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', headless: true, pipe: true, dumpio: Boolean(process.env.CHROME_DEBUG),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
});
const key = 'fat-fighter.become-yourself.v1';
const page = await browser.newPage();
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
const ready = () => page.waitForFunction(() => ['轮到你了', '仅看示范', '等待入镜'].includes(document.querySelector('#practice-prompt').textContent), {timeout: 15000});
const label = () => page.$eval('#lesson-title', el => el.textContent);
const mode = id => page.click(`[data-training-mode="${id}"]`);
const open = () => page.click('#open-training');
const did = str => page.waitForFunction(str => document.querySelector('#practice-result').textContent === str && !document.querySelector('#practice-result').hidden, {timeout: 4000}, str);

try {
  await page.setViewport({width: 1160,height: 780});
  await page.goto('http://127.0.0.1:5195' + url);
  const initialSave = JSON.stringify({version:2,next:5,cleared:false,look:'original'});
  await page.evaluate(([key, initialSave]) => localStorage.setItem(key, initialSave), [key, initialSave]);
  await page.reload();
  await open();
  console.log('Opened production training room');
  assert.equal(await label(), '轻点攻击');
  await ready();
  await page.keyboard.press('Space');
  await did('✓ 已识别「轻点攻击」');
  assert.equal(await label(), '轻点攻击'); // Never advances unexpectedly.
  await page.click('#practice-next');
  await ready();
  await page.keyboard.press('ArrowLeft');
  await page.waitForSelector('#practice-result[data-result="retry"]', {visible:true});
  assert.match(await page.$eval('#practice-result', el => el.textContent), /识别成「向左闪避」。这次要做「格挡」/);
  const pad = await (await page.$('#touch-pad')).boundingBox();
  await page.mouse.move(pad.x + pad.width/2, pad.y + pad.height/2);
  await page.mouse.down();
  await did('✓ 已识别「格挡」');
  await page.mouse.up();
  assert.equal(await page.$eval('#training-count', el => el.textContent), '本次识别 2 / 6');
  await page.click('#practice-replay');
  assert.equal(await page.$eval('#practice-prompt', el => el.textContent), '正在示范');
  await ready();
  assert.equal(await page.$eval('#training-count', el => el.textContent), '本次识别 2 / 6');
  console.log('Touch and keyboard exercises passed');
  await mode('hand');
  assert.equal((await page.$$('#lesson-buttons button')).length, 14);
  await page.click('#lesson-buttons button:nth-child(12)');
  assert.equal(await label(), '旋风拳');
  await ready();
  assert.equal(await page.$eval('#cam-mini', el => el.hidden), true);
  if (process.env.TRAINING_SHOT) await page.screenshot({path:process.env.TRAINING_SHOT,type:'jpeg',quality:91});
  await page.setViewport({width:390,height:760,isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.goto("http://127.0.0.1:5195" + url);
  await open();
  await mode('body');
  assert.equal((await page.$$('#lesson-buttons button')).length, 18);
  assert.equal(await page.$eval('#action-training', el => el.scrollWidth > el.clientWidth), false);
  await page.click('#training-exit');
  assert.equal(await page.$eval('#chapter-select', el => el.value), '5');
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), initialSave);

  console.log('Production layout and save verified');
  // Drive the two camera callback boundaries independently from hardware/model availability.
  await page.setViewport({width:1100,height:780});
  // The production preview above exercises actual WebGL rendering. Below,
  // only camera callback/state/animation-contact logic is under test. Avoid
  // slow software GPU draw calls, as in the other virtual camera tests,
  // without skipping simulation frames or reducing demonstration duration.
  await page.evaluateOnNewDocument(()=>{
    for(const ctor of [WebGLRenderingContext,WebGL2RenderingContext])
      for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])
        if(ctor.prototype[k])ctor.prototype[k]=()=>{};
  });
  await page.goto('http://127.0.0.1:5196' + url);
  await open();
  await mode('hand');
  await ready();
  await page.click('#training-camera');
  await page.waitForFunction(() => !!window.trainingHand && !document.querySelector('#cam-mini').hidden);
  await page.evaluate(() => {
    window.trainingHand.input.punch('jab','left'); // Camera present, no tracking.
  });
  assert.equal(await page.$eval('#practice-result', el => el.hidden), true);
  await page.evaluate(() => {
    window.trainingHand.tracking(true);
    window.trainingHand.input.punch('jab','right');
  });
  await page.waitForSelector('#practice-result[data-result="retry"]', {visible:true});
  await page.evaluate(() => window.trainingHand.input.punch('jab','left'));
  await did('✓ 已识别「左刺拳」');
  await page.click('#lesson-buttons button:nth-child(13)');
  await ready();
  await page.evaluate(() => window.trainingHand.input.walk(-1));
  await did('✓ 已识别「往左走」');
  await mode('body');
  assert.equal(await page.evaluate(() => !!window.trainingHand), false);
  await ready();
  await page.click('#training-camera');
  await page.waitForFunction(() => !!window.trainingBody && !document.querySelector('#cam-mini').hidden);
  assert.equal(await page.evaluate(() => {
    window.trainingBody.tracking(true);
    window.trainingBody.framing({ready:false,reason:'wrists',text:'腕没入镜'});
    return window.trainingBody.event({type:'attack',name:'punch_left',payload:{}});
  }), true);
  assert.equal(await page.$eval('#practice-target-hp',el=>el.textContent),'训练靶 60 / 60');
  await page.evaluate(()=>{
    window.trainingBody.framing({ready:true,reason:'ready',text:'入镜'});
    window.trainingBody.event({type:'attack',name:'punch_left',payload:{}});
  });
  await did('✓ 「左直拳」命中训练靶，扣 8 点');
  assert.equal(await page.$eval('#practice-target-hp',el=>el.textContent),'训练靶 52 / 60');
  assert.equal(await page.$eval('#arena-canvas',el=>el.parentElement.id),'body-training-stage');
  await page.click('#practice-again');
  await page.waitForFunction(()=>document.querySelector('#practice-prompt').textContent === '轮到你了');
  await page.evaluate(() => window.trainingBody.event({type:'attack',name:'punch_right',payload:{}}));
  await page.waitForSelector('#practice-result[data-result="retry"]', {visible:true});
  assert.equal(await page.$eval('#practice-target-hp',el=>el.textContent),'训练靶 52 / 60');
  await page.click('[data-lesson="down"]');
  await ready();
  await page.evaluate(() => window.trainingBody.event({type:'gesture',name:'dodge',payload:{direction:'down'}}));
  await did('✓ 已识别「压低闪避」');
  await page.click('#training-camera');
  assert.equal(await label(), '压低闪避');
  assert.equal(await page.$eval('#webcam', el => el.srcObject), null);
  await page.click('#training-exit');
  assert.equal(await page.$eval('#game', el => el.dataset.phase), 'menu');
  assert.equal(await page.$eval('#arena-canvas',el=>el.parentElement.id),'game');
  assert.deepEqual(errors, []);
  console.log('Training: production touch/keyboard, per-lesson replay, mobile, unchanged save; camera callback tracking, mismatches, walk, body actions, device cleanup passed.');
} catch (error) {
  console.error('Training test failed:', error);
  if (process.env.TRAINING_SHOT) await page.screenshot({path: process.env.TRAINING_SHOT + '.failure.png'}).catch(() => {});
  throw error;
} finally {
  await browser.close();
  await mock.close();
  app.httpServer.closeAllConnections?.();
  await new Promise(resolve => app.httpServer.close(resolve));
}
