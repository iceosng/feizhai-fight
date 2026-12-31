# 单机体感格斗：参考项目与本次落地

基线：e2fb26a。单摄像头、离线单机优先；好友对战预留，不作为本次开发范围。
参考公开项目的设计和接口，未复制模型、素材或第三方源代码。第三方 README 的性能数字不当作本项目的实测结果。已检出并阅读以下代码位置；不运行小样本项目自带模型，不引入其依赖。

| 公开案例 | 可借鉴点 | 本次处理 |
| --- | --- | --- |
| [Just Box main.py · 9d69e23](https://github.com/nlevarun/just-box/blob/9d69e23/main.py) | 随机拳击提示、计分与限时练习 | 12招随机反应挑战，平衡每类出现次数，区分成功、超时和错误动作 |
| [ShadowBox punch-engine.ts · aef31ad](https://github.com/ZacharyTChung/shadowbox/blob/aef31ad/src/gesture/punch-engine.ts) | 浏览器本地姿态识别、格挡和闪避、可调试的逐帧事件 | 不替换现有识别器；使用游戏已识别动作作为训练输入，保留可见反馈 |
| [Keyboard Warrior hit.ts · b5295a4](https://github.com/teddycitrus/shadow-box/blob/b5295a4/shared/hit.ts) | 同一规则用于训练与实战、引导式动作样本以及检测性能信息 | 共用现有动作教学和输入接口；保留上半身与全身独立识别，真实素材测试后再决定阈值 |
| [BoxingPunchDetection calibrate.py · ec64625](https://github.com/moakun/BoxingPunchDetection/blob/ec64625/boxing_cv/calibrate.py) | 区分判招与显示、校准和合成轨迹回归 | 用错招/超时反馈帮助发现混淆，不宣称真实摄像头精度；未来可以使用有用户许可且带标签的实测骨架序列 |
| [Beat Me 关卡模拟机器人](https://github.com/yashpatel-py/beat-me/blob/main/bot/level3-bot.js) | 同一关卡规则读取按键回放，两次执行比较结果 | 现有回放新增伤害账本、有效命中、挥空、格挡 / 闪避 / 招架统计，以及具体训练建议 |
| [Monocular Pose Retargeting · 5d3fc32](https://github.com/ZuhairGhias/monocular-pose-retargeting/blob/5d3fc32/src/retargeting/retarget_smoothed_source_directions.py) | 用相邻关节方向驱动骨骼，时间稳定性 | 等角色 GLB 到手先验收视觉和骨骼；不重写现有动作输出或声称真实相机性能提高 |

## 源码对照结论

- Just Box 主循环将限时目标、动作判定和计分分开；本项目采用更长的初始窗口、平衡抽签、追踪丢失暂停，避免对掉帧玩家形成不公平惩罚。
- ShadowBox 的每手速度历史在丢失时清空，与现有 GIE 重捕获清理策略一致。不直接把基于画面二维速度的简化规则用于全身拳脚。
- Keyboard Warrior 的 `shared/hit.ts` 按攻击接触时间读取防御窗口；本项目已有接触时刻与格挡/闪避判定，以及特殊关卡护盾。沿用现有规则，不套用外部伤害数值。
- BoxingPunchDetection 校准从静止噪声和出拳样本提炼阈值，值得后续用真实用户样本验证；此前的随机骨架测试不能代替这一步，当前不盲改阈值。
- Monocular Pose Retargeting 按相邻关节置信度混合时序方向。需对用户最终 GLB 做骨架测试；当前不声称替换模型或改善实体摄像头的精度。
- Stickman Fighter 仓库本次未能取到源码，故不列为已核实的源码参考。

## 新玩法

从首页进入动作教学，选择控制方式。示范结束且输入就绪后，点击“开始挑战”。每轮12项（6种基础动作各两次），每项最多4.5秒的活跃游戏时间；两项之间有0.9秒准备时间。半身和全身通过自身摄像头识别映射，现阶段随机挑战只抽上身招式及基础防守，避免在腿脚未入镜时误判；全身原有腿招、跳跃单独教学仍保留。追踪丢失、页面隐藏、声音设置打开时暂停计时。只接受当前有效提示，提前、重复、暂停时不记分。上半身和全身攻击必须获实际训练靶攻击入口接受，动画接触仍由游戏处理。响应时间是游戏计时，并非人体生理反应时间。练习不会推进21关或打卡。

战斗复盘按实际日志区分攻击动作、命中、被挡/规则限制、距离挥空和成功防守。伤害统计仅用血量记账数据，不把命中字幕重复相加；遗漏尾部时标记不完整，不从部分数据推断习惯。不会把未识别的人体动作算成已记录动作，也不会将游戏命中率等同于摄像头识别率。

## 验收

- `npm run test:solo`：含4,000组随机挑战（48,000项提示）的均匀、无相邻重复、错误、超时、暂停、防重复和完结断言，以及复盘统计。
- `npm run test:drill-browser`：真实游戏入口键盘挑战；单独注入手部、上半身、全身相机回调验证模式和失去跟踪暂停。不是实体摄像头测试。
- `npm run test:training`：原动作教学、移动布局和旧存档回归。
- `npm run test:journal-browser`：原事件复盘和JSON导出。
- `npm run test:campaign` 与 `npm run test:campaign-bot`：现有21关伤害、技能与机器人验证。

## V97：单摄像头 Pose + Hand Landmarker 局部补证

参考：[Google AI Edge Hand Landmarker 官方文档](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web)。Hand Landmarker 提供21个手部关键点、坐标与左右手分类；图片及视频运行模式不同。官方设备性能数据不是本游戏实际帧率。

本次不改变正式摄像头识别器。新增可重现本地诊断：整幅图直接检测，或依据当前真实Pose的手腕、指尖和肩宽动态裁剪手部局部像素，再运行Hand Landmarker。通过同源SHA、确切视频PTS和唯一近端Pose腕位置关联，不直接采用手模型左右手标签，不补帧、不猜不可见手部。局部ROI仍来自同一台摄像头，并非双镜头。

- 五个真人素材共181个可比较PTS，整幅图识别到唯一可关联手部41帧，局部ROI达到57帧；裸手111帧由41提高至56。戴拳套70帧由0到1，仍不可靠。
- 这只是可见手关键点的覆盖/关联实验，不是拳击动作准确率；两个模型分别进行浏览器回放，不能当作同时运行的端到端延迟。
- 后续可把可信ROI手证据作为单摄像头Pose的补充，使用异步、有界资源、精确时钟和身份关联；只有在独立正面拳素材及普通手动作反例均通过后才加到游戏。尤其不能用掌部面积变大直接判拳，不用不可靠的拳套手测量强行补动作。
- 诊断入口：scripts/real-video/browser-hand-probe.mjs、browser-hand-probe.ts、score-hand-probe.py。当前实测记录及详细限制见 REAL-VIDEO-PHASE109.md / REAL-VIDEO-PHASE109-ZH.md。

## V98：多人关联的真实取舍、正例取景证据漏斗

- 现有可选主目标关联（同一摄像头、两个候选）在群体划船同源重复实验中，将4次实际误伤32HP降到0。但可见姿态170→103，推理中位约20→33ms。恢复SHA完全一致的旧侧身真人连续拳作为正例，默认4局15次正确命中，可选4局11次，所有可选交付漏掉1667ms的后续快拳。结论：不要直接开启默认。优先验证单人时保持轻量跟踪；确有多人/歧义再进入保守重捕获，避免混合不同人体与模型历史。
- 近景缠手拳击同源28个PTS，整图/局部ROI检测均9，唯一可关联腕4→2，反证ROI并非任何场景都有益。Lite与Full重复真实捕捉均未解决该片腕/髋裁切；不能强行降低识别门槛。
- 新增 `scripts/real-video/audit-window-evidence.py`。按冻结标注及源PTS将采集、取景、可靠观测、粗动作类候选分离诊断，避免用已就绪局部判断整体动作正确率。见 REAL-VIDEO-PHASE110.md / REAL-VIDEO-PHASE110-ZH.md。

## V99：单臂关联异常证据与真实游戏恢复

- 真实多人划船中，模型估计上臂/前臂长度、肩尺度和腕肩独立位移的短时矛盾可揭示错误关联。新 audit-arm-association.py 逐实际源PTS计算这些特征，不能据单纯移速、坐姿或丢失一只手全局否决攻击。真实时钟/实测支撑/两种坐标必须互证。新V99同一实际游戏修复24HP，初次只丢手数据却制造新勾拳，改为已有实际返回预约消除错误且不消耗命中。
- 恢复门与raw识别分别诊断。新较正面健身女性半身实际64帧能持续ready，但候选出拳时returnRequired未解除。要在足够独立、精确标注且有中性拳架领先的演员上验证，不能用一段粗标签或模型速度放宽。多人可选锁定仍不默认开启。
- 来源筛选：官方KTH动作库有25人、静态镜头、25FPS，但明确仅非商业使用。Pexels条款限制用于ML评估/开发的数据收集；面向可能正式发布的游戏，不纳入这类未经适当许可的数据。优先公开已明确授权的体育健身素材与用户自录数据。

- 同一正面健身女性原图854×480与固定前景裁剪604×480（保留原65个源PTS）实际游戏四组各2次：全身接触2→4，半身1→3，交替臂时间更接近视觉复核。一个演员重复，非独立准确率，且全身裁剪前6帧髋部不可见。下一步优先有边界的单镜头前景ROI（原坐标回映、保持整个动作期间稳定、看清关节、歧义后才重捕获），实际对照不同真人再上线，避免动态裁剪混用历史。

## V100：单摄像头固定取景与准入（暂不默认）
实际同源裁剪相比原图可能换到另一个人。新 `audit-pose-crop.py` 用相同视频SHA、实际PTS和原始图像坐标衡量肩中心、大小、双腕及四腿观察。885677右裁剪253个对应可见肩时刻，肩跨度约2.3倍、中心明显换到前景，但该前景仅上半身完整，原图腿可见而裁剪腿不可见。不要把不同目标的接触数当成同一人体识别提升。新增 `PoseInputCrop` 固定取景变换和 `FullCropAcquisition`（三个真实有序腿链才准入；不影响攻击过程），实验URL参数 `poseCrop=left|center|right`，保持原图默认且不与其它实验混合，源变动及时清证据。四个此前裁剪划船实际误攻日志112HP，同输入准入反事实检查0，实际视频新捕捉不准入；两个全身站立对照可正确进入，半身独立。直接实际像素传入3D游戏的低帧率仍可能没有命中。下一步优先修复实测普通burpee全身16HP、半身8HP误伤和默认多人关联，不使用ROI作为掩盖默认错误的方法。详见 REAL-VIDEO-PHASE112.md / -ZH.md。

### V101 / phase 113: support and body-translation evidence

- Preserve distinct actual observation timestamps and separate upper/full
  recognition. When both hands visibly anchor an inverted torso during
  ordinary floor exercise, a phantom leg extension is not strike proof.
- After top-edge tracking loss, check actual independent wrist travel
  instead of the body-relative phantom strike caused by shoulders and
  arms moving together. Clear only the invalid pending association;
  never manufacture a cooldown or contact.
- Scope repair to the attack candidate (initial broad reservation caused
  a one-frame dodge timing change). Keep standard kick, punch and
  defensive timing protections, and the 95% independent release gate.
