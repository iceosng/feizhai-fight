// Bundle the two local diagnostics with the dependency already used by replay.mjs.
import {rolldown} from 'rolldown';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [task,...args]=process.argv.slice(2);
if(!['personal-calibration','import-manual-replay','projected-calibration','personal-session-check','import-study-batch'].includes(task))throw Error('Unknown real-video diagnostic');
const cache=resolve('node_modules/.cache/gie/'+task+'.mjs');
await mkdir(resolve('node_modules/.cache/gie'),{recursive:true});
const bundle=await rolldown({input:'scripts/real-video/'+task+'.ts',platform:'node'});
await bundle.write({file:cache,format:'esm'});await bundle.close();
process.argv=[process.argv[0],task,...args];
await import(pathToFileURL(cache).href);
