import * as THREE from 'three';
import type { BoxerModel } from '../characters/BoxerModel';
import { ease, gelRebound, recoilMotion, strikeMotion, combatLaneYaw, alignSocketDepth } from './fighterMotion';
import { LAUNCH_SECONDS, type HitZone } from '../attackMoves';
import { NPC_CHOREOGRAPHY, type Choreography } from './NpcChoreography';
import type { Pattern, SignatureCast } from '../Signatures';
import { poseSupportLeg } from '../characters/HeroPose';

export abstract class NpcFighter {
  model!: THREE.Object3D;
  protected basePos = new THREE.Vector3(1.65, 0, 0);
  protected baseRotY = combatLaneYaw('opponent');
  protected boxer?: BoxerModel;
  private strikeTargetDepth = 0;
  private readonly strikeSocket = new THREE.Vector3();
  private readonly strikeSocketOffset = new THREE.Vector3(0, .07, .17);
  setStrikeTargetDepth(z: number): void { this.strikeTargetDepth = Number.isFinite(z) ? z : 0; }
  private materials = new Set<THREE.MeshStandardMaterial>();
  private bodyScale = new THREE.Vector3(1, 1, 1);
  private contact = 0;
  private strikeTime = Infinity;
  private recovery = 0.31;
  private hurtTime = Infinity;
  private airTime = Infinity;
  private hitRegion: HitZone = 'face';
  protected hitHeights: Record<HitZone, number> = { face: 2.06, chin: 1.76, belly: 1.10, feet: 0.33 };
  protected time = 0;
  protected windup = 0;
  protected reach = 0;
  protected recoil = 0;
  protected wobble = 0;
  private koTime = 0;
  private dead = false;
  private seatKnockdown = false;
  protected activeSide=-1;
  private lastSide=-1;
  protected profile?: Choreography;
  protected cast?:SignatureCast;
  protected guard=0;
  protected followThrough=0;
  protected triumph=0;
  protected fall=0;
  private guardTime=Infinity;
  private victoryTime=Infinity;
  private stopTime=Infinity;
  private releasedWindup=0;
  get trail() { return this.profile?.trail ?? 'swing'; }
  setChoreography(pattern:Pattern) { this.profile=NPC_CHOREOGRAPHY[pattern]; return this; }
  protected attackHand():THREE.Object3D|undefined { return this.boxer?.gloves[this.activeSide<0?0:1]; }
  strikePoint() {
    return this.attackHand()?.localToWorld(this.strikeSocketOffset.clone()) ??
      this.model.localToWorld(new THREE.Vector3(0,1.3,.61));
  }

  protected armPose(home:THREE.Vector3, side:number, glove:THREE.Object3D, bob:number) {
    const p=this.profile;
    const powered=side===this.activeSide;
    const together=this.cast?(p?.together??0):.14;
    const punch=this.reach*(powered?1:together);
    const load=this.windup*(powered?1:Math.max(.30,together));
    const adv=this.followThrough*(powered?1:together);
    const useSignature=Number(!!p&&!!this.cast);
    const celebrate=side===1?this.triumph:this.triumph*.26;
    const cock=p?.cock??[0,0,0], send=p?.send??[0,0,0];
    const guard=this.guard*(1-punch);
    glove.position.set(home.x + side*(load*(.16+(cock[0]-.16)*useSignature) +
      punch*(-.23+(send[0]+.23)*useSignature)-guard*.23+this.fall*.24+celebrate*.21) - adv*.067,
      home.y + bob + load*(.28+(cock[1]-.28)*useSignature)+punch*(.22+(send[1]-.22)*useSignature)
        +guard*.39-this.recoil*.15-this.fall*(side===1?.34:.62)+celebrate*.73,
      home.z + punch*(.81+(send[2]-.81)*useSignature)+load*(-.18+(cock[2]+.18)*useSignature)+guard*.18-this.recoil*.13-celebrate*.16+adv*.11);
    glove.rotation.set(-punch*(1.03+send[1]*useSignature*.38)-celebrate*.66-guard*.27+.16*load,
      side*(guard*.16+useSignature*punch*send[0]*1.1), -side*(.26+.26*punch+.37*this.fall+.25*celebrate));
    if (powered && together < .8) {
      alignSocketDepth(glove, this.strikeSocketOffset, this.strikeSocket, this.strikeTargetDepth, punch, .75);
    }
  }

