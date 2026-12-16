import * as T from 'three';
import type { Stage } from '../Campaign';
import { NpcFighter } from '../fighters/NpcFighter';
import { boxingGlove, connectGlove, createBoxer, sculptor, type BoxerAvatar } from './BoxerModel';
import { MilkTea } from './MilkTea';
import { signatureFor } from '../Signatures';

const INK = 0x242438;
const WHITE = 0xfff1d9;
const GOLD = 0xffc766;

/** The opponents have distinct body geometry. Only the strike clock and arm
 * connectors are shared; the milk tea and the mirror each have their own rig. */
export function campaignOpponent(stage: Stage, _index: number, avatar: BoxerAvatar = 'original'): NpcFighter {
  const npc=stage.id==='boba'?new PearlTyrant():stage.id==='future'?new MirrorRival(stage, avatar):new ToonObstacle(stage);
  const signature=signatureFor(stage.id);
  return signature?npc.setChoreography(signature.pattern):npc;
}

class PearlTyrant extends MilkTea {
  override readonly displayName = '珍珠暴君';
  protected override buildModel() {
    const root = super.buildModel();
    // The straw is a scepter; this dessert really did crown itself.
    const kit = sculptor();
    const rim = kit.part(root, new T.TorusGeometry(0.52, 0.047, 10, 30), GOLD, 0, 1.87, 0);
    rim.rotation.x = Math.PI / 2;
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * 2 * i / 7;
      const x = Math.sin(a) * 0.51, z = Math.cos(a) * 0.51;
      const spike = kit.part(root, new T.ConeGeometry(0.1, 0.28, 4), GOLD, x, 2.01, z);
      spike.rotation.set(z * 0.25, a, -x * 0.25);
      kit.oval(root, i % 2 ? 0xfa6eaa : 0x8662ea, x, 1.93, z * 1.08, 0.07, 0.072, 0.052);
    }
    return root;
  }
}

class MirrorRival extends NpcFighter {
  get displayName() { return this.stage.name; }
  constructor(private readonly stage: Stage, private readonly avatar: BoxerAvatar) { super(); }
  protected override hitHeights = { face: 2.18, chin: 1.88, belly: 1.16, feet: 0.31 };
  protected override buildModel() {
    this.boxer = createBoxer('player', { top: 0x414d8d, glove: 0x798af1, trim: 0xe5ebff, pants: 0x26294a, cuff: 0x353960 });
    this.boxer.setAvatar(this.avatar, true);
    this.boxer.root.scale.set(0.82, 1.03, 0.82);
    const { head, body } = this.boxer;
    const k = sculptor();
    // Swept crystalline quiff + opaque reflections retain the hero's face,
    // but the tense angular pose reads like a different person at a distance.
    for (let i = 0; i < (this.avatar === 'xiaoman' ? 0 : 3); i++) {
      const spike = k.part(head, new T.ConeGeometry(0.16 - i * 0.023, 0.37 - i * 0.066, 4), i === 0 ? 0x6977c1 : 0x343565,
        0.16 - i * 0.20, 0.29 + i * 0.01, 0.11 - i * 0.051);
      spike.rotation.z = -0.72;
    }
    for (const side of [-1, 1]) {
      const lens = k.part(head, new T.OctahedronGeometry(0.16), 0x7fb4e3, side * 0.18, 0.06, 0.47);
      lens.scale.set(1.35, 0.65, 0.23);
      lens.rotation.z = side * 0.13;
      k.box(body, 0xaab7fa, side * 0.43, 1.43, 0.10, 0.40, 0.125, 0.32, 0.04).rotation.z = side * -0.20;
    }
    k.part(body, new T.OctahedronGeometry(0.115), 0x9edbff, 0, 1.23, 0.39);
    return this.boxer.root;
  }
}

type Kit = ReturnType<typeof sculptor>;
type FaceStyle = 'round' | 'grump' | 'sleep' | 'goofy' | 'grid' | 'panic';
type Spin = { group: T.Object3D; offset: number; speed: number; amplitude: number; axis: 'x' | 'y' | 'z' };

class ToonObstacle extends NpcFighter {
  get displayName() { return this.stage.name; }
  private readonly k: Kit = sculptor();
  private actor = new T.Group();
  private accents: Spin[] = [];
  private eyes: T.Group[] = [];
  private mouths: T.Group[] = [];
  private arms: { glove: T.Group; home: T.Vector3; link: () => void; side: number }[] = [];
  private feet: {joint:T.Group; home:T.Vector3; side:number}[]=[];
  private panels: {node:T.Group; side:number}[]=[];
  private ports: T.Object3D[]=[];
  private labels: { material: T.MeshBasicMaterial; map: T.CanvasTexture }[] = [];

  constructor(private readonly stage: Stage) { super(); }
  protected override attackHand() { return this.arms[this.activeSide<0?0:1]?.glove; }

  private mark(parent: T.Object3D, label: string, x: number, y: number, z: number, w: number, bg: string, ink: string, angle = 0) {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 65px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ink;
    ctx.fillText(label, 128, 51, 238);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const mesh = new T.Mesh(new T.PlaneGeometry(w, w * 0.375), material);
    mesh.position.set(x, y, z);
    mesh.rotation.z = angle;
    parent.add(mesh);
    this.labels.push({ material, map });
  }

  private group(x: number, y: number, z: number, parent: T.Object3D = this.actor) {
    const group = new T.Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  }

  private disc(parent: T.Object3D, color: number, x: number, y: number, z: number, r: number, depth: number, sides = 28) {
    const mesh = this.k.part(parent, new T.CylinderGeometry(r, r, depth, sides), color, x, y, z);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }

