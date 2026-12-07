import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { PoseSample } from '../../../core/runtime/HumanRuntime';
import type { JointName } from '../../../core/types';
import { cuffPoint, pinCuff, type BoxerModel } from '../characters/BoxerModel';

const SIDES = ['left', 'right'] as const;
const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);
const range = MathUtils.clamp;
type Mark = { point: Vector3; at: number };
const BODY_POINTS: JointName[] = ['nose','left_eye','right_eye',
  ...SIDES.flatMap(side => (['shoulder','elbow','wrist','hip','knee','ankle','heel','foot'] as const)
    .map(joint => `${side}_${joint}` as JointName))];

/** Camera view → local cartoon rig. This never emits input or changes health. */
export class LiveBody {
  private marks: Partial<Record<JointName, Mark>> = {};
  private restHip: Vector3 | null = null;
  private restFloor: number | null = null;
  private torso = 0;
  private at = -Infinity;
  private track = false;
  private weight = 0;
  private limbBlend = [0, 0, 0, 0];
  private readonly tips = SIDES.map(() => ({elbow:new Vector3(),
    knee:new Vector3(), boot:new Vector3(), shoe:new Vector3(), wrist:new Vector3()}));
  private readonly renderedElbows = [new Vector3(), new Vector3()];
  private readonly handBasis = new Matrix4();
  private readonly handRotation = new Quaternion();
  private readonly wristAnchor = new Vector3();
  private readonly cuffOffset = new Vector3();
  private readonly handX = new Vector3();
  private readonly handY = new Vector3();
  private readonly handZ = new Vector3();
  private readonly facingZ = new Vector3(0,0,1);

  clear(): void {
    this.marks = {};
    this.restHip = null;
    this.restFloor = null;
    this.torso = 0;
    this.track = false;
    this.at = -Infinity;
    this.weight = 0;
    this.limbBlend.fill(0);
  }

  observe(sample: PoseSample | null, aspect = 1, legsReady = false): void {
    if (!sample) { this.track = false; return; }
    const now = sample.timestamp;
    if (!Number.isFinite(now)) return;
    if (now < this.at || now - this.at > 320) this.clear();
    const elapsed = now - this.at;
    this.at = now;
    const a = range(aspect || 1, .55, 2.25);
    for (const name of BODY_POINTS) {
      const joint = sample.joints[name];
      if (!joint || joint.confidence < (/_foot$|_heel$/.test(name) ? .42 : .48)) continue;
      const {x,y,z} = joint.raw;
      if (![x,y,z].every(Number.isFinite) || x < -.15 || x > 1.15 || y < -.15 || y > 1.15) continue;
      const point = new Vector3(-x * a, -y, -z * a);
      const last = this.marks[name];
      if (!last || now - last.at > 140) this.marks[name] = {point, at:now};
      else {
        // High speed uses less smoothing so punches do not trail the arms.
        const speed = last.point.distanceTo(point) / Math.max(this.torso || .28, .12);
        const dt = range(elapsed, 8, 65);
        last.point.lerp(point, 1 - Math.exp(-dt / (speed > .18 ? 18 : 42)));
        last.at = now;
      }
    }
    const hip = this.mid('left_hip','right_hip');
    const shoulder = this.mid('left_shoulder','right_shoulder');
    this.track = !!hip && !!shoulder;
    if (!hip || !shoulder) return;
    const size = hip.distanceTo(shoulder);
    if (size > .08 && size < .65) {
      this.torso = this.torso ? MathUtils.lerp(this.torso, range(size, this.torso * .83, this.torso * 1.17), .10) : size;
      this.restHip ??= hip.clone();
    }
    const floor = this.floor();
    if (legsReady && floor !== null && this.restFloor === null) this.restFloor = floor;
  }

  private get(name: JointName): Vector3 | null {
    const m = this.marks[name];
    return m && this.at - m.at <= 105 ? m.point : null;
  }
  private mid(a: JointName,b: JointName): Vector3 | null {
    const p = this.get(a), q = this.get(b);
    return p && q ? p.clone().lerp(q,.5) : null;
  }
  private floor(): number | null {
    const feet = SIDES.map(s => this.get(`${s}_ankle`));
    return feet.every(Boolean) ? Math.min(feet[0]!.y, feet[1]!.y) : null;
  }

