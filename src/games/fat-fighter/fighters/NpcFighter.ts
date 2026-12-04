import * as THREE from 'three';
import type { BoxerModel } from '../characters/BoxerModel';
import { ease, gelRebound, recoilMotion, strikeMotion } from './fighterMotion';
import { LAUNCH_SECONDS, type HitZone } from '../attackMoves';

export abstract class NpcFighter {
  model!: THREE.Object3D;
  protected basePos = new THREE.Vector3(1.65, 0, 0);
  protected baseRotY = -0.78;
  protected boxer?: BoxerModel;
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
  private strikeSide = 0;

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
    if (this.dead) this.koTime += dt;
    const pose = this.contact > 0 && !this.dead ? strikeMotion(this.strikeTime, this.contact, this.contact + this.recovery) : { windup: 0, reach: 0 };
    this.windup = pose.windup;
    this.reach = pose.reach;
    this.recoil = recoilMotion(this.hurtTime, 0.32);
    const ko = ease(0, 0.56, this.koTime);
    const flat = this.seatKnockdown ? ko : 0;
    const tumble = this.seatKnockdown ? 0 : ko;
    const bob = Math.sin(this.time * 4.8) * 0.035;
    const launch = Math.min(1, this.airTime / LAUNCH_SECONDS);
    const lift = Math.sin(launch * Math.PI) * (1 + launch * 0.20);
    const belly = this.hitRegion === 'belly';
    const trip = this.hitRegion === 'feet' ? this.recoil : 0;
    this.wobble = gelRebound(this.hurtTime) * (belly ? 1.46 : 1) + gelRebound(this.strikeTime - this.contact) * 0.38
      + gelRebound(this.koTime - 0.49) * 0.58 + gelRebound(this.airTime - LAUNCH_SECONDS) * 0.82;
    const height = 1 - this.windup * 0.089 - this.wobble * 0.126 + this.reach * 0.034;
    const width = 1 / Math.sqrt(height);
    this.model.position.set(
      this.basePos.x + this.windup * 0.29 - this.reach * 1.0 + this.recoil * (belly ? 0.16 : 0.30) + tumble * 0.54 + lift * 0.11 - flat * 0.08,
      (0.037 + bob + this.windup * 0.024) * (1 - ko) + Math.sin(ko * Math.PI) * 0.38 + lift * 0.97 + trip * 0.10 + flat * 0.49,
      this.basePos.z - this.reach * 0.025 + ko * 0.34 + trip * 0.14
    );
    this.model.rotation.set(-this.recoil * 0.16 - tumble * 0.55 - lift * 0.27 - flat * 0.32,
      this.baseRotY - this.reach * 0.31 + this.windup * 0.19 - lift * 0.24 + flat * 0.53,
      this.reach * 0.17 - this.windup * 0.18 - this.recoil * 0.20 - tumble * 1.46 - lift * 0.31 - trip * 0.19 + flat * 1.48);
    this.model.scale.set(this.bodyScale.x * width, this.bodyScale.y * height, this.bodyScale.z * width);

    if (this.boxer) {
      const headGel = gelRebound(this.hurtTime - 0.032) * (belly ? 0.46 : 0.81);
      this.boxer.head.rotation.set(this.recoil * -0.15 - headGel * 0.18, 0.14 + this.windup * 0.09, -this.recoil * 0.17 - headGel * 0.13 + bob * 0.7);
      this.boxer.expression(this.time + 1.4, Math.max(this.recoil, ko));
      this.boxer.deform(this.wobble * 0.69 + this.windup * 0.19, headGel * 0.68);
      for (const [index, glove] of this.boxer.gloves.entries()) {
        const rest = this.boxer.gloveRest[index];
        const side = index === 0 ? -1 : 1;
        const punch = index === this.strikeSide ? this.reach : 0;
        const load = index === this.strikeSide ? this.windup : 0;
        glove.position.set(rest.x - punch * (index === 0 ? 0.16 : 0.55) + side * load * 0.17,
          rest.y + bob * side + load * 0.32 + punch * 0.18 - this.recoil * 0.17 - ko * 0.37 + lift * (0.24 + side * 0.10),
          rest.z + punch * 0.84 - load * 0.23 - this.recoil * 0.13);
        glove.rotation.set(-punch * 1.12, 0, -side * (0.29 + punch * 0.32));
        const foot = this.boxer.feet[index];
        foot.position.copy(this.boxer.footRest[index]);
        foot.position.z += trip * side * 0.23 + lift * 0.09;
        foot.rotation.x = trip * -side * 0.36 + lift * 0.25;
      }
      this.boxer.connectArms();
    }
    this.onUpdate();

    if (wasFlashing) this.setTint((1 - ease(0.027, 0.22, this.hurtTime)) * 0.75);
    return wasAirborne && this.airTime >= LAUNCH_SECONDS;
  }

  onTelegraph(ms: number): void {
    this.contact = ms / 1000;
    this.strikeTime = 0;
    this.strikeSide = 1 - this.strikeSide;
  }

  onAttack(): void {
    // Combat owns the hit deadline even when rendering skips frames.
    this.strikeTime = this.contact;
    this.update(0);
  }

  cancelAttack(): void {
    this.strikeTime = Infinity;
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
