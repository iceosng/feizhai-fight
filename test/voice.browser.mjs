import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port = 5191;
const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  headless: true, pipe: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const page = await browser.newPage();
const url = `http://127.0.0.1:${port}/src/games/fat-fighter/index.html`;
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const waitForClip = (pattern) => page.waitForFunction(
  (expression) => new RegExp(expression).test(document.querySelector('#game').dataset.voiceClip ?? ''),
  {timeout:12000, polling: 40}, pattern
);
try {
  await page.evaluateOnNewDocument(() => {
    // Drive simulation faster than real time while keeping the actual audio clock,
    // downloads, audio decoder, and source playback untouched.
    let now = 0;
    let seq = 0;
    const frames = new Map();
    Object.defineProperty(performance,'now',{value:() => now});
    window.requestAnimationFrame = (fn) => { frames.set(++seq, fn); return seq; };
    window.cancelAnimationFrame = (id) => frames.delete(id);
    window.__voiceStep = () => {
      now += 40;
      const use = [...frames.values()];
      frames.clear();
      use.forEach((fn) => fn(now));
    };
    const timer = window.setTimeout.bind(window);
    window.setTimeout = (fn, delay, ...args) => timer(fn, delay > 500 && delay < 2800 ? 100 : delay, ...args);
    for (const Constructor of [WebGLRenderingContext, WebGL2RenderingContext]) {
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        if (Constructor?.prototype[name]) Constructor.prototype[name] = () => {};
      }
    }
    Math.random = () => .89;
  });
  await page.setViewport({ width: 1024, height: 700 });
  await page.goto(url);
  await page.click('#start-btn');
  await waitForClip('^delivery-intro-1.mp3$');
  await page.click('#voice-toggle');
  assert.equal(await page.$eval('#voice-toggle', el=>el.getAttribute('aria-pressed')), 'false');
  assert.equal(await page.$eval('#game', el=>el.dataset.voiceClip), undefined);
  await page.reload();
  assert.equal(await page.$eval('#voice-toggle', el=>el.getAttribute('aria-pressed')), 'false');
  await page.click('#voice-toggle');
  await page.click('#start-btn');
  await waitForClip('^delivery-intro-1.mp3$');

  const phase = async expect => page.waitForFunction(
    p => document.querySelector('#game').dataset.phase === p, { polling:30 }, expect);
  await phase('fight');
  await page.evaluate(() => {
    for(let t=0;t<2000 && document.querySelector('#game').dataset.phase==='fight';t++) window.__voiceStep();
  });
  await waitForClip('^delivery-lose-1.mp3$');
  await page.waitForSelector('#restart-btn',{visible:true});
  await page.click('#restart-btn');
  await waitForClip('^delivery-retry-[12].mp3$');
  await phase('fight');
  const state = await page.evaluate(() => {
    const root = document.querySelector('#game');
    for(let t=0;t<300 && root.dataset.phase==='fight';t++) {
      if(t%13===0) window.dispatchEvent(new KeyboardEvent('keydown',{ code:'ArrowUp', key:'ArrowUp' }));
      window.__voiceStep();
    }
    return root.dataset.phase;
  });
  assert.equal(state,'end');
  await waitForClip('^delivery-concede-1.mp3,delivery-win-[12].mp3$');
  await page.waitForSelector('#skip-dialogue',{visible:true});
  await page.click('#skip-dialogue');
  await waitForClip('^duvet-intro-1.mp3$');
  assert.equal(await page.$eval('#round-badge', el=>el.textContent), '2 / 21');
  assert.equal(await page.$eval('#skip-dialogue', el=>el.hidden), true);

  await page.evaluate(() => localStorage.setItem('fat-fighter.become-yourself.v1', JSON.stringify({next:20, cleared:false, look:'original', version:2})));
  for (const [index,id] of [[1,'duvet'],[2,'tomorrow'],[3,'scroll'],[4,'judge'],[5,'boba'],[6,'decoy'],
                            [7,'face'],[8,'echo'],[9,'sunk'],[10,'post'],[11,'quit'],[12,'battery'],[13,'stamps'],[14,'vending'],[15,'bowling'],
                            [16,'manual'],[17,'compare'],[18,'elevator'],[19,'eraser'],[20,'future']]) {
    await page.reload();
    await page.select('#chapter-select', String(index));
    await page.click('#start-btn');
    await waitForClip(`^${id}-intro-1.mp3$`);
  }
  assert.deepEqual(errors, []);
  console.log('All 21 intros decoded and scheduled in real Web Audio; verified defeat, retry, two-part victory, skipping, mute, and persisted mute.');
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
