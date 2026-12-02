# RadStreamScheduler

[Back to documentation](../README.md#documentation)

Shows large RAD scenes by loading only the detail the camera needs, and updating it as the camera moves. It supports RAD version 1 files with levels of detail (LOD), either as a single `.rad` file or split into a header and `.radc` pages. It works on WebGPU and WebGL2.

To convert your own models, see [Building RAD files](BuildRad.md).

```js
import { RadStreamScheduler } from "gaussian-splat-lite";

const streaming = new RadStreamScheduler({
  splatBudget: 3_000_000,
  splatBudgetTolerance: 0.1, // Allow up to 10% extra Splats; 0 forbids overshoot.
  maxResidentCpuBytes: 2 * 1024 * 1024 * 1024, // 2 GiB
  maxResidentGpuBytes: 1024 * 1024 * 1024, // 1 GiB
});
scene.add(streaming.group);
streaming.setCamera(camera);
streaming.setResolutionFromRenderer(camera, renderer); // Again after resizing.
const sourceId = await streaming.addSource({ url: "/models/scene.rad" });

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

The three steps that matter:

1. Add `streaming.group` to the scene. Move, rotate, scale, or hide the scene through this group.
2. Register the camera and its resolution.
3. Call `streaming.update()` before every render.

Streamed models support [SDF edits](SplatEdit.md) and [picking](SplatMesh.md#raycasting). Their data is read-only.

## Multiple inputs

Schedulers start empty. Add and remove inputs at any time:

```js
const streaming = new RadStreamScheduler({
  splatBudget: 3_000_000,
  maxConcurrentLoads: 4,
});
const building = await streaming.addSource({ url: "/models/building.rad" });
const secondBuilding = await streaming.addSource({
  url: "/models/building.rad",
  transform: new THREE.Matrix4().makeTranslation(40, 0, 0),
});
const landscape = await streaming.addSource({ url: "/models/landscape.rad" });

streaming.removeSource(secondBuilding);
```

Use `addSource()` or `setSourceSettings()` to apply [mesh modifiers and edits to one input](SplatEdit.md#streaming-inputs).

Each input can set `transform: THREE.Matrix4` to place its model relative to `streaming.group`; omitting it uses the identity. The matrix must be finite and invertible. The same URL can appear more than once as independent instances. Detail is chosen across the combined scene, and the inputs share the splat budget, loading concurrency, and both memory budgets. Each input retains its own SH degree, capped by `maxSh`, and uses memory according to that degree.

Each addition supplies one of `url`, `file`, or `fileBytes`, and its own `resolveFile`, `manager`, `requestHeader`, and `withCredentials` options. Use separate schedulers for inputs that need independent budgets.

`addSource()` resolves to a stable ID when that input's metadata is ready. IDs are never renumbered or reused; `sourceIds` lists current IDs in insertion order, including pending additions. `removeSource(id)` immediately removes the input, cancels its pending work and returns whether it existed. Other inputs keep their loaded data and remain visible.

Move an input or change its `meshModifiers` and `edits` with `setSourceSettings(id, settings)`. Omitted keys keep their values, and loaded data is kept. `getSourceSettings(id)` returns a copy of the current settings.

```js
streaming.setSourceSettings(building, {
  transform: new THREE.Matrix4().makeTranslation(60, 0, 0),
});
```

`firstRenderable` resolves when the first selected data is displayed; it does not wait for every input to finish loading. `getBoundingBox()` and `stats` describe the combined scene. `splatBudget` and both memory budgets must be large enough to hold the coarsest detail of every nonempty input.

## Cameras and resolution

Detail depends on how large the scene appears, so each camera needs a resolution. It is in CSS pixels, without the device pixel ratio, so a scene loads the same detail on standard and high-DPI displays. Set it again whenever the canvas is resized.

Register several cameras to load detail for all of them. They share one selection, at the highest detail any of them needs.

### WebXR

Register `renderer.xr.getCamera()` in place of your camera. Detail is chosen for each eye at the headset's resolution, so no resolution is needed:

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

renderer.setAnimationLoop(() => {
  streaming.update();
  renderer.render(scene, camera);
});
```

## Options

| Option | Default | Description |
| --- | --- | --- |
| `splatBudget` | 1.5M mobile / 2.5M desktop | Target number of Splats. Higher values show more detail and use more memory |
| `lodBehindPenalty` | `5` | Content directly behind a camera is treated as this many times farther away, easing off toward its sides. `1` treats all directions alike. Must be finite and at least `1` |
| `maxSh` | `3` | Maximum SH degree to decode and store, an integer from `0` to `3`. Set at creation; `0` keeps only the base color |
| `splatBudgetTolerance` | `0.1` | Allowed fractional overshoot of `splatBudget`. `0.1` allows up to 10% extra Splats; `0` keeps each new selection within `splatBudget`. Must be finite and nonnegative |
| `maxResidentCpuBytes` | 512 MiB mobile / 2 GiB desktop | CPU memory budget for cached data, in bytes. Set a positive integer when creating the scheduler |
| `maxResidentGpuBytes` | 256 MiB mobile / 1 GiB desktop | GPU memory budget for cached data, in bytes. Set a positive integer when creating the scheduler |
| `fadeDurationMs` | `200` | Duration of the fade when the scene first appears and when detail changes; `0` switches instantly |
| `cooldownMs` | `0` | How long to keep unused detail for reuse. Positive values delay release unless a memory budget is reached. |
| `maxConcurrentLoads` | `4` | Maximum number of simultaneous loads |
| `onChange` | — | Called when the scene needs a redraw |
| `onError` | Logs to the console | Called when loading fails: `(error, url)` |

Each `addSource()` call accepts:

| Option | Default | Description |
| --- | --- | --- |
| `url` / `file` / `fileBytes` | One required | URL, `Blob`/`File`, or complete `Uint8Array`/`ArrayBuffer` |
| `transform` | Identity | Input placement in the group's coordinates, as a finite, invertible `THREE.Matrix4` |
| `meshModifiers` | `[]` | Ordered mesh shader modifiers for this input, including meshes loaded later |
| `edits` | `[]` | SDF edit groups for this input |
| `resolveFile` | Relative URLs | Supply the `.radc` pages of a split scene yourself: `(filename, signal) => URL \| Blob \| Uint8Array \| ArrayBuffer`, directly or as a promise |
| `manager` | `THREE.DefaultLoadingManager` | Three.js loading manager, including its URL modifiers |
| `requestHeader` / `withCredentials` | `{}` / `false` | Request settings. Sensitive settings are not sent to other origins |

Detail already on screen stays visible while its replacement loads, if both memory budgets allow. At the limit, the scene may temporarily show less detail. During a fade, old and new detail overlap, so the visible count can briefly exceed the selection limit. Use both `splatBudgetTolerance: 0` and `fadeDurationMs: 0` to keep new selections and their transitions within `splatBudget`.

Memory grows as detail loads, up to the configured budgets; it is not reserved upfront. Detail that is no longer needed is released after `cooldownMs`, also while the scene is hidden, and loads again when needed. Actual use can stay somewhat below a budget.

## Properties

| Property | Description |
| --- | --- |
| `group` | Group created by this scheduler to hold the streamed scene |
| `splatBudget` | Change it at any time to adjust detail, even while the camera is still. Must be a positive integer |
| `lodBehindPenalty` | Change how strongly detail behind the camera is reduced without reloading |
| `maxSh` | Read-only SH decoding and storage limit chosen at creation |
| `splatBudgetTolerance` | Change the allowed overshoot at any time without reloading. `0` forbids overshoot |
| `sourceIds` | Current source IDs in insertion order, including pending additions |
| `firstRenderable` | Resolves when the first data is on screen, or the scene is empty; rejects if the first data cannot be loaded. Keep updating and rendering while you wait |
| `cameras` | Read-only. The registered cameras |
| `stats` | Visible Splats, loading progress, and estimated CPU/GPU cache sizes (`residentCpuBytes` / `residentGpuBytes`) |

## Methods

| Method | Description |
| --- | --- |
| `addSource(options)` | Add an input; resolves to its stable ID once metadata is ready. Rejects for invalid or unsupported files |
| `removeSource(id)` | Cancel and release one input immediately; returns whether it existed |
| `setCamera(camera)` / `deleteCamera(camera)` / `hasCamera(camera)` | Add or remove a camera that chooses detail, or check whether one is registered |
| `setResolution(camera, width, height)` | Set a registered camera's size in CSS pixels; also accepts a `THREE.Vector2` |
| `setResolutionFromRenderer(camera, renderer)` | Set a registered camera's size from `renderer.getSize()` |
| `update()` | Advance detail selection, loading, and fades. Call it before every render; it throws if no camera is registered |
| `setSourceSettings(id, settings)` / `getSourceSettings(id)` | Change an input's placement or effects without reloading, or read its current settings |
| `getBoundingBox(sourceId?)` | Approximate box around the scene or one input, in the group's coordinates; empty until the first data loads |
| `forEachSplat(callback, options?)` | Visit the Splats loaded for display as `(index, center, scales, quaternion, opacity, color, sourceId)`. See [Reading Splats](#reading-splats) |
| `getNumSplats(sourceId?)` | Number of Splats loaded for display, in the whole scene or one input |
| `dispose()` | Stop loading and release the scene. Pending additions and `firstRenderable` reject with `AbortError` |

### Events

The scheduler is a `THREE.EventDispatcher`. Listen with `addEventListener(type, listener)`:

| Event | Sent when |
| --- | --- |
| `sourceadded` | `addSource()` adds an input. It is sent during the call, before the returned promise resolves; `event.sourceId` is the new ID. Call `setSourceSettings()` here to give the input modifiers or edits before any of its data shows. If a listener throws, the input is removed again and `addSource()` throws that error. If this was the only input, a pending `firstRenderable` also rejects with the same error |
| `sourceremoved` | `removeSource()` removes an input; `event.sourceId` is its ID. Not sent by `dispose()` |
| `dispose` | `dispose()` has released the scheduler |

### Reading Splats

The callback `index` is the Splat's [index](Splats.md#indices) in its RAD file, so `sourceId` and `index` together identify one Splat. See [Reading streaming Splats](Splats.md#reading-streaming-splats) for sampling and world coordinates.

### On-demand rendering

Request a redraw from `onChange`, and keep calling `update()` on every animation tick, also when you skip the render. Loading, retries, and fades only make progress inside `update()`.

New data reaches the screen only when you render, so keep rendering while waiting for `firstRenderable`, even before anything is visible.

### Picking

`hit.index` is the Splat's [index](Splats.md#indices) in the whole RAD model, and stays the same when the detail changes. You can keep a hit and read its Splat later, for as long as that Splat is shown. `getSplat()` returns `undefined` once it is no longer shown or its input has been removed, so check the result:

```js
const hits = raycaster.intersectObject(streaming.group, true);
if (hits.length && hits[0].index !== undefined) {
  const hit = hits[0];
  const splat = hit.object.splats.getSplat(hit.index);
  if (splat) console.log(splat, hit.point);
}
```

## Error recovery

Temporary download failures are retried automatically, waiting longer after each attempt, up to 30 seconds. This covers network errors and HTTP 408, 425, 429, and 5xx responses. Each retry calls `onChange`, so an on-demand render loop resumes loading when the connection returns.

Invalid data, out-of-memory errors, and other HTTP errors are reported to `onError` and are not retried.

If the scheduler can no longer choose detail after an internal failure, it calls `onError` and keeps showing its current detail without refining further. Create a new scheduler to try again.
