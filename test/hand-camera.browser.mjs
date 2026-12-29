// Browser integration with the real MediaPipe models; a recorded frame source
// replaces the webcam only. Fixtures: mediapipe-assets/right_hands.jpg, fist.jpg and pose.jpg.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const fixtures = process.env.HAND_FIXTURES;
if (!fixtures) throw new Error('Set HAND_FIXTURES to a directory with right_hands.jpg, fist.jpg and pose.jpg.');
const photos = {};
for (const name of ['right_hands', 'fist', 'pose']) photos[name] = 'data:image/jpeg;base64,' + (await readFile(join(fixtures, name + '.jpg'))).toString('base64');
const app = await preview({ preview:{ host:'127.0.0.1', port:5197, strictPort:true } });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', headless:true, pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
try {
  await page.setViewport({width:1120,height:780});
  await page.evaluateOnNewDocument((photos) => {
    // This fixture's explicitly virtual RAF clock cannot be mixed with the
    // browser-native video callback clock. Test the legacy fallback here;
    // native presented-frame cadence is covered by pose-frame-pump.browser.
    Object.defineProperty(HTMLVideoElement.prototype,'requestVideoFrameCallback',{configurable:true,value:undefined});
    Object.defineProperty(HTMLVideoElement.prototype,'cancelVideoFrameCallback',{configurable:true,value:undefined});
    // Software WebGL can take over 180 ms for one frame in headless CI.
    // Replay at a fixed virtual cadence so the model output, not the machine's
    // scheduling jitter, drives classification. This isn't a speed test.
    const animationFrame = window.requestAnimationFrame.bind(window);
    let lastReal = -1;
    let replayTime = 0;
    window.requestAnimationFrame = (callback) => animationFrame((real) => {
      if (real !== lastReal) {
        replayTime += 32;
        lastReal = real;
      }
      callback(replayTime);
    });
    window.handDots = 0;
    const arc = CanvasRenderingContext2D.prototype.arc;
    CanvasRenderingContext2D.prototype.arc = function(...args) {
      if (this.canvas.id === 'skeleton-canvas') window.handDots++;
      return arc.apply(this, args);
    };
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function(...args) {
      if (this.canvas.id === 'skeleton-canvas' && window.handDots) {
        window.handLastDots = window.handDots;
        window.handDots = 0;
      }
      return clear.apply(this, args);
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 480;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(15);
      const track = stream.getVideoTracks()[0];
      let image, cropScale = 1, flip = false, shiftX = 0, shiftY = 0;
      window.loadHandPhoto = async (name, opts = {}) => {
        const next = new Image();
        next.src = photos[name];
        await next.decode();
        image = next;
        cropScale = opts.scale ?? 1;
        flip = opts.flip ?? false;
        shiftX = opts.dx ?? 0;
        shiftY = opts.dy ?? 0;
        window.handLastDots = 0;
      };
      window.lastCameraTrack = track;
      await window.loadHandPhoto(document.querySelector('#game').dataset.mode === 'body' ? 'pose' : 'right_hands');
      const timer = setInterval(() => {
        if (track.readyState === 'ended') { clearInterval(timer); return; }
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 640, 480);
        const scale = Math.min(620 / image.width, 458 / image.height) * cropScale;
        const w = image.width * scale, h = image.height * scale;
        ctx.save();
        ctx.translate(320 + shiftX, 240 + shiftY);
        ctx.scale(flip ? -1 : 1, 1);
        ctx.drawImage(image, -w/2, -h/2, w, h);
        ctx.restore();
      }, 65);
      return stream;
    };
  }, photos);
  await page.goto('http://127.0.0.1:5197/src/games/fat-fighter/index.html');
  await page.click('#open-training');
  await page.click('[data-training-mode="hand"]');
  await page.click('#training-camera');
  const repeats = Number(process.env.HAND_BROWSER_REPEATS ?? 1);
  if (!Number.isInteger(repeats) || repeats < 1) throw new Error('Invalid HAND_BROWSER_REPEATS.');
  for (let i = 0; i < repeats; i++) {
    const opts = { scale: 0.82 + i % 4 * 0.055, flip: i % 2 === 1, dx: [0, 14, -14, 6, -6][i % 5], dy: i % 3 * 6 - 6 };
    await page.waitForFunction(() => typeof window.loadHandPhoto === 'function'
      && !document.querySelector('#training-camera-slot').hidden, {timeout:35000});
    await page.evaluate(opts => window.loadHandPhoto('right_hands', opts), opts);
    await page.waitForFunction(() => document.querySelector('#training-hand-status').textContent === '左手张开 · 右手张开'
      && window.handLastDots === 42, {timeout:30000});
    await page.evaluate(opts => window.loadHandPhoto('fist', opts), opts);
    await page.waitForFunction(() => document.querySelector('#training-hand-status').textContent.match(/未张开|看不清/)
      && window.handLastDots === 21, {timeout:25000});
    assert.equal(await page.$eval('#practice-result', el => el.hidden), true);
    console.log(`Browser photo trial ${i + 1}/${repeats}: 42 open-hand points, no false pinch or jab on fist.`);
  }
  await page.evaluate(() => { window.handTrack = window.lastCameraTrack; });
  await page.click('[data-training-mode="body"]');
  assert.equal(await page.evaluate(() => window.handTrack.readyState), 'ended');
  await page.click('#training-camera');
  await page.waitForFunction(() => !document.querySelector('#training-body-status').hidden
    && !document.querySelector('#training-camera-slot').hidden && window.handLastDots > 8 && window.handLastDots <= 17,
    {timeout:35000});
  assert.equal(await page.$eval('#training-hand-status', el => el.hidden), true);
  console.log('Switching to Pose Landmarker closed the hand stream and showed only the body skeleton.');
  await page.click('#training-exit');
  assert.equal(await page.$eval('#webcam', video => video.srcObject), null);
  assert.deepEqual(errors, []);
  console.log('Camera stopped on exit.');
} catch (error) {
  console.error(await page.$eval('#training-hand-status', el => el.textContent).catch(() => 'no UI'),
    await page.evaluate(() => window.handLastDots).catch(() => null), errors);
  throw error;
} finally {
  await browser.close();
  app.httpServer.closeAllConnections?.();
  await new Promise(resolve => app.httpServer.close(resolve));
}
