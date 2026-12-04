# Game Interaction Engine (GIE)

> **Project Bible**

| | |
|---|---|
| **Version** | 1.0 |
| **Author** | icesong |
| **Co-authored** | WorkBuddy（产品需求全流程协同助手） |
| **Status** | Architecture Review |
| **Last Updated** | 2025-07-08 |

> **「让人体交互成为游戏中的一等输入设备。」**
> *Making Human Interaction a First-Class Input for Games.*

---

## 如何使用这本圣经

这是 GIE 项目的**唯一事实来源（Single Source of Truth）**。无论你是接入 Claude、DeepSeek、Gemini、GPT，还是一位未来加入的团队成员，只需要读完这一份 Markdown，就能完整理解整个项目：

- **想理解"为什么做"** → 读 Part 1 / Part 2
- **想理解"系统怎么搭"** → 读 Part 3 / Part 4 ~ Part 8
- **想写代码 / 接 SDK** → 读 Part 9 / Part 15
- **想训练模型 / 做数据** → 读 Part 10 / Part 11
- **想看路线 / 开源 / 未来** → 读 Part 13 / Part 14 / Part 16
- **想查术语 / 出处** → 读 Appendix

这本圣经是**活文档**。任何架构决策变更，先改这里，再改代码。版本号遵循 `vMAJOR.MINOR`（文档主版本与项目 roadmap 主版本对齐）。

---

# Part 1 Vision（愿景）

## 01 为什么做 GIE

人类最自然的交互方式，是**用身体**。我们走路、跳、挥拳、招手、蹲下——这些动作是直觉，不需要学习。

但今天几乎所有游戏只接受三种输入：**键盘、鼠标、手柄**。即便有体感设备（Kinect、Leap Motion、VR 手柄），开发者依然要为每一个游戏引擎、每一套动作识别模型，重写一遍"把人体动作翻译成游戏事件"的胶水代码。

> 一个用 MediaPipe 做"跳跃检测"的开发者，在 Godot 里写一套，在 Unity 里又写一套，换 MoveNet 模型再写一套。三套逻辑，三套维护，三套 bug。

这就是 GIE 要消灭的重复劳动。

## 02 GIE 解决什么问题

GIE 解决一个核心问题：**把"人体交互"变成一种标准化的、可替换的、跨引擎的输入设备。**

| 维度 | 没有 GIE | 有 GIE |
|---|---|---|
| 动作识别模型 | 每个项目各写一套 | 统一 `Recognizer` 接口，可插拔替换 |
| 游戏引擎对接 | Godot/Unity/UE 各写一遍 | 统一 `Game Event` + `Engine Adapter` |
| 姿态数据源 | 绑死 MediaPipe | 任意 Pose Adapter（MediaPipe/MoveNet/OpenPose/VR…） |
| 维护成本 | 模型换、引擎换，全重写 | 只换 Adapter / Recognizer，核心不动 |

## 03 我们不做什么

为了避免范围蔓延，GIE **明确不做**以下事情：

- **不做姿态估计算法**：我们不自研 BlazePose、OpenPose。我们用、并适配它们（Pose Adapter）。
- **不做游戏引擎**：我们不写渲染器、物理引擎。我们适配 Godot / Unity / UE / Three。
- **不做通用计算机视觉平台**：我们不做人脸、 OCR、分割。我们只关心"人体骨架 + 动作 + 交互"。
- **不做硬件**：我们不造摄像头、不做 IMU 手套。我们对接它们（通过 Adapter）。
- **不绑定某一家 AI 厂商**：Rule、ML、AI 识别器在统一接口下共存，可自由替换。

> 一句话：**GIE 是中间件，是"人体交互的操作系统/驱动层"，不是任何一层的具体实现。**

## 04 GIE 的定位

GIE 位于"人体信号"与"游戏逻辑"之间，是一个**标准转换层**：

```
人体信号源  ──►  [ GIE 标准层 ]  ──►  游戏逻辑
(摄像头/VR/ IMU)        (Human → Motion →
                        Interaction → Event)     (Godot/Unity/UE/Three)
```

它的本质是：**建立一套统一的人体交互数据标准**，让上层永远只面对 `Human` 与 `Game Event`，永远不必知道底层是谁在捕捉、底层是谁在运行。

## 05 核心价值

