import type {PoseSample} from '../src/core/runtime/HumanRuntime';
import {profileFoldedSupportProof,profileFoldedSupportWindow} from '../src/games/fat-fighter/ProfileStraightCue';
import type {strict as Assert} from 'node:assert';
// DVIDS 643035, side-on seated rowing; real presented pixels from phase109,
// run 1, four distinct source PTS. Coordinates stored at six decimal places.
// Development regression, not an independent release-accuracy sample.
const rows = [
 {pts:1969,wall:1933.3,
  joints:{"left_shoulder":{"raw":{"x":0.675673,"y":0.421633,"z":-0.195869},"confidence":0.998697},"right_shoulder":{"raw":{"x":0.657328,"y":0.394582,"z":0.079693},"confidence":0.996399},"left_hip":{"raw":{"x":0.670502,"y":0.669002,"z":-0.097974},"confidence":0.996469},"right_hip":{"raw":{"x":0.655511,"y":0.636833,"z":0.098153},"confidence":0.994764},"left_knee":{"raw":{"x":0.578336,"y":0.580305,"z":-0.170858},"confidence":0.609928},"right_knee":{"raw":{"x":0.568364,"y":0.542422,"z":0.097686},"confidence":0.336327},"left_wrist":{"raw":{"x":0.555471,"y":0.544806,"z":-0.217189},"confidence":0.830694},"right_wrist":{"raw":{"x":0.539296,"y":0.40221,"z":0.061503},"confidence":0.485864}},
  world:{"left_shoulder":{"raw":{"x":0.040339,"y":-0.371574,"z":-0.23283},"confidence":0.998697},"right_shoulder":{"raw":{"x":-0.022518,"y":-0.47563,"z":0.044273},"confidence":0.996399},"left_hip":{"raw":{"x":0.036299,"y":0.035552,"z":-0.106462},"confidence":0.996469},"right_hip":{"raw":{"x":-0.037026,"y":-0.035978,"z":0.106907},"confidence":0.994764},"left_knee":{"raw":{"x":-0.269571,"y":-0.151775,"z":-0.207158},"confidence":0.609928},"right_knee":{"raw":{"x":-0.31076,"y":-0.195176,"z":0.102422},"confidence":0.336327},"left_wrist":{"raw":{"x":-0.288619,"y":-0.181966,"z":-0.272233},"confidence":0.830694},"right_wrist":{"raw":{"x":-0.405164,"y":-0.420101,"z":0.059425},"confidence":0.485864}}},
 {pts:2002,wall:1949.9,
  joints:{"left_shoulder":{"raw":{"x":0.663332,"y":0.419607,"z":-0.191175},"confidence":0.998704},"right_shoulder":{"raw":{"x":0.646884,"y":0.395101,"z":0.083182},"confidence":0.996274},"left_hip":{"raw":{"x":0.670821,"y":0.668601,"z":-0.09674},"confidence":0.996259},"right_hip":{"raw":{"x":0.658072,"y":0.643781,"z":0.096901},"confidence":0.994218},"left_knee":{"raw":{"x":0.580349,"y":0.586315,"z":-0.155017},"confidence":0.637283},"right_knee":{"raw":{"x":0.572431,"y":0.547799,"z":0.116969},"confidence":0.326982},"left_wrist":{"raw":{"x":0.543419,"y":0.546421,"z":-0.207958},"confidence":0.829974},"right_wrist":{"raw":{"x":0.540692,"y":0.45775,"z":0.067735},"confidence":0.456054}},
  world:{"left_shoulder":{"raw":{"x":-0.015517,"y":-0.382599,"z":-0.224474},"confidence":0.998704},"right_shoulder":{"raw":{"x":-0.049746,"y":-0.473888,"z":0.047149},"confidence":0.996274},"left_hip":{"raw":{"x":0.030968,"y":0.033615,"z":-0.10488},"confidence":0.996259},"right_hip":{"raw":{"x":-0.031757,"y":-0.034078,"z":0.105312},"confidence":0.994218},"left_knee":{"raw":{"x":-0.271972,"y":-0.139386,"z":-0.18526},"confidence":0.637283},"right_knee":{"raw":{"x":-0.30605,"y":-0.194651,"z":0.112132},"confidence":0.326982},"left_wrist":{"raw":{"x":-0.357372,"y":-0.178482,"z":-0.250223},"confidence":0.829974},"right_wrist":{"raw":{"x":-0.412905,"y":-0.363637,"z":0.058371},"confidence":0.456054}}},
 {pts:2035,wall:1983.3,
  joints:{"left_shoulder":{"raw":{"x":0.652678,"y":0.420945,"z":-0.131641},"confidence":0.998666},"right_shoulder":{"raw":{"x":0.626895,"y":0.407835,"z":0.07368},"confidence":0.996307},"left_hip":{"raw":{"x":0.670818,"y":0.654243,"z":-0.072953},"confidence":0.996408},"right_hip":{"raw":{"x":0.6548,"y":0.643934,"z":0.07302},"confidence":0.994575},"left_knee":{"raw":{"x":0.590813,"y":0.572673,"z":-0.162241},"confidence":0.655291},"right_knee":{"raw":{"x":0.573987,"y":0.546666,"z":0.048512},"confidence":0.348047},"left_wrist":{"raw":{"x":0.570341,"y":0.556708,"z":-0.173753},"confidence":0.807295},"right_wrist":{"raw":{"x":0.5248,"y":0.488248,"z":0.024933},"confidence":0.449917}},
  world:{"left_shoulder":{"raw":{"x":-0.046427,"y":-0.387243,"z":-0.173857},"confidence":0.998666},"right_shoulder":{"raw":{"x":-0.134504,"y":-0.441735,"z":0.053444},"confidence":0.996307},"left_hip":{"raw":{"x":0.033299,"y":0.026473,"z":-0.092511},"confidence":0.996408},"right_hip":{"raw":{"x":-0.03408,"y":-0.02691,"z":0.092907},"confidence":0.994575},"left_knee":{"raw":{"x":-0.266304,"y":-0.155271,"z":-0.181535},"confidence":0.655291},"right_knee":{"raw":{"x":-0.309052,"y":-0.189486,"z":0.05943},"confidence":0.348047},"left_wrist":{"raw":{"x":-0.307952,"y":-0.170959,"z":-0.200672},"confidence":0.807295},"right_wrist":{"raw":{"x":-0.481853,"y":-0.294413,"z":0.051142},"confidence":0.449917}}},
 {pts:2069,wall:2016.6,
  joints:{"left_shoulder":{"raw":{"x":0.623634,"y":0.426725,"z":-0.136589},"confidence":0.998705},"right_shoulder":{"raw":{"x":0.625348,"y":0.410173,"z":0.078045},"confidence":0.996394},"left_hip":{"raw":{"x":0.671205,"y":0.653512,"z":-0.075586},"confidence":0.996395},"right_hip":{"raw":{"x":0.657777,"y":0.638044,"z":0.075714},"confidence":0.994626},"left_knee":{"raw":{"x":0.581661,"y":0.56402,"z":-0.104873},"confidence":0.671658},"right_knee":{"raw":{"x":0.578963,"y":0.538189,"z":0.094748},"confidence":0.331993},"left_wrist":{"raw":{"x":0.497481,"y":0.543307,"z":-0.059866},"confidence":0.792999},"right_wrist":{"raw":{"x":0.533653,"y":0.450429,"z":0.145},"confidence":0.420021}},
  world:{"left_shoulder":{"raw":{"x":-0.183702,"y":-0.374943,"z":-0.183091},"confidence":0.998705},"right_shoulder":{"raw":{"x":-0.145963,"y":-0.428472,"z":0.071184},"confidence":0.996394},"left_hip":{"raw":{"x":0.009989,"y":0.02314,"z":-0.093196},"confidence":0.996395},"right_hip":{"raw":{"x":-0.011037,"y":-0.023514,"z":0.093605},"confidence":0.994626},"left_knee":{"raw":{"x":-0.303483,"y":-0.158875,"z":-0.140009},"confidence":0.671658},"right_knee":{"raw":{"x":-0.307596,"y":-0.193718,"z":0.095829},"confidence":0.331993},"left_wrist":{"raw":{"x":-0.573477,"y":-0.200687,"z":-0.084244},"confidence":0.792999},"right_wrist":{"raw":{"x":-0.484972,"y":-0.378109,"z":0.153945},"confidence":0.420021}}}
] as const;
type Window=Parameters<typeof profileFoldedSupportWindow>[0];
const dummy={elbow:150,projected:160,reach:1,forward:.8,x:.9,y:.5};
function sampleOf(i:number):PoseSample {
 const r=rows[i];return {source:'real-row-proof',timestamp:r.wall,frame:i,observationTime:r.pts,joints:structuredClone(r.joints),worldJoints:structuredClone(r.world),imageAspect:854/480} as unknown as PoseSample;
}
function proof(s:PoseSample,side:'left'|'right'='left'){
 const hip=(s.joints.left_hip.raw.y+s.joints.right_hip.raw.y)/2;
 const shoulder=(s.joints.left_shoulder.raw.y+s.joints.right_shoulder.raw.y)/2;
 return profileFoldedSupportProof(s,side,hip,hip-shoulder);
}
export function runPhase110FoldedSupport(assert:typeof Assert){
 const make=():Window=>rows.map((r,i)=>({at:r.wall,sourceAt:r.pts,sourceInvalid:false,arms:{left:dummy},foldedSupport:{left:proof(sampleOf(i))}}));
 assert(make().every(x=>x.foldedSupport.left),'actual low wrist and folded thigh across four real observations');
 assert(profileFoldedSupportWindow(make(),'left'));
 assert(!profileFoldedSupportWindow(make(),'right'));
 const mutate=(i:number,patch:Partial<Window[number]>)=>make().map((f,j)=>i===j?{...f,...patch}:f);
 for(let i=0;i<4;i++){
  assert(!profileFoldedSupportWindow(mutate(i,{sourceInvalid:true}),'left'));
  assert(!profileFoldedSupportWindow(mutate(i,{sourceAt:undefined}),'left'));
  assert(!profileFoldedSupportWindow(mutate(i,{arms:{}}),'left'));
  assert(!profileFoldedSupportWindow(mutate(i,{foldedSupport:{right:true}}),'left'));
  const s=sampleOf(i);s.joints.left_knee.confidence=.49;assert(!proof(s));
  const w=sampleOf(i);w.worldJoints!.left_knee.confidence=.49;assert(!proof(w));
  const o=sampleOf(i);o.joints.right_knee.confidence=.01;o.worldJoints!.right_knee.confidence=.01;assert(proof(o),'opposite knee missing is not evidence, nor required');
  const stand=sampleOf(i);stand.joints.left_knee.raw.y=stand.joints.left_hip.raw.y+.15;assert(!proof(stand));
  const wrist=sampleOf(i);wrist.joints.left_wrist.raw.y=wrist.joints.left_shoulder.raw.y;assert(!proof(wrist));
  const planar=sampleOf(i);planar.worldJoints!.left_knee.raw={...planar.worldJoints!.left_hip.raw};assert(!proof(planar));
  const reflect=sampleOf(i);for(const p of Object.values(reflect.joints))p.raw.x=1-p.raw.x;for(const p of Object.values(reflect.worldJoints!))p.raw.x=-p.raw.x;assert(proof(reflect));
  const unknown=sampleOf(i);unknown.worldJoints=undefined;assert(!proof(unknown));
 }
 assert(!profileFoldedSupportWindow(make().slice(1),'left'));
 assert(!profileFoldedSupportWindow(mutate(2,{sourceAt:rows[1].pts}),'left'));
 assert(!profileFoldedSupportWindow(mutate(2,{at:rows[1].wall+110}),'left'));
 assert(!profileFoldedSupportWindow(mutate(3,{sourceAt:rows[3].pts+100}),'left'));
 // Small common translation/scale should not change the anatomy. A raised
 // wrist or a standing projected knee never qualifies under these variants.
 for(let k=0;k<240;k++){
  const s=sampleOf(k%4),scale=.90+(k%21)*.01,dy=(k%11-5)*.003;
  for(const p of Object.values(s.joints))p.raw.y=.5+(p.raw.y-.5)*scale+dy;
  for(const p of Object.values(s.worldJoints!)){p.raw.x*=scale;p.raw.y*=scale;p.raw.z*=scale}
  assert(proof(s));
  s.joints.left_knee.raw.y=s.joints.left_hip.raw.y+.15;assert(!proof(s));
 }
 console.log('phase110 folded thigh: four real geometry observations, clock/visibility/opposite-side controls, 240 transform+standing pairs');
}
