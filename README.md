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
| `npm run test:motion` | 动作识别、动画命中和反击的回放测试 |
| `npm run test:campaign` | 21 关规则以及存档校验 |
| `npm run test:browser` | 生产构建的 Chromium 战役端到端测试。先执行 build，设置 CHROME_BIN 指向 Chrome/Chromium |

---

## 🥊 内置游戏：肥宅格斗（Fat Otaku Fighter）

一个用 GIE 搭建的搞笑体感格斗游戏，展示「Game 只接 GameEvent」的解耦设计。

- **单机优先**：单摄像头或键盘/触屏；无需联网登录即可进入战役。好友房间原型保留独立入口，待后续再正式接入。
- **随机反应挑战**：动作教学里可启动12招随机挑战，结束查看各招成绩和混淆动作，针对性再挑战仍覆盖所有基础动作；失去追踪时暂停计时，练习不改变战役进度。
- **识别框架与个人诊断**：半身、全身和双手共用真实视频帧调度与安全相机会话，识别独立；动作对照台支持静止/出拳信号对照，手动导出本机聚合诊断，不自动改变阈值。详见[框架审查](docs/MOTION-ARCHITECTURE-V2.md)和[开源案例与实现说明](docs/REFERENCE-LEARNING.md)。 当前真人验证及已知缺口：[第56轮](docs/REAL-VIDEO-PHASE56.md)。
- **战斗复盘**：首页及结算页查看最近24局的时间轴、动作、敌方预警和血量变化，可导出 JSON。只保存事件，不录制摄像头画面。复盘统计实际攻击、伤害、防守和失败原因，给出单练建议。
- **自适应BOSS**：本地记录已结算战斗中的惯用招式，有限度改变预警防御、闪避方向；连败时延长普通招式的预警，设定不修改血量或招牌技能。
- **离线回归**：`npm run test:solo` 验证策略和日志，`npm run test:campaign-bot` 验证21关可通关与随机压力测试（见 [测试说明](docs/campaign-bot.md)）。模拟结果不代表实体摄像头准确率。
- **入口**：主 demo 首页点「🥊 肥宅格斗」按钮，或直接访问 `/src/games/fat-fighter/index.html`。
- **玩法**：「成为自己」21 关战役。格挡或闪避后抓反击窗口，不同关卡有不同规则。失败重试本关，通关后自动解锁下一关；浏览器会记住进度和结局中选好的造型。每首次通过一关，主角的身形、站姿、发型或衣着都会发生变化；对手各有模型，场地也跟着换。
- **3D 战役地图「习惯之路」**：从首页进地图，用 WASD、方向键或屏幕方向按钮穿过五片街区；按住 Shift 跑，按空格跳，触屏可用「跑」「跳」。真实对手分布在 21 个地点：第一关在自家门外，第二关要经过玄关、拐弯进卧室。在各处靠近对手后按 E 或点「发起挑战」，进入使用原有战斗规则的对战视角。可选触屏、双手或全身体感对战；首次胜利盖章并解锁下一关，非最终关胜利后回到刚才的位置。原来的快捷选关仍在。
- **触屏**：在底部操作区轻点打脸、上划用上勾拳击飞、下划打肚皮、横划闪避、长按格挡。桌面也可以使用空格、方向键和 Shift。
- **摄像头**：选择「双手模式」或「全身模式」进入实战。双手模式独立运行 MediaPipe Hand Landmarker（每手 21 点），用手指形状、手掌位移及深度信息区分捏合、张掌和握拳；全身模式独立运行 Pose Landmarker，用身体骨架判断动作，不识别捏指。左右手分别捏放出拳，双手捏住格挡。走路时一手捏住，另一手张开并向左或右移动后稳住，回中或松手即可停下。全身体感还支持踢腿。持续失去追踪时战斗暂停，识别恢复后继续。摄像头模式需要 HTTPS 或本机 localhost。
- **动作教学**：首页单独进入，不用挑战关卡。触屏 / 键盘 6 招、双手模式 14 招、全身模式 8 招；每招带准备、执行、收回分解示范。可任意点选、重播、跟练，识别结果不计入签到。需要跟练时才开启摄像头。
- **主角骨骼**：胸腹／头、左右肩—肘—腕、左右髋—膝—踝使用 Three.js 骨骼层级；现有低模部件跟随骨骼，拳套与鞋分别锁在腕、踝。全身体感用同一套关节作为动画输出，键盘／触屏等继续使用预设动作。保留战斗事件与结算逻辑。这不是通用 GLB 蒙皮角色，也不改变地图的输入方式。
- **识别与护盾提示**：全身斜挥先确认抬手，再容许短暂的关键点抖动；失去跟踪后不沿用旧动作。闹钟的换手追击明确显示可用的直拳，邮差提示用格挡接包裹破盾。被盾挡时，敌人血条下方会短暂显示 0 伤害；不调整关卡血量和伤害。
- **打斗特效压力测试**：轨迹按直拳、摆拳、上勾、斜挥和踢击区分；受击、护盾和精准招架的反馈独立。正常同屏最多 12 个特效实例，低动态最多 5 个。长帧保留首次命中反馈，切关清空。战斗字幕避开触控区，不随镜头抖动。
- **架构**：三种输入共用 `Game` 和 `Combat`，原创 3D 公仔角色和擂台由 Three.js 渲染。全身体感模式通过 GIE 的事件总线接入。

