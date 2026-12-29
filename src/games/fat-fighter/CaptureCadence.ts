/** Advisory effective observation rate, measured on actually delivered
 * video frames; never changes attack scores, readiness or capture timing. */
export class CaptureCadence {
  private frames:number[]=[];
  private slow=false;
  reset(){this.frames=[];this.slow=false;}
  update(now:number,fresh:boolean,interrupted=false){
    if(interrupted){this.reset();return this.slow;}
    if(!fresh||!Number.isFinite(now))return this.slow;
    const last=this.frames[this.frames.length-1];
    if(last!==undefined&&now<=last)return this.slow;
    if(last!==undefined&&now-last>=180)this.reset();
    this.frames.push(now);
    this.frames=this.frames.filter(t=>now-t<=1300);
    const elapsed=now-this.frames[0];
    if(elapsed>=750&&this.frames.length>=5){
      const hz=(this.frames.length-1)*1000/elapsed;
      if(!this.slow&&hz<15)this.slow=true;
      else if(this.slow&&hz>=18)this.slow=false;
    }
    return this.slow;
  }
}
