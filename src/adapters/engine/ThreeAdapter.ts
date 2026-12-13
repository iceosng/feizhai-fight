// ─────────────────────────────────────────────────────────────────────────────
// Three.js Engine Adapter (Bible Part 8 / Part 12)
//
// The ONLY file allowed to import `three`. It consumes GameEvents (the standard
// contract) and translates them into RobotExpressive.glb animation calls — the
// same model as three.js' webgl_animation_skinning_morph example.
//
//   locomotion(idle|walking|running)        → base state crossfade
//   jump                                     → Jump emote + Surprised
//   attack(punch/uppercut/hook/slash/stab/kick) → Punch/Dance emote + body dynamics
//   skill(turn_left/right, block)            → model rotation / guard pose
//   gesture(wave/squat/dodge)                → Wave/Sitting emote / lateral-vertical shift
//
// Because RobotExpressive has a limited clip set, combat variety comes from
// layering MODEL DYNAMICS (rotation impulse, lateral slip, vertical lift/duck)
// on top of the base clips — so a hook reads different from a jab, an uppercut
// lifts, a slip leans. It never sees a camera, a landmark, or a recognizer.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GameEvent } from '../../core/types';
import { ProceduralPose } from '../../animations/ProceduralPose';

// RobotExpressive.glb clip catalogue (see three.js webgl_animation_skinning_morph).
// States loop; emotes play once. Face morphs: Angry / Surprised / Sad.
const EMOTES = ['Jump', 'Yes', 'No', 'Wave', 'Punch', 'ThumbsUp'] as const;

export interface ThreeAdapterCallbacks {
  onBaseState?: (state: string) => void;
  onEmote?: (emote: string, label: string) => void;
}

export class ThreeAdapter {
  readonly name = 'three';

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();

  private mixer!: THREE.AnimationMixer;
  private model!: THREE.Object3D;
  private actions: Record<string, THREE.AnimationAction> = {};
  private baseState = 'Idle';
  private activeEmote: THREE.AnimationAction | null = null;

  private faceMesh: (THREE.Mesh & { morphTargetInfluences?: number[] }) | null = null;
  private faceDict: Record<string, number> = {};
  private expressionTarget = new Map<number, number>();

  // Model transform state for turn/dodge/combat dynamics
  private targetRotY = 0;    // radians — turn
  private currentRotY = 0;
  private targetPosX = 0;    // lateral dodge offset
  private currentPosX = 0;
  private targetPosY = 0;    // vertical bob (uppercut lift)
  private currentPosY = 0;
  private combatRotImpulse = 0; // rotational impulse from hooks

  private running = false;

  /** Procedural combat bone overrides — applied after mixer.update(). */
  private combatPose!: ProceduralPose;

  constructor(private canvas: HTMLCanvasElement, private cb: ThreeAdapterCallbacks = {}) {}

  async init(modelPath = `${import.meta.env.BASE_URL}models/RobotExpressive.glb`): Promise<void> {
    // Renderer + scene + camera + lights + ground.
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e14);
    this.scene.fog = new THREE.Fog(0x0b0e14, 14, 34);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.camera.position.set(-4.5, 3.2, 9.5);
    this.camera.lookAt(0, 1.6, 0);

