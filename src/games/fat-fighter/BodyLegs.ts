import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { GameEvent, JointName } from '../../core/types';

export const BODY_SIDES = ['left', 'right'] as const;
type Side = typeof BODY_SIDES[number];

export function bodyPointVisible(joint: PoseSample['joints'][JointName], min: number): boolean {
  const { confidence, raw } = joint;
  return Number.isFinite(confidence) && confidence >= min && raw.x > 0.015 && raw.x < 0.985
    && raw.y > 0.015 && raw.y < 0.985 && Number.isFinite(raw.z);
}

type Foot = { y: number; x: number; z: number; ky: number; kz: number };
type Pose = Record<Side, Foot> & { hipY: number; sy: number };
type Phase = { at: number; samples: number; fired: boolean };
type JumpFrame={at:number;hip:number;feet:[number,number];spread:number;knees:[number,number];legReach:number};


export class BodyLegs {
  private floor?: Pose;
  private standingSince = -Infinity;
  private phases: Partial<Record<Side, Phase>> = {};
  private nextAt = -Infinity;
  private observed = false;
  private newFloor?: {from:number;pose:Pose};
  private jumped = false;
  private jumps:JumpFrame[]=[];
  private landingUntil=-Infinity;
  private support: Record<Side, { from: number; y: number; x: number; z: number } | undefined> = { left: undefined, right: undefined };

  reset(): void {
    this.floor = undefined;
    this.standingSince = -Infinity;
    this.phases = {};
    this.observed = false;
    this.newFloor = undefined;
    this.jumped = false;
    this.jumps=[];this.landingUntil=-Infinity;
    this.support = { left: undefined, right: undefined };
  }

