# Blender 双主角模型

- 阿宅和小满的头脸、发型与服装由 Blender 4.3 建模。游戏从 public/models 读取两份 GLB，将 HEAD 和 OUTFIT 分别挂到 Three.js 的头部、躯干。可编辑的 .blend 是这些头部与服装场景，不是游戏动作文件。
- 奶油小熊卫衣与粉色马尾花裙保留；21 关每次首通时身形变化一点。袖肘、膝和小腿用连续表面沿骨骼弯曲；拳套和鞋仍接在原骨骼位置。
- GLB 不含动作库。Three.js 负责走位、骨骼姿态、外观切换与摄像头动作映射。未打包或上传原始参考图到生成服务。
- 从仓库根目录运行 Blender 的后台脚本：scripts/blender/create_azhai.py 和 scripts/blender/create_xiaoman.py。重建命令在脚本开头。
- REQUIRE_BLENDER_HEROES=1 时，test/avatar.browser.mjs 要求两份 GLB 正确载入。test/blender-hero-studio.mjs 用中性灯光渲染两人，请以 HERO_STUDIO_SHOTS 指定输出目录，并以 CHROME_BIN 指定 Chrome/Chromium。
