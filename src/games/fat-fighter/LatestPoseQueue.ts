/** One transferred job plus one owned latest snapshot. Epoch changes drop
 * pending pixels immediately and ignore in-flight replies, without
 * dispatching concurrent work to a serial model. */
export type Closeable={close():void};
export type QueuedPose<F extends Closeable,M>={id:number;epoch:number;frame:F;at:number;meta:M};
export class LatestPoseQueue<F extends Closeable,M>{
  private active?:QueuedPose<F,M>;
  private pending?:QueuedPose<F,M>;
  private epoch=0;
  private id=0;
  private stopped=false;
  constructor(private readonly send:(job:QueuedPose<F,M>)=>void,private readonly now:()=>number,private readonly maxPendingAge=45){}
  offer(frame:F,at:number,meta:M){
    if(this.stopped||!Number.isFinite(at)){frame.close();return;}
    const job={frame,at,meta,id:++this.id,epoch:this.epoch};
    if(this.active){this.pending?.frame.close();this.pending=job;}
    else this.dispatch(job);
  }
  private dispatch(job:QueuedPose<F,M>){
    if(this.stopped||job.epoch!==this.epoch||this.now()-job.at>this.maxPendingAge){job.frame.close();return;}
    this.active=job;
    try{this.send(job);}catch(e){this.active=undefined;job.frame.close();throw e;}
  }
  /** Process reply before dispatching latest: result may invalidate epoch. */
  complete(id:number,receive:(job:QueuedPose<F,M>)=>void){
    const job=this.active;
    if(!job||job.id!==id)return;
    this.active=undefined;
    try{if(!this.stopped&&job.epoch===this.epoch)receive(job);}
    finally{
      const next=this.pending;this.pending=undefined;
      if(next)this.dispatch(next);
    }
  }
  get activeAge(){return this.active?this.now()-this.active.at:0;}
  invalidate(){this.epoch++;this.pending?.frame.close();this.pending=undefined;}
  stop(){this.stopped=true;this.invalidate();this.active=undefined;}
}
