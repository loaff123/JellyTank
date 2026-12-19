# JellyTank · 物理实验室

[English](README.md) · **简体中文**

[在线体验果冻冲击](https://loaff123.github.io/JellyTank/?lang=zh#jelly) · [在线体验造浪水槽](https://loaff123.github.io/JellyTank/?lang=zh#tank) · [查看实测数据](验收记录.md)

在桌面 Chrome 里做两个三维物理实验。给果冻换一种结实度，看同一颗球能不能把它砸开。让十五颗同样大小的球落进水槽，改变它们的密度，再把推板的行程慢慢加大。

| 果冻冲击 | 造浪水槽 |
|:--|:--|
| [![金属球压入莓果，周围向外鼓起](docs/impact.png)](https://loaff123.github.io/JellyTank/?lang=zh#jelly) | [![浪峰越过斜坡，水舌向前翻卷](docs/wave.png)](https://loaff123.github.io/JellyTank/?lang=zh#tank) |
| [![第三次冲击后果冻沿裂口分成四块](docs/fracture.png)](docs/fracture.png) | [![球入水激起水冠，三组球开始下潜](docs/entry.png)](docs/entry.png) |

## 运行

在线版需要支持 WebGPU 并启用硬件加速的桌面浏览器。上面的链接直接打开中文版。默认首页为英文，点击页顶的 **中文** 或 **English** 可切换语言，保留当前实验和测量记录。打开后，选择 **预设演示** 看完整过程，或用 **手动实验** 自己调参数。

要在本机离线运行，先[下载项目](https://github.com/loaff123/JellyTank/archive/refs/heads/main.zip)并解压。Windows 下双击 **启动实验室.cmd**。它会选择空闲本机端口，在 Chrome 新窗口打开果冻实验台。使用时保留命令窗口，结束后关闭该窗口或按 Ctrl+C。直接双击 HTML 会受浏览器的本地文件限制。

启动器使用本机 Node.js 18 或更新版本。也可以在此目录运行 `node server.mjs --tank` 直达水槽，或用 `node server.mjs --no-open` 只启动服务。其他静态服务器以本目录为根也可以。入口为 `/index.html#jelly` 和 `/index.html#tank`。使用启用图形加速和 WebGPU 的桌面 Chrome。无安装步骤、外网请求或第三方前端库。计算和绘制都在浏览器里完成。

## 先试这三件事

1. 在右侧点 **预设演示**，选片段并播放。正中、连击和偏心在果冻台，风浪在水槽。右上角可开启音效。
2. 切回 **手动实验**，在果冻台点 **实验对照**。依次运行 190、106、54 J/m² 三组，每组至少观察到冲击后半秒。比较断面数和连通块数。裂口张开时，果冻底部可能仍然相连。右侧参数可以直接输入，点 **重播** 就能用当前参数从头再做。
3. 在水槽 **释放小球**，等分层后点 **对调浮沉**。也可重置后只开造浪，固定 0.37 Hz，分别试 15、40、76 cm 推幅。重新放球会把同一批球提回起点，水流保留。

**实验对照** 叠加每台最近的三组手动记录，支持导出 CSV。记录只保留在当前页面，离开前请导出。按 1 / 2 切换实验，空格暂停或继续，暂停时按 → 前进 1/24 秒，R 重播。拖动旋转、滚轮缩放、双击复位。演示中拖动可接管镜头。重置保留参数，恢复默认会还原参数。

## 模拟原理

- **果冻**用六面体体积网格和 XPBD 约束，每秒求解 480 步。接触做功和局部拉伸决定裂纹的出现与生长。断开后重新分配节点质量，各块继续变形、碰撞。[体积约束](src/elastic.js) · [断裂](src/fracture.js)
- **水槽**每秒求解 96 步。WebGPU 计算着色器把 692,632 个主水粒子的质量和动量传给三维交错网格，再将压力投影结果传回粒子。运动的球排开水，压力和阻力也改变球的运动。[求解器](src/water.wgsl) · [液面重建](src/field.wgsl)
- **镜头**按预设改变观察角度和播放速度。放球后物体如何运动、何时开裂、波峰在哪里翻卷，由模拟计算。[演示编排](src/director.js) · [逐帧控制](src/scene.js)

## 逐帧导出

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

## 题目来源

[《果冻冲击与造浪水槽》](https://github.com/Wendystar0628/AI-All-Round-Bench)出自 Wendystar0628 的题集。上图均截自 JellyTank 的浏览器运行画面。