1. **统一数据标准**：所有捕获源最终都变成同一个 `Human`；所有引擎最终都收到同一个 `Game Event`。
2. **彻底解耦**：捕获源、识别算法、游戏引擎三层互不依赖。
3. **可替换**：换模型 = 换一个 Recognizer；换引擎 = 换一个 Engine Adapter；换硬件 = 换一个 Pose Adapter。
4. **一等公民输入**：人体交互不是"炫技特效"，而是和键盘鼠标平级的**输入设备**。

## 06 为什么叫 Game Interaction Engine

- **Game**：第一目标场景是游戏，所有设计优先服务于"让玩家用身体玩游戏"。
- **Interaction**：我们关心的不是"识别动作"本身，而是"动作如何变成交互"——跳、攻击、抓取、技能、手势。
- **Engine**：核心是一个常驻的、实时的运行时（Runtime），像游戏引擎一样持续驱动。

合起来：**为"游戏中的人体交互"而生的一套引擎。**

## 07 长期愿景

GIE 的标准不止服务于游戏。长期看，同一套 `Human` 标准可以支撑：

- **VR / AR**：自然人手与身体作为输入。
- **康复训练**：动作是否达标，实时反馈。
- **机器人**：把人的动作映射成机器人指令。
- **数字人**：驱动虚拟形象。
- **任何"用身体控制软件"的场景**。

> 游戏是第一站，但 GIE 想成为"人体交互"这件事上的**通用底座**。

---

# Part 2 Product Positioning（产品定位）

## 什么是 GIE

GIE 是一个 **TypeScript 优先**的人体交互引擎，提供：

- 一套**与捕获源无关**的人体运行时标准（`Human Runtime`）
- 一套**与游戏引擎无关**的交互事件标准（`Game Event`）
- 一组可插拔的**适配器**（Pose Adapter / Engine Adapter）
- 一个**TypeScript SDK** 让开发者 5 行代码接入
- 一个**Studio** 用于录制、标注、调试

## 目标用户

| 用户角色 | 诉求 | GIE 给什么 |
|---|---|---|
| 独立游戏开发者 | 想加体感玩法但没 ML 背景 | SDK + Rule Recognizer 开箱即用 |
| 游戏工作室技术中台 | 多项目复用体感能力 | 统一标准 + 可换模型 |
| XR / VR 开发者 | 自然人手身体输入 | Three Adapter + WebXR |
| 康复 / 运动研究者 | 动作标准判定与反馈 | Motion Analyzer + Studio |
| 机器人 / 数字人团队 | 人体→指令映射 | Human 标准 + Engine Adapter |
| 算法研究者 | 训练/评测动作模型 | Recorder + Dataset + AIRecognizer |

## 应用场景

- **体感游戏**：跳、挥拳、蹲、躲闪直接控制角色。
- **健身 / 康复游戏化**：动作是否达标实时反馈。
- **VR 自然交互**：用手势 / 身体姿态触发菜单与技能。
- **教育演示**：用身体操控 3D 课件。
- **机器人遥操作**：人做动作，机器人跟做。

## 引擎支持矩阵

| 引擎 / 平台 | 支持计划 | 适配器 |
|---|---|---|
| Godot | v0.1 起（第一优先） | `godot` adapter |
| Three.js | v0.5 起（Web 优先） | `three` adapter |
| Unity | v1.0 | `unity` adapter |
| Unreal | v1.0 | `unreal` adapter |
| 裸 Web / WebXR | v0.5 起 | `three` + WebXR |

## 为什么游戏是第一目标

1. **需求最刚性**：游戏天然追求"沉浸"，身体交互是最高级的沉浸。
2. **反馈最快**：做出来立刻能玩，验证周期短。
3. **社区最广**：独立开发者多，开源传播快，最适合早期建立标准。
4. **技术最友好**：游戏引擎有成熟事件系统，对接 `Game Event` 成本最低。

> 先在游戏里把标准跑通、跑顺，再外溢到 VR / 康复 / 机器人。

---

# Part 3 Architecture（总体架构）

## 整体数据流

```
Camera（摄像头 / 深度相机 / VR 手柄）
        │  原始帧
        ▼
Pose Provider（MediaPipe / MoveNet / OpenPose / …）
        │  原始关键点（raw keypoints）
        ▼
Adapter（Pose Adapter）
        │  归一化 → Human
        ▼
Human Runtime  ──维护──►  Human（骨架 + 运动 + 状态）
        │
        ▼
Motion Analyzer  ──计算──►  Motion（速度/加速度/轨迹/重心…）
        │
        ▼
Interaction Recognizer  ──识别──►  Interaction
        │
        ▼
Game Event（Jump / Attack / Grab / Skill / Gesture）
        │
        ▼
Engine Adapter（Godot / Unity / Three / Unreal）
        │
        ▼
Game（游戏逻辑收到"一等输入"）
```

