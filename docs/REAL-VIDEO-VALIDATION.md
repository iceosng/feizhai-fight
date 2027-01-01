# 真人视频动作识别回归 · 2026-12-29

基线 `b7a2fb6`。单摄像头、单人离线，保留全身/半身独立入口。目标是可验证的 **95% 以上**，不是以已调参示范、骨骼帧数或模拟用例通过率代替真实动作准确率。

## 本轮真实素材

| 来源 | 输入 | 用途及授权 |
|---|---|---|
| [compubox](https://github.com/shangar21/compubox/tree/28eb23fd1fc9a33900b547fbdf0dae44fb2731de/samples/dataset) | 3 段单人出拳、2 段双人对练；对单人另裁半身 | 作者公开提供用于推理的样例，限本地测试，不随游戏再分发，不导入训练 |
| [ACM40960/Boxing](https://github.com/ACM40960/Boxing/tree/c9d94ffa0ae24b8065c6c40f5f9f8dc453619676/app/static/video) | 4 段真人多视角 GIF，拆成 16 个视角片段 | MIT 项目，来源 README 将 8 个视角标为拳击、8 个标为格挡；不是 16 位独立参与者。仅用作本轮测试 |
| [Boxer](https://commons.wikimedia.org/wiki/File:Boxer.webm) / [Boxing training](https://commons.wikimedia.org/wiki/File:Boxing_training.webm) | 2 段户外、复杂背景 | Evworo，CC BY-SA 3.0 |
| [Boxer Pekka Kokkonen training](https://commons.wikimedia.org/wiki/File:Boxer_Pekka_Kokkonen_training.webm) | 8 个短片段（0、48、70、80、96、110、121、130 秒起） | Yle Archives - Elävä arkisto，CC BY 3.0；沙袋、多人、黑白、走动、跳绳、镜头切换 |
| [French boxing training](https://commons.wikimedia.org/wiki/File:Thierry_Gilletto_et_Axelle_Clerc_Berthilier_%C3%A0_l%27entra%C3%AEnement_-_1.webm) | 1 段双人、踢腿、遮挡 | Benoît Prieur，CC0 |
| [Boxing Heavy Bag Analysis](https://commons.wikimedia.org/wiki/File:Boxing_Heavy_Bag_Analysis.webm) | 1 段侧背向、高速拍摄、慢镜沙袋 | UncleSamPatriot，CC BY 4.0；素材含慢镜，仅用于困难场景观察 |

实际处理 33 段视频/视角，3 个半身裁剪变体；Lite 模型 36 个输入、4,231 帧；Full 模型另测原始 7 段的 10 个输入、1,039 帧。合计 46 次视频模型运行、5,270 帧；Lite 4,034 帧、Full 1,038 帧返回骨架。每组帧分别送入游戏两套真实 TS 分类器。CPU Python MediaPipe Tasks 0.10.32，使用仓库内相同的 pose_landmarker_lite/full.task 校验和；不是浏览器/WASM 或 Windows 真机性能。所有原始视频、图像以及人体数据都留在测试目录，不入 Git。

## 修复

1. 从 MediaPipe 同一帧获取 worldLandmarks（模型估计的三维坐标，非真实深度传感器），同时保留屏幕坐标。用肩线建立人体局部坐标系，比较肘角、伸展、腕部移动，拒绝只有单目 Z 漂移的触发。
2. 预热先观察，不从单帧估计突变触发攻击。至少 100ms 连续历史，左右臂独立判定、收拳后再解锁。
3. 区别抬手护脸、单手拨挡、真实双手前推：双侧向脸上移应优先挡；只有相近的前向伸展才能触发双手推。保持无 world 数据的旧回放兼容，并让支持 world 的实时捕捉对丢失证据安全降级。
4. 动作对照台的新录制包含可选的 metric 关键点，仍不录制视频；旧版关键点文件继续可读。新增真人视频 -> 同模型 -> 游戏识别事件、以及标注计分工具。

## 实测前后（默认 Lite；用于开发调参的样本，不是独立验收集）

| 检查 | 全身原版→改进 | 半身原版→改进 |
|---|---:|---:|
| 8 段格挡演示无攻击误触 | 0/8 → 8/8 | 3/8 → 8/8 |
| 8 段出拳演示至少出现一次攻击 | 6/8 → 8/8 | 6/8 → 8/8 |
| 上述出拳片段恰好触发一次攻击（粗计数，不是拳法分类准确率） | 3/8 → 6/8 | 4/8 → 6/8 |
| 三段正面单人，拳法和左右手都对、只触发一次，匹配目视出拳窗口 | 0/3 → 3/3 | 0/3 → 3/3（半身裁切） |
| Lite 全部 36 个输入上的 stab 触发次数 | 25 → 0 | 15 → 0 |

Full 精度模型 10 个输入中的 stab 触发全身 8→0、半身 5→0；它并非全部动作都更准确。真实视频没有明确的双手前推正样本，因此无法从零触发推导真推识别率；专门的合成正例和收拳重击回归已通过。8 个格挡只评估是否误触攻击，而不是格挡本身是否命中判定。原来串成直拳的这一段半身摆拳在二次修复后也通过；个别其他训练片段仍出现额外攻击；双人及侧背向视频依然是困难场景，不能算作完全正确。

## 复现（本地，不上传）

在仓库根目录，安装开发依赖，然后将合法、已获授权的恒定帧率视频放入 `video-replay-input/`，不要提交视频及人体数据：

```powershell
npm ci
python -m pip install -r scripts/real-video/requirements.txt
python scripts/real-video/extract.py video-replay-input --output video-replay-results --models lite full
node scripts/real-video/replay.mjs video-replay-results --baseline
node scripts/real-video/replay.mjs video-replay-results
npm run test:arm-evidence
```

对一批正面素材，可使用 `--crop "front-*"` 同时创建上半身视野，裁剪区需要人工核查。不要在不同 FPS 或慢镜之间把帧数等同真实速度。固定机位优先，必要时用 ffmpeg 无音频转码至恒定帧率。基线开关仅关掉本次 metric 二次判招，保留原本规则；本轮新增部分以此可比。Python 结果逐帧保留原始坐标、metric 估计、时间戳并复用 TS 判招，供调试使用。输出为本地文件。

对独立标注真视频创建 manifest（参考 demo-manifest.json），再运行：

```powershell
python scripts/real-video/score.py my-manifest.json video-replay-results
```

通过每个人/原始拍摄会话分组，开发集、验证集完全分离；同一人的不同机位和裁剪不能跨集合。按实际事件一对一匹配动作类别、左右手及人工标定时间窗口，重复触发算 FP，漏识别算 FN，错拳算一 FP 一 FN。上半身不得输出腿招。脚步走动需要另标注持续时间/方向，不能拿逐帧静止的分类数量凑准确率。

## 95% 验收目标

- 推荐每种主要动作独立测试至少 100 次，来自多名不同体型/性别/站姿的成年人，25/30/60 FPS、前后距离、光照、全身和半身分开。视频互不重叠，至少 5 名从未参与调参的玩家；样本多则更有说服力。
- 目标 **两种模式分别** 宏平均事件 F1 ≥95%，同时所有主要动作召回率和精确率 ≥95%，静止/格挡负样本正确率 ≥95%。不仅有拳，还要上勾、摆拳、闪避、双手推、腿招以及走动；禁止把格挡示范无误判等同已全部正确识别。真实摄像头端到端延迟和出入镜、不同设备必须单独实测。
- 参考 [Punch_DL](https://github.com/balezz/Punch_DL)（240 拳的标注）、[BoxingVI](https://github.com/Bikudebug/BoxingVI)（6,915 拳段，按参与者分割）作为候选；在用于商用游戏训练前核对许可和原始录像权利。双人格斗比赛不等于正面单人摄像头。
- [stick_fighter_game](https://github.com/devanjanmishra/stick_fighter_game) 的本地视频->动作事件->训练/校验流水线值得研究，但其报告的指标不是本游戏的成绩，仓库中未取得可用的原始训练视频。无需先引入庞大网络；等获得足量合规、真实、独立分组样本后，再比较规则与轻量时序分类器。

本轮标注开发子集（每模式 3 个目视标注单人出拳 + 8 个格挡无攻击负样本）最终两种模式各 11/11 通过；不能代表独立人群的 95%。窗口标注是开发用，尚未由多人独立复核。另有 7,700 个旧规则随机回放场景与 200 个 metric 深度抖动负例、12 次 metric 主动攻击/收拳复位的合成回归。Chrome 二进制在新云容器不可用，下载失败，未完成浏览器录制视频端到端重测。

## Phase 70 follow-up
See [phase 70 results](REAL-VIDEO-PHASE70.md) and [source provenance](REAL-VIDEO-PHASE70-LICENSES.md). Avoid describing historical replay, repeated captures or broad windows as independent accuracy. To inspect actual game capture latency, run `browser-pixel-game-age.mjs` with `PIXEL_GAME_INPUT` (silent local MP4), `PIXEL_GAME_REPORT`, `CHROME_BIN`, `PIXEL_GAME_PROFILE=upper|full`, `PIXEL_GAME_EXECUTION=main|worker`, and optionally `PIXEL_GAME_SOFTWARE_SCALE`. Compare identical sources across repeated serial runs; first render submission is not physical display latency.

## Phase 71 follow-up
See [phase 71 results](REAL-VIDEO-PHASE71.md) and [source provenance](REAL-VIDEO-PHASE71-LICENSES.md). Source-clock gaps, visible joint ownership and game contact/damage verification are independent requirements: a successful cold recognition replay does not establish live inference accuracy. Report only recoverable raw PTS observations, keep excluded runs and exact producer results separate, and do not count multiple crops or delivery phases as new participants.

## Phase 163 — provenance and heading checks
For formal release manifests, keep a stable anonymised participant_id equal to group, original source_recording_sha256, original non-overlapping source_window_ms bounds (half-open, millisecond), and explicit subject_reviewed: true and labels_reviewed: true only after verifying identity grouping and action labels. Bind an original whole recording to the extracted source_sha256; for a verified trimmed child, supply the independently verified source_parent_sha256 from its derivation manifest. Do not invent parent hashes, identities or review approvals. A source or participant may never occur in both development and validation; overlapping windows within one profile are not independent events. Full/upper of the same recording may be separately tested, never counted as two people. Legacy development manifests continue to score for debugging, but unverified lineage cannot satisfy the release gate. python scripts/real-video/test-release-gate.py verifies these constraints.
The reserved ArenaHeading module (fixed-lane / track-opponent strategy) is unit-tested through 144 target orientations, angle wrap and invalid positions; current game stays fixed. Before enabling track-opponent, replace lane movement clamp and hit-zone collision with planar positions, transform both combatants' local contact targets, and commit heading through an attack until recovery. Never mirror landmarks or add another 90-degree rotation. The five-heading retarget geometry test exercises the local skeleton transform, not a new free-roaming battle arena. The shipped single-player battle remains a fixed opposing X-axis rail. BODY_PREVIEW_MIRROR=1 node test/body-fight.browser.mjs toggles only CSS display reflection and verifies both anatomical punches still hit for the same damage in both camera profiles.
