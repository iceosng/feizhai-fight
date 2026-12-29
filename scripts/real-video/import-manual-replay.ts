/** Convert consented, manually annotated pose-lab files to event-validation
 * traces. No pixels or personal identifiers are required. Nothing is uploaded. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {basename,resolve} from 'node:path';
import {decodeReplay,frameSample,isLegAction} from '../../src/games/fat-fighter/PoseReplays';
const [input,output,group,split,complete,...options]=process.argv.slice(2);
if(!input||!output||!group||!['development','validation'].includes(split)||complete!=='--reviewed-complete')
 throw Error('Usage: import-manual-replay.ts FILE OUT_DIR PSEUDONYM development|validation --reviewed-complete [--all-events]');
const clip=decodeReplay(readFileSync(input,'utf8'));
if(clip.kind!=='camera')throw Error('Synthetic recordings cannot count as real-person data');
const attack=/^(punch_|hook_|uppercut_|slash_|kick_|knee_|stab$)/;
if(options.some(x=>x!=='--all-events'))throw Error('Unknown option');
const all=options.includes('--all-events');
const annotations=(clip.annotations??[]).filter(a=>all||attack.test(a.action));
if(!annotations.length&&(all||!clip.reviewedNoAttack))throw Error('Explicit manual attack or reviewed no-attack annotation required');
if(clip.profile==='upper'&&annotations.some(a=>isLegAction(a.action)))throw Error('Upper-mode leg action label is not an attack target');
if(new Set(annotations.map(a=>a.action+':'+a.at)).size!==annotations.length)throw Error('Duplicate action annotation');
const end=clip.frames[clip.frames.length-1].t;
const frames=clip.frames.map((f,i)=>{
 const pose=f.fresh&&!f.failed?frameSample(f,i,clip.width/clip.height):null;
 return {t:Math.round(f.t),joints:pose?.joints??null,world:pose?.worldJoints??null,handIndex:pose?.handIndex??null,observationTime:pose?.observationTime,observationTimeInvalid:pose?.observationTimeInvalid,metricExpected:pose?.metricExpected??false,...(f.interrupted?{interrupted:true}:{})};
});
if(frames.some((f,i)=>i>0&&f.t<=frames[i-1].t))throw Error('Invalid frame times after rounding');
const trace=basename(input,'.json')+'-manual.json';
const target=resolve(output);mkdirSync(target,{recursive:true});
const dest=resolve(target,trace);const manifestPath=resolve(target,basename(input,'.json')+'-manifest.json');
const data={format:'feizhai-video-pose-v1',name:trace,variant:'manual-camera-landmarks',width:clip.width,height:clip.height,poseQuality:clip.poseQuality,poseDelegate:clip.poseDelegate,frames};
const manifest={description:'Manually reviewed action peaks from camera keypoints, not video re-inference. Review every event in the selected scope and use distinct anonymized groups for validation.',
 cases:[{trace,group,split,profile:clip.profile??'full',scope:all?'all':'attack-only',events:annotations.map(a=>({name:a.action,start_ms:Math.max(0,Math.round(a.at-350)),end_ms:Math.min(Math.round(end),Math.round(a.at+250))}))}]};
writeFileSync(dest,JSON.stringify(data),{flag:'wx'});
writeFileSync(manifestPath,JSON.stringify(manifest,null,2),{flag:'wx'});
console.log(dest,manifestPath);
