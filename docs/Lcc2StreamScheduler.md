# Lcc2StreamScheduler

[Back to documentation](../README.md#documentation)

Loads LCC2 `0.0.x` scenes from a `.lcc2` index and its SOG, SPZ, or PLY files, retaining up to SH4 by default. Detail follows the registered cameras on WebGPU and WebGL2. Keep the scene's folder structure when hosting it.

Data Organization Format originated from XGRIDS. See the [LCC2 white paper and format terms](https://github.com/xgrids/LCC2Whitepaper).

```js
import { Lcc2StreamScheduler } from "gaussian-splat-lite";

const streaming = new Lcc2StreamScheduler();
scene.add(streaming.group);
streaming.setCamera(camera);
const sourceId = streaming.addSource({ url: "/scene/meta.lcc2" });

renderer.setAnimationLoop(() => {
  streaming.update();
  renderer.render(scene, camera);
});

// Keep updating and rendering while waiting for the first data.
await streaming.firstRenderable;

// Remove this input while keeping the scheduler available:
// streaming.removeSource(sourceId);

// When finished with the scheduler:
// streaming.dispose();
// streaming.group.removeFromParent();
```

To display a streamed scene:

1. Add `streaming.group` to the scene. Move, rotate, scale, or hide the scene through this group.
2. Register the camera.
3. Add each input with `streaming.addSource(options)`.
4. Call `streaming.update()` before every render. In XR, see [WebXR](#webxr) for where to call it.

Streamed data is read-only. You can [pick Splats](SplatMesh.md#raycasting) and apply [edits and shader modifiers](SplatEdit.md#streaming-inputs) to each input. Read a hit with `hit.object.splats.getSplat(hit.index)`. The [index](Splats.md#indices) is the Splat's position in the chunk file that `hit.object` shows, and stays the same when the detail changes. `getSplat()` returns `undefined` once that Splat is no longer shown.

Use a scene-level [SplatEditBlind](SplatEditBlind.md) edit to select SOG v3 Blind fields throughout the streamed scene. Set `blindData: false` if you do not need them, to reduce memory use.

For SOG chunks, `hit.object.splats.extra` holds the application-defined `extras` of that chunk's `meta.json`, for example to look up what a Blind ID means; see [Splats](Splats.md). `splats.sceneExtra` is not used for LCC2.

## Detail and loading

The scene first appears at coarse detail and refines as finer data loads. Detail already on screen stays visible until its replacement is ready, and changes fade over `fadeDurationMs`.

`splatBudget` sets a target across all inputs, including enabled environments. The visible count can exceed it during loading and fades or when an environment alone exceeds the budget. Reduce `maxSh` or the budget to use less memory.

## Multiple inputs

Create an empty scheduler, then add inputs individually or concurrently:

```js
const streaming = new Lcc2StreamScheduler({
  splatBudget: 3_000_000,
  maxConcurrentLoads: 4,
});
const buildingsId = streaming.addSource({
  url: "/scene/buildings/meta.lcc2",
  lodBaseDistance: 100,
});
const landscapeId = streaming.addSource({
  url: "/scene/landscape/meta.lcc2",
  environment: false,
  lodBaseDistance: 20,
  lodMultiplier: 3,
});

await Promise.all([
  streaming.getSource(buildingsId).initialized,
  streaming.getSource(landscapeId).initialized,
]);
```

Each input can set `transform: THREE.Matrix4` to place its model relative to `streaming.group`; omitting it uses the identity. The matrix must be finite and invertible. The same URL can appear more than once as independent instances. Inputs share a splat budget, budget mode, and loading limit. Each input can override `lodBaseDistance`, `lodMultiplier`, and `lodBehindPenalty`; omitted values follow the scheduler's settings. Set `environment: false` to skip an input's environment. Enabled environments count toward the shared splat budget.

Each `addSource()` call supplies its own `url`, `loadChunk`, `manager`, `requestHeader`, and `withCredentials` options. Use separate schedulers for inputs that need independent budgets. SOG and LCC2 scenes also use separate schedulers; their budgets are independent.

Each input has a stable numeric ID, assigned in addition order starting at `0`. Read the current IDs through `sourceIds`; deleting an input never renumbers other IDs, and IDs are never reused within a scheduler.

To change an input after adding it, use its [StreamSource](StreamSource.md) from `streaming.getSource(id)`. It moves the input, changes its detail settings, and replaces its [shader modifiers and edits](SplatEdit.md#streaming-inputs) without reloading:

```js
const landscape = streaming.getSource(landscapeId);
landscape.setTransform(new THREE.Matrix4().makeTranslation(60, 0, 0));
landscape.setEnvironment(true);
landscape.setLodBaseDistance(undefined); // Follow the scheduler again.
```

Add or remove individual inputs at runtime:

```js
const buildingId = streaming.addSource({
  url: "/scene/new-building/meta.lcc2",
  transform: new THREE.Matrix4().makeTranslation(120, 0, 0),
});

streaming.removeSource(buildingId); // Returns true; false if already absent.
```

`addSource()` returns the source ID immediately. Await `streaming.getSource(id).initialized` for that input's metadata. A metadata load failure rejects `initialized`, calls `onError`, and removes only that input. Call `addSource()` again to retry.

`removeSource(id)` immediately removes that input, cancels its requests, and releases its data. `sourceIds` includes pending additions; removing one rejects its `initialized` promise with `AbortError`. An empty scheduler accepts new additions.

`firstRenderable` stays pending after construction until data is displayed or additions/removals leave an empty scene. It does not wait for every input or reset for later additions. Keep updating and rendering while waiting.

## Cameras

Detail depends on distance and camera direction, so cameras need no resolution. Regions outside the view remain part of the same budget, with less detail behind the camera. This keeps surrounding content ready for turns, at the cost of some detail in the current view. Register several cameras to load detail for all of them; each region follows the camera requesting the finest detail.

### WebXR

In WebXR, register `renderer.xr.getCamera()`. Call `streaming.update()` after Three.js updates the eyes, for example in `scene.onBeforeRender`. See the [WebXR update examples](RadStreamScheduler.md#webxr).

## Options

| Option               | Default                    | Description                                                                                                                                                                                                              |
| -------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `splatBudget`        | 1.5M mobile / 2.5M desktop | Splat budget, including the environment when enabled. Higher values allow more detail and use more memory                                                                                                                |
| `maxSh`              | `4`                        | Maximum SH degree, an integer from `0` to `4`. Lower values use less memory; `0` keeps only the base color. Set at creation                                                                                              |
| `blindData`          | `true`                     | Load SOG v3 Blind data for [SplatEditBlind](SplatEditBlind.md). Set at creation; `false` omits it when using the built-in loader                                                                                         |
| `splatBudgetMode`    | `"target"`                 | `"target"` refines detail across inputs toward the budget. `"limit"` caps detail at the configured distance bands and reduces it when needed to fit the budget                                                           |
| `lodBaseDistance`    | `100`                      | Default base LOD distance in world units, compensated for the camera's field of view. Sets the requested detail in `"limit"` mode and the relative detail between inputs in `"target"` mode. Must be finite and positive |
| `lodMultiplier`      | `2`                        | Default distance multiplier between successive LOD levels in both modes. Must be finite and at least `1`. Values below `1.2` are raised to `1.2`                                                                         |
| `lodBehindPenalty`   | `5`                        | Content directly behind a camera is treated as this many times farther away, easing off toward its sides. `1` treats all directions alike. Must be finite and at least `1`                                               |
| `fadeDurationMs`     | `200`                      | Duration of the fade when the scene first appears and when detail changes; `0` switches instantly                                                                                                                        |
| `cooldownMs`         | `0`                        | How long to keep unused data for reuse, in milliseconds. Set to `0` to allow immediate release                                                                                                                           |
| `maxConcurrentLoads` | `4`                        | Maximum number of chunk files loading at once; input metadata loads independently                                                                                                                                        |
| `onChange`           | —                          | Called when the scene needs a redraw                                                                                                                                                                                     |
| `onError`            | Logs to the console        | Called when loading fails: `(error, url)`                                                                                                                                                                                |

Each `addSource(options)` call accepts:

| Option                              | Default                       | Description                                                                                                              |
| ----------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `url`                               | Required                      | URL of the scene's `.lcc2` index                                                                                         |
| `transform`                         | Identity                      | Input placement in the group's coordinates, as a finite, invertible `THREE.Matrix4`                                      |
| `shaderModifiers`                   | `[]`                          | Ordered shader modifiers for this input, including meshes loaded later                                                   |
| `edits`                             | `[]`                          | SDF or Blind edit groups for this input                                                                                  |
| `environment`                       | `true`                        | Load the input's environment; set to `false` to skip it                                                                  |
| `lodBaseDistance`                   | Scheduler value               | Override the base LOD distance for this input. Must be finite and positive                                               |
| `lodMultiplier`                     | Scheduler value               | Override the distance multiplier for this input. Must be finite and at least `1`. Values below `1.2` are raised to `1.2` |
| `lodBehindPenalty`                  | Scheduler value               | Override how strongly detail behind the camera is reduced for this input. Must be finite and at least `1`                |
| `manager`                           | `THREE.DefaultLoadingManager` | Three.js loading manager, including its URL modifiers                                                                    |
| `requestHeader` / `withCredentials` | `{}` / `false`                | Request settings. Headers and credentials are not sent to files on other origins                                         |
| `loadChunk`                         | Built-in loader               | Load chunk files yourself: `(url, signal) => Promise<Splats>`. The scheduler takes ownership of the returned data        |

## Properties

| Property           | Description                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `group`            | Group created by this scheduler to hold the streamed scene                                                                     |
| `splatBudget`      | Change it at any time to adjust detail. Must be a positive integer; includes the environment when enabled                      |
| `maxSh`            | Read-only maximum SH degree chosen at creation                                                                                 |
| `splatBudgetMode`  | Switch between `"target"` and `"limit"` without reloading                                                                      |
| `lodBaseDistance`  | Change the default base LOD distance without reloading; inputs with their own value keep it                                    |
| `lodMultiplier`    | Change the default spacing between LOD levels without reloading; inputs with their own value keep it                           |
| `lodBehindPenalty` | Change how strongly detail behind the camera is reduced, in both modes, without reloading                                      |
| `firstRenderable`  | Readiness promise; see [Multiple inputs](#multiple-inputs) for its lifetime and [Error recovery](#error-recovery) for failures |
| `cameras`          | Read-only. The registered cameras                                                                                              |
| `sourceIds`        | Snapshot of the current source IDs in insertion order, including pending additions                                             |
| `stats`            | Visible Splats, loading progress, and estimated CPU/GPU memory use (`residentCpuBytes` / `residentGpuBytes`)                   |

## Methods

| Method                                                             | Description                                                                                                                         |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `setCamera(camera)` / `deleteCamera(camera)` / `hasCamera(camera)` | Add or remove a camera that chooses detail, or check whether one is registered                                                      |
| `addSource(options)`                                               | Add an input and return its stable ID immediately                                                                                   |
| `removeSource(id)`                                                 | Immediately cancel and release one input; returns whether it existed                                                                |
| `getSource(id)`                                                    | Return the [StreamSource](StreamSource.md) for this ID, including pending additions. Returns `undefined` for unknown or removed IDs |
| `update()`                                                         | Advance detail selection, loading, and fades. Call it before every render; it throws if no camera is registered                     |
| `dispose()`                                                        | Stop loading and release the scene. Pending `firstRenderable` and `source.initialized` promises reject with `AbortError`            |

### On-demand rendering

Request a redraw from `onChange`, and keep calling `update()` on every animation tick, also when you skip the render.

New data reaches the screen only when you render, so keep rendering while waiting for `firstRenderable`, even before anything is visible.

## Error recovery

Errors thrown by `onChange` or `onError` are reported without stopping streaming.

Temporary chunk download failures are retried automatically, waiting longer after each attempt, up to 30 seconds. This covers network errors and HTTP 408, 425, 429, and 5xx responses. Each retry calls `onChange`, so an on-demand render loop resumes loading when the connection returns.

Invalid data, out-of-memory errors, and other HTTP errors are reported to `onError` and are not retried. Parts of the scene that are already on screen stay visible when loading more detail fails.

`firstRenderable` rejects only when nothing needed for the first image can be loaded.

If the scheduler can no longer choose detail, it calls `onError`, stops loading, and keeps showing what is on screen. Create a new scheduler to try again, and call `dispose()` on the old one.

## Coordinates and scope

Data stays in the file's coordinate system; orient and place it with the group or the input's `transform`. The index's `offset`, `shift`, and `scale` fields are not applied for you.

This loader displays Gaussian splats and the optional splat environment. Collision meshes, BVH files, virtual LOD generation, and rendering hints are not imported. LCC v1 `.lcc` files use a different format and are not supported by this scheduler.