## 各层职责

| 层 | 职责 | 输入 | 输出 | 是否认识外部库 |
|---|---|---|---|---|
| Pose Provider | 估计人体关键点 | 图像帧 | raw keypoints | 是（外部） |
| Adapter | **转换**：外部格式 → 标准格式 | raw keypoints / 引擎调用 | `Human` / `Game Event` | **是（唯一允许）** |
| Human Runtime | 维护 `Human` 实时状态 | `Human` | `Human` | **否** |
| Motion Analyzer | 由 `Human` 计算运动学特征 | `Human` | `Motion` | **否** |
| Interaction Recognizer | 由 `Human`/`Motion` 识别交互 | `Human`,`Motion` | `Interaction` | **否** |
| Game Event | 定义标准交互事件 | `Interaction` | `Game Event` | **否** |
| Engine Adapter | **转换**：标准事件 → 引擎调用 | `Game Event` | 引擎 API 调用 | **是（唯一允许）** |
| Game | 消费交互事件 | `Game Event` | 游戏表现 | 否（只接事件） |

## 输入输出与边界

- **唯一向下的硬边界**：`Human` 是 Runtime 以下的唯一数据契约；`Game Event` 是 Recognizer 以上的唯一数据契约。
- **外部依赖只存在于 Adapter**：MediaPipe、Godot、Three 等库，**只允许**出现在 `packages/adapters/*` 内部。
- **禁止反向依赖**：Runtime 不依赖 Adapter；Recognizer 不依赖 Engine；Game 不直接依赖 Pose Provider。

## 为什么这样设计

> 因为**变化只发生在两端**：捕获技术在变（MediaPipe→新模型），游戏引擎在变（Godot→Unity）。中间只要守住 `Human` 与 `Game Event` 两个标准，整条链路就永远不会乱。

这就是 GIE 最大的创新——不是某个更好的算法，而是**一套统一的人体交互数据标准**。

---

# Part 4 Runtime

## Human Runtime

`Human Runtime` 是 GIE 的心脏。它是一个**常驻、实时、与任何捕获源/引擎解耦**的运行时，唯一职责是：**维护 `Human` 的当前状态**。

```ts
// 核心契约：Runtime 只认识 Human
interface Human {
  id: string;                 // 多人体区分
  skeleton: Skeleton;         // 骨架（关节 + 骨骼）
  body: Body;                 // 身体参数（身高/质量/肢体）
  kinematics: Kinematics;     // 运动学（速度/加速度缓存）
  dynamics: Dynamics;         // 动力学（力矩/冲量估算）
  state: HumanState;          // 当前状态机（STANDING/JUMPING/…）
  statistics: Statistics;     // 累计统计（活跃帧/峰值速度…）
  metadata: Metadata;         // 来源/坐标空间/置信度元信息
}
```

## Human 的子结构

| 子结构 | 内容 |
|---|---|
| `Skeleton` | 关节（`Joint`）集合、骨骼（`Bone`）集合、坐标空间、单位、时间戳、帧号 |
| `Body` | 身高、质量、肢体长度、惯量估算 |
| `Kinematics` | 各关节速度/加速度（由前后帧差分得到） |
| `Dynamics` | 重心、动量、冲量等派生量 |
| `State` | 有限状态机当前态（站立/跳跃/蹲下/移动…） |
| `Statistics` | 运行时累计指标 |
| `Metadata` | 来源适配器、坐标空间、单位、采集置信度 |

```ts
interface Joint {
  name: JointName;      // 'nose' | 'left_wrist' | …
  position: Vec3;       // 归一化坐标（米 or 单位）
  rotation?: Quat;      // 可选骨骼朝向
  confidence: number;   // 0..1，来自 Pose Provider
  velocity?: Vec3;      // 可选，由 Runtime 计算填充
}
```

## 为什么 Runtime 不认识 MediaPipe

如果 `Human Runtime` 里出现 `import mediapipe`，那么：

- 换 MoveNet 要改 Runtime；
- 换 OpenPose 要改 Runtime；
- 没有摄像头、用 VR 手柄时 Runtime 直接不可用。

