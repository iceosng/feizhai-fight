import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { GameEvent, Vec3 } from '../../core/types';
import { BODY_SIDES, bodyPointVisible } from './BodyLegs';

type Side = typeof BODY_SIDES[number];
type Arm = {metric:Vec3; image:{x:number;y:number}; elbowImage:{x:number;y:number}; headScreen:number; elbow:number; reach:number};
type Observation = {at:number; arms: Partial<Record<Side,Arm>>};
type Evidence = { eligible:boolean; forward:boolean; depth:number; score:number; kind:'punch'|'hook'|'uppercut'|'slash' };
const empty=():Evidence=>({eligible:false,forward:false,depth:0,score:0,kind:'punch'});
const dist=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const sub=(a:Vec3,b:Vec3,unit=1):Vec3=>({x:(a.x-b.x)/unit,y:(a.y-b.y)/unit,z:(a.z-b.z)/unit});
const angle=(a:Vec3,b:Vec3,c:Vec3)=>{
  const p=sub(a,b),q=sub(c,b),denom=Math.hypot(p.x,p.y,p.z)*Math.hypot(q.x,q.y,q.z);
  return denom<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(p.x*q.x+p.y*q.y+p.z*q.z)/denom)))*180/Math.PI;
};

/** Monocular depth can move both wrists while the actual picture stays still.
 * Use model-estimated metric arm geometry and shoulder-relative projected motion
 * as a second opinion. Metric landmarks are estimates, not a depth sensor.
 * Legacy pose samples without metric data continue to use the original rules. */