```
src/games/fat-fighter/
├── main.ts / Game.ts / Combat.ts / Campaign.ts / Arena.ts / HUD.ts
├── fighters/  PlayerFighter.ts · NpcFighter.ts
└── characters/ Obstacle.ts · MilkTea.ts · BoxerModel.ts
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

生产构建后可设 `CHROME_BIN` 再执行 `npm run test:training`，覆盖逐招示范、触屏与键盘、摄像输入回调、权限后的跟练状态以及签到隔离。

`npm run test:motion` 包括 21 点形状、双手身份连续性和动作回放。
如要验证真实 MediaPipe 模型，下载 Google 的 [双手](https://storage.googleapis.com/mediapipe-assets/right_hands.jpg)、[握拳](https://storage.googleapis.com/mediapipe-assets/fist.jpg)、[全身](https://storage.googleapis.com/mediapipe-assets/pose.jpg) 静态测试图，保持文件名，然后设定 `HAND_FIXTURES` 和 `CHROME_BIN` 运行 `npm run test:hand-camera`。这项测试把图片当摄像头画面传给真实模型；不是对真人运动的识别率测评。

构建后执行 `npm run test:world`（设置 `CHROME_BIN`）：浏览器验证走、跑、跳与落地，跑跳仍受墙体碰撞限制，进入卧室并走通 21 个遭遇点和支路、锁关、过关／失败返回地图及手机方向键。设置 `WALK_ROUTE_REPEATS=10` 可重复遍历 10 轮。

完整设计见 [`docs/Project-Bible.md`](./docs/Project-Bible.md)。

「成为自己」关卡对话收录在 `src/games/fat-fighter/StageTalk.ts`：开场、进攻、被反击、命中玩家、成功、失败和重试独立轮换。预警方向和机制提示不从台词库读取。

### 普通话角色配音

战役使用预生成的 `public/voices/*.mp3`，没有运行时语音服务，右上角配音按钮可开关。独立试玩包附有音频；如只应用源码补丁，再将试玩包里的 `game/voices/` 复制到源码的 `public/voices/`。如需调整台词后重渲染，使用 `scripts/render-campaign-voices.py`。音频由 [Sherpa-ONNX AISHELL-3 多说话人模型](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/vits.html) 本地合成，使用多个基础音色及角色音高、语速和音效。训练语料来源：[OpenSLR AISHELL-3](https://www.openslr.org/93/)。
生产构建后可设 `CHROME_BIN` 再执行 `npm run test:voice`，验证本地音频解码、21 关开场、失败/重试/双角色胜利对话和静音。

漫画配音使用同一套普通话多说话人模型，在词组停顿处加入不同节奏和音高的演出变化，以及少量原创电子拟音。长胜利对白可以跳过；即便跳过，本关进度也已保存。

21 天是战役主题，不是时间锁。前 12 关保留，新八关接在楼梯间之后；第 21 关仍在落日天台。上一版的进度会接续到相同的未通关关卡；已打通旧版的玩家从第 13 关继续，原选造型会保留到新结局。失败只重试当前关，不会清空已过的天数。

签到地图记录首胜：赢本关自动盖章并开放下一关。失败不盖章，重打旧关不重复计数；不受本机日期限制。记录保存在本机浏览器。

### GitHub Pages 试玩

在本仓库的 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。然后到 **Actions → Deploy Fat Fighter to GitHub Pages → Run workflow**，选 `main` 运行首次部署。之后推送到 `main` 会自动更新。工作流成功后可在 `https://iceosng.github.io/feizhai-fight/` 直接进入游戏；摄像头首次需在浏览器里授权。页面不需要 Node.js 或注册账号。试玩地址和 localhost 的签到分开，需要迁移时，请先导出签到备份，再到新地址恢复。