  /** Returns the camera-pose blend. Scripted demos/KO never call this. */
  apply(rig: BoxerModel, dt: number, groundX: number, facing: number, hurt: number, slouch: number,
    normalScale: readonly [number,number,number], walkBlend = 0): number {
    const hip = this.mid('left_hip','right_hip'), shoulder = this.mid('left_shoulder','right_shoulder');
    const usable = this.track && this.torso > .08 && !!hip && !!shoulder && !!this.restHip;
    this.weight = MathUtils.lerp(this.weight, Number(usable), 1 - Math.exp(-(usable ? 29 : 12)*dt));
    if (this.weight < .005 || !this.restHip || !this.torso || !hip || !shoulder) return 0;
    const w = this.weight, scale = 1 / this.torso;
    const rise = (hip.y - this.restHip.y)*scale;
    const slide = (hip.x - this.restHip.x)*scale;
    const torso = shoulder.clone().sub(hip).multiplyScalar(scale);
    const across = this.get('right_shoulder')!.clone().sub(this.get('left_shoulder')!);
    const yaw = range(-across.z / Math.max(Math.abs(across.x),this.torso*.48), -.42, .42);
    // Locomotion moves the root; the retarget layer adds only a small balance shift.
    rig.root.position.x = MathUtils.lerp(rig.root.position.x, groundX+range(slide*.21,-.18,.18)*(1-walkBlend*.72)-hurt*.24,w);
    rig.root.position.z *= 1 - w;
    rig.root.rotation.x = MathUtils.lerp(rig.root.rotation.x,-range(torso.z*.50,-.33,.33)-hurt*.10,w);
    rig.root.rotation.y = MathUtils.lerp(rig.root.rotation.y,facing+yaw*.68,w);
    rig.root.rotation.z = MathUtils.lerp(rig.root.rotation.z,-range(torso.x*.76,-.46,.46)+hurt*.18,w);
    rig.body.scale.lerp(new Vector3(...normalScale),w);
    const leftEye = this.get('left_eye'), rightEye = this.get('right_eye');
    const nose = this.get('nose');
    if (nose && leftEye && rightEye) {
      const eyes = leftEye.clone().lerp(rightEye,.5);
      rig.head.rotation.set(MathUtils.lerp(rig.head.rotation.x,slouch+range((.12-(eyes.y-nose.y)*scale)*.75,-.25,.25),w),
        MathUtils.lerp(rig.head.rotation.y,range((nose.x-eyes.x)*scale*1.8,-.42,.42),w),
        MathUtils.lerp(rig.head.rotation.z,range((rightEye.y-leftEye.y)*scale*1.35,-.45,.45),w));
    }
    let lowest = Infinity;
    for (const [i, side] of SIDES.entries()) {
      const sign = i === 0 ? -1 : 1;
      const sh = this.get(`${side}_shoulder`), el = this.get(`${side}_elbow`), wr = this.get(`${side}_wrist`);
      const h = this.get(`${side}_hip`), k = this.get(`${side}_knee`), a = this.get(`${side}_ankle`);
      const armReady = !!sh && !!el && !!wr && this.track;
      const legReady = !!h && !!k && !!a && this.track && this.restFloor !== null;
      const blend = (part: number, ready: boolean) =>
        this.limbBlend[part] = MathUtils.lerp(this.limbBlend[part], Number(ready), 1-Math.exp(-(ready ? 33 : 15)*dt));
      const wa = blend(i, armReady)*w, wl = blend(i+2, legReady)*w*(1-walkBlend*.88);
      const t = this.tips[i], glove = rig.gloves[i], hipAnchor = rig.legs[i].position;
      const shoulderAnchor = new Vector3(sign*.48,1.43,.015);
      if (armReady) {
        t.elbow.copy(el).sub(sh).multiplyScalar(scale*.65).clampLength(0,.58).add(shoulderAnchor);
        t.wrist.copy(wr).sub(el).multiplyScalar(scale*.62).clampLength(0,.56);
      }
      // Blend the cuff position, not the oversized glove's center. Then solve
      // glove orientation and pin its opening back onto the same wrist point.
      glove.position.lerp(rig.gloveRest[i],w);
      const wrist = cuffPoint(glove,this.wristAnchor);
      const fakeElbow = this.renderedElbows[i].copy(shoulderAnchor).lerp(wrist,.48)
        .add(new Vector3(sign*.085,-.13,0));
      if (wa > .002) {
        const trackedWrist=t.elbow.clone().add(t.wrist);
        trackedWrist.z=Math.max(trackedWrist.z,.26-Math.abs(trackedWrist.x)*.28);
        wrist.lerp(trackedWrist,wa);
        fakeElbow.lerp(t.elbow,wa);
        const y=this.handY.subVectors(wrist,fakeElbow);
        if(y.lengthSq()>.003){
          y.normalize();
          const x=this.handX.crossVectors(y,this.facingZ);
          if(x.lengthSq()<.016) x.set(1,0,0).addScaledVector(y,-y.x);
          x.normalize();
          const z=this.handZ.crossVectors(x,y);
          this.handRotation.setFromRotationMatrix(this.handBasis.makeBasis(x,y,z));
          glove.quaternion.slerp(this.handRotation,wa*.87);
        }
        pinCuff(glove,wrist,this.cuffOffset);
      }
      const leg = rig.legs[i], foot = rig.feet[i], shin = rig.attackShins[i];
      const rest = rig.footRest[i];
      if (legReady) {
        t.knee.copy(k).sub(h).multiplyScalar(scale*.45).clampLength(0,.52).add(hipAnchor);
        t.boot.copy(a).sub(k).multiplyScalar(scale*.40).clampLength(0,.53).add(t.knee).sub(new Vector3(0,.16,.022));
        const toe = this.get(`${side}_foot`), heel = this.get(`${side}_heel`);
        t.shoe.set(0,0,0);
        if (toe && heel) {
          t.shoe.x = range(-(toe.y-heel.y)*scale*1.55,-.59,.59);
          t.shoe.y = range((toe.x-heel.x)*scale*1.38,-.48,.48);
        }
      }
      foot.position.lerp(rest,w*(1-walkBlend)).lerp(t.boot,wl);
      foot.rotation.x = MathUtils.lerp(foot.rotation.x,t.shoe.x,wl);
      foot.rotation.y = sign*.17+t.shoe.y*wl;
      if (wl > .035 && shin) {
        const knee = new Vector3(0,-.34,0).add(hipAnchor).lerp(t.knee,wl);
        const thigh = knee.clone().sub(hipAnchor);
        leg.quaternion.setFromUnitVectors(DOWN,thigh.clone().normalize());
        leg.scale.y = Math.max(.18,thigh.length()/.34);
        const ankle = foot.position.clone().add(new Vector3(0,.16,.022));
        const lower = ankle.clone().sub(knee);
        shin.visible = true;
        shin.position.copy(knee).lerp(ankle,.5);
        shin.quaternion.setFromUnitVectors(UP,lower.clone().normalize());
        shin.scale.y = Math.max(.10,lower.length()*.5+.085);
      } else {
        leg.rotation.x *= 1-w;
        leg.scale.y = MathUtils.lerp(leg.scale.y,1,w);
        if (shin && w > .5) shin.visible = false;
      }
      if (legReady && wl > .65) lowest = Math.min(lowest,foot.position.y);
    }
    const floor = this.floor();
    const airborne = floor !== null && this.restFloor !== null && rise > .08
      ? range((floor-this.restFloor)*scale*.65-.055,0,.48) : 0;
    const height = Number.isFinite(lowest) ? range(-lowest*rig.body.scale.y+airborne,-.46,.5)
      : range(rise*.60,-.32,.30);
    rig.root.position.y = MathUtils.lerp(rig.root.position.y,height,w*(1-walkBlend*.85));
    rig.connectArms(this.renderedElbows);
    return w;
  }
}
