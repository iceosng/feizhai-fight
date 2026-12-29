import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { GameEvent, Vec3 } from '../../core/types';
import { bodyPointVisible as visible, BODY_SIDES } from './BodyLegs';

type Side = typeof BODY_SIDES[number];
type Timed = { at: number; x: number; y: number; z: number };
const emit = (name: string, at: number, side: Side, power: number): GameEvent =>
  ({type:'attack', name:name+'_'+side, timestamp:at, humanId:'human-0', confidence:power, payload:{side,power,subtype:name}});
const torso = (j:PoseSample['joints']) => Math.max(.075,
  (j.left_hip.raw.y+j.right_hip.raw.y-j.left_shoulder.raw.y-j.right_shoulder.raw.y)/2);
const unit = (v:Vec3, anchor:Vec3, scale:number, at:number):Timed =>
  ({x:(v.x-anchor.x)/scale,y:(v.y-anchor.y)/scale,z:(v.z-anchor.z)/scale,at});

/** A retreat toward stance is not an evade in the other direction. */
export class BodyEvasion {
  private anchor?: Timed;
  private previous?: Timed;
  private hipY = 0;
  private headRelativeX = 0;
  private armed = true;
  private last = -Infinity;
  private moveSince = -Infinity;
  reset():void { this.anchor=this.previous=undefined; this.armed=true; this.moveSince=-Infinity; }
  interrupt():void { this.previous=undefined; this.moveSince=-Infinity; }
  update(j:PoseSample['joints'],now:number,ready:boolean):GameEvent|undefined {
    const nose=j.nose.raw;
    const sx=(j.left_hip.raw.x+j.right_hip.raw.x)*.5, sy=(j.left_hip.raw.y+j.right_hip.raw.y)*.5;
    const scale=torso(j);
    const relativeX=nose.x-sx;
    const p={x:nose.x-.52*sx,y:nose.y,z:nose.z, at:now};
    if(!this.anchor){
      this.anchor=p;this.hipY=sy;this.headRelativeX=relativeX;
    }
    if(!this.previous){
      this.previous=p;
      return;
    }
    const prev=this.previous,a=this.anchor;
    const dt=Math.max(.012,(now-prev.at)/1000);
    const dist=(p.x-a.x)/scale, drop=(p.y-a.y)/scale, hipDrop=(sy-this.hipY)/scale;
    const vx=(p.x-prev.x)/scale/dt, vy=(p.y-prev.y)/scale/dt;
    this.previous=p;
    const near=Math.abs(dist)<.13 && Math.abs(drop)<.15;
    if (near && Math.abs(vx)<.65 && Math.abs(vy)<.65) {
      this.armed=true;
      this.moveSince=-Infinity;
      this.anchor={...p,x:a.x+(p.x-a.x)*.12,y:a.y+(p.y-a.y)*.12};
      this.hipY+=(sy-this.hipY)*.12;
      this.headRelativeX+=(relativeX-this.headRelativeX)*.12;
    } else if (Math.abs(vx)>.76 || Math.abs(vy)>.78) {
      if (!Number.isFinite(this.moveSince)) this.moveSince=prev.at;
    } else if (this.armed && now-this.moveSince>520 && Math.abs(vx)<.38 && Math.abs(vy)<.38) {
      // After a slow change in posture, quietly re-center without an action.
      this.anchor=p; this.hipY=sy; this.headRelativeX=relativeX; this.armed=true; this.moveSince=-Infinity;
      return;
    }
    if (!ready || !this.armed || now-this.last<420 || now-this.moveSince>430) return;
    const duck = drop>.23 && hipDrop>.06 && vy>.65;
    // A walk returns the hips and head together; a slip shifts the head
    // relative to the hips. Never turn a return-to-center into a dodge.
    const lean=(relativeX-this.headRelativeX)/scale;
    const slip = lean*Math.sign(dist)>.085 && Math.abs(dist)>.24 && Math.sign(dist)===Math.sign(vx) && Math.abs(vx)>.76
      && Math.abs(hipDrop)<.13 && Math.abs(drop)<.22;
    if (!duck && !slip) return;
    this.armed=false; this.last=now;
    // Raw sensor right is preview left.
    const direction=duck?'down':dist>0?'left':'right';
    return {type:'gesture',name:'dodge',timestamp:now,humanId:'human-0',confidence:.86,payload:{direction}};
  }
}

export class BodySweeps {
  private trail: Timed[]=[];
  private readyFrom = -Infinity;
  private loaded?:Timed;
  private swingAt = -Infinity;
  private lastEvent = -Infinity;
  private resting = true;
  constructor(private readonly side:Side) {}
  reset():void { this.trail=[];this.readyFrom=-Infinity;this.loaded=undefined;this.swingAt=-Infinity;this.resting=true; }

