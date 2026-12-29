# 真人视频第二轮：全身跳跃、日常运动与误判

基线：真人视频进阶版 `60fbe65`（已核实 GitHub main 同步）。
目标仍为独立真人验证集两种模式分别 ≥95%，未达到正式验收门槛。

## 新增素材与覆盖

- [MediaPipe-Jumping-Jack-Pi-friendly](https://github.com/TheUnknown550/MediaPipe-Jumping-Jack-Pi-friendly/tree/ebbfee45e7d80099ae09bcc3d0789bea8574e33f/data)：作者公开用于评估的 7 段原始视频。项目附标注开合跳组数 11、100、30、15、18、47、6，合计 227 组（每组可能发生两次实际离地，不能直接当作游戏跳跃真值）。7 段 6,307 帧，单模式源输入；每段分别送入两套实际 TS 识别器。仅本地测试，不重新分发素材。
- [Ghost leg kick](https://commons.wikimedia.org/wiki/File:Ghostlegkick_kunkhmerkick1.webm)（CC0）；[Squats Wikipedia](https://commons.wikimedia.org/wiki/File:Squats_Wikipedia.webm)（CRiles23，CC BY-SA 3.0）；[Squat and Frontal Raise](https://commons.wikimedia.org/wiki/File:Squat_and_Frontal_Raise.webm)；[Basic single leg squat](https://commons.wikimedia.org/wiki/File:Basic_single_leg_squat.webm)，后两者按原文件许可仅作本地推理诊断。
- [Kick detection 示例](https://github.com/pachauriyash/Kick-Detection-and-pose-estimation/tree/21ba5d2875816de7ed45e2b9482cb50f6a0319ce)：含已有骨架/统计的双人踢腿视频及单人裁剪视野。不是干净标签源，可检验遮挡和身份切换。
- [Sports2D demo](https://github.com/davidpagnon/Sports2D/tree/b98e448fe2628ed34376e0d88d5096a966c37b70/Sports2D/Demo)：2 人走路、跳跃同框的困难场景，不当成单人走路标签。
- 新增共 14 个视频输入（含 1 个裁剪变体），10,340 帧，9,764 帧实际返回 pose。输入使用 25 FPS CFR 无音频视频、游戏内 Lite 模型同一权重，CPU MediaPipe Python 推理＋游戏 TS 判招。未实测 Windows 真机摄像头。

## 实际前后对比

同一批 7 段完整开合跳视频，用旧提交 `60fbe65` 和当前提交分别回放（相同关键点数据）。这里开合跳段的**拳/腿攻击**是不应发生的事件，跳跃和落地误判单独列出：

| 事件 | 全身旧→新 | 半身旧→新 |
|---|---:|---:|
| 手臂攻击误触发 | 15 → 0 | 15 → 0 |
| 闪避事件（大多为落地假下蹲） | 415 → 3 | 194 → 3 |
| 游戏跳跃事件 | 68 → 207 | 0 → 0 |
| 当前已识别的腿招误触 | 0 → 0 | 0 → 0 |

207 是游戏输出事件计数，不是准确率；源标注为 227 组开合跳，不是每次脚离地时间，不能计算 207/227。仍有 6 次闪避事件（两模式合计），待定位。深蹲、单腿蹲和深蹲前平举三个视频均无虚假跳跃、无攻击；其中原先普通深蹲全身 2 次、半身 3 次误攻击也被消除。双人踢腿、侧面和遮挡测试依然有漏腿招和额外手臂事件，不足以证明真实踢腿召回率；后续用干净单人正式录像再针对性改。

本轮不降低上次成果：3 段目视标注单拳 + 8 段格挡无攻击负样本，两种模式各 11/11，真实模型数据回放结果保持。它们是开发集，不是独立人群验收集。

## 代码改进

1. 两臂同时外展/上举、开合跳和收手下放时，基于同帧三维估计与图像几何建立运动排除条件；不误当单拳、斜挥或下蹲闪避。
2. 全身小幅真实跳跃不再完全依赖原来的高脚抬升阈值；必须同时观察髋及双脚向上，并有腿部三维几何变化。落地阶段短窗暂停腿招和误判闪避。
3. 半身仍禁止脚、腿、跳跃动作。新增小跳、落地、双脚不离地深蹲、反复攻击回位和正例回归。
4. 构建、metric 动作专项测试、原运动套件、动作对照台、21 关战役套件均已通过。

## 下一批干净真人素材

已实际取得并通过 SHA-256 校验的 [Taekwondo Poomsae (8 Forms) — Front & Side Videos with 12-Keypoint Pose Annotations (MediaPipe)](https://data.mendeley.com/datasets/bjy7vr4xkt/1)，QingWei Zheng (2025)，DOI 10.17632/bjy7vr4xkt.1，CC BY 4.0。16 段 1080p 30fps 正/侧录像、对应 12 关节逐帧标注。两机位同一动作的录像绝不可当作独立参与者。我们仍将每段独立作为单摄像头视频推理，不合并双镜头；先检测腿和组合动作，再标注真实出拳/踢腿时窗。素材只有关节点，不含逐事件拳法/踢腿类别，需补标注。绝不把骨骼可见率当作动作准确率。