  update(sample: PoseSample, now: number): { status: 'feet' | 'stand' | 'ready'; event?: GameEvent; active?: boolean } {
    const j = sample.joints;
    if (!BODY_SIDES.every(side => bodyPointVisible(j[`${side}_knee`], .48)
      && bodyPointVisible(j[`${side}_ankle`], .51)
      && (['heel', 'foot'] as const).some(part => bodyPointVisible(j[`${side}_${part}`], .43)))) {
      this.reset();
      return { status: 'feet' };
    }
    const foot = (side: Side): Foot => {
      const a = j[`${side}_ankle`].raw, k = j[`${side}_knee`].raw;
      return { x: a.x, y: a.y, z: a.z, ky: k.y, kz: k.z };
    };
    const hipY = (j.left_hip.raw.y + j.right_hip.raw.y) / 2;
    const sy = Math.max(.065, hipY - (j.left_shoulder.raw.y + j.right_shoulder.raw.y) / 2);
    const curr = { left: foot('left'), right: foot('right'), hipY, sy };
    const level = Math.abs(curr.left.y - curr.right.y) < .20 * sy;
    const tall = BODY_SIDES.every(side => curr[side].ky - hipY > .29 * sy && curr[side].y - curr[side].ky > .28 * sy);
    if (!this.floor) {
      if (!level || !tall) {
        this.observed = false;
        return { status: 'stand' };
      }
      if (!this.observed) { this.standingSince = now; this.observed = true; }
      if (now - this.standingSince < 160) return { status: 'stand' };
      this.floor = curr;
      return { status: 'ready' };
    }
    const floor = this.floor;
    const scale = floor.sy;
    const hipRise = (floor.hipY - hipY) / scale;
    const rises = BODY_SIDES.map(side => (floor[side].y - curr[side].y) / scale);
    const grounded = rises.every(r => Math.abs(r) < .15) && level;
    const send = (name: string, side?: Side): GameEvent => ({
      type: side ? 'attack' : 'jump', name, timestamp: now, humanId: 'human-0', confidence: .85,
      payload: side ? { side, subtype: name.startsWith('kick') ? 'kick' : 'knee' } : {}
    });

    if (grounded && now>=this.landingUntil) this.jumped = false;

    // Metric camera poses: a real small jump can lift the image-space ankles
    // by less than the legacy synthetic threshold. Require simultaneous
    // upward travel of hips and both feet AND changing leg geometry so a
    // stationary camera reframe/one raised foot does not become a jump.
    const metric=sample.worldJoints;
    if(metric){
      const parts=['left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle','left_shoulder','right_shoulder'] as const;
      const valid=parts.every(n=>metric[n]&&metric[n].confidence>=.45&&Object.values(metric[n].raw).every(Number.isFinite));
      if(valid){
        const q=(n:typeof parts[number])=>metric[n].raw;
        const d=(a:ReturnType<typeof q>,b:ReturnType<typeof q>)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
        const width=d(q('left_shoulder'),q('right_shoulder'));
        const angle=(s:Side)=>{
          const h=q(`${s}_hip`),k=q(`${s}_knee`),a=q(`${s}_ankle`);
          const u={x:h.x-k.x,y:h.y-k.y,z:h.z-k.z},v={x:a.x-k.x,y:a.y-k.y,z:a.z-k.z};
          const den=Math.hypot(u.x,u.y,u.z)*Math.hypot(v.x,v.y,v.z);
          return den<.0001?NaN:Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y+u.z*v.z)/den)))*180/Math.PI;
        };
        const knees:[number,number]=[angle('left'),angle('right')];
        if(width>.12&&width<.8&&knees.every(Number.isFinite)){
          const frame:JumpFrame={at:now,hip:hipY,feet:[curr.left.y,curr.right.y],
            spread:d(q('left_ankle'),q('right_ankle'))/width,knees,
            legReach:(d(q('left_ankle'),q('left_hip'))+d(q('right_ankle'),q('right_hip')))/(2*width)};
          this.jumps=this.jumps.filter(x=>now-x.at<=200);
          const ascending=this.jumps.some(p=>{
            const dt=now-p.at;if(dt<65||dt>160)return false;
            const up=(p.hip-frame.hip)/scale,foot=frame.feet.map((y,i)=>(p.feet[i]-y)/scale);
            const moving=Math.abs(frame.spread-p.spread)>.12||
              (frame.knees[0]-p.knees[0]>9&&frame.knees[1]-p.knees[1]>9)||
              Math.abs(frame.legReach-p.legReach)>.10;
            return up>.09&&foot.every(x=>x>.055)&&Math.abs(foot[0]-foot[1])<.14&&moving;
          });
          this.jumps.push(frame);
          const smallJump=level&&rises.every(r=>r>.07)&&hipRise>.14&&ascending;
          if(smallJump&&now>=this.nextAt&&!this.jumped){
            this.jumped=true;this.nextAt=now+350;this.landingUntil=now+300;this.phases={};
            return {status:'ready',event:send('jump'),active:true};
          }
        }else this.jumps=[];
      }else this.jumps=[];
      if(now<this.landingUntil)return {status:'ready',active:true};
    } else this.jumps=[];




    // Both feet and the hips need to rise. Standing up or bobbing the head is not a jump.
    if (rises.every(r => r > .205) && hipRise > .18 && level) {
      this.phases = {};
      if (!this.jumped && now >= this.nextAt) {
        this.jumped = true;
        this.nextAt = now + 420;
        if(metric)this.landingUntil=now+300;
        return { status: 'ready', event: send('jump'), active: true };
      }
      return { status: 'ready', active: true };
    }

    // If the phone is reframed or the player settles at a new distance,
    // ordinary floor EMA cannot converge once both feet are outside its
    // small grounded window. Accept the new floor only after a quiet,
    // level, tall stance with matched vertical movement of both feet/hips.
    const meanRise=(rises[0]+rises[1])*.5;
    const priorLegLength=(floor.left.y+floor.right.y)*.5-floor.hipY;
    const scaleStretch=(priorLegLength/scale)*(sy-scale)/scale;
    const coherent=!grounded&&level&&tall&&Math.abs(rises[0]-rises[1])<.09
      &&Math.abs(meanRise-hipRise+scaleStretch)<.17&&Math.abs(meanRise)<.53;
    if(coherent){
      const trial=this.newFloor;
      const settled=trial&&Math.abs(curr.hipY-trial.pose.hipY)<.08*scale&&BODY_SIDES.every(side=>
        Math.abs(curr[side].y-trial.pose[side].y)<.075*scale&&
        Math.abs(curr[side].x-trial.pose[side].x)<.085*scale&&
        Math.abs(curr[side].z-trial.pose[side].z)<.11*scale);
      if(!settled)this.newFloor={from:now,pose:curr};
      else if(now-trial.from>=460){
        this.floor=curr;this.newFloor=undefined;this.phases={};this.support={left:undefined,right:undefined};
        this.jumped=false;
        return {status:'ready'};
      }
    }else this.newFloor=undefined;

    let active = false;
    for (const [i, side] of BODY_SIDES.entries()) {
      const other = BODY_SIDES[1 - i];
      const legsApart = (curr[other].y - curr[side].y - (floor[other].y - floor[side].y)) / scale;
      const kneeRise = ((floor[side].ky - floor[other].ky) - (curr[side].ky - curr[other].ky)) / scale;
      const planted = Math.abs(rises[1 - i]) < .17 && Math.abs(hipRise) < .42;
      const support = this.support[other];
      if (!planted || !support || Math.max(Math.abs(support.y - curr[other].y),
        Math.abs(support.x - curr[other].x), .65 * Math.abs(support.z - curr[other].z)) > .15 * scale) {
        this.support[other] = planted ? { from: now, x: curr[other].x, y: curr[other].y, z: curr[other].z } : undefined;
      }
      if (legsApart < .15 || !planted) {
        delete this.phases[side];
        continue;
      }
      if (now - (this.support[other]?.from ?? now) < 80 || legsApart < .24 || kneeRise < .16 || rises[i] < .22) continue;
      active = true;
      const phase = this.phases[side] ??= { at: now, samples: 0, fired: false };
      phase.samples++;
      if (phase.fired || phase.samples < 2 || now < this.nextAt) continue;
      const depth = (floor[side].z - floor[other].z - curr[side].z + curr[other].z) / scale;
      const shinForward = (curr[side].kz - curr[side].z - (floor[side].kz - floor[side].z)) / scale;
      const kick = depth > .38 && shinForward > .19;
      // A lift becomes a knee attack only after a brief hold, giving extension priority.
      if (kick || now - phase.at >= 230) {
        phase.fired = true;
        this.nextAt = now + 330;
        return { status: 'ready', event: send(`${kick ? 'kick' : 'knee'}_${side}`, side), active };
      }
    }
    // Follow slow camera drift only while both feet are down; never learn an elevated foot as floor.
    if (grounded && tall && !active && Math.abs(hipRise) < .36) {
      const mix = (a: number, b: number) => a + .075 * (b - a);
      for (const side of BODY_SIDES) {
        for (const key of ['x', 'y', 'z', 'ky', 'kz'] as const) floor[side][key] = mix(floor[side][key], curr[side][key]);
      }
      floor.hipY = mix(floor.hipY, hipY);
      floor.sy = mix(scale, sy);
    }
    return { status: 'ready', active };
  }
}
