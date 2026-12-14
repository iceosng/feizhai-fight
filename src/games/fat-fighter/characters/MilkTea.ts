import * as THREE from 'three';
import { NpcFighter } from '../fighters/NpcFighter';
import { boxingGlove, connectGlove, sculptor } from './BoxerModel';
import { sculptShoe } from './BoxerSculptures';
import { mold, withSquish } from './softMesh';

export class MilkTea extends NpcFighter {
  readonly displayName: string = '珍珠奶茶';
  protected override hitHeights = { face: 1.49, chin: 1.25, belly: 0.90, feet: 0.25 };
  private straw = new THREE.Group();
  private gloves: THREE.Group[] = [];
  private rests:THREE.Vector3[]=[];
  private pearls: {mesh:THREE.Mesh;home:THREE.Vector3}[]=[];
  protected override attackHand() { return this.gloves[this.activeSide<0?0:1]; }
  private arms: (() => void)[] = [];
  private eyes: THREE.Group[] = [];
  private cup!: THREE.Mesh;
  private cream = new THREE.Group();

  protected buildModel(): THREE.Object3D {
    const root = new THREE.Group();
    const kit = sculptor();
    const tea = 0xefb87f;
    const foam = 0xffedce;
    const ube = 0x945cba;
    const cherry = 0xf379a2;
    const ink = 0x321e3b;
    const ring = (color: number, radius: number, thickness: number, y: number) => {
      kit.part(root, new THREE.TorusGeometry(radius, thickness, 10, 40), color, 0, y, 0).rotation.x = Math.PI / 2;
    };

    const cupGeometry = withSquish(mold([
      [0.195, 0.20, 0.17], [0.232, 0.418, 0.381], [0.306, 0.485, 0.445],
      [0.49, 0.515, 0.475], [0.735, 0.546, 0.514], [0.983, 0.592, 0.552],
      [1.220, 0.635, 0.579], [1.478, 0.641, 0.595, 0.012],
      [1.676, 0.645, 0.602], [1.775, 0.613, 0.571], [1.808, 0.325, 0.292]
    ], { roundness: 0.79 }), 1.1, 0.57);
    const position = cupGeometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    const milk = new THREE.Color(tea);
    const lilac = new THREE.Color(ube);
    const tint = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const angle = Math.atan2(position.getX(i), position.getZ(i));
      const y = position.getY(i) - Math.cos(angle * 3 + 0.4) * 0.034;
      const blend = THREE.MathUtils.smoothstep(y, 0.716, 0.786) * (1 - THREE.MathUtils.smoothstep(y, 1.163, 1.226));
      tint.copy(milk).lerp(lilac, blend).toArray(colors, i * 3);
    }
    cupGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.cup = new THREE.Mesh(cupGeometry, new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.43, clearcoat: 0.36, clearcoatRoughness: 0.45
    }));
    root.add(this.cup);
    ring(cherry, 0.485, 0.033, 0.295);
    ring(0xffdbb7, 0.641, 0.041, 1.737);

    this.cream.position.y = 1.74;
    root.add(this.cream);
    kit.part(this.cream, mold([
      [-0.017, 0.588, 0.553], [0.048, 0.682, 0.638], [0.114, 0.660, 0.610],
      [0.189, 0.559, 0.516, 0.026, -0.028], [0.254, 0.456, 0.435, 0.017, -0.071],
      [0.346, 0.314, 0.290, 0.053, -0.104], [0.406, 0.155, 0.139, 0.069, -0.144],
      [0.457, 0.004, 0.004, 0.103, -0.173]
    ], {
      sculpt: (point, angle, height) => {
        const curls = 1 + Math.sin(angle * 7 - height * 5.4) * 0.082;
        point.x *= curls;
        point.z *= curls;
        point.y += Math.sin(angle * 7 - height * 4.1) * 0.029 * Math.sin(height * Math.PI);
      }
    }), foam, 0, 0, 0);
    for (const [x, y, z, color] of [
      [-0.348, 0.260, 0.331, 0xf389a8], [0.263, 0.263, 0.331, 0x9d85d6], [-0.16, 0.39, 0.123, 0xf5b271]
    ]) {
      kit.oval(this.cream, color, x, y, z, 0.060, 0.030, 0.031).rotation.z = x;
    }

    this.straw.position.set(0.225, 0.045, -0.152);
    this.cream.add(this.straw);
    kit.piping(this.straw, cherry, [[0.03, 0.13, 0], [0.087, 0.31, 0.03], [0.122, 0.46, 0.048],
      [0.186, 0.55, 0.073], [0.285, 0.61, 0.125]], 0.073);
    for (const [x, y, z] of [[0.069, 0.27, 0.024], [0.113, 0.438, 0.043], [0.218, 0.572, 0.09]]) {
      kit.oval(this.straw, foam, x, y, z, 0.074, 0.046, 0.074).rotation.z = -0.43;
    }
    const strawLip = kit.oval(this.straw, cherry, 0.286, 0.61, 0.125, 0.081, 0.028, 0.077);
    strawLip.rotation.z = -1.07;
    kit.oval(this.straw, ink, 0.306, 0.625, 0.133, 0.062, 0.014, 0.055).rotation.z = strawLip.rotation.z;

    for (const side of [-1, 1]) {
      const x = side * 0.209;
      const eye = new THREE.Group();
      eye.position.set(x, 1.456, 0.589);
      root.add(eye);
      this.eyes.push(eye);
      kit.oval(eye, foam, 0, 0, 0, 0.144, 0.126, 0.079).rotation.z = side * 0.11;
      kit.oval(eye, ink, -0.021, -0.008, 0.065, 0.068, 0.085, 0.034);
      kit.oval(eye, 0xffffff, -0.043, 0.028, 0.094, 0.024, 0.024, 0.01);
      kit.oval(root, ink, x, 1.615, 0.598, 0.095, 0.031, 0.033).rotation.z = side * 0.22;
      kit.oval(root, 0xff91a8, side * 0.37, 1.326, 0.532, 0.095, 0.046, 0.047);
      const glove = boxingGlove(kit, side, cherry, ink, foam);
      glove.position.set(side * 0.79, 1.09, 0.27);
      glove.rotation.z = -side * 0.25;
      this.gloves.push(glove);
      this.rests.push(glove.position.clone());
      root.add(glove);
      this.arms.push(connectGlove(kit, root, glove, new THREE.Vector3(side * 0.49, 1.04, 0.045), ube, cherry, side, 0.78));
      kit.part(root, sculptShoe(true), foam, side * 0.24, 0, 0.15);
      kit.part(root, sculptShoe(false), cherry, side * 0.24, 0, 0.15);
    }
    kit.oval(root, ink, 0, 1.266, 0.602, 0.111, 0.081, 0.035).rotation.z = -0.13;
    kit.oval(root, 0xff8996, 0.012, 1.228, 0.632, 0.071, 0.035, 0.016);
    kit.oval(root, foam, -0.027, 1.306, 0.63, 0.036, 0.023, 0.012);
    kit.oval(root, 0xf7dfa8, 0, 0.957, 0.595, 0.162, 0.14, 0.034);
    for (const x of [-0.057, 0, 0.057]) kit.oval(root, ink, x, 0.957, 0.626, 0.030, 0.030, 0.012);

    for (let i = 0; i < 7; i++) {
      const angle = (i - 3) * 0.40;
      const y = 0.44 + Math.sin(i * 2.4) * 0.105;
      const pearl = kit.oval(root, i % 2 ? ink : 0x65426d, Math.sin(angle) * 0.482, y, Math.cos(angle) * 0.472, 0.084, 0.084, 0.069);
      pearl.rotation.y = angle;
      this.pearls.push({mesh:pearl,home:pearl.position.clone()});
    }
    this.arms.forEach((connect) => connect());
    return root;
  }

  protected override onUpdate(): void {
    this.model.position.y += Math.abs(Math.sin(this.time*5))*.065*(1-this.reach)*(1-this.fall);
    this.cup.morphTargetInfluences![0] = this.wobble * 0.54 + this.windup * 0.16;
    this.cream.rotation.z = -this.wobble * 0.23 + Math.sin(this.time * 4.8) * 0.018;
    this.cream.scale.set(1 + this.wobble * 0.11, 1 - this.wobble * 0.15, 1 + this.wobble * 0.11);
    this.straw.rotation.z = -0.17 + Math.sin(this.time * 7) * 0.08 + this.windup * 0.27 - this.reach * 0.39 + this.wobble * 0.46;
    this.straw.rotation.x = -this.reach * 0.16 - this.wobble * 0.13;
    const blink = Math.pow(Math.max(0, Math.sin(this.time * 1.4)), 90);
    for (const eye of this.eyes) eye.scale.y = 1-Math.max(this.recoil*.8,blink*.9,this.fall*.88,this.triumph*.37);
    for(const [i,{mesh,home}] of this.pearls.entries()) {
      mesh.position.copy(home);
      mesh.position.y+=Math.sin(this.time*12+i*.71)*this.windup*.12 + this.reach*(.055+i*.014)+this.followThrough*.04;
      mesh.position.z+=this.reach*.035;
    }
    for (const [index, glove] of this.gloves.entries()) {
      const side = index === 0 ? -1 : 1;
      this.armPose(this.rests[index],side,glove,Math.sin(this.time*5+index)*.05);
      this.arms[index]();
    }
  }
}
