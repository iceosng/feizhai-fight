import type { Vec3 } from '../../core/types';
/** Input is extended below the real image only. x and depth are normalized
 * by the unchanged width; y is normalized by the actual camera height.
 * Do not return confidence for joints estimated outside the real pixels. */
export function remapPoseMargin(raw:Vec3,confidence:number,scaleY:number){
  const mapped={...raw,y:raw.y*scaleY};
  return {raw:mapped,confidence:scaleY===1||mapped.y>=0&&mapped.y<=1?confidence:0};
}
export function poseMarginHeight(height:number){return Math.ceil(height*1.65/2)*2;}
