/** Local geometric candidate association, not identity or biometric recognition.
 * Only used by the optional two-candidate detector. It never combines joints
 * from different candidates, and drops a frame if the previous foreground
 * candidate cannot be reliably associated. */
export type CandidatePoint={x:number;y:number;visibility?:number};
type Anchor={index:number;x:number;y:number;size:number;span:number;score:number;at:number};
const valid=(p:CandidatePoint|undefined)=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.visibility)&&p.visibility!>=.60;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
export class PrimaryPoseSelector {
  private anchor?:Anchor;
  reset(){this.anchor=undefined;}
  select(poses:readonly (readonly CandidatePoint[])[],at:number,aspect:number,scaleY=1):number|null{
    if(!Number.isFinite(at)||!Number.isFinite(aspect)||aspect<=0||!Number.isFinite(scaleY)||scaleY<=0)return null;
    if(this.anchor&&at<=this.anchor.at)return null;
    const candidates:Anchor[]=[];
    poses.forEach((pose,index)=>{
      const l=pose[11],r=pose[12];if(!valid(l)||!valid(r))return;
      const x=(l.x+r.x)/2,y=(l.y+r.y)*scaleY/2;
      if(x<.13||x>.87||y<.025||y>.82)return;
      const span=Math.hypot((l.x-r.x)*aspect,(l.y-r.y)*scaleY);
      const lh=pose[23],rh=pose[24];
      const torso=valid(lh)&&valid(rh)?(lh.y+rh.y)*scaleY/2-y:0;
      // At an actual side view the shoulder span can almost vanish, while
      // a strongly visible same-candidate torso is still large. Only allow
      // that narrow silhouette if independent head and hip geometry agrees.
      // A cropped upper capture or small peripheral body cannot use this path.
      const nose=pose[0];
      const trustedSide=span>=.005&&torso>=.15&&torso<=.58&&valid(nose)&&valid(lh)&&valid(rh)&&
        Math.min(nose.visibility!,lh.visibility!,rh.visibility!,l.visibility!,r.visibility!)>=.80&&
        y-nose.y*scaleY>=.014&&Math.abs(nose.x-x)*aspect<=.70*torso&&
        Math.abs((lh.x+rh.x)/2-x)*aspect<=.60*torso;

      const size=Math.max(span,torso*.85);
      if((span<.065&&!trustedSide)||size<.095)return;
      // A large well-framed torso is preferable to tiny peripheral detections.
      // Upper-only poses may lack hips; score using shoulders in that case.
      const score=size*(1-.55*Math.abs(x-.5))*(.7+.3*Math.min(l.visibility!,r.visibility!));
      candidates.push({index,x,y,size,span,score,at});
    });
    const prior=this.anchor;
    if(!prior){
      candidates.sort((a,b)=>b.score-a.score);
      const a=candidates[0],b=candidates[1];
      if(!a||b&&a.score<1.24*b.score)return null;
      this.anchor=a;return a.index;
    }
    const dt=clamp(at-prior.at,0,250);
    const radius=Math.max(.10,prior.size*(.72+dt/320));
    const matches=candidates.flatMap(c=>{
      const d=Math.hypot((c.x-prior.x)*aspect,c.y-prior.y),ratio=c.size/prior.size;
      if(d>radius||ratio<.60||ratio>1.67)return [];
      return [{c,cost:d/radius+.45*Math.abs(Math.log(ratio))}];
    }).sort((a,b)=>a.cost-b.cost);
    const a=matches[0],b=matches[1];
    if(!a||b&&b.cost-a.cost<.20)return null;
    this.anchor=a.c;return a.c.index;
  }
}