这违背了"可替换"的核心价值。因此：**Runtime 的输入永远是已经转换好的 `Human`，它从不直接接触任何 Pose Provider。**

## 为什么 Runtime 不认识游戏

Runtime 是"人体状态的真相源"，不是"游戏逻辑的触发器"。一旦 Runtime 知道"跳起来要调用 Godot 的 `player.jump()`"，它就既绑定了引擎，又混淆了职责。游戏逻辑只能从 `Game Event` 之后接入。

## 为什么 Runtime 只维护 Human

`Human` 是**唯一的事实模型**：

- `Motion` 由 `Human` 派生（见 Part 5），不反向写入 Runtime 状态；
- `Interaction` 由 `Human` + `Motion` 识别（见 Part 6），不改变 Runtime；
- 所有下游消费的是 `Human` 的快照，而非某个库的私有结构。

> 守住"Runtime 只维护 `Human`"，GIE 就守住了全部可替换性。

---

# Part 5 Motion

## Motion Analyzer

`Motion Analyzer` 消费 `Human`，产出**运动学特征** `Motion`。它是 Runtime 之上的第一层派生计算。

```ts
interface Motion {
  velocity: Vec3;            // 整体质心速度
  speed: number;             // 速率标量
  acceleration: Vec3;        // 加速度
  direction: Vec3;           // 主运动方向
  trajectory: Vec3[];        // 近期轨迹窗口
  rotation: Quat;            // 躯干朝向变化
  balance: number;           // 平衡指标（质心-支撑面）
  centerOfMass: Vec3;        // 重心位置
}
```

## 关键特征

| 特征 | 含义 | 用途 |
|---|---|---|
| `Velocity` / `Speed` | 质心速度 | 判断"在动/速度阈值" |
| `Acceleration` | 加速度 | 判断"起跳冲量" |
| `Direction` | 运动方向 | 判断"向左/向右/前扑" |
| `Trajectory` | 近期轨迹 | 手势轨迹识别（画圈/划线） |
| `Rotation` | 躯干旋转 | 转身、挥砍方向 |
| `Balance` | 平衡度 | 康复训练达标判定 |
| `Center Of Mass` | 重心 | 跳跃/落地/跌倒检测 |

## 为什么 Motion 不属于 AI

`Motion Analyzer` 是**纯经典运动学计算**：差分、滤波、几何、质心。它：

- 不需要训练；
- 可解释、可调试、确定性强；
- 是 Rule / ML / AI 识别器的**共同上游输入**。

> 把"算速度/重心"这种确定性问题交给数学，把"认出这是挥拳"这种模糊问题交给识别器。各司其职。

---

# Part 6 Interaction

## Interaction Recognizer

`Interaction Recognizer` 把 `Human` + `Motion` 变成**交互意图** `Interaction`，再上升为 `Game Event`。所有识别器遵循**统一接口**。

```ts
interface Recognizer {
  readonly name: string;
  init?(config: RecognizerConfig): Promise<void> | void;
  // 唯一输入：Human + Motion；唯一输出：识别结果
  recognize(human: Human, motion: Motion): RecognitionResult | null;
  dispose?(): void;
}

type RecognitionResult = {
  type: InteractionType;   // jump | attack | grab | skill | gesture
  name: string;
  confidence: number;
  payload?: Record<string, unknown>;
};
```

## 识别器家族

| 识别器 | 原理 | 何时用 |
|---|---|---|
| `RuleRecognizer` | 基于阈值/几何规则（如速度>阈值且离地=跳） | 默认、零依赖、可解释 |
| `MLRecognizer` | 轻量传统模型（HMM / Random Forest / SVM） | 中等复杂度动作 |
| `AIRecognizer` | 深度学习模型（ST-GCN / Transformer） | 复杂时序动作 |
| `CustomRecognizer` | 用户自定义 | 特殊玩法 |

## 为什么采用统一接口

因为对上游（Runtime/Motion）和下游（Event/Game）来说，**"谁识别的"不重要，识别结果长什么样才重要**。统一 `recognize(human, motion)` 接口意味着：

- 换模型只需换一个实现类；
- 多个识别器可**并行运行**、按置信度仲裁；
- 测试时可用 Rule 替代 AI，无需模型即可跑通全链路。

## 为什么 Rule 与 AI 可以共存

它们不是替代关系，是**分层关系**：

