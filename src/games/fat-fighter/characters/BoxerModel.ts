import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sculptFace, sculptHair, sculptHoodie, sculptMitten, sculptQuiff, sculptShoe, type BoxerStyle } from './BoxerSculptures';
import { mold } from './softMesh';
import { sculptXiaoman, xiaomanOutfit } from './XiaomanStyle';

const PALETTES = {
  player: { skin: 0xf2b98d, hair: 0x25334a, top: 0x369e92, pants: 0x2a364d, trim: 0xc7fff1, glove: 0x56cdb9, cuff: 0x285c63 },
  rival: { skin: 0xe9a97c, hair: 0x553332, top: 0xdf6641, pants: 0x56313d, trim: 0xffd390, glove: 0xff8050, cuff: 0x952f28 },
  boss: { skin: 0xe5a27d, hair: 0xf3d1eb, top: 0x7140a0, pants: 0x3a2859, trim: 0xffdb71, glove: 0xc36ed5, cuff: 0x66316f }
};

export function sculptor() {
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  const material = (color: number) => {
    let result = materials.get(color);
    if (!result) {
      result = new THREE.MeshPhysicalMaterial({ color, roughness: 0.49, clearcoat: 0.25, clearcoatRoughness: 0.43 });
      materials.set(color, result);
    }
    return result;
  };
  return {
    material,
    part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) {
      const mesh = new THREE.Mesh(geometry, material(color));
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    },
    oval(parent: THREE.Object3D, color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
      const mesh = new THREE.Mesh(sphere, material(color));
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      parent.add(mesh);
      return mesh;
    },
    box(parent: THREE.Object3D, color: number, x: number, y: number, z: number, w: number, h: number, d: number, radius: number) {
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, radius), material(color));
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    },
    piping(parent: THREE.Object3D, color: number, points: readonly (readonly [number, number, number])[], radius: number) {
      const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      const seam = new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 3, radius, 6, false), material(color));
      parent.add(seam);
      return seam;
    }
  };
}

export function boxingGlove(kit: ReturnType<typeof sculptor>, side: number, color: number, cuff: number, trim: number): THREE.Group {
  const glove = new THREE.Group();
  kit.part(glove, sculptMitten(side), color, 0, 0, 0);
  kit.part(glove, mold([[-0.238, 0.10, 0.106], [-0.221, 0.144, 0.149], [-0.168, 0.157, 0.157],
    [-0.107, 0.145, 0.145], [-0.091, 0.122, 0.129]], { roundness: 0.66 }), cuff, 0, 0, -0.036);
  kit.piping(glove, trim, [[-0.083, -0.174, 0.112], [0, -0.181, 0.13], [0.081, -0.174, 0.11]], 0.014);
  kit.piping(glove, trim, [[-side * 0.109, 0.191, 0.278], [-side * 0.029, 0.216, 0.291],
    [side * 0.061, 0.203, 0.298], [side * 0.117, 0.159, 0.300]], 0.011);
  return glove;
}

// Cuff opening in the mitten mesh's own coordinates, not the arm parent's.
const CUFF_OPENING = new THREE.Vector3(0, -.130, -.009);
// Shrink only the visible padding around the cuff; the animation target is unchanged.
const HERO_GLOVE_VOLUME = new THREE.Vector3(.86, .88, .93);
const HERO_SHOE_VOLUME = new THREE.Vector3(.94, .98, .92);
function silhouette(parent: THREE.Object3D, anchor: THREE.Vector3, scale: THREE.Vector3, name: string): THREE.Group {
  const surface = new THREE.Group();
  surface.name = name;
  surface.scale.copy(scale);
  surface.position.copy(anchor).sub(anchor.clone().multiply(scale));
  parent.add(surface);
  return surface;
}
export function cuffPoint(glove: THREE.Object3D, target = new THREE.Vector3()): THREE.Vector3 {
  return target.copy(CUFF_OPENING).multiply(glove.scale).applyQuaternion(glove.quaternion).add(glove.position);
}
export function pinCuff(glove: THREE.Object3D, wrist: THREE.Vector3, offset = new THREE.Vector3()): void {
  offset.copy(CUFF_OPENING).multiply(glove.scale).applyQuaternion(glove.quaternion);
  glove.position.copy(wrist).sub(offset);
}