  private face(parent: T.Object3D, x: number, y: number, z: number, size: number, style: FaceStyle, tilt = 0) {
    const f = this.group(x, y, z, parent);
    f.scale.setScalar(size);
    f.rotation.z = tilt;
    const k = this.k;
    for (const side of [-1, 1]) {
      const eye = this.group(side * 0.17, side === 1 && style === 'goofy' ? -0.014 : 0.024, 0, f);
      this.eyes.push(eye);
      const wide = style === 'grid' ? 0.085 : style === 'goofy' && side === 1 ? 0.112 : 0.092;
      const height = style === 'sleep' ? 0.036 : style === 'grump' ? 0.059 : style === 'panic' ? 0.104 : wide * 0.93;
      const brow = (style === 'grump' || style === 'grid' ? -1 : style === 'sleep' ? 0.2 : 0.7) * side;
      if (style === 'grid') k.box(eye, 0xd7ffed, 0, 0, 0.018, wide * 2, height * 2.12, 0.04, 0.018);
      else k.oval(eye, WHITE, 0, 0, 0, wide, height, 0.042).rotation.z = side * 0.16;
      const irisX = style === 'goofy' ? side * -0.031 : -0.020;
      if (style === 'grid') k.box(eye, INK, irisX, -0.006, 0.047, 0.064, 0.081, 0.022, 0.011);
      else k.oval(eye, INK, irisX, -0.002, 0.037, 0.045, height * 0.75, 0.019);
      k.oval(eye, 0xffffff, irisX - 0.014, height * 0.33, 0.056, 0.018, 0.018, 0.007);
      k.oval(f, INK, side * 0.17, height + 0.077, 0.018, 0.087, 0.023, 0.022).rotation.z = brow * 0.33;
      if (style !== 'grid') k.oval(f, 0xf37f9b, side * 0.264, -0.095, 0.005, 0.049, 0.025, 0.019);
    }
    const mouth = this.group(style === 'goofy' ? 0.04 : 0, -0.148, 0.025, f);
    mouth.rotation.z = style === 'goofy' || style === 'grump' ? 0.21 : 0;
    const shape = style === 'sleep' ? [0.081, 0.051] : style === 'panic' ? [0.072, 0.092] : style === 'grump' ? [0.132, 0.043] : [0.128, 0.065];
    k.oval(mouth, INK, 0, 0, 0, shape[0], shape[1], 0.030);
    if (style === 'sleep') k.oval(mouth, 0x84daff, 0.081, -0.012, 0.048, 0.040, 0.046, 0.026);
    else {
      k.box(mouth, WHITE, 0.008, shape[1] * 0.39, 0.027, shape[0] * 1.16, shape[1] * 0.51, 0.023, 0.012);
      k.oval(mouth, 0xfb718d, 0.015, -shape[1] * 0.42, 0.031, shape[0] * 0.49, shape[1] * 0.36, 0.015);
    }
    this.mouths.push(mouth);
  }

  private soles(color: number, x: number, type: 'boots' | 'claws' | 'slippers' = 'boots') {
    for (const side of [-1, 1]) {
      const g = this.group(x * side, 0, 0.035);
      g.rotation.y = side * 0.16;
      this.feet.push({joint:g,home:g.position.clone(),side});
      const k = this.k;
      if (type === 'claws') {
        k.oval(g, color, 0, 0.17, -0.02, 0.20, 0.14, 0.22);
        for (let i = -1; i <= 1; i++) {
          const talon = k.part(g, new T.ConeGeometry(0.078, 0.21, 4), GOLD, i * 0.116, 0.1, 0.18);
          talon.rotation.x = Math.PI / 2;
        }
      } else if (type === 'slippers') {
        k.oval(g, WHITE, 0, 0.075, 0.10, 0.23, 0.061, 0.33);
        k.oval(g, color, 0, 0.16, 0.19, 0.224, 0.12, 0.22);
        for (const end of [-1, 1]) k.oval(g, WHITE, end * 0.12, 0.28, 0.29, 0.043, 0.091, 0.055);
        k.oval(g, INK, 0, 0.16, 0.398, 0.048, 0.024, 0.012);
      } else {
        k.box(g, INK, 0, 0.076, 0.12, 0.38, 0.15, 0.61, 0.057);
        k.box(g, color, 0, 0.201, 0.103, 0.33, 0.205, 0.55, 0.05);
        k.box(g, WHITE, 0, 0.274, 0.184, 0.17, 0.029, 0.10, 0.01);
      }
    }
  }

  private rigArms(width: number, y: number, color: number, grip: number, size: number, gripType: 'glove' | 'block' | 'paper' = 'glove') {
    const k = this.k;
    for (const side of [-1, 1]) {
      const home = new T.Vector3(side * (width + 0.18), y + side * 0.035, 0.385);
      const glove = gripType === 'glove' ? boxingGlove(k, side, color, INK, WHITE) : new T.Group();
      if (gripType === 'block') {
        k.box(glove, color, 0, 0, 0, 0.45, 0.54, 0.46, 0.07);
        k.box(glove, GOLD, 0, 0.02, 0.237, 0.14, 0.46, 0.013, 0.006);
      } else if (gripType === 'paper') {
        const kite = k.part(glove, new T.OctahedronGeometry(0.27), color, 0, 0, 0);
        kite.scale.set(1.14, 1.29, 0.54);
        kite.rotation.z = side * -0.29;
        k.box(glove, WHITE, 0, 0, 0.11, 0.19, 0.026, 0.02, 0.009).rotation.z = side * 0.8;
      }
      glove.scale.setScalar(size);
      glove.position.copy(home);
      glove.rotation.z = side * -0.23;
      this.actor.add(glove);
      const link = connectGlove(k, this.actor, glove, new T.Vector3(side * Math.max(0.21, width * 0.71), y + 0.095, -0.09), grip, grip, side, size);
      link();
      this.arms.push({ glove, link, home, side });
    }
  }