- Rule 处理确定、低延迟、可解释的动作（跳、蹲、招手）；
- AI 处理模糊、长时序、需泛化的动作（连招、舞蹈、复杂手势）；
- 二者输出同构的 `RecognitionResult`，由仲裁器（Arbiter）合并。

> 默认开箱即用 Rule；需要精度时叠加 AI。开发者永远不用改游戏代码。

---

# Part 7 Event

## Game Event

`Game Event` 是 GIE 对外暴露的**唯一交互契约**。游戏引擎只认它，不认 `Human`、不认 `Motion`、不认任何识别器。

```ts
type EventType = 'jump' | 'attack' | 'grab' | 'skill' | 'gesture';

interface GameEvent {
  type: EventType;
  name: string;            // 'jump' | 'punch_left' | 'wave' | …
  humanId: string;
  confidence: number;
  payload: Record<string, unknown>;  // 如方向/力度/手势参数
  timestamp: number;
  duration?: number;       // 持续型事件（如抓取中）
}
```

## 事件类型

| 类型 | 含义 | 示例 |
|---|---|---|
| `Jump` | 离地腾空 | 跳跃攻击 |
| `Attack` | 挥击/出拳 | 左拳/右拳/横砍 |
| `Grab` | 抓取（持续） | 抓道具/抓敌人 |
| `Skill` | 组合技/特定招式 | 连招、蓄力技 |
| `Gesture` | 静态/动态手势 | 招手、点赞、画圈 |

## 事件系统 / 生命周期

每个事件有清晰生命周期：`detected → started → active(持续型) → ended → reset`。

- **瞬时事件**（Jump/Attack）：`started` 即触发，`ended` 几乎同时。
- **持续事件**（Grab）：需 `started` / `active` / `ended` 三段。
- 引擎侧应基于生命周期做去抖（debounce）与防重复触发。

## EventBus

GIE 通过 `EventBus` 发布事件，解耦识别器与消费方：

```ts
eventBus.on('jump', (e: GameEvent) => player.jump());
eventBus.emit(event);   // 由 Engine Adapter 内部调用
```

> EventBus 让"识别"与"响应"彻底解耦：游戏代码只 `on('jump')`，不知道背后是 Rule 还是 AI。

---

# Part 8 Adapter

## Pose Adapter

`Pose Adapter` 是**唯一允许导入姿态库**的地方。它把任意 Pose Provider 的 raw keypoints 转换成标准 `Human`。

| 适配器 | 上游 | 输出 |
|---|---|---|
| `MediaPipe Adapter` | BlazePose 33 点 | `Human` |
| `MoveNet Adapter` | MoveNet 17 点 | `Human` |
| `OpenPose Adapter` | OpenPose 25 点 | `Human` |

关键点：**不同模型的关键点编号不同，但转换后在 `Human` 里统一**。游戏与识别器永远面对同一套 `JointName`。

## Engine Adapter

`Engine Adapter` 是**唯一允许导入游戏引擎**的地方。它把 `Game Event` 翻译成引擎 API 调用。

| 适配器 | 下游 | 触发方式 |
|---|---|---|
| `Godot Adapter` | Godot 信号/方法 | `player.jump()` |
| `Unity Adapter` | Unity C# / GameObject | `SendMessage` / 事件 |
| `Three Adapter` | Three.js 场景 | 回调 / 状态变更 |
| `Unreal Adapter` | UE Blueprint / C++ | 事件分发 |

## 为什么 Adapter 是整个项目的关键

> Adapter 是 GIE 的"**防火墙**"与"**翻译官**"。它把"会变的外部世界"全部挡在 `packages/adapters/*` 之内，让核心（`runtime / motion / interaction / event`）成为**纯净、稳定、可测试**的标准层。

没有 Adapter，GIE 会碎成一堆绑死具体库的补丁；有 Adapter，GIE 才是真正的标准。

---

# Part 9 SDK

## TypeScript SDK

GIE 以 **TypeScript** 为第一语言（浏览器/Node/Electron/WebXR 通吃）。SDK 把上面所有层打包成开发者 5 行接入的 API。

```ts
import { GIE } from '@gie/sdk';

const gie = await GIE.create()
  .use(new MediaPipeAdapter())     // 捕获源
  .withRecognizer(new RuleRecognizer())  // 识别器
  .to(new GodotAdapter())          // 引擎
  .build();

gie.on('jump', () => player.jump());
gie.start(camera);
```

## API 设计原则