    const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x20303f, 2.2);
    hemi.position.set(0, 20, 0);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(-6, 12, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 40;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x4cc2ff, 1.2);
    rim.position.set(6, 6, -6);
    this.scene.add(rim);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x121a26, roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(60, 60, 0x2a3a4a, 0x1b2330);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    this.scene.add(grid);

    // Load the character.
    const gltf = await new GLTFLoader().loadAsync(modelPath);
    this.model = gltf.scene;
    this.model.traverse((obj) => {
      const mesh = obj as THREE.Mesh & { morphTargetDictionary?: Record<string, number> };
      if (mesh.isMesh) {
        mesh.castShadow = true;
        if (mesh.morphTargetDictionary) {
          this.faceMesh = mesh as THREE.Mesh & { morphTargetInfluences?: number[] };
          this.faceDict = mesh.morphTargetDictionary;
        }
      }
    });
    this.scene.add(this.model);

    // Procedural combat pose system — operates on the same model.
    this.combatPose = new ProceduralPose();
    this.combatPose.init(this.model);

    // Animation actions.
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of gltf.animations) {
      const action = this.mixer.clipAction(clip);
      this.actions[clip.name] = action;
      if ((EMOTES as readonly string[]).includes(clip.name) || ['Dance', 'Sitting', 'Standing', 'Death'].includes(clip.name)) {
        action.clampWhenFinished = true;
        action.loop = THREE.LoopOnce;
      }
    }
    this.mixer.addEventListener('finished', () => this.restoreBase());

    const idle = this.actions[this.baseState];
    if (idle) idle.play();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    const loop = () => {
      if (!this.running) return;
      const dt = this.clock.getDelta();
      this.mixer.update(dt);
      this.combatPose.update(dt);
      this.decayExpression(dt);
      this.updateModelTransform(dt);
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
  }

  /** The GameEvent → animation mapping. Wire this to the EventBus. */
  handle(event: GameEvent): void {
    switch (event.type) {
      case 'locomotion':
        this.setBaseState(gaitToState(event.name));
        break;

      case 'jump':
        this.playEmote('Jump', '跳跃 JUMP!');
        this.setExpression('Surprised', 1);
        break;

      case 'attack':
        this.handleAttack(event);
        break;

      case 'skill':
        this.handleSkill(event);
        break;

      case 'gesture':
        if (event.name === 'wave') this.playEmote('Wave', '挥手 WAVE');
        else if (event.name === 'squat') {
          this.playEmote('Sitting', '蹲下 SQUAT');
          this.setExpression('Sad', 0.8);
        } else if (event.name === 'dodge') {
          this.handleDodge(event);
        }
        break;

      default:
        break;
    }
  }

  /** Punches, uppercuts, hooks, slashes, stabs, kicks — all driven by
   *  ProceduralPose bone overrides instead of a single Punch/Dance clip. */
  private handleAttack(event: GameEvent): void {
    const side = (event.payload.side as 'left' | 'right') ?? 'right';

    // Trigger procedural bone pose (the core visual differentiation).
    this.combatPose.trigger(event.name);

    // Keep mild model-level dynamics as a secondary layer.
    switch (true) {
      case event.name.startsWith('punch'):
        this.cb.onEmote?.('punch', side === 'left' ? '左直拳 JAB!' : '右直拳 CROSS!');
        this.setExpression('Angry', 1);
        break;

      case event.name.startsWith('uppercut'):
        this.cb.onEmote?.('uppercut', side === 'left' ? '左上勾拳 UPPER!' : '右上勾拳 UPPER!');
        this.setExpression('Angry', 1);
        this.targetPosY = 0.35;
        break;

      case event.name.startsWith('hook'):
        this.cb.onEmote?.('hook', side === 'left' ? '左摆拳 HOOK!' : '右摆拳 HOOK!');
        this.setExpression('Angry', 1);
        break;

      case event.name.startsWith('slash'):
        this.cb.onEmote?.('slash', side === 'left' ? '左挥剑 SLASH!' : '右挥剑 SLASH!');
        this.setExpression('Angry', 1);
        break;

      case event.name === 'stab':
        this.cb.onEmote?.('stab', '突刺 THRUST!');
        this.setExpression('Surprised', 0.8);
        break;

      case event.name.startsWith('kick'):
        this.cb.onEmote?.('kick', side === 'left' ? '左腿踢 KICK!' : '右腿踢 KICK!');
        this.setExpression('Angry', 1);
        break;

      default:
        this.setExpression('Angry', 1);
        break;
    }
  }

  /** Turns rotate the model; block/guard holds a defensive bone pose. */
  private handleSkill(event: GameEvent): void {
    switch (event.name) {
      case 'turn_left':
        this.targetRotY = 0.7;
        this.cb.onEmote?.('turn', '左转 TURN L');
        break;
      case 'turn_right':
        this.targetRotY = -0.7;
        this.cb.onEmote?.('turn', '右转 TURN R');
        break;
      case 'turn_neutral':
        this.targetRotY = 0;
        break;
      case 'block':
        // Block is detected continuously while guard is held.  Each trigger
        // refreshes the procedural bone pose; the hold duration keeps it up.
        this.combatPose.trigger('block');
        this.cb.onEmote?.('block', '格挡 BLOCK!');
        this.setExpression('Surprised', 0.6);
        break;
      default:
        break;
    }
  }

  /** Dodge shifts the model laterally or drops it briefly. */
  private handleDodge(event: GameEvent): void {
    const direction = event.payload.direction as 'left' | 'right' | 'down';
    if (direction === 'down') {
      this.targetPosY = -0.4;
      this.cb.onEmote?.('dodge', '下潜 DUCK');
    } else {
      this.targetPosX = direction === 'left' ? -0.6 : 0.6;
      this.cb.onEmote?.('dodge', direction === 'left' ? '左闪 SLIP L' : '右闪 SLIP R');
    }
    this.setExpression('Surprised', 0.5);
  }

  getBaseState(): string {
    return this.baseState;
  }

  dispose(): void {
    this.stop();
    this.renderer.dispose();
  }

  // ── internals ──────────────────────────────────────────────────────────────

  private setBaseState(state: string): void {
    if (state === this.baseState || !this.actions[state]) return;
    const prev = this.actions[this.baseState];
    const next = this.actions[state];
    this.baseState = state;
    next.reset().setEffectiveWeight(1).fadeIn(0.3).play();
    prev?.fadeOut(0.3);
    this.cb.onBaseState?.(state);
  }

  private playEmote(name: string, label: string): void {
    const action = this.actions[name];
    if (!action) return;
    this.actions[this.baseState]?.fadeOut(0.15);
    action.reset().setEffectiveWeight(1).fadeIn(0.1).play();
    this.activeEmote = action;
    this.cb.onEmote?.(name, label);
  }

  private restoreBase(): void {
    if (this.activeEmote) this.activeEmote.fadeOut(0.2);
    this.activeEmote = null;
    this.actions[this.baseState]?.reset().fadeIn(0.2).play();
  }

  private setExpression(name: string, strength: number): void {
    const idx = this.faceDict[name];
    if (idx === undefined) return;
    this.expressionTarget.set(idx, strength);
  }

  private decayExpression(dt: number): void {
    if (!this.faceMesh?.morphTargetInfluences) return;
    const infl = this.faceMesh.morphTargetInfluences;
    const decay = Math.min(1, dt * 3);
    for (let i = 0; i < infl.length; i++) {
      const target = this.expressionTarget.get(i) ?? 0;
      infl[i] += (target - infl[i]) * decay;
      // Expressions are momentary: pull the target back to neutral over time.
      if (target > 0) this.expressionTarget.set(i, Math.max(0, target - dt * 1.5));
    }
  }

  /**
   * Smoothly drive the model's body dynamics each frame:
   *  - turn holds a rotation until 'turn_neutral'
   *  - hook/slash add a rotational impulse that springs back
   *  - dodge X/Y offsets and uppercut lift decay back to neutral automatically
   */
  private updateModelTransform(dt: number): void {
    if (!this.model) return;
    const k = Math.min(1, dt * 8); // smoothing toward target

    // Rotation = held turn + decaying combat impulse.
    this.combatRotImpulse += (0 - this.combatRotImpulse) * Math.min(1, dt * 6);
    this.currentRotY += (this.targetRotY - this.currentRotY) * k;
    this.model.rotation.y = this.currentRotY + this.combatRotImpulse;

    // Lateral dodge — springs back to center on its own.
    this.currentPosX += (this.targetPosX - this.currentPosX) * k;
    this.targetPosX += (0 - this.targetPosX) * Math.min(1, dt * 3);
    this.model.position.x = this.currentPosX;

    // Vertical lift/duck — springs back to floor.
    this.currentPosY += (this.targetPosY - this.currentPosY) * k;
    this.targetPosY += (0 - this.targetPosY) * Math.min(1, dt * 3);
    this.model.position.y = this.currentPosY;
  }

  private resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}

function gaitToState(gait: string): string {
  if (gait === 'running') return 'Running';
  if (gait === 'walking') return 'Walking';
  return 'Idle';
}
