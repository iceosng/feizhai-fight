// Convert a consented, reviewed batch without images, names or automatic labels.
// Participant pseudonym and split are deliberately assigned by the evaluator.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {decodeStudy} from '../../src/games/fat-fighter/ValidationCollection';
import {frameSample} from '../../src/games/fat-fighter/PoseReplays';
import {createHash} from 'node:crypto';
const [input,output,group,split]=process.argv.slice(2);
if(!input||!output||!group||!/^[A-Za-z0-9_-]{1,48}$/.test(group)||!['development','validation'].includes(split))throw Error('Usage: import-study-batch FILE OUT_DIR ANONYMOUS_ID development|validation');
const batch=decodeStudy(readFileSync(input,'utf8'));
const target=resolve(output);
const manifestName=group+'-'+split+'-study-manifest.json';
const cases=[],files:{name:string;data:unknown}[]=[];
for(const [i,c] of batch.clips.entries()){
 const contentId=createHash('sha256').update(JSON.stringify(c.frames.map(f=>f.points))).digest('hex').slice(0,20);
 const trace=group+'-'+(c.profile??'full')+'-'+contentId+'.json';
 const frames=c.frames.map((f,i)=>{
   const s=f.fresh&&!f.failed?frameSample(f,i,c.width/c.height):null;
   return {t:Math.round(f.t),joints:s?.joints??null,world:s?.worldJoints??null,handIndex:s?.handIndex??null,observationTime:s?.observationTime,observationTimeInvalid:s?.observationTimeInvalid,metricExpected:s?.metricExpected??false,...(f.interrupted?{interrupted:true}:{})};
 });
 if(frames.some((r,k)=>k>0&&r.t<=frames[k-1].t))throw Error('Rounded timestamps not strictly increasing: clip '+(i+1));
 const end=frames.at(-1)!.t;
 files.push({name:trace,data:{format:'feizhai-video-pose-v1',name:trace,variant:'reviewed-batch-camera-landmarks',width:c.width,height:c.height,poseQuality:c.poseQuality,poseDelegate:c.poseDelegate,frames}});
 cases.push({trace,recording_id:contentId,group,split,profile:c.profile??'full',scope:'all',events:(c.annotations??[]).map(a=>({name:a.action,start_ms:Math.max(0,Math.round(a.at-350)),end_ms:Math.min(end,Math.round(a.at+250))}))});
}
files.push({name:manifestName,data:{description:'Manually reviewed participant batch; cue times are not labels; raw camera inference not measured.',cases}});
if(files.some(f=>existsSync(join(target,f.name)))||new Set(files.map(f=>f.name)).size!==files.length)throw Error('Refusing to overwrite or duplicate an existing trace/manifest.');
mkdirSync(target,{recursive:true});
for(const file of files)writeFileSync(join(target,file.name),JSON.stringify(file.data),{flag:'wx'});
console.log('Imported '+cases.length+' reviewed clips, all-events scope, group '+group+'; '+join(target,manifestName));