- **链式 Builder**：用 `.use().with().to().build()` 描述整条链路。
- **事件优先**：`gie.on(type, cb)` 订阅 `Game Event`。
- **async 生命周期**：`create()` / `start()` / `stop()` / `dispose()`。
- **零默认魔法**：不默认绑定任何引擎/模型，全由开发者组装。

## 生命周期

```
create() → use(adapter) → withRecognizer() → to(engine) → build()
   → start(source)  → [实时循环: Human→Motion→Recognizer→Event→Engine]
   → stop() → dispose()
```

## 插件机制

- **Recognizer 插件**：实现 `Recognizer` 接口即可注册。
- **Adapter 插件**：实现 `PoseAdapter` / `EngineAdapter` 接口即可注册。
- **Plugin Manager**（见 Part 11）负责发现、加载、版本校验。

## Builder / Configuration

```ts
interface GIEConfig {
  fps: number;                 // 目标帧率
  coordinateSpace: CoordinateSpace;
  smoothing: 'none' | 'kalman' | 'oneEuro';
  arbiter: 'max' | 'weighted' | CustomArbiter;
  multiHuman: boolean;
}
```

---

# Part 10 AI

## AI 在 GIE 的位置

> **AI 不是 Runtime，AI 是 Recognizer 的一种实现。**

AI 模型（ST-GCN / Transformer / MMAction2）只在 `packages/ai` 与 `AIRecognizer` 内部存在，对 Runtime、Motion、Event、Engine **完全不可见**。

## 为什么 AI 不是 Runtime

如果 AI 模型进 Runtime：

- Runtime 变成"又要维护人体状态、又要跑推理"，职责爆炸；
- 模型版本与 Runtime 版本强耦合，无法独立升级；
- 无模型环境（纯 Rule）下 Runtime 不可用。

因此 AI 永远是"识别器候选之一"，而非核心。

## 训练流程

```
Recorder 录制 Human 序列
   → Dataset 标注（Studio Dataset Editor）
   → 训练 AIRecognizer（ST-GCN / Transformer）
   → 模型管理（版本/导出/加载）
   → 运行时由 AIRecognizer 加载
```

## Recorder / Dataset / Recognizer

| 组件 | 作用 |
|---|---|
| `Recorder` | 录制 `Human` 时序样本（带标签/无标签） |
| `Dataset` | 样本集合 + 标注格式（统一 schema） |
| `Recognizer` | 加载模型，实现 `recognize(human, motion)` |

## 模型管理

- 模型以**版本化资源**形式管理（与代码分离）。
- 支持热加载 / 卸载，不影响 Runtime 运行。
- 多模型可并行，由 Arbiter 仲裁（见 Part 6）。

## 未来支持

| 方向 | 说明 |
|---|---|
| **Transformer** | 时序动作识别（如 ActionFormer 思路） |
| **ST-GCN** | 骨架图卷积，时空联合建模 |
| **MMAction2** | 基于 OpenMMLab 的训练/评测管线对接 |

---

# Part 11 Studio

Studio 是 GIE 的**桌面/Web 工具集**，服务于录制、标注、调试。

| 工具 | 作用 |
|---|---|
| `Recorder` | 录制人体动作样本 |
| `Dataset Editor` | 标注/切分/管理数据集 |
| `Runtime Debugger` | 实时查看 Runtime 内部状态 |
| `Skeleton Viewer` | 可视化骨架 |
| `Motion Viewer` | 可视化速度/轨迹/重心 |
| `Timeline` | 时间轴回放动作序列 |
| `Human Inspector` | 检视单个 `Human` 全字段 |
| `Plugin Manager` | 管理 Recognizer / Adapter 插件 |

> Studio 本质是 GIE 标准层的**可视化外壳**，不引入任何新数据契约。

---

# Part 12 Three.js

## 为什么支持 Three

Three.js 是 Web 3D 事实标准，覆盖浏览器/Electron/WebXR。**先支持 Three，等于先支持整个 Web 生态**，对开源传播与 Demo 展示最关键。

## Three Adapter

`Three Adapter` 是 Engine Adapter 的一种：把 `Game Event` 映射到 Three.js 场景对象的方法/状态。同时，Studio 的 `Skeleton Viewer` / `Motion Viewer` / `Runtime Debug` 也基于 Three 渲染。

## VR / WebXR

Three + WebXR 让 GIE 原生支持 VR 自然交互：用手势/身体姿态触发 VR 场景事件，无需手柄。

