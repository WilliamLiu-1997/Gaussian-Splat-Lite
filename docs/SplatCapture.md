# SplatCapture

[Back to documentation](../README.md#documentation)

Pass the scene's [GaussianSplatRenderer](GaussianSplatRenderer.md) to `new SplatCapture({ splatRenderer, target })` to render offscreen. Read the image as pixels, use the render target as a texture, or capture a cube or environment map.

`SplatCapture` works with `WebGLRenderer` and with `WebGPURenderer` on both WebGPU and its WebGL2 fallback.

```js
import { SplatCapture } from "gaussian-splat-lite";

const capture = new SplatCapture({
  splatRenderer, // The GaussianSplatRenderer already in your scene.
  target: { width: 1920, height: 1080 },
});

const rgba = await capture.renderReadTarget({
  scene,
  camera,
  waitForSort: true,
});
// Uint8Array of 1920 × 1080 × 4 bytes, bottom row first.
```

Captures do not disturb what is on screen. Your render loop can keep running while one is in progress, and the display keeps its own camera and settings.

Captures use the current [SDF edits](SplatEdit.md), [Blind edits](SplatEditBlind.md), [shader modifiers](SplatModifiers.md), and [depth of field](GaussianSplatRenderer.md#depth-of-field) settings. Focus distance is measured from the capture camera.

Coming from 1.1.8? These were methods and options of `GaussianSplatRenderer`. They keep the same names on `SplatCapture`, except the cube captures' `update` option, which is gone: every capture shows the current scene and reuses earlier work while nothing has changed.

## Constructor options

| Option          | Type                        | Default     | Description                                                                                           |
| --------------- | --------------------------- | ----------- | ----------------------------------------------------------------------------------------------------- |
| `splatRenderer` | `GaussianSplatRenderer`     | Required    | The Splat renderer already in your scene                                                              |
| `target`        | `SplatCaptureTargetOptions` | `undefined` | [2D target settings](#render-to-a-target). Accepts `THREE.RenderTargetOptions` except `stencilBuffer` |

## Render to a target

Pass `target` to capture 2D images. Other options pass through to Three.js, so you can use `samples` to antialias scene meshes. The target keeps scene depth unless you set `depthBuffer: false`, which also disables stencil.

| Target option  | Type                    | Default            | Description                                                                                          |
| -------------- | ----------------------- | ------------------ | ---------------------------------------------------------------------------------------------------- |
| `width`        | `number`                | Required           | Width in pixels. Use a positive integer up to `8192 / superXY`                                       |
| `height`       | `number`                | Required           | Height in pixels. Use a positive integer up to `8192 / superXY`                                      |
| `superXY`      | `number`                | `1`                | Supersampling per axis, an integer from `1` to `4`. Readback averages the samples                    |
| `doubleBuffer` | `boolean`               | `false`            | Alternate between two targets, so `capture.target` keeps a finished image while the next one renders |
| `format`       | `THREE.PixelFormat`     | `RGBAFormat`       | Pixel readback requires `RGBAFormat`                                                                 |
| `type`         | `THREE.TextureDataType` | `UnsignedByteType` | Pixel readback requires `UnsignedByteType`. For HDR textures use `HalfFloatType` or `FloatType`      |
| `colorSpace`   | `THREE.ColorSpace`      | `SRGBColorSpace`   | Color space of the captured image                                                                    |

| Method                                             | Description                                                    |
| -------------------------------------------------- | -------------------------------------------------------------- |
| `renderTarget({ scene, camera, waitForSort })`     | Render the view and return the `THREE.RenderTarget` holding it |
| `readTarget()`                                     | Read RGBA bytes after awaiting `renderTarget()`                |
| `renderReadTarget({ scene, camera, waitForSort })` | Render and read the same frame in one call                     |

Both methods that render a 2D view default to `waitForSort: false`. On WebGL2, the first capture completes its sort. Later captures draw the current view with the last completed order while a new sort progresses across calls. For a live mirror, await `renderTarget()` before drawing the main view. If you render on demand, keep capturing on subsequent frames while `capture.needsRender` is true.

For a screenshot, pass `waitForSort: true` to finish sorting and draw the requested view in the same frame. This can make that frame slower. Pixel readback is still asynchronous. Native WebGPU always sorts before drawing.

`capture.target` always holds the latest finished render. Use `capture.target.texture` as a texture; its size includes supersampling.

Pixels come back as a `Uint8Array` of `width × height × 4` bytes, bottom row first, in the same layout on every renderer. The array is reused by later reads, so copy it with `rgba.slice()` if you need to keep it.

## Cube maps and environment maps

```js
const cube = await capture.renderCubeMap({
  scene,
  worldCenter: new THREE.Vector3(0, 1, 0),
  size: 256,
  hideObjects: [reflectiveMesh],
});
const faces = await capture.readCubeTargets(); // Six RGBA arrays.

const envMap = await capture.renderEnvMap({
  scene,
  worldCenter: reflectiveMesh.getWorldPosition(new THREE.Vector3()),
  hideObjects: [reflectiveMesh],
});
capture.recurseSetEnvMap(reflectiveMesh, envMap);
```

`target` is not needed when you only capture cube or environment maps.

| Method                           | Description                                                                         |
| -------------------------------- | ----------------------------------------------------------------------------------- |
| `renderCubeMap(options)`         | Render the six directions around a point and return a `THREE.CubeTexture`           |
| `readCubeTargets()`              | Read the latest cube map as six RGBA arrays                                         |
| `renderEnvMap(options)`          | Render a cube map and filter it into an environment map ready for `material.envMap` |
| `recurseSetEnvMap(root, envMap)` | Assign an environment map to every `MeshStandardMaterial` under `root`              |

| Cube option   | Type               | Default  | Description                                                                                                            |
| ------------- | ------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| `scene`       | `THREE.Scene`      | Required | Scene to capture                                                                                                       |
| `worldCenter` | `THREE.Vector3`    | Required | Capture position in world space                                                                                        |
| `size`        | `number`           | `256`    | Size of each face in pixels, an integer from `1` to `8192`                                                             |
| `near`        | `number`           | `0.1`    | Positive near clipping distance                                                                                        |
| `far`         | `number`           | `1000`   | Finite far clipping distance greater than `near`                                                                       |
| `hideObjects` | `THREE.Object3D[]` | `[]`     | Exclude these objects and their children from the capture. They remain visible on screen. SDF edits still apply        |
| `filter`      | `boolean`          | `false`  | `renderCubeMap()` only. Capture linear color with mipmaps, for filtering the cube map into an environment map yourself |

Cube faces are read in +X, −X, +Y, −Y, +Z, −Z order, with the same layout on every renderer. Each side face starts with its top (+Y) row.

Cube and environment captures show the objects on Three.js layer 0.

## Moving reflections

To keep a reflection up to date while an object moves, start a capture from your render loop without awaiting it, and keep showing the previous environment map until the next one is ready. Run one capture at a time. For a `MeshStandardMaterial` with `WebGLRenderer`:

```js
let reflectionPending = false;
let nextCaptureTime = 0;

renderer.setAnimationLoop((time) => {
  // Update the sphere's position and other animation here.
  if (!reflectionPending && time >= nextCaptureTime) {
    reflectionPending = true;
    nextCaptureTime = time + 100; // Adjust the update interval for your scene.
    capture
      .renderEnvMap({
        scene,
        worldCenter: sphere.getWorldPosition(new THREE.Vector3()),
        hideObjects: [sphere],
        size: 256,
      })
      .then((envMap) => {
        const previous = sphere.material.envMap;
        capture.recurseSetEnvMap(sphere, envMap);
        previous?.dispose();
      })
      .catch(console.error)
      .finally(() => {
        reflectionPending = false;
      });
  }
  renderer.render(scene, camera);
});
```

With `WebGPURenderer`, use a `MeshStandardNodeMaterial` and assign one `pmremTexture(envMap)` node to `material.envNode`. For each later capture, set that node's `.value` to the new environment map, then dispose the old one.

Each capture draws the scene six times, so update reflections less often than you render.

## Good to know

- **Await the result.** Every render and read method returns a promise.
- **The view is fixed when you call.** A capture uses the camera or `worldCenter` as it was at the call, even if it moves before the capture finishes.
- **Capture order.** Renders and `readCubeTargets()` run in order. `readTarget()` reads the current target without waiting for pending renders.
- **Splat settings follow your renderer.** Captures use the quality and blending options of the `splatRenderer` you passed in.
- **Stencil follows your renderer.** 2D, cube, and environment captures enable their stencil buffers when the Three.js renderer does. No capture option is needed. Setting `depthBuffer: false` disables stencil on a 2D target. The Splat renderer's `material` controls stencil masking for Splats.
- **Captures always use sorted rendering.** They use the [blend mode](GaussianSplatRenderer.md#sorting-and-blending-options) you set for sorted rendering even when the display uses [stochastic rendering](StochasticRendering.md).
- **Colors match the screen.** Splats blend as they do when the same renderer draws to the canvas, and the image is stored in the target's color space. Environment maps are linear.
- **Animation does not advance.** Captures do not call [`onFrame`](SplatMesh.md#scene-integration); only your display renders do.
- **Visibility and layers apply.** Models appear according to their visibility and the capture camera's layers.

## Cleanup

| Method      | Description                                                                                  |
| ----------- | -------------------------------------------------------------------------------------------- |
| `dispose()` | Release the capture's targets and cube maps. Await it before disposing the Three.js renderer |

The Splat renderer and models remain available after `await capture.dispose()`.

- The cube texture from `renderCubeMap()` belongs to the capture. Later calls redraw the same texture, or replace it when `size`, `near`, `far`, or the renderer's stencil setting change. `renderEnvMap()` leaves it untouched unless you captured it with `filter: true`.
- Environment maps from `renderEnvMap()` belong to you. Call `envMap.dispose()` when you are done with one.
