# RadStreamScheduler

[Back to documentation](../README.md#documentation)

Stream a large RAD scene at the detail level the camera needs. Pass the `.rad` URL to `addSource()`, then call `getSource(id)` to access that input's [StreamSource](StreamSource.md "getSource(id)").

The scheduler supports RAD version 1 files with levels of detail (LOD), either as a single `.rad` file or split into a header and `.radc` pages. It works on WebGPU and WebGL2.

To convert your own models, see [Building RAD files](BuildRad.md).

```js
import { RadStreamScheduler } from "gaussian-splat-lite";

const streaming = new RadStreamScheduler();
scene.add(streaming.group);
streaming.setCamera(camera);
streaming.setResolutionFromRenderer(camera, renderer); // Again after resizing.
const sourceId = streaming.addSource({ url: "/models/scene.rad" });

renderer.setAnimationLoop(() => {
  streaming.update();
  renderer.render(scene, camera);
});

// Keep updating and rendering while waiting for the first data.
await streaming.firstRenderable;

// When removing the model:
// streaming.dispose();
// streaming.group.removeFromParent();
```

To display a streamed scene, follow these steps.

1. Add `streaming.group` to the scene. Move, rotate, scale, or hide the scene through this group.
2. Register the camera and its resolution.
3. Add each input with `streaming.addSource(options)`.
4. Call `streaming.update()` before every render. In XR, follow one of the [WebXR update examples](#webxr).

Streamed data is read-only. You can [pick Splats](GaussianSplatRenderer.md#gpu-picking) and apply [edits and shader modifiers](SplatEdit.md#streaming-inputs) to each input.

## Multiple inputs

Schedulers start empty. Add and remove inputs at any time:

```js
const streaming = new RadStreamScheduler({
  splatBudget: 3_000_000,
  maxConcurrentLoads: 4,
});
const building = streaming.addSource({ url: "/models/building.rad" });
const secondBuilding = streaming.addSource({
  url: "/models/building.rad",
  transform: new THREE.Matrix4().makeTranslation(40, 0, 0),
});
const landscape = streaming.addSource({ url: "/models/landscape.rad" });

streaming.removeSource(secondBuilding);
```

Each input can set `transform: THREE.Matrix4` to place its model relative to `streaming.group`; omitting it uses the identity. The matrix must be finite and invertible. The same URL can appear more than once as independent instances. Detail is chosen across the combined scene, and the inputs share the splat budget, loading concurrency, and both memory budgets. Each input retains its own SH degree, capped by `maxSh`, and uses memory according to that degree. An input can override `lodBehindPenalty`; omitted, it follows the scheduler's setting.

Each addition supplies one of `url`, `file`, or `fileBytes`, and its own `resolveFile`, `manager`, `requestHeader`, and `withCredentials` options. Use separate schedulers for inputs that need independent budgets.

`addSource()` returns a stable ID immediately. Await `streaming.getSource(id).initialized` for that input's metadata. IDs are never renumbered or reused; `sourceIds` lists current IDs in insertion order, including pending additions. `removeSource(id)` immediately removes the input, cancels its pending work and returns whether it existed. Other inputs keep their loaded data and remain visible.

To change an input after adding it, use its [StreamSource](StreamSource.md) from `streaming.getSource(id)`. It moves the input, and replaces its [shader modifiers and edits](SplatEdit.md#streaming-inputs) without reloading:

```js
streaming
  .getSource(building)
  .setTransform(new THREE.Matrix4().makeTranslation(60, 0, 0));
```

A metadata failure rejects `source.initialized`, calls `onError`, and removes that input. Removing a pending input rejects its `initialized` promise with `AbortError`.

`firstRenderable` resolves when the first data is displayed or additions and removals leave the scene empty. It does not reset for later additions. `stats` describes the combined scene. Allow enough space in `splatBudget` and both memory budgets for the coarsest detail of every nonempty input.

## Cameras and resolution

Detail depends on how large the scene appears, so each camera needs a resolution. It is in CSS pixels, without the device pixel ratio, so a scene loads the same detail on standard and high-DPI displays. Set it again whenever the canvas is resized.

Register several cameras to load detail for all of them. They share one selection, at the highest detail any of them needs.

### WebXR

Register `renderer.xr.getCamera()` for the XR session. You can omit `setResolution()` in XR.

```js
const xrCamera = renderer.xr.getCamera();
renderer.xr.addEventListener("sessionstart", () => {
  streaming.deleteCamera(camera);
  streaming.setCamera(xrCamera);
});
renderer.xr.addEventListener("sessionend", () => {
  streaming.deleteCamera(xrCamera);
  streaming.setCamera(camera);
  streaming.setResolutionFromRenderer(camera, renderer);
});
```

Choose one of the following loops so LOD uses the current frame's eye poses.

**With automatic XR camera updates (default)**, call `streaming.update()` in `scene.onBeforeRender`. Three.js has already updated the eye cameras when this callback runs.

```js
scene.onBeforeRender = () => streaming.update();

renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
});
```

**To update streaming before `renderer.render()`**, synchronize the eye cameras yourself. Pass the same application camera you use for rendering to `renderer.xr.updateCamera()`.

```js
renderer.xr.cameraAutoUpdate = false;

renderer.setAnimationLoop(() => {
  if (renderer.xr.isPresenting) {
    camera.updateWorldMatrix(true, false);
    renderer.xr.updateCamera(camera);
  }
  streaming.update();
  renderer.render(scene, camera);
});
```

## Options

| Option                 | Type                                    | Default                        | Description                                                                                                                                                                |
| ---------------------- | --------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `splatBudget`          | `number`                                | 1.5M mobile / 2.5M desktop     | Target number of Splats. Higher values show more detail and use more memory                                                                                                |
| `lodBehindPenalty`     | `number`                                | `5`                            | Content directly behind a camera is treated as this many times farther away, easing off toward its sides. `1` treats all directions alike. Must be finite and at least `1` |
| `maxSh`                | `number`                                | `3`                            | Maximum SH degree to decode and store, an integer from `0` to `3`. Set at creation; `0` keeps only the base color                                                          |
| `splatBudgetTolerance` | `number`                                | `0.1`                          | Allowed fractional overshoot of `splatBudget`. `0.1` allows up to 10% extra Splats; `0` keeps each new selection within `splatBudget`. Must be finite and nonnegative      |
| `maxResidentCpuBytes`  | `number`                                | 512 MiB mobile / 2 GiB desktop | CPU memory budget for cached data, in bytes. Set a positive integer when creating the scheduler                                                                            |
| `maxResidentGpuBytes`  | `number`                                | 256 MiB mobile / 1 GiB desktop | GPU memory budget for cached data, in bytes. Set a positive integer when creating the scheduler                                                                            |
| `fadeDurationMs`       | `number`                                | `200`                          | Fade time in milliseconds for the first view and detail changes. Must be finite and nonnegative. Use `0` to switch instantly                                               |
| `cooldownMs`           | `number`                                | `0`                            | Time to keep unused detail, in milliseconds. Must be finite and nonnegative. `0` allows immediate release. Memory pressure can shorten the delay                           |
| `maxConcurrentLoads`   | `number`                                | `4`                            | Maximum simultaneous loads, a positive integer                                                                                                                             |
| `onChange`             | `() => void`                            | —                              | Called when the scene needs a redraw                                                                                                                                       |
| `onError`              | `(error: unknown, url: string) => void` | Logs to the console            | Called when loading fails                                                                                                                                                  |

### addSource() options

| Option             | Type                                       | Default                       | Description                                                                                               |
| ------------------ | ------------------------------------------ | ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `url`              | `string`                                   | One input required            | Remote RAD file. Provide exactly one of `url`, `file` or `fileBytes`                                      |
| `file`             | `Blob`                                     | —                             | Local RAD file or Blob                                                                                    |
| `fileBytes`        | `Uint8Array \| ArrayBuffer`                | —                             | Complete RAD file in memory                                                                               |
| `transform`        | `THREE.Matrix4`                            | Identity                      | Place the input in the group's coordinates. The matrix must be finite and invertible                      |
| `shaderModifiers`  | `readonly SplatModifier[]`                 | `[]`                          | Ordered shader modifiers for this input, including meshes loaded later                                    |
| `edits`            | `readonly (SplatEdit \| SplatEditBlind)[]` | `[]`                          | Use SDF edits for RAD. Blind selections require SOG v3 fields                                             |
| `lodBehindPenalty` | `number`                                   | Scheduler value               | Override how strongly detail behind the camera is reduced for this input. Must be finite and at least `1` |
| `resolveFile`      | `SplatFileResolver`                        | Relative URLs                 | Supply the `.radc` pages of a split scene. See [local split files](SplatLoader.md#local-split-files)      |
| `manager`          | `THREE.LoadingManager`                     | `THREE.DefaultLoadingManager` | Three.js loading manager, including its URL modifiers                                                     |
| `requestHeader`    | `Record<string, string>`                   | `{}`                          | Request headers. Sensitive settings are not sent to other origins                                         |
| `withCredentials`  | `boolean`                                  | `false`                       | Include credentials for requests to the input’s origin                                                    |

Detail already on screen stays visible while its replacement loads, if both memory budgets allow. At the limit, the scene may temporarily show less detail. During a fade, old and new detail overlap, so the visible count can briefly exceed the selection limit. Use both `splatBudgetTolerance: 0` and `fadeDurationMs: 0` to keep new selections and their transitions within `splatBudget`.

Memory grows as detail loads, up to the configured budgets; it is not reserved upfront. Detail that is no longer needed is released after `cooldownMs`, also while the scene is hidden, and loads again when needed. Actual use can stay somewhat below a budget.

## Properties

| Property               | Description                                                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `group`                | Group created by this scheduler to hold the streamed scene                                                                                               |
| `splatBudget`          | Change it at any time to adjust detail, even while the camera is still. Must be a positive integer                                                       |
| `lodBehindPenalty`     | Change how strongly detail behind the camera is reduced without reloading                                                                                |
| `maxSh`                | Read-only SH decoding and storage limit chosen at creation                                                                                               |
| `splatBudgetTolerance` | Change the allowed overshoot at any time without reloading. `0` forbids overshoot                                                                        |
| `sourceIds`            | Current source IDs in insertion order, including pending additions                                                                                       |
| `firstRenderable`      | Resolves when the first data is on screen, or the scene is empty; rejects if the first data cannot be loaded. Keep updating and rendering while you wait |
| `cameras`              | Read-only. The registered cameras                                                                                                                        |
| `stats`                | Visible Splats, loading progress, and estimated CPU/GPU cache sizes (`residentCpuBytes` / `residentGpuBytes`)                                            |

## Methods

| Method                                                             | Description                                                                                                                         |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `addSource(options)`                                               | Add an input and return its stable ID immediately                                                                                   |
| `removeSource(id)`                                                 | Cancel and release one input immediately; returns whether it existed                                                                |
| `setCamera(camera)` / `deleteCamera(camera)` / `hasCamera(camera)` | Add or remove a camera that chooses detail, or check whether one is registered                                                      |
| `setResolution(camera, width, height)`                             | Set a registered camera's size in CSS pixels; also accepts a `THREE.Vector2`                                                        |
| `setResolutionFromRenderer(camera, renderer)`                      | Set a registered camera's size from `renderer.getSize()`                                                                            |
| `update()`                                                         | Advance detail selection, loading, and fades. Call it before every render; it throws if no camera is registered                     |
| `getSource(id)`                                                    | Return the [StreamSource](StreamSource.md) for this ID, including pending additions. Returns `undefined` for unknown or removed IDs |
| `dispose()`                                                        | Stop loading and release the scene. Pending `source.initialized` and `firstRenderable` promises reject with `AbortError`            |

### On-demand rendering

Request a redraw from `onChange`, and keep calling `update()` on every animation tick, also when you skip the render. Loading, retries, and fades only make progress inside `update()`.

New data reaches the screen only when you render, so keep rendering while waiting for `firstRenderable`, even before anything is visible.

### Picking

After [raycasting](SplatMesh.md#raycasting), `hit.splat.index` identifies the Splat across the whole RAD model. You can still read `hit.splat` when the level of detail changes.

```js
const [hit] = raycaster.intersectObject(streaming.group, true);
if (hit) console.log(hit.splat, hit.point);
```

## Error recovery

Errors thrown by `onChange` or `onError` are reported without stopping streaming.

Temporary download failures are retried automatically, waiting longer after each attempt, up to 30 seconds. This covers network errors and HTTP 408, 425, 429, and 5xx responses. Each retry calls `onChange`, so an on-demand render loop resumes loading when the connection returns.

Invalid data, out-of-memory errors, and other HTTP errors are reported to `onError` and are not retried.

If the scene stops refining after an error, the current view remains available. Create a new scheduler to retry and dispose of the old one when you finish using it.
