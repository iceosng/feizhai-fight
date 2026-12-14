import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const app = await createServer({server:{host:'127.0.0.1',port:5214,strictPort:true}});
await app.listen();
let browser;
try {
  browser = await puppeteer.launch({executablePath:process.env.CHROME_BIN,headless:true,pipe:true,
    args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:5214/src/games/fat-fighter/index.html');
  const rows = await page.evaluate(async () => {
    const sourcePaths = ['menu','home','market','tower','roof'].map(name=>`/score/${name}.mp3`);
    const ctx = new AudioContext({sampleRate:32000});
    const data=await Promise.all(sourcePaths.map(async path=>{
      const response=await fetch(path);
      if(!response.ok)throw Error(`HTTP ${response.status} ${path}`);
      const bytes=await response.arrayBuffer();
      const size=bytes.byteLength; // decodeAudioData takes ownership of the input ArrayBuffer.
      const buffer=await ctx.decodeAudioData(bytes);
      const row={path,size,seconds:buffer.duration,channels:buffer.numberOfChannels};
      let square=0,peak=0,jump=0;
      for(let ch=0;ch<buffer.numberOfChannels;ch++){
        const samples=buffer.getChannelData(ch);
        for(const sample of samples){
          square+=sample**2;
          peak=Math.max(peak,Math.abs(sample));
        }
        jump=Math.max(jump,Math.abs(samples[0]-samples[samples.length-1]));
      }
      return {...row,rms:Math.sqrt(square/buffer.length/buffer.numberOfChannels),peak,jump};
    }));
    await ctx.close();
    return data;
  });
  assert(rows.reduce((sum,v)=>sum+v.size,0)<1_000_000,'score fits 1 MB budget');
  const bpms=[112,134,152,121,92];
  rows.forEach((row,i)=>{
    assert(Math.abs(row.seconds-48*60/bpms[i])<.003, `${row.path}: MP3 encoder padding must not change loop period`);
    assert(row.size>64_000 && row.channels===2 && row.rms>.07 && row.rms<.13 && row.peak<.88, `${row.path}: expected stereo signal and headroom`);
    assert(row.jump<.14, `${row.path}: sudden discontinuity at loop seam`);
  });
  console.table(rows.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='number'?Number(v.toFixed(4)):v]))));
  console.log('Actual game URL served all 5 assets; Chrome WebAudio decoded exact 12-bar lengths with usable levels and seamless boundary sample checks.');
} finally {
  if(browser)await browser.close();
  await app.close();
}
