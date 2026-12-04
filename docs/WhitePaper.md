# Game Interaction Engine (GIE) — White Paper

> 精简版定位说明。完整设计见 **[Project-Bible.md](./Project-Bible.md)**（唯一事实来源）。

## Slogan

> **「让人体交互成为游戏中的一等输入设备。」**
> *Making Human Interaction a First-Class Input for Games.*

## 一句话定位

GIE 是一套**人体交互标准层 / 中间件**：把任意捕获源（摄像头、VR、IMU）的人体动作，统一转换成游戏引擎（Godot / Unity / UE / Three）能直接消费的标准交互事件。

## 解决的问题

今天开发者要为"每个模型 × 每个引擎"重写一遍动作→事件的胶水代码。GIE 用两个标准契约消灭这种重复：

- **`Human`**：所有捕获源归一化后的标准人体模型（Runtime 唯一真相源）。
- **`Game Event`**：所有引擎统一接收的标准交互事件。

## 我们不做

不自研姿态估计算法、不做游戏引擎、不做通用 CV 平台、不做硬件、不绑定某家 AI。

## 最大创新

> 不是某个更好的算法，而是**建立了一套统一的人体交互数据标准**。

未来 MediaPipe / MoveNet / OpenPose / VR / XR / Leap Motion，甚至新硬件，全部汇入 `Human Runtime`；Godot / Unity / Three / UE 全部收到 `Game Event`。开发者彻底不用关心底层。

## 架构速览

```
捕获源 → Pose Adapter → Human Runtime → Motion → Recognizer → Game Event → Engine Adapter → 游戏
```

## 路线

- **v0.1** Godot + MediaPipe + Jump/Punch/Wave
- **v0.2** Recorder + Dataset
- **v0.3** AI Recognizer
- **v0.5** Three Studio + WebXR
- **v1.0** 多引擎 GA + 开源

详见 [Roadmap.md](./Roadmap.md) / [Project-Bible.md Part 13](./Project-Bible.md#part-13-roadmap)。
