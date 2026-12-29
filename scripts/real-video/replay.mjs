import {rolldown} from 'rolldown';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const folder=process.argv[2]||'video-replay-results';
process.env.VIDEO_EVAL_DIR=resolve(folder);
// Optional explicitly identified preflight mirrors the browser fixture's
// 24 held setup frames and watchdog. Keep those setup frames outside the
// counted source timeline; never describe the held frames as real data.
const preflight=process.argv.find(v=>v.startsWith('--preflight-trace='));
const frame=process.argv.find(v=>v.startsWith('--preflight-frame='));
if(frame&&!preflight)throw new Error('--preflight-frame requires --preflight-trace');
if(preflight&&process.argv.includes('--baseline'))throw new Error('Use a metric warm preflight or a cold legacy baseline, not both');
if(preflight)process.env.VIDEO_PREFLIGHT_TRACE=resolve(preflight.slice('--preflight-trace='.length));
if(frame)process.env.VIDEO_PREFLIGHT_FRAME=frame.slice('--preflight-frame='.length);
if(process.argv.includes('--diagnostics'))process.env.VIDEO_DIAGNOSTICS='1';
if(process.argv.includes('--baseline'))process.env.VIDEO_EVIDENCE='0';
const cache=resolve('node_modules/.cache/gie/real-video.mjs');
await mkdir(resolve('node_modules/.cache/gie'),{recursive:true});
const bundle=await rolldown({input:'scripts/real-video/replay.ts',platform:'node'});
await bundle.write({file:cache,format:'esm'});
await bundle.close();await import(pathToFileURL(cache).href);
