import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sculptFace, sculptHair, sculptHoodie, sculptMitten, sculptQuiff, sculptShoe, type BoxerStyle } from './BoxerSculptures';
import { mold } from './softMesh';
import { SmoothLimb } from './SmoothLimb';
import { cloneBlenderHero, discardBlenderHero } from './BlenderHeroes';
import { sculptXiaoman, xiaomanOutfit } from './XiaomanStyle';
import { sculptReferenceBoy } from './ReferenceBoy';

const PALETTES = {
  player: { skin: 0xf7bc9d, hair: 0x4a2b24, top: 0xffe9c4, pants: 0xa96135, trim: 0xfff4db, glove: 0xf0cc9a, cuff: 0xf4d8a9 },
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
): (trackedElbow?: THREE.Vector3, avatar?: BoxerAvatar) => void {
  const upper = bone(body, `shoulder-${side}`);
  const lower = bone(upper, `elbow-${side}`);
  const hand = bone(lower, `wrist-${side}`);
  const mitt = new THREE.Group();
  hand.add(mitt);
  silhouette(mitt, CUFF_OPENING, HERO_GLOVE_VOLUME, 'hero-glove-silhouette').add(...glove.children.slice());
  const bare = new THREE.Group();
  bare.name = 'hero-portrait-hand';
  bare.visible = false;
  hand.add(bare);
  kit.part(bare,mold([
    [-.010,.059,.045,0],[.039,.078,.058,.018],[.096,.090,.068,.031],
    [.144,.085,.061,.039],[.194,.065,.050,.040],[.227,.025,.027,.036],[.235,.002,.003,.035]
  ],{roundness:.80,sculpt(p,a,h){p.y+=.009*Math.cos(a*5)*Math.max(0,h-.63);}}),skin,0,0,0);
  kit.oval(bare,skin,-side*.062,.105,.061,.046,.069,.034).rotation.z=side*.39;
  const cuff = kit.oval(lower, sleeve, 0, 0, 0, .116, .055, .113);
  const limb = new SmoothLimb(body,`smooth-arm-${side}`,kit.material(sleeve),kit.material(skin),6);
  const shoulderBase=new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const wrist = new THREE.Vector3(), elbow = new THREE.Vector3(), segment = new THREE.Vector3();
  const lowerRot = new THREE.Quaternion();
  upper.position.copy(shoulder);
  return (trackedElbow, avatar = 'original') => {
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
    segment.subVectors(wrist, elbow);
    const lowerLength = segment.length();
    lowerRot.setFromUnitVectors(up, lowerLength > 1e-6 ? segment.normalize() : up);
    lower.quaternion.copy(upper.quaternion).invert().multiply(lowerRot);
    const dress = avatar === 'xiaoman';
    // Sink the first, tapered ring beneath the solid garment. A full-width
    // open ring here reads as a detached shoulder even when the elbow is smooth.
    shoulderBase.copy(shoulder);
    shoulderBase.x-=side*.145; shoulderBase.y-=.071; shoulderBase.z-=.025;
    limb.fit(shoulderBase,elbow,wrist,dress?[.084,.139,.150,.111,.106,.107,.088]:[.085,.158,.151,.139,.139,.132,.105],dress);
    cuff.position.y = lowerLength-.024;
    cuff.visible = !dress;
    hand.position.set(0, lowerLength, 0);
    hand.quaternion.copy(lowerRot).invert().multiply(glove.quaternion);
    mitt.scale.copy(glove.scale);
    mitt.position.copy(CUFF_OPENING).multiply(mitt.scale).negate();
  };
}