  update(j:PoseSample['joints'],now:number,ready:boolean,scale=torso(j)):{event?:GameEvent;reserve:boolean} {
    const side=this.side, other=side==='left'?'right':'left';
    const sh=j[`${side}_shoulder`].raw, w=j[`${side}_wrist`].raw;
    const pt=unit(w,sh,scale,now);
    const outward=Math.sign(sh.x-j[`${other}_shoulder`].raw.x);
    const prev=this.trail[this.trail.length-1];
    this.trail=this.trail.filter(p=>now-p.at<=320);
    this.trail.push(pt);
    const returnNeutral=pt.y>.20 && Math.hypot(pt.x,pt.z)<.42;
    if(returnNeutral && now-this.lastEvent>175)this.resting=true;
    if (!prev || !ready || !outward) return {reserve:false};
    const dt=(now-prev.at)/1000;
    if(dt<=0)return {reserve:false};
    if(dt>.18) {
      this.reset();
      this.trail.push(pt);
      return {reserve:false};
    }
    const dx=(pt.x-prev.x)*outward, dy=pt.y-prev.y;
    const highOut=pt.y<-.143 && pt.x*outward>.235;
    // Require a definite high/outside start; allow small landmark wobble once
    // there so a slow or noisy camera cannot erase a deliberate preparation.
    const nearHighOut=pt.y<-.10 && pt.x*outward>.19;
    if (highOut && !Number.isFinite(this.readyFrom)) this.readyFrom=now;
    if (!this.loaded) {
      if (!nearHighOut) this.readyFrom=-Infinity;
      else if (highOut && now-this.readyFrom>=76) this.loaded=pt;
    }
    if(this.loaded){
      const inward=(this.loaded.x-pt.x)*outward, down=pt.y-this.loaded.y;
      if(highOut && (inward<.08 || down<.07) && Math.abs(dx)<.13 && Math.abs(dy)<.13){
        this.loaded=pt;this.swingAt=-Infinity;
        return {reserve:false};
      }
      if(inward>.07 && down>.085 && !Number.isFinite(this.swingAt))this.swingAt=prev.at;
      const moving=Number.isFinite(this.swingAt);
      const elapsed=now-this.swingAt;
      if(moving && inward>.225 && down>.29 && down<inward*2.7 && inward<down*1.9 &&
          now-this.lastEvent>=370 && elapsed<=380) {
        this.lastEvent=now;this.resting=false;this.loaded=undefined;this.readyFrom=-Infinity;
        this.swingAt=-Infinity;
        return {event:emit('slash',now,side,.92),reserve:true};
      }
      if ((moving && (elapsed>380 || dy<-.13)) || (!nearHighOut && !moving) || Math.abs(pt.z-this.loaded.z)>.44) {
        this.loaded=undefined;this.readyFrom=-Infinity;this.swingAt=-Infinity;
      } else if (moving) return {reserve:true};
    }
    const origin=this.trail.find(p=>now-p.at>=26);
    if(!origin || !this.resting || now-this.lastEvent<350)return {reserve:false};
    const hx=pt.x-origin.x,hy=pt.y-origin.y,hz=pt.z-origin.z;
    if (hy<-.39 && -hy>Math.abs(hx)*2 && -hy>Math.abs(hz)*1.9 && origin.y>.14
        && pt.y<-.24 && dy/dt<-.78) {
      this.lastEvent=now;this.resting=false;
      return {event:emit('uppercut',now,side,.86),reserve:true};
    }
    if (Math.abs(hx)>.25 && Math.abs(hx)>Math.abs(hy)*1.75 && Math.abs(hx)>Math.abs(hz)*1.95
        && dx/dt<-.73 && hx*outward<0
        && pt.y<.52 && Math.hypot(pt.x,pt.y,pt.z)>.39) {
      this.lastEvent=now;this.resting=false;
      return {event:emit('hook',now,side,.84),reserve:true};
    }
    return {reserve:false};
  }
}

/** A positive nose-behind-eyes signal plus collapsed/reversed eye ordering.
 * A turn veto protects hit events rather than trying to infer exact face yaw. */
export function bodyFacingAway(j: PoseSample['joints'],scale=torso(j)): boolean {
  if(!visible(j.nose,.55)||!visible(j.left_eye,.55)||!visible(j.right_eye,.55))return false;
  const left=j.left_eye.raw,right=j.right_eye.raw,nose=j.nose.raw;
  if(Math.abs(nose.y-(left.y+right.y)*.5)>.44*scale)return false;
  const reverse=right.x-left.x;
  const noseBack=nose.z-Math.max(left.z,right.z);
  // A visible side profile has a nose silhouette ahead of BOTH ears,
  // even when monocular eye depth and eye ordering temporarily look
  // reversed. A rear-facing head has no such observed silhouette.
  // Require both reliable ears, nearly co-located eyes and consistent
  // lateral protrusion, rather than accepting a depth-only guess.
  if(visible(j.left_ear,.75)&&visible(j.right_ear,.75)&&Math.abs(reverse)<.085*scale){
    const e1=j.left_ear.raw,e2=j.right_ear.raw;
    // A high-confidence but geometrically impossible ear below the face
    // is not a real side silhouette. Only reject the override when both
    // apparent ears lie far below the face (not a tilted/oblique head).
    const earBand=!(e1.y-nose.y>.80*scale&&e2.y-nose.y>.80*scale);
    const profileLeft=nose.x<Math.min(e1.x,e2.x)-.025*scale&&nose.x<=Math.min(left.x,right.x)+.012*scale;
    const profileRight=nose.x>Math.max(e1.x,e2.x)+.025*scale&&nose.x>=Math.max(left.x,right.x)-.012*scale;
    if(earBand&&(profileLeft||profileRight))return false;
  }
  return (reverse>.018*scale && noseBack>.045*scale)
    || (reverse>-.145*scale && noseBack>.056*scale);
}