export class ArmMotionEvidence {
  private history:Observation[]=[];
  private used: Partial<Record<Side,{at:number;rest:Arm;quietSince?:number}>>={};
  private start=-Infinity;
  private lastHit?:{side:Side;at:number;score:number};
  private shieldUntil=-Infinity;
  private exerciseUntil=-Infinity;
  private arms:Record<Side,Evidence>={left:empty(),right:empty()};
  private references:Partial<Record<Side,Arm>>={};
  available=false;
  reset(){this.history=[];this.used={};this.arms={left:empty(),right:empty()};this.references={};this.available=false;this.start=-Infinity;this.lastHit=undefined;this.shieldUntil=-Infinity;this.exerciseUntil=-Infinity;}
  update(sample:PoseSample,now:number){
    this.arms={left:empty(),right:empty()};this.references={};
    this.available=!!sample.worldJoints||!!sample.metricExpected||this.available;
    const metric=sample.worldJoints, image=sample.joints;
    if(!metric){this.history=[];this.start=-Infinity;return;}
    const reliable=(n:keyof typeof metric)=>Number.isFinite(metric[n]?.confidence)&&metric[n].confidence>=.45
      &&Object.values(metric[n].raw).every(Number.isFinite);
    if(!BODY_SIDES.every(s=>reliable(`${s}_shoulder`)&&bodyPointVisible(image[`${s}_shoulder`],.5))){
      this.history=[];this.start=-Infinity;return;
    }
    const span=dist(metric.left_shoulder.raw,metric.right_shoulder.raw);
    const screenSpan=Math.hypot(image.left_shoulder.raw.x-image.right_shoulder.raw.x,image.left_shoulder.raw.y-image.right_shoulder.raw.y);
    if(span<.12||span>.8||screenSpan<.045){this.history=[];this.start=-Infinity;return;}
    const arms={} as Record<Side,Arm>;
    const axis=sub(metric.left_shoulder.raw,metric.right_shoulder.raw);
    const h=Math.hypot(axis.x,axis.z);
    if(h<.10){this.history=[];this.start=-Infinity;return;}
    const ax=axis.x/h,az=axis.z/h;

    for(const s of BODY_SIDES){
      const shoulder=`${s}_shoulder` as const,elbow=`${s}_elbow` as const,wrist=`${s}_wrist` as const;
      if(!reliable(elbow)||!reliable(wrist)||!bodyPointVisible(image[wrist],.45)||!bodyPointVisible(image[elbow],.40))continue;
      const sh=metric[shoulder].raw,el=metric[elbow].raw,w=metric[wrist].raw;
      const a=angle(sh,el,w);
      if(!Number.isFinite(a))continue;
      const offset=sub(w,sh,span);
      arms[s]={metric:{x:offset.x*ax+offset.z*az,y:offset.y,z:offset.z*ax-offset.x*az},image:{x:(image[wrist].raw.x-image[shoulder].raw.x)/screenSpan,
        y:(image[wrist].raw.y-image[shoulder].raw.y)/screenSpan},
        elbowImage:{x:(image[elbow].raw.x-image[shoulder].raw.x)/screenSpan,y:(image[elbow].raw.y-image[shoulder].raw.y)/screenSpan},
        headScreen:bodyPointVisible(image.nose,.45)?Math.hypot(image[wrist].raw.x-image.nose.raw.x,image[wrist].raw.y-image.nose.raw.y)/screenSpan:Infinity,
        elbow:a,reach:dist(w,sh)/span};
    }
    if(this.history.length&&now-this.history[this.history.length-1].at>=180)this.reset();
    this.available=true;
    if(!Number.isFinite(this.start))this.start=now;
    this.history=this.history.filter(h=>now-h.at<=260);
    // Opening both arms laterally/overhead (jumping jacks, stretching)
    // is not a punch, even if one wrist has a large Z estimation change.
    if(arms.left&&arms.right){
      const l=arms.left,r=arms.right;
      const sign=Math.sign(image.left_shoulder.raw.x-image.right_shoulder.raw.x);
      const wide=l.image.x*sign>.72&&r.image.x*sign<-.72&&Math.abs(l.image.y-r.image.y)<.65;
      const overhead=l.image.y<-1.05&&r.image.y<-1.05&&Math.abs(l.image.y-r.image.y)<.65;
      if(wide||overhead)this.exerciseUntil=now+330;
    }
    // Bilateral high cover: two hands simultaneously move up toward the face,
    // not straight out from it. Keep the veto through the end of the motion.
    if(arms.left&&arms.right&&arms.left.headScreen<.42&&arms.right.headScreen<.42&&arms.left.image.y<-.28&&arms.right.image.y<-.28){
      for(const h of this.history.filter(h=>now-h.at>=90&&now-h.at<=260)){
        if(!h.arms.left||!h.arms.right)continue;
        const ly=h.arms.left.image.y-arms.left.image.y,ry=h.arms.right.image.y-arms.right.image.y;
        if(ly>.20&&ry>.20&&Math.abs(ly-ry)<.19)this.shieldUntil=now+180;
      }
    }
    for(const s of BODY_SIDES){
      const a=arms[s];if(!a){for(const h of this.history)delete h.arms[s];continue;}
      const used=this.used[s];
      if(used){
        const previous=this.history[this.history.length-1]?.arms[s];
        const quiet=previous&&dist(a.metric,previous.metric)<.08&&Math.hypot(a.image.x-previous.image.x,a.image.y-previous.image.y)<.07;
        if(quiet)used.quietSince??=now;else used.quietSince=undefined;
        const back=dist(a.metric,used.rest.metric)<.28&&Math.hypot(a.image.x-used.rest.image.x,a.image.y-used.rest.image.y)<.25;
        const newStance=now-used.at>=500&&a.elbow<110&&a.reach<used.rest.reach+.10;
        if(now-used.at>=240&&(back||newStance)&&used.quietSince!==undefined&&now-used.quietSince>=100)delete this.used[s];
        else continue;
      }
      // A 100–240 ms history spans several real video frames, rather than one noisy derivative.
      if(now-this.start<250||now<this.shieldUntil||this.isBilateralExercise(now))continue;
      const afterOther=this.lastHit&&this.lastHit.side!==s&&now-this.lastHit.at<260?this.lastHit.at-33:-Infinity;
      const candidates=this.history.filter(h=>now-h.at>=100&&h.at>=this.start+120&&h.at>=afterOther&&h.arms[s]);
      let best:Evidence=empty(),bestRest:Arm|undefined;
      const recent=this.history.find(h=>now-h.at>=45&&now-h.at<=105&&h.arms[s])?.arms[s];
      if(!recent)continue;
      for(const h of candidates){
        const old=h.arms[s]!,d=sub(a.metric,old.metric);
        const projected=Math.hypot(a.image.x-old.image.x,a.image.y-old.image.y);
        const extension=a.elbow-old.elbow, reach=a.reach-old.reach,velocity=Math.hypot(d.x,d.y,d.z)/((now-h.at)/1000);
        const travel=Math.hypot(d.x,d.y,d.z), forward=-d.z;
        const recentProjected=Math.hypot(a.image.x-recent.image.x,a.image.y-recent.image.y);
        const planar=projected>=.14&&travel>=.22&&recentProjected>=.04;
        const depth=forward>=.22&&extension>=11&&reach>=.10&&(projected>=.13||a.elbow>=125&&extension>=20);
        const elbowLift=old.elbowImage.y-a.elbowImage.y;
        // A hand that stays by the face is generally a block/parry. A foreshortened
        // punch can still overlap the face, but then the elbow must also drive.
        const imageOutward=Math.sign(image[`${s}_shoulder`].raw.x-image[`${s==='left'?'right':'left'}_shoulder`].raw.x);
        const withdrawing=(a.image.x-old.image.x)*imageOutward>.14;
        if(a.headScreen<.43&&!(a.image.y<-.08&&elbowLift>=.10&&projected>=.20&&recentProjected>=.04&&!withdrawing)&&!(depth&&a.elbow>=143&&extension>=25))continue;
        if(velocity<1.05||(!planar&&!depth))continue;
        // Avoid accepting an empty adjustment solely because a single world angle changes.
        const extending=extension>=15&&(reach>=.06||projected>=.22)&&a.elbow-recent.elbow>=2&&a.reach-recent.reach>=-.025;
        const outward=s==='left'?1:-1;
        const dxImage=(a.image.x-old.image.x)*imageOutward,dyImage=a.image.y-old.image.y;
        const metricSweep=outward*d.x<-.26&&Math.abs(d.x)>Math.abs(d.y)*1.25&&dxImage<-.16;
        // A close-up can flatten the metric sweep; strong across-body image
        // motion plus weak forward depth is also evidence for a hook.
        const projectedSweep=dxImage<-.38&&-dxImage>Math.abs(dyImage)*1.05&&forward<.15&&outward*d.x<-.16;
        const horizontal=(metricSweep||projectedSweep)&&extension>=7&&(a.metric.x-recent.metric.x)*outward<-.07&&a.elbow>=recent.elbow-3;
        const rising=-d.y>.27&&-d.y>Math.abs(d.x)*1.4&&old.metric.y>.30&&extension>=6&&a.metric.y-recent.metric.y<-.08;
        const diagonal=old.metric.y<-.23&&old.metric.x*outward>.22&&d.y>.25&&d.x*outward<-.18&&
          d.y<Math.abs(d.x)*2.6&&Math.abs(d.x)<d.y*2.2&&a.metric.y-recent.metric.y>.08&&projected>.25;
        if(!extending&&!horizontal&&!rising&&!diagonal)continue;
        const kind=diagonal?'slash':rising?'uppercut':horizontal&&a.elbow<145?'hook':'punch';
        // Lowering both hands into a resting stance is not a straight
        // punch. Keep real forward extension and upward/diagonal moves.
        if(kind==='punch'&&a.image.y>.57&&a.image.y>old.image.y+.07&&
          !(forward>.35&&a.elbow>=130&&extension>=18))continue;
        const score=travel+projected+Math.max(0,extension)/80;
        if(score>best.score){best={eligible:true,forward:forward>=.22&&extension>=11&&reach>=.10,depth:forward,score,kind};bestRest=old;}
      }
      if(bestRest&&!(this.lastHit&&this.lastHit.side!==s&&now-this.lastHit.at<260&&best.score<this.lastHit.score*.95)){
        this.arms[s]=best;this.references[s]=bestRest;
      }
    }
    this.history.push({at:now,arms});
  }
  isBilateralExercise(now:number){return this.available&&now<this.exerciseUntil;}
  canHit(side:Side){
    const a=this.arms[side],other=this.arms[side==='left'?'right':'left'];
    return a.eligible&&(!other.eligible||this.canPush()||a.score>other.score*1.16);
  }
  canPush(){
    const {left:l,right:r}=this.arms;
    // Require bilateral, similar forward extension; a turning hook or passive
    // opposite glove should not convert a single strike into a two-hand push.
    return l.forward&&r.forward&&l.kind==='punch'&&r.kind==='punch'
      &&Math.min(l.depth,r.depth)>=Math.max(l.depth,r.depth)*.66
      &&Math.min(l.score,r.score)>=Math.max(l.score,r.score)*.70;
  }
  consume(side:Side,now:number){
    const rest=this.references[side];if(rest){this.used[side]={at:now,rest};this.lastHit={side,at:now,score:this.arms[side].score};}
    this.arms[side]=empty();
  }
  fallback(now:number,allow:Record<Side,boolean>):GameEvent[]{
    const active=BODY_SIDES.filter(s=>allow[s]&&this.canHit(s));
    if(active.length===2&&this.canPush())return [{type:'attack',name:'stab',timestamp:now,humanId:'human-0',confidence:.75,payload:{power:.6,subtype:'stab'}}];
    // When both arms shift with a torso turn, favor the clearly stronger signal.
    if(active.length===2){
      const [a,b]=active;const x=this.arms[a].score,y=this.arms[b].score;
      if(Math.min(x,y)>Math.max(x,y)*.77)return [];
      active.splice(x>y?1:0,1);
    }
    return active.map(s=>{const kind=this.arms[s].kind;return {type:'attack',name:`${kind}_${s}`,timestamp:now,humanId:'human-0',confidence:.72,payload:{side:s,subtype:kind,power:.6}};});
  }
}
