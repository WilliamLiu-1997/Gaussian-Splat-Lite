# GaussianSplatRenderer

[Back to documentation](../README.md#documentation)

Add one `GaussianSplatRenderer` to your Three.js scene to draw every visible [SplatMesh](SplatMesh.md), including streamed models. Enable [stochastic rendering](StochasticRendering.md "stochastic: true") for sampled transparency or pass the Splat renderer to [SplatCapture](SplatCapture.md "splatRenderer option") for offscreen images.

```js
import { GaussianSplatRenderer } from "gaussian-splat-lite";

const splatRenderer = new GaussianSplatRenderer({ renderer });
scene.add(splatRenderer);
```

With `WebGPURenderer`, call `await renderer.init()` before creating it. Create your Three.js renderer with `antialias: false`: multisampling slows Splats down without improving them.

Every option except `renderer` and `timer` is also a property, so you can change it at any time.

## Basic options

| Option               | Type                                    | Default            | Description                                                                                                                       |
| -------------------- | --------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `renderer`           | `WebGPURenderer \| THREE.WebGLRenderer` | Required           | Your Three.js renderer                                                                                                            |
| `onDirty`            | `() => void`                            | `undefined`        | Called when the image needs a redraw; see [on-demand rendering](#on-demand-rendering)                                             |
| `autoUpdate`         | `boolean`                               | `true`             | Update Splats automatically on each render. Set to `false` to call `update()` yourself                                            |
| `preUpdate`          | `boolean`                               | `true`             | On WebGL, update before drawing so changes show in the same frame. In WebXR, updates run after drawing. Not used on native WebGPU |
| `timer`              | `THREE.Timer`                           | New internal timer | Share your own timer with [`onFrame`](SplatMesh.md#scene-integration) animations; update it yourself when supplied                |
| `premultipliedAlpha` | `boolean`                               | `true`             | Blend with premultiplied alpha                                                                                                    |

## Quality options

| Option            | Type     | Default        | Description                                                                                                                                                                         |
| ----------------- | -------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `maxStdDev`       | `number` | `Math.sqrt(8)` | How far each Splat extends from its center. Lower values trim its soft outer edge and render faster, without leaving a hard edge. `Math.sqrt(4)` to `Math.sqrt(9)` looks acceptable |
| `minPixelRadius`  | `number` | `1`            | Skip Splats smaller than this radius in screen pixels                                                                                                                               |
| `minAlpha`        | `number` | `0.5 / 255`    | Hide the parts of a Splat more transparent than this                                                                                                                                |
| `preBlurAmount`   | `number` | `0.3`          | Enlarge and soften Splats. Use `0` for models trained with anti-aliasing                                                                                                            |
| `blurAmount`      | `number` | `0`            | Soften Splats while adjusting their opacity to compensate. For models trained with anti-aliasing, use `0.3` together with `preBlurAmount: 0`                                        |
| `focusDistance`   | `number` | `10`           | Distance along the camera's viewing direction to the plane of sharp focus, in world units                                                                                           |
| `apertureRadius`  | `number` | `0`            | Perspective lens opening radius in world units. Increase it to soften foreground and background Splats. Zero disables depth of field                                                |
| `clipXY`          | `number` | `1.25`         | How far outside the view a Splat's center may be before the Splat is skipped; `1` cuts exactly at the edge                                                                          |
| `focalAdjustment` | `number` | `2`            | Adjust the size of Splats on screen; higher values generally look sharper                                                                                                           |

`preBlurAmount` and `blurAmount` are variances calibrated for a 1080-pixel render viewport height. Both scale with the square of the viewport height relative to 1080, so at 2160 pixels they add four times the pixel variance. This keeps the relative blur width constant at the same aspect ratio. Only `blurAmount` compensates opacity for the added blur.

A Splat's radius on screen is limited automatically to the short side of the viewport.

### Depth of field

With a perspective camera, these settings keep a subject 5 world units ahead of the camera in focus.

```js
splatRenderer.focusDistance = 5;
splatRenderer.apertureRadius = 0.02;
```

Measure `focusDistance` along the camera's forward axis. Increasing `apertureRadius` adds more blur away from the focal plane. Set it to `0` to turn the effect off. Orthographic cameras ignore these settings.

## Sorting and blending options

| Option              | Type      | Default     | Description                                                                                                                |
| ------------------- | --------- | ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| `sortRadial`        | `boolean` | `false`     | Both rendering modes sort by Z-depth. Set to `true` to sort by camera distance for steadier results during rotation        |
| `fastSort`          | `boolean` | `true`      | Faster, lower-precision sorting. Has no effect on stochastic rendering                                                     |
| `minSortIntervalMs` | `number`  | `0`         | Minimum time between sorts on WebGL. Not used on native WebGPU                                                             |
| `transparent`       | `boolean` | `true`      | Blend Splats as transparent objects                                                                                        |
| `encodeLinear`      | `boolean` | `undefined` | Convert model colors from sRGB to linear before blending; `false` keeps their sRGB values. Chosen automatically when unset |
| `depthTest`         | `boolean` | `true`      | Let other geometry hide the Splats behind it                                                                               |
| `depthWrite`        | `boolean` | `false`     | Write Splat depth. Normally leave off, because most of a Splat is transparent                                              |

With automatic updates on WebGL2, overlapping Splats may briefly appear in the wrong order when the camera or Splats move. Streamed scenes keep showing the current level of detail until the next one is ready.

For [manual updates](#methods), use `await splatRenderer.update({ scene, camera })` before rendering.

## Stochastic rendering options

| Option                        | Type      | Default | Description                                                                                             |
| ----------------------------- | --------- | ------- | ------------------------------------------------------------------------------------------------------- |
| `stochastic`                  | `boolean` | `false` | Use stochastic rendering, which draws Splats from front to back; smooth its noise with neural denoising |
| `autoAdvanceStochasticSample` | `boolean` | `true`  | Change the noise pattern on every render, including in WebXR                                            |

See [Stochastic rendering](StochasticRendering.md) for setup.

## Properties

| Property           | Type / default       | Description                                                                                          |
| ------------------ | -------------------- | ---------------------------------------------------------------------------------------------------- |
| `stochasticActive` | Read-only, `boolean` | Whether stochastic rendering is currently being drawn; it changes shortly after you set `stochastic` |
| `stochasticSample` | `0`                  | Noise pattern index. Set `autoAdvanceStochasticSample = false` to control it yourself                |
| `synchronousSort`  | Read-only, `boolean` | `true` when Splats are always sorted before they are drawn, as on native WebGPU                      |

## Methods

| Method                                   | Description                                                                                                                   |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `update({ scene, camera, waitForSort })` | Update the Splats for the scene and camera. Returns a promise. `waitForSort` defaults to `true`                               |
| `pick(options)`                          | [GPU picking](#gpu-picking) along a world-space ray                                                                           |
| `pickPoints(options)`                    | [Pick multiple points](#picking-multiple-points) in one camera view                                                           |
| `shrinkResources({ scene, camera })`     | Update, then release memory that is no longer needed, for example after removing models or SDF edits; returns a promise       |
| `prepareShaderModifiers(modifiers)`      | Prepare effects before you show them. Returns a promise. See [Preparing and caching](SplatModifiers.md#preparing-and-caching) |
| `getCachedShaderModifiers()`             | Return a copy of each ordered modifier list currently cached by this renderer                                                 |
| `releaseShaderModifiers(modifiers)`      | Release a saved list without interrupting active effects                                                                      |
| `clearSplats()`                          | Clear the Splats from the display without removing models from the scene                                                      |
| `dispose()`                              | Stop updates immediately. Await the returned promise before disposing the Three.js renderer                                   |

When shutting down, let pending shader compilation finish before releasing the shared renderer.

```js
await splatRenderer.dispose();
await renderer.dispose();
```

Custom settings on `splatRenderer.material` are preserved when switching between sorted and stochastic rendering.

To update manually after the scene or camera changes:

```js
splatRenderer.autoUpdate = false;
await splatRenderer.update({ scene, camera });
renderer.render(scene, camera);
```

On WebGL2, `update()` waits for sorting by default. For real-time rendering, call `await splatRenderer.update({ scene, camera, waitForSort: false })` before each frame. The first sort still finishes before drawing. Later frames use the last completed order while sorting continues across calls. Native WebGPU ignores this option.

Automatic and background update errors are logged once per message. Waiting updates and `shrinkResources()` reject on failure.

## GPU picking

Use `pick()` with a world-space ray or `pickPoints()` with multiple points in one view. Both methods account for edits and [shader modifiers](SplatModifiers.md). Call them after rendering or awaiting `update()`.

GPU picking estimates where accumulated opacity along each ray first reaches `pickOpacity`. If the opacity never reaches it, the result for that ray is `null`.

| Picking option | Type                                      | Default             | Description                                                                       |
| -------------- | ----------------------------------------- | ------------------- | --------------------------------------------------------------------------------- |
| `ray`          | `THREE.Ray`                               | Required            | `pick()` only. World-space ray with a nonzero direction                           |
| `near`         | `number`                                  | `0`                 | `pick()` only. Closest distance along the ray                                     |
| `far`          | `number`                                  | `Infinity`          | `pick()` only. Farthest distance along the ray                                    |
| `camera`       | `PerspectiveCamera \| OrthographicCamera` | Required            | `pickPoints()` only. Use a single camera without a custom viewport                |
| `points`       | `readonly { x: number, y: number }[]`     | Required            | `pickPoints()` only. Normalized device coordinates with positive Y up             |
| `pickOpacity`  | `number`                                  | `0.3`               | Accumulated opacity threshold for either method, greater than `0` and at most `1` |
| `filter`       | `(mesh: SplatMesh) => boolean`            | All eligible meshes | Use `mesh => mesh === model` to pick one model. Skipped meshes do not block hits  |
| `includeSplat` | `boolean`                                 | `false`             | Populate `hit.splat` with the selected Splat's attributes                         |

To construct a ray from a camera, pass `pointer` in normalized device coordinates to `setFromCamera()`. The top left is `(-1, 1)` and the bottom right is `(1, -1)`.

```js
const raycaster = new THREE.Raycaster();
raycaster.setFromCamera(pointer, camera);

const hit = await splatRenderer.pick({ ray: raycaster.ray });
if (hit) console.log(hit.object, hit.point);
```

A hit gives you the model (`hit.object`) and the world position on the ray (`hit.point`).

When requested, `hit.splat` contains the [index](Splats.md#indices), `blind` fields (if loaded), `color`, `opacity` and `shapeAmount`. Its `center`, `scales` and `quaternion` are in world space. The center can differ from `hit.point`.

Set `mesh.raycastable = false` to exclude a model from GPU picking and [Three.js raycasting](SplatMesh.md#raycasting). Only Three.js raycasting uses `mesh.minRaycastOpacity`.

GPU picking works the same with stochastic rendering on or off. It ignores other Three.js geometry and [depth of field](#depth-of-field).

### Picking multiple points

Pass `pickPoints()` an array of normalized device coordinates and a single perspective or orthographic camera without a custom viewport.

```js
const hits = await splatRenderer.pickPoints({
  camera,
  points: [
    { x: 0, y: 0 },
    { x: 0.2, y: -0.1 },
  ],
});
```

Results follow input order, with `null` for misses and points outside the view. If a request exceeds the device's limits, split it into smaller groups of nearby points.

## WebXR and multiple views

Render with your application camera as usual. A Splat model on either eye's layers is visible in both eyes.

To [pick with a WebXR controller](#gpu-picking), use its ray after Three.js updates the controller and camera for the frame.

```js
const raycaster = new THREE.Raycaster();
raycaster.setFromXRController(renderer.xr.getController(0));
const hit = await splatRenderer.pick({ ray: raycaster.ray });
```

To pick straight ahead, use your application camera's world position and direction.

```js
const ray = new THREE.Ray();
camera.getWorldPosition(ray.origin);
camera.getWorldDirection(ray.direction);
const hit = await splatRenderer.pick({ ray });
```

For streamed scenes, register `renderer.xr.getCamera()` and call `streaming.update()` after Three.js updates the eyes. See the [WebXR update examples](RadStreamScheduler.md#webxr).

For several views outside WebXR, render each one with its own camera. `ArrayCamera` is supported only in WebXR: elsewhere `update()` throws, and automatic draws skip the Splats and log an error. If each view needs its own sort order, give each camera its own Splat renderer on a separate layer.

## Color and postprocessing

Model colors are converted for you. Control the final image with your Three.js renderer's output color space, as for any other scene.

Set `encodeLinear` to choose the conversion yourself. For example, to blend Splats in sRGB next to a linear scene, render them into their own target with `encodeLinear: false`, then unpremultiply that layer, convert it to linear, and premultiply it again before compositing.

See [Neural denoising](NeuralDenoiseNode.md) for how to chain postprocessing effects. To render offscreen, read pixels back, or build cube and environment maps, use [SplatCapture](SplatCapture.md).

## On-demand rendering

To render only when something changes, connect `onDirty` and your controls to the same render request. This example assumes `renderer`, `scene`, and `camera` already exist:

```js
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GaussianSplatRenderer, SplatMesh } from "gaussian-splat-lite";

let needsRender = true;

function requestRender() {
  needsRender = true;
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.addEventListener("change", requestRender);

const splatRenderer = new GaussianSplatRenderer({
  renderer,
  onDirty: requestRender,
});
scene.add(splatRenderer);

renderer.setAnimationLoop(() => {
  // Keep damping active even when the previous frame needed no render.
  controls.update();
  if (!needsRender) return;

  // Clear the flag before rendering so a new onDirty call is preserved.
  needsRender = false;
  renderer.render(scene, camera);
});

const splat = new SplatMesh({ url: "/assets/model.spz" });
scene.add(splat);
requestRender();
await splat.initialized;
requestRender(); // Loading may finish after the last requested render.
```

Request a render yourself after changing a model:

```js
splat.opacity = 0.5;
requestRender();
```

See the [quick start](../README.md#quick-start) for a complete setup.