  abstract readonly displayName: string;
  protected abstract buildModel(): THREE.Object3D;
  protected onUpdate(): void {}

  init(scene: THREE.Scene): void {
    this.model = this.buildModel();
    this.model.position.copy(this.basePos);
    this.model.rotation.y = this.baseRotY;
    this.bodyScale.copy(this.model.scale);
    this.model.traverse((mesh) => {
      if (mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshStandardMaterial) {
        this.materials.add(mesh.material);
      }
    });
    scene.add(this.model);
  }

  update(dt: number): boolean {
    const wasFlashing = this.hurtTime < 0.23;
    const wasAirborne = this.airTime < LAUNCH_SECONDS;
    this.time += dt;
    this.hurtTime += dt;
    this.airTime += dt;
    this.strikeTime += dt;
    this.guardTime+=dt;
    this.stopTime+=dt;
    this.victoryTime+=dt;
    this.guard=this.dead?0:recoilMotion(this.guardTime,.29);
    const victoryAge=this.victoryTime;
    this.triumph=Number.isFinite(victoryAge)?ease(.10,.42,victoryAge)*(.79+.21*Math.sin(victoryAge*8)):0;
    if (this.dead) this.koTime += dt;
    const pose = this.contact > 0 && !this.dead ? strikeMotion(this.strikeTime, this.contact, this.contact + this.recovery) : { windup: 0, reach: 0 };
    const cancelled=this.releasedWindup*(1-ease(0,.18,this.stopTime));
    this.windup = Math.max(pose.windup,cancelled);
    this.reach = pose.reach;
    this.followThrough=this.dead||!Number.isFinite(this.strikeTime)?0:
      ease(this.contact+.015,this.contact+.12,this.strikeTime)*(1-ease(this.contact+.14,this.contact+this.recovery,this.strikeTime));
    this.recoil = recoilMotion(this.hurtTime, 0.32);
    const ko = ease(0, 0.56, this.koTime);
    this.fall=ko;
    const flat = this.seatKnockdown ? ko : 0;
    const tumble = this.seatKnockdown ? 0 : ko;
    const gait=this.profile?.gait;
    const bob = Math.sin(this.time * (gait==='hop'?6.8:gait==='plant'?3.6:4.8)) * (gait==='hop'?.044:.025);
    const profile=this.profile;
    const signal=this.cast && profile && !this.dead;
    const signed=this.activeSide;
    const curve=(i:0|1|2|3|4|5)=>signal?profile.prep[i]*this.windup+profile.hit[i]*this.reach+profile.exit[i]*this.followThrough:0;
    const real=!signal||!this.cast?.phase.fake;
    const threat=real?1:.58;
    const launch = Math.min(1, this.airTime / LAUNCH_SECONDS);
    const lift = Math.sin(launch * Math.PI) * (1 + launch * 0.20);
    const belly = this.hitRegion === 'belly';
    const trip = this.hitRegion === 'feet' ? this.recoil : 0;
    this.wobble = gelRebound(this.hurtTime) * (belly ? 1.46 : 1) + gelRebound(this.strikeTime - this.contact) * 0.38
      + gelRebound(this.koTime - 0.49) * 0.58 + gelRebound(this.airTime - LAUNCH_SECONDS) * 0.82;
    const height = 1 - this.windup * 0.089 - this.wobble * 0.126 + this.reach * 0.034;
    const width = 1 / Math.sqrt(height);
    this.model.position.set(
      this.basePos.x + (signal?curve(0)*threat:this.windup*.22-this.reach*.82) + this.recoil * (belly ? 0.16 : 0.30) + tumble * 0.54 + lift * 0.11 - flat * 0.08,
      (0.037+bob+this.windup*.019)*(1-ko)+curve(1)*threat+Math.sin(ko*Math.PI)*.38+lift*.97+trip*.10+flat*.49+this.triumph*.14-this.guard*.055,
      this.basePos.z + curve(2)*signed*threat - this.reach*.023 + ko*.34 + trip*.14
    );
    this.model.rotation.set(curve(3)*threat-this.recoil*.16-tumble*.55-lift*.27-flat*.32+this.guard*.10,
      this.baseRotY+(signal?curve(4)*signed*threat*.66:signed*(this.reach*.10-this.windup*.14))-lift*.24+flat*.53-this.triumph*.11,
      (signal?curve(5)*threat:this.reach*.17-this.windup*.18)-this.recoil*.20-tumble*1.46-lift*.31-trip*.19+flat*1.48+this.triumph*.07);
    this.model.scale.set(this.bodyScale.x * width, this.bodyScale.y * height, this.bodyScale.z * width);

    if (this.boxer) {
      const headGel = gelRebound(this.hurtTime - 0.032) * (belly ? 0.46 : 0.81);
      this.boxer.head.rotation.set(this.recoil * -0.15 - headGel * 0.18, 0.075 + this.windup * 0.09, -this.recoil * 0.17 - headGel * 0.13 + bob * 0.7);
      this.boxer.expression(this.time + 1.4, Math.max(this.recoil, ko),this.triumph>.45,Math.max(this.windup,this.reach)*.71);
      this.boxer.body.rotation.set(.11*this.guard,curve(4)*-.29,.07*curve(5));
      this.boxer.deform(this.wobble * 0.69 + this.windup * 0.19, headGel * 0.68);
      for (const [index, glove] of this.boxer.gloves.entries()) {
        const rest = this.boxer.gloveRest[index];
        const side = index === 0 ? -1 : 1;
        this.armPose(rest,side,glove,bob*side);
        glove.position.y+=lift*(.24+side*.10);
        const foot = this.boxer.feet[index];
        foot.position.copy(this.boxer.footRest[index]);
        foot.position.x+=side*this.guard*.065;
        foot.position.z+=trip*side*.23+lift*.09+this.reach*.17*side+this.fall*.14*side;
        foot.position.y+=this.guard*.04+lift*.13+this.fall*.15*(index+1)+this.triumph*.09*index;
        foot.rotation.x=trip*-side*.36+lift*.25+this.reach*.28*side+this.fall*.33;
        poseSupportLeg(this.boxer,index,1+this.guard*.3);
      }
      this.boxer.connectArms();
    }
    this.onUpdate();

    if (wasFlashing) this.setTint((1 - ease(0.027, 0.22, this.hurtTime)) * 0.75);
    return wasAirborne && this.airTime >= LAUNCH_SECONDS;
  }

