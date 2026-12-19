# JellyTank

**English** · [简体中文](README.zh-CN.md)

**[Jelly impact](https://loaff123.github.io/JellyTank/#jelly)**　·　**[Wave tank](https://loaff123.github.io/JellyTank/#tank)**　·　[Measurements (in Chinese)](验收记录.md)

Drop a metal ball onto a block of jelly. How much can you weaken the jelly before a crack splits it in two? In the wave tank, drop 15 balls of equal size into the water, change their densities and watch them settle at different depths.

| Jelly impact | Wave tank |
|:--|:--|
| [![A metal ball sinks into the jelly](docs/impact.png)](https://loaff123.github.io/JellyTank/#jelly) | [![A wave breaks over the ramp](docs/wave.png)](https://loaff123.github.io/JellyTank/#tank) |
| [![The third impact leaves four pieces](docs/fracture.png)](docs/fracture.png) | [![Three groups of balls enter the water](docs/entry.png)](docs/entry.png) |

Open either experiment in **desktop Chrome with WebGPU and hardware acceleration enabled**. The lab opens in English. Choose **中文** at the top to switch to Simplified Chinese while keeping your experiment and measurements. Choose **Demos** for a guided run or **Manual** to change the parameters yourself.

## Three things to try

1. **Watch an impact.** Under **Demos**, choose a center hit, repeated hits or an off-center hit. For the fourth demo, open **Wave tank** and select **Demos**. Drag to take over the camera, or enable sound in the top right.
2. **Compare cracks.** Switch to **Manual** and open **Compare** in the jelly lab. Try 190, 106 and 54 J/m². Let each simulation run for at least half a second after impact. Compare the number of broken faces with the number of connected pieces. A crack can open while the base still holds the jelly together.
3. **Reverse buoyancy.** In the tank, click **Drop balls** to drop the balls. Once they settle, click **Swap densities** to swap densities. Dropping the balls again returns them to their starting positions while the water keeps moving. For a separate experiment, reset the tank and run only the paddle at 0.37 Hz. Compare strokes of 15, 40 and 76 cm.

**Compare** overlays the last three manual runs for each lab. Export them as CSV before leaving the page. Enter parameter values in the panel on the right, then click **Replay** to replay the run. Reset keeps the parameters you entered. **Defaults** returns them to their original values.

| Input | Action |
| --- | --- |
| **1** / **2** | Switch labs |
| **Space** | Pause or resume |
| **→** while paused | Advance 1/24 second |
| **R** | Replay |
| Drag / scroll / double-click | Orbit / zoom / reset the view |

## Run offline

[Download the ZIP](https://github.com/loaff123/JellyTank/archive/refs/heads/main.zip) and extract it. With Node.js 18 or later installed on Windows, double-click **启动实验室.cmd**. It opens the jelly lab in Chrome on an available local port. Keep the terminal open and press **Ctrl+C** to stop the server.

Run `node server.mjs --tank` to open the tank directly, or `node server.mjs --no-open` to start the server without launching a browser. Any static HTTP server can serve `index.html` and `src/` from the project root. Open `/index.html#jelly` or `/index.html#tank` over HTTP. Opening the HTML file directly can trigger local file restrictions. The browser handles simulation and rendering locally, with no third-party frontend libraries or external requests.

## How it works

- **Jelly** runs at 480 simulation steps per second on a hexahedral mesh with XPBD constraints. Contact work and local stretch drive crack growth. When a connection breaks, the solver redistributes mass across the nodes. Each piece continues to deform and collide. [Volume constraints](src/elastic.js) · [Fracture](src/fracture.js)
- **Water** runs at 96 steps per second. WebGPU compute shaders transfer mass and momentum from 692,632 primary water particles onto a staggered 3D grid. After pressure projection, the solver transfers the result back to the particles. The balls displace water, which in turn pushes on them through pressure and drag. [Solver](src/water.wgsl) · [Surface reconstruction](src/field.wgsl)
- **Camera presets** control the view and playback speed. The simulation determines the paths of the balls, when the jelly splits and where a wave breaks. [Demo sequence](src/director.js) · [Frame controls](src/scene.js)

## Capture a run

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

## Credits

The [*Jelly Impact and Wave Tank* brief](https://github.com/Wendystar0628/AI-All-Round-Bench) (《果冻冲击与造浪水槽》) comes from Wendystar0628. All four screenshots come from JellyTank running in the browser.
