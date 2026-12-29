# 第二十六轮：不同真人拳击与踢腿正例

基线 b757a68（第25轮）。单摄像头、单机、两种模式识别独立；保持同一主角动作动画。未推送 GitHub。

## 真实来源与测试设计

实际从7项许可明确的来源截取 **15个素材片段、7539帧原始采样（7493帧有姿态结果）**。可见的主要动作示范者有7个不同来源的人；不是经登记身份核验的独立志愿者，亦不将同一人的截取、不同套路、裁切或两种模式计作独立参与者。无音轨测试，不上传原视频或骨架数据。

| 来源 | 许可/署名 | 核查与用途 |
|---|---|---|
| [Kihon for the 6th kyu test](https://commons.wikimedia.org/wiki/File:Kihon_for_the_6th_kyu_test.ogv) | ColoradoKarateClub，Willy Strohmeier示范；CC BY 2.0 | 标题/画面明确的空手道直拳、前踢、侧踢；开发 |
| [Baal Emir Karate](https://commons.wikimedia.org/wiki/File:Baal_Emir_Karate.ogv) | BaalEmir，CC BY-SA 4.0 | 户外远景、转身/跳踢和套路；开发困难样本 |
| [CampeaoDeBox teste](https://commons.wikimedia.org/wiki/File:CampeaoDeBox_teste.gif) | PDI Student，CC BY-SA 4.0 | 真实近景侧向快拳、原GIF88个100ms帧，保留10FPS；开发困难样本 |
| [Taekwondo Poomsae 8 Forms v1](https://data.mendeley.com/datasets/bjy7vr4xkt/1) | QingWei Zheng，CC BY 4.0，DOI 10.17632/bjy7vr4xkt.1 | ZIP目录16条30FPS视频；本轮提取1、3、6、8号正面套路4个，共同一可见演员，标注6号8次清楚的踢腿；独立验证 |
| [Thierry Gilletto et Axelle Clerc Berthilier à l'entraînement – 2](https://commons.wikimedia.org/wiki/File:Thierry_Gilletto_et_Axelle_Clerc_Berthilier_%C3%A0_l%27entra%C3%AEnement_-_2.webm) | Benoît Prieur，CC0 | 法国踢拳女运动员和持靶教练，有真实遮挡；整画面和事前视觉选定右侧裁切，非单人标准录制；验证压力 |
| [Airmen trains for Rumble in the Deid IV](https://commons.wikimedia.org/wiki/File:Airmen_trains_for_Rumble_in_the_Deid_IV_(955484).webm) | Senior Airman Violette Hosack，U.S. Air Force，public domain；[使用限制](https://www.dvidshub.net/about/copyright) | 女拳击选手沙袋/教练持靶，剪辑及背景多人，仅连续识别压力，不作精确正例评分；无素材宣传、无音轨 |
| [Wushu Basics](https://commons.wikimedia.org/wiki/File:Wushu_Basics.ogv) | Atoomenergie，CC BY-SA 3.0 | 暗光快速跳踢与画外，源不规则帧间隔仅压力测试 |

The appearance of U.S. Department of Defense visual information does not imply or constitute DoD endorsement.

固定开发组3位来源，验证组4位来源。先根据视频帧和原作者标签写正例时间窗口，再查看验证识别数据；验证组只评价冻结规则，不再针对其单例调整。具体来源、裁剪、尺寸、帧数、许可和标签见 `scripts/real-video/phase26-source-manifest.json`、`phase26-positive-windows.json`。本轮未逐帧完整标注所有套路或多人录像，不能把未评分时间段的动作算作误判，也不能得出精确率/F1。正例窗口一对一匹配；不确定拳法和踢法仅宽匹配家族类别，明确侧别时使用精确事件类别。GIE 当前标准游戏动作并不包括所有传统武术套路、旋身/腾空动作。

## 实际修复：前踢的深度缩短造成漏判

开发空手道前踢第1次（裁切87秒起，原视频90.4秒左右）。固定支持脚可见且稳定，右腿真实从紧凑屈膝发力，大幅抬脚到髋以上；单镜头的 MediaPipe World 膝角只从53°开到105°，图像膝角则从27°开到96–107°，不满足旧的115°世界角阈值。不能只放宽115°，否则容易把真实抬膝当成前踢。现在要求：

- 已观测到紧凑弯曲起势（世界与投影两流）；
- 两流膝角均有显著开合，踢脚和膝在髋上、踝实际抬升足够；
- 至少连续两个可用观察满足新证据，已有可见稳定支撑脚校验保持不变，丢失候选立即清除连续数；
- 只用于全身腿部识别，不触发半身模式腿招；保留收腿/冷却和旧的正常伸腿路径。

实际第一右前踢从漏判变成3504ms正确触发，后两次左/右仍分别5372/6940ms正确触发。明确背对摄像头第4次不强行发事件。第二次侧踢仍因支撑脚的真实模型估计在快速转体时跳动而漏检，不制造不存在的支撑脚。

## 真实正例时间匹配

| 参与组/动作 | 原→新正确事件 | 结论 |
|---|---:|---|
| 开发，正向空手道左右前踢 | **2/3→3/3** | 精确腿侧+时间窗，恢复第一右踢 |
| 开发，空手道直拳，全身/半身分别 | 1/3→1/3 各 | 缺少两次出拳，仍需修复 |
| 开发，侧踢（通用kick类别） | 1/2→1/2 | 类型非标准前踢 |
| 开发，跳转踢困难样本 | 0/3→0/3 | 非承诺的站立前踢类别 |
| 开发，背身踢 | 0/1→0/1 | 不强行识别不可观察的身体动作 |
| 开发，10FPS近景侧向快拳 | 0/13→0/13 | 半身可见就绪仅48/88帧，实际低帧率、肘腕裁切，仍明确不足 |
| 独立验证，跆拳道6号品势踢腿（通用kick） | **7/8→7/8** | 独立人，非全部标准正向前踢；一处近边缘/转体漏判 |
| 独立验证，踢拳女选手固定右侧ROI（通用kick） | 1/3→1/3 | 双人遮挡、绳索遮挡与快速重复；不能保证姿态追踪身份 |

15段真实录像不是15个独立人。该轮正例难度显著更高，暴露了低帧率快拳、侧身、上半身裁切、转体支撑脚、连踢和复杂画面追踪限制；没有把这些全算成某个95%分数。正例匹配脚本 `score-positive-windows.py` 检查开发/验证人员不相交，事件一对一、严格原标注窗口。没有精确事件标签的剪辑仅用于观察真实关节/连续性和模式可用性。

原61条旧真实骨架回放（8618帧）及第25轮39条多真人健身负例（4679帧）共100条、13297帧，两模式所有事件时间线完全相同。原第24轮开发单演员F1 96.10%保持，但不能替代本轮新人的动作验证。新增200组腿部双几何扰动测试及旧手腿测试通过；原480动作矩阵、100随机遮挡、骨骼接触、生产构建通过。

后续优先多个新参与者的实拍正面拳击和近景坐姿拳击（不同体型、肤色、衣服、速度和镜头距离），按人固定拆开发与独立组；补齐各拳法及标准前踢的完整事件标签、错误触发和真实摄像头延迟。继续优化上半身快拳独立追踪、拳架对侧和出画恢复，不能牺牲真实低速/普通直拳以追单一术式。用户要求达成正式95%再同步 GitHub。