export function connectGlove(
  kit: ReturnType<typeof sculptor>, parent: THREE.Object3D, glove: THREE.Group,
  shoulder: THREE.Vector3, sleeve: number, forearm: number, side: number, size = 1
): (trackedElbow?: THREE.Vector3) => void {
  const upper = kit.oval(parent, sleeve, 0, 0, 0, 0.21 * size, 1, 0.20 * size);
  const lower = kit.oval(parent, forearm, 0, 0, 0, 0.14 * size, 1, 0.138 * size);
  upper.name = `upper-arm-${side}`;
  lower.name = `forearm-${side}`;
  const elbow = new THREE.Vector3();
  const wrist = new THREE.Vector3();
  const segment = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function align(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3): void {
    segment.subVectors(to, from);
    mesh.position.copy(from).lerp(to, 0.5);
    mesh.scale.y = segment.length() * 0.5 + 0.105 * size;
    mesh.quaternion.setFromUnitVectors(up, segment.normalize());
  }
  return (trackedElbow) => {
    cuffPoint(glove, wrist);
    const bend = THREE.MathUtils.clamp(1 - shoulder.distanceTo(wrist) * 0.7, 0.14, 0.65);
    elbow.copy(shoulder).lerp(wrist, 0.48);
    elbow.x += side * bend * 0.20;
    elbow.y -= bend * 0.38;
    if (trackedElbow) elbow.copy(trackedElbow);
    align(upper, shoulder, elbow);
    align(lower, elbow, wrist);
  };
}

// The old procedural animation targets remain in body space. Visible meshes
// are carried by these bones, so camera and authored moves share the same joints.
function bone(parent: THREE.Object3D, name: string): THREE.Bone {
  const joint = new THREE.Bone();
  joint.name = name;
  parent.add(joint);
  return joint;
}

function connectBoxerArm(
  kit: ReturnType<typeof sculptor>, body: THREE.Object3D, glove: THREE.Group,
  shoulder: THREE.Vector3, sleeve: number, skin: number, side: number
): (trackedElbow?: THREE.Vector3) => void {
  const upper = bone(body, `shoulder-${side}`);
  const lower = bone(upper, `elbow-${side}`);
  const hand = bone(lower, `wrist-${side}`);
  const mitt = new THREE.Group();
  hand.add(mitt);
  silhouette(mitt, CUFF_OPENING, HERO_GLOVE_VOLUME, 'hero-glove-silhouette').add(...glove.children.slice());
  const sleeveMesh = kit.oval(upper, sleeve, 0, 0, 0, .21, 1, .20);
  const lowerMesh = kit.oval(lower, skin, 0, 0, 0, .14, 1, .138);
  sleeveMesh.name = `upper-arm-${side}`;
  lowerMesh.name = `forearm-${side}`;
  const up = new THREE.Vector3(0, 1, 0);
  const wrist = new THREE.Vector3(), elbow = new THREE.Vector3(), segment = new THREE.Vector3();
  const lowerRot = new THREE.Quaternion();
  upper.position.copy(shoulder);
  return (trackedElbow) => {
    cuffPoint(glove, wrist);
    const bend = THREE.MathUtils.clamp(1 - shoulder.distanceTo(wrist) * .7, .14, .65);
    elbow.copy(shoulder).lerp(wrist, .48);
    elbow.x += side * bend * .20;
    elbow.y -= bend * .38;
    if (trackedElbow) elbow.copy(trackedElbow);
    segment.subVectors(elbow, shoulder);
    const upperLength = segment.length();
    upper.quaternion.setFromUnitVectors(up, upperLength > 1e-6 ? segment.normalize() : up);
    lower.position.set(0, upperLength, 0);
    sleeveMesh.position.y = upperLength * .5;
    sleeveMesh.scale.y = sleeveMesh.position.y + .105;
    segment.subVectors(wrist, elbow);
    const lowerLength = segment.length();
    lowerRot.setFromUnitVectors(up, lowerLength > 1e-6 ? segment.normalize() : up);
    lower.quaternion.copy(upper.quaternion).invert().multiply(lowerRot);
    lowerMesh.position.y = lowerLength * .5;
    lowerMesh.scale.y = lowerMesh.position.y + .105;
    hand.position.set(0, lowerLength, 0);
    hand.quaternion.copy(lowerRot).invert().multiply(glove.quaternion);
    mitt.scale.copy(glove.scale);
    mitt.position.copy(CUFF_OPENING).multiply(mitt.scale).negate();
  };
}

