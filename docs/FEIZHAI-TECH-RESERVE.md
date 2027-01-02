# 《肥宅格斗》技术储备库与未来升级路线

> 项目：[iceosng/feizhai-fight](https://github.com/iceosng/feizhai-fight)  
> 初版：2026-12-29 ｜ 范围：游戏、人体交互引擎 GIE、动作捕捉/识别/重定向、动画资产、测试与发布。  
> 当前原则：**单机优先、单摄像头优先、轻量实时识别；离线高精度动作生成独立于实时游戏。**  
> 本文是可持续维护的技术目录，不代表所有候选技术都已经集成。每次升级先验证收益，再改默认路径；不以模拟通过率代替真人准确率。

## 1. 技术选型与状态

| 标记 | 含义 |
|---|---|
| 已用 | 当前项目已有实现或已完成相关实验验证 |
| 实验 | 现有开发分支或实验原型，有结果但未达正式发布标准 |
| P0 | 当前必须解决，直接影响操控或稳定性 |
| P1 | 下一阶段优化，优先做小规模对照试验 |
| P2 | 可选增强或未来高级模式，不阻塞单机版 |
| 谨慎 | 有硬件、延迟、许可或数据可用性限制 |

### 确定的设计约束

- 半身模式（坐姿）：独立识别脸、肩、肘、手腕/手指；可自动走位。不能因腿脚出画而阻止上半身拳击。
- 全身模式（站姿）：独立识别全身关节，跟踪髋、膝、踝、脚，处理移动、踢腿、抬膝、跳跃等。
- 两种识别策略只在输入侧各自维护状态，**共同映射到同一套角色动作、命中、伤害和战斗事件**，避免重复维护两套游戏。
- 21天关卡、单机存档、自适应BOSS、训练系统先做好。好友对战、双摄像头、更多高精度模型后置。
- 单目推算出的三维关键点属于估计值，不等同于真实深度传感器；不足时宁可提示重新入镜，不凭空补发攻击。

## 2. 推荐总体架构

```mermaid
flowchart TD
  A[普通 RGB 摄像头 / 已授权测试录像] --> B[采集帧、时间戳、置信度、人物连续性]
  B --> C[MediaPipe Pose / Hands]
  C --> D[人体关节与骨骼 Runtime]
  D --> E1[半身动作分析器]
  D --> E2[全身动作分析器]
  E1 --> F[统一意图与事件]
  E2 --> F
  F --> G[战斗状态机、距离命中、伤害与防御]
  G --> H[Three.js 角色动画、特效、音效]
  D --> I[独立视觉层: 滤波、重定向、IK]
  I --> H
  B --> J[动作实验台、真人回放、测试日志]
  K[离线高精度动捕 / Blender / Tripo] --> L[动作与模型资产库 GLB]
  L --> H
```

**关键区分**：判招层读取真实时序、可靠的原始或轻量分析数据；视觉层可以使用更强的平滑、骨骼约束和动画融合。不能为了画面顺滑而拖慢快速拳的判定，也不能把修补出来的视觉骨骼当作真人真的做了动作。

## 3. 摄像头与姿态估计技术库

| 技术 / 项目 | 当前角色 / 未来用途 | 决策 |
|---|---|---|
| [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) / BlazePose | 实际实时姿态基线，人体33个关键点、2D/模型估计世界点，可选 Lite / Full 等模型 | **已用，P0**。保留 Lite 默认，Full 另做同素材对照 |
| [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) | 每手21点，手指关节、手掌朝向、握拳与姿势细节 | **已用/持续优化**。半身可加强手部，多模型耗时需对照；不要默认同时高频运行全部模型 |
| [MMPose / RTMPose](https://github.com/open-mmlab/mmpose) | 更换姿态估计候选，复杂遮挡和多人场景对照 | P2，实际验证浏览器/设备部署与许可 |
| [Sports2D](https://github.com/davidpagnon/Sports2D) | 双人同框、人关节角度、运动轨迹分析/回放诊断 | 已用于多主体场景素材参考，单机模态勿盲目迁移 |
| [OpenPose](https://github.com/CMU-Perceptual-Computing-Lab/openpose) | 多人姿态参考，适合离线对照而非默认实时替换 | 谨慎，核实商业许可和GPU |
| [FreeMoCap](https://github.com/freemocap/freemocap) | 多摄像头标定、同步、三角重建和科研动捕流程 | P2，参考数据流程；无需玩家购买多摄像头 |
| [Monocular Pose Retargeting](https://github.com/ZuhairGhias/monocular-pose-retargeting) | 单摄像头关键点、关节方向和虚拟角色骨骼转换 | P1，参考计算和坐标系 |
| YOLO 人体检测、SAM 系列分割 | 候选人体定位、遮挡/背景分离、主体选取 | P2，重模型与许可按实际版本评估，不盲目加入 |
| 单摄像头姿态隐式深度 vs 多摄像头三角测量 | 多镜头能减少部分遮挡、改善空间深度，但必须同步、标定与同主体匹配 | 单摄像头继续；双镜头仅未来可选高级模式 |

### 3.1 低延迟与可靠采集

| 技术 | 项目应用与后续改进 |
|---|---|
| `requestVideoFrameCallback`、真实采集时间戳 | 每个实际视频帧最多一次推理；不把重复 RAF 当新动作帧 |
| 最新帧优先、有限缓冲、超时丢弃 | 慢设备优先处理最新的帧，不积累长队列；未来可探索 Web Worker / OffscreenCanvas 分离推理与渲染，须实测传输成本 |
| 单调时间与状态中断 | 后台隐藏、设备停止、冻结超过限时、帧倒序、换摄像头、模式变化时清除危险的旧动作/连击状态。恢复后重新建立基线 |
| 人体主体连续性（PoseContinuity） | 依据肩/脸/髋的几何、尺度、位置、朝向突变，识别不连续样本并暂停。不是身份识别，不能宣称可靠多人重识别 |
| 手腕/手肘分侧置信度及遮挡恢复 | 每只手独立跟踪，低置信度丢弃旧历史，确认回姿后再解锁。避免旧轨迹补拳 |
| 半身竖屏无骨架回退 | 仅特定半身竖屏持续检测不到人时，在输入底部添加中性边再推理一次/帧；原画面不变，反映射坐标、画面外置信度归零，转换时硬中断。第17轮真人短片显著提高检出覆盖，但不保证拳型准确 |
| 实时性能监测 | FPS、采集到判招端到端延迟（p50/p95）、推理耗时、丢帧、浏览器GPU/CPU、摄像头帧率、输入姿态就绪率，分别记账 |

## 4. 动作识别、学习和格斗判定

### 4.1 人体交互引擎 GIE

- 统一人体 Runtime：Joint / Bone / BodyPart / PoseSample，区分原始图像坐标、估算世界坐标、角色骨骼坐标；保留左右手、时间戳与模型置信度。
- Motion Analyzer：关节角、角速度、位移、速度、方向、相对肩宽、肘伸展、肩腕距离、头肩相对偏移、髋膝踝、支撑脚、实际回姿。
- Intent Engine：将连续运动拆成准备、发力、有效峰值、回收、重新武装，而非每帧见到拳头就扣血。
- Veto / Arbiter（排除与优先级）：单双手交替、护脸、双手同步前推、摆拳/直拳/上勾/斜挥的冲突；腿招和摆臂平衡；退回防御、慢动作、掉帧、遮挡时保护。
- 碰撞与战斗：统一动作ID与输入来源，攻击接触时刻只结算一次；格挡、闪避、距离、伤害、连击、恢复阶段、敌方攻击预警、生命/回合/冷却互相独立。

### 4.2 可复用的拳击项目

| 参考项目 | 借鉴重点 | 处理方式 |
|---|---|---|
| [Just Box](https://github.com/nlevarun/just-box) | 随机动作提示，规定时间内响应，训练测验 | 训练/反应挑战参考 |
| [ShadowBox](https://github.com/ZacharyTChung/shadowbox) | 两只手分别追踪；追踪丢失及时清历史 | 识别状态机参考 |
| [Keyboard Warrior / shadow-box](https://github.com/teddycitrus/shadow-box) | 攻击实际接触时的格挡与闪避；作者记录的真实关键点夹具 | 已做真人关键点回归，不当作独立多演员原始视频 |
| [BoxingPunchDetection](https://github.com/moakun/BoxingPunchDetection) | 静止噪声基线、真实出拳示例校准 | 个人化校准参考 |
| [ACM40960/Boxing](https://github.com/ACM40960/Boxing) | YOLO Pose + LSTM 时序拳法分类，攻击和防守分模型；作者示范GIF | MIT仓库；第17–18轮已提取真实短片，不能将短裁切算多人 |
| [FightFlow](https://github.com/krishmula/fightflow) | 对比骨架时序与像素模型，按原视频分组防数据泄漏 | 研究设计参考，不直接使用无明确许可的数据 |
| [Beat Me](https://github.com/yashpatel-py/beat-me) | 游戏行为日志、复盘、机器人压力测试、自适应对手的启发 | 已用于本项目功能方向，优先单机 |
| Stickman Fighter | 体感格斗思路 | 仅记录候选名称，前次未获取源码，不当作已核实项目 |
| [Thai Boxing Assistant](https://github.com/mithuGit/Thai-Boxing-Assistant) | DTW动作时间序列匹配；前踢、低踢、侧踢、旋踢视频 | 已做左右前踢和额外腿招压力测试，当前不默认承诺所有拳脚类别 |

### 4.3 未来选择的算法，而非当前全面上线

| 候选 | 功能 | 建议 |
|---|---|---|
| EMA / 低通滤波 | 平滑关节姿态和位置，减少噪声 | 已有应用；对快速拳不能滤得太重 |
| One Euro Filter（自适应低通） | 慢动作提高稳定性，快速运动减小滤波拖延 | **P1**，见第5节；先用于视觉层，与原判招路径并行评测 |
| DTW（动态时间规整） | 相同动作在不同速度下的时序相似度，适合训练模板和个体差异 | 适合离线训练和动作复盘；在线需要因果短窗口，避免未来帧作弊 |
| 个人校准 / 原型特征匹配 | 记录玩家自己的标准动作、静止姿态和噪声，并冻结测试 | **已实验**，不足、歧义、分布外样本须拒绝；不能用同一段既训练又验收 |
| TCN / GRU / LSTM 等时序分类 | 由短时间序列学习动作类型；加入无动作、假动作、护脸、遮挡类别 | P2，只有获得足量有许可、按人员划分的数据才训练和部署 |
| Transformer / 大规模人体网格估计 | 更强的时序、姿态和身体结构建模 | P2研究储备，不能默认让普通电脑下载大型模型 |

## 5. RGB MoCap 专项技术储备（2026-12-29 核查）

用户提供 [toyxyz_RGBMocap](https://github.com/toyxyz/toyxyz_RGBMocap)，并发现作者的独立实时仓库 [rgbmocap_live](https://github.com/toyxyz/rgbmocap_live)。

- 主仓库是离线视频转动作的 Windows 工具，具有接触校正、骨骼重定向、角色预览和 FBX/BVH/VMD 导出。
- 实时版给单/多摄像头身体与手指提供固定长度骨骼，可对接 Blender、Unreal Live Link、VMC。**单摄像头不需要开启多视图融合**。
- 作者代码/文档使用 MIT；第三方模型权重、身体模型、几何、角色和素材另有条款。尤其 FlowHMR 的预训练权重和部分 SMPL/SMPL-H/SMPL-X 资源有用途限制；“生成动作允许商用”不代表运行模型做商业生产已获授权。部署前核实具体版本、权重、训练及推理许可。

### 5.1 最值得借鉴的五项

| 技术 | 具体做法 | 对我们价值 |
|---|---|---|
| One Euro 自适应滤波 | 使用真实时间差，按运动幅度调整滤波；姿态旋转和根节点位置分开。掉线、切断、重新采集时重置 | 稳定慢动作，减少拳头滞留；**先实验，不改变默认判招** |
| 固定骨长 + FK | 第一次可靠站姿校准骨长与中立轴，后续仅修正旋转，不每帧伸缩骨骼 | 防止拳套脱臂、腿长抖动 |
| Foot Lock + IK | 低位、低速的支撑脚才锁定，逐步进入和退出；不可达目标保留误差，而非伸长腿或强制扭曲 | 减少滑步、穿地；跳跃/踢脚立即解除支撑锁 |
| 最新帧、有限消息缓冲 | 分离采集、推理和展示；图像与姿态同帧，不额外推理过去的帧 | 保持流畅与低延迟，避免玩家出拳了游戏还在打旧姿势 |
| 离线视频 → 标准动画 | 对许可明确的真人视频捕捉，修正脚/手接触、检查动画骨架，在 Blender 重定向/导出 | 制作男女主角和各NPC独特动画，可复用且不增加玩家实时硬件负担 |

参考原文：[PEAR实时指南](https://github.com/toyxyz/rgbmocap_live/blob/main/docs/models/PEAR.md) · [实时 worker 源码](https://github.com/toyxyz/rgbmocap_live/blob/main/mocap/pear/worker.py) · [RGB MoCap 用户指南](https://github.com/toyxyz/toyxyz_RGBMocap/blob/main/docs/USER_GUIDE.md)

### 5.2 高精度候选模型

| 模型 / 模块 | 用途 | 注意事项 |
|---|---|---|
| PEAR | 实时身体、手指52骨骼，固定长度FK、可选脚底锁定 | 原生GPU、权重和SMPL-X/FLAME许可；作者测量不代表普通PC帧率 |
| [InstantHMR](https://github.com/toyxyz/rgbmocap_live/blob/main/docs/models/INSTANTHMR.md) | 实时身体与手指旋转估计，ONNX Runtime CUDA | 单人实时候选；商业版权重也须检查具体SAM许可 |
| ExMR | 离线身体网格及手指动作捕捉 | 离线动作资产候选 |
| FlowHMR | 离线人体重建，支持不同身体表示 | 预训练权重用途限制尤其重要；逐版本审查 |
| GVHMR | 离线全局坐标人体运动重建 | 比较根位移、支撑脚与摄像机运动 |
| MAMMA / PromptHMR | 高精度多视图或多人相对运动 | 高硬件、额外运行时；不作为单机默认 |
| GEM-X / SOMA Native77 | 骨骼/表面重建与快速处理候选 | 区分作者主观质量评价和独立测试 |
| ViDiHand2、HaMeR、HandFlow、MANO | 手部细节、手指平滑、第一人称手部、手部模型 | 手指运动更自然；分别核实许可，不把第一人称手部当全身数据 |
| SMPL-X / SMPL-H / SOMA-X / FLAME | 参数化人体/面部/骨骼表示 | 资产和模型条款单独处理；发布游戏避免未经授权素材 |
| VGGT / GeoCalib | 摄像机、场景重力方向、相机标定与地面估计 | 可参考单机固定镜头；不等于真实深度测量 |
| RIFE | 离线视频插帧/动画制作 | 可以制作动画，不可用插帧虚构更多真人测试样本或作为实际动作检测证据 |

**选择结论**：实时仍使用当前 MediaPipe 基线；先在原有 Three.js 骨骼系统中做小型可验证的 One Euro/IK/Foot Lock 实验。RGB MoCap Live/InstantHMR/PEAR 若将来有原生 Windows 高性能模式，再进行同设备、同视频、同标准对照，不能盲目换模型。

## 6. 角色骨骼、动作资产和渲染

| 技术 | 作用 / 用法 |
|---|---|
| [Three.js](https://threejs.org/) / WebGL | 现有网页3D表现；角色、21关立体场景、镜头、粒子、灯光、战斗UI |
| [Godot](https://godotengine.org/) / [Unity](https://unity.com/) / [Unreal Engine](https://www.unrealengine.com/) | 未来原生3D游戏、骨骼动画、图形工具、复杂场景的备选引擎 | 当前维持Three.js，只有明确性能或发行需求才评估迁移 |
| [Blender](https://www.blender.org/) | 人物雕塑、模型美化、动作编辑、骨骼绑定、权重、自动化处理脚本 |
| [Tripo 3D](https://www.tripo3d.ai/) | 原创角色参考图片转3D、重拓扑、材质、骨骼绑定（按许可和实际输出质量） |
| [Mixamo](https://www.mixamo.com/) | 动作库、自动绑定和动作重定向；用于走跑跳/拳击动作制作前，核实许可和模型兼容 |
| glTF / GLB | 网页主模型格式，光照材质、网格、骨骼和动画一体化；保留原始源文件以便修改 |
| FBX / BVH / VRM / VMD | FBX/BVH适合离线动作转换，VRM适合标准人体角色工作流，VMD适合MMD，不直接假设Three.js可无损加载所有格式 |
| 骨骼 Rig 与 Skinning | 力量角色与动作角色均需要一致命名/对应表、骨架中立姿态 A/T Pose、固定骨长、合理关节活动范围 |
| FK / IK（解析双骨、CCD、FABRIK 等候选） | FK按关节旋转求骨架位置；IK从目标拳套/脚踝求关节弯曲。优先固定长度的解析双骨和有限约束；算法不可达时不拉伸身体 |
| Quaternion / SLERP | 四元数旋转与短路径插值，避免欧拉角翻转；保证连续动作和左右骨骼一致 |
| AnimationMixer / ClipAction / Crossfade | 动画混合、从走跑到拳击、待机/受击/倒地/胜利转换；动作必须有真实的接触/恢复段 |
| Root Motion | 离线走跑动画与实际游戏位移解耦，根平移由游戏状态管理；使用原地循环动作避免重复计算位移 |
| 动画层和动作状态机 | 待机/走跑/跳跃、拳击、格挡、闪避、技能释放、受击、KO；上半身动作覆盖下肢待机或自动移动 |
| 形体渐变、骨架比例保持 | 每关首次通关改善人物外观，男女共用骨骼规则，合理渐变材质/体型与对应动画适配，避免突然缩放骨架 |
| 物理与碰撞 | 地板、关卡入口、建筑层级、墙壁柱体、拳击接触、相机避免穿墙；未来复杂物理可比较 Rapier / Cannon-es（候选，非必需） |
| 地图层次和流式场景 | 房间、门口、楼梯、楼顶、街道等符合空间逻辑；GLB模块化、LOD、实例化、贴图/材质预算、可移动路线 |

## 7. 游戏交互体验、21天与听视觉反馈

- 关卡：21名人格惰性对手具有独特模型、场景、笑点、预警、技能和成败对白；主角男女可选，通关逐步外观改变，最终成为更健康自信的自己。
- 训练场：分半身/全身，动作单独提示 + 骨骼预览 + 练习靶 + 失败说明 + 成功反馈。随机动作反应挑战、姿态校准、动作标签和分数不可混淆。
- 自适应BOSS：基于玩家使用招式频率、出拳/防守习惯和近期成绩选择有变化的技能与节奏。不能读取未来动作或无敌作弊；优先增加策略而不是无限涨血量。
- 战斗日志/复盘：事件时间戳、攻击类型、命中、格挡、闪避、伤害、模式、追踪状态、设备性能；支持导出、回放和自动机器人。
- 音效：Web Audio API、短打击音、连击音、格挡音、敌人技能预警、环境音、原创背景音乐和音量设置。语音可评估 Web Speech API / 本地TTS，不同NPC使用独立声线和语调；商用角色音频须有合法来源，不使用未获授权的音乐或声源。
- 特效：拳套与骨骼接触同步；命中粒子、短时震屏、伤害数字、闪避提示；控制眩晕、降低运动特效开关。
- 移动设备/PC：自动布局、触摸/键盘作为可用替代输入；PC摄像头为主要识别验收场景，移动端增加兼容性测试。

## 8. 开发、部署和存档技术

| 技术 | 应用 |
|---|---|
| TypeScript + Vite | 现有游戏工程基础，类型安全、构建、开发服务器 |
| Node.js / npm | 本地依赖、自动测试与构建 |
| Puppeteer Core / Chrome | 仓库已用；浏览器端真实游戏流程测试；注入录制关键点不是物理摄像头。Playwright是可选替代测试框架 |
| Python / OpenCV / MediaPipe Tasks / FFmpeg | 素材裁切/无声CFR转码、原始视频实际模型推理、标签窗口和批量回放 |
| Git / GitHub / Git bundle | 提交历史与快进同步、离线可恢复阶段包。用户要求达到目标后统一同步，不在每轮自动推送 |
| GitHub Pages / HTTPS | 静态游戏可部署候选；浏览器摄像头需要安全上下文，生产测试必须核实权限和资源路径 |
| LocalStorage / IndexedDB | 单机进度、21日签到、设置、本机校准、日志存档；按数据量和版本迁移策略选用 |
| JSON关键点回放 / 存档导入导出 | 复盘和问题复现、标注、跨设备交流；校验版本、长度和字段，避免坏文件破坏存档 |
| 未来好友邀请对战 | 单机逻辑稳定后才考虑房间/状态同步、断线、作弊防护、服务端权威伤害；不能一开始引入复杂联网架构 |

## 9. 测试数据目录与许可纪律

### 9.1 已取得/已用素材与记录

| 来源 | 用途及限制 |
|---|---|
| Keyboard Warrior 录制夹具 | 真人实际关键点，12段同一演员。可对比事件时序，非原始视频验收 |
| Thai Boxing Assistant [test_videos](https://github.com/mithuGit/Thai-Boxing-Assistant/tree/a368592/DTW/test_videos) | 真人即时前踢/腿招，Apache-2.0项目。按具体素材许可和标注范围评估 |
| [Boxer](https://commons.wikimedia.org/wiki/File:Boxer.webm)、[Boxing training](https://commons.wikimedia.org/wiki/File:Boxing_training.webm) | Evworo，CC BY-SA 3.0。转身、连拳、远景和多人；不同裁切不计不同受试者 |
| [Ghostlegkick](https://commons.wikimedia.org/wiki/File:Ghostlegkick_kunkhmerkick1.webm) | CC0，比赛遮挡/背身压力；不代替单人腿招验收 |
| [Boxing Heavy Bag Analysis](https://commons.wikimedia.org/wiki/File:Boxing_Heavy_Bag_Analysis.webm) | CC BY4.0，慢动作、遮挡、剪辑。仅按源时间轴测试，不擅自恢复速度 |
| [ACM40960/Boxing](https://github.com/ACM40960/Boxing/tree/c9d94ffa0ae24b8065c6c40f5f9f8dc453619676) | MIT作者4段演示拆16短片，正反架拳/防守；同一演员、1秒片段，开发回归 |
| [COLDEPORTES Escuela Virtual de Deportes](https://commons.wikimedia.org/wiki/Category:Escuela_Virtual_de_Deportes_(boxing)) | CC BY-SA 2.5 Colombia，低分辨率拳击教学、防守与假动作；多人无指定主体不算单人精度 |
| [MediaPipe-Jumping-Jack-Pi-friendly](https://github.com/TheUnknown550/MediaPipe-Jumping-Jack-Pi-friendly/tree/ebbfee45e7d80099ae09bcc3d0789bea8574e33f/data) | 7段开合跳真人原始视频，重复组数不等同离地事件；负/压力回归 |
| [Squats Wikipedia](https://commons.wikimedia.org/wiki/File:Squats_Wikipedia.webm)、[Squat and Frontal Raise](https://commons.wikimedia.org/wiki/File:Squat_and_Frontal_Raise.webm)、[Basic single leg squat](https://commons.wikimedia.org/wiki/File:Basic_single_leg_squat.webm) | 非攻击动作、支撑腿、误拳回归；各文件许可独立记录 |
| [Kick-Detection-and-pose-estimation](https://github.com/pachauriyash/Kick-Detection-and-pose-estimation/tree/21ba5d2875816de7ed45e2b9482cb50f6a0319ce) / [Sports2D Demo](https://github.com/davidpagnon/Sports2D/tree/b98e448fe2628ed34376e0d88d5096a966c37b70/Sports2D/Demo) | 双人干扰，行走、跳跃、踢腿遮挡压力；不当作清晰单人标签 |
| [Taekwondo Poomsae 8 Forms (Mendeley DOI)](https://doi.org/10.17632/bjy7vr4xkt.1) | CC BY 4.0，16段正侧机位同一位示范者、原始姿态标注；不能累计为独立参与者 |
| [Hawk Eye – Diagnostic Sports Center Šabac](https://commons.wikimedia.org/wiki/Category:Hawk_Eye_-_Diagnostic_Sports_Center_%C5%A0abac) | CC BY-SA 4.0，21段远景空手道示范，拳法与腿招压力，主体远小且有旁观者 |
| CDC等公开许可运动示范 | 弯举、蹲起、走动、抖动等负例。逐个记录来源、许可、演员、条件、帧率、标注 |

### 9.2 发现但未使用/待许可

- [Punch_DL](https://github.com/balezz/Punch_DL)、[MLBoxingAnalysis](https://github.com/OPattinson/MLBoxingAnalysis)：实际视频许可未明确，不能只看项目公开就把数据拿来训练。
- [Olympic Boxing derived dataset](https://huggingface.co/datasets/NealBeans/BoxingDataset)：非商业用途说明，不作为拟商用游戏素材来源。
- [AI Boxing Trainer](https://github.com/jplanetx/AI-Boxing-Trainer)：代码MIT，视频标签/帧数曾不一致且未确认独立素材许可，不把它当训练集。
- [26人多机位健身 Mendeley](https://doi.org/10.17632/kgbb3yn47p.3)、[Zenodo 健身动作](https://zenodo.org/records/18399031)：曾访问档案403，未下载/评测；且主要是负例。
- Roboflow 静态拳法图片：可用于静态姿态相关研究，无法验证完整时序动作与回拳延迟。
- Vicon/IMU等：可作为另外的动作辅助数据候选，不能替代RGB单摄像头真人视频验证。
- DVIDS：注册/登录下载限制，不绕过；Pexels、Pixabay：服务条款限制未经授权的ML采集等用途，不擅自下载用于训练/评估。
- 其他开源仓库、视频、模型：名称和代码公开不等于权重、人体数据、真人视频、音乐、角色模型均可商用。下载或训练前记录明确来源、许可与授权范围。

## 10. 如何衡量升级有效（正式发布门槛）

| 维度 | 验收原则 |
|---|---|
| 真实动作准确率 | 半身、全身分别评价每个动作，以事件级 Precision / Recall / F1 为准，独立目标均≥95% |
| 样本划分 | 按受试者/原视频分组，开发与独立验收不能混用；不同裁切、帧率、录制同一演员不算不同人 |
| 独立测试量 | 现有正式门槛：至少5位独立真人，每类≥100个真实标签事件且来自至少5人；每模式至少20段审核非攻击片段且有效就绪通过率≥95%；整体micro各指标和macro F1≥95%，以代码发布门槛为准 |
| 不触发误攻击 | 静止、护脸、收拳、伸懒腰、非攻击运动、镜头移位、人物遮挡/重新出现；有效就绪时必须保持低误判 |
| 快速连击 | 真实左右连续拳与单手重复出拳的识别、回姿、攻击间隔、每次触发和扣血严格唯一 |
| 延迟 | 捕捉→关键点→判招→动画接触分开统计p50/p95；着重比较快速动作，不把平均帧率当无延迟 |
| 骨骼质量 | 骨长偏差、拳套/鞋底连接、关节角、脚底滑动、穿地、回姿平滑、跌倒/跳跃情况 |
| 压力测试 | 既有21关自动通关、机器人随机动作、帧率抖动、重复帧、空帧、遮挡、浏览器录制和回放；新增功能必须不破坏旧行为 |
| 设备验收 | 真实Windows摄像头，普通PC及低性能设备，半身/全身，实际连续玩耍；移动端额外兼容 |
| 许可安全 | 代码、权重、几何模型、数据、动画、音频的许可分别可追溯；没有独立授权不引入商用版本 |
| 隐私 | 用户授权摄像头；单机本地计算，默认不保存原视频或传输影像，上报/分享单独明确。复盘优先保存必要关键点和事件 |

**注意：** 第16轮同一演员开发回放F1 79.49%；第18轮另一位真人短片六个明确正例的F1由57.14%升至83.33%（包含防守负例错误时半身整体76.92%）。这些是实际开发数据，但不是正式95%发布验收，更不是不同人物和Windows硬件的全量准确率。


### 10.1 在仓库中定位代码与跑测试（2026-12-29 的已恢复版本）

| 模块 | 项目中的入口（相对于仓库根目录） |
|---|---|
| 相机生命周期 | `src/games/fat-fighter/CameraSession.ts`、`CameraEntryGate.ts`、`CameraFraming.ts`、`PoseFramePump.ts`、`PoseCapture.ts` |
| 身体与手指 | `BodyPosePipeline.ts`、`BodyRecognition.ts`、`UpperBodyRecognition.ts`、`ArmMotionEvidence.ts`、`BodyLegs.ts`、`HandIdentity.ts`、`HandLandmarks.ts` |
| 追踪/实时恢复 | `PoseContinuity.ts`、`UpperCaptureRecovery.ts`、`BodyFootwork.ts`、`SeatedFootwork.ts` |
| 映射与打斗 | `fighters/PlayerFighter.ts`、`Combat.ts`、`Game.ts`、`FightEffects.ts`、`Signatures.ts` |
| 单机玩法 | `Campaign.ts`、`AdaptiveBoss.ts`、`DailyHabit.ts`、`HeroGrowth.ts`、`MapNeighborhood.ts`、`WalkWorld.ts` |
| 实验与诊断 | `pose-lab.ts`、`PoseCalibration.ts`、`PoseReplays.ts`、`PersonalMotionModel.ts`、`ProjectedArmTracker.ts`（实验）、`ValidationCollection.ts`、`ReactionDrill.ts`、`BattleJournal.ts` |

未加路径前缀的文件均位于 `src/games/fat-fighter/`。现有项目依赖为 `@mediapipe/tasks-vision ^0.10.14`、`three ^0.160.0`（来自本地 package.json，**不是声称最新版本**）。

```bash
npm ci
npm run build
npm run test:arm-evidence
node test/run.mjs body-random
npm run test:motion
node test/run.mjs pose-lab
npm run test:solo
npm run test:campaign
npm run test:campaign-bot
npm run test:body-camera
npm run test:video-replay -- /path/to/authorized-pose-results
# 已有经审核的原始视频推理及事件标签时：
python scripts/real-video/score.py manifest.json /path/to/results --release-gate --tolerance-ms 0
```

浏览器测试需安装可用 Chrome 并按测试脚本设置 CHROME_BIN；视频评估需另装相应 Python 依赖并使用授权素材。真实测试记录和具体阈值详见：
- [REFERENCE-LEARNING.md](REFERENCE-LEARNING.md) — 已核查参考项目具体提交和源码。
- [MOTION-ARCHITECTURE-V2.md](MOTION-ARCHITECTURE-V2.md) — 当前采集/识别/映射架构。
- [REAL-VIDEO-VALIDATION.md](REAL-VIDEO-VALIDATION.md) — 数据集、测试方法。
- [REAL-VIDEO-PHASE18.md](REAL-VIDEO-PHASE18.md) — 当前已验证的开发进度。
- [BLENDER-HEROES.md](BLENDER-HEROES.md)、[AUDIO-MIX.md](AUDIO-MIX.md)、[campaign-bot.md](campaign-bot.md) — 角色、声音和机器人专项文档。

## 11. 建议升级优先级

### P0：现在要做

- [ ] 真实快速拳、收拳、假动作、遮挡、转身导致的漏判/串拳；用实际新增素材逐帧定位。
- [ ] 上半身与全身分别通过独立真人测试；完善动作教学提示和真人样本采集说明。
- [ ] 测量普通Windows物理摄像头端到端延迟；保存设备与帧率信息。
- [ ] 持续验证战斗接触、扣血、连拳、格挡、镜头中断、场景移动、21关顺序解锁。
- [ ] 维持单机优先和累计可恢复提交，不在目标达成前退化到堆功能。

### P1：第一批升级实验（重点参考RGB MoCap Live）

- [ ] One Euro 旋转/根位移分离滤波：先加到视觉层，在同一真假拳录像测试抖动、延迟、误判和漏判；未改善则保留原方案。
- [ ] 固定骨长、解析双骨IK、支撑脚锁定：量化脚底滑动和手套连接，不阻碍腿招和跳跃。
- [ ] 采集与推理性能：复查最新帧和中断处理；必要时试验Worker、轻重模型切换，比较实际端到端延迟。
- [ ] 用 Blender + 合法离线动捕生成男女主角及不同NPC的标准动作，记录动作ID、起始/接触/结束时间、目标骨架、许可、GLB。
- [ ] 增强动作实验台：真人/角色并排查看、慢放、关键点轨迹、动作判定理由、导出事件日志和标注。

### P2：后续高级版

- [ ] 比较 RTMPose / MediaPipe Full / PEAR / InstantHMR 等候选，先在同设备和相同独立测试集上评估，再决定部署。
- [ ] 离线 ExMR / FlowHMR / GVHMR / MAMMA 等高质量动捕工具仅在技术和许可符合时用于动画资产，不拖累单机实时版。
- [ ] 取得足量许可真人数据后，研究时序分类器、个体模型和规则融合。
- [ ] 双摄像头标定融合仅做可选专业模式；普通玩家一个摄像头仍能玩。
- [ ] 核心单机稳定后才扩展好友邀请及对战。

## 12. 文档维护约定

每次发现新项目，在此文件新增：

```markdown
### <技术或项目名称>
- 链接 / 版本 / 核查日期：
- 解决的具体问题：
- 现有项目对应模块：
- 许可与硬件要求：
- 预期收益（精度/延迟/画面/资产效率）：
- 真实对照测试与回归结果：
- 决策：采用 / 实验 / 暂缓 / 排除
```

可追溯记录优先查看仓库 `docs/REAL-VIDEO-PHASE*.md`、`scripts/real-video/` 中的 manifest/score/eval 脚本及 `test/` 的浏览器和动作压力测试。技术升级以可复验结果为依据，**不为追求数字修改验收规则，不以“更重的模型”等同于“更好玩的游戏”。**

### 第21轮补充：独立深度估计与低帧率帧间证据

- [depth-pose-boxing](https://github.com/donnabell-s/depth-pose-boxing)：公开README描述 YOLOv8-Pose + Depth Anything V2、相机内参反投影、归一化骨架与运动学双流、离线 Savitzky-Golay 和 IMU同步。**研究参考**，未见仓库明确代码许可或公开原始视频，不移植代码/数据，不把相对深度或模型估算说成真实拳力。该工作流推荐GPU，实时普通手机/PC需先测耗时；对本项目优先保留轻量 MediaPipe，参考单独深度流诊断而不是直接替换。
- 低帧率真实来源见 docs/REAL-VIDEO-PHASE21.md。原生8.33/10FPS保留真实时间戳，明确记录低采样率与裁切。同源增强不是额外参与者。成功修复部分近邻和收拳漏检，但完全侧身仍不可用，不能外推95%。

### 第22轮补充：第三方自录帧级标签与真实缺失压力

- [boxe.ml](https://github.com/leonardosm14/boxe.ml)（MIT）：其自录Adam使用帧级标签、YOLOv8骨架轨迹分类和前后手分离，可参考手侧与拳法两阶段分类。测试录像和标注详见 REAL-VIDEO-PHASE22.md；不直接采用其依赖H100的训练流水线或权重。
- [Aziz097/shadow-boxing](https://github.com/Aziz097/shadow-boxing)（MIT）：手部21点、姿态33点及面部信息并用，作者的正面真实游戏GIF中肘腕过度裁切、覆盖虚拟头盔。补灰边不能创造画外的真实手；身体识别成功不表示可出拳。
- 真实出招观测率不是渲染率，低于15FPS持续提示，18FPS恢复后解除。视频帧原时间轴不重复或擅自变速，原生帧率/原裁切与外部作者标注留档。

### 第23轮补充：固定模型实测优先于盲目换大模型

- docs/REAL-VIDEO-PHASE23.md 的同视频 Lite/Full CPU对照：Full模型对沙袋低FPS个别左直拳有益，但侧背标签匹配变差，红衣全身护脸和跳踢落地误拳增加；大多数样本中位处理更慢。默认保留 Lite，后续更换模型必须同时验证延迟、误触发与独立受试者，不能以模型大小或单帧置信度作判断。
- 近景新拳架的回收应相对已观察的攻击峰值判断（肘折回、伸距收回、稳定可见多帧），不强迫玩家每一拳回到完全一致的像素位置。

### 第25轮补充：跨参与者干扰录像与双流姿态几何

- [多视角七类健身运动原始视频集 v3](https://data.mendeley.com/datasets/kgbb3yn47p/3)，CC BY 4.0，DOI 10.17632/kgbb3yn47p.3。适合作为单摄像头动作系统的非攻击干扰数据：按参与者分割开发/验证，保留真实帧率，不能以同源裁切或多个分类档案增加人数。实际测试39段26人4679帧；详见 REAL-VIDEO-PHASE25.md。
- 肩部推举与三头肌屈伸的双侧高肘、前倾双手低位的非格斗动作，与真实攻击使用不同几何证据。只在可靠的可见关节基础上抑制错误攻击，并以旧真实攻击时间线做反向回归。对长期优化，优先新增真实干扰与新参与者混合正例，而非不断用同一演员调整阈值。

### 第26轮补充：真人拳腿正例及缩短投影的前踢

- [Taekwondo Poomsae 8 Forms v1](https://data.mendeley.com/datasets/bjy7vr4xkt/1)，CC BY 4.0，正侧30FPS同步录像及逐帧姿态；使用每路单镜头，不将两路合并或重复计算人数。加上空手道基础动作、真实近景快拳、拳击/踢拳训练等7来源15段共7539帧。精确来源、动作窗口与许可见 REAL-VIDEO-PHASE26.md。
- 单镜头高位前踢的世界膝角受透视缩短影响，采用可见紧凑屈膝起势、世界和图像共同开合、连续两帧高脚和稳定支持腿，避免降低单个阈值。真实前踢2/3→3/3，之前100条13297帧事件无变化；新独立跆拳道8次踢腿识别7次。侧身快拳、连续踢腿及复杂遮挡仍未达目标。使用明确分组和正例时间窗；未全量标注的片段不报告总体P/R/F1。

### 第27轮补充：真实稀疏帧回位与侧向几何

- 相同真人原始关键点按至少90ms间隔抽取三个不同时间相位，39个标注事件F1 50.00→70.77%、43.64→64.62%、42.86→61.54%；不能把抽帧结果视作新真人或原生10FPS像素测试。三次真实稀疏收拳观察、两坐标开肘和明确低位上勾路径用于恢复手的就绪及消除类别竞争。
- 侧身的投影肩宽不足时，采用独立可信躯干尺度与真实双坐标开肘/伸距/前向证据；不能用除数接近0产生的假速度。侧脸鼻尖轮廓须双耳真实可见，避免把侧踢重置成背身。实测空手道直拳1/3→2/3、Savate通用踢1/3→2/3；更多确切数据见 REAL-VIDEO-PHASE27.md。

### 第28轮补充：低帧率腹部直拳的双流开拳证据

- 85–150ms真正观察间隔下，紧凑拳架到向下直拳须同时满足世界角度/伸距和图像方向、对侧折肘且不在伸展；投影较短时要求另一张真实开肘观察。三相位同源真人关键点各多识别两次标注拳、没有增加误触发。原生39标签结果不变。详见 REAL-VIDEO-PHASE28.md。

### 第29轮补充：单脚不落地重复踢及局部锁定

- 上次真实踢峰之后，只有另一脚稳固、同一实际腿在图像和世界双角度都有显著折回并且脚下落，至少两次真实观测，才能重新准备下一踢。保留360ms冷却；回收本身不算膝击，保持伸腿不重复攻击。100随机双踢、100保持伸腿、100持续收腿合成回归，真实视频事件保护另见 REAL-VIDEO-PHASE29.md。未宣称真实连踢已达95%。

### 第30轮补充：女性实拍拳击与低位双侧体能误判

- 增加 [Maïva Hamadouche 训练片](https://commons.wikimedia.org/wiki/File:(_Objectif_Tokyo_2020_)_Portrait_Ma%C3%AFva_Hamadouche.webm)（CC BY3.0），并结合Alex Chui Quan、TPowell tricking、Savate训练1；真实原视频13段2810帧。侧向近侧手 moderate 双开肘证据仅在实际可见低双膝时允许，避免高踢回收平衡手；实拍侧向正例1/4→2/4。
- 战绳的两侧持续低肘低腕垂直轨迹用有界760ms实际观察窗口区分；仍允许真实近期前向双空间开拳峰，即使最终确认时手已收回。实拍战绳误攻5→0，原生39标签与旧低帧率三相位结果完全不降。实际数据和失败回退见 REAL-VIDEO-PHASE30.md。

### 第31轮补充：真实VFR展示时间及底边侧腿回收

- 用FFprobe逐帧展示时间戳重新跑真实VFR素材，而不是用平均FPS假定恒定采样。六段Colombia教学实测66–84ms采样差，旧平均速率最多偏75ms。新的视频时间轴与四项自动化测试见 REAL-VIDEO-PHASE31.md。
- [Magda Wiet-Hénin纪录片](https://commons.wikimedia.org/wiki/File:Sport_en_France_-_Maxine_rencontre_Magda_Wiet-H%C3%A9nin_-_Objectif_Paris_2024.webm) 连续弹力带实拍侧踢。底边出画的支撑鞋不能补出假击中，但可见的中低位侧伸/回收可用于抑制平衡手误击。真实原片/ROI四个误拳和一个误下闪消除；正例仍2/4，旧22条7244帧和作者12条4127帧无事件变化。撤回单帧侧向开肘/开膝误判候选。

### 第32轮补充：同源多模型、快拳收拳证据与正式验收来源绑定

- [Phase32 实验报告](REAL-VIDEO-PHASE32.md)：同片重新推理 Lite/Full，Full 骨骼覆盖更高但也有真实负例误拳，不盲目切换。新增 `compare-pose-models.py` 严格同源、同帧、同画幅的A/B基准；离线CPU耗时不等于实际摄像头延迟。
- 半身快拳的回位是独立于攻击检测的状态。三次实际80–110ms可见弯肘紧凑观测亦能证实快速回位；低位护架旋转不是勾拳。可选 `replay.mjs --diagnostics` 提供每手追踪、回位、冷却、实际峰值和候选，不改变游戏运行。
- 正式评价不接受仅骨骼文件、历史CFR近似、重复编码输入/同组泄漏。用源+模型SHA256及实际PTS验证输入完整性；另记录真人及原始母片身份，防止不同转码重复计分。

### 第33轮：真实PTS贯通动作到扣血

- [实验报告](REAL-VIDEO-PHASE33.md)：真实近景两次相隔80ms的动作本来均被识别，第二拳却被动画忙碌丢弃。可选本地观测复放 `npm run test:real-pts-fight`，真浏览器验证实际相机帧泵、识别、动作许可、角色接触、Combat及血量；合成入场与真实观测区间分离，重绘不重复推理。只对已确认的反手普通拳允许单事件短缓冲（等待≤110ms，过期150ms），不提前第一拳接触，硬中断即取消。测试同源旧数据，不代表物理摄像头或独立真人准确率。

### 第34轮：真实近景侧向独立证据与健身负例

- [第34轮报告](REAL-VIDEO-PHASE34.md)：侧身肩线缩窄时仅允许真实可见的近腕，以两次紧凑护架、两次实际打开肘及前驱证明直拳；远手必须明确低可信、单人已有追踪、实际面部侧轮廓。爆发后短160ms跟踪保持必须有实际腕肘和头肩，不用髋/腿推断，不重复帧。新真实演员近景半身0/2→1/2，实际浏览器右拳8点接触。
- 人体健身47段6220总测试帧中的5639健身帧（同26已知人）误攻75→58，实际深蹲误打8点→0。只否决可信肩尺度下、实际图像/世界两流低垂且无前驱的伸展臂，并以实际收臂回位解除单手等待。未引入模糊全局限制。新 `score-exercise-negatives.py` 精确来源/模型/PTS与就绪统计。仍需更多独立真人打击与负例，不是正式95%。

### 第35轮：高帧率回位与实拍数据资源
- 连续高帧率的回位证据使用真实时间跨度而非固定3帧，50–80FPS连续5–10帧，80–110ms，无插帧、无缺腕；实际60FPS左/右提前568/484ms，但不冒充额外命中。
- 新 DVIDS 体育训练来源 940611/940612/1015471（美国政府公共领域，许可与归属见 REAL-VIDEO-PHASE35.md），只使用本地无声视频帧做验证；两位新演员，模型哈希/源哈希/PTS保留，固定ROI不重复计算独立人。
- `compare-reacquisition.py` 对同视频同模型同PTS的上肢阻塞状态时间进行审计；正例窗口可要求手侧 `arm_strike_left/right`，不用错误手侧或双推得分。真实游戏预检与目标视频可明确分离，正式回放从真实frame0开始。

### Phase36：弱光低位展开和不完全静止收拳
- 两个新公开原片成人拳击来源（DVIDS 943775、935618），原始画幅 Lite 748帧及同源Full 282帧。保留固定正例窗口结果3/7、0/7，不把模型比较/同源裁切或3504ms超窗14ms的新增攻击计成正式TP。
- 近景真实低位4连帧紧凑复位（115–160ms），仍须独立攻击证明；本次源阻塞解除早1376ms及实际新增左上勾接触16点。非近景双臂低位向外展开，三连帧实际侧向证据，无前驱的误拳两模式消除。旧70轨迹+47健身双模式事件全同。
- 详细来源、许可、原像素PTS及哈希、固定评价窗口和数字复放工具分别见 `docs/REAL-VIDEO-PHASE36.md` 与 `scripts/real-video/phase36-*.json`。重点改进完整取景、独立真人；不以极近裁切的模型缺腕臆造动作。

- 严格背身压力种子5361728复现7个全身误拳；双耳都位于面部远下方时不以它们解除背身证据，100次该类合成全身测试93→100。初版宽否决会改变真人历史闪避，已撤回；最终窄条件历史动作时间线一致。
- 最终全身3900组严格随机全通过、半身3800组3799组通过。下次修正极端低帧率右闪回中误左闪 seed1768958881；不可通过简单忽略掉帧/禁用下一次真实闪避来应付测试。

### Phase37：实际相机帧泵短超时，不把旧闪避的回中当新闪避
- 180ms watchdog仍撤销所有就绪、旧护盾、动作及渲染姿态；短界限180–230ms且几何相近恢复，最多保留已触发的一次横向闪避的回中责任，不保留输入速度。显式隐藏会升级stale为硬中断。实际浏览器37个单独标记的合成观测：旧右闪360ms、误左闪1090ms；新右闪360ms、真实左闪1640ms。两版均664ms等待/790ms重新就绪、0攻击和伤害。最终7700随机严格全通过，非真人统计。
- 四个公共领域体育新来源10画幅1285帧真实Lite推理，粉衣独立运动者侧面固定窗口1/8、同片紧裁0/8，另全身多主体沙袋0/4和ROI1/4，全部保留。粉衣唯一识别3303ms已进入角色但3337ms追踪暂停取消伤害，实际游戏严格接触检查失败，不能计成游戏命中。镜面群体原始画面两模式各两次误拳，固定背身ROI0攻也0就绪；真实说话片一次误闪，不能假称已经完成。
- 126之前历史轨迹事件时间线完整一致；真实旧组合4次接触/扣血，新增真实观察及原来源/model/PTS和冻结窗口见 `docs/REAL-VIDEO-PHASE37.md` 及 `scripts/real-video/phase37-*.json`。实际Windows物理摄像头另测。

### Phase38：硬中断后的真实取景再入场与低位平衡误识别
- 真实镜面群体画面的原始识别仍有误拳，但游戏层必须重新确认当前实际可用取景，杜绝硬断之后由旧人/镜面直接继承入场。普通在镜头内遮挡、单臂动作与合法闪避不撤回已确认资格。暂停时保留摄像头预览，角色跟随、护盾、走动、攻击接触与战斗时钟均不能被错误主体推动。
- 非近景低位外移、近期和当前投影肘极折叠、世界肘未充分打开且没有实际前驱时否决误直拳，回到实测准备后才重启。实际弓步起身22帧旧半身误打8点→0，保持相同就绪；两种模式冷启动的434ms误拳消失。真实镜面234帧两模式原始误拳仍2次、但旧实际打掉24HP→新0伤害，诚实区分识别和游戏层。
- 4个额外公共领域体育源带来16画幅2144真实源PTS帧；严格保留新15FPS五组冻结正例不受调参影响（近景交替1/6、侧右1/5与ROI1/5、远侧踢3/5与ROI2/5），见 docs/REAL-VIDEO-PHASE38.md。下步首选清楚的15FPS正面/侧向实际低位回拳序列，尤其可见出拳准备与真实肘腕前驱，不以多主体裁切重复计算新人。
- 新热重连oracle复现真实浏览器预检时序，明确源模型、尺寸、真实预检帧及模拟保持与硬中断；不将热重连与冷启动混算、不将合成预检计成真人数据。

### Phase39：12–16FPS护架锚点的时间窗口空洞
- 15FPS正常路径需185ms内三旧帧+当前（至少200ms，不可能），原8–11FPS稀疏路径又要求相邻间隔≥85ms。新三连真实观测间隔62–82ms、跨度124–164ms且严格折臂与实际两流稳定，补齐中等帧率；不减可见性或攻击证明、不插帧。不把收拳当伤害。
- 已有60FPS Ramsay真实记录每四帧取一帧四种起点，冻结5左拳窗复制的20次交付挑战1→14；非20个独立动作。实际游戏热预检同45条真实数字观测旧2左勾+1误右拳、NPC19HP；新4左勾、KO。新原生15FPS未参与调参的Cardio Kick 220s，冷启0/2→2/2，实际浏览器热启1→2真实接触（额外8HP），保留同帧同就绪。11实拍画幅1670帧含1961档案体育片，独立/许可/原始时间限制明确。
- `thin-native-pts.py`保存原数字轨迹SHA、真实PTS子集和偏移；浏览器`PTS_THIN_SOURCE`需全量原轨迹逐条一致校验。正式发布gate拒绝抽样/旧CFR，不能用复制同一画面刷95%；与实际摄像头推理性能和独立真人召回分开。152历史轨迹双模式事件不变，详见 [Phase39](REAL-VIDEO-PHASE39.md)。

### Phase40：12FPS整数PTS边界与原像素降采样重推理
- 23.976FPS每2帧取一帧是真实83/84ms交替的11.988FPS；此前62–82ms中速、85–150ms稀疏之间存在2ms空洞。仅近景半身anchor/reacquisition稀疏窗起点改为83ms，其他几何和硬断规则不变。本轮使用开发源既定7真实动作的两种12FPS交付相位，0/14→3/14，原8FPS不变。原始163条30407观测双模式无事件变化。
- 原源视频重新裁剪(187帧)并把实际视频帧 every-other 选取后**重新推理**，不是只舍弃已经推理好的骨骼。 `verify-pixel-substream.py`核验母片/子片SHA、实际选择的PTS±1ms、帧数、trace视频哈希、完整子片PTS；用明确`sampled_observations`标签不计正式发布。新 offset1 实际两拳同原93帧浏览器恢复0→2接触，多22HP；offset0仍0，诚实保留相位敏感问题。旧已推理数据94帧回放独立0→1，额外14HP。
- 新5个公开体育来源14原生画幅1380帧，另同人两像素子流187帧；16合计1567帧。新原生Noriz俯视实际游戏2次接触，但冻结窗仍2/6，极近0/4，侧遮挡仍缺。完整来源、许可、代码与真实闭环见 [Phase40](REAL-VIDEO-PHASE40.md)。后续勿把采样、剪切、同人/ROI和已暂停帧当独立真实测评。

### Phase41：12FPS实际折臂返位不再要求第一帧就静止
- 旧真实Rumble像素子流offset0恢复手腕后，3170→3253→3337ms实际回收并停在紧凑姿势，但第一帧还在回位，整个三帧不够静止导致持续returnRequired。新增三次连续80–95ms真实观测、前段确实在图像/世界缩回、最后两帧都紧凑折肘且稳定的窄回位证明；仅近景半身、无补帧、非攻击。实际重推理同94数字观测真浏览器0→1右直3837ms、真实扣8点；原2右拳的另相位无退步；旧144交付子集唯一另一新增4963左直在已冻结窗，12FPS相位合计3/14→4/14，不独立。179历史轨迹仅预期像素子流一动作变化。
- 新20原生实际源PTS画幅2153帧：Kunsan跆拳道、Walker拳击、Doris坐姿哑铃/腿部训练。冻结后原/新版新20事件完全相同。**实际全身高踢仍错把平衡手当攻击**：红带原177帧真游戏1真实踢+3未证实手击，NPC55→39→23→15→0；接下来优先修复，不能称通关为识别成功。真实座姿15FPS前臂静持冷复放2误攻，热实际预检游戏0接触；其余已审查坐姿/地面/跳绳负样本无攻但ready不同。
- 详细 [Phase41](REAL-VIDEO-PHASE41.md)，技术路线：可观测高腿/脚出底时保留实测的腿部运动保护，禁止臆造失踪脚或推测攻击；不因为防误伤停整场或丢真拳。全身/半身分离、同主角动作。

### Phase42：全身高踢平衡与实际伤害保护
- `croppedHighLegReservation` 将「保留平衡手、避免误伤」和「证明一次真正踢腿」严格分开。两个实际连续抬高腿观测及底边裁切、中置信支撑踝；180ms观察预留不会因脚部状态reset丢失，也不因缺失观测延长。严重下半身裁切仅在2500ms实测恢复上下文内清除手击候选，实际落地或硬中断清除，不暂停战斗、不授予额外伤害。红带真实177帧游戏假KO的三拳39HP归零，原16HP真踢保留，新真人短片2真踢均造成32HP。参见 REAL-VIDEO-PHASE42.md。
- `score-arm-negatives.py` 与冻结清单：对练腿、举膝、护架和收腿时的假拳独立评价，允许实际leg events，不把不就绪当正确。下一步针对一只腕肘被挡时的双手协调上举误上勾；真实Turbo绿色运动者仍误扣16HP，原/ROI同人不算独立。全身/半身输入结构继续独立，勿把高踢未测支撑脚脑补成伤害。

### Phase 43: partial observation as corroboration, never actuation
For a weakly visible opposite wrist, retain raw image/world vertical evidence in a separate bounded time window rather than relaxing the complete arm confidence threshold. Synchronous high bilateral lift can veto a phantom near-arm uppercut when the opposite elbow is not reliably visible, while that weak wrist can never initiate an attack. Require actual multi-frame motion, consistent scale, near elbow drive, and observed recovery; never advance cooldown or stop the fight clock for a rejected excursion. Paired real browser: full phantom 16→0 HP, upper false recognition 1→0 (no prior damage), 209 other historic tracks and 144 thinned traces unchanged. New boxer real 28 HP preserved. See REAL-VIDEO-PHASE43.md and source manifests for exact constraints and limited evidence.

### Phase44 — lateral exercise trajectory and subject-aware replay QA
A staggered pair of continuously extended lateral arms is not a straight punch merely because monocular depth changes. Require both elbows and wrists outward over real contiguous observations, parallel image/metric vertical movement, stable shoulder scale, and use that proof only to reject non-close straight candidates. Real arm-circle replay previously caused 8HP phantom damage in each mode; both now zero, clock/readiness unchanged. Separately, visually annotated fixed target ROI audits prevent counting another person's kick as a player's correct movement, with raw source/model/PTS matching and measured nose/shoulders. This is a QA region check, not a production person tracker or biometric identity. See REAL-VIDEO-PHASE44.md; target ROI 0/4 rapidly repeated kicks remains a genuine challenge.

### Phase45 — measured fast side extension impacts after confirmation
Use a short actual bilateral leg history and confirm a high outward extension only after an earlier observed bent chamber, stable visible planted support and two observed retracting frames. This keeps sparse or noisy apex data from producing ghost kicks. Two of four reviewed rapid side kicks now cause 16HP each (0→32HP actual game); the two with unreliable/missing Lite apex geometry remain unsolved. The same source video reproduced exactly, with identical 77/77 Lite landmark observations. True Full re-inference improves several selected cases but introduces other false events; test model quality and browser cadence jointly before using a quality preset. No default model switch or false claims based on repeat model/actor data. See REAL-VIDEO-PHASE45.md.

### Phase46 — browser inference benchmark + software renderer policy
Actual decoded video frames in Chrome through production MediaPipe capture, watchdog, per-profile frame recovery and inference: 48 paired warm CPU runs of six exact old clips. Lite delivered 1,934/1,984 vs Full 1,818/1,984; median run p50 25.6 vs34.4ms, p95 36.5 vs46.85ms; Full can recover a kick but also adds false arm actions. Do not switch game model by default. Explicit SwiftShader GPU was only ~5.7Hz Lite, CPU ~28–29Hz automatic on the same clip, so known software graphics use CPU inference; hardware/unknown keep GPU-first. Pose lab can select experimental Full per lease and records provenance; no mixing model studies or Full examples into Lite personal learning. Formal release validation enforces one fixed actual model hash per mode.
Identical captured landmarks: callback clock replay exactly reproduces all48; actual source PTS alone changes13 timelines, sometimes negatively. Investigate separate motion vs wall/combat time clocks and validate stale/discontinuous inputs, not just replacing timestamps. Actual game rendering has additional software CPU load, so standalone inference Hz is not a game or physical Windows camera benchmark. See REAL-VIDEO-PHASE46.md.

### Phase47: validated dual observation/wall clocks and real guard false positives
Only fast-side-kick evidence consumes validated video observation time; all event timestamps, cooldowns, watchdog, combat and HP remain wall clock. No invented samples: actual source gap >55ms breaks the five-frame geometry proof even if callbacks arrive closely; a >90ms wall delivery gap, mixed/invalid clock or >75ms cumulative disagreement rejects; source seek/long gap or watchdog resets. On 48 exact prior browser observation histories, only one correction: Redmon Full experiment third contact source1701 (late outside frozen window) →2102 (fourth real window), game contacts all retained at 16HP, selected-window recall 2/4→3/4, not independent accuracy. Naive all-PTS changes 13/48 and may regress; derivative-only and upper compact-rest experiments did not prove improvement, reverted. Lab recordings preserve source provenance.
New actual MKAB sports clips 8 / 2044 native PTS, 2039 pose. Two low hands wrapping equipment, bounded retraction in both views and compact reach, never a straight, real game phantom 16HP→0 in each mode. Deeply folded bilateral guard bob, non-close arm-only logic, upper real native game 22HP phantom→0 while true selected arm remains. Fresh browser 821/2100 delivered (~20FPS) still had close-mode guard phantom: same 148 actual delivered observations, correct compact close guard veto removed 8HP at3080 with two real reviewed hits preserved. Native 4→0 prohibited-arm partial-window events, readiness unchanged, old 281 and 144 thinned identical. One browser full wrap misattack420 remains. Upper red pad 0/5 partial windows (trainer overlap), woman pad full2/5 despite 340/345 ready; next investigate camera/framing and actual stroke histories. Source clips/actors/models/ repeated rates not independent. See REAL-VIDEO-PHASE47.md.

### Phase48: independent arm-slot recovery and worker compatibility
- `observedCompactReturn` / `mediumObservedCompactReturn`: actual accepted
  strike peak, actual folded guard on dual streams and valid source/wall
  intervals, no fabricated attack or shortened game cooldown. Does not
  require returning to one exact wrist coordinate. Protect invalid/occluded
  evidence and bilateral/leg reservations. See REAL-VIDEO-PHASE48.md.
- Classic-worker MediaPipe CPU can accept transferred VideoFrame/ImageBitmap
  in installed 0.10.35 library. One latest pending frame (never unbounded
  backlog) improved standalone actual media delivery while RAF p95 halved.
  Full game end-to-end, device compatibility, epochs/cancel/stale and
  response latency remain to validate before default deployment.
- Identity audit: multiple-person sports groups cannot be scored without
  verifying actual nose and both shoulders in the visually annotated target
  region. Old wide Doris trace was tracking the other athlete; never
  conflate one athlete's hit with another's positive label.
- Capture scheduling Phase48: reserve exactly one next rVFC before synchronous
  detector work, cancellation during observer safe. Actual standalone same
  50fps source ~19–20Hz -> ~33–38Hz; real software-rendered 3D still
  ~11–12Hz, so worker + game profiling remains important. Irregular
  medium return supports genuine mixed 16.7/33.3/50ms cadence while next
  stroke must depart compact guard; no synthetic motion or new cooldown.

### Phase49：低频实际护架误拳与游戏内 worker
- 非近景单臂直拳：双腕真实向上收回护架、投影肘折合和实际横向/半径缩短，拒绝前推假象且不消耗出拳槽。双低手绑定装备时真实深度向后、手腕向内、伸长很小，使用已有非攻击回位分支。两次历史浏览器同实际帧和同预检，护架假拳取消且真实连续拳恢复，缠带8HP→0。旧307条原始/子流和144受控抽帧完全不变。
- 实际3D中的 opt-in CPU worker（`?poseWorker=1`）：模块专用本地WASM、共享同模型映射和垫边；VideoFrame一次转移、最多1工作+1最新候选、旧帧释放、epoch边界、捕获时间与结果到达时间分离，180ms看门狗按最后实际可用输入。软件渲染只限3D paint 20→15Hz；游戏逻辑RAF约57Hz，实际摄像头观察21–24Hz，先前单线程约12–14Hz；实际paint降至14–18Hz、仍有中断，默认保留原路径，后续需真实硬件测。
- 两种模型执行路径同69个实际解码帧测得图像和世界坐标完全一致（不等于识别率）；GitHub Pages 子路径构建真实视频进入战斗。新增15原生实际片段的18个部分负窗口发现12误攻，下一轮先修真实弓步/护架/抬膝平衡和舞蹈误拳，不能把未就绪算正确。见 REAL-VIDEO-PHASE49.md。

### Phase50：真实低位/护架/防守误攻收敛
- 双视角物理证据：窄侧身肩宽缩小不等于挥拳，比较真实未归一化手腕/头距；深弯手臂不独立前驱、护架与摆臂回收不应触发直拳/摆拳/劈。弓步远臂偶有相邻人关节串入，已测到的回缩几何拒绝误冲击，不重建人体缺失点。抬膝双手上举从低位置上行必须两独立腕/实际raw高度/时序佐证；只否定单臂伪攻击，不延长全局冷却。双低腕向外回落、世界深度双退与稳定肩宽保护结束站姿。近景双手同步向下且肘仍折叠不能当身体直拳。
- 18个前轮真实部分负窗口12→0误攻，1142/1794 ready不变；四个分开的真实native PTS游戏错误各14/14/14/8HP归零。新真实实际浏览器20次/2276观测同轨回放14→9误攻；另真实warm浏览器4个场次各14/18/16/14HP归零，精确source和时间/HP守恒。仍有宽角度弓步/护架模型不稳，下一轮先定位实际交付的9个残余。
- 20新体育片段2572真PTS，2新结束站姿误拳修复。342累计历史源轨（含旧数值及子流）55,463帧。新拥挤擂台正例目标8窗口两模式0/8，多人物/遮挡/远景未达到目标身份，不可把背景误判计正确。历史数字轨迹不是独立样本数，严格独立95%目标仍未达到，保留默认主线程，继续实机速度与准确率测试。参见 REAL-VIDEO-PHASE50.md。

### Phase51：被遮挡臂归属、低位持架以及真实交付复验

- 非 close 远端臂段突然缩短、对侧高置信且可见、旧姿态长度正常：单臂观测断裂处理，而不是错人后继续外推。双手升高证据检查真实连续腕/肘时间，不扩大整个游戏冷却。
- 近距离向外挡/转肩/收低护架以及投影前臂塌缩持架：检查实际独立前驱、连续静态证据和另一只手确认。非 close 另一只手已被证实挡护时，最多120ms内只拒绝无独立启动的被动对侧调整。
- 可见髋部支持双手扶腰证据；缺失髋部绝对不猜测、不适用于坐姿腰部出画场景。双手稳定靠髋、双流弱前驱、低腕、连续三观察才拒绝，真前驱仍可触发。
- 同一第50轮真实浏览器20场交付记录的剩余9误攻清零；六新视频实际476帧，冻结8局部profile窗2误攻→0，所有342旧原生/旧数值55,463帧和144稀疏交付9,898帧事件保留。独立95%未达。详见 REAL-VIDEO-PHASE51.md。

### Phase52：真实腰侧回收与坐姿大腿掌移

- 非close低勾：真实双髋与双臂至少3个连续观察，低腕向下靠近同侧髋、弱前驱与reach回缩；缺髋/帧缝、真实离腰/上移/前驱证据保护。精准Phase51实际交付24场冻结窗剩余1→0。
- 坐姿复式证据：可信可见的另一侧近水平大腿与双髋、两腕保持实际低位，连续6+真实样本155–260ms，完整实际sourceAt与wall一致性可处理16.7/50ms交付抖动，实测掌在大腿上水平移动；已证实同一长回收后仅拒绝无独立启动的短参考。仅否定非close假勾/直拳，不猜出画膝部、不全局禁拳。真实两个坐姿半身负窗1→0误攻，352/358 ready不变。
- 14新真实视频2,033原生呈现帧；同一拳击者多视角及两位同源坐姿成人，不能计独立样本。24半身/4全身预冻结部分正例窗口半身10/24、全身2/4，独立95%未达。持续攻克短回位连续出拳等真实漏判，保留实际游戏伤害/预检与旧348轨保护。参见 REAL-VIDEO-PHASE52.md。

- 浏览器时间戳分开：非零媒体首帧origin下，vFC mediaTime必须与绝对mediaPts对应；归一化原生label用SHA绑定源帧映射。4,014/4,014交付帧实际正确匹配，缺帧仍是缺帧，测试工具不再把非零origin误报为不匹配。真实坐姿游戏14HP→0，真实空击仍能出拳接触；仍保留快拳漏判作为下一轮重点。

### Phase53：真实双脉冲与短时接触呈现（已验证）
- 连续拳要区分物理峰时、识别事件时和实际动画接触时；不全局缩冷却。已接受峰→实际折肘回位(3个连续观测，允许前一实际回收)→真实两次重新打开；双流几何、原始投影距离、另手、明确时间。已接受事件引用绑定游戏容量一缓冲、接触+恢复，避免重复打击。
- 正常转肩短时使画面肩宽趋零时，可在严格真实脸/双肩/双腕肘及世界尺度连续证据下完成**已确认**动作的接触呈现，不允许凭前帧补拳。源不连续、关节丢失与硬暂停必须取消；控制实验前/后丢失真实观察已验证。不可将短时呈现直接推广为所有侧身都可出拳。
- 跳绳两手低且伸直的假归一化横移使用未归一化原始像素；护架低伸臂回收到近头，按真实连续收肘和无独立新开度拒绝；旧远头历史事件保护。详细见 REAL-VIDEO-PHASE53.md。

### Phase54：已接受连续拳证据、护架转肩和遮挡回收
- 近身连拳允许一次精确实测初始投递间隔，而非凭空补帧；两个经过验证的紧凑折肘回收与两个实际重新打开，仍绑定前一已接受击的精确时钟。更强的投影开肘和独立原始位移可补偿小幅世界肘估算差异。热游戏与冷识别必须独立核验；同人同源不重复计样本。
- 护架转肩中，原始腕位置（肩归一化逆变换）及真实头距、双臂折叠和实际臂段长度/置信下降共同抑制虚假横摆和上勾，不靠全局阈值或降低伤害。
- 15fps有氧侧身踏步的远臂遮挡后重新出现，若连续弱观测缺乏独立前驱，双臂深度与实际投影不相符，不将低置信开肘当作拳；明确上一实际缺失帧只能用于这项非攻证据，不扩大攻击评分时间窗。
- 详细实测、局部失败及下一阶段方向见 [REAL-VIDEO-PHASE54.md](REAL-VIDEO-PHASE54.md)。Windows实体相机与独立95%门槛仍未完成。

### Phase55：回位锚点修复、切换防误击、支撑足转动
- 真实完整五样本若早期开度世界估算略滞后，须更强投影角、raw腕旅行、持续实际前驱；不可缺观察、不可全局降冷却。在先前低幅弯臂动作长达1200ms未回旧锚时，仅实测连续双侧紧凑新守架才更新锚点，要求下一次独立启动，不从回位生成拳。
- 摄影由站立切换到低位镜头，模型可能平滑过渡，新的多流结构压缩判定同时核验鼻/两肩大幅下移、双流肩宽/耳距缩小、头肩高度压缩；切换时取消动作、正常暂停等待预热，不能当作受击。
- 真侧踢支撑踝在实际支撑足转动时可小幅稳定横移，限定完整五观察、有实测紧屈膝与两帧高侧伸，足尖脚跟可见，稳定地面高度和相邻连续时钟；没有真实足部几何不补猜踢。详见 [REAL-VIDEO-PHASE55.md](REAL-VIDEO-PHASE55.md) 与 [来源许可](REAL-VIDEO-PHASE55-LICENSES.md)。

### Phase56实证策略
- 完整双流前驱、真实源/墙时钟解耦：早期开度深、峰值更强时可补窄的同手快拳增量，不降低冷却。
- 原始绝对腕/肩与归一化相对坐标分开，结合连续近躯干回位/弱远腕与对侧真实动作，防止侧向暗光守架/高格挡误拳。
- 用真实可见脚尖/脚跟的短时物理支撑匹配（允许模型换侧但不填点）识别转步，避免把踢腿前移误判成跳再锁掉真踢；以完整真实视频、历史回归与实际游戏接触检验。
- 见 [REAL-VIDEO-PHASE56.md](REAL-VIDEO-PHASE56.md)。保留独立真人正式95%门槛与真Windows摄像头验收。

### 57：实际缺帧连续拳、脚尖支撑和同源模型对照
- 精确双时钟中的末峰前缺一次投递，不构造缺帧；要求三次真实深回位及最终世界+图像高置信强开度、绝对腕横行程与肩独立、实际对臂证据一致。完整五次观察的轻微首回位超门槛也只在后续深回收和强峰严密证实下窄放宽。
- 双足尖/脚跟双流支撑判定：脚尖近地、脚跟实际抬升和另一脚真实横扫，拒绝误跳不直接创造腿击，再由正常踢动作证据确认。真实时钟、原脚支撑及历史跳跃保护必需。
- 同一SHA视频和匹配PTS的Lite/Full及预冻结固定ROI对照；紧裁可能让手腕/脚跟消失，强模型也可能降低推理吞吐并产生其他误击。默认Lite不自动替换，保留校准实验能力。见 [第57轮验证](REAL-VIDEO-PHASE57.md) 与独立真人正式95%门槛。

### 58：普通伸展与姿态误归属、真实画面剪辑、非方形像素
- 双腕贴合/相互覆盖：只在实际低置信折臂、两腕确实靠近并连续持位、另一腕绝对位置稳定但其估计世界几何突变时拒绝同一波假伸展；同时清除对应静止侧的候选，不消耗真实攻击冷却或补帧。
- 同步下蹲/起身双臂：绝对画面腕和肩移动、双流深度/低位、真实时钟多帧共证，区分站起造成的相对肘开度、低位退回与真实拳击；画面边缘的低置信下摆不能仅凭肘角制造拳。
- 处理低位斜向剪辑：鼻、肩同时二维迁移，独立脸宽/眼鼻尺度和垂直鼻肩间隙矛盾，世界肩尺度变化共证，安全中断/re-warm，不把普通跳/闪避当新人物。
- 非方形视频SAR/DAR：浏览器展示尺寸与OpenCV编码尺寸可能不同，推理来源不应盲目视为相同。可选 `extract.py --display-aspect` 使用明确的SAR校正空间像素，保存相同源SHA、PTS和显示几何；默认不改变，严格正式发布门槛排除它，未来可扩展浏览器同源对照。详见 [第58轮](REAL-VIDEO-PHASE58.md)。

### 63：15FPS多人群数据与物理回位边界
- 单目估计世界深度并非直接测距。15FPS的四个真实连续样本中，肩腕相对轨迹、投影肘角、双腕同步假深度脉冲、真实髋部绑定与向内/向外回位可交叉否决非攻动作；不全局下调出拳灵敏度。近距离真身体直拳以跨身体的实际腕部旅行和连续伸肘/伸展为证明，不能由未证实的另一手候选阻断。见 [第63轮](REAL-VIDEO-PHASE63.md)。
- **新的优先验证候选：[UTD-MHAD](https://personal.utdallas.edu/~kehtar/UTD-MHAD.html)**，Chen、Jafari、Kehtarnavaz；原作者[论文](https://ieeexplore.ieee.org/abstract/document/7350781)称公开领域数据。8 位参与者、27 类动作、每类每人4次；传感器约30FPS，抽取AVI实测15FPS。已核CRC与SHA共128原始RGB文件，尚未推理。13正面拳击、18双手推、3挥手、6交叉抱臂可互相验证，不把 Kinect 深度或惯性设备输入游戏。只取所需 RGB 数据；同一人全部试次严格同组，预先指定 s1–s3 开发、s4–s8 未见验证。逐事件目视标注独立于模型；数据包含通用类别，不自动推断拳法、左右或每段拳数。
- [G3D 游戏动作数据集](https://videodatasets.org/G3D/)：单人10位、包含拳脚、防御，RGB/深度/骨骼同步。官网细节/下载暂无法取得，商用权限待核，尚未用其数据。
- [UCI Vicon Physical Action](https://archive.ics.uci.edu/dataset/214/vicon%2Bphysical%2Baction%2Bdata%2Bset)：CC BY 4.0，10位成年人的真实200Hz肘/腕/膝/踝标记轨迹。缺肩髋和真人RGB，只适合作为离线运动学参考，不补造关键点，不计入摄像头准确率。
- [CMU Motion Capture Database](https://mocap.cs.cmu.edu/)：允许商业产品中的动作使用、禁止直接转售数据；原始标记动作可丰富共享骨骼动画库与离线运动学测试，不作为单摄像头真人视频验收。

### 64：跨真人正面低帧率、前推与非攻辨别
- UTD-MHAD官方RGB三人48段开发、五人80段盲测严格隔离。原AVI为15FPS、官方右手挥手出现在原画面右侧，预先统一镜像归正；同一实际视频全身/半身裁切仅比较输入模式，不能冒充独立真人或坐姿。逐源PTS目视标注后才推理。
- 15FPS镜头正对出拳时，投影肘可能极折叠，世界深度估计也会饱和。三/四个连续真实样本独立验证主动手真实腕迹、伸肘及对侧收拳；第一拳另一臂从垂臂收护时，要求主动臂明显独立拉伸。只有已接受真拳依据两实测收回帧重新解锁，不全局降冷却。
- 双手前推需双侧实测伸展、相似深度和真实腕迹；弱准备仅暂时保留单臂证据，不能直接伤害。真实挥手与抱臂交叉/展开的动作凭腕轨迹、另一手持位及真实向外回收识别为非攻。详见 [第64轮](REAL-VIDEO-PHASE64.md)。

### Phase 65 new validated technique
- [C-MHAD official](https://personal.utdallas.edu/~kehtar/C-MHAD.html), [paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC7287800/): public-domain continuous laptop RGB, 12 participants; use standard official public Box HTTP range and original 15 FPS PTS. Three first-eight-second development excerpts now actually tested. Useful for casual waves, walking/turn and transitions; cannot count as positive boxing accuracy. UTD-MHAD further daily classes used, never touch heldout subjects before freeze.
- Neutral recovery of distant arms after capture watchdog; staged near-collinear frontal straight with actual opening/independent counterpart; evidenced curl/squat/cover/wave rejection. See REAL-VIDEO-PHASE65.md. Keep actual temporal evidence, do not infer from class labels or multiply ROI counts into people.

### 66：真源时间、近镜交替拳、同时上举与拍手
- 源时钟与浏览器投递时钟分开；15 FPS真实帧可不均匀到达，但不能伪造丢帧。仅在连续3/4次真实、源时间60–72ms，墙钟12–125ms且总差≤60ms时许可窄范围近镜证据。
- 近镜投影肘压缩时，实际腕轨迹、连续世界肘/伸展与另一手真实收回共证；已认可拳两次真实回收才重新解锁，保持冷却和普通伤害。篮球双臂同升、低位拍手、抱臂展开、旧候选归垂直休息需独立双路证据，不由动作类标签驱动。
- [DVIDS 504831](https://www.dvidshub.net/video/504831) 公共领域体育课程素材，固定ROI后两位可见人物、守架和垫靶遮挡压力，不能替代单人真实拳击或坐姿；新UTD开发日常负样本72段。详见 [第66轮](REAL-VIDEO-PHASE66.md)。

### 67：近镜回位、真实缺一投递、日常动作守门
- 近镜接受单击后才允许独立回位，横向与下行真实腕迹、对侧独立接近、源时钟连续；深度估计饱和不凭空补腕。15fps确有一个双倍源间隔时，只对严格独立腕/肘/伸展证据特例开放，不插值或普遍降阈值。
- 真实双臂上举、交叉球类动作、拍手、长臂起身、单臂向上折叠后高弧回落、挥手远离及双方垂臂转身：实际画面物理轨迹验证，保留格挡闪避，不使用动作标签驱动。参考 [第67轮](REAL-VIDEO-PHASE67.md)。
- 新C-M三位可见不同开发参与者连续走动/挥手，UTD同3人新71原RGB；DVIDS公开成人运动教练/球/负重/跳绳压力验证，仍需更多清晰独立单人拳脚及真坐姿和Windows实际测试。

### Phase 88：真实背景运动作为单镜头相机平移证据（研究储备，未上线）
已在合法授权 Evworo 真实拳架录像上验证低分辨率灰度背景块匹配的可行性：两个误跳时段六组连续源帧对分别188/189、207/209背景匹配内点，第一段背景垂直平移 -0.04167 图像高度，真实识别髋点移动 -0.04205，第二段背景 -0.046875、髋点 -0.03243。切镜弓步无一致匹配。不要把人体整体平移当作镜头平移证据；后续应依据与实际推理相同的像素快照，排除人体区域，以高纹理块、歧义拒绝和鲁棒中位数估计相机运动，来源时间和实际交付时间一致、相邻观测有连续性时才允许累积；失去跟踪、切镜、背景不足等立即失效，不能补帧。先验证真实跳跃与移动摄像头下真实跳跃的区别，只有充分证据时在全身小跳判定中否决特定误跳，不改其他动作、画面定位或上半身识别。需要验证浏览器实际延迟、CPU/内存、低FPS、Windows摄像头。未达到95%发布验证指标。

新增真实场景：墙面俯卧撑（固定手腕而躯干后移）上半身错误左拳实际造成8点伤害。优先研究独立手腕及手指端稳定与相对肩部运动的复合证据，不能简单根据相对距离变化标出拳，亦不可一律禁止图像空间位移小的真实正面快拳。

### Phase 89：固定手腕与人体移动分离（已修复窄路径）
墙面俯卧撑实际源中指尖/手腕几乎固定，肩部、肘部和头部移离支撑点时产生错误相对伸展。新增上半身专用实测手腕及手指端点、斜侧姿、另一腕肘低可信、连续真实源时间、共同躯干移动与两表示关节开合的复合否决，限定最终直拳接纳。不能一律禁止低投影位移或单手侧向真实拳；当前同真实输入两次错误拳归零，实战8点错误伤害归零。
背景运动研究第88轮已验证真实误跳背景运动，第89轮补充3次实际真分腿跳正控制：背景一致运动为0，但髋点垂直上升0.06281/0.15869/0.11470图像高度。抱膝跳背景不可靠，必须返回未知而不是零位移。下一步在相机移动下的实际真跳、低FPS中验证，并在真实摄像头取帧/worker路径绑定同一像素时间戳，作为小跳判定窄否决证据；不做硬件依赖、不影响上半身或其它动作，不更改原始人体坐标。目前未上线相机运动算法。

### Phase 90 / V78: static palm correction and moving-camera research
A source-timed, ordinary upper straight-punch gate can separately disambiguate static palm relocalization from the moving torso on a fixed wrist (V77). Actual CDC source 1636ms has a persistently flexed projected elbow (45.9→43.4°), almost still head/shoulder, fingertip upright, weak far arm, a joint wrist/index downward correction and partial recovery, and an apparent world-only elbow/reach/depth increase. Use the paired image/world proof, never low image travel or weak opposite wrist alone. V78 strictly scopes the veto to a final straight acceptance with live source/wall continuity, and does not enforce a general cooldown or suppress other modes/actions. Actual game replay and independent same-input regressions are the release gate for changes to this filter.
Moving-camera true-jump validation: phase90 screened DVIDS487254 jumping jacks (moving framing, foreground obstruction, cropped feet) and DVIDS590254 rope exercise (cropped feet). Neither provides a valid identity-resolved full-body airborne positive with reliable background. Keep camera pan compensation offline until visible feet, identified person, actual moving-camera evidence and same inference pixels are available. Previously measured stationary true jumps and abstention with insufficient background remain valid. Do not use group exercise or edited slow motion as independent accuracy proof.

Phase90 external research: [FightFlow](https://github.com/krishmula/fightflow) reports real video-level held-out Pose-LSTM macro-F1 0.682; clip-level leakage inflated scores up to 0.933. Prioritize identity/video separation, angular velocity and causal shoulder-relative arm trajectories. Do not directly use a centered offline window that needs post-peak frames for responsive gameplay. [BoxingVI](https://github.com/Bikudebug/BoxingVI/blob/main/README.md) provides an annotation/tracking methodology with six punch classes and actor-separated sets; its raw YouTube/commercial reuse rights and FightFlow assets are not verified. Treat both as research references, not imported data/code. Future causal shadow scorer should measure event P/R/F1 and action latency without replacing current production rules before independent validation.

### Phase 91 / V79: observed prone arm transport, both profiles
When a whole-body pose is reliably measured prone, the shoulders/hips are nearly horizontal in image and world, nose below shoulders, same-side trusted knee/ankle/heel point rearward, and wrist runs along hip with the index changing projection, apparent monocular arm extension can be a floor exercise rather than a strike. The new source-time sequence veto is scoped to ordinary straight acceptance only. Upper mode still does not require feet or hips; absence of those optional landmarks means this exclusion evidence is unavailable. A verified prone same-motion continuation renews on current real observations and resets on contradictory/missing joints or broken timing; do not simply postpone the false strike or fill missing motion. Earlier delayed variants motivated continuation. Native/actual-browser source replays, true action controls and physical camera tests remain separate.
Phase91 source expansion: three different exercise clips reveal residual false attacks when the near-side shoe is less confident or the primary body is cropped. Do not reduce confidence thresholds merely to reproduce a benchmark; identify actual contact/damage and design measured evidence around optional visible pose, true game-domain controls, and source continuity. Further moving-camera source leads: NaBUru38 CC BY-SA4.0 2019 high jump clips 01/02 (see phase91 manifest); visual screening shows real moving view and airborne athlete, but the athlete is small and identity/foot clearance require validated ROI/primary tracking before treating as positive. Camera compensation remains offline.

### Phase92 / V80: measured reclined knee and new static-supine arm residual
Dual-stream temporal negative proof only at metric knee emission, current torso/thigh/shin and visible stable feet, no new readiness rule or upper obligation. Three actual 176-observation old replays zero damage; real Muay knee 14HP retained. Exact replay all previous 562 reports except three intended targets; no change across 133 valid fresh recordings. New floor negative 551841 shows stationary arm false punches in both modes with 8HP game harm on real raise clips. Distinguish static supine arm from prone low-confidence/crop residual; do not extrapolate missing wrist/leg data or lower confidence globally. See REAL-VIDEO-PHASE92*.md.

### Phase93 / V81: measured reclined stationary wrist proof
Current dual-stream torso, credible legs and headward projected arm plus measured still wrist/elbow/fingertip; 5 actual observations >=125ms establish proof. Short measured continuation through actual wall delay/index relocalization with present anatomy and anchored still arm; no generalized missing joints or cooldown. Sixteen actual 551841 replays zero harm, all 25 prior protected, 23 history + 23 new same-input false punches removed (one actor repeated). Distinct 1031653 low prone still 16/8HP at actual game entry despite no new regression. Next investigate dynamic prone arm transport and trustworthy lower confidence without globally lowering requirements. New sources three PD fitness videos plus prior sports; earlier 757660 has restricted material notice, not reused; historic numeric only, no release dataset credit.

### Phase94 / V82: separate measured low-angle prone transport
Current strongly reliable torso/head/arm plus repeatedly observed medium-confidence ipsilateral rear leg and occluded far leg. No global confidence reduction; keep V79 strongly tracked family separate. Actual strict temporal proof + short explicit measured continuation through return, also vetoes same-side hook/uppercut label switching. 10 old target game replays zero harm, all41 prior retained, 15 historical and net5 fresh raw errors reduced. New independent timing of same actor upper still actual16HP (2503/4271), so do not claim universal fix. Multi-person coach occlusion and side/crop actors also show real harm. See Phase94 report and new-actual-residuals numeric evidence. 95% independent requirement remains.

## Phase 95 / V83: dual-stream prone continuation and opt-in primary-target stress
Strict low-prone proof remains unchanged. Current projected rear-leg foreshortening may coexist with stable measured metric axial extension; only anchored same-side low-prone continuation may use bounded near leg lateral allowance. Two actual false punches at 2503/4271ms removed (16HP→0), 681/682 historical audit files identical, 52 expected actual game protections pass. See REAL-VIDEO-PHASE95*.md.
New ring/coach/gear fitting actual clips are identity/occlusion stress, not positive release labels. Existing optional primary target capture: selected multimodal inputs suppress some raw gear/coach actions but can eliminate readiness and add CPU median inference cost (~20→32ms). Do not enable by default until subject selection truth and real positive recall demonstrate benefit. Next test 845607 actual ~60FPS source intervals (16–17ms vs current strict 22ms), diagonal torso and verified near leg separately from moderate-low family; no fabricated joints, broad veto, or repeated-crop inflation. Official 95% target remains unmet.

## Phase 96 / V84: actual fast-source prone transport and positive-recall gap
Separate proof for dense real high-FPS planted/raised rear-leg posture, requiring current dual-coordinate measured joint confidence and effective source duration. Same-side arm gating only; no global threshold change or mandatory legs for ordinary upper mode. Strict anchor and current geometry for bounded continuation; reject retiming/missing joints. 11 historical reports remove22 false events; 11 actual target cases zero contacts/damage (24/20/28HP prior), all 63 expected protections pass. New fresh same-input four errors removed in two runs. See REAL-VIDEO-PHASE96*.md.
New 725446 / 695515 / 825278 ordinary fitness samples are cross-person/occlusion counterexamples; actual retained errors remain. 154423 prior broad upper 39/42 misses had some ready, 35 fully ready. Investigate exact real positive temporal mechanics rather than loosening readiness or raw attack thresholds. Separate release-grade independent per-action metrics; 95% not met.

## Phase 97 / V85：近景跟踪回位预约与首拳召回
- 真实15FPS近景中手短时越界、重新入镜，旧逻辑可能在恢复可见后仍要求静止回位；局部真实双坐标三样本证据可仅解除已通过仲裁的首拳预约。避免全局敏感度、插帧或放宽已接受动作的冷却保护。
- 目标与镜像事前视觉标注，实际游戏独立真实校准验证0.800s新增8HP，2.400s旧8HP保留。历史4368/764只新增同一目标30事件；新134/134有效，3个相同输入首拳恢复。只算可重复验证的缺陷修复，不算独立精确率。
- 1000995与1032969官方公有领域视频提供成人近/远,多人遮挡,暗光和原60FPS时序的视觉实验；记录实际源PTS，先冻结不完整宽窗，不能猜测目标身份或把重复镜像算独立。见 docs/REAL-VIDEO-PHASE97-ZH.md。
- 本轮隔离并发本地测试Vite缓存，避免依赖缓存互相刷新；启动失败留档，不算有效执行。没有改实际识别测试逻辑。

## Phase 98 / V86：手释放俯卧、近摄像头遮挡和真拳召回
- ProneReleaseArm区分真实同侧后腿后伸/斜伸、强近景水平躯干且腿在画外、近静止真实腕肘指。五个实际源时序和当前双坐标证明，短暂回位仅在已验证锚点及真实当前几何匹配时续接，不能用模型外推的画外腿。实际74HP误伤归零，保护旧真拳；新交付同一演员仍有误伤迟发，继续验证，不冒充彻底修复。
- 新416532成年Airman近镜头真拳全部漏判的诊断（五段视觉窗，首窗观测短且肘几何塌陷，后续腕置信度低）。原30FPS有37/105相邻灰度像素差<1，不等同独立有效运动观测。实际lite/full都无拳，比盲目提高模型规格更值得先解决真实可见性、机位引导、短轨证据与有边界的双坐标时序。保留可见性安全阈值，不能猜测遮挡手。详见docs/REAL-VIDEO-PHASE98-ZH.md。

## Phase 99 / V87：极近镜头可见短首拳、真实预检回位预约、独立时间
- 三实际观测、真实源28–40ms和墙钟一致，双腕肘高可信、肩宽极近、明确活跃拳开肘向前、对侧投影紧凑，当前端点确认；只有特定实际攻击可以通过较短手臂暖机，不是通用就绪或降低普通阈值。预检watchdog造成returnRequired=true时只在已接受具备独立实测证据的攻击后释放，不绕过已用手/冷却。真实两份交付0→8HP，历史4647只加入同一真实目标2事件。
- 新实际采集和镜像仍时常缺少证据或手关联塌陷，同输入162次无变化，不能靠重复素材宣布普遍成功。机位指导应独立于攻击分数：极近肩宽、画幅截断、腕肘缺失应提醒后退/调整相机（不应把几何误差当出拳）。新正面演员和女性拳击数据加深召回诊断。
- 新1015471真实全身预检后两手returnRequired一直true，虽全局ready并双手跟踪113次，直接浏览器有5回调，实际游戏全零。逐帧实际明确3437–3537左拳，其余两次原始可能左右错、两次守卫动作不明确；后续先修正明确正例、不要把全部原始回调放行。见docs/REAL-VIDEO-PHASE99-ZH.md。

## Phase 100 / V88：全身真实预检后回位预约与正确侧拳恢复
- 全身模式与半身模式的手臂预约独立。真实远景演员在独立校准及watchdog后，双腕虽已稳定跟踪、全局就绪，原始Z仍永久在肩前，旧回位预约无法通过普通静止条件。不能直接放开所有原始回调（部分左右侧错误或仅抬手）。
- V88仅允许三连续真实观测、源28–40ms与墙钟相符的可见高可信两臂证据：同侧真实腕相对肩横移，世界肘与投影肘从折叠到明确打开，另一拳仍折叠且未同向伸展。限定远景普通全身、当前正常证据已确认punch、两脚/躯干正常且无腿动作预约、未用手、无冷却冲突及双手推。只在被最终接受的拳之后清除该侧跟踪预约，保留剩余动作过滤器。不是通用松绑。
- 1015471原源视觉明确3437–3537ms左拳，最终3470ms实战命中，四份独立交付时序（两旧、两新重新识别；同一演员同一动作）在独立真实预检后均由0→8HP，NPC55→47。未把新捕捉的同一动作当作四个独立真人。下一步研究1969–2069ms明确左拳的另一手世界几何也伸展造成错误侧/双手竞争、834–968ms右手横扫误左；根据投影独立轨迹和新真人控制，不应接受不明确的434/3804守卫抬手。
- 数据源恢复需保留原始时间戳和实际SHA：新剪辑重新编码与历史字节若不同明确记新输入，即使PTS相同也不能宣称完全相同。旧官方运动素材935618/851370/149230补充未测区间，新122561多人比赛远景仅用于遮挡压力，不作为准确率正例。仍需实际独立正面/侧面出拳、踢腿、高可信静止负例与Windows物理摄像头，按人/视频分组避免重复泄漏。

## Phase 101 / V89：暗光站姿双手回拳架与误勾拳
- 新真实24Hz暗光站姿（943775，低位双手逐渐抬回拳架）旧判左勾拳2794ms，独立真实预检后实际误伤14HP，V89归零。八个连续观测（源39–44ms且总280–307ms、墙钟一致），两臂可信、肩宽变化有限，候选腕仍低位、投影与世界肘长伸且形态小变、先内转再回摆而相对肩横向偏移小；对侧真实腕上移、两个深度都前移。只在上半身近景最终hook接受时否决，不能伪造帧或使用未来折叠姿态，不泛化到低位所有拳、腿、推及全身。1实测目标、965其它实际侧窗、200扰动、3200恶劣反例。4991历史仅删除此误攻，原有正确动作不变。
- 新素材935534（公开B-roll新成人，前240秒视频流），前近景同一左拳1168和1293被误判为左右两次击中，右拳实际仍守在脸边。V88/V89同输入真实游戏16HP，下一轮重点校验1293错误侧（右手原始投影腕1251→1293几乎不动、世界深度变化/肘角重新定位，先前左手1168已命中）；不能禁止真实左右连拳。当前实际诊断见本轮下一目标，不把过近裁剪、模型错误当作真实第二击。
- 旧935618半身漏判并非统一回位预约：真正右拳751附近仍锁定且无可用证据，第二左拳1251–1335另外两臂证据竞争，均未在真实游戏命中；全身对应两击16HP保持。现有候选不能直接全部放行。需镜头实际侧/腕肘可见性和透视、竞争比较、独立正例与普通控制进一步验证。

## Phase 114 / V102：支撑掌与真实主动拳的区别
- 单镜头世界坐标是模型估计而非独立传感器。把肩膀升降从腕部投影变化中拆出来，并联合掌指方向、肘/腕三维估计、置信度以及实际帧时间；可识别支撑掌接近固定、垂直悬臂随身体移动、地面低腕滑动等普通运动，不应把相对伸展直接当拳击。
- 只在最终单侧拳/上勾候选中否决已证明的普通动作，清理该侧旧关联而不增加冷却时间。仅过滤、不清关联曾让一次误攻延后到2033ms；这是后续识别优化需要检查的典型延迟误判。
- 三至多帧有界历史，不强迫半身模式识别髋腿；严守实际源时钟、缺失/断源重置以及有限值。近地侧滑谓词仍依赖明确画面下部证据，未来可研究与身体无关的可靠地面和支撑姿态估计，但不能假定任意机位都存在可见平地。
- 939240同一个成年人四个真实浏览器交付，344帧，48HP→0；6次识别候选删除，旧6622份有效回放无新增，保留所有原就绪结果。合成镜像、尺度及重复演员不是独立准确率。见 [第114轮](REAL-VIDEO-PHASE114-ZH.md)。
- **多人体裁剪实验的额外混杂因素：** 当前 package-lock 精确 MediaPipe tasks-vision 0.10.35，且生产 `MediaPipePoseAdapter` 默认 `VIDEO + numPoses=1`，实验主目标使用2。已核对官方 [v0.10.35 PoseLandmarker graph](https://github.com/google-ai-edge/mediapipe/blob/v0.10.35/mediapipe/tasks/cc/vision/pose_landmarker/pose_landmarker_graph.cc#L300-L375)：单人流式分支才启用内置骨架平滑，且检测器是否跳过由上帧人数和最大目标数决定。因此此前多人模式漏真拳可能包含模型平滑/追踪/帧率混杂，不能全归因于我们的目标锁定。下一步在相同原始 PTS 上分离全图 VIDEO、固定手工目标裁剪、动态裁剪；仅离线小窗口用 IMAGE 对照，记录骨架缺失、目标切换、进入游戏后的拒绝/恢复，裁剪坐标重映射到源图再计算速度。静止手在移动 ROI 时源图位置应不变；必须额外测开打后旁人穿越和真实高踢裁剪范围。此为已查源码、未实测的新诊断计划，不改默认，也不把重复裁剪当准确率。

## Phase 115 / V103：高处支撑脚与真正膝击的区别

单目世界坐标以人体为参考；髋下降时，固定在台阶上的脚和膝相对髋会变高，即使该脚完全没有攻击。低频捕捉还可能在下台阶时把左右腿错配；这不能直接作为膝击证据。

- 仅全身模式增加候选级 `ElevatedSupportKnee`：使用真实源时间与交付时间的连续性，匹配双脚脚踝、脚跟、脚尖并检查髋和另一脚下移；允许稳定脚掌局部脚尖变化，但其它帧必须交叉支持。
- 10Hz 的同一真实视频出现标签互换时，必须同时匹配高、低两个脚的位置，不能仅按高膝或脚间距屏蔽。
- 只撤销有反证的 metric knee 候选，不改半身、不影响正常跳跃/踢腿路径，不增加全局蓄力/冷却时间，不用缺失点推断落地。
- 局限：没有深度相机或外部接触传感器，不能证明真实三维接触。仍须在不同体型、背景、台阶高度、视角、真实主动膝击以及快速收腿时测试。5个测量窗口均来自同一真人视频的3种帧率，不代表5个独立演员。

## Phase 116 / V104：物理支撑生命周期、远处真实拳架

- 摄像头刚接入时已经踩在台阶上的一条腿，不能只因保持膝高而自动出膝。要求从一段真实有效源观察开始，两只完整脚、膝及髋在分层位置持续近乎静止；仅否决这时的 metric knee 候选。不是全局禁止保持高膝，也不增加冷却。
- 对已证实的持续支撑，错误候选应消耗该物理蓄腿阶段、保留正常回位生命周期，但不消耗真实攻击计时。否则清空全部 phase 会在同一支撑静止姿态重复蓄腿，造成误伤延迟。新增的鞋跟容差仍须踝/脚尖/低脚等独立证据。
- 远处弱置信、双肩及另一手接近固定、肘在图像中几乎折叠到零度且腕仅向下移动，而估计深度后退，这类事件不能形成可信的摆拳。在原有观测非攻击 reservation 上消耗该非攻击轨迹、保留回位，不因清空全部关联而延迟误拳。
- 远处正面拳架不一定满足旧的回位质量判定。通过4个连续真实样本验证双臂高置信、3D弯肘、近脸收拢的两手、至少一手靠高处和双肩/原始腕的稳定性，才解除回位预约；不直接得分。过宽版本曾误将真实膝击的准备手势当成拳（8HP），因此缩紧到有独立守势证据并按原样复测其零误拳。快速主动膝仍需下一轮增强，不以原始识别代替真实游戏接触。同一演员不同片段不算多位独立人。

### Phase 144：独立真人验证与时序识别（保留方案）
- [FightFlow](https://github.com/krishmula/fightflow) 的作者报告，以视频组隔离后，其 MediaPipe 时序 LSTM 宏 F1 只有 0.682，而不隔离剪辑时模型分数最高 0.933。这是数据泄漏风险的实际案例，不是本游戏的测量结果。借鉴分组验证、肘角时间变化、手腕相对肩膀和头部的时序速度；不复制其需峰值后帧的双向离线分类器到实时出拳路径。实时推断应只用当前和过去可靠源帧；若引入小型因果序列模型，应先冻结人级独立测试，再和当前规则识别的延迟/召回/误攻对照。该项目视频源及商业授权尚未验证，不下载或复用其数据。
- [G3Di](https://videodatasets.org/G3D/G3Di.html) 检索摘要列有格斗游戏动作与 RGB、深度和骨架模态；原始页面本轮无法打开，素材授权、参与者及独立性未核实，不纳入精度分数或下载。

### Phase 145：独立真实样本来源筛选
- [KTH Action Database](https://www.csc.kth.se/cvap/actions/) 官方说明有25位参与者、多种日常运动及 boxing，但仅允许非商业用途，且公开像素160×120；不用于本游戏产品验证或训练。[REHAB24-6](https://zenodo.org/records/13305826) 有10位同意公开的参与者和RGB视频/重复动作标注，但同样明确仅学术/非营利研究，不下载。[QEVD](https://www.qualcomm.com/developer/software/qevd-dataset) 需要研究用途协议；不擅自同意或使用。[G3D](https://videodatasets.org/G3D/G3D.html) 检索摘要有10位受试者的单人游戏动作、RGB/深度/骨骼，但原站无法直接访问，授权与独立身份未核实，不纳入成绩。
- 可落地的最终验收：沿用游戏现有动作对照台与 ValidationCollection 的本地匿名骨架导出，真实摄像头应由自愿成年人完成按人隔离的动作脚本；原始影像需参与者单独同意并本地保留供独立人工事件标注。对于任一模态/动作，至少5个独立受试者、100个冻结时间窗的精确事件；同时单独记录不少于20个独立普通活动主体的就绪覆盖率和误攻击率。既有视频与调参试验一律不得进入最终留出集。不要将追踪暂停等同识别成功，也不将raw层命中等同实际游戏接触。当前云端无法替代真实Windows摄像头验收。

### Phase 147：从实际画面时间到命中时间（保留方案）
- 同一 935618 正面组合拳，原宽构图已恢复292ms首击，居中裁剪在125ms发生相机镜头变化、肩宽从约0.14到0.24；167–292ms能看到双肩下移，候选腕有独立向内/向前伸展，另一侧也随镜头发生变化。居中输入在626ms出现待确认拳，876ms才触发，1293ms另有正确命中。不能通过复制宽景阈值或移动旧冻结宽窗让统计变好。原始视频复核提示有多个实际出拳，原两个宽窗可能不足。下一步先按原视频PTS独立重标注出拳启动、实际峰值、回位与左右侧（区分镜像），另保留旧窗成绩；量化识别延迟、游戏接受延迟、动画击中延迟和重复触发，找到真实用户手感损失的阶段。观察与诊断证据见第147轮 `p147-center-timing-lead.json`。
- 对每个已接受动作，保持事件源时间及接受时间独立，当前帧和历史观测才可用；不能通过未来帧提前触发或抹平延迟。对低帧和跳帧保留真实源时钟，真实相机裁剪/镜头切换造成的身体尺度跳变，应独立作为连续性与可见性问题处理。
- [Pexels 官方条款](https://www.pexels.com/terms-of-service/) 与[使用说明](https://help.pexels.com/hc/en-us/articles/900005880463-What-are-the-Terms-and-Conditions/) 对未经授权的机器学习数据提取与评估使用有限制，不能把普通可商用素材许可等同模型验证许可，不下载。优先自愿成人真实摄像头和明确可授权的独立来源。

## Phase 148: camera-local vs fight-world transform
Separate preview mirroring, anatomical skeletal coordinates, fighter root facing and actual hit/FX world coordinates. The production candidate uses opponent-facing ±90° for the lateral arena, preserves pose twist and anatomical limb side, and locks the intended target depth for the duration of each attack. Keep guard/dodge/contact and a fixed target-at-telegraph test; don't chase a dodging player with an already-launched fist. If later arena geometry becomes free 3D, calculate heading from opponent position only at appropriate state boundaries; keep camera visuals independent of skeletal and combat authority. Do not change the current input model or thresholds just to adjust rendering.

## Phase 149: actual-game evidence versus raw detector
Compare recognition, readiness, attack admission and contact separately. A source-window partial recovery is not population precision or recall. Keep strict independent actor holdouts and source rights/provenance; retain fixed labels and separate same-actor crop/cadence variants. Do not infer missing joints from interpolation for attack admission.

## Phase 150: data selection and sparse positive/negative separation
Distinct adult participants, frontal/side/crop variants and full/upper modes must retain actor group assignments. Search for rights-cleared adult sport video; exclude noncommercial youth collections and datasets with unclear media provenance. Freeze broad times and family before inference; separate visually exact labels from multiperson exploratory tracking. At irregular cadence do not create synthetic observations or lower the global return safety; any experimental earlier-geometry veto must use genuine previous measured frames only and must not grant an attack. A future learned temporal model must be evaluated on actor-disjoint held-out, time-localized real labels, not clip-mixed splits or training accuracy.

## Phase 151 V142 — final

Final V142: 633/633 retained historical actual cases exactly preserved. Three strict target fixes /162 actual observations: 24+14+32 false HP removed and one real left high kick recovered; Carole three contacts each 16 HP. Old 7315 raw 7312 exact, only the 3 intended deltas (five false attacks removed, one true kick restored, ready unchanged). Native/thin 1516 exact, 7700 random exact, unit/Python/build/10 browser+20 diverse synthetic pass. Added camera local-to-arena geometry test in both profiles. The fast regression harness reuses only browser/server process, new isolated context and same observed frames/clock/assertions; tested 12/12 exact against the original harness. Fresh 10 complete mode deliveries of 12 planned, 35 attempts, 4 source variants omitted due invalid delivery; 450 obs, 9 exploratory; majority-ready ordinary 1/1 clear, residual 0HP, 0/0 broad windows matched. Added 1 unchanged new protection cases, cumulative 637/58991. New raw 10 unchanged. V143 isolated; no independent 95% or physical Windows camera claim.

## Phase 152 V143 — final

Final V143: 636/636 retained historical actual cases exact. One explicitly replaced grey pad partial case passed strict four hits /56 actual obs, 8HP restored. Old 7325 raw 7324 exact, only one intended extra punch, readiness unchanged. Native/thin 1516 exact, 7700 random exact, 100 arm-evidence fixture entries, unit/Python/build/10 browser+20 diverse synthetic pass. Fresh UW IOM 3 distinct coded adult subjects, 18/18 modes, 20 capture attempts, 728 delivered observations; majority-ready ordinary 7/9 clear, 8 residual false damage; distinct ready/clear adult subjects full 2/3, upper 2/3. Added 16 unchanged protection cases, cumulative 653/59635. New raw 18 unchanged. Standing ordinary development set, not independent seated certification or global 95% accuracy. Subsequent isolated green V144 same actor recovers two true hits, not merged.

## Phase 153 V144 — final
Final V144: 652/652 retained historical actual cases exact. One explicitly replaced green partial case passed strict three right straights over 54 actual observations, 16HP true restored; prior 03 full ordinary false uppercut cleared (42 observations, no recognition/contact/damage). Old 7343 raw 7341 exact, two intended changed runs (two genuine new punches, one false uppercut removed, readiness unchanged). Native/thin 1516 exact, 7700 random exact, 102 arm fixtures, units, Python, build, 10 browser and 20 diverse synthetic pass. Fresh UW IOM three coded adult development subjects 04–06, 18/18 modes, 23 capture attempts, 1058 delivered observations; majority-ready 7/11 clear, 52 residual false HP; per distinct ready/clear subjects full 0/3, upper 2/2. Added 12 new unchanged cases; cumulative 666/60390. Raw fresh 18 exact. Standing ordinary development set, not independent seated certification or >=95% release accuracy. V145 isolated upper box-placement false 8HP cleared, not formal. No physical Windows webcam verified.

## Phase 154 V145 — final
Final V145: 666/666 retained historical actual cases exact. Seven strict corrected ordinary cases (387 actual observations) now zero recognitions, contacts and damage, 60HP removed. No protected old case removed. 7361 old raw, 7354 exact only seven intended erroneous attacks removed; no added attack or readiness changes. KARD previous 12 actual and 12 raw exact, all six seated transitions cleared (628 actual, 610 ready) newly protected. 1516 native/thin exact, 7700 random exact,104 arm fixtures, units, Python, build, 10 browser and 20 diverse synthetic pass. Fresh development UW07–10, KARD04–05 and one adult sports source, 36 valid modes, 44 capture attempts, 2513 actual observations; majority-ready ordinary 17/20 clear, 32 false HP. New unchanged protection 22; cumulative 701/62940. Fresh raw 56 exact. Broad leg/sport source windows are exploratory, not exact per-action combat labels or independent >=95% release accuracy. No physical Windows webcam verified.

## Phase 155 follow-on: measured rearm, not a lower global threshold

The current candidate preserves the two actual DVIDS 592265 bag-boxing deliveries exactly (same adult, two crop views, 175 observations): wide 85 observations / zero contacts, tighter crop 90 observations / two contacts. In the wide view, the arm evidence reported 13 left and two right canHit frames, all tracked and outside cooldown, but all per-arm returnRequired flags remained set. The tighter view had 8 left and 5 right canHit frames under the same return requirement; the two accepted contacts occur outside some of those sample times. This is a concrete recognition/admission investigation, not a new precision score.

Keep the game rules and shared animation model separate from half/full recognition. For the next iteration, inspect the exact preflight, actual source timestamps, hand/elbow visibility and raw shoulder-relative trajectory. Re-arm only on observed physical return or a separately verified short strike pulse after tracking reacquisition, not merely an eligible landmark estimate or a guessed missing hand. Compare both crop views and protected true punches, all known guard/ordinary movement negatives and actual camera frame loss. Report separate per-action precision/recall and subject-level held-out metrics before release.

Source split caution: UTD-MHAD development remains s1–s3, heldout s4–s8. The latest rediscovery was not new participants; previously downloaded unreviewed s4 bytes must not be used for tuning or credited. RGB-NHG dev p01–p05 provides ordinary partial-framing stress, not full-body or independent ready-negative certification.

RGB-NHG camera framing evidence: two genuine cropped ordinary-source full-profile deliveries went globally ready 19/22 (p01 wave, torso only) and 16/19 (p04 raised hand, feet and face out of crop). In every ready frame the projected ankles were below the image bounds (p01 mean confidence .09/.11; p04 .31/.27), and p04's extrapolated nose was above the frame at high detector confidence. The existing CameraFraming policy deliberately retains arm input for temporary loss of legs and provides a leg hint. Next separate initial full-body entry readiness (stable observed in-frame legs) from during-fight arm-only degraded recovery; do not claim that kicks or jumps are ready without visible legs. Retain separate upper-body mode, avoid interrupting a genuinely framed player for one transient occlusion, and verify at least the two exact crop inputs plus established full-body controls.

The complete game replay uses a separate valid preflight, so the above crop traces prove degraded framing readiness, not cold-start admission. The current UI explicitly allows entering temporarily without leg moves. Keep a deliberate arm-only option, distinguish actual full-leg readiness in camera setup and tutorial, and measure cold-start separately through CameraEntryGate (including reset after subject loss).

## Phase 155 V146 — final
Final V146: 701/701 retained prior actual game cases exact; seven separately corrected real ordinary cases (438 actual observations), all zero recognitions, contacts and damage, eight false events/32 HP eliminated. No previously protected case removed. 7429 historical raw runs: 7422 exact, seven changed runs only the eight expected attack deletions, readiness identical. 1516 native/thinned traces exact; 7700 random cases exact; 105 arm fixture entries (1600 matching and 19200 adverse extra), motion/solo/continuity/pose-lab, Python, build, ten browser scenarios and twenty synthetic diversity scenarios. New RGB-NHG partial-framing wave stress: 8 valid modes, 211 actual observations, 3/3 majority-ready ordinary modes clear, 0 false HP; 8 new protections. Only selected adult development participants, no heldout accuracy. Cumulative protection 716/63589. Independent per-action >=95% and actual Windows physical webcam remain unverified.

## Phase 156 V147 — final
Formal V147: 715/715 retained old cases exact, one named partial case 935618 ring frontal five wide upper replaced by verified stronger five-hit sequence, restored one visually reviewed rising-arm strike (uppercut_right 1210, +16HP, 32→48HP), the original four contacts unchanged time/damage. 7437 historical raw runs,7436 exact, one solely expected addition, readiness identical. No previously protected case silently removed. 1516 native/thin exact,7700 random exact,106 arm entries incl 240 matching/3360 adverse, motion/solo/continuity/pose-lab, Python/build,10 browser/20 synthetic. Cold setup 2 actual crop clips/41 observations,35 ready frames in base and candidate; explicit arm-only CTA and leg-unavailable status, zero contacts/damage/clock, 2 actual full/upper positive controls. New ordinary actual samples 13 valid modes, 502 observations, 3/3 majority-ready clear, 0 false HP, 13 new protections. Seated adult coach and RGB-NHG partial-framing ordinary gestures; not independent release metric. Cumulative 729/64091. Independent >=95% and physical Windows camera unverified.

## Phase 157 V148 — final
Formal V148: 728/728 retained actual cases exact; one named prior centered one-hit partial explicitly replaced by verified two-hit, and one new wide two-hit sequence. Same source two views, real second right punches at 3295 and 3253 (+8 HP each) with previous left contacts 2711,2836 unchanged. 7450 historical raw, 7448 exact, only 2 expected additions, readiness unchanged. 1516 native/thin exact,7700 random exact after correcting only old world-axis dodge follow measurement to local heading (original threshold retained). 107 arm entries incl 480 matching/6720 adverse, motion/solo/continuity/pose-lab/Python/build/10browser/20 synthetic. Camera local lateral displacement rotated by arena yaw; anatomical sides preserved. Local quaternion applies pitch and roll before heading. 35 targeted actual controls exact plus 728 history; user seated auto-footwork and explicit movement controls unchanged, this is visual retarget. New genuine-video modes: 20 valid, 982 observations; majority-ready ordinary negatives 6/7 clear, 38 false HP; broad sport windows 0/2 matched; 13 new protections. Head-only cold setup 3 real cases/153 observations, 52 raw ready but actual UI 0 ready, 153 correction frames, 0 contact/damage/clock. Not independent release metric. Cumulative 743/64740. Independent >=95% and physical Windows camera unverified.

## Phase 158 V149 — final
Formal V149: 742/742 retained actual cases exact; one named prior centered four-contact partial explicitly replaced by strict five-contact, with new right straight at 2920 ms +8HP. 7470 historical raw, only one expected change, readiness unchanged. 1516 native/thin exact, 7700 random exact, 108 arm entries, 10 browser and 20 synthetic. Camera-local 90-degree mapping retained. New genuine-video modes: 16 valid, 826 observations; majority-ready ordinary negatives 9/10 clear, 16 false HP; 15 new protections. Not independent release metric. Cumulative 758/65517. Independent >=95% and physical Windows camera unverified.

## Phase 159 V152 — final
Formal combined V150–V152: 758/758 retained actual cases exact; 4 strict targets (125 observed) correct two same-actor frontal kick subtypes knee_left→kick_left at 751 ms, 14→16HP each, and remove four false attacks across two adults' ordinary gestures (38+16HP→0). 7486 historical raw, only four expected changed runs, readiness unchanged. 1516 native/thin exact, 7700 random exact, 111 arm entries, 10 browser and 20 synthetic. Camera-local 90-degree mapping retained. New real-video modes: 26 valid, 1208 observations; majority-ready ordinary gesture clips 4/6 clear, ordinary+upper-leg-only false HP 30; broad development target windows 3/7, 11 new protections. Not independent release accuracy. Cumulative 773/66175. Independent >=95% and physical Windows camera unverified.

## Phase 160 V156 — final
Formal V153–V156: 773/773 retained actual cases exact; 4 strict targets (172 actual observations), one restored right side kick at source1360 ms/+16HP; paired side-balance and low palm opening and face-to-chest lowering no longer false strikes (30HP removed). Raw 7512, only four intended changed runs, readiness unchanged. 1516 native/thin exact, 7700 random exact, 115 arm fixtures, 10 browser suites and 20 synthetic. Preserve camera-local 90-degree arena mapping. New video modes: 18 valid, 798 observations; majority-ready ordinary clips 3/8 clear, ordinary false HP 66; broad development target windows 0/2, 9 new protections. Cumulative 786 cases/66748 observations. Verified second Mavashi leg extension is back-facing: gate correctly distinguishes unsupported orientation; no inferred missing/admissible observations, no blanket weakening. Independent >=95% and physical Windows camera unverified.

## Phase 161 V161 — final
Formal V157–V161: 785/785 retained actual cases exact; one specifically named one-kick partial protection replaced by verified two-kick contact at source1360 and 3360 ms, +16 true HP. Five new strict ordinary gestures, six false attacks removed, 66HP clear. Six strict cases /288 actual observations. Raw 7530, exactly six intended changed runs, readiness unchanged. 1516 native/thin exact, 7700 random exact, 117 arm/leg fixtures, 10 browser suites and 20 synthetic. Preserve camera-local 90-degree arena mapping. New video modes: 14 valid, 658 observations; majority-ready ordinary clips 6/6 clear, ordinary false HP 8; broad development target windows 1/2, 10 new protections. Cumulative 801 cases/67471 observations. Rear-turn contact retention only after accepted real admission token; does not acquire readiness or allow rear-facing arms, and cuts/invalid geometry cancel it. Independent >=95% and physical Windows camera unverified.

## Phase 162 V164 — final
Formal V162–V164: 801/801 retained actual cases exact; two new camera-axis foreshortened left straights at source1200 in full and upper, actual contact +16HP total; one low handle-release noncombat false punch at3804/8HP removed. Three strict cases/117 observed actual frames. Raw 7544, exactly three intended changed runs, only named upper Kizami readiness 28→27. 1516 native/thin exact, 7700 random exact, 119 arm/leg fixtures, 10 browser suites and 20 synthetic. Preserve camera-local 90-degree arena mapping. New video modes: 18 valid, 789 observations; majority-ready ordinary clips 8/9 clear, ordinary/framing false HP 22; broad development target windows 1/2, 14 new protections. Cumulative 818 cases/68232 observations. Upper turn contact retention only after accepted game token, no stale renewal; normal recognizer state retained through independently confirmed follow-through, actual full support measured and not inferred. Independent >=95% and physical Windows camera unverified.

## Phase 163 V166 — final
Formal V165–V166: 817/817 retained historical actual games exact, one previously protected Alex partial explicitly upgraded to strict two real leg extensions (right1267/16HP preserved, left2133/16HP restored; no assumed frames). Wetsuit cropped-face turn false left punch2480/8HP eliminated. Two strict cases/83 observations, 7562 historical raw 7560 exact, only two named expected changes, readiness unchanged. 1516 native/thin exact, 7700 random exact, 121 arm/leg fixture entries, 10 browser +20 diverse synthetic. 39 additional camera-local orientation geometries through five headings (fixed solo arena remains one X-axis rail), two actual browser preview CSS mirror configurations for each mode give both correct-side contacts and 16HP; visual reflection cannot change input. The new ArenaHeading module reserves 360-degree opponent-target heading, nearest-angle and angular-rate logic, degenerate-position fallback and invertible local/world planar basis, 144 additional target direction scenarios; no new gameplay mode enabled. The exact replay preparer now bounds the report LRU (16 reports, 128MiB encoded input budget) without skipping checksum validation, reducing cloud memory pressure. Offline release score now checks reviewed participant and original recording lineage and disallows cross-split/overlapping same-profile aliases. New video modes: 18 valid, 818 observations; majority-ready upper ordinary clips 8/9 clear, framing stress 9/9 clear, ordinary/framing false HP 14; 17 new protections. Cumulative 836 cases/69049 observations. Armenian five sources same adult and TSL two sources same group, full cropped stress not ordinary ready-negative; no independent per-action >=95% or physical Windows camera verified.

## Phase 164 V169 — final
V167–169 remove three false attack contacts and 44HP: close folded two-hand exchange (14), rearward straight balancing arm during observed leg recovery (16), close crossed chest hold (14). Three strict actual cases, 120 observations; real right kick still 16HP. Alex closer remains explicitly 1/2 broad kick partial because the source lost extension onset; we do not imagine unobserved attack. All 836 historical protected actual games remain exact, 7580 raw historical runs 7577 identical (only three named false attack removals), readiness unchanged. Native 1372 and thin 144 exact, 7700 random exact, 124 arm fixture entries and 10+20 browser tests. Existing fixed-lane camera heading and dormant dynamic 360° reserve unchanged. New CDC seated ordinary source: 14 real mode games/1047 observations, 5/7 majority-ready ordinary clear, 6/7 framing-pressure clear, 32 false HP. Same actor, no independent participant claim. Re-audit of prior residual positives: 16 mode cases, 11/55 frozen broad windows matched (not independent exact action or release accuracy). Cumulative 850 actual-game protections, 69974 delivered observations. Independent per-mode per-action 95% and Windows physical camera not verified.

## Phase 165 V170 — final
V170 restores two previously missed observed seated cross extensions at source533 right and 2200 left (8HP each). One strict actual 41-observation case; 850/850 retained historical actual games exact. 7594 historical raw runs 7593 exact, only raw left2200 added, ready38 unchanged. Raw lacks the first right event because game preflight changes entry state; do not conflate with a second raw recovery. Native1372/thin144, 7700 random exact, 125 arm fixture entries and 10+20 browser tests. Existing fixed-lane heading and 360-degree reserve unchanged. New source playback: 28 real mode games/1220 observed source frames, 29 capture attempts (first valid, not outcome-selected), 12/12 majority-ready ordinary clear, 12/12 framing-pressure clear, 0 false HP. Broad sport windows 2/3, not exact types or independent release accuracy. Cumulative 875 protected actual replays / 71097 observations. Strict independent per-mode/per-action 95% and Windows physical camera still unverified.

## Phase 166 V172 — final
V172 eliminates three previously observed ordinary-machine false arm events (32 false HP) and restores two low-guard straight hits (16 HP, 0/5 to 2/5 broad source windows; not fully recovered). Four strict actual cases / 327 observations; 875/875 retained historical actual games exact. 7622 historical raw runs 7621 exact, only CDC full chest-press left1470 false event removed, ready78 unchanged; raw bag target did not change. Native1372/thin144, 7700 random exact, 127 arm fixture entries and 10+20 browser tests. V171 isolated 49 actual / 415 raw controls, V172 33 actual / 318 raw controls exact as expected. Existing fixed-lane heading and 360-degree reserve unchanged. New source playback: 28 real mode games/1427 observed source frames, 29 capture attempts (first valid, not outcome-selected), 4/5 majority-ready ordinary clear, 7/8 framing-pressure clear, 16 false HP. Broad sport windows 0/2, not exact types or independent release accuracy. Cumulative 893 protected actual replays / 72172 observations. Strict independent per-mode/per-action 95% and Windows physical camera still unverified.

## Phase 167 V174 — final
V174 rejects two observed ordinary arm association false strikes (16 false HP) and recovers one observed short frontal crossing (8 HP); the green bag clip still cannot supply reliable post-warm-up evidence, 1/2 new broad source windows. Three strict actual cases / 176 observations; 893/893 retained historical actual games exact. 7650 historical raw runs 7648 exact, only the two expected false events removed, ready counts unchanged; the white short punch recovered in actual preflight path only, raw target unchanged. Native1372/thin144, 7700 random exact, 129 arm fixture entries and 10+20 browser tests. Fixed-lane heading and 360-degree reserve unchanged. New source playback: 22 real mode games/953 observed source frames, 25 capture attempts (first valid, not outcome-selected), 3/3 majority-ready ordinary clear, 0/0 framing-pressure clear, 0 false HP. Broad sport windows 3/12, not exact types or independent release accuracy. Cumulative 900 protected actual replays / 72560 observations. Strict independent per-mode/per-action 95% and Windows physical camera still unverified.

## Phase 168 V175 — final
V175 removes two observed planted crossing step false jump callbacks (Carole 968ms, Heian 801ms). The original metric leg extension route now recovers Carole right kick 1068ms for 16 HP; Heian kick still missing, no fake contact. Both strict actual cases (77 observations), 900/900 retained actual games exact, 7672 raw replays only two expected changes; ready unchanged. Native1372/thin144, 7700 random exact, 130 arm/leg fixture entries, 10+20 browser tests; 144 ArenaHeading reserve preserved. Fresh 20 modes/760 delivered observations (21 first-valid capture attempts); majority-ready ordinary negatives 1/1, framing stress 17/17 clear, ordinary false HP 0. No new broad attack label because new Korean athlete sport shots are occluded or partnered. Cumulative 920 protected actual replays/73353 observations. V176 hook-to-kick combat admission experiment restored a recognized 1802ms kick for 16 HP, 120 positive/840 negative/interrupt tests and existing body-combat passed; remains isolated, not merged. Independent 95% and physical Windows camera still unverified.

## Phase 169 V176 — final
V176 preserves recognition, enabling a previously recognized opposite kick (Carole 1802ms, 16 HP) only after completed hook contact and recovery, no additional queue or duplicated contact; four recognitions and four contacts in 103 actual observations. 920/920 historical actual games exact, 7692 raw unchanged, native1372/thin144 unchanged, 7700 random exact, 130 arm/leg suites, hook-to-kick 120 timing +840 negative/interrupt tests, 10+20 browsers and 144 arena heading reserve. Fresh 24 modes / 1193 observations (24 first valid captures). Majority-ready ordinary negatives 4/5, framing stress 12/15 clear, ordinary false HP 38. New paired capoeira clips exploratory only; no newly labelled independent single-person attack windows. Cumulative 937 protected actual replays / 74272 observations. Isolated V177 foreshortened high snap kick recovers Heian right kick1001ms / 16HP in 27 real observations, 240 matching/4080 adverse variants; not merged prior to future regression. Independent 95% and Windows physical camera remain unverified.

## Phase 170 V177 — final
V177 restores a true foreshortened right high snap kick (Heian 1001ms, 16 HP) in 27 actual observations; source-coherent shin pivot and support shoe proof, not a guessed knee extension. 937 historical actual games exact; 7715/7716 raw unchanged, one intentional recovery; native1372/thin144 unchanged, 7700 random exact, 131 arm and leg suites, 240 matching and4080 adverse pivot variants, 10+20 browser and144 arena heading reserve. Fresh 20 modes/1203 observations (24 capture attempts). Ordinary majority-ready 6/6 clear, framing stress 7/7 clear, ordinary false HP 0. Cumulative 958 protected actual replays/75502 observations. Isolated V178 removed all four previous rowing/seated gesture false attacks (38 false HP) in 185 actual observations, 24 raw input modes 20 exact and four intended removals, readiness unchanged, 480 measured-derived matching/6240 adverse variants. Not merged before full history regression. No new independent strike participants. Independent 95% and Windows physical camera remain unverified.

## Phase 171 V178 — final
V178 eliminates four false arm attacks (Lisa row full/upper, Bruno seated open and forward palms) in 185 actual observations; 38 false HP cleared, three measured-source-clock predicates evaluated before attack release, no readiness bypass. 958 historical actual games exact; 7732/7736 historical raw unchanged, four expected event deletions with readiness unchanged; native1372/thin144 unchanged, 7700 random exact, 132 arm and leg suites incl 480 matching/6240 adverse palm variants, 10+20 browser, 144 arena heading reserve. Fresh 24 modes/1793 observations (26 capture attempts): majority-ready ordinary 3/3 clear, framing stress 13/13 clear, residual false HP 0, broad development windows 0/5. Cumulative 980 protected actual replays/77296 observations. Isolated V179 removes falsely triggered pinned lead right arm on a real side turn, full 1468 false 8HP removed while real left 1735/8HP preserved, upper wrong right recognition removed without false damage and still no valid left in unready geometry; 85 observed replays, 10 raw eight identical/two intended deletions, ready unchanged, 240 matching/4080 adverse. Additional isolated V180 after V179 restores real low-angle rising right straight 1585/8HP in 39 observations (previously eligible but return-blocked), existing jump/readiness unchanged, 11 raw exact, 240 matching/4080 adverse and 3 combined actual controls pass. Neither candidate merged before full history regression. No new independent attack participants; independent 95% and Windows physical camera remain unverified.
## Phase 172 V180 — final
V179/V180 combined formal: measured pinned lead rotation false right straight removed in both modes, full false 8HP removed, real left 1735/8HP retained; upper still has missed left (unready). Observed low-angle rising right straight 1585/8HP restored, pre-existing jump2252 and readiness exact, upper three-frame control remains no attack. Three intentional cases 124 observed frames plus upper control. 980/980 historical actual exact; 7758/7760 raw exact with two named deletions and readiness unchanged; native1372/thin144 exact, 7700 seeded random exact, 134 arm/leg suites incl 480 matching/8160 adverse variants, 144 arena heading, 10+20 browser, typecheck and build. Fresh 20 modes/1246 observations (23 attempts), 10/10 ordinary framing stress clear, 0 false HP, 10 unscored martial-form/multi-person cases. No independent positive or majority-ready ordinary claim for framing-only material. Cumulative 993 protected actual replays/78032 observations; partial positive traces remain residual. Isolated V181 recovers two right punches at 1802ms (full and upper 8HP each) across 70 actual observations, 20/22 raw unchanged and two intended additions, readiness unchanged, 480 matching/8640 adverse; 4 preceding controls and 8 historical controls exact. Not merged. 95% independent accuracy and Windows physical camera remain unverified.

Future 360° contract check (not enabled): existing 144 cases only verify bearing/round-trip and seam; the static-heading live rig tests and actual fixed-lane contact tests do not establish dynamic battle integration. PlayerFighter still has fixed-lane readonly facing. Before enabling the mode, verify an unchanged anatomical event through opponent bearing +179° to -179° at wind-up and contact, stationary rigidly rotated equivalents, and an out-of-range whiff. Specify locked attack heading versus tracked heading before integrating; animation/collision/effects must agree on contact tick and world point (rotate once), with no mirroring or duplicate damage. Keep the fixed 90° production lane until migration; no accuracy credit.
## Phase 173 V181 — final
V181 formal: one genuine previously missed side-turn right-arm strike in each mode, 1802ms and 8HP each, total 70 delivered observations. Independent camera-relative wrist translation, paired elbow reopen, visible counterpart withdrawal; no inferred missing joints. 993/993 historical actual exact, 7778/7780 raw exact with only two intended 1802ms right-punch additions and readiness unchanged. Native1372/thin144 exact, 7700 seeded random exact, 135 arm/leg suites incl 480 matching/8640 adverse, 144 heading, 10+20 browser, typecheck/build. Fresh 18 modes/1309 observations (18 capture attempts), 6/9 majority-ready ordinary controls clear, 7/9 framing stress clear, 74 false HP. 0 unready ordinary cases; source grouping conservative, no new independent combat positives. Cumulative 1008 protected actual replays/79046 observations. Independent per-action precision/recall/F1 95% and Windows physical camera not established.
## Phase 174 V182 — final
V182 formal: reject five false ordinary signing strikes (three upper cases, one full case) for 60 false HP removed in 292 delivered observations; preserve readiness/jumps, remaining full hook2267/14HP in separate73 observations. Initial sweep rejection produced a delayed uppercut, deliberately reverted; initial paired lift transferred erroneous strike to other arm, fixed by measured simultaneous paired reservation only. Source-clock-bound paired geometry, independent real wrist/shoulder tracks, no blanket gesture rejection. 31 nearby true/negative controls and 1008/1008 retained actual exact. 7794/7798 raw exact, four named intentional runs with five removals and unchanged readiness. Native1372/thin144 exact, 7700 seeded random exact, 136 arm/leg suites incl1200 matching/18720 adverse, 144 heading, 10+20 browser, typecheck/build. Fresh 12 modes/691 observations (13 capture attempts): 4/6 majority-ready ordinary controls clear, 4/6 framing stress clear, 80 false HP; 0 unready ordinary inputs. Source grouping conservative, no new independent combat positives. Cumulative 1020 protected actual replays/79788 observations. Isolated V183 uses the actual central folded rest (2134) rather than earlier crossing wrist (2067), removes residual false hook2267/14HP without delayed uppercut, 73 delivered observations; 17/18 raw unchanged and one expected deletion, ready unchanged; 240 matching/4080 adverse, 12 controls exact. Not yet merged. Independent per-action precision/recall/F1 95% and Windows physical camera not established.
## Phase 175 V183 — final
V183 formal: measured central fold as occupied return reference instead of earlier crossing sample; remaining false Ghana right hook2267/14HP removed, no delayed uppercut or new recognition (73 delivered observations), readiness/jumps unchanged. All 1020 retained actual identical, 7809/7810 raw unchanged with one intentional deletion; native1372/thin144 exact, 7700 seeded random exact,137 arm/leg suites incl240 matching/4080 adverse,144 heading,10+20 browser, typecheck/build. Fresh 18 modes/866 observations (19 capture attempts), 7/7 majority-ready ordinary controls clear, 7/7 framing stress clear, 0 false HP, 0 unready ordinary modes. No new independent combat positives. Cumulative 1035 protected actual/80619 observations. Isolated V184 tests actual 80ms paired compact low/face wrist lift and stationary counterpart, five Macedonian false uppercuts removed80HP across4 modes241 observations, readiness/jumps unchanged; 12raw8 exact with four intended runs five deletions,1200 matching20160 adverse,28 nearby actual controls exact; not merged until full gates. Independent per-action precision/recall/F1 95% and Windows physical camera not established.
## Phase 176 V184 — final
V184 formal: five false compact uppercuts removed (80HP, 4 modes, 241 presented observations), no substitute, readiness/jumps unchanged. All 1035 retained actual identical, 7824/7828 raw unchanged (4 intentional changed runs, five deletions); native 1372/thin144 exact, 7700 seeded random exact, 138 arm/leg tests including 1200 matching/20160 adverse,144 heading,10+20 browser, typecheck/build. Fresh 18 modes/1307 observations, 5/5 majority-ready ordinary controls clear, 5/5 framing stress clear, 0 false HP. Cumulative 1057 protected actual/82167 observations. New intervals of prior actor, no new independent combat positives. Release gate now enforces 20 distinct negative participants and >=95% participant-level ready/no-error pass in each mode, in addition to clip-level pass. Independent per-action precision/recall/F1 95% and Windows physical camera not established.
## Phase 177 V184 diagnostic enhancement — final
Phase 177 V184 diagnostic enhancement (not a new recognition version): measured current 3D arm evidence versus raw wrist confidence, independent tracking and return status in Pose Lab; no combat admission change. Real 35-observation fixture has 57 measured and 13 missing arm slots, including 2 missing despite wrist confidence >=.8 in standalone direct replay. Real captured 592265 source rechecked: heavy bag obscures glove; measured model confidence .875–.915 at selected times is not ground-truth visibility. Formal engine equivalence: 1057 historical actual all identical, 7846 raw all identical, native1372/thin144 exact,7700 seeded exact,138 rules,144 heading,30 browser,tsc/build. New adult Pinna original-source development: 14 modes/797 observations; 1/7 broad upper arm windows matched, full crop four exploratory cases; 2/2 ordinary ready controls clear, 3/3 framing clear, 0 false HP. Full quality vs Lite on the same seven upper clips (separate delivered subsets, same calibration source time) both 1/7 broad windows, different matches, no ordinary false HP; median clip inference p50 32 vs21.5ms. Reusable actual-model CLI verifies hashes, profile, PTS, preflight, complete paired labels and actual contact membership; five adversarial binding tests reject. Do not switch default or widen depth/guard thresholds on ambiguous evidence. Cumulative 1064 protected actual/82733 observations. No new independently validated 95% or Windows physical certification.
