import type {BodyFrame} from './BodyRecognition';
type Arms=NonNullable<BodyFrame['upperArms']>;
const sides=['left','right'] as const;
/** Diagnostic presentation only. A high wrist confidence does not imply
 * an admissible metric arm observation; don't equate either with a hit. */
export function upperArmDiagnosticText(arms:Arms,fresh=true){
  if(!fresh)return "本帧未更新：不把上一次3D证据当作当前证据";
  return sides.map(side=>{
    const a=arms[side],name=side==='left'?'左臂':'右臂';
    if(a.geometry==='missing')return name+'：本帧3D证据不足';
    if(a.geometry==='legacy'||!a.geometry)return name+'：无3D证据记录';
    if(!a.tracking)return name+'：有3D证据，跟踪未稳定';
    return name+(a.returnRequired?'：有3D证据，需回位':'：有3D证据，已回位');
  }).join('；');
}
export function upperArmDiagnosticHint(arms:Arms){
  const missing=sides.filter(s=>arms[s].geometry==='missing').map(s=>s==='left'?'左臂':'右臂');
  if(missing.length)return missing.join('和')+'的本帧3D判招证据不足，手腕置信度高也可能漏招。保持双手入镜，稍微远离镜头、避免遮挡，再慢慢试拳。';
  const returning=sides.filter(s=>arms[s].geometry==='measured'&&arms[s].returnRequired).map(s=>s==='left'?'左手':'右手');
  if(returning.length)return returning.join('和')+'还需要回位。轻轻收回胸前、短暂停稳，再做下一次动作；不需要用力击打。';
  return undefined;
}
