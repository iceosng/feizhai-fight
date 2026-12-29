/** Experimental projected motion channel. Learns from explicitly annotated
 * excursions instead of guessing attack type from a frame's noisy Z depth.
 * Inspired by the published projected-path method in teddycitrus/shadow-box
 * (MIT, b5295a4); this tracker is an independent implementation with explicit
 * per-arm reacquisition and timestamp safety. Not used by the game by default.
 */
import type {PoseSample} from '../../core/runtime/HumanRuntime';
import type {JointName} from '../../core/types';
import type {MotionSide} from './PersonalMotionModel';
const sides=['left','right'] as const;
type Side=MotionSide;
type Point={t:number;x:number;y:number;ex:number;ey:number;nx:number;ny:number;size:number|null;speed:number};
type Excursion={origin:Point;path:Point[];peak:Point;distance:number;speed:number;quietSince?:number;otherStart?:Point};
type HandState={last?:Point;anchor?:Point;history:Point[];warm?:number;active?:Excursion;return?:{origin:Point;dx:number;dy:number;distance:number;at:number;quietSince?:number}};
const fresh=():HandState=>({history:[]});
const mag=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const lerp=(a:number,b:number,k:number)=>a+(b-a)*k;
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
export type ProjectedCandidate={side:Side;at:number;peakAt:number;startAt:number;features:readonly number[];sizeObserved:boolean;travel:number;speed:number};
export class ProjectedArmTracker {
  private hands:Record<Side,HandState>={left:fresh(),right:fresh()};
  private last=-Infinity;
  private lastCapture=-Infinity;
  private clock=-Infinity;
  private scale=0;
  private sign=0;
  private clearTracking(){this.hands={left:fresh(),right:fresh()};this.last=-Infinity;this.scale=this.sign=0;}
  reset(){this.clearTracking();this.clock=this.lastCapture=-Infinity;}
  update(sample:PoseSample|null,now:number):ProjectedCandidate[]{
    if(!Number.isFinite(now)||now<=this.clock)return [];
    this.clock=now;
    if(!sample){this.clearTracking();return [];}
    if(!Number.isFinite(sample.timestamp)||sample.timestamp<=this.lastCapture){if(now-this.last>=180)this.clearTracking();return [];}
    this.lastCapture=sample.timestamp;
    if(now-this.last>=180)this.clearTracking();
    const aspect=sample.imageAspect;
    const visible=(name:JointName,confidence=.45)=>{
      const j=sample.joints[name];return !!j&&Number.isFinite(j.confidence)&&j.confidence>=confidence&&j.confidence<=1&&
        Number.isFinite(j.raw.x)&&Number.isFinite(j.raw.y)&&j.raw.x>=-.05&&j.raw.x<=1.05&&j.raw.y>=-.05&&j.raw.y<=1.05;
    };
    if(!aspect||aspect<.4||aspect>4||!visible('nose')||!visible('left_shoulder',.55)||!visible('right_shoulder',.55)){this.clearTracking();return [];}
    const l=sample.joints.left_shoulder.raw,r=sample.joints.right_shoulder.raw,n=sample.joints.nose.raw;
    const dx=(l.x-r.x)*aspect,dy=l.y-r.y,width=Math.hypot(dx,dy),center={x:(l.x+r.x)*aspect/2,y:(l.y+r.y)/2};
    // Reject edge-on or distant torso, mirrored direction changes and implausible scale.
    const orientation=Math.sign(dx);
    if(width<.16||width>1.15||Math.abs(dx)<width*.65||center.y-n.y<.065||this.sign&&this.sign!==orientation){this.clearTracking();return [];}
    const dt=Number.isFinite(this.last)?Math.min(180,now-this.last):33;
    this.sign=orientation;this.last=now;
    this.scale=this.scale?lerp(this.scale,width,1-Math.exp(-dt/650)):width;
    const current:Partial<Record<Side,Point>>={};
    for(const side of sides){
      if(!visible(`${side}_wrist`,.45)||!visible(`${side}_elbow`,.40)){this.hands[side]=fresh();continue;}
      const w=sample.joints[`${side}_wrist`].raw,e=sample.joints[`${side}_elbow`].raw;
      const direction=(side==='left'?-1:1)*orientation,scale=this.scale;
      const p={t:now,x:direction*(w.x*aspect-center.x)/scale,y:(center.y-w.y)/scale,
        ex:direction*(e.x*aspect-center.x)/scale,ey:(center.y-e.y)/scale,
        nx:direction*(n.x*aspect-center.x)/scale,ny:(center.y-n.y)/scale,size:null as number|null,speed:0};
      const tip=sample.handIndex?.[side];
      if(tip&&Number.isFinite(tip.confidence)&&tip.confidence>=.4&&tip.confidence<=1&&Number.isFinite(tip.raw.x)&&Number.isFinite(tip.raw.y)&&tip.raw.x>=-.05&&tip.raw.x<=1.05&&tip.raw.y>=-.05&&tip.raw.y<=1.05){
        const d=Math.hypot((tip.raw.x-w.x)*aspect,tip.raw.y-w.y)/scale;
        if(d>.015&&d<.8)p.size=d;
      }
      const h=this.hands[side],prev=h.last;
      if(prev){
        const k=1-Math.exp(-dt/26);
        for(const key of ['x','y','ex','ey','nx','ny'] as const)p[key]=lerp(prev[key],p[key],k);
        if(p.size!==null&&prev.size!==null)p.size=lerp(prev.size,p.size,k);
        const older=[...h.history].reverse().find(q=>now-q.t>=25)??prev;
        p.speed=mag(p,older)*1000/Math.max(12,now-older.t);
      }
      current[side]=p;
    }
    const out:ProjectedCandidate[]=[];
    for(const side of sides){
      const p=current[side];if(!p)continue;
      const other=side==='left'?'right':'left';
      const h=this.hands[side];h.last=p;
      h.history.push(p);h.history=h.history.filter(q=>now-q.t<=650);
      if(!h.anchor){h.anchor=p;h.warm=now;continue;}
      // After tracking loss, require a stable warmup; no stale hand path.
      if(now-(h.warm??now)<140){h.anchor=p;continue;}
      if(h.return){
        const state=h.return,along=(p.x-state.origin.x)*state.dx+(p.y-state.origin.y)*state.dy;
        if(p.speed<1.25)state.quietSince??=now;else state.quietSince=undefined;
        const back=along<Math.max(.25,state.distance*.45);
        const settled=state.quietSince!==undefined&&now-state.quietSince>=160;
        if(now-state.at<185||!back&&!settled)continue;
        h.return=undefined;h.anchor=settled&&!back?p:state.origin;
      }
      let a=h.active;
      if(!a){
        const distance=mag(p,h.anchor);
        if(distance<.24||p.speed<2.6){
          if(p.speed<1.5){const anchor=h.anchor,k=1-Math.exp(-dt/105);h.anchor={...p,x:lerp(anchor.x,p.x,k),y:lerp(anchor.y,p.y,k)};}
          continue;
        }
        // Recover the earliest resting point from short history, not a moving intermediate pose.
        const near=h.history.filter(q=>now-q.t<=230).sort((a,b)=>mag(a,h.anchor!)-mag(b,h.anchor!))[0]??h.anchor;
        const origin={...near,x:h.anchor.x,y:h.anchor.y};
        const otherStart=this.hands[other].history.find(q=>q.t>=origin.t);
        a=h.active={origin,path:[origin,...h.history.filter(q=>q.t>origin.t)],peak:p,distance,speed:p.speed,otherStart};
      }else{
        a.path.push(p);a.speed=Math.max(a.speed,p.speed);
        const dist=mag(p,a.origin);
        if(dist>a.distance){a.distance=dist;a.peak=p;}
      }
      const distance=mag(p,a.origin);
      if(p.speed<Math.max(.8,a.speed*.22))a.quietSince??=now;else a.quietSince=undefined;
      const past=now-a.peak.t;
      const previous=a.path[a.path.length-2];
      const toward=previous?((p.x-previous.x)*(a.origin.x-p.x)+(p.y-previous.y)*(a.origin.y-p.y))/
        Math.max(.00001,mag(p,previous)*distance):0;
      // Confirm actual motion back toward rest, not just a percentage drop:
      // shallow arcs can reach their apex but take longer to return 11%.
      const reverse=past>=30&&(distance<a.distance*.89||distance<a.distance&&toward>.55);
      const stop=past>=35&&a.quietSince!==undefined&&now-a.quietSince>=35;
      const expired=now-a.origin.t>550;
      const aborted=a.distance<.37&&distance<.15;
      if(!reverse&&!stop&&!expired&&!aborted)continue;
      h.active=undefined;
      if(a.distance<.45||a.speed<3.4||a.peak.t-a.origin.t<25||aborted){
        h.anchor=p;continue;
      }
      const pk=a.peak,st=a.origin,x=pk.x-st.x,y=pk.y-st.y,d=Math.hypot(x,y);
      h.return={origin:st,dx:x/d,dy:y/d,distance:d,at:now};
      if(expired&&!reverse&&!stop)continue;
      const otherPoint=[...this.hands[other].history].reverse().find(q=>q.t<=pk.t);
      const od=otherPoint&&a.otherStart?mag(otherPoint,a.otherStart):0;
      const oy=otherPoint&&a.otherStart?otherPoint.y-a.otherStart.y:0;
      const ox=otherPoint&&a.otherStart?otherPoint.x-a.otherStart.x:0;
      // Bilateral lifting/lowering/opening is not a single-arm punch.
      if(Math.abs(y)>Math.abs(x)*1.35&&Math.sign(oy)===Math.sign(y)&&Math.abs(oy)>Math.abs(y)*.65||
        x<-.4&&ox<-.4&&Math.abs(y)<.6&&Math.abs(oy)<.6)continue;
      const path=a.path.filter(q=>q.t<=pk.t);
      let length=0;const arc=[0];for(let i=1;i<path.length;i++){length+=mag(path[i],path[i-1]);arc.push(length);}
      let midX=(st.x+pk.x)/2,midY=(st.y+pk.y)/2;
      for(let i=1;i<arc.length;i++)if(arc[i]>=length/2){
        const k=(length*.5-arc[i-1])/Math.max(.00001,arc[i]-arc[i-1]);
        midX=lerp(path[i-1].x,path[i].x,k);midY=lerp(path[i-1].y,path[i].y,k);break;
      }
      const scaleGain=pk.size!==null&&st.size!==null?clamp(Math.log(pk.size/st.size),-1.2,1.2):0;
      const features=[x,y,pk.x-pk.nx,pk.y-pk.ny,pk.ex-pk.x,pk.ey-pk.y,pk.ex-st.ex,pk.ey-st.ey,
        scaleGain,midX-(st.x+pk.x)/2,midY-(st.y+pk.y)/2,clamp(length/Math.max(d,.01)-1,0,3),
        (pk.t-st.t)/200,od,st.x-st.nx,st.y-st.ny,pk.ny-st.ny];
      if(features.every(Number.isFinite))out.push({side,at:now,peakAt:pk.t,startAt:st.t,features,sizeObserved:pk.size!==null&&st.size!==null,travel:d,speed:a.speed});
    }
    // Simultaneous candidates are ambiguous, never two separate game strikes.
    return out.length===2?[]:out;
  }
}