  onTelegraph(ms: number, cast?:SignatureCast): void {
    this.contact = ms / 1000;
    this.cast=cast;
    this.strikeTime = 0;
    this.stopTime=Infinity;
    this.releasedWindup=0;
    this.lastSide *= -1;
    this.activeSide=cast?(cast.phase.direction==='left'?-1:1):this.lastSide;
    this.recovery=cast ? (cast.final ? .43 : .29) : .31;
  }

  onAttack(): void {
    // Combat owns the hit deadline even when rendering skips frames.
    if(!(this.contact>0))this.onTelegraph(360);
    this.strikeTime = this.contact;
    this.update(0);
  }

  cancelAttack(immediate=false): void {
    this.releasedWindup=immediate?0:this.windup;
    this.stopTime=0;
    this.strikeTime=Infinity;
    if(immediate)this.cast=undefined;
  }

  onShield():void { if(!this.dead)this.guardTime=0; }
  onVictory():void {
    this.cancelAttack(true);
    this.victoryTime=0;
  }

  hitPoint(zone: HitZone): THREE.Vector3 {
    const y = this.hitHeights[zone] * (this.boxer?.body.scale.y ?? 1);
    return this.model.localToWorld(new THREE.Vector3(-0.07, y, zone === 'feet' ? 0.37 : 0.56));
  }

  onHurt(zone: HitZone): void {
    this.hurtTime = 0;
    this.hitRegion = zone;
    if (zone === 'chin' && this.airTime >= LAUNCH_SECONDS) this.airTime = 0;
    this.setTint(0.75);
  }

  seatPoint(): THREE.Vector3 {
    const scale = this.boxer?.body.scale ?? this.bodyScale;
    return this.model.localToWorld(new THREE.Vector3(0, 1.10 * scale.y, 0.31 * scale.z));
  }

  onKO(seatKnockdown = false): void {
    this.seatKnockdown = seatKnockdown;
    this.cancelAttack(true);
    this.victoryTime=Infinity;
    this.dead = true;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.model);
    const geometries = new Set<THREE.BufferGeometry>();
    this.model.traverse((mesh) => {
      if (mesh instanceof THREE.Mesh) geometries.add(mesh.geometry);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.materials.clear();
  }

  private setTint(amount: number): void {
    for (const material of this.materials) {
      material.emissive.setHex(0x8d3830);
      material.emissiveIntensity = amount;
    }
  }
}
