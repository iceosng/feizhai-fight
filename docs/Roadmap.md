# GIE Roadmap

> 路线速查。完整设计见 **[Project-Bible.md](./Project-Bible.md)**（唯一事实来源）。

## 版本规划

| 版本 | 范围 | 关键交付 |
|---|---|---|
| **v0.1** | 最小闭环 | Godot + MediaPipe；Jump / Punch / Wave（Rule 识别器）；基础 SDK |
| **v0.2** | 数据闭环 | Recorder + Dataset；Studio 录制/标注 MVP |
| **v0.3** | AI 识别 | AIRecognizer（ST-GCN 起步）；模型管理；Arbiter 多识别器仲裁 |
| **v0.5** | Web 生态 | Three Studio；Three Adapter；WebXR；Motion Viewer |
| **v1.0** | 多引擎 GA | Unity + UE + Godot + Three 全适配；Plugin Marketplace；开源发布 |

## 设计原则

每个版本**只横向扩展 Adapter / Recognizer**，核心 `Human` 与 `Game Event` 标准保持**稳定不变**。变化永远只发生在两端（捕获技术、游戏引擎），中间标准不动。

## 长期方向（见 Part 16）

人体输入系统 · 多人 · VR/AR · 机器人 · 数字人 · 云端训练 · 成为"人体交互领域的标准层"。

## 开源时点

v1.0 GA 时正式开源核心与主流 Adapter；高级 AI 模型 / 预训练权重 / 云端训练走商业版与 Plugin Marketplace。
