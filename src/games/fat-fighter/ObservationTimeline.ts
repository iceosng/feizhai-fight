/** Media source time is a second clock, not an event timestamp.
 * A presented frame is still delivered only once by the frame pump.
 * Keep invalid metadata distinct from a legacy browser with no metadata.
 */
export type PresentedObservation={mediaTime:number;presentedFrames:number};
export type ObservationTime={at?:number;invalid?:boolean;discontinuity?:boolean};
export class ObservationTimeline {
  private prior?:{at:number;wall:number;frame:number};
  reset(){this.prior=undefined;}
  observe(wall:number,meta?:PresentedObservation):ObservationTime {
    if(!meta){this.reset();return {};}
    const at=Math.round(meta.mediaTime*1000);
    const frame=meta.presentedFrames;
    if(!Number.isFinite(wall)||!Number.isSafeInteger(at)||at<0||!Number.isSafeInteger(frame)||frame<0){
      this.reset();return {invalid:true};
    }
    const old=this.prior;
    this.prior={at,wall,frame};
    if(!old)return {at};
    const sourceGap=at-old.at,wallGap=wall-old.wall;
    // A source seek/reset or real long unobserved interval cannot join
    // old geometry even when browser callbacks arrive close together.
    if(sourceGap<0||frame<old.frame||sourceGap>=180||wallGap>=180)return {invalid:true,discontinuity:true};
    // Some cameras quantize mediaTime. Keep ordinary wall-clock recognition,
    // but never treat duplicate/implausible time metadata as leg proof.
    if(sourceGap<=0||frame<=old.frame||wallGap<=0||Math.abs(sourceGap-wallGap)>75)return {invalid:true};
    return {at};
  }
}