## 为什么 Three 不属于 Runtime

Three 是**渲染/展示层**，和"人体状态真相源"无关：

- Runtime 不依赖 Three 也能跑（如 Node 服务端推理）；
- Three 只消费 `Human` 快照做可视化，不反向写入状态；
- 换 Babylon.js（见 Appendix）只需新增一个 Adapter，Runtime 不动。

---

# Part 13 Roadmap

| 版本 | 范围 | 关键交付 |
|---|---|---|
| **v0.1** | 最小闭环 | Godot + MediaPipe；Jump / Punch / Wave 三个 Rule 识别器；基础 SDK |
| **v0.2** | 数据闭环 | Recorder + Dataset；Studio 录制/标注 MVP |
| **v0.3** | AI 识别 | AIRecognizer（ST-GCN 起步）；模型管理；Arbiter |
| **v0.5** | Web 生态 | Three Studio；Three Adapter；WebXR；Motion Viewer |
| **v1.0** | 多引擎 GA | Unity + UE + Godot + Three 全适配；Plugin Marketplace；开源发布 |

> 每个版本都**只横向扩展 Adapter / Recognizer**，核心 `Human` 与 `Game Event` 标准保持稳定不变。

> **实现状态（2025-07-08）**：v0.1 核心已落地——`HumanRuntime` / `MotionAnalyzer` / `Recognizer`(Jump·Punch·Wave) / `EventBus` / `SDK` 及 `MediaPipeAdapter`、`GodotAdapter`(WebSocket) 均已实现，并通过类型检查、全链路 Demo 与架构铁律检查（`dependency-cruiser`）。新增 `examples/browser`：Webcam → MediaPipe 真实摄像头 Demo（Vite 构建通过）。

---

# Part 14 Open Source

## 什么时候开源

- **v1.0 GA 时**正式开源核心（`runtime / motion / interaction / event / sdk` 及主流 Adapter）。
- 早期（v0.1~v0.3）可采用"先内部 + 受邀预览"模式积累案例。

## 哪些开源 / 哪些商业版

| 部分 | 形态 |
|---|---|
| 核心标准层（runtime/motion/interaction/event） | **开源**（MIT/Apache-2.0） |
| 主流 Adapter（MediaPipe/MoveNet/OpenPose/Godot/Unity/UE/Three） | **开源** |
| Studio | **开源** |
| 高级 AI 模型 / 预训练权重 / 企业插件 | **商业版 / Marketplace 付费** |
| 云端训练 / 托管标注服务 | **商业 SaaS** |

## Plugin Marketplace

- 社区可发布 Recognizer / Adapter 插件；
- 统一接口保证即插即用；
- 商业插件走 Marketplace 分成。

## License

- 代码：**MIT** 或 **Apache-2.0**（待定，v1.0 前确认）。
- 文档（含本圣经）：**CC BY 4.0**。
- 商业版组件：独立商业授权。

---

# Part 15 Coding Standard

## 语言与目录规范

- **语言**：TypeScript（strict 模式）。
- **包结构**（monorepo，`packages/*`）：

```
packages/
├── runtime/        # Part 4：只依赖 Human
├── motion/         # Part 5：只依赖 Human
├── interaction/    # Part 6：只依赖 Human + Motion
├── event/          # Part 7：Game Event 定义
├── sdk/            # Part 9：开发者入口
├── adapters/
│   ├── mediapipe/  ├── movenet/  ├── openpose/   # Pose Adapter（唯一识姿态库）
│   ├── godot/      ├── unity/    ├── unreal/     ├── three/  # Engine Adapter（唯一识引擎）
├── recorder/       # Part 10/11
└── ai/             # Part 10：AIRecognizer
```

## 命名规范

| 层 | 约定 | 示例 |
|---|---|---|
| Interface | `I` 前缀或纯名词 | `Recognizer`, `PoseAdapter` |
| Component | 名词 | `SkeletonViewer` |
| System | `XxxSystem` | `RuntimeSystem` |
| Service | `XxxService` | `EventBusService` |
| Event | 过去式/名词 | `JumpDetected`, `GameEvent` |
| Adapter | `XxxAdapter` | `MediaPipeAdapter` |

## 铁律编码约束（架构护栏）

