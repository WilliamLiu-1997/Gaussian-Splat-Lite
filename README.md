<div align="center">

# Gaussian-Splat-Lite

[![npm version](https://img.shields.io/npm/v/gaussian-splat-lite)](https://www.npmjs.com/package/gaussian-splat-lite)
[![CI](https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/actions/workflows/ci.yml/badge.svg)](https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**Three.js Gaussian Splatting · WebGPU · Streaming**

High performance 3D Gaussian Splatting (3DGS) renderer for **Three.js** with **WebGPU**/**WebGL2**. Supports PLY, SPZ, SOG, and RAD files, with streaming LOD for RAD, SOG, and LCC2 scenes.

<div align="center">

**[Docs](https://gaussian-splat-lite.vercel.app/docs/) · [Try Live Demo](https://gaussian-splat-lite.vercel.app/examples/#basic-viewer) · [SOG/RAD Converter](https://gaussian-splat-lite.vercel.app/converter/)**

</div>

<p align="center">
  <a href="https://gaussian-splat-lite.vercel.app/viewer/">
    <img src="./.github/assets/default-demo.webp" alt="The Junk Shop dissolves into stardust and reappears as the camera gently swings from side to side" width="800">
  </a>
</p>

</div>

## Features

| Focus                     | What you get                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **WebGPU / WebGL2**       | Use the same Three.js scene API with either renderer                                                            |
| **Large-scene streaming** | Load RAD, SOG, and LCC2 detail as the camera moves, with smooth transitions                                     |
| **RAD / SOG conversion**  | Convert PLY or SPZ files to streamable RAD or SOG with levels of detail in the browser or from the command line |
| **Stochastic rendering**  | Optional transparency mode, with an experimental neural denoiser to smooth it                                   |
| **Depth of field**        | Focus on a subject and blur nearer and farther Splats with a perspective camera                                 |
| **GPU picking**           | Pick a surface along a world-space ray or at multiple points in one view                                        |
| **Offscreen capture**     | Render Splats to images, cube maps, and environment maps for reflections                                        |
| **SDF edits**             | Recolor or hide parts of a model without moving Splats                                                          |
| **Shader modifiers**      | Move, resize, or recolor Splats as they are drawn, in GLSL, WGSL, or TSL                                        |
| **Procedural models**     | Build a model from your own arrays or generate its attributes in a worker                                       |
| **Data and precision**    | Load URLs, files, or bytes; place local models in large GIS/ECEF scenes                                         |

## Installation

```sh
npm install gaussian-splat-lite three
```

The published package requires Three.js `>=0.187.0`. For this development branch, use the Three.js `188dev` build pinned in [package.json](package.json).

## Quick start

`SplatMesh` is a scene object. Add one `GaussianSplatRenderer` to display all visible Splat models in the scene.

### WebGPU

```js
import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";
import { GaussianSplatRenderer, SplatMesh } from "gaussian-splat-lite";

const renderer = new WebGPURenderer({ antialias: false });
await renderer.init(); // Initialize before constructing GaussianSplatRenderer.
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
camera.position.set(0, 0, 3);

const splatRenderer = new GaussianSplatRenderer({
  renderer,
});
scene.add(splatRenderer);

const splat = new SplatMesh({ url: "/assets/scene.spz" });
scene.add(splat);
await splat.initialized;

renderer.setAnimationLoop(() => renderer.render(scene, camera));
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
```

### WebGL2

`WebGPURenderer` automatically falls back to its WebGL2 backend when WebGPU is unavailable. To choose WebGL2 explicitly:

```js
const renderer = new WebGPURenderer({ antialias: false, forceWebGL: true });
await renderer.init();
```

For the classic WebGL renderer, replace the WebGPU renderer creation and initialization with:

```js
const renderer = new THREE.WebGLRenderer({ antialias: false });
```

Keep the rest of the example unchanged. When switching renderers, you can reuse loaded models. For streamed scenes, create a new scheduler for the new renderer.

## Stochastic rendering

Sorted alpha blending is the default. To enable stochastic rendering:

```js
splatRenderer.stochastic = true;
```

This mode produces visible noise. Smooth it with the [experimental neural denoiser](docs/NeuralDenoiseNode.md), which supports WebGPU and WebGL2, including WebXR. See [Stochastic rendering](docs/StochasticRendering.md) for setup and requirements.

## Streaming large scenes

Choose a scheduler for your scene format. All three load detail as the camera moves and work on WebGPU and WebGL2.

- **RAD** with levels of detail (LOD) — [`RadStreamScheduler`](docs/RadStreamScheduler.md)
- **SOG** with `lod-meta.json` — [`SogStreamScheduler`](docs/SogStreamScheduler.md)
- **LCC2** with a `.lcc2` index — [`Lcc2StreamScheduler`](docs/Lcc2StreamScheduler.md)

Each `addSource()` call returns a stable ID immediately. Use [`streaming.getSource(id)`](docs/StreamSource.md) to change that input or await its `initialized` promise for metadata. To wait for visible data, start the render loop and await `streaming.firstRenderable`.

The default budget is 1.5 million Splats on mobile and 2.5 million on desktop. Set `splatBudget` to override it. For WebXR, [update streaming after the eye cameras](docs/RadStreamScheduler.md#webxr).

Replace the `SplatMesh` loading code and animation loop in the quick start with the example for your format.

**RAD** — Use a `.rad` file as the source and update the resolution after resizing.

```js
import { RadStreamScheduler } from "gaussian-splat-lite";

const streaming = new RadStreamScheduler();
scene.add(streaming.group);
streaming.setCamera(camera);
streaming.setResolutionFromRenderer(camera, renderer); // CSS pixels; again after resizing.
const sourceId = streaming.addSource({ url: "/assets/scene.rad" });

renderer.setAnimationLoop(() => {
  streaming.update();
  renderer.render(scene, camera);
});

// The update loop must be running before awaiting the first visible data.
await streaming.firstRenderable;

// When removing the model:
// streaming.dispose();
// streaming.group.removeFromParent();
```

**SOG** — Use `lod-meta.json` as the source. No resolution setting is needed.

```js
import { SogStreamScheduler } from "gaussian-splat-lite";

const streaming = new SogStreamScheduler();
scene.add(streaming.group);
streaming.setCamera(camera);
const sourceId = streaming.addSource({
  url: "/assets/scene/lod-meta.json",
});

renderer.setAnimationLoop(() => {
  streaming.update();
  renderer.render(scene, camera);
});
await streaming.firstRenderable;

// Remove one input without rebuilding the scheduler:
// streaming.removeSource(sourceId);
```

**LCC2** — Use the `.lcc2` index as the source and reuse the SOG animation loop.

```js
import { Lcc2StreamScheduler } from "gaussian-splat-lite";

const streaming = new Lcc2StreamScheduler();
scene.add(streaming.group);
streaming.setCamera(camera);
const sourceId = streaming.addSource({ url: "/assets/scene/meta.lcc2" });
```

## Documentation

**Rendering**

- [GaussianSplatRenderer](docs/GaussianSplatRenderer.md) — Depth of field, sorting, GPU picking, and on-demand rendering.
- [Splat shader modifiers](docs/SplatModifiers.md) — Move, resize, rotate, or recolor Splats while rendering.
- [Stochastic rendering](docs/StochasticRendering.md) — The optional transparency mode and how to smooth its noise.
- [Neural denoising (Experimental)](docs/NeuralDenoiseNode.md) — Neural denoising on WebGPU and WebGL2, including per-eye WebXR rendering with `NeuralDenoiseXR`.
- [SplatCapture](docs/SplatCapture.md) — Offscreen images, pixel readback, cube maps, and environment maps.

**Models**

- [SplatMesh](docs/SplatMesh.md) — Loading, transforms, animation, and raycasting.
- [SplatLoader](docs/SplatLoader.md) — Three.js-style loading, progress, cancellation, and split files.
- [SplatFileType](docs/SplatFileType.md) — PLY, SPZ, SOG, and RAD formats.
- [postDecode](docs/PostDecode.md) — Change Splats while a model loads.
- [SplatEdit](docs/SplatEdit.md) — Recolor, fade, or hide parts of a model.
- [SplatEditSdf](docs/SplatEditSdf.md) — Define a shape and the color or opacity to apply inside it.
- [SplatEditBlind](docs/SplatEditBlind.md) — Recolor, fade, or hide Gaussians using SOG v3 Blind fields.
- [SplatEditBlindField](docs/SplatEditBlindField.md) — Select a field by an exact value or an inclusive range.
- [Splats](docs/Splats.md) — Read a loaded model's data.
- [ProceduralSplats](docs/ProceduralSplats.md) — Build a model from your own arrays.

**RAD and SOG conversion**

- [Building RAD files](docs/BuildRad.md) — Convert models to streamable RAD with quality LOD. [Browser API example](docs/BuildRad.md#browser-api).
- [Building SOG files](docs/BuildSog.md) — Convert PLY or SPZ to streamed SOG v3 with LOD and SH4. [Browser API example](docs/BuildSog.md#browser-api).

**Large Scene streaming**

- [RadStreamScheduler](docs/RadStreamScheduler.md) — Large RAD scenes with adaptive detail.
- [SogStreamScheduler](docs/SogStreamScheduler.md) — Large SOG scenes with adaptive detail.
- [Lcc2StreamScheduler](docs/Lcc2StreamScheduler.md) — LCC2 scenes with adaptive detail.
- [StreamSource](docs/StreamSource.md) — Placement, effects, and Splat queries for one streaming input.

## Development

Requires Node.js 22.12 or later, Rust via `rustup`, and the `wasm32-unknown-unknown` target. `build:wasm` installs `wasm-pack` through Cargo if needed.

```sh
npm ci
npm run build:wasm
npm run dev
```

See [Contributing](CONTRIBUTING.md#validation) for validation commands. `npm run build` emits ESM, CommonJS, declarations, and source maps in `dist/`.

## Acknowledgements

Gaussian Splat Lite uses [Spark](https://github.com/sparkjsdev/spark) and [SuperSplat](https://github.com/playcanvas/supersplat) as reference implementations.

## License

Licensed under [Apache 2.0](LICENSE). See [NOTICE](NOTICE) and [third-party licenses](THIRD_PARTY_LICENSES.md) for attribution.