  protected override buildModel() {
    const root = new T.Group();
    const a = this.actor;
    const k = this.k;
    const c = this.stage.color;
    root.add(a);
    switch (this.stage.id) {
      case 'delivery': {
        // The delivery giant IS the insulated box, with price stickers,
        // a hinged lid, tape across his belly, and forklift heels.
        this.hitHeights = { face: 1.72, chin: 1.41, belly: 0.90, feet: 0.24 };
        k.box(a, 0xb65126, 0, 1.14, 0, 1.52, 1.57, 0.87, 0.11);
        k.box(a, 0xf69446, 0, 1.02, 0.426, 1.42, 1.33, 0.13, 0.08);
        k.box(a, 0xffde9c, 0, 0.89, 0.498, 0.28, 1.02, 0.03, 0.01).rotation.z = 0.07;
        const lid = this.group(0, 1.96, -0.26);
        k.box(lid, c, 0, 0, 0.17, 1.69, 0.20, 0.93, 0.07);
        k.box(lid, INK, 0, 0.13, -0.02, 0.64, 0.19, 0.18, 0.06);
        k.box(lid, c, 0, 0.08, 0.08, 0.42, 0.12, 0.12, 0.05);
        this.accents.push({ group: lid, axis:'x', offset:0.14, speed:4.5, amplitude:0.1 });
        this.face(a, 0, 1.58, 0.51, 1.42, 'grump', -0.1);
        this.mark(a, '超时了', 0.35, 0.85, 0.521, 0.51, '#fff3c0', '#ad3727', 0.15);
        this.mark(a, '小心轻放', -0.37, 0.61, 0.508, 0.48, '#7e3429', '#ffdf9d', -0.17);
        this.soles(0xa1422e, 0.38);
        this.rigArms(0.75, 1.14, 0xf4683d, 0x9a503a, 1.05, 'block');
        break;
      }
      case 'duvet': {
        // A huge blanket dumpling: neck invisible, wobbly pillow trim,
        // roll of quilt, drool and bunny slippers.
        this.hitHeights = { face: 1.62, chin: 1.36, belly: 0.91, feet: 0.22 };
        k.oval(a, 0x504ca8, 0, 1.0, -0.06, 0.86, 0.80, 0.60);
        k.oval(a, 0xaaa2ec, 0, 1.14, 0.10, 0.75, 0.73, 0.54);
        for (let i = 0; i < 4; i++) {
          const p = k.oval(a, i % 2 ? 0x8d7cdb : 0xa395ed, 0.04, 0.74 + i * 0.16, 0.22 + i * 0.04, 0.64 - i * 0.04, 0.122, 0.43);
          p.rotation.z = -0.29;
        }
        k.box(a, 0xe6c7ff, 0.03, 1.66, 0.31, 1.03, 0.71, 0.43, 0.20).rotation.z = -0.20;
        k.oval(a, 0xf3caac, -0.01, 1.63, 0.49, 0.37, 0.27, 0.17);
        const hat = this.group(0.02, 1.95, 0.34);
        k.part(hat, new T.ConeGeometry(0.42, 0.45, 14), 0x6660b8, 0, 0.12, 0).rotation.z = -0.47;
        k.oval(hat, WHITE, 0.125, 0.35, -0.015, 0.105, 0.102, 0.10);
        this.accents.push({group:hat, axis:'z', offset:-0.18, speed:2.1, amplitude:0.15});
        this.face(a, 0.015, 1.66, 0.651, 1.02, 'sleep', -0.1);
        this.mark(a, 'Z z Z', 0.51, 2.20, 0.14, 0.46, '#3f3469', '#eee4ff', -0.16);
        this.soles(0xf3adce, 0.29, 'slippers');
        this.rigArms(0.64, 0.96, 0x9f89e9, 0x6958b6, 0.79);
        break;
      }
      case 'tomorrow': {
        // Teetering long grandfather clock with a visible pendulum and a
        // giant alarm face on top.
        this.hitHeights = { face: 2.03, chin: 1.69, belly: 0.96, feet: 0.25 };
        k.box(a, 0x925631, 0, 0.99, 0, 0.76, 1.36, 0.49, 0.06);
        k.box(a, 0x532b27, 0, 0.99, 0.25, 0.53, 0.89, 0.042, 0.035);
        for (const x of [-0.38, 0.38]) k.box(a, 0xe6ad57, x, 0.96, 0.27, 0.082, 1.23, 0.10, 0.018);
        const pendulum = this.group(0, 1.37, 0.301);
        k.box(pendulum, GOLD, 0, -0.29, 0, 0.051, 0.62, 0.051, 0.012);
        this.disc(pendulum, c, 0, -0.61, 0, 0.152, 0.066);
        this.accents.push({group:pendulum, axis:'z', offset:0, speed:4.2, amplitude:0.45});
        this.disc(a, 0xcf8e3b, 0, 1.93, 0.02, 0.49, 0.40);
        this.disc(a, 0xe2ac53, 0, 1.93, 0.235, 0.474, 0.06);
        this.disc(a, 0xffefd2, 0, 1.93, 0.273, 0.397, 0.04);
        for (let i = 0; i < 12; i++) {
          const angle = i * Math.PI / 6;
          const t = k.box(a, 0x8e5426, Math.sin(angle) * 0.349, 1.93 + Math.cos(angle) * 0.349, 0.3, 0.028, i % 3 ? 0.044 : 0.068, 0.023, 0.007);
          t.rotation.z = -angle;
        }
        for (const x of [-0.34, 0.34]) k.oval(a, GOLD, x, 2.342, 0.12, 0.221, 0.128, 0.23).rotation.z = x;
        k.box(a, 0x754932, 0, 1.79, 0.337, 0.057, 0.21, 0.032, 0.013).rotation.z = -0.9;
        this.face(a, 0, 1.958, 0.315, 0.86, 'panic');
        this.mark(a, '明天', 0, 0.52, 0.290, 0.46, '#69372b', '#ffde9a');
        this.soles(0xa76940, 0.23);
        this.rigArms(0.49, 1.15, 0xf0b148, 0xb57437, 0.83);
        break;
      }
      case 'scroll': {
        // Three actual screens on flexible stalks rather than a human
        // wearing two phones. Each is playing different nonsense.
        this.hitHeights = { face: 1.96, chin: 1.65, belly: 0.88, feet: 0.32 };
        k.oval(a, 0x71398f, 0, 0.73, -0.04, 0.72, 0.44, 0.51);
        const trim = k.part(a, new T.TorusGeometry(0.57, 0.068, 12, 32), 0xfa78aa, 0, 0.75, -0.052);
        trim.rotation.x = Math.PI / 2;
        for (const i of [0, -1, 1]) {
          const center = i === 0;
          const h = center ? 1.84 : 1.58;
          const g = this.group(i * 0.68, h, center ? 0.15 : -0.012);
          g.rotation.z = 0.22 * -i;
          const screenColor = i === 0 ? 0xf45493 : i < 0 ? 0x59d9dd : 0xa883ff;
          k.piping(a, 0x43466d, [[0.29 * i, 0.82, -0.10], [0.62 * i, 1.09, -0.04], [i * 0.68, h - 0.35, 0.03]], 0.087);
          k.box(g, INK, 0, 0, 0, center ? 0.79 : 0.57, center ? 1.08 : 0.78, 0.275, 0.095);
          k.box(g, screenColor, 0, -0.01, 0.143, center ? 0.67 : 0.49, center ? 0.93 : 0.66, 0.039, 0.065);
          k.box(g, INK, 0, center ? 0.448 : 0.315, 0.172, 0.202, 0.042, 0.014, 0.015);
          this.face(g, 0, center ? 0.108 : 0.041, 0.177, center ? 0.96 : 0.65, center ? 'grid' : i < 0 ? 'panic' : 'goofy');
          this.mark(g, center ? '再刷一条' : i < 0 ? '震惊！' : '关注我', 0, center ? -0.30 : -0.225, 0.177, center ? 0.54 : 0.43, '#20243f', '#ffffff');
          this.accents.push({group:g, axis:'z', offset:-i * 0.22, speed:3.4 + i * 0.44, amplitude:0.10 + Math.abs(i) * 0.05});
        }
        this.soles(0x914cd0, 0.25);
        this.rigArms(0.64, 0.94, c, 0x7c3ba3, 0.82);
        break;
      }
      case 'judge': {
        // Triangular podium body, eraser hands and pencil wig.
        this.hitHeights = { face: 1.92, chin: 1.71, belly: 1.17, feet: 0.31 };
        const lectern = k.part(a, new T.CylinderGeometry(0.76, 0.45, 0.98, 3), 0x375860, 0, 0.75, 0);
        lectern.rotation.y = Math.PI;
        const board = this.group(0, 1.30, 0.21);
        k.box(board, 0xb48250, 0, 0, 0, 1.28, 0.70, 0.31, 0.047).rotation.x = -0.12;
        k.box(board, WHITE, 0, 0, 0.163, 1.11, 0.59, 0.033, 0.025).rotation.x = -0.12;
        this.mark(board, '100分！', 0, 0.011, 0.199, 0.84, '#fff4db', '#c4495a', -0.13);
        const head = this.group(0, 1.85, 0);
        k.box(head, 0xc8dac4, 0, 0, 0.09, 0.70, 0.53, 0.55, 0.16);
        this.face(head, 0, 0.015, 0.389, 0.87, 'grump');
        k.box(head, INK, 0, 0.266, 0.092, 1.01, 0.065, 0.67, 0.028).rotation.z = 0.095;
        for (let i = -2; i <= 2; i++) {
          const p = k.part(head, new T.ConeGeometry(0.086, 0.29 - Math.abs(i) * 0.034, 6), GOLD, i * 0.147, 0.37, 0.08);
          p.rotation.z = i * -0.17;
        }
        this.accents.push({group:head,axis:'z',offset:0,speed:2.4,amplitude:0.07});
        this.soles(0x4f807f, 0.26);
        this.rigArms(0.54, 1.13, 0xf17f95, 0x5d8a80, 0.78, 'block');
        break;
      }
      case 'decoy': {
        // Origami paper boss, with flattened cardboard doubles peeking
        // underneath its sharp folded wings.
        this.hitHeights = { face: 1.87, chin: 1.60, belly: 1.11, feet: 0.27 };
        const tan = 0xe7c98c;
        const core = k.part(a, new T.OctahedronGeometry(0.83), 0x9dd59c, 0, 1.03, 0.0);
        core.scale.set(1.12, 0.82, 0.58);
        core.rotation.y = 0.10;
        const head = this.group(0, 1.85, 0.17);
        k.part(head, new T.OctahedronGeometry(0.53), tan, 0, 0, 0).scale.set(1.15, 0.71, 0.74);
        k.box(head, 0xe9d9ac, 0, 0.01, 0.23, 0.64, 0.35, 0.148, 0.052);
        this.face(head, 0, 0.018, 0.312, 0.75, 'goofy', -0.1);
        for (const side of [-1, 1]) {
          const wing = this.group(side * 0.55, 1.18, -0.17);
          const p = k.part(wing, new T.TetrahedronGeometry(0.69), side === -1 ? 0xf1e0a7 : 0xb5e7a4, 0, 0, 0);
          p.scale.set(0.93, 1, 0.26);
          p.rotation.z = side * 0.36;
          this.accents.push({group:wing,axis:'z',offset:side * -0.19,speed:3.8,amplitude:side * 0.27});
          k.box(a, 0xbc9868, side * 0.34, 0.46, -0.01, 0.12, 0.50, 0.14, 0.027).rotation.z = side * -0.21;
          const hat = k.part(head, new T.ConeGeometry(0.21, 0.37, 3), 0xf3df9d, side * 0.24, 0.30, 0.015);
          hat.rotation.z = side * -0.7;
        }
        this.mark(a, '替身', 0, 1.09, 0.405, 0.45, '#eae0b3', '#436b41', 0.16);
        this.soles(0xd9b681, 0.32);
        this.rigArms(0.67, 1.05, 0xf5e2ad, 0xa39065, 0.88, 'paper');
        break;
      }
      case 'face': {
        // A temple gate possessed by its carved guardian mask.
        this.hitHeights = { face: 1.86, chin: 1.55, belly: 0.95, feet: 0.29 };
        const red = 0xb04342;
        for (const side of [-1, 1]) {
          k.part(a, new T.CylinderGeometry(0.11, 0.14, 1.85, 12), red, side * 0.60, 1.09, -0.14);
          k.box(a, 0x542f36, side * 0.60, 0.24, -0.13, 0.42, 0.26, 0.52, 0.053);
          const peak = k.box(a, 0x362849, side * 0.38, 2.32, 0, 0.91, 0.16, 0.54, 0.050);
          peak.rotation.z = side * 0.22;
        }
        k.box(a, 0xb85e45, 0, 2.12, 0, 1.50, 0.16, 0.46, 0.04);
        k.box(a, 0x874e3c, 0, 0.90, 0.07, 1.05, 0.29, 0.34, 0.045);
        const mask = this.group(0, 1.56, 0.23);
        k.part(mask, new T.IcosahedronGeometry(0.55, 0), 0xda6546, 0, 0, 0).scale.set(1.04, 1.05, 0.64);
        k.box(mask, 0x6b2c3d, 0, 0.08, 0.285, 0.88, 0.25, 0.14, 0.060);
        this.face(mask, 0, 0.094, 0.377, 1.30, 'grump');
        for (const side of [-1, 1]) {
          k.oval(mask, GOLD, side * 0.27, -0.19, 0.31, 0.19, 0.051, 0.077).rotation.z = side * -0.48;
          k.part(mask, new T.ConeGeometry(0.086, 0.22, 5), WHITE, side * 0.18, -0.27, 0.35).rotation.z = Math.PI;
        }
        this.accents.push({group:mask,axis:'z',offset:0,speed:4,amplitude:0.12});
        this.mark(a, '都在看你', 0, 0.93, 0.246, 0.67, '#642e38', '#ffe291');
        this.soles(0x54394e, 0.51, 'claws');
        this.rigArms(0.72, 1.32, 0xc9513c, 0xa04d3d, 0.94);
        break;
      }
      case 'echo': {
        // Conjoined loudspeaker twins on one spring pedestal: each has
        // independently tilting cabinet and a visible woofer grin.
        this.hitHeights = { face: 1.81, chin: 1.52, belly: 1.0, feet: 0.31 };
        k.box(a, 0x3d6b9d, 0, 0.52, 0, 1.19, 0.21, 0.63, 0.058);
        for (let row = 0; row < 4; row++) {
          k.part(a, new T.TorusGeometry(0.20 - row * 0.015, 0.034, 10, 27), 0x77a5e7, 0, 0.63 + row * 0.098, 0).rotation.x = Math.PI / 2;
        }
        for (const side of [-1, 1]) {
          const g = this.group(side * 0.35, 1.43 + side * 0.08, 0.025);
          const paint = side < 0 ? 0x458ccf : 0x7e67bb;
          k.box(g, paint, 0, 0, 0, 0.71, 1.23, 0.58, 0.073);
          k.box(g, 0x2b3151, 0, 0, 0.295, 0.62, 1.11, 0.037, 0.050);
          this.disc(g, 0x657fae, 0, -0.29, 0.32, 0.236, 0.036);
          this.disc(g, 0x263755, 0, -0.29, 0.343, 0.169, 0.027);
          this.disc(g, paint, 0, -0.29, 0.361, 0.081, 0.025);
          this.face(g, 0, 0.24, 0.325, 0.82, side < 0 ? 'grump' : 'panic');
          k.box(g, GOLD, 0, 0.635, 0.04, 0.33, 0.07, 0.13, 0.026);
          this.accents.push({group:g,axis:'z',offset:side * -0.19,speed:4.7 + side * 0.5,amplitude:0.11});
        }
        this.soles(0x4467a2, 0.3);
        this.rigArms(0.68, 1.20, c, 0x3c6490, 0.91, 'block');
        break;
      }
      case 'sunk': {
        // Cash-register torso, coins for feet, overlong itemized receipt.
        this.hitHeights = { face: 1.69, chin: 1.48, belly: 0.89, feet: 0.28 };
        k.box(a, 0xc96b8e, 0, 1.01, 0.0, 1.45, 1.34, 0.85, 0.083);
        k.box(a, 0x625079, 0, 0.72, 0.433, 1.33, 0.38, 0.13, 0.043);
        k.box(a, GOLD, 0, 0.75, 0.507, 0.24, 0.085, 0.038, 0.015);
        for (let row = 0; row < 2; row++) for(let col = 0; col < 5; col++) {
          k.box(a, row ? 0xffb2bd : 0xedd5e4, (col - 2) * 0.20 - 0.05, 1.06 + row * 0.16, 0.437,
            0.146, 0.103, 0.067, 0.022);
        }
        const top = this.group(0.10, 1.70, 0.015);
        k.box(top, 0x874d7c, 0, 0, 0, 1.04, 0.53, 0.61, 0.08);
        k.box(top, 0x3b2d51, 0, 0.025, 0.31, 0.94, 0.42, 0.027, 0.055);
        this.face(top, 0.12, 0.077, 0.33, 0.85, 'grid', -0.11);
        const receipt = this.group(-0.45, 1.82, -0.24);
        for (let i = 0; i < 5; i++) {
          const r = k.box(receipt, 0xffecd3, i * -0.042, i * 0.12, Math.sin(i * 0.8) * 0.10, 0.25, 0.14, 0.037, 0.014);
          r.rotation.z = 0.28 + Math.sin(i) * 0.10;
          k.box(receipt, 0x7d5a71, i * -0.042, i * 0.12, Math.sin(i * 0.8) * 0.10 + 0.020, 0.15, 0.013, 0.015, 0.004).rotation.z = 0.25;
        }
        this.accents.push({group:receipt,axis:'z',offset:0,speed:3.7,amplitude:0.18});
        this.mark(a, '不退不换', 0, 0.45, 0.438, 0.69, '#a45173', '#fff0b8');
        for (const x of [-0.36, 0.36]) {
          k.part(a, new T.CylinderGeometry(0.23, 0.24, 0.24, 20), GOLD, x, 0.14, 0.02);
          k.part(a, new T.CylinderGeometry(0.24, 0.24, 0.045, 20), 0xd18c40, x, 0.18, 0.02);
        }
        this.rigArms(0.71, 1.05, 0xf983b4, 0x924976, 0.90);
        break;
      }
      case 'post': {
        // Postbox body, sideways envelope chin, postage-stamp shoulders.
        this.hitHeights = { face: 1.68, chin: 1.42, belly: 0.90, feet: 0.28 };
        const blue = 0x2c8490;
        k.box(a, blue, 0, 0.97, 0, 1.13, 1.46, 0.72, 0.17);
        k.oval(a, 0x59bcad, 0, 1.62, 0.015, 0.56, 0.43, 0.38);
        k.box(a, 0x6ad1c2, 0, 1.72, 0.15, 1.24, 0.12, 0.68, 0.06);
        k.box(a, INK, 0, 1.28, 0.354, 0.77, 0.14, 0.053, 0.037);
        const envelope = this.group(0.09, 1.27, 0.407);
        k.box(envelope, WHITE, 0, -0.09, 0, 0.61, 0.29, 0.065, 0.035);
        k.piping(envelope, 0xca8b8b, [[-0.26, 0.009, 0.035], [0, -0.14, 0.041], [0.26, 0.009, 0.035]], 0.018);
        k.oval(envelope, 0xe94d5f, 0, -0.13, 0.047, 0.06, 0.055, 0.018);
        this.accents.push({group:envelope,axis:'z',offset:0.23,speed:6,amplitude:0.14});
        this.face(a, 0, 1.56, 0.372, 1.15, 'goofy');
        this.mark(a, '拒 收', 0.03, 0.77, 0.37, 0.60, '#fbd6a6', '#922e43', 0.10);
        for (const side of [-1, 1]) {
          k.box(a, 0xb98556, side * 0.54, 0.68, -0.02, 0.38, 0.50, 0.53, 0.042).rotation.z = side * 0.25;
        }
        this.soles(0x376b80, 0.27);
        this.rigArms(0.60, 1.07, c, 0x387b89, 0.96, 'block');
        break;
      }
      case 'quit': {
        // A squat horned blob half-dematerialized into three little
        // speech bubbles, with a tongue out and asymmetrical face.
        this.hitHeights = { face: 1.82, chin: 1.52, belly: 0.95, feet: 0.29 };
        k.oval(a, 0x563b88, 0, 0.94, -0.05, 0.88, 0.77, 0.55);
        k.oval(a, 0x8651b0, 0, 1.17, 0.085, 0.72, 0.74, 0.45);
        const head = this.group(0, 1.68, 0.10);
        k.oval(head, 0x905fbb, 0, 0, 0, 0.67, 0.50, 0.44);
        for (const side of [-1, 1]) {
          const horn = k.part(head, new T.ConeGeometry(0.19, side < 0 ? 0.56 : 0.38, 7), GOLD, side * 0.49, 0.45, 0.05);
          horn.rotation.z = side * -0.53;
          k.oval(head, 0xaa67c2, side * 0.61, -0.11, 0.15, 0.19, 0.123, 0.14).rotation.z = side * 0.33;
        }
        this.face(head, 0, 0.05, 0.445, 1.63, 'goofy', -0.16);
        k.oval(head, 0xf67faf, 0.157, -0.24, 0.521, 0.111, 0.099, 0.062).rotation.z = 0.35;
        const bubble = this.group(-0.59, 2.16, -0.115);
        k.box(bubble, 0xffd7e9, 0, 0, 0, 0.58, 0.36, 0.093, 0.084);
        this.mark(bubble, '算了', 0, 0, 0.051, 0.49, '#ffd7e9', '#693985');
        this.accents.push({group:bubble,axis:'z',offset:0.16,speed:3.2,amplitude:0.21});
        for (let i = 0; i < 3; i++) k.oval(a, 0xcd8deb, -0.63 + i * 0.07, 1.90 - i * 0.09, 0.05, 0.066 - i * 0.008, 0.060 - i * 0.008, 0.045);
        this.accents.push({group:head,axis:'z',offset:-0.09,speed:2.9,amplitude:0.09});
        this.soles(0x6e4c9b, 0.40, 'claws');
        this.rigArms(0.76, 1.06, c, 0x653e87, 1.04);
        break;
      }
      case 'battery': {
        this.hitHeights={face:1.82,chin:1.53,belly:1.02,feet:0.27};
        k.part(a,new T.CylinderGeometry(.59,.67,1.53,10),0xe9c845,0,1.04,0);
        k.part(a,new T.CylinderGeometry(.63,.63,.24,10),0x343d55,0,1.78,0);
        k.part(a,new T.CylinderGeometry(.29,.33,.16,10),0xbcc8ce,0,1.96,0);
        k.box(a,0x43495f,0,1.52,.57,.94,.56,.13,.07);
        this.face(a,0,1.59,.66,1.08,'sleep');
        this.mark(a,'2% 电量',0,1.06,.594,.81,'#7c332f','#ffdd8d');
        k.piping(a,INK,[[.36,.91,-.38],[.75,.73,-.40],[.98,.97,-.33],[.96,1.44,-.27],[.83,1.56,-.19]],.061);
        for(const s of [-1,1]) k.box(a,0xc3ccd9,.86+s*.09,1.65,-.14,.065,.21,.075,.014);
        this.soles(0x555569,.32);this.rigArms(.68,1.11,c,0x6b6339,.92,'block');break;
      }
      case 'stamps': {
        this.hitHeights={face:1.66,chin:1.41,belly:.96,feet:.23};
        const top=this.group(0,1.84,0);
        k.part(top,new T.CylinderGeometry(.39,.44,.60,8),0xb95142,0,.12,.03);
        k.part(top,new T.CylinderGeometry(.40,.56,.31,8),c,0,-.28,.03);
        k.box(a,0xd98f63,0,.95,0,1.53,1.32,.78,.11);
        k.box(a,0xf2be86,0,1.11,.39,1.33,.72,.06,.08);
        this.face(a,0,1.21,.46,1.12,'grump');
        this.mark(a,'迟到?',0,.62,.436,.75,'#9c3f3a','#fff0c5');
        this.accents.push({group:top,axis:'z',offset:.08,speed:5.2,amplitude:.19});
        this.soles(0x514052,.43);this.rigArms(.75,1.05,0xea7567,0xa55949,.94,'block');break;
      }
      case 'vending': {
        this.hitHeights={face:1.89,chin:1.54,belly:.92,feet:.22};
        k.box(a,0x368d85,0,1.13,0,1.28,1.92,.79,.085);
        k.box(a,0x263747,0,1.42,.392,1.11,1.10,.08,.054);
        for (let j=0;j<3;j++) for (let i=-1;i<=1;i++) {
          const bottle=k.part(a,new T.CylinderGeometry(.105,.11,.19,10),[0x8ddabb,0xfdce71,0xf891ab][(i+1+j)%3],i*.30,1.04+j*.28,.46);
          bottle.rotation.z=i*.11;
          this.ports.push(bottle);
          k.box(a,WHITE,i*.30,1.06+j*.28,.551,.15,.06,.022,.009);
        }
        this.face(a,0,1.88,.51,.93,'grid');this.mark(a,'借口有货',0,.66,.452,.85,'#41765d','#fff2c1');
        k.box(a,INK,0,.42,.40,.76,.14,.08,.027);this.soles(0x365459,.45);this.rigArms(.68,1.05,c,0x245650,.96);break;
      }
      case 'bowling': {
        this.hitHeights={face:1.62,chin:1.38,belly:.97,feet:.21};
        const ball=this.group(0,1.04,.05);
        k.oval(ball,0x994b89,0,0,0,.82,.78,.67);
        k.oval(ball,0xc47bb3,-.13,.06,.145,.68,.68,.55);
        this.face(ball,0,.26,.649,1.29,'goofy',-.14);
        for (const [x,y] of [[-.12,-.12],[.12,-.12],[.001,-.31]]) k.oval(ball,0x332345,x,y,.697,.071,.083,.034);
        for(const s of [-1,1]) {
          const pin=this.group(s*.53,1.73,-.08);
          k.oval(pin,WHITE,0,.10,0,.15,.34,.13);
          k.oval(pin,WHITE,0,.38,0,.106,.14,.104);
          k.part(pin,new T.CylinderGeometry(.105,.11,.07,12),0xe67088,0,.28,0);
          this.accents.push({group:pin,axis:'z',offset:s*.32,speed:4+s,amplitude:.16});
        }
        this.soles(0xf1aeb9,.41,'slippers');this.rigArms(.74,.98,c,0x683a69,.93);break;
      }
      case 'manual': {
        this.hitHeights={face:1.84,chin:1.56,belly:.96,feet:.27};
        const cover=this.group(0,1.14,0);
        k.box(cover,0x324d87,0,0,0,1.47,1.75,.68,.056);
        k.box(cover,WHITE,0,0,.064,1.36,1.63,.65,.046);
        k.box(cover,c,0,0,.426,1.46,1.74,.115,.055);
        for(let i=0;i<9;i++) k.box(cover,0x9b9ba7,.60,(i-4)*.15,.39,.05,.011,.13,.004);
        this.mark(cover,'快速指南',0,-.18,.491,1.02,'#315482','#e9f6ee');
        this.mark(cover,'共十二册',0,-.54,.49,.70,'#6798c3','#ffffff');
        this.face(cover,0,.37,.497,1.02,'grump');
        this.accents.push({group:cover,axis:'z',offset:-.09,speed:3,amplitude:.035});
        this.soles(0x414a79,.45);this.rigArms(.73,1.13,c,0x5a6893,1.0,'paper');break;
      }
      case 'compare': {
        this.hitHeights={face:1.75,chin:1.39,belly:.95,feet:.27};
        const lens=this.group(0,1.54,.15);
        k.box(lens,0xb792e4,0,.01,0,1.36,.74,.68,.115);
        this.disc(lens,0x554477,.28,.005,.365,.31,.18);
        this.disc(lens,0x575bb0,.28,.005,.477,.23,.09);
        this.disc(lens,0x9aebf1,.28,.005,.54,.14,.035);
        this.face(lens,-.25,.075,.398,.75,'goofy');
        for (const s of [-1,1]) {
          k.box(a,0x665589,s*.43,.68,.05,.17,1.02,.22,.034).rotation.z=-s*.28;
          this.disc(a,0x858ab6,s*.38,1.91,.19,.24,.15);
        }
        this.mark(a,'别人家',0,.57,.242,.77,'#513b76','#fce4fe');
        this.accents.push({group:lens,axis:'y',offset:.04,speed:3.7,amplitude:.12});
        this.soles(0x473c6e,.49);this.rigArms(.74,1.43,c,0x54427b,.88);break;
      }
      case 'elevator': {
        this.hitHeights={face:1.80,chin:1.48,belly:1.02,feet:.24};
        k.box(a,0x4d617a,0,1.14,0,1.49,1.87,.65,.10);
        for(const s of [-1,1]){
          const door=this.group(s*.32,1.03,.302);
          k.box(door,0xacbfd1,0,0,0,.58,1.47,.14,.033);
          k.box(door,0x687b94,s*.10,0,.076,.036,1.25,.025,.011);
          this.panels.push({node:door,side:s});
        }
        this.face(a,0,1.66,.397,1.03,'sleep');
        this.mark(a,'休息中',0,1.95,.373,.90,'#26314a','#e4f197');
        for(let i=0;i<3;i++) this.disc(a,i===0?0xffffad:0x5a7890,.60,.72+i*.15,.40,.054,.035,12);
        this.soles(0x4a5e77,.46);this.rigArms(.74,1.10,c,0x667c98,.97,'block');break;
      }
      case 'eraser': {
        this.hitHeights={face:1.58,chin:1.34,belly:.98,feet:.21};
        const block=this.group(0,1.22,.04);
        k.box(block,0xe6839b,0,0,0,1.44,1.50,.78,.14);
        k.box(block,0xf2e8d2,0,-.26,.045,1.46,.63,.78,.078);
        k.box(block,0x6ba3d2,0,-.29,.444,1.46,.47,.041,.038);
        this.face(block,0,.31,.413,1.12,'panic');
        this.mark(block,'还可补签',0,-.28,.473,1.06,'#4c7da6','#f9ebd8');
        for(let j=0;j<6;j++) k.oval(a,0xf5afb4,(j-3)*.28,.32+j%2*.13,-.41,.08,.07,.10);
        this.accents.push({group:block,axis:'z',offset:.20,speed:4.6,amplitude:.08});
        this.soles(0x795e86,.48,'slippers');this.rigArms(.75,1.09,c,0x8d5375,.97);break;
      }
      default:
        throw new Error(`Unknown campaign opponent: ${this.stage.id}`);
    }
    return root;
  }

