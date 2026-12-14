import * as T from 'three';

type Tone = { sky: number; mist: number; color: number; floor: number; details: number; sign: string; sub: string };
const THEMES: Record<string, Tone> = {
  delivery: { sky: 0xf2825a, mist: 0xaa6659, color: 0x46a99b, floor: 0x485760, details: 0xffc857, sign: '我家门口', sub: '外卖请放门外' },
  duvet: { sky: 0x192755, mist: 0x433b67, color: 0x7d6bb0, floor: 0x39345a, details: 0xf0bff6, sign: '再躺五分钟', sub: 'DO NOT DISTURB' },
  tomorrow: { sky: 0x593929, mist: 0x755148, color: 0x794034, floor: 0x613e35, details: 0xe7b655, sign: '明日钟楼', sub: 'LATER · LATER · LATER' },
  scroll: { sky: 0x271a57, mist: 0x3e2d71, color: 0x513c7c, floor: 0x242754, details: 0xfd72c4, sign: '再刷一条', sub: 'LIVE  •  无限下滑' },
  judge: { sky: 0xccd18e, mist: 0x819884, color: 0x427068, floor: 0x708c83, details: 0xffdf8d, sign: '满分考场', sub: '只要交卷，就有分' },
  boba: { sky: 0x191f51, mist: 0x59386f, color: 0x664576, floor: 0x4a4564, details: 0xff9eb0, sign: '珍珠一条街', sub: '第二杯为什么又免费？' },
  decoy: { sky: 0xa1adb4, mist: 0x738a91, color: 0x547b73, floor: 0x577874, details: 0xc8e893, sign: '替身印刷铺', sub: '复制  /  粘贴  /  闯关？' },
  face: { sky: 0x49142f, mist: 0x6b2345, color: 0x7e2c47, floor: 0x594039, details: 0xfdd879, sign: '面子大剧院', sub: '每个人都在看？' },
  echo: { sky: 0x142d39, mist: 0x335869, color: 0x3f687e, floor: 0x394c59, details: 0x98e2ff, sign: '回音站', sub: '回音站站 · 站站 · 站' },
  sunk: { sky: 0x784a70, mist: 0x837088, color: 0x884c73, floor: 0x91657b, details: 0xffc0ce, sign: '再加一点商店', sub: '已经花了，就都买吧？' },
  post: { sky: 0x365b66, mist: 0x55767c, color: 0x49636e, floor: 0x40535d, details: 0xffbf62, sign: '退件快递站', sub: '这单请勿转寄' },
  quit: { sky: 0x2c2041, mist: 0x594068, color: 0x53395d, floor: 0x4a3b55, details: 0xd1a4ff, sign: '差一步天台', sub: '不是出口！出口在楼上' },
  battery: {sky:0x456465,mist:0x5b7268,color:0x3f7869,floor:0x5b6e5e,details:0xe8cb80,sign:'电量急诊室',sub:'低电量也能开始'},
  stamps: {sky:0xb98581,mist:0xc79b8d,color:0xae6361,floor:0xb48e88,details:0xf9d19c,sign:'打卡办事大厅',sub:'盖章不代表开工'},
  vending: {sky:0x527b6d,mist:0x8eaf93,color:0x48937d,floor:0x88a992,details:0xffdda5,sign:'借口一瓶两块',sub:'出来逛不必投币'},
  bowling: {sky:0x794b76,mist:0xbb7b93,color:0xcc8baa,floor:0xa17482,details:0xffc8a2,sign:'全倒保龄球',sub:'倒一个也有分'},
  manual: {sky:0x4d6d98,mist:0x7996ad,color:0x6493af,floor:0x4d6380,details:0xb4d9f8,sign:'说明书档案室',sub:'快速指南 · 上中下'},
  compare: {sky:0x3f3054,mist:0x78629b,color:0x8f67ba,floor:0x685282,details:0xffb9da,sign:'比较放映厅',sub:'别人家的日常'},
  elevator: {sky:0x50657e,mist:0x8a9bb8,color:0x6c8aaa,floor:0x7d92a5,details:0xd0ebea,sign:'暂时停运',sub:'楼梯在旁边'},
  eraser: {sky:0x9f6d8a,mist:0xc69bb2,color:0xc78199,floor:0xb68da7,details:0xffd1b2,sign:'空白日历走廊',sub:'空一格也能继续'},
  future: { sky: 0x725479, mist: 0xa46d85, color: 0x52617e, floor: 0x535f78, details: 0xffdcb0, sign: '天台 · 见到自己', sub: 'BRAND NEW DAY' },
};

export interface Scenery {
  root: T.Group;
  tone: Tone;
  update(time: number): void;
  dispose(): void;
}

