import * as THREE from 'three';
import { FightEffects } from './FightEffects';
import { gymBackdrop, ringCanvas } from './arenaArt';
import { buildScenery, type Scenery } from './StageScenery';
import { defaultPoseDelegate } from './PoseDelegate';

export class Arena {
  renderer!: THREE.WebGLRenderer;
  scene!: THREE.Scene;
  camera!: THREE.PerspectiveCamera;
  readonly effects: FightEffects;
  private clock = new THREE.Clock();
  private softwareRenderer=false;
  private lastPaint=-Infinity;
  private pendingPaintDt=0;
  private shakeAmount = 0;
  private shakePhase = 0;
  private cameraLift = 0;
  private liftTarget = 0;
  private shadows: THREE.Mesh[] = [];
  private cornerSignals: THREE.MeshBasicMaterial[] = [];
  private backdrop!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private gymTexture!: THREE.Texture;
  private rooftopTexture?: THREE.CanvasTexture;
  private portrait = false;
  private legacy!: THREE.Group;
  private scenery?: Scenery;
  private stageId?: string;
  private sceneryTime = 0;
  private frame?: THREE.Group;

  setChapter(color: number, rooftop = false, portrait = false, stageId?: string): void {
    this.effects.clear();
    this.shakeAmount = 0;
    this.portrait = portrait;
    this.shadows[1].visible = !portrait;
    const id = stageId ?? (rooftop ? 'future' : undefined);
    if (this.stageId !== id) {
      if (this.scenery) {
        this.scene.remove(this.scenery.root);
        this.scenery.dispose();
      }
      this.scenery = id ? buildScenery(id) : undefined;
      if (this.scenery) this.scene.add(this.scenery.root);
      this.stageId = id;
      this.sceneryTime = 0;
    }
    this.legacy.visible = !this.scenery;
    if (this.scenery) {
      this.scene.background = new THREE.Color(this.scenery.tone.sky);
      this.scene.fog = new THREE.FogExp2(this.scenery.tone.mist, 0.033);
    } else {
      this.scene.background = null;
      this.scene.fog = new THREE.FogExp2(0x171d27, 0.033);
      this.backdrop.material.map = rooftop ? this.getRooftop() : this.gymTexture;
      this.backdrop.material.color.setHex(rooftop ? 0xffffff : color).lerp(new THREE.Color(0xffffff), 0.70);
    }
    if (!this.frame) {
      this.frame = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({ color: 0xffd08a, emissive: 0x483361, roughness: 0.35 });
      for (const side of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.082, 2.75, 0.08), gold);
        beam.position.set(side * 0.92, 1.42, -0.30);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.08, 0.08), gold);
        cap.position.set(0, 1.42 + side * 1.34, -0.30);
        this.frame.add(beam, cap);
      }
      const silver = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.64),
        new THREE.MeshBasicMaterial({ color: 0x6388bf, transparent: true, opacity: 0.32, depthWrite: false }));
      silver.position.set(0, 1.42, -0.35);
      this.frame.add(silver);
      this.scene.add(this.frame);
    }
    this.frame.visible = portrait;
    this.updateCamera();
  }

  private getRooftop(): THREE.CanvasTexture {
    if (this.rooftopTexture) return this.rooftopTexture;
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const glow = ctx.createLinearGradient(0, 0, 0, 520);
    glow.addColorStop(0, '#151c42'); glow.addColorStop(0.55, '#764d76'); glow.addColorStop(1, '#faa37d');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#ffdfb0'; ctx.beginPath(); ctx.arc(672, 270, 70, 0, Math.PI * 2); ctx.fill();
    for (let b = 0; b < 28; b++) {
      const x = b * 38, y = 295 + (b * 127 % 115);
      ctx.fillStyle = b % 2 ? '#29304b' : '#252943'; ctx.fillRect(x, y, 36, 512 - y);
      ctx.fillStyle = '#e7b78d';
      for (let r = y + 15; r < 465; r += 18) if ((r + b) % 4) {
        ctx.fillRect(x + 7, r, 4, 6); ctx.fillRect(x + 20, r, 4, 6);
      }
    }
    this.rooftopTexture = new THREE.CanvasTexture(canvas);
    this.rooftopTexture.colorSpace = THREE.SRGBColorSpace;
    return this.rooftopTexture;
  }

  signalDodge(direction?: 'left' | 'right'): void {
    this.cornerSignals.forEach((lamp, index) => lamp.color.setHex(
      direction === (index === 0 ? 'left' : 'right') ? 0xffdf8c : index === 0 ? 0x367e84 : 0x935b50
    ));
  }

  constructor(private canvas: HTMLCanvasElement, effectsCanvas: HTMLCanvasElement) {
    this.effects = new FightEffects(effectsCanvas);
  }

  init(): void {
    // A known software renderer shares CPU resources with pose inference.
    // Lower only the 3D backbuffer cost; layout, HUD, bones and contact
    // timing stay identical. Hardware keeps its existing visual preset.
    const software=defaultPoseDelegate()==='CPU';this.softwareRenderer=software;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !software, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, software ? .55 : 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x171d27, 0.033);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 90);

    this.scene.add(new THREE.HemisphereLight(0xffede1, 0x7782a5, 2.05));
    this.addLight(0xffe5c6, 3.3, -3, 6, 5);
    this.addLight(0x7fc7ff, 1.9, -5, 2, -3);
    this.addLight(0xff7343, 2.1, 5, 4, -3);
    this.legacy = new THREE.Group();
    this.scene.add(this.legacy);
    this.buildRing();
    this.gymTexture = this.backdrop.material.map!;
    this.resize();
    this.updateCamera();
    window.addEventListener('resize', () => this.resize());
  }

  private addLight(color: number, strength: number, x: number, y: number, z: number): void {
    const light = new THREE.DirectionalLight(color, strength);
    light.position.set(x, y, z);
    this.scene.add(light);
  }

  private buildRing(): void {
    const mesh = <G extends THREE.BufferGeometry, M extends THREE.Material>(geometry: G, material: M, x: number, y: number, z: number) => {
      const item = new THREE.Mesh(geometry, material);
      item.position.set(x, y, z);
      this.legacy.add(item);
      return item;
    };
    const standard = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
    const flat = (color: number) => new THREE.MeshBasicMaterial({ color });
    const apron = standard(0x222c3e);
    mesh(new THREE.BoxGeometry(15, 0.2, 8.3), apron, 0, -0.11, 1);
    const mat = mesh(new THREE.PlaneGeometry(15, 8.3), new THREE.MeshStandardMaterial({ map: ringCanvas(), roughness: 0.94 }), 0, 0, 1);
    mat.rotation.x = -Math.PI / 2;
    mesh(new THREE.BoxGeometry(15, 0.29, 0.11), apron, 0, -0.26, 5.13);
    mesh(new THREE.BoxGeometry(15, 0.024, 0.11), flat(0x577282), 0, 0.004, 5.03);

    const ropeColors = [0x427e81, 0x9296a9, 0x9b5b51];
    const postGeometry = new THREE.CylinderGeometry(0.14, 0.16, 2.1, 16);
    const padGeometry = new THREE.BoxGeometry(0.39, 0.27, 0.33);
    for (const side of [-1, 1]) {
      const accent = flat(side < 0 ? 0x3c9d9d : 0xc26345);
      for (let i = 0; i < 5; i++) {
        const stripe = mesh(new THREE.BoxGeometry(0.14, 0.009, 0.55), accent, side * (2.82 + i * 0.23), 0.011, 1.07);
        stripe.rotation.y = -side * 0.44;
      }
      const post = standard(side < 0 ? 0x25474d : 0x643c38);
      for (const z of [-2.65, 2.35]) {
        mesh(postGeometry, post, side * 5.1, 1.02, z);
        for (const y of [0.55, 1.03, 1.51]) mesh(padGeometry, post, side * 5.03, y, z + 0.14);
        mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.11, 16), accent, side * 5.1, 2.12, z);
      }
      for (const [index, color] of ropeColors.entries()) {
        const sideRope = mesh(new THREE.CylinderGeometry(0.029, 0.029, 5, 8), standard(color), side * 5.1, 0.55 + index * 0.48, -0.15);
        sideRope.rotation.x = Math.PI / 2;
      }
      const lamp = flat(0xffffff);
      this.cornerSignals.push(lamp);
      const arrow = new THREE.Shape();
      arrow.moveTo(-0.17 * side, 0.18);
      arrow.lineTo(0.03 * side, 0);
      arrow.lineTo(-0.17 * side, -0.18);
      arrow.lineTo(-0.04 * side, -0.18);
      arrow.lineTo(0.16 * side, 0);
      arrow.lineTo(-0.04 * side, 0.18);
      arrow.closePath();
      lamp.side = THREE.DoubleSide;
      const signal = mesh(new THREE.ShapeGeometry(arrow), lamp, side * 2.25, 1.05, -2.55);
      this.scene.add(signal);
    }
    this.signalDodge();
    for (let index = 0; index < 3; index++) {
      const rope = mesh(new THREE.CylinderGeometry(0.031, 0.031, 10.2, 9), standard(ropeColors[index]), 0, 0.55 + index * 0.48, -2.65);
      rope.rotation.z = Math.PI / 2;
    }

    this.backdrop = mesh(new THREE.PlaneGeometry(17.3, 7.57),
      new THREE.MeshBasicMaterial({ map: gymBackdrop(), toneMapped: false }), 0, 2.74, -6);
    for (const side of [-1, 1]) {
      const table = standard(0x292435);
      const x = side * 4.03;
      mesh(new THREE.BoxGeometry(1.48, 0.23, 0.65), table, x, 0.84, -3.81);
      for (const offset of [-0.56, 0.56]) {
        mesh(new THREE.BoxGeometry(0.12, 0.83, 0.39), table, x + offset, 0.40, -3.81);
      }
      for (const [index, offset] of [-0.39, 0.10, 0.43].entries()) {
        const y = 1.15 + (index % 2) * 0.07;
        const z = -3.79 - index * 0.035;
        mesh(new THREE.CylinderGeometry(0.15, 0.105, (y - 0.94) * 2, 12),
          standard([0xba8d68, 0x755271, 0x659c8c][index]), x + offset, y, z);
        mesh(new THREE.CylinderGeometry(0.154, 0.154, 0.055, 12), standard(0xd8bd9a), x + offset, y * 2 - 0.94, z);
        const straw = mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.24, 6), flat(side < 0 ? 0x7ee9d7 : 0xf7a680),
          x + offset, y * 2 - 0.82, z);
        straw.rotation.z = side * 0.22;
      }
    }

    // Layered contact shadows keep the toys grounded without a mobile shadow pass.
    const shadowTexture = this.makeShadowTexture();
    for (const x of [-1.65, 1.65]) {
      const shadow = mesh(new THREE.PlaneGeometry(2.78, 1.84), new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false }), x, 0.016, 0.115);
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(shadow);
      this.shadows.push(shadow);
    }
  }

  private makeShadowTexture(): THREE.CanvasTexture {
    const map = document.createElement('canvas');
    map.width = map.height = 64;
    const ctx = map.getContext('2d')!;
    const halo = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    halo.addColorStop(0, 'rgba(8,12,17,0.84)');
    halo.addColorStop(0.53, 'rgba(8,12,17,0.48)');
    halo.addColorStop(1, 'rgba(8,12,17,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(map);
  }

  tick(): number {
    return Math.min(this.clock.getDelta(), 0.05);
  }

  updateCamera(): void {
    const viewHeight = this.portrait ? Math.max(4.02, 3.48 / this.camera.aspect) : Math.max(3.66, 5.95 / this.camera.aspect);
    const distance = (viewHeight + this.cameraLift * 0.31) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    const shakeX = Math.sin(this.shakePhase*62) * this.shakeAmount;
    const shakeY = Math.sin(this.shakePhase*49) * this.shakeAmount*.52;
    this.camera.position.set(shakeX, 1.37 + distance * 0.2 + shakeY + this.cameraLift * 0.27, distance);
    this.camera.lookAt(0, (this.portrait ? 1.55 : 1.35) + this.cameraLift * 0.51, 0);
  }

  positionShadows(player: THREE.Vector3, npc?: THREE.Vector3): void {
    this.shadows[0].position.set(player.x, 0.016, player.z + 0.11);
    this.shadows[0].scale.setScalar(1 / (1 + Math.max(0, player.y - 0.08) * 0.45));
    this.liftTarget = Math.max(0, player.y - 0.18, (npc?.y ?? 0) - 0.18);
    if (npc) {
      this.shadows[1].position.set(npc.x, 0.016, npc.z + 0.11);
      this.shadows[1].scale.setScalar(1 / (1 + Math.max(0, npc.y - 0.08) * 0.45));
    }
  }

  render(dt: number, poseWorkerHz=0): void {
    // Software rasterization and an inference worker compete for the same
    // CPU time. Limit only 3D paints for the experimental software path.
    // Game.update/input watchdog/animation still run on every RAF; render
    // effects/scenery receive the accumulated elapsed simulation time.
    const now=performance.now();this.pendingPaintDt+=dt;
    if(this.softwareRenderer&&poseWorkerHz>0&&now-this.lastPaint<1000/poseWorkerHz-1)return;
    dt=this.pendingPaintDt;this.pendingPaintDt=0;this.lastPaint=now;
    if (this.shakeAmount > 0 || Math.abs(this.liftTarget - this.cameraLift) > 0.002) {
      this.cameraLift = THREE.MathUtils.lerp(this.cameraLift, this.liftTarget, 1 - Math.exp(-dt * 9.5));
      this.shakePhase += dt;
      this.shakeAmount = !this.effects.reducedMotion.matches && this.shakeAmount > 0.003 ? this.shakeAmount * Math.exp(-dt * 22) : 0;
      this.updateCamera();
    }
    if (!this.effects.reducedMotion.matches) this.scenery?.update(this.sceneryTime += dt);
    this.renderer.render(this.scene, this.camera);
    this.effects.render(this.camera, dt);
  }

  shake(amount = 0.4): void {
    if (!this.effects.reducedMotion.matches) {
      if (!this.shakeAmount) this.shakePhase = 0;
      this.shakeAmount = Math.min(.085, Math.max(this.shakeAmount, amount * .30));
    }
  }

  hudPoint(point: THREE.Vector3, side: -1 | 1): [number,number] {
    const p = point.clone().project(this.camera);
    const canvas = this.canvas.getBoundingClientRect(), game = this.canvas.closest('#game')!.getBoundingClientRect();
    if (!game.width || !game.height || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return [side<0?.24:.76,.45];
    const x = (canvas.left - game.left + (p.x + 1)*.5*canvas.width)/game.width;
    const y = (canvas.top - game.top + (1 - p.y)*.5*canvas.height)/game.height;
    return [THREE.MathUtils.clamp(x + .06 * side, side<0?.18:.63, side<0?.37:.82),
      THREE.MathUtils.clamp(y,.40,.74)];
  }

  resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.effects.resize(clientWidth, clientHeight);
    this.camera.aspect = clientWidth / clientHeight;
    this.backdrop.position.y = 2.74 - Math.min(0.86, Math.max(0, (this.camera.aspect - 0.78) * 0.92));
    this.camera.updateProjectionMatrix();
    this.updateCamera();
  }
}
