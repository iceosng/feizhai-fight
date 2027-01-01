import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { BodyFrame } from './BodyRecognition';
import { BODY_SIDES, bodyPointVisible } from './BodyLegs';
import type { PoseProfile } from './PoseProfile';

export interface CameraFraming {
  ready: boolean;
  reason: 'unstable-subject'|'invalid-full-geometry'|'horizontal-stance'|'empty'|'shoulders'|'hips'|'face'|'wrists'|'one-arm'|'arm-return'|'arm-warm'|'distance'|'side-view'|'steadiness'|'low-fps'|'ready';
  text: string;
}

/** Interpret the actual capture, not the virtual hips added to upper-body rendering. */
export function cameraFraming(profile:PoseProfile, sample:PoseSample|null, frame:BodyFrame, aspect?:number, fullCropWaiting=false):CameraFraming {
  const result=(reason:CameraFraming['reason'],text:string,ready=false):CameraFraming=>({reason,text,ready});
  const upper=profile==='upper';
  if(frame.discontinuity)return result('unstable-subject',frame.discontinuity==='peripheral'?'识别到了画面边缘的小幅人体。请让玩家回到中央，避免旁人干扰。':'追踪位置突然变化。请保持画面中只有一位玩家，站稳或坐稳，识别稳定后继续。');
  if(!upper&&fullCropWaiting)return result('hips','已看到人体，但实验裁剪还没拍清完整双腿。请站直并后退，让双膝和脚踝都入镜后再开打，或选择上半身模式。');
  if(!sample)return result('empty',upper?'没看到人。坐稳或站稳，把脸和双肩移到画面中央。':'没看到人。正对镜头站稳，把身体移到画面中央。');
  if(!upper&&frame.closeFullCrop)return result('invalid-full-geometry','全身模式没拍清双脚。请后退，让头、髋、双膝和双脚都入镜；坐着打拳可以选择上半身模式。');
  if(!upper&&frame.invalidFullGeometry)return result('invalid-full-geometry','没有可靠的直立全身姿势。请正对镜头站稳，确保脸、髋部、双膝和双脚都入镜，避免遮挡。');
  if(!upper&&frame.supportedHorizontal)return result('horizontal-stance','检测到身体横向支撑姿势。请站起来，双脚着地、双手抬到胸前，再继续全身格斗。');
  const j=sample.joints;
  if(!BODY_SIDES.every(side=>bodyPointVisible(j[`${side}_shoulder`],upper ? .50 : .36))){
    return result('shoulders','双肩没拍全。把身体移到中央，或把镜头拉远一点。');
  }
  if(!upper&&!BODY_SIDES.every(side=>bodyPointVisible(j[`${side}_hip`],.36))){
    return result('hips','全身模式还需要髋部。后退一步，或把镜头稍微往下调。只想打拳可改用上半身模式。');
  }
  if(upper&&!bodyPointVisible(j.nose,.42))return result('face','脸没拍清。抬一点镜头，正对摄像头，别遮住脸。');
  // Compare lengths in image-height units, not width-normalized x alone.
  // Far silhouettes can have high landmark confidence but unreliable depth
  // and elbow geometry. At the setup screen tell players how to fix framing.
  // This is an advisory/entry check; never change combat event scores.
  if(sample.metricExpected&&aspect&&Number.isFinite(aspect)&&aspect>0){
    const l=j.left_shoulder.raw,r=j.right_shoulder.raw;
    const shoulderSpan=Math.hypot((l.x-r.x)*aspect,l.y-r.y);
    const shoulderY=(l.y+r.y)*.5;
    const centerX=(l.x+r.x)*.5;
    // A tiny face plus a tiny shoulder/head projection near the outside
    // quarter can be a background person or a reflection. This is framing
    // evidence, not identity recognition. Do not gate normal centered
    // full-body framing, a clearly sized side view, or a close edge lean.
    const facial=[j.left_ear,j.right_ear,j.left_eye,j.right_eye,j.nose];
    if((centerX<.28||centerX>.72)&&shoulderSpan<.14&&facial.every(p=>p&&bodyPointVisible(p,.50))){
      const [le,re,ley,rey,nose]=facial.map(p=>p.raw);
      const faceWidth=Math.hypot((le.x-re.x)*aspect,le.y-re.y);
      const faceHeight=Math.abs(nose.y-(ley.y+rey.y)*.5);
      const headToShoulder=Math.hypot((nose.x-centerX)*aspect,nose.y-shoulderY);
      if(faceWidth<.06&&faceHeight<.025&&headToShoulder<.10){
        return result('distance','画面边上的人体太小，可能是旁人或镜中倒影。请让玩家回到中央，避开镜面，让脸和双肩拍清。');
      }
    }
    // Do not treat an independently corroborated profile strike as a
    // generic near-edge or side-view error. The pose recognizer has already
    // checked fresh face/shoulder/near arm geometry and source time. Only
    // the measured strike/contact interval can use the exception.
    if(upper&&frame.observedProfileStrike&&frame.ready&&frame.visible)return result('one-arm','已确认侧身直拳；另一只手请保持入镜。',true);
    const world=sample.worldJoints;
    if(world&&bodyPointVisible(j.nose,.42)){
      const wl=world.left_shoulder,wr=world.right_shoulder;
      const x=wl.raw.x-wr.raw.x,z=wl.raw.z-wr.raw.z;
      const axis=Math.hypot(x,z);
      const faceOffset=Math.abs(j.nose.raw.x-(l.x+r.x)*.5)*aspect;
      // A full profile hides the far glove even from a sharp close camera.
      // Do not tell that person to move closer; ask them to turn instead.
      if(wl.confidence>=.45&&wr.confidence>=.45&&axis>.12&&Math.abs(x)/axis<.40&&faceOffset>.045
        &&shoulderSpan<.12)return result('side-view','身体太侧了。稍微转向镜头，让两肩和两只拳都拍清（不用完全正面）。');
    }
    const extent=upper?shoulderY-j.nose.raw.y:
      (j.left_hip.raw.y+j.right_hip.raw.y)*.5-shoulderY;
    const tooSmall=upper?shoulderSpan<.115&&extent<.105:
      shoulderSpan<.10&&extent<.155;
    if(tooSmall)return result('distance',upper
      ?'你离镜头有点远。靠近摄像头，让脸、肩膀和前臂占画面更大位置。'
      :'你在画面里太小了。靠近一点，让全身占画面高度约三分之二，同时双脚不出画。');
  }
  const armVisible=(side:'left'|'right')=>bodyPointVisible(j[`${side}_wrist`],upper ? .45 : .43)
    && (!upper||bodyPointVisible(j[`${side}_elbow`],.41));
  const armCount=BODY_SIDES.filter(armVisible).length;
  if(!armCount)return result('wrists',upper?'手肘或手腕没拍到。镜头稍微朝下或坐远一点，把脸放在画面上半部，双手抬到胸前。':'没看清手腕。把双手放在胸口前，别让手腕出画。');
  if(!frame.ready||!frame.visible)return result('steadiness','位置基本合适。正对镜头、保持不动，等识别稳定。');
  // Global game readiness can mean stable face/torso only. Keep the
  // existing entry gate as-is; show which anatomical arm has fresh
  // observed elbow/wrist tracking and which needs a neutral return.
  if(upper&&frame.upperArms){
    const status=(side:'left'|'right')=>{
      const name=side==='left'?'左手':'右手',a=frame.upperArms![side];
      return !armVisible(side)?name+'：手肘或手腕没拍清':
        a.returnRequired?name+'：先收回到胸前准备姿势':
        !a.tracking?name+'：保持入镜，稍稳一下':name+'：已跟踪';
    };
    const text=status('left')+'；'+status('right')+'。';
    if(armCount===1)return result('one-arm','已看清一侧手肘和手腕。'+text,true);
    if(BODY_SIDES.some(side=>frame.upperArms![side].returnRequired))return result('arm-return','上半身已入镜。'+text,true);
    if(BODY_SIDES.some(side=>!frame.upperArms![side].tracking))return result('arm-warm','上半身已入镜。'+text,true);
    return result('ready','上半身已入镜：'+text+'可以开打。',true);
  }
  // Full mode can retain an arm channel while the legs are temporarily
  // occluded. Do not imply that kicks or jumps are ready just because the
  // torso is ready. This is an advisory only, not a new hit threshold.
  const legsSeen=upper||BODY_SIDES.every(side=>[j[`${side}_knee`],j[`${side}_ankle`]].every(p=>!!p&&bodyPointVisible(p,.50)));
  const legHint=legsSeen?'':' 双膝或脚踝没拍清，暂时不要踢腿或跳跃；请后退或调整镜头，等腿脚入镜。';
  if(armCount===1)return result('one-arm',upper?'已看清一侧手肘和手腕。可以开打；想用双拳和格挡，把另一只手也放回画面。':'已看清一只手。可以开打；想用双拳和格挡，把另一只手腕也放回画面。'+legHint,true);
  return result('ready',upper?'上半身已入镜：能看到脸、肩、手肘和手腕，可以开打。':'双肩、髋部和手腕已入镜，可以开打。'+legHint,true);
}

/** A rate warning never overrides a more specific pose correction or prevents
 * a player from starting. The game still enforces its ordinary frame gates. */
export function withCaptureCadence(framing:CameraFraming,slow:boolean):CameraFraming{
  return slow&&framing.reason==='ready'&&framing.ready
    ?{reason:'low-fps',ready:true,text:'实际识别帧率偏低，快拳可能漏判。增加光线、关闭占用相机或高负载的程序；先用较慢动作。'}
    :framing;
}