export function buildScenery(id: string): Scenery | undefined {
  const tone = THEMES[id];
  if (!tone) return;
  const root = new T.Group();
  root.name = `stage-${id}`;
  const geometries = new Set<T.BufferGeometry>();
  const materials = new Map<string, T.Material>();
  const textures = new Set<T.Texture>();
  const animations: ((time: number) => void)[] = [];
  const unitBox = new T.BoxGeometry(1, 1, 1);
  const unitBall = new T.SphereGeometry(1, 12, 8);
  const unitCyl = new T.CylinderGeometry(1, 1, 1, 20);
  const unitPlane = new T.PlaneGeometry(1, 1);
  const warm = 0xffdb9d, dark = 0x1d2339;
  const material = (color: number, glow = false) => {
    const key = `${color}:${glow}`;
    let m = materials.get(key);
    if (!m) {
      m = glow ? new T.MeshBasicMaterial({ color, fog: false })
        : new T.MeshStandardMaterial({ color, roughness: 0.82 });
      materials.set(key, m);
    }
    return m;
  };
  const mesh = (g: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number) => {
    geometries.add(g);
    const object = new T.Mesh(g, mat);
    object.position.set(x, y, z);
    root.add(object);
    return object;
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, glow = false) => {
    const object = mesh(unitBox, material(c, glow), x, y, z);
    object.scale.set(w, h, d);
    return object;
  };
  const ball = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, glow = false) => {
    const object = mesh(unitBall, material(c, glow), x, y, z);
    object.scale.set(w, h, d);
    return object;
  };
  const cyl = (x: number, y: number, z: number, radius: number, height: number, c: number, glow = false) => {
    const object = mesh(unitCyl, material(c, glow), x, y, z);
    object.scale.set(radius, height, radius);
    return object;
  };
  const ring = (x: number, y: number, z: number, r: number, width: number, c: number, glow = false) =>
    mesh(new T.TorusGeometry(r, width, 8, 32), material(c, glow), x, y, z);
  const disk = (x: number, y: number, z: number, radius: number, depth: number, c: number, glow = false) => {
    const o = cyl(x, y, z, radius, depth, c, glow);
    o.rotation.x = Math.PI / 2;
    return o;
  };
  const texture = (w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    paint(canvas.getContext('2d')!);
    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    textures.add(t);
    return t;
  };
  const picture = (x: number, y: number, z: number, w: number, h: number, map: T.Texture) => {
    const mat = new T.MeshBasicMaterial({ map, toneMapped: false, fog: false });
    materials.set(`tex-${map.id}`, mat);
    const object = mesh(unitPlane, mat, x, y, z);
    object.scale.set(w, h, 1);
    return object;
  };
  const sign = (x: number, y: number, z: number, w: number, h: number, title = tone.sign, sub = tone.sub,
    fill = '#213045', ink = '#fff2da') => {
    box(x, y, z - 0.034, w + 0.10, h + 0.09, 0.095, tone.details);
    picture(x, y, z + 0.023, w, h, texture(512, 160, ctx => {
      ctx.fillStyle = fill; ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = ink; ctx.globalAlpha = 0.45; ctx.lineWidth = 2; ctx.strokeRect(11, 11, 490, 138);
      ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.fillStyle = ink;
      ctx.font = '900 60px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
      ctx.fillText(title, 256, 78, 462);
      if (sub) {
        ctx.font = '600 22px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
        ctx.fillText(sub, 256, 124, 460);
      }
    }));
  };
  const crate = (x: number, y: number, z: number, w: number, h: number, d: number, col = 0xa57752) => {
    box(x, y, z, w, h, d, col);
    box(x, y + 0.002, z + d / 2 + 0.011, w * 0.15, h, 0.012, 0xdeb590);
    box(x - w * 0.24, y + h * 0.18, z + d / 2 + 0.019, w * 0.24, h * 0.24, 0.012, 0xffe7be);
  };
  const pane = (x: number, y: number, z: number, w: number, h: number, border: number, glass: number) => {
    box(x, y, z, w + 0.15, h + 0.15, 0.15, border);
    box(x, y, z + 0.09, w, h, 0.02, glass, true);
    box(x, y, z + 0.125, 0.06, h, 0.03, border);
    box(x, y, z + 0.125, w, 0.06, 0.03, border);
  };
  const lamp = (x: number, y: number, z: number, radius = 0.16, hue = warm) => {
    cyl(x, y + 0.29, z, radius * 0.12, 0.51, dark);
    ball(x, y, z, radius, radius * 0.76, radius, hue, true);
  };
  const sky = (top: string, bottom: string, extra?: (ctx: CanvasRenderingContext2D) => void) => {
    picture(0, 4.25, -17.0, 45, 22, texture(1024, 512, ctx => {
      const g = ctx.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, top);
      g.addColorStop(1, bottom);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 512);
      extra?.(ctx);
    }));
  };
  const base = (floor = tone.floor) => box(0, -0.12, 0.20, 30, 0.24, 16.0, floor);
  const wall = (x: number, y: number, z: number, w: number, h: number, col: number) => box(x, y, z, w, h, 0.26, col);
  const panelFloor = (col: number, spacing: number, z0 = -5.5, z1 = 5.2) => {
    for (let z = z0; z < z1; z += spacing) box(0, 0.003, z, 19, 0.008, 0.024, col);
    for (let x = -9; x < 9; x += spacing) box(x, 0.003, 0, 0.023, 0.008, 11, col);
  };
  const stars = (ctx: CanvasRenderingContext2D) => {
    for (let i = 0; i < 85; i++) {
      const x = (i * 137 + 9) % 1024, y = (i * 61 + 11) % 410;
      ctx.globalAlpha = (1 + i % 4) * 0.14;
      ctx.fillStyle = '#fff4df'; ctx.fillRect(x, y, 2 + i % 3, 2 + i % 2);
    }
    ctx.globalAlpha = 1;
  };
  const cup = (x: number, y: number, z: number, s: number, col: number, tea: number) => {
    const o = mesh(new T.CylinderGeometry(s * .34, s * .24, s * .8, 12), material(col), x, y + s * .4, z);
    o.name = 'tea';
    cyl(x, y + s * .81, z, s * .36, s * .08, 0xffe3c4);
    cyl(x + s * .08, y + s * .96, z, s * .031, s * .38, tea, true).rotation.z = .17;
    for (let i = -1; i <= 1; i++) ball(x + i * s * .108, y + s * .19, z + s * .28, s * .039, s * .046, s * .019, 0x55334b);
  };

  base();

  switch (id) {
    case 'delivery': {
      sky('#445573', '#e68e76');
      base(0x687e79);
      // This is the residential exterior: doorstep, curb, pots and a familiar house door.
      wall(0.2, 2.0, -5.56, 13.5, 4.0, 0xc48a75);
      wall(0.2, 1.04, -5.39, 13.7, 2.14, 0xb07c69);
      for (let x = -6.3; x < 6.6; x += 1.30) box(x, 2.26, -5.37, 0.13, 1.96, 0.11, 0xe0ac83);
      box(0.2, 3.88, -5.03, 14.1, 0.30, 1.19, 0x755767);
      pane(-2.95, 1.56, -5.14, 2.33, 1.75, 0x865d60, 0xfac380);
      pane(4.57, 1.54, -5.14, 1.72, 1.60, 0x865d60, 0xf1aa75);
      box(1.55, 1.39, -5.12, 2.24, 2.78, 0.28, 0xe5bb93);
      box(1.55, 1.27, -4.93, 1.94, 2.55, 0.16, 0x7d5164);
      box(1.55, 1.42, -4.83, 1.48, 1.01, 0.055, 0x936477);
      box(2.19, 1.03, -4.78, 0.12, 0.15, 0.11, warm);
      lamp(0.02, 2.34, -4.74, 0.16);
      sign(1.55, 3.07, -4.83, 1.74, 0.47, '自家门口', '外卖放门外', '#744b59');
      box(1.55, .095, -4.18, 3.83, .19, 1.28, 0xbfaa92);
      box(1.53, .039, -3.51, 4.32, .08, 1.20, 0xd0b69b);
      box(1.53, .196, -4.04, 1.72, .023, .61, 0x5c8d83);
      for (let z = -2.88; z < 2.67; z += .62) box(1.42, .016, z, 4.68, .03, .56, 0xb6a99a);
      for (const side of [-1,1]) {
        const x=side*5.23;
        cyl(x, .31, -3.82, .38, .62, 0xaf7468);
        ball(x,.91,-3.82,.76,.84,.64,0x729e81);
        ball(x+.13,.99,-3.72,.46,.48,.38,0x97b688);
      }
      crate(3.67,.20,-3.04,.65,.38,.53,0xc3855e);
      break;
    }
    case 'duvet': {
      sky('#121d40', '#615a8a', stars);
      wall(0, 2.52, -5.45, 18, 5.1, 0x584b75);
      wall(0, .31, -5.18, 16, .49, 0x3c3d62);
      for (let x = -8; x <= 8; x += 1.2) box(x, 2.73, -5.24, .055, 4.33, .02, 0x78658c);
      pane(-3.05, 2.11, -5.09, 2.08, 2.25, 0xbba1c9, 0x293766);
      disk(-2.85, 2.64, -4.93, .32, .03, 0xffe0a4, true);
      disk(-2.71, 2.74, -4.88, .28, .02, 0x293766, true);
      box(1.4, .56, -3.58, 5.7, .68, 1.55, 0x574373);
      box(1.4, .89, -3.59, 5.7, .23, 1.49, 0xf6cde1);
      box(1.42, .91, -3.28, 3.3, .26, 1.05, 0xada4e2);
      for (let i = -2; i <= 2; i++) box(1.42 + i * .61, .925, -2.74, .038, .20, .035, 0xeac2df);
      ball(-.57, 1.04, -3.60, .72, .16, .39, 0xdec5ef);
      ball(3.22, 1.03, -3.64, .70, .14, .34, 0xffdfbd);
      box(4.96, .53, -3.65, .91, 1.03, .73, 0x71547e);
      cyl(4.96, 1.31, -3.65, .046, .51, 0xf3b2d1);
      mesh(new T.CylinderGeometry(.19, .34, .31, 20), material(0xffd8b9, true), 4.96, 1.62, -3.65);
      sign(1.55, 2.57, -4.96, 3.67, .77, tone.sign, tone.sub, '#392d5f');
      disk(0, .002, 0.34, 2.9, .009, 0x84699f).rotation.x = 0;
      disk(0, .008, 0.34, 2.59, .008, 0x675885).rotation.x = 0;
      break;
    }
    case 'tomorrow': {
      sky('#332437', '#9a6246');
      wall(0, 2.66, -5.46, 18, 5.33, 0x50384b);
      for (const x of [-5.4, -2.61, 2.61, 5.4]) {
        cyl(x, 1.44, -4.84, .23, 2.88, 0x9a6549);
        cyl(x, .13, -4.84, .36, .26, 0x714739);
        cyl(x, 2.84, -4.84, .33, .25, 0xcca470);
        lamp(x, 2.64, -4.15, .125);
      }
      disk(0, 1.94, -4.97, 1.69, .21, 0x7d4d39);
      disk(0, 1.94, -4.84, 1.47, .13, 0xf3d393);
      ring(0, 1.94, -4.75, 1.45, .055, 0xd39157);
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        box(Math.sin(a) * 1.16, 1.94 + Math.cos(a) * 1.16, -4.75, .07, i % 3 ? .11 : .23, .033, 0x695045).rotation.z = -a;
      }
      const pendulum = box(0, 2.38, -4.72, .069, 1.17, .043, 0x6a4840);
      const short = box(.38, 1.94, -4.67, .82, .12, .045, 0x8c543c);
      disk(0, 1.94, -4.63, .13, .067, 0x663e39);
      animations.push((t) => {
        const a = 0.58 + Math.sin(t * .78) * .24;
        pendulum.position.set(Math.sin(a) * .53, 1.94 + Math.cos(a) * .53, -4.72);
        pendulum.rotation.z = -a;
        short.rotation.z = Math.sin(t * .31) * .3 - .18;
      });
      sign(0, 3.95, -4.76, 3.1, .65, tone.sign, tone.sub, '#5b3540');
      panelFloor(0x44323d, .69);
      break;
    }
    case 'scroll': {
      sky('#20163b', '#53356e', stars);
      wall(0, 2.42, -6.05, 18, 4.85, 0x2d2255);
      for (const s of [-1, 1]) {
        for (let a = 0; a < 3; a++) {
          const x = s * (2.69 + .86 * a), y = 1.63 + .21 * a;
          const hue = (s < 0 ? [0x92eaf1, 0x8385fe, 0xbc7efe] : [0xff86d3, 0xffa3b5, 0xdb84eb])[a];
          box(x, y, -4.14 - a * .18, .77, 1.68, .15, 0x191837).rotation.z = -s * (.13 - a * .06);
          box(x, y, -4.03 - a * .18, .62, 1.43, .06, hue, true);
          for (let bar = 0; bar < 3; bar++) box(x, y - .36 + bar * .14, -3.99 - a * .18, .43 - bar * .077, .038, .019, 0x392257);
          const heart = disk(x, y + .32, -3.97 - a * .18, .13, .037, 0x332758, true);
          animations.push(t => { heart.scale.x = heart.scale.z = .13 * (.91 + .14 * Math.sin(t * 3 + a)); });
        }
      }
      ring(0, 2.03, -5.33, 1.52, .026, 0xf877c6, true);
      ring(0, 2.03, -5.30, 1.25, .029, 0x64e3ff, true);
      sign(0, 2.35, -5.15, 2.99, .85, '再刷一条', '● LIVE    999+', '#271d4a', '#ffaddd');
      for (let z = -4.6; z < 3.8; z += .84) box(0, .006, z, 16, .007, .016, 0x7359b4, true);
      for (let x = -8; x < 9; x++) box(x, .006, -.2, .016, .007, 9, 0x514b9a, true);
      break;
    }
    case 'judge': {
      sky('#b2d7c2', '#f5daa1');
      wall(0, 1.97, -5.56, 18, 3.95, 0x9fa97f);
      box(0, .5, -5.39, 18, .85, .11, 0xb8a17c);
      pane(5.36, 2.54, -5.29, 2.16, 1.95, 0xa67d62, 0xc5edd6);
      pane(-5.36, 2.54, -5.29, 2.16, 1.95, 0xa67d62, 0xcbead1);
      box(0, 2.02, -5.24, 6.44, 2.3, .23, 0x6a4c3e);
      box(0, 2.03, -5.09, 6.15, 2.04, .1, 0x305b55);
      sign(0, 2.51, -4.94, 3.25, .67, tone.sign, tone.sub, '#345d53');
      box(0, 1.56, -5.01, 4.29, .023, .017, 0x9ecfc1, true);
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 1.94;
        const z = -3.22 - (i % 2) * .45;
        box(x, .58, z, 1.42, .155, .73, 0xc59364);
        box(x, .44, z - .21, 1.25, .24, .10, 0x786256);
        for (const s of [-1, 1]) box(x + s * .5, .25, z, .09, .5, .11, 0x685b4b);
        box(x, .677, z, .32, .017, .45, 0xfef1c9).rotation.y = -.18 + .14 * i;
      }
      panelFloor(0x506e65, .97);
      break;
    }
    case 'boba': {
      sky('#232246', '#a85281', stars);
      for (let i = 0; i < 16; i++) {
        const x = -15 + i * 2.09, h = .55 + (i * 19 % 10) * .23;
        box(x, h / 2, -9.4 - i % 3, 1.9, h, .95, 0x4a3b73);
        if (i % 2) box(x, h * .72, -8.92 - i % 3, .19, .13, .025, 0xfbd881, true);
      }
      for (const s of [-1, 1]) {
        const x = s * 3.25, z = s < 0 ? -4.82 : -4.44;
        box(x, .59, z, 2.11, 1.17, .86, s < 0 ? 0x803a65 : 0x3b7d80);
        box(x, 1.17, z, 2.24, .12, .98, 0xe6ab8f);
        for (const p of [-1, 1]) box(x + p * .98, 1.63, z - .37, .08, 2.55, .075, 0x9d706e);
        for (let stripe = 0; stripe < 7; stripe++) {
          const c = stripe % 2 ? 0xffc6be : s < 0 ? 0xb95074 : 0x46a89e;
          box(x - .99 + stripe * .33, 2.64, z + .08, .33, .09, 1.43, c).rotation.x = .17;
          ball(x - .99 + stripe * .33, 2.51, z + .73, .172, .13, .09, c);
        }
        for (let i = -2; i <= 2; i++) cup(x + i * .34, 1.24, z + (i % 2) * .21, .30, i % 2 ? 0xc88390 : 0xe6b085, s < 0 ? 0x66d7c6 : 0xff88b9);
      }
      for (let i = -5; i <= 5; i++) {
        const y = 3.12 + (i * i) * .027;
        lamp(i * 1.14, y, -4.75, .19, i % 2 ? 0xf97183 : 0xffbb72);
        cyl(i * 1.14, y -.20, -4.75, .018, .11, 0xffb672);
      }
      sign(0, 2.39, -5.24, 2.87, .73, tone.sign, tone.sub, '#553553');
      panelFloor(0x69627b, .71);
      break;
    }
    case 'decoy': {
      sky('#9cb6b4', '#eddbad');
      wall(0, 2.23, -5.58, 18, 4.46, 0x7d9e96);
      for (const s of [-1, 1]) {
        const x = s * 3.34, z = -4.24 - s * .27;
        box(x, .58, z, 1.82, 1.16, 1.12, 0x506f70);
        box(x, 1.18, z, 2.05, .30, 1.23, 0xb7c2b0);
        box(x, 1.36, z - .04, 1.47, .14, .84, 0x2e5e62);
        box(x, .91, z + .59, 1.19, .19, .043, 0x3c544f);
        box(x, .864, z + .75, 1.02, .035, .40, 0xe8e8c5);
        for (let i = 0; i < 4; i++) box(x + .61 + i * .15, 1.32, z + .62, .095, .045, .075, i % 2 ? 0xffc06c : 0x74d6ae, true);
        for (let i = 0; i < 8; i++) box(x + s * 1.22, .12 + i * .046, z + .54, .69, .036, .69, i % 2 ? 0xdfd8a9 : 0xece8d0).rotation.y = i * .055;
      }
      sign(0, 2.82, -4.89, 3.4, .78, tone.sign, tone.sub, '#405e59');
      for (let x = -6; x <= 6; x += 1.4) {
        const z = -3.10 - Math.abs(x % 1.7) * .37;
        box(x, .018, z, .58, .024, .72, 0xdedec3).rotation.y = x * .71;
      }
      for (let i = -1; i <= 1; i++) {
        const plane = box(i * .59, 2.02 + i * .12, -4.52, .44, .02, .37, 0xf8dfb7);
        plane.rotation.set(.15, .34, i * .62);
        animations.push((t) => { plane.position.y = 2.02 + i * .12 + Math.sin(t * 2 + i) * .08; });
      }
      panelFloor(0x3f625e, 1.20);
      break;
    }
    case 'face': {
      sky('#3b152a', '#a13c62');
      wall(0, 2.31, -5.59, 18, 4.63, 0x3d1e38);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 10; i++) {
          const x = s * (2.34 + i * .31);
          const fold = cyl(x, 2.20, -4.93 - i * .037, .31 + i * .019, 4.40,
            i % 2 ? 0x7c204d : 0xae3a62);
          fold.rotation.z = s * (.11 - i * .011);
        }
        box(s * 3.52, 1.38, -4.41, 2.17, .115, .44, 0xe0a25f).rotation.z = s * .11;
      }
      for (let i = -10; i <= 10; i++) ball(i * .39, 3.84, -4.41, .07, .086, .078, warm, true);
      sign(0, 3.27, -4.24, 3.85, .78, tone.sign, tone.sub, '#58324c', '#ffe1a2');
      for (let i = -3; i <= 3; i++) {
        const x = i * .66;
        ball(x, .81 + Math.cos(i) * .12, -5.01, .17, .22, .16, i % 2 ? 0x422139 : 0x532746);
        ball(x, .51, -5.06, .24, .26, .13, 0x3c1c39);
        ball(x - .052, .845 + Math.cos(i) * .12, -4.86, .019, .023, .016, 0xf8bf99, true);
        ball(x + .059, .845 + Math.cos(i) * .12, -4.86, .019, .023, .016, 0xf8bf99, true);
      }
      for (let i = -10; i < 10; i++) box(i * .75, .005, 0, .024, .009, 14, 0x7f524c);
      break;
    }
    case 'echo': {
      sky('#132431', '#395366');
      wall(0, 2.2, -5.50, 17, 4.4, 0x4d6877);
      for (const s of [-1, 1]) {
        const x = s * 3.08;
        disk(x, 1.39, -5.17, 1.38, .15, 0x284656);
        box(x, .61, -5.03, 2.76, 1.22, .22, 0x284656);
        disk(x, 1.43, -4.97, 1.18, .07, 0x162333);
        box(x, .58, -4.91, 2.36, 1.16, .14, 0x162333);
        ring(x, 1.40, -4.84, 1.32, .10, 0x7b8c93);
        sign(x, 3.38, -4.84, 1.6, .49, s < 0 ? '① 去' : '② 回', '', '#293e52', '#c3edf2');
        box(s * 5.13, .93, -3.17, .48, 1.88, .56, 0x748694);
        lamp(s * 5.13, 2.09, -3.17, .14, s < 0 ? 0xf98e7c : 0xabefc6);
      }
      sign(0, 2.54, -4.91, 2.26, .69, tone.sign, tone.sub, '#233c53');
      for (const s of [-1, 1]) box(0, .007, s * 1.69, 19, .012, .11, 0xffce73);
      for (let x = -7.5; x < 7.5; x += .41) box(x, .009, -1.91, .14, .016, .08, 0xd7ac67);
      panelFloor(0x2b404b, 1.26);
      break;
    }
    case 'sunk': {
      sky('#563757', '#dda494');
      wall(0, 2.14, -5.63, 17, 4.3, 0xa66b87);
      box(0, .78, -5.49, 17, 1.15, .10, 0x673a59);
      sign(0, 3.10, -4.81, 3.65, .78, tone.sign, tone.sub, '#683f63', '#ffe5d2');
      for (const s of [-1, 1]) {
        const x = s * 3.45;
        box(x, 1.18, -4.34, 2.18, 2.34, .36, 0x6a405d);
        for (let i = 0; i < 3; i++) {
          box(x, .41 + i * .62, -4.12, 2.09, .082, .39, 0xf1b28c);
          for (let j = 0; j < 5; j++) box(x + (j - 2) * .36, .58 + i * .62 + j % 2 * .06, -4.00,
            .22, .25 + j % 2 * .11, .27, [0xd7808e, 0xb2a5c8, 0xeac697][(i + j) % 3]);
        }
      }
      box(0, .55, -4.29, 2.31, 1.1, 1.35, 0x956081);
      box(0, 1.07, -4.19, 2.49, .13, 1.54, 0xd98e9c);
      box(.39, 1.31, -4.60, .81, .39, .62, 0x4e465e);
      box(.39, 1.39, -4.27, .50, .15, .022, 0x83d7bd, true);
      box(-.47, 1.57, -4.48, .63, .83, .023, 0xf3dfbb).rotation.z = .14;
      for (let i = 0; i < 6; i++) box(-.48, 1.30 + i * .085, -4.46, .43 - (i % 3) * .08, .018, .012, 0x967684).rotation.z = .14;
      for (let x = -7; x < 7; x++) for (let z = -5; z < 5; z++) {
        if ((x + z) % 2 === 0) box(x + .5, .004, z + .5, .973, .007, .973, 0xb6828e);
      }
      break;
    }
    case 'post': {
      sky('#243b50', '#738c8c');
      wall(0, 2.28, -5.62, 19, 4.56, 0x596870);
      for (const x of [-5.8, -2.79, 2.79, 5.8]) {
        box(x, 1.83, -5.09, .22, 3.67, .32, 0x374b55);
        box(x, 2.83, -4.60, 1.2, .10, .44, 0xd8a062);
        lamp(x, 2.57, -4.57, .13, 0xf4bf7d);
      }
      sign(0, 3.02, -4.89, 3.58, .71, tone.sign, tone.sub, '#29484f');
      box(0, .61, -3.96, 9.9, .33, 1.03, 0x314653);
      for (let x = -4.8; x < 4.85; x += .29) {
        const roller = cyl(x, .81, -3.96, .108, .87, 0x718b92);
        roller.rotation.x = Math.PI / 2;
      }
      for (const s of [-1, 1]) box(s * 4.9, .36, -3.98, .19, .71, .96, 0x526775);
      for (let i = 0; i < 9; i++) crate((i - 4) * .91, 1.08 + i % 3 * .05, -3.94, .55 + i % 3 * .10,
        .41 + i % 3 * .09, .57, i % 2 ? 0xb08565 : 0x9c7459);
      for (const s of [-1, 1]) for (let x = 3.0; x < 6; x += .32) box(x * s, .008, -.21, .16, .013, 1.46, 0xad874e).rotation.y = -.33;
      break;
    }
    case 'quit': {
      sky('#171732', '#61417b', ctx => {
        stars(ctx);
        ctx.fillStyle = '#d5b5f8';
        ctx.beginPath(); ctx.moveTo(647, 75); ctx.lineTo(545, 220); ctx.lineTo(617, 206); ctx.lineTo(562, 372);
        ctx.lineTo(668, 178); ctx.lineTo(597, 191); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#bda1e5';
        for (let i = 0; i < 57; i++) {
          const x = i * 89 % 1024, y = i * 37 % 512;
          ctx.globalAlpha = .33 + (i % 4) * .11;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 14, y + 29); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      });
      for (let j = 0; j < 12; j++) {
        const h = .47 + j * .19, x = -4.49 + j * .78, z = -4.19 - j * .048;
        box(x, h / 2, z, .81, h, 1.81, j % 2 ? 0x63526f : 0x584861);
        box(x, h - .062, z + .92, .67, .045, .021, 0xb783ec, true);
      }
      box(4.42, 2.05, -4.98, 1.28, 4.12, .76, 0x514361);
      box(4.42, 2.90, -4.56, .8, 1.36, .046, 0x211e3a);
      box(4.73, 2.78, -4.52, .071, .21, .044, 0xe3b09c, true);
      sign(-.84, 3.43, -4.63, 3.36, .79, tone.sign, tone.sub, '#322845', '#f2cbff');
      for (let x = -11; x <= 11; x += 1.21) box(x, .006, 0, .024, .01, 12, 0x6a577e);
      break;
    }
    case 'battery': {
      wall(0,2,-5.0,31,5,0x48544e); panelFloor(0x768274,1.05);
      for(const s of [-1,1]){
        const x=s*4.1;
        box(x,1.38,-4.4,3.1,2.76,.58,0x284a4b);
        for(let j=0;j<4;j++) for(let i=0;i<3;i++)
          box(x+(i-1)*.75,.60+j*.54,-4.069,.57,.18,.044,(i+j)%4===0?0xfb6d5b:0x8ee3b1,true);
        box(x,2.65,-3.08,1.44,.065,.43,0xffe288,true);
        for(let i=0;i<6;i++) box(x+(i-2.5)*.30,.008,-1.9,.18,.014,.75,i%2?0x313e46:0xd7c47a).rotation.y=.35;
      }
      sign(0,2.35,-4.79,3.02,.89);break;
    }
    case 'stamps': {
      wall(0,2,-5.1,26,5,0xd2a38a);panelFloor(0xa78076,1.12);
      for(const s of [-1,1]){
        const x=s*4.0;
        pane(x,1.88,-4.79,3.18,1.04,0x904d54,0xf0bd95);
        box(x,.72,-3.75,2.92,1.43,.66,0xa1615c);
        box(x,1.46,-3.75,3.09,.14,.84,0xe2b2a6);
        for(let i=0;i<3;i++){
          const stop=x+i*.9-1.0;
          cyl(stop,.48,-2.8,.045,.95,0x5b6177);
          ball(stop,.98,-2.8,.095,.09,.095,0xffca64);
          if(i<2) box(stop+.45,.78,-2.8,.92,.07,.03,0xbe5768);
        }
      }
      sign(0,2.44,-4.86,3.03,.82);
      break;
    }
    case 'vending': {
      wall(0,2,-5,28,5,0x6d9b8f);panelFloor(0xa4b7a2,1);
      for(const s of [-1,1]){
        const x=s*4.15;
        box(x,1.03,-4,2.77,2.1,.76,0xc4b485);
        for(let r=0;r<3;r++){
          box(x,.53+r*.55,-3.56,2.78,.10,.49,0x37766e);
          for(let i=0;i<6;i++) {
            const col=[0xe1907b,0xedc56f,0x8fcba6,0xa9b9ec][(i+r)%4];
            const pos=x+(i-2.5)*.37;
            box(pos,.72+r*.55,-3.57,.26,.31,.21,col);
            box(pos,.72+r*.55,-3.45,.18,.074,.014,0xffebba);
          }
        }
      }
      sign(0,2.39,-4.84,3.02,.82);break;
    }
    case 'bowling': {
      wall(0,2,-5.35,29,5,0x5f375b);
      for(let i=-12;i<=12;i++) box(i*.7,.003,.3,.67,.009,12.4,i%2?0xaf7666:0xbb8471);
      for(const s of [-1,1]) {
        const x=s*3.95;
        box(x,.009,.16,.12,.01,12.4,0xdeaf8b);
        for(let i=0;i<7;i++){
          const px=x+(i-3)*.30; const z=-4.3+i%2*.23;
          ball(px,.39,z,.14,.34,.14,0xf5e1d0);
          cyl(px,.58,z,.100,.068,0xc9556d);
          ball(px,.73,z,.101,.157,.101,0xffe8d7);
        }
        ring(x,2.03,-4.90,.67,.042,0xf2b68e,true);
      }
      sign(0,2.35,-5.13,3.25,.80);break;
    }
    case 'manual': {
      wall(0,2,-5.46,29,5,0x475c80);panelFloor(0x526d87,1.1);
      for(const s of [-1,1]){
        const x=s*4.25;
        box(x,1.53,-4.92,3.10,3.05,.58,0x354761);
        for(let r=0;r<4;r++){
          const y=.40+r*.69;
          box(x,y,-4.49,3.12,.09,.74,0x9e8278);
          for(let j=0;j<12;j++) {
            const h=.40+((j*13+r*5)%8)*.019;
            box(x+(j-5.5)*.23,y+h*.5+.05,-4.40,.17,h,.44,[0x6c899b,0xe3bd86,0xb77982,0x8f9dbb][(j+r)%4]).rotation.z=j===0?.17:0;
          }
        }
        lamp(x,3.49,-4.22,.20,0xedd5ad);
      }
      sign(0,2.40,-5.20,3.04,.82);break;
    }
    case 'compare': {
      wall(0,2,-5.0,29,5,0x362d51);
      box(0,1.83,-4.78,6.2,3.11,.17,0x74689b);
      const reel=texture(512,256,ctx=>{
        ctx.fillStyle='#514169';ctx.fillRect(0,0,512,256);
        ['#bd90f0','#85a9cf','#eead9a'].forEach((c,i)=>{
          ctx.fillStyle=c;ctx.fillRect(256+i*69,189-i*41,44,67+i*41);
        });
        ctx.fillStyle='#ffe0c8';ctx.font='700 52px sans-serif';ctx.fillText('别人家的',36,80);
        ctx.font='bold 28px sans-serif';ctx.fillText('仅展示高光',41,131);
      });
      picture(0,1.87,-4.66,6,2.88,reel);
      for(const s of [-1,1]) for(let i=0;i<4;i++){
        const row=s*(3.65+i*.55);
        box(row,.36,-3.38,.39,.68,.39,0x70517e);
        box(row,.69,-3.46,.41,.19,.26,0xae749e);
      }
      for(let j=0;j<8;j++) box((j-3.5)*.65,.009,-2.77,.22,.016,.045,0xc8a8fe,true);
      break;
    }
    case 'elevator': {
      wall(0,2,-5.20,28,5,0x5c718b); panelFloor(0xa0aab9,1.16);
      for(const s of [-1,1]){
        const x=s*3.05;
        box(x,1.39,-4.92,2.18,2.78,.35,0x344c65);
        for(const d of [-1,1]) box(x+d*.51,1.31,-4.697,.96,2.54,.11,0x9eacbc);
        box(x,1.59,-4.58,.023,2.36,.028,0x344a60);
        box(x+s*1.29,1.19,-4.71,.26,.56,.19,0x30445c);
        disk(x+s*1.29,1.34,-4.6,.065,.035,0xeea593,true);
        disk(x+s*1.29,1.12,-4.6,.065,.035,0x9fdac8,true);
      }
      sign(0,2.20,-4.86,1.65,.79);
      break;
    }
    case 'eraser': {
      wall(0,2,-5.2,29,5,0xb4879f);panelFloor(0xc4a2b5,1.06);
      for(const s of [-1,1]){
        const x=s*4.03;
        box(x,1.64,-4.91,2.82,2.63,.135,0xffead3);
        box(x,2.79,-4.81,2.84,.35,.09,0xc16d86);
        for(let r=0;r<4;r++)for(let i=0;i<5;i++){
          const px=x+(i-2)*.47,py=2.43-r*.47;
          box(px,py,-4.81,.40,.41,.027,(i+r)%3===0?0xf5a3a8:0xc3b3cb);
          if((r+i)%3===0) box(px,py,-4.788,.22,.035,.021,0x9f5379).rotation.z=.60;
        }
        lamp(x,3.41,-4.11,.22,0xffe2ca);
      }
      sign(0,2.39,-4.89,3.04,.83);break;
    }
    case 'future': {
      sky('#40376a', '#fea683', ctx => {
        const halo = ctx.createRadialGradient(660, 282, 27, 660, 282, 183);
        halo.addColorStop(0, '#ffd49da5'); halo.addColorStop(1, '#ffd49d00');
        ctx.fillStyle = halo; ctx.fillRect(450, 78, 419, 427);
        ctx.fillStyle = '#ffdfaa'; ctx.beginPath(); ctx.arc(660, 282, 54, 0, Math.PI * 2); ctx.fill();
        for (let i = 0; i < 12; i++) {
          const x = (i * 104 + 48) % 1024, y = 115 + (i * 171) % 215;
          ctx.fillStyle = i % 2 ? '#f9b8a077' : '#dd94b266';
          ctx.fillRect(x, y, 75 + i % 5 * 15, 5 + i % 3 * 4);
        }
      });
      for (let i = 0; i < 20; i++) {
        const x = -17 + i * 1.79, z = -8.0 - i % 3 * 1.4, h = 1.10 + (i * 19 % 13) * .22;
        box(x, h * .5 - 1.54, z, 1.64, h, 1.19, i % 2 ? 0x584b6d : 0x665170);
        for (let x0 = -1; x0 <= 1; x0++) for (let row = 0; row < 3; row++) {
          if ((i + x0 + row * 3) % 4 !== 0) box(x + x0 * .42, h - 1.81 - row * .35, z + .64,
            .16, .11, .027, (i + row) % 2 ? 0xffb982 : 0xb6a9c8, true);
        }
      }
      box(0, .24, -4.63, 20, .48, .37, 0x705e68);
      box(0, .52, -4.61, 20, .10, .43, 0xe8b997);
      for(const side of [-1,1]){
        box(side*1.78,1.23,-4.53,.16,2.45,.16,0x594c5c);
        lamp(side*1.78,2.48,-4.53,.12,0xffca85);
      }
      box(0,2.32,-4.53,3.72,.15,.18,0xe8b997);
      sign(0,1.99,-4.40,2.93,.66,'落日天台','21 · 成为自己','#795368');
      for (const s of [-1, 1]) {
        const x = 5.03 * s;
        box(x, .59, -3.52, 1.67, 1.16, 1.38, 0x6e7389);
        for (let i = -2; i <= 2; i++) box(x, .57 + i * .108, -2.80, 1.23, .042, .034, 0xa3a4a9);
        box(x + s * .23, 1.19, -3.57, 1.43, .085, .98, 0xa694a2);
      }
      for (let x = -9; x <= 9; x += 1.27) box(x, .004, 0, .02, .009, 11, 0x758395);
      for (let z = -3.4; z < 4.4; z += 1.27) box(0, .004, z, 20, .009, .02, 0x758395);
      for (let x = -5.1; x < 5.2; x += .55) box(x, .008, 1.65, .27, .017, .061, 0xe4b991);
      break;
    }
  }

  return {
    root, tone,
    update(time) { for (const animate of animations) animate(time); },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials.values()) m.dispose();
      for (const t of textures) t.dispose();
      for (const shape of [unitBox, unitBall, unitCyl, unitPlane]) if (!geometries.has(shape)) shape.dispose();
    }
  };
}