const ANKLE_SOCKET = new THREE.Vector3(0, .16, .022);
function connectBoxerLeg(body: THREE.Object3D, thigh: THREE.Group, boot: THREE.Group, shin: THREE.Object3D, side: number,
  pants: THREE.Material, skin: THREE.Material): (avatar:BoxerAvatar)=>void {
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
  upper.visible = shin.visible = false;
  const limb=new SmoothLimb(body,`smooth-leg-${side}`,pants,skin,6);
  const down = new THREE.Vector3(0, -1, 0);
  const joint = new THREE.Vector3(), anklePoint = new THREE.Vector3(), segment = new THREE.Vector3();
  const lowerRot = new THREE.Quaternion();
  return avatar => {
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
    shin.visible = false;
    const dress=avatar==='xiaoman';
    limb.fit(hip.position,joint,anklePoint,dress?[.151,.153,.137,.119,.119,.117,.101]:[.171,.171,.156,.137,.136,.134,.115],dress);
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
  setPortraitHands(active: boolean): void;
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

  const girlAccessories: THREE.Object3D[] = [];
  const boyExternalShoe: THREE.Object3D[] = [];
  const exposedKnees: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  kit.oval(body,c.pants,0,.711,0,(style==='player'?.433:.48)*width,style==='player'?.182:.24,.334);
  if(style==='player')for(const color of [c.top,c.pants,c.skin]){
    const material=kit.material(color);
    material.roughness=color===c.skin?.68:.79;
    if(material instanceof THREE.MeshPhysicalMaterial)material.clearcoat=.035;
  }
  const hoodie = kit.part(body, sculptHoodie(width), c.top, 0, 0, 0);
  const legacyHood = kit.piping(body, c.cuff, [
    [-0.245 * width, 1.459, 0.167], [-0.29 * width, 1.578, -0.02], [-0.17 * width, 1.64, -0.18],
    [0, 1.66, -0.229], [0.17 * width, 1.64, -0.18], [0.29 * width, 1.578, -0.02], [0.245 * width, 1.459, 0.167]
  ], 0.060);
  kit.piping(body, c.cuff, [
    [-0.397 * width, 0.804, 0.152], [-0.272 * width, 0.799, 0.284], [0, 0.793, 0.343],
    [0.272 * width, 0.799, 0.284], [0.397 * width, 0.804, 0.152]
  ], 0.025);

  legacyHood.visible = style !== 'player';
  for (const side of [-1, 1]) {
    const x = side * 0.25 * width;
    const leg = new THREE.Group();
    leg.position.set(x, 0.66, 0);
    body.add(leg);
    legs.push(leg);
    kit.oval(leg, c.pants, 0, -0.14, 0, 0.215, 0.27, 0.22);
    if (style === 'player') exposedKnees.push(kit.oval(leg, c.pants, 0, -.30, .022, .117, .114, .119));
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
      const laceDetail=kit.piping(boot, c.trim, [[-0.066, y - 0.013, z], [0, y, z + 0.012], [0.066, y - 0.013, z]], 0.012);
      if(style==='player')boyExternalShoe.push(laceDetail);
    }
    if (style==='player') {
      const sock=new THREE.Group(), bow=new THREE.Group();
      boot.add(sock,bow); girlAccessories.push(sock,bow);
      kit.oval(sock,0xfff2e9,0,.309,.028,.112,.094,.099);
      for(let i=0;i<10;i++){
        const t=i*Math.PI/5;
        kit.oval(sock,0xfff6ed,Math.cos(t)*.087,.380,.029+Math.sin(t)*.078,.030,.031,.030);
      }
      bow.position.set(.008,.225,.262);
      kit.oval(bow,0xea7999,-.054,.006,.007,.048,.027,.019).rotation.z=-.28;
      kit.oval(bow,0xea7999,.054,.006,.007,.048,.027,.019).rotation.z=.28;
      kit.oval(bow,0xffacc1,0,.01,.023,.022,.023,.017);
      kit.piping(boot,c.cuff, [[-.146,.145,.21],[0,.119,.384],[.146,.145,.21]],.011);
    }
  }

  if (style !== 'player') {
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
  const referenceBoy = style === 'player' ? sculptReferenceBoy(kit, head, body) : undefined;
  if (style !== 'player') {
    kit.part(head, sculptHair(width, style), c.hair, 0, 0, 0);
    kit.part(head, sculptQuiff(style), c.hair, 0, 0, 0);
    if (style === 'rival') {
      kit.piping(head, c.trim, [[-.523*width,.178,.05],[-.386*width,.194,.285],[0,.217,.410],[.391*width,.177,.315],[.536*width,.148,.037]],.039);
      kit.piping(head,c.trim,[[.411,.208,.342],[.495,.244,.259],[.539,.282,.149]],.029);
      kit.piping(head,0xff9478,[[.425,.187,.352],[.49,.158,.291],[.558,.13,.237]],.025);
    }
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
      const warmWhite = kit.oval(eye, 0xffefdf, 0, -.004, .026, .112, .095, .026);
      warmWhite.material.roughness = .85;
      const iris = kit.oval(eye, 0x9c5f39, -side * .007, -.014, .050, .066, .077, .015);
      iris.material.roughness = .83;
      kit.oval(eye, 0x472a22, -side * .010, -.005, .063, .048, .055, .009);
      kit.oval(eye, 0xfff6e8, -.020, .027, .073, .015, .016, .006);
      kit.oval(eye, 0xffd497, .021, -.038, .068, .008, .009, .004);
      const lid = kit.piping(eye, 0x54303c, [
        [-.109,.003,.032],[-.078,.064,.052],[-.019,.086,.053],[.044,.079,.050],[.088,.050,.046],[.111,.003,.030]
      ], .009);
      lid.name = 'soft-upper-lid';
      softerFemaleFacial.push(kit.piping(eye, 0x4b2d41, [
        [side*.071,.071,.056],[side*.099,.065,.054],[side*.119,.078,.047]
      ], .008));
      const browY = side < 0 ? .176 : .170;
      softerMaleFacial.push(kit.piping(head, 0x664032, [
        [side*.080,browY-.006,.397],[side*.125,browY+.011,.395],[side*.184,browY+.020,.388],[side*.246,browY+.014,.370],
        [side*.277,browY+.002,.352]
      ], .016));
      softerFemaleFacial.push(kit.piping(head, 0xc27d67, [
        [side*.085,browY+.012,.394],[side*.141,browY+.035,.391],[side*.189,browY+.036,.385],[side*.249,browY+.020,.369]
      ], .0105));
      const dimension=32, rgb=new Uint8Array(dimension*dimension*4);
      for(let i=0;i<dimension*dimension;i++){
        const dx=((i%dimension)-15.5)/15.5,dy=(Math.floor(i/dimension)-15.5)/15.5;
        const glow=Math.max(0,1-dx*dx-dy*dy)**1.8;
        rgb.set([241,115,99,Math.round(glow*154)],i*4);
      }
      const map=new THREE.DataTexture(rgb,dimension,dimension);
      map.colorSpace=THREE.SRGBColorSpace; map.needsUpdate=true; map.magFilter=THREE.LinearFilter;
      const flush=new THREE.Mesh(new THREE.PlaneGeometry(.255,.176),new THREE.MeshBasicMaterial({
        map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
      }));
      flush.position.set(side*.310,-.091,.420);
      flush.rotation.y=side*.39;
      head.add(flush);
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

    const cheekX = side * 0.325 * width;
    kit.oval(head, 0xf09283, cheekX, -0.122, 0.385, 0.112, 0.062, 0.032).rotation.y = side * 0.38;
    for (let i = 0; i < 3; i++) kit.oval(head, 0xffad92, cheekX + side * i * 0.026, -0.124 + i * 0.012, 0.415 - i * 0.008, 0.01, 0.009, 0.005);
  }
  const grin = new THREE.Group();
  const ouch = new THREE.Group();
  grin.name = softHero ? 'hero-reference-smile' : 'animated-open-grin';
  ouch.name = softHero ? 'hero-closed-grimace' : 'animated-ouch';
  head.add(grin, ouch);
  if(softHero){
    const nose = kit.oval(head, c.skin, 0, -.084, .447, .043, .031, .035);
    nose.name = 'hero-button-nose';
    // Rounded mouth shapes sit on the cheek surface; teeth are drawn inside,
    // with no protruding pieces between the nose and the mouth.
    grin.position.set(.005,-.197,.467);
    function smile(width: number, depth: number, to: THREE.Object3D[]) {
      const mouth=new THREE.Shape();
      mouth.moveTo(-width,.010);
      mouth.quadraticCurveTo(0,-.019,width,.016);
      mouth.bezierCurveTo(width*.80,-depth,width*.42,-depth*1.24,0,-depth*1.19);
      mouth.bezierCurveTo(-width*.55,-depth*1.16,-width*.9,-depth*.60,-width,.010);
      const fill=kit.part(grin,new THREE.ShapeGeometry(mouth),0x9e4542,0,0,0);
      fill.material.side=THREE.DoubleSide; to.push(fill);
      const line=new THREE.Shape();
      line.moveTo(-width*.82,.003);
      line.quadraticCurveTo(0,-.016,width*.87,.009);
      line.quadraticCurveTo(width*.48,-.027,0,-.025);
      line.quadraticCurveTo(-width*.51,-.026,-width*.82,.003);
      to.push(kit.part(grin,new THREE.ShapeGeometry(line),0xfff3e3,0,0,.0019));
      const petal=new THREE.Shape();
      petal.moveTo(-width*.44,-depth*.89);
      petal.quadraticCurveTo(0,-depth*.53,width*.58,-depth*.80);
      petal.quadraticCurveTo(width*.21,-depth*1.23,-width*.44,-depth*.89);
      to.push(kit.part(grin,new THREE.ShapeGeometry(petal),0xe47a77,0,0,.002));
    }
    smile(.116,.066,softerMaleFacial);
    smile(.100,.065,softerFemaleFacial);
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
  const legLinks = style === 'player' ? legs.map((leg, i) => connectBoxerLeg(body, leg, feet[i], attackShins[i], i ? 1 : -1,kit.material(c.pants),kit.material(c.skin))) : [];
  legLinks.forEach((link) => link('original'));
  let avatar: BoxerAvatar = 'original';
  let keepOutfit = false;
  let phase = 0;
  let finish: 'original' | 'cool' | 'bright' = 'original';
  let currentOutfit = outfit;
  let xiaoman: ReturnType<typeof sculptXiaoman> | undefined;
  let blender: ReturnType<typeof cloneBlenderHero>;
  let blenderVariant: BoxerAvatar | undefined;
  let blenderMirror = false;
  const hidden=new Map<THREE.Object3D,boolean>();
  const hide = (object:THREE.Object3D) => {
    if(!hidden.has(object))hidden.set(object,object.visible);
    object.visible=false;
  };
  const detach = () => {
    if(!blender)return;
    discardBlenderHero(blender);
    blender=undefined;
    blenderVariant=undefined;
    delete root.userData.blenderAvatar;
    for(const [node,old] of hidden)node.visible=old;
    hidden.clear();
  };
  const hideOldDesign = () => {
    if(!blender)return;
    for(const node of head.children)if(node!==blender.head)hide(node);
    hide(hoodie);
    hide(legacyHood);
    for(const name of ['reference-boy-hoodie','xiaoman-uniform']){
      const part=body.getObjectByName(name);
      if(part)hide(part);
    }
  };
  const tintBlender = () => {
    if(!blender)return;
    const tint = keepOutfit ? 0x8895d8 : finish==='cool' ? 0x6c78ae : finish==='bright' ? 0xf1bb92 : null;
    blender.outfit.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return;
      for(const material of Array.isArray(node.material)?node.material:[node.material])if(material instanceof THREE.MeshStandardMaterial){
        const looks = /fleece|knit|hood exterior|satin bodice|second ruffle/i.test(material.name);
        const base=material.userData.heroAlbedo ??= material.color.toArray();
        material.color.fromArray(base);
        if(tint !== null && (keepOutfit || looks))material.color.lerp(new THREE.Color(tint),keepOutfit?.62:.32);
      }
    });
  };
  const attachBlender = () => {
    if(style!=='player'||(blenderVariant===avatar&&blenderMirror===keepOutfit))return;
    const asset=cloneBlenderHero(avatar);
    if(!asset)return;
    detach();
    blender=asset;
    blenderVariant=avatar;
    blenderMirror=keepOutfit;
    root.userData.blenderAvatar=avatar;
    for(const name of ['EYE_L','EYE_R']){
      const eye=asset.head.getObjectByName(name);
      if(eye){
        // Sink the oversized eye shells into the face. At profile there
        // should not be a white button floating in front of the eyelid.
        eye.position.z-=avatar==='xiaoman'?.030:.015;
        if(avatar==='xiaoman'){
          eye.rotation.y=Math.sign(eye.position.x)*.238;
          eye.scale.z*=.68;
        }
      }
    }
    tintBlender();
    head.add(asset.head);
    body.add(asset.outfit);
    hideOldDesign();
  };

  const outfitKeys = ['top', 'pants', 'trim', 'cuff', 'glove'] as const;
  const refreshOutfit = () => {
    const colors = avatar === 'xiaoman' && !keepOutfit ? xiaomanOutfit(phase, finish) : currentOutfit;
    for (const key of outfitKeys) kit.material(c[key]).color.setHex(colors[key] ?? c[key]);
  };
  const refreshGrowth = () => {
    if (style !== 'player') return;
    const isXiaoman = avatar === 'xiaoman';
    grin.rotation.z = isXiaoman ? -.045 : .055;
    for (const piece of softerFemaleFacial) piece.visible = isXiaoman;
    for (const piece of softerMaleFacial) piece.visible = !isXiaoman;
    for (const piece of girlAccessories) piece.visible=isXiaoman;
    for (const piece of boyExternalShoe) piece.visible=!isXiaoman;
    for (const piece of [...exposedKnees,...attackShins]) if (piece instanceof THREE.Mesh) {
      piece.material=kit.material(isXiaoman?c.skin:c.pants);
    }
    referenceBoy?.show(!isXiaoman, phase, finish);
    xiaoman?.show(isXiaoman, phase, finish, keepOutfit);
    tintBlender();
    hideOldDesign();
  };
  const setAvatar = (next: BoxerAvatar, preserveOutfit = false) => {
    if (style !== 'player' || (avatar === next && keepOutfit === preserveOutfit)) return;
    detach();
    avatar = next;
    keepOutfit = preserveOutfit;
    if (avatar === 'xiaoman') xiaoman ??= sculptXiaoman(kit, head, body);
    refreshGrowth();
    refreshOutfit();
    attachBlender();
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
    setAvatar, setOutfit, setGrowthDetails,
    setPortraitHands(active) {
      if(style!=='player')return;
      for(const side of [-1,1]){
        const wrist=body.getObjectByName(`wrist-${side}`)!;
        wrist.getObjectByName('hero-glove-silhouette')!.visible=!active;
        wrist.getObjectByName('hero-portrait-hand')!.visible=active;
      }
    },
    root, body, head, gloves, feet, legs, attackShins,
    gloveRest: gloves.map((glove) => glove.position.clone()),
    footRest: feet.map((foot) => foot.position.clone()),
    connectArms: (elbows) => {
      attachBlender();
      armLinks.forEach((link, i) => link(elbows?.[i],avatar));
      legLinks.forEach((link) => link(avatar));
    },
    deform(amount, faceAmount) {
      hoodie.morphTargetInfluences![0] = amount;
      face.morphTargetInfluences![0] = faceAmount;
    },
    expression(time, impact, joy = false, effort = 0) {
      const blink = Math.pow(Math.max(0, Math.cos(time * 1.56 - 2.35)), 110);
      const squeezed = Math.max(blink * 0.91, impact * 0.72, joy ? 0.61 : 0);
      for (const [i,eye] of eyes.entries()) {
        const soft = avatar === 'xiaoman' ? 1.02 : .96;
        if (softHero) eye.scale.x = avatar === 'xiaoman' ? 1.035 : .98;
        eye.scale.y=softHero ? Math.max(.14,soft - Math.max(squeezed,effort*.14)) : 1-Math.max(squeezed,effort*.19);
        eye.rotation.z=(i===0?-1:1)*(softHero ? .06 + effort*.065 : effort*.13);
      }
      grin.visible = impact < 0.42;
      ouch.visible = !grin.visible;
      if (softHero) {
        attachBlender();
        if(blender){
          // Old expression meshes keep ticking but never redraw over Blender's face.
          grin.visible=ouch.visible=false;
          for (const id of ['EYE_L','EYE_R']){
            const eye=blender.head.getObjectByName(id);
            if(eye)eye.scale.y=Math.max(.14,1-squeezed);
          }
          const pony=blender.head.getObjectByName('PONYTAIL');
          if(pony){
            pony.rotation.z=.042*Math.sin(time*3)+effort*.052*Math.sin(time*5);
            pony.rotation.y=.038*Math.sin(time*2.6);
          }
        }
        const growth = Math.min(1,Math.max(0,phase/13));
        const elastic = .012 * Math.sin(time * 2.5) + impact * .047;
        head.scale.set(1.055 + growth*.055 + elastic, 1.038 - growth*.208 - elastic, 1.015 - growth*.075 + elastic*.4);
        if(avatar==='xiaoman') xiaoman?.animate(time,Math.max(effort,impact));
      } else head.scale.set(1.14 + impact * 0.11, 1.13 - impact * 0.11, 1.13);
    }
  };
}
