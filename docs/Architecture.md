# GIE Architecture Reference

> 架构速查。完整设计见 **[Project-Bible.md](./Project-Bible.md)**（唯一事实来源）。

## 铁律（Architecture Iron Law）

> **Runtime 永远不知道**：MediaPipe、MoveNet、Godot、Three、Unity、UE、AI、Rule。
> **Runtime 只认识 `Human`。**
> **Recognizer 只认识 `Human`。**
> **Adapter 负责转换。Engine 负责游戏。**

## 数据流

```
Camera → Pose Provider → Adapter → Human Runtime → Motion Analyzer
       → Interaction Recognizer → Game Event → Engine Adapter → Game
```

## 各层边界

| 层 | 认识外部库？ | 输入 | 输出 |
|---|---|---|---|
| Pose Provider | 是 | 图像帧 | raw keypoints |
| Pose Adapter | **是（仅此处）** | raw keypoints | `Human` |
| Human Runtime | **否** | `Human` | `Human` |
| Motion Analyzer | **否** | `Human` | `Motion` |
| Interaction Recognizer | **否** | `Human`,`Motion` | `Interaction` |
| Game Event | **否** | `Interaction` | `Game Event` |
| Engine Adapter | **是（仅此处）** | `Game Event` | 引擎调用 |
| Game | 否 | `Game Event` | 表现 |

## 依赖方向约束（CI 强制）

- `runtime` 包**禁止** import `adapters/*`、`ai/*` 及任何引擎/姿态库。
- `interaction` 包**禁止** import 引擎/姿态库。
- 引擎/姿态库**只允许**出现在 `packages/adapters/*`。
- 详见 [Project-Bible.md Part 15](./Project-Bible.md#part-15-coding-standard)。

## 包结构

```
packages/
├── runtime/  motion/  interaction/  event/  sdk/
├── adapters/{mediapipe,movenet,openpose,godot,unity,unreal,three}
├── recorder/  ai/
```
