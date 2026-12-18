# JellyTank · 物理实验室

**[Jelly impact · 果冻冲击](https://loaff123.github.io/JellyTank/#jelly)**　·　**[Wave tank · 造浪水槽](https://loaff123.github.io/JellyTank/#tank)**　·　[Measurements · 实测数据](验收记录.md)

[English](#english) · [简体中文](#简体中文)

Drop a metal ball onto a block of jelly. How much can you weaken the jelly before a crack splits it in two? In the wave tank, drop 15 balls of equal size into the water, change their densities and watch them settle at different depths.

| Jelly impact · 果冻冲击 | Wave tank · 造浪水槽 |
|:--|:--|
| [![A metal ball sinks into the jelly · 金属球压入莓果，周围向外鼓起](docs/impact.png)](https://loaff123.github.io/JellyTank/#jelly) | [![A wave breaks over the ramp · 浪峰越过斜坡，水舌向前翻卷](docs/wave.png)](https://loaff123.github.io/JellyTank/#tank) |
| [![The third impact leaves four pieces · 第三次冲击后果冻沿裂口分成四块](docs/fracture.png)](docs/fracture.png) | [![Three groups of balls enter the water · 球入水激起水冠，三组球开始下潜](docs/entry.png)](docs/entry.png) |

## English

Open either experiment in **desktop Chrome with WebGPU and hardware acceleration enabled**. The controls are in Simplified Chinese. Click **预设演示** for a guided run or **手动实验** to change the parameters yourself.

### Three things to try

1. **Watch an impact.** Under **预设演示**, choose a center hit, repeated hits or an off-center hit. The fourth demo takes you to the wave tank. Drag to take over the camera, or enable sound in the top right.
2. **Compare cracks.** Switch to **手动实验** and open **实验对照** in the jelly lab. Try 190, 106 and 54 J/m². Let each simulation run for at least half a second after impact. Compare the number of broken faces with the number of connected pieces. A crack can open while the base still holds the jelly together.
3. **Reverse buoyancy.** In the tank, click **释放小球** to drop the balls. Once they settle, click **对调浮沉** to swap densities. Dropping the balls again returns them to their starting positions while the water keeps moving. For a separate experiment, reset the tank and run only the paddle at 0.37 Hz. Compare strokes of 15, 40 and 76 cm.

**实验对照** overlays the last three manual runs for each lab. Export them as CSV before leaving the page. **重播** replays the current settings. Reset keeps the parameters you entered. Restore defaults returns them to their original values.

| Input | Action |
| --- | --- |
| **1** / **2** | Switch labs |
| **Space** | Pause or resume |
| **→** while paused | Advance 1/24 second |
| **R** | Replay |
| Drag / scroll / double-click | Orbit / zoom / reset the view |

### Run offline

[Download the ZIP](https://github.com/loaff123/JellyTank/archive/refs/heads/main.zip) and extract it. With Node.js 18 or later installed on Windows, double-click **启动实验室.cmd**. It opens the jelly lab in Chrome on an available local port. Keep the terminal open and press **Ctrl+C** to stop the server.

Run `node server.mjs --tank` to open the tank directly, or `node server.mjs --no-open` to start the server without launching a browser. Any static HTTP server can serve `index.html` and `src/` from the project root. Open `/index.html#jelly` or `/index.html#tank` over HTTP. The browser handles simulation and rendering locally, with no third-party frontend libraries or external requests.

### How it works

- **Jelly** runs at 480 simulation steps per second on a hexahedral mesh with XPBD constraints. Contact work and local stretch drive crack growth. When a connection breaks, the solver redistributes mass across the nodes. Each piece continues to deform and collide. [Volume constraints](src/elastic.js) · [Fracture](src/fracture.js)
- **Water** runs at 96 steps per second. WebGPU compute shaders transfer mass and momentum from 692,632 primary water particles onto a staggered 3D grid. After pressure projection, the solver transfers the result back to the particles. The balls displace water, which in turn pushes on them through pressure and drag. [Solver](src/water.wgsl) · [Surface reconstruction](src/field.wgsl)
- **Camera presets** control the view and playback speed. The simulation determines the paths of the balls, when the jelly splits and where a wave breaks. [Demo sequence](src/director.js) · [Frame controls](src/scene.js)

### Capture a run

Set the viewport size and wait for `window.videoExport` to load. Its `runs` list contains `jelly-center` (8 s), `jelly-multi` (10 s), `jelly-offset` (8 s) and `tank-full` (20 s), in that order. The following example steps through the wave tank at 24 fps.

```js
const api = window.videoExport
try {
  const { frames } = await api.begin('tank-full', { fps: 24 })
  for (let i = 0; i < frames; ++i) {
    await api.frame(i)
    // Capture the browser viewport here.
  }
} finally {
  api.end()
}
```

Use a positive integer frame rate. Export hides the controls, mutes sound and sets the time from the frame index. Heavy scenes can slow down live playback without changing the exported duration. See the [test notes in Chinese](验收记录.md) for measurements and model limitations.

### Credits

Built from scratch with Codex for the *Jelly Impact and Wave Tank* brief (《果冻冲击与造浪水槽》) in Wendystar0628’s AI-All-Round-Bench. All four screenshots come from JellyTank running in the browser.

## 简体中文

[在线体验果冻冲击](https://loaff123.github.io/JellyTank/#jelly) · [在线体验造浪水槽](https://loaff123.github.io/JellyTank/#tank) · [查看实测数据](验收记录.md)

在桌面 Chrome 里做两个三维物理实验。给果冻换一种结实度，看同一颗球能不能把它砸开。让十五颗同样大小的球落进水槽，改变它们的密度，再把推板的行程慢慢加大。

### 运行

在线版需要支持 WebGPU 并启用硬件加速的桌面浏览器。打开后，选择 **预设演示** 看完整过程，或用 **手动实验** 自己调参数。

要在本机离线运行，先[下载项目](https://github.com/loaff123/JellyTank/archive/refs/heads/main.zip)并解压。Windows 下双击 **启动实验室.cmd**。它会选择空闲本机端口，在 Chrome 新窗口打开果冻实验台。使用时保留命令窗口，结束后关闭该窗口或按 Ctrl+C。直接双击 HTML 会受浏览器的本地文件限制。

启动器使用本机 Node.js 18 或更新版本。也可以在此目录运行 `node server.mjs --tank` 直达水槽，或用 `node server.mjs --no-open` 只启动服务。其他静态服务器以本目录为根也可以。入口为 `/index.html#jelly` 和 `/index.html#tank`。使用启用图形加速和 WebGPU 的桌面 Chrome。无安装步骤、外网请求或第三方前端库。计算和绘制都在浏览器里完成。

### 先试这三件事

1. 在右侧点 **预设演示**，选片段并播放。正中、连击和偏心在果冻台，风浪在水槽。右上角可开启音效。
2. 切回 **手动实验**，在果冻台点 **实验对照**。依次运行 190、106、54 J/m² 三组，每组至少观察到冲击后半秒。比较断面数和连通块数。右侧参数可以直接输入，点 **重播** 就能用当前参数从头再做。
3. 在水槽 **释放小球**，等分层后点 **对调浮沉**。也可重置后只开造浪，固定 0.37 Hz，分别试 15、40、76 cm 推幅。重新放球会把同一批球提回起点，水流保留。

**实验对照** 叠加每台最近的三组手动记录，支持导出 CSV。记录只保留在当前页面。按 1 / 2 切换实验，空格暂停或继续，暂停时按 → 前进 1/24 秒，R 重播。拖动旋转、滚轮缩放、双击复位。演示中拖动可接管镜头。重置保留参数，恢复默认会还原参数。

### 模拟原理

- **果冻**用六面体体积网格和 XPBD 约束，每秒求解 480 步。接触做功和局部拉伸决定裂纹的出现与生长。断开后重新分配节点质量，各块继续变形、碰撞。[体积约束](src/elastic.js) · [断裂](src/fracture.js)
- **水槽**每秒求解 96 步。WebGPU 计算着色器把 692,632 个主水粒子的质量和动量传给三维交错网格，再将压力投影结果传回粒子。运动的球排开水，压力和阻力也改变球的运动。[求解器](src/water.wgsl) · [液面重建](src/field.wgsl)
- **镜头**按预设改变观察角度和播放速度。放球后物体如何运动、何时开裂、波峰在哪里翻卷，由模拟计算。[演示编排](src/director.js) · [逐帧控制](src/scene.js)

### 逐帧导出

在页面加载好后调用 `window.videoExport`。按 `runs` 顺序为 `jelly-center` 8 秒、`jelly-multi` 10 秒、`jelly-offset` 8 秒、`tank-full` 20 秒。设置好窗口大小后，例如以 24 fps 取得风浪段的全部画面。

```js
const api = window.videoExport
try {
  const { frames } = await api.begin('tank-full', { fps: 24 })
  for (let i = 0; i < frames; ++i) {
    await api.frame(i)
    // 在这里由调用方截取浏览器画面
  }
} finally {
  api.end()
}
```

支持正整数帧率。导出时隐藏界面、静音，帧号决定时间。预览在重负载时会放慢，导出片长保持不变。实测方法、模型近似和局限见同目录《验收记录.md》。运行只用 `index.html` 和 `src/`，本机启动器另用上述 CMD 和 `server.mjs`。

### 题目来源

题目《果冻冲击与造浪水槽》出自 Wendystar0628 的 AI-All-Round-Bench。本项目使用 Codex 从零实现。上图均截自 JellyTank 的浏览器运行画面。