const ANKLE_SOCKET = new THREE.Vector3(0, .16, .022);
function connectBoxerLeg(body: THREE.Object3D, thigh: THREE.Group, boot: THREE.Group, shin: THREE.Object3D, side: number): () => void {
  const hip = bone(body, `hip-${side}`);
  const knee = bone(hip, `knee-${side}`);
  const ankle = bone(knee, `ankle-${side}`);
  const upper = new THREE.Group();
  const shoe = new THREE.Group();
  hip.add(upper);
  ankle.add(shoe);
  upper.add(...thigh.children.slice());
  silhouette(shoe, ANKLE_SOCKET, HERO_SHOE_VOLUME, 'hero-shoe-silhouette').add(...boot.children.slice());
  knee.add(shin);
  const down = new THREE.Vector3(0, -1, 0);
  const joint = new THREE.Vector3(), anklePoint = new THREE.Vector3(), segment = new THREE.Vector3();
  const lowerRot = new THREE.Quaternion();
  return () => {
    hip.position.copy(thigh.position);
    hip.quaternion.copy(thigh.quaternion);
    upper.scale.copy(thigh.scale);
    knee.position.set(0, -.34 * thigh.scale.y, 0);
    joint.copy(knee.position).applyQuaternion(hip.quaternion).add(hip.position);
    anklePoint.copy(ANKLE_SOCKET).multiply(boot.scale).applyQuaternion(boot.quaternion).add(boot.position);
    segment.subVectors(anklePoint, joint);
    const length = segment.length();
    lowerRot.setFromUnitVectors(down, length > 1e-6 ? segment.normalize() : down);
    knee.quaternion.copy(hip.quaternion).invert().multiply(lowerRot);
    shin.position.set(0, -length * .5, 0);
    shin.quaternion.identity();
    shin.scale.y = length * .5 + .085;
    shin.visible = true;
    ankle.position.set(0, -length, 0);
    ankle.quaternion.copy(lowerRot).invert().multiply(boot.quaternion);
    shoe.scale.copy(boot.scale);
    shoe.position.copy(ANKLE_SOCKET).multiply(boot.scale).negate();
  };
}

export type OutfitColors = Partial<Record<'top' | 'pants' | 'trim' | 'cuff' | 'glove', number>>;

export type BoxerAvatar = 'original' | 'xiaoman';

export interface BoxerModel {
  setAvatar(avatar: BoxerAvatar, keepOutfit?: boolean): void;
  setOutfit(colors: OutfitColors): void;
  setGrowthDetails?(phase: number, variant?: 'original' | 'cool' | 'bright'): void;
  root: THREE.Group;
  body: THREE.Object3D;
  gloves: THREE.Group[];
  gloveRest: THREE.Vector3[];
  feet: THREE.Group[];
  legs: THREE.Group[];
  attackShins: THREE.Object3D[];
  footRest: THREE.Vector3[];
  head: THREE.Object3D;
  connectArms: (elbows?: readonly THREE.Vector3[]) => void;
  deform(amount: number, faceAmount: number): void;
  expression(time: number, impact: number, joy?: boolean, effort?: number): void;
}

