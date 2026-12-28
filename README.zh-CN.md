# 小黑 · 溪畔小院

[English](README.md) · **简体中文** · [在线游玩](https://yxcy1110.github.io/Xiaohei-s-Garden/garden-zh.html?lang=zh-Hans)

## 创作参考

这个非官方同人 Demo 参考了 **《罗小黑战记》** 中小黑的神态和日常动作，造型比例与圆润轮廓参考了 **罗小黑官方盲盒**。小动作的时机、停顿和交互反馈也借鉴了 [Cat Cursor](https://cat-cursor-xi.vercel.app/#sheet)。以上作品及角色归各自权利人所有。

动画的节奏、姿势和表情参考了以下四段由 **Kling 4.5（可灵）** 生成的视频。可在动作室载入视频，逐帧对照三维动作。

| 参考视频 | 约时长 |
| --- | --- |
| [甲 · 梦醒与长跃](references/reference-a.mp4) | 30 s |
| [乙 · 追逐与飞扑](references/reference-b.mp4) | 30 s |
| [乙 · 白底版](references/reference-b-white-4s.mp4) | 4 s |
| [丙 · 小黑的一天](references/reference-c.mp4) | 45 s |

## 项目简介

这是一座用 Three.js 搭建、可以离线游玩的小院。

小黑会自己去溪边喝水、在草地上追球，困了就找地方打盹。你可以绕着小院看日出、下雪和春天的冰面融化，也可以接手控制，让小猫跑跳、游泳，或者把它提起来再松手。

## 如何运行

每次推送到 `main`，[自动发布工作流](.github/workflows/pages.yml) 会检查素材和翻译，构建中英文页面，再将 `dist/` 目录里的内容发布到 GitHub Pages。

用支持 WebGL 2 的浏览器打开 `garden-zh.html` 或 `garden-en.html`，推荐 Chrome 或 Edge。任意一个文件都能独立离线游玩。若还要从设置打开动作室、作品页和手册，请保留完整的 `dist/` 目录。

在小院右上角的工具栏里，点「设置」旁的地球按钮 **English** 或 **中文**，即可切换语言。切换时保留当前操作和视角，浏览器允许本地存储时会记住选择。

**从源码构建** 时，准备 Node.js 22.15 或更高版本和 pnpm 11。已测试 Node.js 24 搭配 pnpm 11.25.0。在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
```

构建后打开 `dist/` 下的页面。生成的 HTML 不随 Git 分发。

| 文件 | 用途 |
| --- | --- |
| `index.html` | 直接进入小院 |
| `garden-zh.html` | 双语游戏，默认中文 |
| `garden-en.html` | 双语游戏，默认英文 |
| `studio.html` | 编辑关键帧，载入本地视频逐帧对照 |
| `physics.html` | 多角度检查角色绑定与软体回弹 |
| `gallery.html` | 查看示范动作、手册和工具入口 |

只构建默认英文的游戏单文件可在安装依赖后运行 `node tools/build.mjs englishGame`。构建使用仓库里的模型、动作和 Three.js 模块，不需要 Blender、FFmpeg 或原始参考视频。

## 先试试扔球

点玩具篮里的 **衔回**，再点离小猫几步远的空草地，等它跑过去把球叼回来。也可以直接拖动小球，甩得越快，球飞得越远。

| 想做什么 | 操作 |
| --- | --- |
| 绕着看 | 拖空白处旋转，滚轮或双指缩放。双击小猫看正脸，按 **O** 看全景 |
| 改变光影 | 按 **Y** 打开天色。四季、时段、天气各自流转，手选只暂停对应一栏，再选「流转」即可继续 |
| 切换角色画法 | 按 **T** 打开设置，选择「角色画法」。小黑和嘿咻会同步切换 |
| 自己带路 | 按 **T** 打开设置，选「手动带路」。用 **WASD**、方向键、触屏摇杆或点地面移动，按住 **Shift** 疾跑 |
| 玩动作 | **空格** 跳跃或划水，**F** 飞扑，**R** 翻滚，**C** 坐下，**X** 趴下，**Z** 睡觉 |
| 换表情 | 按 **B** 打开表情，试试「星星眼」和「开心」。按 **0** 恢复自然 |
| 提起或按压 | 手动模式按 **G** 切换工具，按住小猫向上拖动再松手 |

每次打开都从「自主活动」开始。想看小猫在做什么，可以在设置里打开「行为提示」。选择「开始记录」可以保存互动数据，切换到「手动带路」后在「录制与回放」里重看。中英文游戏共用动作和回放格式。

电脑默认开启景深，焦点跟随小黑，拉到全景时远景会恢复清晰。可在 **设置 → 画质 → 景深** 关闭，切换画质档位时会保留选择。手持模式不使用景深。

## 猫咪百态

在小院里选 **设置 → 手动带路**，再打开 **更多 → 猫咪百态**。这里有 16 个动作，包括两爪洗脸、挠耳、伏猎、连环拍、侧身螃蟹跳和坐起来讨抱。动作室的 **动作库 → 猫咪百态** 可以循环预览、逐帧调整并保存同一批动作。

等纸团、小球或响豆停在前爪能够到的地方，选 **连环拍**。小黑会原地左拍、右拍，最后用左爪轻按一下。只有碰到爪面的玩具才会滚开。

- 打开 `studio.html#garden-swat`，以 **0.5×** 看左右连环拍。参考 [Cat Cursor](https://cat-cursor-xi.vercel.app/#sheet) 的 Left paw 和 Right paw，先把重心交给支撑爪，再向侧后收肘、翻腕前拍。暂停后看第 13、17 帧的左爪，再看第 30、34 帧的右爪。选 **四爪** 下的左前爪或右前爪，可单独调节「向侧后蓄力」。
- 打开 `studio.html#garden-ask-hug`，从侧面观察第 69 帧。对照[真猫坐起时的前爪动作](https://littlebuddythecat.com/tag/begging-paws/)，看后腿如何承重，前爪如何在胸前回收。

## 查看步态

在 `studio.html` 的 **动作库 → 骨架与步态** 里选择行走、疾跑、慢走、跳跃、伸腰或游泳。按 **B** 开关骨架，按 **H** 开关手柄，绿色圆圈标出支撑脚的目标位置。用 `studio.html#garden-walk` 或 `studio.html#garden-run` 可直接以 **0.25×** 查看肩髋交替承重和尾巴回摆。动作室和小院共用同一份动作文件，小院还会根据转向和地形调整姿势。

## 源码与测试

- `apps/` 放游戏、入口和动画工具。
- `packages/` 放动作采样、角色绑定、物理和平台代码。
- `assets/` 放中性母模、可编辑动作和界面图片。`vendor/three/` 包含 [Three.js 许可](vendor/three/THREE-LICENSE)。
- `tools/` 放离线构建和检查工具，`tests/` 放自动化测试。

运行 `pnpm test` 做基础检查，`pnpm lint` 检查代码，`pnpm run test:browser` 验证浏览器交互。浏览器测试需要本机安装支持 WebGL 2 的 Chrome。

修改 `tools/motion/` 下的动作草稿后，可用 `node tools/motion/drafts.mjs 连环拍 --write` 重新生成指定动作，这会覆盖对应的 JSON 文件。修改骨骼或蒙皮后，运行 `node tests/physics/library.mjs --substeps 行走 疾跑 游泳 连环拍 讨抱`，逐个物理步检查骨架和软体的穿插、翻转与体积。省略动作名可检查整个动作库。

构建记录、验收截图和缓存默认写在仓库外的 `../kitten-local/artifacts/`，可用 `KITTEN_ARTIFACTS` 改位置。动作室可直接载入本地视频。如果已有配套对照帧，构建前将 `KITTEN_REFERENCES` 指向外部参考目录即可把截图嵌入动作室。`references/` 里的四段视频不会打包进游戏 HTML。

[下载站立、下蹲、起身示例](assets/motions/studio/stand-squat-rise.json)

### 对比同一动作的性能

把上一版 `garden-zh.html` 另存为仓库外的 `../garden-before.html`，再用 `pnpm build` 构建新版。两版都要包含指定动作。等机器空闲后，依次运行下面两条命令。

```sh
node tests/render/frames/character.mjs --baseline ../garden-before.html --act 连环拍
node tests/render/frames/environment.mjs --baseline ../garden-before.html
```

第一条在桥上完整播放连环拍，预热后交替测量两版每帧消耗的 CPU 时间，包括姿态线程。省略 `--act 连环拍` 可测寻路和跳跃。第二条在 10 个机位对比绘制调用、三角形数量和画面。要测实际播放时的帧间隔，运行 `pnpm run test:performance`。

两条命令都沿用各版本的默认景深设置。与没有景深的旧版做同画质对比时，加上 `--no-lens`。运行 `node tests/render/frames/environment.mjs --lens` 可以单独对照本版的景深开关效果。

## 许可

项目代码采用 [MIT 许可](LICENSE)。涉及的角色、美术作品、参考视频与第三方组件仍归各自权利人所有，适用各自的许可。
