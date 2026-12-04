# GIE 项目设计与结构文档

> 版本 0.5.0 · 2025-07-10 · 完整设计与实现说明

---

## 目录

1. [项目概述](#1-项目概述)
2. [快速开始](#2-快速开始)
3. [架构总览](#3-架构总览)
4. [核心标准层 (Core)](#4-核心标准层-core)
5. [运行时与运动学 (Runtime & Motion)](#5-运行时与运动学-runtime--motion)
6. [交互识别层 (Interaction)](#6-交互识别层-interaction)
7. [事件与适配器 (Event & Adapter)](#7-事件与适配器-event--adapter)
8. [SDK 开发者入口](#8-sdk-开发者入口)
9. [演示应用 (Demo App)](#9-演示应用-demo-app)
10. [内置游戏：肥宅格斗](#10-内置游戏肥宅格斗)
11. [游戏标注法：完整动作与交互表格](#11-游戏标注法完整动作与交互表格)
12. [文件结构全览](#12-文件结构全览)
13. [测试体系](#13-测试体系)
14. [构建与部署](#14-构建与部署)
15. [设计原则与规范](#15-设计原则与规范)
16. [未来演进](#16-未来演进)

---

## 1. 项目概述

**GIE (Game Interaction Engine)** 是一套 TypeScript 人体交互引擎/中间件。它把摄像头的**人体姿态信号**转换成**标准化的游戏交互事件**，驱动 3D 角色实时响应。

- **定位**：人体信号源与游戏逻辑之间的标准转换层。
- **第一目标场景**：游戏（体感拳击、动作冒险）。
- **核心创新**：不是某个更好的算法，而是**一套统一的人体交互数据标准**。

本项目包含两个入口：

| 入口 | 路径 | 说明 |
|---|---|---|
| 演示应用 | `index.html` | 摄像头 → 骨架覆盖 → 动作识别 → 3D 角色实时响应 |
| 肥宅格斗 | `src/games/fat-fighter/index.html` | 三关搞笑体感格斗游戏（打胖子→打奶茶→打胖版自己） |

---

## 2. 快速开始

```bash
npm install
npm run dev          # → http://localhost:5173
```

| 命令 | 作用 |
|---|---|
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm run build` | `tsc --noEmit` + `vite build` 生产构建 |
| `npm run preview` | 预览生产构建 |
| `npm run typecheck` | 仅类型检查 |
| `npm run test:smoke` | 核心管线冒烟测试（合成姿态 → GameEvent） |
| `npm run test:fighter` | 格斗游戏战斗逻辑测试（伤害/KO/闪避） |

---

## 3. 架构总览

### 3.1 数据流

```
摄像头
  │  原始视频帧
  ▼
MediaPipe Pose Adapter          ← 唯一允许 import @mediapipe/tasks-vision
  │  PoseSample（归一化关键点）
  ▼
Human Runtime                   ← 维护 Human 的实时状态
  │  Human（标准骨架 + 运动学 + 状态）
  ▼
Motion Analyzer                 ← 纯经典运动学计算
  │  Motion（速度 / 加速度 / 重心 / 平衡）
  ▼
Recognizers × 13                ← Rule 识别器（无 AI 依赖）
  │  RecognitionResult
  ▼
Arbiter                         ← 多识别器结果合并
  │  GameEvent[]
  ▼
EventBus                        ← 发布/订阅解耦
  │
  ├─→ ThreeAdapter              ← 唯一允许 import three（演示应用）
  │       RobotExpressive 动画 + 模型动力学
  │
  └─→ Game                      ← 肥宅格斗（独立游戏，复用同一套事件）
          战斗逻辑 / NPC AI / 擂台场景
```

### 3.2 层依赖约束

| 层 | 允许导入外部库？ | 输入 | 输出 |
|---|---|---|---|
| Pose Adapter | **是（仅此处）** | 视频帧 | `PoseSample` |
| Human Runtime | **否** | `PoseSample` | `Human` |
| Motion Analyzer | **否** | `Human` | `Motion` |
| Recognizer | **否** | `Human`, `Motion` | `RecognitionResult` |
| Arbiter / EventBus | **否** | `RecognitionResult` | `GameEvent` |
| Engine Adapter | **是（仅此处）** | `GameEvent` | 引擎 API 调用 |
| Game | **否** | `GameEvent` | 游戏表现 |

**铁律**：`runtime` / `motion` / `interaction` / `event` 永不 import `three`、`@mediapipe` 或任何引擎/姿态库。

---

## 4. 核心标准层 (Core)

`src/core/` 包含所有纯 TypeScript 定义，零外部依赖，是整个引擎的唯一数据契约。

### 4.1 数据契约 — `types.ts`

```ts
// 三维向量
interface Vec3 { x: number; y: number; z: number; }

// ── Human ──────────────────────────────────────────────────────────
// GIE 标准人体模型。所有 Pose Provider 的输出都归一化为此结构。

const JOINT_NAMES = ['nose', 'left_eye', 'right_eye', 'left_ear', 'right_ear',
  'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow',
  'left_wrist', 'right_wrist', 'left_hip', 'right_hip',
  'left_knee', 'right_knee', 'left_ankle', 'right_ankle',
  'left_heel', 'right_heel', 'left_foot', 'right_foot'] as const;
//                    20 个标准关节名 ↑ 所有适配器都映射到这套名字

type JointName = (typeof JOINT_NAMES)[number];

interface Joint {
  name: JointName;
  position: Vec3;      // 身体归一化坐标（髋原点，躯干长为单位）
  raw: Vec3;           // 原始图像坐标（0..1, y-down）
  confidence: number;  // 0..1
  velocity: Vec3;      // 身体坐标系速度
}

interface Human {
  id: string;
  skeleton: Skeleton;
  centerOfMass: Vec3;
  state: HumanState;
  metadata: { source: string; space: string; confidence: number };
}

type HumanStateName = 'idle' | 'standing' | 'walking' | 'running' | 'jumping' | 'squatting';

// ── Motion ─────────────────────────────────────────────────────────
interface Motion {
  velocity: Vec3;
  speed: number;
  acceleration: Vec3;
  comVelocityY: number;         // 重心垂直速度（>0 = 上升）
  comHeightDelta: number;       // 重心相对于站立基线的高度变化
  handSpeed: { left: number; right: number };
  handReach: { left: number; right: number };
  handRaise: { left: number; right: number };
  legActivity: number;           // 腿部交替活跃度
  balance: number;               // 平衡指标（肩重心 vs 脚踝中心）
}

// ── Event ──────────────────────────────────────────────────────────
type EventType = 'jump' | 'attack' | 'grab' | 'skill' | 'gesture' | 'locomotion';

interface RecognitionResult {
  type: EventType;
  name: string;
  confidence: number;
  payload?: Record<string, unknown>;
}

interface Recognizer {
  readonly name: string;
  recognize(human: Human, motion: Motion): RecognitionResult | null;
  reset?(): void;
}

interface GameEvent {
  type: EventType;
  name: string;
  humanId: string;
  confidence: number;
  payload: Record<string, unknown>;
  timestamp: number;
  duration?: number;
}
```

### 4.2 数学工具 — `math.ts`

纯函数，无任何依赖：

| 函数 | 说明 |
|---|---|
| `vec(x,y,z)` | 创建 `Vec3` |
| `add(a,b)`, `sub(a,b)`, `scale(a,s)` | 向量运算 |
| `len(a)`, `dist(a,b)`, `normalize(a)` | 长度/距离/归一化 |
| `dot(a,b)` | 点积 |
| `lerp(a,b,t)`, `lerpVec(a,b,t)` | 线性插值 |
| `clamp(v,lo,hi)`, `clamp01(v)` | 钳制 |
| `ema(prev,target,alpha)` | 指数移动平均（标量） |
| `emaVec(prev,target,alpha)` | 指数移动平均（向量） |
| `remap01(v,inMin,inMax)` | 值域映射到 0..1 |

---

## 5. 运行时与运动学 (Runtime & Motion)

### 5.1 HumanRuntime — `src/core/runtime/HumanRuntime.ts`

GIE 的心脏。它是一个**常驻、实时、与任何捕获源/引擎解耦**的运行时，唯一职责是**维护 `Human` 的当前状态**。

```ts
interface PoseSample {          // ← Pose Adapter 产出的归一化帧
  source: string;
  timestamp: number;
  frame: number;
  joints: Record<JointName, { raw: Vec3; confidence: number }>;
}

class HumanRuntime {
  constructor(id?, config?: Partial<RuntimeConfig>);

  update(sample: PoseSample): Human;
  // 核心：接受 PoseSample → 身体归一化 → 坐标系变换(y-up) →
  // 基于躯干长的尺度不变归一化 → EMA 平滑 → 速度计算 → 返回 Human

  classifyState(human: Human, motion: Motion): void;
  // 基于 Motion 写入 Human.state（idle/standing/walking/running/jumping/squatting）

  reset(): void;
}
```

关键设计：
- **尺度不变**：骨架归一化到"髋原点、躯干长为 1 单位"，识别阈值与离摄像头远近无关。
- **重心绝对 Y**：`centerOfMass` 保留归一化世界 Y，用于跳跃/蹲下检测。
- **双 EMA 平滑**：位置平滑因子 0.4 + 速度平滑因子 0.5，隔离高频抖动。

### 5.2 MotionAnalyzer — `src/core/motion/MotionAnalyzer.ts`

纯经典运动学计算层，不依赖训练/模型：

```ts
class MotionAnalyzer {
  analyze(human: Human): Motion;
  // 从 Human 计算：COM 速度、垂直速度、站立基线 → comHeightDelta、
  // 手部速度/延伸/抬高、腿部活跃度（踝+膝|velocity Y|）、平衡指标

  reset(): void;
}
```

关键设计：
- **站立基线**：通过 COMY 近零 + 腿部静止时的慢速 EMA 估计"正常站立高度"，用于跳跃/蹲下判定。
- **腿部活跃度** = `|左踝速度 Y| + |右踝速度 Y| + 0.5 × (|左膝| + |右膝|)`，经 EMA 平滑后用于行走/跑步区分。

---

## 6. 交互识别层 (Interaction)

`src/core/interaction/` 包含 13 个 Rule 识别器 + Arbiter + 通用触发工具。

### 6.1 通用工具

```ts
class Trigger {
  constructor(cooldownMs: number);
  update(now: number, active: boolean, rearm: boolean): boolean;
  // 边沿触发 + 冷却 + 重置臂：active=true 时开火一次，
  // 冷却期内不再触发，必须 rearm=true 才能再次开火
  reset(): void;
}
```

所有识别器都通过 `Trigger` 实现去抖（debounce）和防重复触发。

### 6.2 识别器全集

| 识别器 | 事件名 | 类型 | 触发原理 | 冷却 |
|---|---|---|---|---|
| **JumpRecognizer** | `jump` | jump | COM 垂直速度 > 1.25 + COM 高于基线 > 0.10 | 650ms |
| **PunchRecognizer(side)** | `punch_left/right` | attack | 手腕速度 > 2.1 + 手臂延伸 > 1.0 + 正在伸长 + 手不低于胸 | 360ms |
| **UppercutRecognizer(side)** | `uppercut_left/right` | attack | 手腕垂直速度 > 2.5 + 手高于肩 + 速度 > 2.0 | 450ms |
| **HookRecognizer(side)** | `hook_left/right` | attack | 横向速度 > 2.2 + 横向 > 垂直 × 1.5 + 手臂半延伸 | 450ms |
| **KickRecognizer(side)** | `kick_left/right` | attack | 膝/踝速度 > 2.5 + 对侧脚稳定（<1.5）+ 膝抬高（Y > -0.3） | 550ms |
| **SlashRecognizer(side)** | `slash_left/right` | attack | 对角线弧线（X 和 Y 速度均 > 1.0）+ 延伸 > 1.1 + 弧线累积 > 1.5 | 500ms |
| **StabRecognizer** | `stab` | attack | 双手向前 Z 推力均 > 1.5 或双手延伸快 + 距离近 | 500ms |
| **DodgeRecognizer** | `dodge` | gesture | 鼻部横向速度 > 1.8（侧闪）或垂直下降 > 1.5（下潜） | 500ms |
| **SquatRecognizer** | `squat` | gesture | COM 低于基线 < -0.30 + COM 垂直速度近零 | 700ms |
| **WaveRecognizer** | `wave` | gesture | 手抬高 + 横向方向反转 ≥ 2 次（1.4s 窗口内） | 1600ms |
| **BlockRecognizer** | `block` | skill | 双手抬高 > 0.1 + 间距 < 0.6 + 双手静止（< 1.2）× 连续 ≥ 5 帧 | 600ms |
| **TurnRecognizer** | `turn_left/right/neutral` | skill | 肩膀 Z 差 > 0.12 或肩膀 X 宽度 < 0.5，需稳定 ≥ 4 帧 | N/A |
| **LocomotionRecognizer** | `idle/walking/running` | locomotion | 腿部活跃度 + 滞回阈值（防震荡）+ 稳定窗口 | N/A |

### 6.3 Arbiter（仲裁器）

```ts
class Arbiter {
  constructor(cfg?: { minConfidence: number });

  add(recognizer: Recognizer): this;
  step(human: Human, motion: Motion): GameEvent[];
  // 遍历所有识别器 → 收集结果 → 按 name 合并（取最高 confidence）→ 过滤低于阈值

  reset(): void;
  list(): readonly Recognizer[];
}
```

### 6.4 EventBus（事件总线）

```ts
class EventBus {
  on(key: EventType | string, handler: GameEventHandler): () => void;
  // 按事件 name、type、或 '*' 订阅，返回取消函数

  once(key: EventType | string, handler: GameEventHandler): () => void;
  off(key: EventType | string, handler: GameEventHandler): void;
  emit(event: GameEvent): void;
  // 每次 emit 同时分发到 event.name、event.type、'*' 三个频道
}
```

---

## 7. 事件与适配器 (Event & Adapter)

### 7.1 MediaPipe Pose Adapter

`src/adapters/pose/MediaPipePoseAdapter.ts` — **唯一允许 import `@mediapipe/tasks-vision` 的文件。**

```ts
class MediaPipePoseAdapter {
  source = 'mediapipe';

  constructor(options?: {
    modelPath?: string;    // 默认 /models/pose_landmarker_lite.task
    wasmBase?: string;     // 默认 jsDelivr CDN
    delegate?: 'GPU'|'CPU';
  });

  init(): Promise<void>;
  // 加载 MediaPipe PoseLandmarker（WASM + 模型）

  detect(video: HTMLVideoElement, timestampMs: number): PoseSample | null;
  // BlazePose 33 点 → GIE 20 标准关节（通过 LM 映射表）

  dispose(): void;
}
```

MediaPipe → GIE 关节映射：

| GIE 关节 | BlazePose 索引 | GIE 关节 | BlazePose 索引 |
|---|---|---|---|
| nose | 0 | left_shoulder | 11 |
| left_eye | 2 | right_shoulder | 12 |
| right_eye | 5 | left_elbow | 13 |
| left_ear | 7 | right_elbow | 14 |
| right_ear | 8 | left_wrist | 15 |
| right_wrist | 16 | left_hip | 23 |
| right_hip | 24 | left_knee | 25 |
| right_knee | 26 | left_ankle | 27 |
| right_ankle | 28 | left_heel | 29 |
| right_heel | 30 | left_foot | 31 |
| right_foot | 32 | | |

### 7.2 Three.js Engine Adapter

`src/adapters/engine/ThreeAdapter.ts` — **唯一允许 import `three` 的文件。**

```ts
class ThreeAdapter implements EngineAdapter {
  name = 'three';

  constructor(canvas: HTMLCanvasElement, cb?: ThreeAdapterCallbacks);
  // 回调：onBaseState, onEmote（仅用于 HUD）

  init(modelPath?): Promise<void>;
  // 场景（暗色 + 雾）、灯光（半球 + 方向 + 边缘）、地面、网格
  // 加载 RobotExpressive.glb → AnimationMixer → 索引所有 clip

  handle(event: GameEvent): void;
  // GameEvent → 动画映射 + 模型动力学

  start(): void;    // 渲染循环：mixer.update + 表情衰减 + 模型变换 + render
  stop(): void;
  dispose(): void;
}
```

**GameEvent → 动画映射表**：

| GameEvent | 动画 | 表情 | 模型动力学 |
|---|---|---|---|
| `locomotion(idle)` | `Idle`（循环） | — | — |
| `locomotion(walking)` | `Walking`（循环，淡入淡出 0.3s） | — | — |
| `locomotion(running)` | `Running`（循环） | — | — |
| `jump` | `Jump`（一次性） | Surprised 1.0 | — |
| `attack(punch_*)` | `Punch`（一次性） | Angry 1.0 | — |
| `attack(uppercut_*)` | `Punch` | Angry 1.0 | targetPosY +0.35（上浮） |
| `attack(hook_*)` | `Punch` | Angry 1.0 | combatRotImpulse ±0.5（旋转） |
| `attack(slash_*)` | `Dance` | Angry 1.0 | combatRotImpulse ±0.4 |
| `attack(stab)` | `Punch` | Surprised 0.8 | — |
| `attack(kick_*)` | `Punch` | Angry 1.0 | — |
| `gesture(wave)` | `Wave` | — | — |
| `gesture(squat)` | `Sitting` | Sad 0.8 | — |
| `gesture(dodge(down))` | —（无 clip） | Surprised 0.5 | targetPosY -0.4（下潜） |
| `gesture(dodge(left/right))` | — | Surprised 0.5 | targetPosX ±0.6（侧闪） |
| `skill(turn_left)` | — | — | targetRotY +0.7（旋转） |
| `skill(turn_right)` | — | — | targetRotY -0.7 |
| `skill(turn_neutral)` | — | — | targetRotY 0（回正） |
| `skill(block)` | `ThumbsUp` | Surprised 0.6 | — |

**模型动力学系统**：所有旋转/位移偏移在 `updateModelTransform()` 中通过弹簧物理平滑：
- 旋转 = 持续转向 + 衰减脉冲（combatRotImpulse → 0, dt × 6）
- 水平位移 = lerp 到 targetPosX，targetPosX 自衰变回 0（dt × 3）
- 垂直位移 = lerp 到 targetPosY，targetPosY 自衰变回 0（dt × 3）

这允许有限的 RobotExpressive clip 集合通过叠加身体运动来区分不同的格斗动作。

---

## 8. SDK 开发者入口

`src/sdk/GIE.ts`

```ts
// 5 行接入
const gie = GIE.create()
  .usePose(new MediaPipePoseAdapter())
  .withRecognizer(new JumpRecognizer(), new PunchRecognizer('left'), ...)
  .to(threeAdapter)               // ← 可选！游戏可以不传 .to()
  .build();

gie.on('jump', (e) => { ... });   // 按 name 订阅
gie.on('attack', (e) => { ... }); // 按 type 订阅
gie.on('*', (e) => { ... });      // 全部事件
gie.onFrame(({ human, motion, events }) => { ... }); // 每帧回调

await gie.start(videoElement);
```

**Builder API**：

```ts
class GIEBuilder {
  usePose(adapter: PoseAdapter): this;
  withRecognizer(...recognizers: Recognizer[]): this;
  to(engine: EngineAdapter): this;        // 可选
  configure(options: GIEOptions): this;
  build(): GIE;
}
```

**GIE 实例 API**：

```ts
class GIE {
  static create(): GIEBuilder;
  on(key: string, handler: GameEventHandler): () => void;
  onFrame(cb: (info: FrameInfo) => void): void;
  start(video: HTMLVideoElement): Promise<void>;
  stop(): void;
  dispose(): void;
}
```

**内部管线**（`GIE.tick()`，每帧运行）：

```
PoseAdapter.detect() → PoseSample
  → HumanRuntime.update() → Human
  → MotionAnalyzer.analyze() → Motion
  → HumanRuntime.classifyState() → 回写 Human.state
  → Arbiter.step() → GameEvent[]
  → EventBus.emit() × N  → 订阅者
  → EngineAdapter?.handle() × N
  → frameCb({ human, motion, events })
```

**适配器接口**：

```ts
interface PoseAdapter {
  source: string;
  init(): Promise<void>;
  detect(video: HTMLVideoElement, timestampMs: number): PoseSample | null;
  dispose?(): void;
}

interface EngineAdapter {
  name: string;
  handle(event: GameEvent): void;
}
```

---

## 9. 演示应用 (Demo App)

`index.html` + `src/main.ts` + `src/styles.css`

### 9.1 页面布局

两栏布局（900px 断点自适应为单栏）：

```
┌─────────────────────────────┬────────────────────────┐
│   #stage (3D canvas)       │   #inspector           │
│                             │                         │
│   RobotExpressive 角色      │   Webcam + 骨架覆盖     │
│   实时响应你的动作          │                         │
│                             │   [▶ 启动摄像头]        │
│   ┌─ HUD 状态 ─────────┐   │                         │
│   │ IDLE / RUNNING     │   │   实时信号仪表          │
│   │ jump · punch_right │   │   ▓▓▓▓▓░░ 速度        │
│   └────────────────────┘   │   ▓▓░░░░░ 左手速度     │
│                             │   ▓▓▓▓▓░░ 右手速度     │
│   底部：动作横幅            │   ▓▓▓░░░░ 腿部活跃度   │
│                             │   ▓▓▓▓▓▓░ 重心高度     │
│                             │                         │
│                             │   动作说明              │
│                             │   Pipeline 图           │
└─────────────────────────────┴────────────────────────┘
```

### 9.2 注册的识别器（19 个）

```ts
gie = GIE.create()
  .usePose(new MediaPipePoseAdapter())
  .withRecognizer(
    // 基础
    new LocomotionRecognizer(), new JumpRecognizer(),
    new SquatRecognizer(), new WaveRecognizer(),
    // 拳击
    new PunchRecognizer('left'), new PunchRecognizer('right'),
    new UppercutRecognizer('left'), new UppercutRecognizer('right'),
    new HookRecognizer('left'), new HookRecognizer('right'),
    new BlockRecognizer(), new DodgeRecognizer(), new TurnRecognizer(),
    // 动作游戏
    new SlashRecognizer('left'), new SlashRecognizer('right'),
    new StabRecognizer(),
    new KickRecognizer('left'), new KickRecognizer('right')
  )
  .to(new ThreeAdapter(canvas, callbacks))
  .build();
```

### 9.3 骨架覆盖

在 webcam 视频上实时绘制：

- 骨骼连线（14 条）：双肩、上臂×2、前臂×2、脊柱×2、骨盆、大腿×2、小腿×2、脚×2
- 关节圆点（20 个）
- 颜色按置信度变化：高置信=绿色，低置信=黄色

---

## 10. 内置游戏：肥宅格斗

`src/games/fat-fighter/` — 独立文件夹，13 个文件。

### 10.1 游戏概述

一个使用 GIE EventBus 的搞笑体感格斗游戏。展示"Game 只接 GameEvent"的解耦设计 —— 游戏**不使用** `ThreeAdapter`，而是自己搭擂台场景，直接消费 `gie.on()` 事件。

### 10.2 三关递进

```
Round 1: 肥宅勇士（FatGuy）
   RobotExpressive 加宽 + 球形大肚腩（会抖动）
   HP 100 | 攻击间隔 3s | 预警 0.9s | 伤害 12

Round 2: 珍珠奶茶（MilkTea）
   纯程序化几何体：杯身圆柱 + 圆顶盖 + 吸管 + 珍珠球 + 拳套 + 大眼睛
   HP 130 | 攻击间隔 2.4s | 预警 0.75s | 伤害 16

Round 3: 三个月后的你（FatSelf）
   RobotExpressive 放大 2× + 金色发光 + 巨大肚腩
   HP 180 | 攻击间隔 2s | 预警 0.65s | 伤害 22
```

### 10.3 游戏状态机

```
        startGame()
            │
            ▼
        ┌──────┐    introDone     ┌──────────┐
    ──→ │ idle │ ───────────────→ │ roundIntro│
        └──────┘                  └────┬─────┘
              ▲                        │ dialogue + banner "FIGHT!"
              │                        ▼
              │                   ┌──────────┐
              │   NPC KO          │ fighting │ ← GIE events drive combat
              │   (下一关)        └────┬─────┘
              │                        │
              │        ┌───────────────┼───────────────┐
              │        ▼               ▼               ▼
              │   ┌─────────┐   ┌──────────┐   ┌──────────┐
              │   │roundEnd │   │ playerKO │   │ roundEnd │
              │   │(npc win)│   │          │   │(last npc)│
              │   └────┬────┘   └────┬─────┘   └────┬─────┘
              │        │             ▼               ▼
              │        │        ┌────────┐     ┌────────┐
              │        └───────→│ defeat │     │victory │
              │                 └────────┘     └────────┘
              │                                      │
              └──── restart() ───────────────────────┘
```

### 10.4 文件详解

#### `main.ts` — 游戏启动

```ts
// 1) 竞技场 + 立即启动渲染循环（确保场景始终可见）
arena.init();
startLoop();

// 2) 加载玩家模型
await game.init();

// 3) 摄像头 + GIE（不传 .to(engine)）
const gie = GIE.create()
  .usePose(new MediaPipePoseAdapter())
  .withRecognizer(/* 14 个识别器 */)
  .build();

// 4) 事件 → 战斗逻辑
gie.on('attack',  e => game.onPlayerAttack(e));
gie.on('gesture', e => { if (e.name === 'dodge') game.onPlayerDodge(e); });
gie.on('skill',   e => { if (e.name === 'block') game.onPlayerBlock(e); });
gie.on('jump',    () => game.onPlayerJump());  // 跳跃 = 纵向闪避

// 5) 每帧绘制骨架小窗
gie.onFrame(({ human }) => drawMiniSkeleton(human.skeleton.joints));
```

#### `Arena.ts` — 拳击擂台场景

```ts
class Arena {
  renderer: THREE.WebGLRenderer;  // 抗锯齿 + 阴影映射
  scene: THREE.Scene;            // 背景 0x1a0a2e + 雾
  camera: THREE.PerspectiveCamera; // FOV 45, 位置 (0, 4.5, 15)

  init(): void;
  tick(): number;    // 返回 deltaTime
  render(): void;    // 相机抖动衰减 + renderer.render()
  shake(amount?): void;
}
```

场景构建：

- **灯光**：AmbientLight(0.6) + HemisphereLight(2.5) + DirectionalLight(3.0，投射阴影) + SpotLight(装饰) + PointLight×2（粉色和金色氛围灯）
- **拳击台**：BoxGeometry(14×0.3×14) 地板 + CircleGeometry(3) 中央标志 + 四角立柱 + 三层绳索（高度 0.8/1.5/2.2）
- **通用设置**：`shadowMap.type = PCFSoftShadowMap`，`outputColorSpace = SRGBColorSpace`

#### `Combat.ts` — 战斗规则

```ts
class Combat {
  playerHp, npcHp: number;
  playerMaxHp, npcMaxHp: number;

  startRound(round: number): void;
  update(now: number): void;          // 驱动 NPC 攻击节奏 + 连击衰减
  onPlayerAttack(event: GameEvent): void;
  onPlayerDodge(event: GameEvent): void;
  onPlayerBlock(event: GameEvent): void;
}
```

**伤害系统**：

| 攻击 | 基础伤害 | 连击倍率 | 暴击倍率 |
|---|---|---|---|
| punch | 8 | ×(1 + (n-1)×0.12) | ×1.8 (15% + n×2%) |
| hook | 14 | 同上 | 同上 |
| uppercut | 16 | 同上 | 同上 |
| slash | 18 | 同上 | 同上 |
| kick | 12 | 同上 | 同上 |
| stab | 15 | 同上 | 同上 |

**NPC 攻击机制**（每关递增速度）：

```
NPC idle ──(间隔到达)──→ 预警（telegraph，模型后仰 + ⚠️ 警示）
                        │
                        ├── 玩家在窗口内触发 dodge → MISS（免伤）
                        ├── 玩家在窗口内触发 block → 减伤 70%
                        └── 无反应 → 全额伤害 + 连击清零
```

NPC 有 10-30% 概率格挡玩家攻击（随关卡递增）。

#### `Game.ts` — 状态机

```ts
class Game {
  init(): Promise<void>;        // 加载玩家模型
  startGame(): Promise<void>;   // 开始三关
  update(dt: number, now: number): void;  // 每帧更新
  restart(): Promise<void>;     // 从第一关重来

  onPlayerAttack(event: GameEvent): void;
  onPlayerDodge(event: GameEvent): void;
  onPlayerBlock(event: GameEvent): void;
  onPlayerJump(): void;
}
```

#### `HUD.ts` — 界面覆盖层

```ts
class HUD {
  setNames(player: string, npc: string): void;
  setRound(label: string): void;
  setPlayerHp(ratio: number): void;   // 0..1
  setNpcHp(ratio: number): void;
  setCombo(count: number): void;       // ≥2 显示 "N COMBO!"
  float(text: string, kind: 'damage'|'crit'|'miss'|'heal', x: number, y: number): void;
  dialogue(text: string, duration?: number): void;
  banner(text: string, duration?: number): Promise<void>;
  showTelegraph(text: string): void;
  hideTelegraph(): void;
  shake(): void;   // 全屏抖动
}
```

#### `dialogue.ts` — 搞笑台词

```ts
interface RoundDialogue {
  npcName: string;
  intro: string[];          // 开场台词（顺序播放）
  playerHit: string[];      // 玩家命中时随机
  npcHit: string[];         // NPC 命中时随机
  playerDodge: string[];    // 闪避成功随机
  playerBlock: string[];    // 格挡成功随机
  criticals: string[];      // 暴击随机
  npcLowHp: string[];       // NPC 低血量嘲讽
  playerWin: string[];      // 胜利台词
  playerLose: string[];     // 失败台词
}

const ROUND_DIALOGUES: RoundDialogue[] = [/* 三关 */];
```

每关 30+ 条中文幽默台词。示例：

- 胖子：「肚子太大挡不住！」「被打到软的地方了！」
- 奶茶：「你打得过让你变胖的元凶吗？」「珍珠弹射！」
- 胖版自己：「这是不运动、天天奶茶的你。」「来吧，打败我，或者成为我！」

#### `fighters/PlayerFighter.ts`

玩家角色包装。加载 RobotExpressive.glb，由 GIE 的 `attack`/`gesture`/`skill`/`jump` 事件驱动动画与受击反应。

```ts
class PlayerFighter {
  model: THREE.Object3D;
  init(scene: THREE.Scene): Promise<void>;
  update(dt: number): void;
  onAttack(event: GameEvent): void;
  onDodge(): void;
  onBlock(): void;
  onHurt(): void;       // 受击红光闪烁
  onKO(): void;         // Death 动画
  onVictory(): void;    // Yes 动画
  reset(): void;
}
```

#### `fighters/NpcFighter.ts`

NPC 抽象基类。每个 NPC 子类只需实现 `buildModel()`。

```ts
abstract class NpcFighter {
  abstract readonly displayName: string;
  protected abstract buildModel(): Promise<THREE.Object3D>;

  init(scene: THREE.Scene): Promise<void>;
  update(dt: number): void;
  // 更新驱动：空闲上下浮动 + telegraph 后仰 + attack 前冲 + hurt 闪红 + KO 旋转飞出

  onTelegraph(): void;  // 模型后仰（蓄力）
  onAttack(): void;     // 前冲（出拳）
  onHurt(): void;       // 红色闪烁
  onKO(): void;         // 旋转飞出
  reset(): void;
  dispose(scene): void;
}
```

**运动系统**（弹簧物理）：

| 属性 | 用途 | 衰减速度 |
|---|---|---|
| `telegraphLean` | NPC 蓄力后仰 | dt × 3 |
| `attackLunge` | NPC 出拳前冲 | dt × 7 |
| `hurtFlash` | 受击红色闪烁 | dt × 4 |
| `koProgress` | 被 KO 旋转飞出 | dt × 2 |

#### `characters/FatGuy.ts`

RobotExpressive 缩放 1.6×1.0×1.6 + 米色肚腩球体(0.45 半径)。`displayName = '肥宅勇士'`。肚腩在受击时抖动幅度翻倍。

#### `characters/MilkTea.ts`

全程序化角色。结构如下：

```
MilkTea Group
├── Cup (CylinderGeometry, 奶茶色, 半透明)
├── Lid (SphereGeometry 半球, 白色半透明)
├── Straw (CylinderGeometry, 粉色)
├── Pearls × 8 (SphereGeometry, 深棕, 上下浮动动画)
├── Left Arm + Glove (细圆柱 + 红球)
├── Right Arm + Glove
├── Eyes × 2 (白底 + 黑瞳)
└── Smile (TorusGeometry 半弧)
```

特色动画：弹跳、吸管摇摆、手套上下抖动、珍珠上下浮动。

`displayName = '珍珠奶茶'`

#### `characters/FatSelf.ts`

RobotExpressive 缩放 2.0×1.5×2.0 + 金色发光（emissive: 0x332200）+ 巨大肚腩(0.65 半径)。

`displayName = '三个月后的你'`

### 10.5 游戏事件接线

游戏中注册的 GIE 识别器（14 个，不注册 Turn/Locomotion/Stab/Squat/Wave，这些在格斗中没用到）：

```ts
gie = GIE.create()
  .usePose(pose)
  .withRecognizer(
    new LocomotionRecognizer(),
    new JumpRecognizer(),
    new PunchRecognizer('left'), new PunchRecognizer('right'),
    new UppercutRecognizer('left'), new UppercutRecognizer('right'),
    new HookRecognizer('left'), new HookRecognizer('right'),
    new DodgeRecognizer(), new BlockRecognizer(),
    new KickRecognizer('left'), new KickRecognizer('right'),
    new SlashRecognizer('left'), new SlashRecognizer('right'),
    new StabRecognizer()
  )
  .build();  // ← 不传 .to(engine)
```

---

## 11. 游戏标注法：完整动作与交互表格

以下表格连接**游戏风格**与**实际触发的人体动作**。

### 11.1 拳击运动 — 格斗动作

| 游戏操作 | 身体动作 | GIE 事件 | 伤害 | 识别条件 |
|---|---|---|---|---|
| 左直拳 (Jab) | 左手快速前伸 | `punch_left` | 8 | 手速 > 2.1, 延伸 > 1.0, 正在伸长 |
| 右直拳 (Cross) | 右手快速前伸 | `punch_right` | 8 | 同上（镜像） |
| 左上勾拳 (L Uppercut) | 左手从低处向上猛击 | `uppercut_left` | 16 | 手速 > 2.5, 手高于肩, 速度 > 2.0 |
| 右上勾拳 (R Uppercut) | 同上（镜像） | `uppercut_right` | 16 | 同上 |
| 左摆拳 (L Hook) | 左手水平大弧线扫击 | `hook_left` | 14 | 横向速度 > 2.2, 横向 > 垂直 ×1.5 |
| 右摆拳 (R Hook) | 同上（镜像） | `hook_right` | 14 | 同上 |
| 格挡 | 双手举至面前，保持静止 | `block` | 免伤/减伤 | 双手抬高 + 间距 < 0.6 + 静止 ×5 帧 |
| 侧闪 (Slip) | 头部快速横向移动 | `dodge` (left/right) | 免伤 | 鼻部横向速度 > 1.8 |
| 下潜 (Duck) | 身体快速下蹲 | `dodge` (down) | 免伤 | 头部下降速度 > 1.5 |
| 转身 | 肩膀旋转，一前一后 | `turn_left` / `turn_right` | — | 肩 Z 差 > 0.12, 稳定 4 帧 |

### 11.2 动作游戏 — 武器/腿法

| 游戏操作 | 身体动作 | GIE 事件 | 伤害 | 识别条件 |
|---|---|---|---|---|
| 左挥剑 | 左臂大幅对角线挥砍 | `slash_left` | 18 | 弧线累积 > 1.5, 对角线速度, 延伸 > 1.1 |
| 右挥剑 | 同上（镜像） | `slash_right` | 18 | 同上 |
| 突刺 | 双手一起向前猛推 | `stab` | 15 | 双手 Z 速度 > 1.5 或双手延伸快 + 手距近 |
| 左脚踢 | 左腿快速抬起踢出 | `kick_left` | 12 | 腿速 > 2.5, 对侧脚稳定 |
| 右脚踢 | 同上（镜像） | `kick_right` | 12 | 同上 |

### 11.3 基础动作

| 游戏操作 | 身体动作 | GIE 事件 | 类型 | 识别条件 |
|---|---|---|---|---|
| 跳跃 | 原地向上跳 | `jump` | 瞬时 | COM 垂直速度 > 1.25 + 高于基线 > 0.10 |
| 蹲下 | 身体下蹲 | `squat` | 瞬时 | COM 低于基线 < -0.30 + 速度近零 |
| 挥手 | 举手左右挥动 | `wave` | 瞬时 | 手抬高 + 方向反转 ≥ 2 次 |
| 站立 | 静止 | `idle` | 连续 | 腿部活跃度 + 滞回阈值 |
| 行走 | 原地缓慢踏步 | `walking` | 连续 | 同上（不同区间） |
| 跑步 | 原地快速交替抬腿 | `running` | 连续 | 腿部活跃度 > 2.4 |

### 11.4 动作类型分类

| EventType | 含义 | 示例 name |
|---|---|---|
| `locomotion` | 连续基础状态 | `idle`, `walking`, `running` |
| `jump` | 瞬时跳跃 | `jump` |
| `attack` | 瞬时攻击 | `punch_left`, `hook_right`, `uppercut_left`, `slash_right`, `kick_left`, `stab` |
| `gesture` | 瞬时/半持续姿态 | `wave`, `squat`, `dodge` |
| `skill` | 可保持的技能状态 | `block`, `turn_left`, `turn_right`, `turn_neutral` |

### 11.5 完整事件名称列表

事件总线中所有可订阅的 `event.name`：

```
idle, walking, running, jump,
punch_left, punch_right,
hook_left, hook_right,
uppercut_left, uppercut_right,
slash_left, slash_right,
kick_left, kick_right,
stab, block, dodge,
turn_left, turn_right, turn_neutral,
wave, squat
```

---

## 12. 文件结构全览

```
GIE - claude/
├── package.json                          # v0.5.0, three + @mediapipe/tasks-vision
├── tsconfig.json                         # strict, ES2021, bundler
├── vite.config.ts                        # 多页: main + fat-fighter
├── index.html                            # 演示应用入口
├── .gitignore
├── README.md
│
├── docs/                                 # 设计文档
│   ├── Project-Bible.md                  # 项目圣经（唯一事实来源）
│   ├── Architecture.md                   # 架构速查
│   ├── WhitePaper.md                     # 白皮书精简版
│   ├── Roadmap.md                        # 路线图速查
│   └── Design-and-Structure.md           # ← 本文档
│
├── public/models/                        # 离线资源
│   ├── RobotExpressive.glb               # 3D 角色（含 14 动画 + 3 表情变形）
│   ├── pose_landmarker_lite.task         # MediaPipe 轻量姿态模型
│   └── pose_landmarker_full.task         # MediaPipe 完整姿态模型
│
├── src/
│   ├── core/                             # ── 零外部依赖 ──
│   │   ├── types.ts                      # Human / Motion / GameEvent / Recognizer
│   │   ├── math.ts                       # Vec3 / 信号工具
│   │   ├── runtime/
│   │   │   └── HumanRuntime.ts           # Part 4: 维护 Human
│   │   ├── motion/
│   │   │   └── MotionAnalyzer.ts         # Part 5: 运动学
│   │   ├── event/
│   │   │   └── EventBus.ts              # Part 7: 发布/订阅
│   │   └── interaction/
│   │       ├── Arbiter.ts                # Part 6: 多识别器合并
│   │       ├── util.ts                   # Trigger 边沿触发工具
│   │       ├── LocomotionRecognizer.ts   # 连续: idle/walking/running
│   │       ├── JumpRecognizer.ts         # 瞬时: jump
│   │       ├── PunchRecognizer.ts        # 攻击: punch_left/right
│   │       ├── UppercutRecognizer.ts     # 攻击: uppercut_left/right
│   │       ├── HookRecognizer.ts         # 攻击: hook_left/right
│   │       ├── KickRecognizer.ts         # 攻击: kick_left/right
│   │       ├── SlashRecognizer.ts        # 攻击: slash_left/right
│   │       ├── StabRecognizer.ts         # 攻击: stab
│   │       ├── BlockRecognizer.ts        # 技能: block
│   │       ├── DodgeRecognizer.ts        # 姿态: dodge
│   │       ├── TurnRecognizer.ts         # 技能: turn_left/right/neutral
│   │       ├── SquatRecognizer.ts        # 姿态: squat
│   │       └── WaveRecognizer.ts         # 姿态: wave
│   │
│   ├── adapters/                         # ── 仅此处可 import 外部库 ──
│   │   ├── pose/
│   │   │   └── MediaPipePoseAdapter.ts   # @mediapipe → PoseSample
│   │   └── engine/
│   │       └── ThreeAdapter.ts           # GameEvent → Three.js 动画
│   │
│   ├── sdk/
│   │   └── GIE.ts                        # Builder + 实时循环
│   │
│   ├── main.ts                           # 演示应用启动
│   ├── styles.css                        # 演示应用样式
│   │
│   └── games/fat-fighter/                # ── 内置游戏 ──
│       ├── index.html                    # 游戏页面
│       ├── main.ts                       # 游戏启动 + GIE 接线
│       ├── styles.css                    # 游戏 UI 样式
│       ├── Game.ts                       # 状态机
│       ├── Arena.ts                      # Three.js 擂台场景
│       ├── Combat.ts                     # 战斗规则
│       ├── HUD.ts                        # 界面覆盖层
│       ├── dialogue.ts                   # 搞笑台词
│       ├── fighters/
│       │   ├── PlayerFighter.ts          # 玩家角色
│       │   └── NpcFighter.ts             # NPC 基类
│       └── characters/
│           ├── FatGuy.ts                 # 胖子 NPC
│           ├── MilkTea.ts                # 奶茶 NPC
│           └── FatSelf.ts                # 胖版自己 Boss
│
└── test/
    ├── smoke.ts                          # 核心管线冒烟测试
    └── fatfighter.smoke.ts               # 战斗逻辑测试
```

---

## 13. 测试体系

### 13.1 核心管线冒烟测试 (`test/smoke.ts`)

无摄像头/无 DOM。用合成姿态帧驱动完整的 `HumanRuntime → MotionAnalyzer → Arbiter` 管线，打印所有触发的 GameEvent。

**测试场景**：静止(建立基线) → 跳跃 → 右直拳 → 跑步 → 蹲下 → 左摆拳 → 上勾拳 → 侧闪(鼻部移动) → 双手防守 → 转身 → 踢腿

**断言**：输出中必须包含 `idle, jump, punch_right, running, squat, hook_left, uppercut_right, dodge, block, turn_left, turn_neutral, kick_right`。

```bash
npm run test:smoke
```

### 13.2 格斗战斗逻辑测试 (`test/fatfighter.smoke.ts`)

无摄像头/无 Three.js。用合成 `GameEvent` 对象直接喂 `Combat` 系统，断言四个场景：

1. 玩家出拳 → NPC HP 减少
2. 连续出拳 → NPC HP 归零 + KO 触发
3. NPC 出招无闪避 → 玩家 HP 减少
4. 预警期间闪避 → 玩家 HP 不变（MISS）

```bash
npm run test:fighter
```

---

## 14. 构建与部署

### 14.1 开发

```bash
npm run dev
# 演示应用: http://localhost:5173
# 肥宅格斗: http://localhost:5173/src/games/fat-fighter/index.html
```

### 14.2 生产构建

```bash
npm run build
# 输出: dist/
#   index.html                     # 演示应用
#   src/games/fat-fighter/index.html  # 游戏
#   assets/main-*.css / .js       # 演示应用 bundle
#   assets/fat-fighter-*.css / .js   # 游戏 bundle
#   assets/KickRecognizer-*.js     # 共享 chunk (three + MediaPipe)
```

构建通过 Vite 的 `rollupOptions.input` 配置为多页构建。两个入口共享 `three` 和 `@mediapipe/tasks-vision` 的代码分割。

### 14.3 离线运行

所有模型资源已内置于 `public/models/`：
- `RobotExpressive.glb` (454 KB)
- `pose_landmarker_lite.task` (5.6 MB)
- `pose_landmarker_full.task` (9.2 MB)

MediaPipe WASM 运行时默认从 jsDelivr CDN 加载。如需完全离线，修改 `MediaPipePoseAdapter` 的 `wasmBase` 选项指向本地。

---

## 15. 设计原则与规范

### 15.1 架构铁律

1. **Runtime 永远不知道外部**：不 import MediaPipe、Three、任何引擎或姿态库。只认识 `Human`。
2. **Recognizer 永远不知道外部**：只认识 `Human` + `Motion`。
3. **Adapter 是唯一的外部边界**：`@mediapipe` 只在 `MediaPipePoseAdapter` 内，`three` 只在 `ThreeAdapter` / 游戏内。
4. **Game 只接 GameEvent**：游戏逻辑不依赖任何 pose provider、识别器实现或引擎适配器。

### 15.2 数据标准不变性

`Human` 和 `GameEvent` 是**不可变的数据契约**。变化只发生在两端：

- 换捕获源 → 换一个 `PoseAdapter` 实现
- 换游戏引擎 → 换一个 `EngineAdapter` 实现
- 换识别逻辑 → 换一个 `Recognizer` 实现

### 15.3 尺度不变

`HumanRuntime` 将骨架归一化为**「髋原点 + 躯干长 = 1 单位」**坐标系。所有识别器阈值基于身体比例，与摄像头距离无关。

### 15.4 命名规范

| 层 | 约定 | 示例 |
|---|---|---|
| 接口 | 纯名词 | `Recognizer`, `PoseAdapter` |
| 类 | 名词 | `HumanRuntime`, `MotionAnalyzer` |
| Adapter | `XxxAdapter` | `MediaPipePoseAdapter`, `ThreeAdapter` |
| Recognizer | `XxxRecognizer` | `JumpRecognizer`, `PunchRecognizer` |
| 事件名 | 蛇形命名 | `punch_left`, `hook_right`, `turn_neutral` |

### 15.5 TypeScript 规范

```json
{
  "strict": true,
  "noUnusedLocals": true,
  "noUnusedParameters": true,
  "noImplicitOverride": true,
  "noFallthroughCasesInSwitch": true,
  "target": "ES2021",
  "moduleResolution": "bundler"
}
```

---

## 16. 未来演进

### 16.1 版本路线

| 版本 | 范围 | 关键交付 |
|---|---|---|
| v0.5（当前） | Web 生态 | Three.js 引擎适配器 + 肥宅格斗游戏 + 13 个 Rule 识别器 |
| v0.6（计划） | AI 识别 | AIRecognizer（ST-GCN 起步）+ 模型管理 + 数据录制 |
| v1.0（计划） | 多引擎 GA | Unity/UE/Godot 全适配 + 开源发布 |

### 16.2 技术方向

- **AI Recognizer**：ST-GCN/Transformer 替代/补充 Rule，处理长时序复杂动作
- **Recorder**：录制 Human 时序样本，用于模型训练
- **多人**：Runtime 维护 2-4 个 Human，支持本地双人/远程对战
- **WebXR/VR**：利用 Three.js 的 WebXR 支持，自然身体成为 VR 默认输入
- **更多 Pose 源**：MoveNet Adapter、OpenPose Adapter、VR 手柄适配器

### 16.3 游戏扩展

- **肥宅格斗 2.0**：更多对手（冰淇淋、炸鸡、沙发），联网对战，音效系统
- **其他游戏模板**：节奏拳击、健身挑战、剑术模式

---

> 本文档是 GIE 项目的完整设计与结构说明，与 `Project-Bible.md`（愿景/定位/原则）互为补充。
>
> 最后更新：2025-07-10