  protected override onUpdate(): void {
    const t = this.time;
    const bend = Math.max(0, this.windup);
    const thrust = Math.max(0, this.reach);
    const recoil = Math.max(0, this.recoil);
    const gait=this.profile?.gait;
    const prop=(this.cast?this.profile?.prop:1)??1;
    this.actor.rotation.z = Math.sin(t*3.1)*.024-thrust*.06+recoil*.08+this.triumph*.048;
    this.actor.rotation.y = (gait==='turn'?.11:.048)*this.activeSide*(bend-thrust);
    this.actor.rotation.x = .12*this.guard-recoil*.064;
    this.actor.scale.set(1+this.wobble*.07+this.guard*.04,1-this.wobble*.086-this.guard*.067+this.triumph*.026,1);
    for (const [index,{ group, axis, offset, speed, amplitude }] of this.accents.entries()) {
      const echo= Math.sin(t*speed+bend*1.21+index*.67)*amplitude;
      group.rotation[axis] = offset + echo*(1-this.fall*.85) + Math.sign(amplitude)*(bend*.29-thrust*.36+this.followThrough*.18)*prop
        +recoil*.095+this.triumph*.12;
    }
    for (const {joint,home,side} of this.feet) {
      const driving=side===this.activeSide?1:-.48;
      const shuffle=gait==='slide'?1.25:gait==='brace'?.54:.9;
      const step=thrust*driving-bend*.41;
      joint.position.copy(home);
      joint.position.x+=side*(this.guard*.052+this.fall*.13+this.triumph*.07);
      joint.position.y+=Math.max(0,step)*.13*shuffle+this.fall*(side===1?.09:.18)+this.triumph*.044;
      joint.position.z+=step*.25*shuffle+this.fall*.17*side;
      joint.rotation.set(-step*.45*shuffle+this.fall*.32,side*(.16+this.guard*.13),side*this.fall*.28);
    }
    for(const {node,side} of this.panels){
      node.position.x=side*(.32+.27*bend-.20*thrust+.072*this.followThrough);
      node.rotation.y=side*(.13*bend-.065*thrust+this.fall*.16);
    }
    for(const [index, item] of this.ports.entries()){
      const column=index%3;
      item.rotation.z=(column-1)*.11+Math.sin(t*10+index*1.32)*(bend*.18+recoil*.16)+thrust*(column-1)*.16;
    }
    for (const [index, eye] of this.eyes.entries()) {
      const blink = Math.pow(Math.max(0, Math.sin(t * 1.54 + Math.floor(index / 2) * 1.21)), 90);
      eye.scale.y = Math.max(.13,1-Math.max(recoil*.65,blink*.91,this.fall*.86,this.triumph*.38,bend*.23));
      eye.rotation.z=(index%2===0?-1:1)*(bend*.09+this.guard*.11);
    }
    for (const m of this.mouths) m.scale.y = 1 + thrust*.34+recoil*.44+this.triumph*.38+this.fall*.13;
    for (const { glove, home, side, link } of this.arms) {
      this.armPose(home,side,glove,Math.sin(t*4+side)*.035);
      link();
    }
  }

  override dispose(scene: T.Scene): void {
    super.dispose(scene);
    for (const { material, map } of this.labels) {
      material.dispose();
      map.dispose();
    }
  }
}
