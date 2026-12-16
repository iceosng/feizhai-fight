import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(),'fat-fighter-audio-vite.'));
const app = await createServer({
  cacheDir,
  server: { host:'127.0.0.1', port:0 },
});
let browser;
try {
  await app.listen();
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    headless:true, pipe:true, args:['--no-sandbox','--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  await page.goto(app.resolvedUrls.local[0]);
  await page.evaluate(async () => {
    const { FighterAudio } = await import('/src/games/fat-fighter/FighterAudio.ts');
    const host = document.createElement('div'), button = document.createElement('button');
    button.textContent = 'Enable test audio'; host.append(button); document.body.prepend(host);
    localStorage.setItem('fat-fighter.mix.v1','{"music":0,"effects":1}');
    const audio = new FighterAudio(host);
    Object.assign(window,{audio, audioStarts:[]});
    const native = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      if (this.context === audio.context()) window.audioStarts.push(this.buffer.duration);
      return native.apply(this,args);
    };
  });
  await page.click('button');
  await page.waitForFunction(() => window.audio.context()?.state === 'running');
  const res = await page.evaluate(async () => {
    const audio = window.audio;
    // Warm each real decoded sample; short synchronous bursts are what saturate the mixer.
    const sounds = ['step','click','stamp','whiff','hit','heavy','shield','guard','parry','evade','success','defeat','windup','unblockable'];
    await Promise.all(sounds.map(async name => {
      const buffer = await audio.load('fx',name);
      if (!buffer.length) throw Error(name + ' did not decode');
    }));
    const before=window.audioStarts.length;
    for (const name of sounds.slice(0,-2)) audio.play(name,1,0,1,4);
    const ordinary=window.audioStarts.length-before;
    audio.play('windup');
    const normalWarning=window.audioStarts.length-before-ordinary;
    audio.play('unblockable');
    return {ordinary,normalWarning,total:window.audioStarts.length-before};
  });
  assert.equal(res.normalWarning,1,'ordinary cues must not exhaust the warning slots');
  assert.equal(res.total-res.ordinary-res.normalWarning,1,'unblockable cue needs a reserved slot too');
  assert.equal(res.total,12,'mixer voice cap must remain 12');
  console.log('PASS: both warning cues start during a saturated audio burst, with at most 12 voices');
} finally {
  if (browser) await browser.close();
  await app.close();
  await rm(cacheDir,{force:true,recursive:true});
}
