import {rolldown} from 'rolldown';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [output,...inputs]=process.argv.slice(2);if(!output||!inputs.length)throw Error('Usage: node scripts/real-video/low-arm-rhythm-audit.mjs OUTPUT.json REPORT.json [...]');
process.env.LOW_RHYTHM_OUTPUT=resolve(output);process.env.LOW_RHYTHM_INPUTS=JSON.stringify(inputs.map(p=>resolve(p)));
await mkdir('node_modules/.cache/gie',{recursive:true});const b=await rolldown({input:'scripts/real-video/low-arm-rhythm-audit.ts',platform:'node'});const f=resolve('node_modules/.cache/gie/low-arm-rhythm-audit.mjs');await b.write({file:f,format:'esm'});await b.close();await import(pathToFileURL(f).href);