export function createBoxer(style: BoxerStyle, outfit: OutfitColors = {}): BoxerModel {
  const c = PALETTES[style];
  const kit = sculptor();
  const root = new THREE.Group();
  const body = style === 'player' ? bone(root, 'torso') : new THREE.Group();
  const head = style === 'player' ? bone(body, 'head') : new THREE.Group();
  const feet: THREE.Group[] = [];
  const legs: THREE.Group[] = [];
  const attackShins: THREE.Object3D[] = [];
  if (style !== 'player') { root.add(body); body.add(head); }
  const pale = 0xffead6;
  const ink = 0x271c2a;
  const width = style === 'player' ? 1 : 1.13;
  if (style === 'boss') body.scale.set(1.13, 1.14, 1.13);
  if (style === 'rival') body.scale.set(1.05, 0.96, 1.1);

  kit.oval(body, c.pants, 0, 0.72, 0, 0.48 * width, 0.24, 0.34);
  const hoodie = kit.part(body, sculptHoodie(width), c.top, 0, 0, 0);
  kit.piping(body, c.cuff, [
    [-0.245 * width, 1.459, 0.167], [-0.29 * width, 1.578, -0.02], [-0.17 * width, 1.64, -0.18],
    [0, 1.66, -0.229], [0.17 * width, 1.64, -0.18], [0.29 * width, 1.578, -0.02], [0.245 * width, 1.459, 0.167]
  ], 0.060);
  kit.piping(body, c.cuff, [
    [-0.397 * width, 0.804, 0.152], [-0.272 * width, 0.799, 0.284], [0, 0.793, 0.343],
    [0.272 * width, 0.799, 0.284], [0.397 * width, 0.804, 0.152]
  ], 0.025);

  for (const side of [-1, 1]) {
    const x = side * 0.25 * width;
    const leg = new THREE.Group();
    leg.position.set(x, 0.66, 0);
    body.add(leg);
    legs.push(leg);
    kit.oval(leg, c.pants, 0, -0.14, 0, 0.215, 0.27, 0.22);
    if (style === 'player') kit.oval(leg, c.pants, 0, -.30, .022, .117, .114, .119);
    else kit.oval(leg, c.skin, 0, -.315, .045, .147, .12, .159);
    if (style === 'player') {
      const shin = kit.oval(body, c.pants, 0, 0, 0, 0.133, 0.5, 0.132);
      shin.visible = false;
      attackShins.push(shin);
    }
    const boot = new THREE.Group();
    boot.position.set(x, 0, side * 0.055);
    boot.rotation.y = side * 0.17;
    body.add(boot);
    feet.push(boot);
    kit.part(boot, sculptShoe(true), pale, 0, 0, 0);
    kit.part(boot, sculptShoe(false), c.cuff, 0, 0, 0);
    kit.piping(boot, c.top, [[-0.139, 0.15, 0.203], [-0.098, 0.15, 0.343], [0.012, 0.15, 0.373],
      [0.126, 0.156, 0.301], [0.157, 0.158, 0.191]], 0.014);
    for (let lace = 0; lace < 3; lace++) {
      const z = 0.20 - lace * 0.049;
      const y = 0.251 + lace * 0.03;
      kit.piping(boot, c.trim, [[-0.066, y - 0.013, z], [0, y, z + 0.012], [0.066, y - 0.013, z]], 0.012);
    }
  }

  if (style === 'player') {
    kit.piping(body, c.cuff, [[0, 0.824, 0.373], [0, 0.956, 0.445], [0, 1.106, 0.458],
      [0, 1.267, 0.38], [0, 1.409, 0.283], [0, 1.484, 0.237]], 0.015);
    kit.box(body, c.trim, 0, 1.340, 0.343, 0.05, 0.073, 0.025, 0.011).rotation.x = -0.48;
    for (const side of [-1, 1]) {
      kit.piping(body, c.trim, [[side * 0.15, 1.508, 0.218], [side * 0.174, 1.43, 0.286],
        [side * 0.178, 1.351, 0.325], [side * 0.202, 1.296, 0.342]], 0.013);
      kit.oval(body, 0xffda83, side * 0.202, 1.282, 0.342, 0.018, 0.029, 0.016);
    }
    kit.oval(body, 0xffda83, -0.24, 1.24, 0.392, 0.092, 0.08, 0.043);
    for (const x of [-0.267, -0.213]) kit.oval(body, ink, x, 1.249, 0.435, 0.012, 0.018, 0.010);
  } else {
    const depth = 0.045 + 0.39 * width;
    kit.oval(body, c.cuff, 0, 1.17, depth, 0.205, 0.188, 0.032);
    if (style === 'rival') {
      kit.oval(body, pale, 0, 1.16, depth + 0.031, 0.137, 0.092, 0.022);
      kit.oval(body, pale, -0.006, 1.216, depth + 0.034, 0.066, 0.05, 0.016);
      for (const x of [-0.034, 0.034]) kit.oval(body, ink, x, 1.174, depth + 0.053, 0.013, 0.018, 0.007);
      kit.oval(body, 0xe88979, 0, 1.146, depth + 0.053, 0.023, 0.012, 0.007);
    } else {
      const bolt = new THREE.Shape();
      bolt.moveTo(0.04, 0.12);
      bolt.lineTo(-0.09, -0.012);
      bolt.lineTo(-0.012, -0.012);
      bolt.lineTo(-0.045, -0.13);
      bolt.lineTo(0.098, 0.021);
      bolt.lineTo(0.019, 0.021);
      bolt.closePath();
      kit.part(body, new THREE.ShapeGeometry(bolt), c.trim, 0, 1.17, depth + 0.033);
    }
  }

  head.position.set(0, 1.99, 0.075);
  head.scale.set(1.14, 1.13, 1.13);
  const face = kit.part(head, sculptFace(width), c.skin, 0, 0, 0);
  const originalHair: THREE.Object3D[] = [kit.part(head, sculptHair(width, style), c.hair, 0, 0, 0)];
  const quiff = kit.part(head, sculptQuiff(style), c.hair, 0, 0, 0);
  originalHair.push(quiff);
  if (style === 'rival') {
    kit.piping(head, c.trim, [[-0.523 * width, 0.178, 0.050], [-0.386 * width, 0.194, 0.285],
      [0, 0.217, 0.410], [0.391 * width, 0.177, 0.315], [0.536 * width, 0.148, 0.037]], 0.039);
    kit.piping(head, c.trim, [[0.411, 0.208, 0.342], [0.495, 0.244, 0.259], [0.539, 0.282, 0.149]], 0.029);
    kit.piping(head, 0xff9478, [[0.425, 0.187, 0.352], [0.49, 0.158, 0.291], [0.558, 0.13, 0.237]], 0.025);
  } else if (style === 'player') {
    // A relaxed side-swept haircut. Keep the scalp and add broad tapered locks
    // rather than the old narrow spike and white ridges floating over it.
    const fringe = new THREE.Group();
    head.add(fringe);
    originalHair.push(fringe);
    kit.oval(fringe, 0x303e57, -.178,.323,.327,.304,.074,.105).rotation.set(.04,-.27,.31);
    kit.oval(fringe, 0x29374f, -.189,.281,.344,.251,.058,.072).rotation.set(.04,-.31,.32);
    kit.oval(fringe, 0x3a4961, .167,.347,.292,.221,.060,.095).rotation.set(.03,.21,-.42);
    kit.piping(fringe,0x465771,[[-.405,.298,.340],[-.261,.371,.391],[-.125,.425,.389],[.013,.427,.351]],.007);
  } else {
    const shine = style === 'boss' ? 0xffe1f2 : 0x495c75;
    originalHair.push(kit.piping(head, shine, [[-0.312, 0.451, 0.286], [-0.27, 0.537, 0.247], [-0.206, 0.593, 0.198], [-0.146, 0.612, 0.167]], 0.013));
    originalHair.push(kit.piping(head, shine, [[-0.226, 0.448, 0.361], [-0.198, 0.513, 0.302], [-0.155, 0.552, 0.267]], 0.011));
  }
  const softHero = style === 'player';
  const eyes: THREE.Group[] = [];
  const softerFemaleFacial: THREE.Object3D[] = [];
  const softerMaleFacial: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    kit.oval(head, c.skin, side * 0.506 * width, -0.067, 0.016, softHero ? .090 : .12, softHero ? .116 : .153, .096);
    kit.oval(head, softHero ? 0xe9a885 : 0xe3967a, side * .541 * width, -.063, .083, .037, .059, .024);
    const eye = new THREE.Group();
    eye.name = `hero-eye-${side}`;
    eye.position.set(side * 0.184 * width, softHero ? .027 : 0.007 + side * 0.009, softHero ? .393 : .419);
    eye.rotation.z = side * 0.09;
    head.add(eye);
    eyes.push(eye);
    if (softHero) {
      eye.rotation.y = side * .18;
      const warmWhite = kit.oval(eye, 0xf7e4d2, 0, -.009, .018, .102, .060, .024);
      warmWhite.material.roughness = .85;
      const iris = kit.oval(eye, 0x754a36, -side * .010, -.011, .038, .053, .051, .013);
      iris.material.roughness = .83;
      kit.oval(eye, 0x38232d, -side * .013, -.010, .048, .029, .035, .009);
      kit.oval(eye, 0xffe8d2, -.014, .005, .057, .010, .010, .005);
      const lid = kit.piping(eye, 0x54303c, [
        [-.100,-.005,.031],[-.069,.027,.042],[-.017,.041,.046],[.037,.040,.043],[.082,.019,.037],[.101,-.007,.026]
      ], .009);
      lid.name = 'soft-upper-lid';
      softerFemaleFacial.push(kit.piping(eye, 0x4b2d41, [
        [side*.069,.024,.049],[side*.093,.033,.046],[side*.108,.045,.040]
      ], .008));
      const browY = side < 0 ? .141 : .133;
      softerMaleFacial.push(kit.piping(head, 0x344052, [
        [side*.080,browY-.006,.397],[side*.125,browY+.011,.395],[side*.184,browY+.020,.388],[side*.246,browY+.014,.370],
        [side*.277,browY+.002,.352]
      ], .016));
      softerFemaleFacial.push(kit.piping(head, 0x633d4b, [
        [side*.085,browY+.012,.394],[side*.141,browY+.035,.391],[side*.189,browY+.036,.385],[side*.249,browY+.020,.369]
      ], .0105));
      const flush = kit.oval(head,0xe8a385,side*.309,-.088,.382,.077,.031,.011);
      flush.rotation.y=side*.42; flush.material.roughness=.90;
      continue;
    }
    if (style === 'boss') {
      kit.oval(eye, c.trim, 0, 0.01, -0.027, 0.184, 0.132, 0.066);
      kit.oval(eye, 0x53296d, 0, 0.01, 0.017, 0.160, 0.11, 0.061);
    }
    const lens = style === 'boss' ? 0.063 : 0.011;
    kit.oval(eye, 0xfff9ea, 0, 0, lens, 0.125, style === 'rival' ? 0.091 : 0.108, 0.036);
    kit.oval(eye, ink, side * 0.004, -0.001, lens + 0.03, 0.055, 0.078, 0.023);
    kit.oval(eye, 0xffffff, -0.018, 0.031, lens + 0.049, 0.018, 0.022, 0.009);
    kit.oval(eye, 0xf4bfae, 0.023, -0.026, lens + 0.047, 0.008, 0.01, 0.006);
    const brow = kit.oval(head, c.hair, eye.position.x, 0.151, 0.420, 0.104, 0.025, 0.026);
    brow.rotation.z = side * 0.11;
    originalHair.push(brow);
    const cheekX = side * 0.325 * width;
    kit.oval(head, 0xf09283, cheekX, -0.122, 0.385, 0.112, 0.062, 0.032).rotation.y = side * 0.38;
    for (let i = 0; i < 3; i++) kit.oval(head, 0xffad92, cheekX + side * i * 0.026, -0.124 + i * 0.012, 0.415 - i * 0.008, 0.01, 0.009, 0.005);
  }
  const grin = new THREE.Group();
  const ouch = new THREE.Group();
  grin.name = softHero ? 'hero-closed-smile' : 'animated-open-grin';
  ouch.name = softHero ? 'hero-closed-grimace' : 'animated-ouch';
  head.add(grin, ouch);
  if(softHero){
    const nose = kit.oval(head, c.skin, 0, -.084, .447, .043, .031, .035);
    nose.name = 'hero-button-nose';
    // The line stays skin-close, with no white teeth, tongue, or protruding detail between nose and mouth.
    grin.position.set(.007,-.204,.456);
    softerMaleFacial.push(kit.piping(grin, 0x714050, [
      [-.081,.014,-.003],[-.048,-.004,.006],[.002,-.010,.008],[.052,-.001,.006],[.084,.022,-.002]
    ],.0085));
    softerFemaleFacial.push(kit.piping(grin, 0x8d4556, [
      [-.080,.013,-.005],[-.047,-.003,.004],[.002,-.012,.008],[.050,-.003,.006],[.079,.016,-.004]
    ],.0085));
    softerFemaleFacial.push(kit.piping(grin,0xd78580,[[-.034,-.021,.005],[0,-.025,.007],[.037,-.019,.004]],.0065));
    ouch.position.set(0,-.203,.457);
    kit.piping(ouch,0x754655,[[-.073,-.012,-.004],[-.038,.006,.006],[0,.018,.007],[.041,.010,.006],[.071,-.008,-.004]],.009);
  } else {
    kit.oval(head, c.skin, 0, -0.092, 0.452, 0.075, 0.06, 0.063);
    grin.position.set(.015,-.213,.441);
    grin.rotation.z=style==='rival'?-.17:.17;
    kit.oval(grin, ink, 0, 0, 0, 0.151, 0.078, 0.031);
    kit.oval(grin, pale, -0.013, 0.033, 0.026, 0.108, 0.026, 0.013);
    kit.box(grin, pale, style === 'rival' ? 0.049 : -0.045, 0.011, 0.030, 0.047, 0.047, 0.018, 0.01);
    kit.oval(grin, 0xf47b86, 0.031, -0.039, 0.024, 0.074, 0.026, 0.013);
    kit.oval(ouch, ink, 0, -.213, .449, .078, .095, .036);
  }
  ouch.visible = false;

  const gloves = [-1, 1].map((side) => {
    const glove = boxingGlove(kit, side, c.glove, c.cuff, c.trim);
    glove.position.set(side * 0.59 * width, 1.39 - side * 0.07, 0.48);
    glove.rotation.z = side * -0.29;
    glove.name = `glove-${side}`;
    body.add(glove);
    return glove;
  });
  const armLinks = gloves.map((glove, index) => {
    const side = index === 0 ? -1 : 1;
    const shoulder = new THREE.Vector3(side * .48 * width, 1.43, .015);
    return style === 'player' ? connectBoxerArm(kit, body, glove, shoulder, c.top, c.skin, side)
      : connectGlove(kit, body, glove, shoulder, c.top, c.skin, side);
  });
  armLinks.forEach((link) => link());
  const legLinks = style === 'player' ? legs.map((leg, i) => connectBoxerLeg(body, leg, feet[i], attackShins[i], i ? 1 : -1)) : [];
  legLinks.forEach((link) => link());
  const varsity = new THREE.Group();
  const piping = new THREE.Group();
  const pins = new THREE.Group();
  const sweep = new THREE.Group();
  const glimmer = new THREE.Group();
  const shades = new THREE.Group();
  if (style === 'player') {
    body.add(varsity, piping, pins); head.add(sweep, glimmer, shades);
    for (const sign of [-1, 1]) {
      // Raised jacket lapels and stitched chest panels, not only a color change.
      const lapel = new THREE.Shape();
      lapel.moveTo(sign * 0.08, 0);
      lapel.lineTo(sign * 0.38, 0.22);
      lapel.lineTo(sign * 0.21, -0.26);
      lapel.closePath();
      const shape = new THREE.ShapeGeometry(lapel);
      kit.part(varsity, shape, c.cuff, 0, 1.33, 0.416).material.side = THREE.DoubleSide;
      kit.piping(piping, c.trim, [[sign * 0.48,1.31,0.24],[sign * 0.4,1.15,0.38],[sign * 0.28,1.03,0.44]], 0.018);
      kit.piping(piping, c.trim, [[sign * 0.40,0.92,0.27],[sign * 0.31,0.87,0.35],[sign * 0.22,0.89,0.39]], 0.013);
    }
    kit.oval(pins, 0xffd58a, -0.32, 1.33, 0.438, 0.065, 0.06, 0.025);
    kit.box(pins, 0xffeacc, -0.32, 1.33, 0.458, 0.081, 0.021, 0.029, 0.008).rotation.z = Math.PI / 4;
    kit.box(pins, 0xffeacc, -0.32, 1.33, 0.458, 0.081, 0.021, 0.029, 0.008).rotation.z = -Math.PI / 4;
    for (let i = 0; i < 3; i++) {
      kit.oval(sweep, c.hair, -0.17 + i * 0.16, 0.37 + i * 0.021, 0.30 - i * 0.03, 0.29, 0.085, 0.113)
        .rotation.set(0.1, 0.23, 0.47);
    }
    kit.piping(sweep, 0x91afcf, [[-0.34,0.40,0.37],[-0.17,0.49,0.36],[0.06,0.53,0.32]], 0.017);
    kit.box(glimmer, 0xfff0ba, 0.43, 0.30, 0.29, 0.23, 0.040, 0.034, 0.015).rotation.z = -0.35;
    kit.box(glimmer, 0xffb2dd, 0.44, 0.38, 0.27, 0.21, 0.040, 0.034, 0.015).rotation.z = -0.35;
    for (const side of [-1, 1]) {
      const star = new THREE.Shape();
      for (let i = 0; i < 8; i++) {
        const d = i % 2 === 0 ? 0.071 : 0.024;
        const x = Math.sin(i * Math.PI / 4) * d;
        const y = Math.cos(i * Math.PI / 4) * d;
        if (i === 0) star.moveTo(x, y); else star.lineTo(x, y);
      }
      star.closePath();
      kit.part(glimmer, new THREE.ShapeGeometry(star), 0xffdb81, 0.52 * side, -0.18, 0.17).material.side = THREE.DoubleSide;
      kit.oval(shades, 0x4298cb, side * 0.19, 0.32, 0.375, 0.19, 0.075, 0.025).rotation.z = -0.27 * side;
      kit.oval(shades, 0x293852, side * 0.19, 0.32, 0.394, 0.158, 0.051, 0.020).rotation.z = -0.27 * side;
    }
    kit.box(shades, 0x4298cb, 0, 0.311, 0.380, 0.11, 0.023, 0.022, 0.008);
  }
  let avatar: BoxerAvatar = 'original';
  let keepOutfit = false;
  let phase = 0;
  let finish: 'original' | 'cool' | 'bright' = 'original';
  let currentOutfit = outfit;
  let xiaoman: ReturnType<typeof sculptXiaoman> | undefined;
  const outfitKeys = ['top', 'pants', 'trim', 'cuff', 'glove'] as const;
  const refreshOutfit = () => {
    const colors = avatar === 'xiaoman' && !keepOutfit ? xiaomanOutfit(phase, finish) : currentOutfit;
    for (const key of outfitKeys) kit.material(c[key]).color.setHex(colors[key] ?? c[key]);
  };
  const refreshGrowth = () => {
    if (style !== 'player') return;
    const t = Math.max(0, Math.min(1, phase / 13));
    const isXiaoman = avatar === 'xiaoman';
    varsity.visible = phase >= 4;
    piping.visible = phase >= 7;
    pins.visible = phase >= 10;
    sweep.visible = !isXiaoman && phase >= 6;
    glimmer.visible = !isXiaoman && phase >= 13 && finish === 'bright';
    shades.visible = phase >= 13 && finish === 'cool';
    quiff.scale.set(1 + t * 0.12, .84 - t * .23, 1);
    quiff.rotation.z = -t * 0.26;
    sweep.scale.setScalar(0.82 + t * 0.18);
    grin.rotation.z = isXiaoman ? -.045 : .055;
    for (const piece of softerFemaleFacial) piece.visible = isXiaoman;
    for (const piece of softerMaleFacial) piece.visible = !isXiaoman;
    for (const piece of originalHair) piece.visible = !isXiaoman && piece !== quiff;
    xiaoman?.show(isXiaoman, phase, finish);
  };
  const setAvatar = (next: BoxerAvatar, preserveOutfit = false) => {
    if (style !== 'player' || (avatar === next && keepOutfit === preserveOutfit)) return;
    avatar = next;
    keepOutfit = preserveOutfit;
    if (avatar === 'xiaoman') xiaoman ??= sculptXiaoman(kit, head, body);
    refreshGrowth();
    refreshOutfit();
  };
  const setGrowthDetails = (nextPhase: number, variant: 'original' | 'cool' | 'bright' = 'original') => {
    phase = nextPhase;
    finish = variant;
    refreshGrowth();
    if (avatar === 'xiaoman') refreshOutfit();
  };
  const setOutfit = (colors: OutfitColors) => {
    currentOutfit = colors;
    refreshOutfit();
  };
  setGrowthDetails(0);
  setOutfit(outfit);
  return {
    setAvatar, setOutfit, setGrowthDetails, root, body, head, gloves, feet, legs, attackShins,
    gloveRest: gloves.map((glove) => glove.position.clone()),
    footRest: feet.map((foot) => foot.position.clone()),
    connectArms: (elbows) => {
      armLinks.forEach((link, i) => link(elbows?.[i]));
      legLinks.forEach((link) => link());
    },
    deform(amount, faceAmount) {
      hoodie.morphTargetInfluences![0] = amount;
      face.morphTargetInfluences![0] = faceAmount;
    },
    expression(time, impact, joy = false, effort = 0) {
      const blink = Math.pow(Math.max(0, Math.cos(time * 1.56 - 2.35)), 110);
      const squeezed = Math.max(blink * 0.91, impact * 0.72, joy ? 0.61 : 0);
      for (const [i,eye] of eyes.entries()) {
        const soft = avatar === 'xiaoman' ? .99 : .88;
        if (softHero) eye.scale.x = avatar === 'xiaoman' ? 1.035 : .98;
        eye.scale.y=softHero ? Math.max(.14,soft - Math.max(squeezed,effort*.14)) : 1-Math.max(squeezed,effort*.19);
        eye.rotation.z=(i===0?-1:1)*(softHero ? .06 + effort*.065 : effort*.13);
      }
      grin.visible = impact < 0.42;
      ouch.visible = !grin.visible;
      if (softHero) {
        const elastic = .012 * Math.sin(time * 2.5) + impact * .047;
        head.scale.set(.995 + elastic, 1.015 - elastic, 1.0 + elastic*.4);
      } else head.scale.set(1.14 + impact * 0.11, 1.13 - impact * 0.11, 1.13);
    }
  };
}
