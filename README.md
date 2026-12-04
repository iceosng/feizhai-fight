# GIE — Game Interaction Engine

> **「让人体交互成为游戏中的一等输入设备。」** · *Making Human Interaction a First-Class Input for Games.*

一个可运行的人体交互引擎实现：**摄像头 → 姿态识别 → 标准人体模型 → 运动学 → 动作识别 → 游戏事件 → 3D 角色**。
站到摄像头前，用身体驱动一个 3D 角色完成 **跳跃 / 拳击 / 跑步 / 行走 / 挥手 / 蹲下**。

角色模型即 three.js 官方示例 [`webgl_animation_skinning_morph`](https://threejs.org/examples/#webgl_animation_skinning_morph) 使用的 **RobotExpressive.glb**。

---

## 快速开始

需要 Node.js 20.19+（20.x）或 22.12+。使用 Node.js 22 LTS 可以直接运行下面的命令。

```bash
npm install
npm run dev
```

打开 http://localhost:5173 → 点击「▶ 启动摄像头」→ 允许摄像头权限 → 站进画面开始动作。

> 摄像头需要安全上下文：`localhost`（dev）或 HTTPS 均可。首帧姿态模型加载后即开始识别。

其它脚本：

| 命令 | 作用 |
|---|---|
| `npm run build` | 类型检查 + 生产构建（`dist/`） |
| `npm run preview` | 预览生产构建 |
| `npm run typecheck` | 仅 `tsc --noEmit` |
| `npm run test:smoke` | 无摄像头的**核心管线冒烟测试**：用合成姿态驱动 runtime→motion→recognizer，打印触发的事件 |
| `npm run test:fighter` | 无摄像头的**格斗游戏战斗逻辑测试**：合成 GameEvent 驱动 Combat，断言伤害/KO/闪避 |

---

## 🥊 内置游戏：肥宅格斗（Fat Otaku Fighter）

一个用 GIE 搭建的搞笑体感格斗游戏，展示「Game 只接 GameEvent」的解耦设计。

- **入口**：主 demo 首页点「🥊 肥宅格斗」按钮，或直接访问 `/src/games/fat-fighter/index.html`。
- **玩法**：三关闯关 —— **肥宅勇士 → 珍珠奶茶 → 三个月后的你**。对手出拳前显示预警倒计时，闪避或格挡成功后可以趁收招打出一次加伤反击。
- **触屏**：在底部操作区轻点打脸、上划用上勾拳击飞、下划打肚皮、横划闪避、长按格挡。桌面也可以使用空格、方向键和 Shift。
- **摄像头**：选择「双手前摄」进入实战，或选择「手势练习」跟着肥仔的示范学 14 个动作。左右手分别捏放出拳，双手捏住格挡。走路时一手捏住，另一手张开并向左或右移动后稳住，回中或松手即可停下。全身体感还支持踢腿。持续失去追踪时战斗暂停，识别恢复后继续。摄像头模式需要 HTTPS 或本机 localhost。
- **架构**：三种输入共用 `Game` 和 `Combat`，原创 3D 公仔角色和擂台由 Three.js 渲染。全身体感模式通过 GIE 的事件总线接入。

```
src/games/fat-fighter/
├── main.ts / Game.ts / Combat.ts / Arena.ts / HUD.ts / dialogue.ts
├── fighters/  PlayerFighter.ts · NpcFighter.ts
└── characters/ FatGuy.ts · MilkTea.ts · FatSelf.ts
```

---

## 动作说明

### 基础动作

| 动作 | 触发方式 | Game Event | RobotExpressive 动画 |
|---|---|---|---|
| 跳跃 | 原地向上跳（重心快速上升） | `jump` | `Jump` + 惊讶表情 |
| 跑步 | 原地快速交替抬腿 | `locomotion` (`running`) | `Running`（基础状态） |
| 行走 | 原地缓慢踏步 | `locomotion` (`walking`) | `Walking`（基础状态） |
| 站立 | 静止 | `locomotion` (`idle`) | `Idle`（基础状态） |
| 挥手 | 举手过肩并左右挥动 | `gesture` (`wave`) | `Wave` |
| 蹲下 | 身体明显下蹲 | `gesture` (`squat`) | `Sitting` + 难过表情 |

### 拳击动作

| 动作 | 触发方式 | Game Event | 动画效果 |
|---|---|---|---|
| 直拳 Jab/Cross | 手快速向前出拳 | `attack` (`punch_left`/`punch_right`) | `Punch` + 愤怒 |
| 上勾拳 Uppercut | 手从低处向上猛击（腰→头） | `attack` (`uppercut_left`/`uppercut_right`) | `Punch` + 角色上浮 |
| 摆拳 Hook | 手横向大弧线水平扫击 | `attack` (`hook_left`/`hook_right`) | `Punch` + 躯干旋转 |
| 格挡 Block | 双手举至面前保持防御姿态 | `skill` (`block`) | `ThumbsUp` + 惊讶 |
| 闪避 Dodge | 头部快速侧移或下潜 | `gesture` (`dodge`) | 角色侧移/下潜 |
| 转身 Turn | 肩膀一前一后旋转身体 | `skill` (`turn_left`/`turn_right`) | 角色Y轴旋转 |

### 动作游戏（武器/腿法）

| 动作 | 触发方式 | Game Event | 动画效果 |
|---|---|---|---|
| 挥剑 Slash | 手臂大幅对角线挥砍 | `attack` (`slash_left`/`slash_right`) | `Dance` + 旋转脉冲 |
| 突刺 Stab | 双手一起向前猛推 | `attack` (`stab`) | `Punch` + 惊讶 |
| 踢腿 Kick | 单腿快速抬起踢出 | `attack` (`kick_left`/`kick_right`) | `Punch` + 愤怒 |

### 动画动力学

RobotExpressive.glb 的 clip 数量有限，GIE 通过在 clip 播放之上叠加**模型变换**来呈现不同格斗动作的差异：

- **摆拳 Hook** → 播放 `Punch` + 躯干旋转脉冲（转向出拳方向）
- **上勾拳 Uppercut** → 播放 `Punch` + 角色轻微上浮
- **闪避 Dodge** → 无 clip 切换，直接平移角色位置（侧闪/下潜）
- **转身 Turn** → 持续旋转模型 Y 轴，恢复中立时自动回正
- **挥剑 Slash** → 播放 `Dance`（大幅挥舞动作）+ 旋转脉冲
- 所有位移/旋转脉冲自动弹簧回正（spring-back to neutral）

跳跃 / 拳击类 / 武器类 / 挥手 / 蹲下是**一次性动作**（叠加播放后回到基础状态）；站立 / 行走 / 跑步是**连续基础状态**；转身/格挡是**状态型动作**（持续到条件解除）。

---

## 架构（对应 Project-Bible）

```
Camera → MediaPipe Pose Adapter → Human Runtime → Motion Analyzer
       → Recognizers → Arbiter → Game Event → EventBus → Three Adapter → 角色
```

**铁律**：核心层（runtime / motion / interaction / event）只认识 `Human` 与 `GameEvent`，**永不** import `three` 或 `@mediapipe`。外部库只允许出现在 `src/adapters/*`。

```
src/
├── core/                         # 纯标准层，零外部依赖
│   ├── types.ts                  # Human / Motion / GameEvent / Recognizer 契约
│   ├── math.ts                   # 向量与信号工具
│   ├── runtime/HumanRuntime.ts   # Part 4：维护 Human（body-normalized 骨架 + 速度 + 状态）
│   ├── motion/MotionAnalyzer.ts  # Part 5：重心/速度/手部/腿部活跃度/平衡
│   ├── interaction/              # Part 6：Jump·Punch(L/R)·Locomotion·Wave·Squat + Arbiter
│   └── event/EventBus.ts         # Part 7：按 name/type/'*' 订阅
├── adapters/
│   ├── pose/MediaPipePoseAdapter.ts   # 唯一 import @mediapipe/tasks-vision（33 点 → Human）
│   └── engine/ThreeAdapter.ts         # 唯一 import three（GameEvent → RobotExpressive 动画）
├── sdk/GIE.ts                    # Part 9：链式 Builder + 实时循环
└── main.ts                       # 摄像头 / 骨架叠加 / HUD 接线
```

### 设计要点

- **尺度不变**：`HumanRuntime` 把骨架转换到「以髋部为原点、以躯干长为单位」的坐标系，所以识别阈值与「离摄像头远近」无关。
- **重心垂直运动可见**：`centerOfMass` 保留全局平移并以躯干为单位，`MotionAnalyzer` 维护站立基线，从而稳定检测跳跃/蹲下。
- **可插拔**：换姿态模型 = 换 `PoseAdapter`；换游戏引擎 = 换 `EngineAdapter`；换识别逻辑 = 加一个 `Recognizer`。核心不动。

### 5 行接入（SDK）

```ts
const gie = GIE.create()
  .usePose(new MediaPipePoseAdapter())
  .withRecognizer(new JumpRecognizer(), new PunchRecognizer('right'), new LocomotionRecognizer())
  .to(threeAdapter)
  .build();

gie.on('jump', () => console.log('jump!'));
await gie.start(videoElement);
```

---

## 资源与离线

- `public/models/RobotExpressive.glb` — 角色模型（已随仓库下载）。
- `public/models/pose_landmarker_lite.task` / `_full.task` — MediaPipe 姿态模型（已下载，`lite` 为默认）。
- MediaPipe 的 **WASM 运行时**随构建从本站加载。需要接入自定义运行时目录时，可设置 `MediaPipePoseAdapter` 的 `wasmBase`。

若识别不够灵敏或想要更高精度，可在 `main.ts` 中将 `modelPath` 换成 `/models/pose_landmarker_full.task`。

---

## 已验证

- `npm run typecheck` ✅（TypeScript strict）
- `npm run build` ✅（Vite 生产构建）
- `npm run test:smoke` ✅（合成姿态触发 17 个事件：`idle → jump → punch_right → running → squat → hook_left → uppercut_right → dodge → block → turn_left → turn_neutral → kick_right` 等）
- GLB 动画/表情名与适配器映射一致：`Idle/Walking/Running/Jump/Punch/Wave/Sitting/Dance/ThumbsUp` + `Angry/Surprised/Sad` ✅

完整设计见 [`docs/Project-Bible.md`](./docs/Project-Bible.md)。
