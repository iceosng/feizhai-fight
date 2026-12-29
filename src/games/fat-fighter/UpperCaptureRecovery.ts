/** A cropped portrait camera can contain a clear face and both arms yet
 * BlazePose's initial whole-person detector returns no landmarks. Try a
 * neutral bottom margin only after sustained loss, never on a tracked pose.
 * Each change is a hard boundary for the recognizer. No extra inference on
 * the same camera frame and no padding in full-body mode. */
export class UpperCaptureRecovery {
  private missingAt:number|undefined;
  private lastSwitch=-Infinity;
  padded=false;
  constructor(private readonly enabled:boolean){}
  observe(now:number,found:boolean,aspect:number):boolean {
    if(!this.enabled)return false;
    if(found){this.missingAt=undefined;return false;}
    this.missingAt??=now;
    if(this.padded&&now-this.missingAt>=1000){
      this.padded=false;this.lastSwitch=now;this.missingAt=now;return true;
    }
    if(!this.padded&&aspect>0&&aspect<=1.15&&now-this.missingAt>=200&&now-this.lastSwitch>=2000){
      this.padded=true;this.lastSwitch=now;this.missingAt=now;return true;
    }
    return false;
  }
  // A camera rotation must not keep the portrait input transformation.
  beforeFrame(aspect:number):boolean {
    if(this.padded&&(!Number.isFinite(aspect)||aspect<=0||aspect>1.15)){
      this.padded=false;this.missingAt=undefined;return true;
    }
    return false;
  }
  interrupt(){this.missingAt=undefined;}
}