> 用工具（如 `dependency-cruiser` / ESLint 规则）强制：
> - `runtime` 包**禁止** import `adapters/*`、`ai/*`、任何引擎/姿态库。
> - `interaction` 包**禁止** import 引擎/姿态库。
> - 引擎/姿态库**只允许**出现在 `adapters/*` 内。
> - CI 在 PR 中自动检查依赖方向，违反即红。

## 测试规范

- **单元测试**：每个 Recognizer / Analyzer 纯函数，用合成 `Human` 数据测试。
- **契约测试**：任意 Adapter 输出必须满足 `Human` / `Game Event` schema。
- **集成测试**：用录制样本回放，断言事件触发正确。
- **无模型测试**：默认用 Rule 跑通全链路，AI 模型为可选。

## Commit / Release

- **Commit**：Conventional Commits（`feat:`, `fix:`, `docs:`, `refactor:`）。
- **Release**：语义化版本；文档（本圣经）随主版本同步更新。
- 任何**架构决策变更**先更新本圣经，再改代码（见文首"如何使用"）。

---

# Part 16 Future

## 方向

| 方向 | 说明 |
|---|---|
| **人体输入系统** | 把手/眼/表情/肌电都纳入 `Human` 标准 |
| **多人（Multi-Human）** | Runtime 维护多 `Human`，支持合作/对抗 |
| **VR / AR** | 自然身体交互成为默认输入 |
| **机器人** | `Human` → 机器人指令映射 |
| **数字人** | `Human` 驱动虚拟形象 |
| **AI** | 更强时序模型、少样本/零样本识别 |
| **云端训练** | 社区数据联合训练、模型市场分发 |

## 未来十年的规划

> GIE 的野心不是"一个动作识别库"，而是成为**人体交互领域的标准层**——就像 OpenGL 之于图形、WebRTC 之于实时通信。

十年后，当新摄像头、新引擎、新 AI 模型出现时，开发者只需写一个 Adapter，其余一切照旧。这就是 GIE 存在的意义。

---

# Appendix

## Glossary（术语表）

| 术语 | 含义 |
|---|---|
| `Human` | GIE 标准人体模型（骨架+运动+状态），Runtime 唯一真相源 |
| `Motion` | 由 `Human` 派生的运动学特征 |
| `Interaction` | 识别出的交互意图 |
| `Game Event` | 对外暴露的标准交互事件 |
| `Pose Provider` | 外部姿态估计（MediaPipe 等） |
| `Pose Adapter` | 把 raw keypoints → `Human` |
| `Engine Adapter` | 把 `Game Event` → 引擎调用 |
| `Recognizer` | 识别交互的统一接口实现 |
| `Arbiter` | 多识别器结果仲裁器 |
| `EventBus` | 事件发布/订阅总线 |

## References（参考）

### 论文 / 方法

- Bazarevsky et al., **BlazePose / MediaPipe Pose**（2020）——33 点全身姿态。
- Cao et al., **OpenPose: Realtime Multi-Person 2D Pose Estimation**（CVPR 2017/2019）——25 点多人姿态。
- Google TF.js **MoveNet**——17 点实时姿态。
- Yan et al., **Spatial Temporal Graph Convolutional Networks (ST-GCN)**（AAAI 2018）——骨架动作识别。
- Girdhar et al., **ActionFormer**（ICCV 2023）——Transformer 时序动作定位。
- OpenMMLab **MMAction2**——动作理解训练/评测工具箱。

### 开源项目 / 标准

| 项目 | 角色 | 在 GIE 中 |
|---|---|---|
| **MediaPipe** | 姿态/手势估计框架 | Pose Adapter 上游 |
| **OpenPose** | 多人 2D 姿态 | Pose Adapter 上游 |
| **MMAction2** | 动作识别训练框架 | AI 训练管线参考 |
| **OpenXR** | XR 跨平台标准 | VR/AR Adapter 参考 |
| **ROS2** | 机器人中间件 | 机器人 Engine Adapter 参考 |
| **Unity** | 游戏引擎 | Engine Adapter 下游 |
| **Godot** | 游戏引擎 | Engine Adapter 下游（第一优先） |
| **Unreal** | 游戏引擎 | Engine Adapter 下游 |
| **Three.js** | Web 3D | Engine Adapter 下游 + Studio 渲染 |
| **Babylon.js** | Web 3D（备选） | 未来新增 Adapter 即可 |

---

> *本圣经是 GIE 的唯一事实来源。任何架构变更，先改此处，再改代码。*
> *Slogan：Making Human Interaction a First-Class Input for Games.*
