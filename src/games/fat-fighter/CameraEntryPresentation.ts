import type { BodyFrame } from './BodyRecognition';
/** The setup dialog must not equate a usable arm channel with a complete
 * full-body pose. It retains the intentional option to enter with punches
 * only, and does not alter capture/recognition/admission or combat scores. */
export function cameraEntryPresentation(mode:string,canStart:boolean,legs:BodyFrame['legs']|undefined){
 const capability=!canStart?'waiting':mode==='body'?(legs==='ready'?'full':'arm-only'):mode==='upper'?'upper':'hands';
 const label=capability==='waiting'?'先进入擂台，识别后开打':capability==='arm-only'?'仅用拳击开打（腿脚未就绪）':'准备好了，开打';
 const prefix=capability==='arm-only'?'全身模式当前仅拳击可用；腿招和体感走动暂不可用。':'';
 return {capability,label,prefix};
}
