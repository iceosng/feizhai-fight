// Usage: node scripts/real-video/browser-clock-audit.mjs REPORT.json OUTPUT.json
import {rolldown} from 'rolldown';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error('Expected a browser pixel benchmark report and output path');
process.env.POSE_CLOCK_INPUT=resolve(input);process.env.POSE_CLOCK_OUTPUT=resolve(output);
await mkdir('node_modules/.cache/gie',{recursive:true});
const bundle=await rolldown({input:'scripts/real-video/browser-clock-audit.ts',platform:'node'});
const file=resolve('node_modules/.cache/gie/browser-clock-audit.mjs');
await bundle.write({file,format:'esm'});await bundle.close();await import(pathToFileURL(file).href);
