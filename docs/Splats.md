# Splats

[Back to documentation](../README.md#documentation)

`Splats` holds the data of a loaded model. Every `SplatMesh` has one as `mesh.splats`. Use it to read individual Splats, or to share one model's data between meshes.

Wait for loading to finish before reading:

```js
await mesh.initialized;
const splats = mesh.splats;
const item = splats.getSplat(0);
if (item) console.log(item.center);
```

For SOG v3 models, `splats.blindFields` lists the available Blind fields, and `item?.blind?.confidence` reads a field named `confidence`. The `blind` property is `undefined` when the model has no Blind data or was loaded with `blindData: false`. Normalized fields are returned in their declared `range`, or `[0, 1]` when omitted. If two groups share a field name, the first is used. To recolor or hide Splats by these fields, see [SplatEditBlind](SplatEditBlind.md).

`splats.extra` holds the application-defined `extras` of a SOG file's `meta.json`, also for the SOG chunks of an [LCC2](Lcc2StreamScheduler.md) scene. For [streamed SOG](SogStreamScheduler.md), `splats.sceneExtra` holds the `extras` of the scene's `lod-meta.json`. Both are returned as stored, and are `undefined` when the file has none.

## Options

The constructor and `initialize()` accept `SplatsOptions`:

| Option        | Type                                  | Default                    | Description                                                                                                   |
| ------------- | ------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `url`         | `string`                              | `undefined`                | PLY/SPZ/SOG/RAD file or SOG `meta.json` URL                                                                   |
| `file`        | `Blob` (including `File`)             | `undefined`                | Local file                                                                                                    |
| `fileBytes`   | `Uint8Array \| ArrayBuffer`           | `undefined`                | Complete file data in memory                                                                                  |
| `fileType`    | `SplatFileType`                       | Detected from the name     | Set the format explicitly                                                                                     |
| `fileName`    | `string`                              | `File.name` when available | Name used to detect the format                                                                                |
| `maxSh`       | `number`                              | `4`                        | Maximum SH degree to decode and store; integer `0`–`4`, further limited by the model's degree                 |
| `blindData`   | `boolean`                             | `true`                     | Load SOG v3 Blind data for [SplatEditBlind](SplatEditBlind.md); `false` skips its decoding and storage        |
| `resolveFile` | `SplatFileResolver`                   | `undefined`                | Supply the extra files of a split SOG or RAD model; see [local split files](SplatLoader.md#local-split-files) |
| `postDecode`  | `SplatPostDecodeProgram`              | `undefined`                | [Change each Splat while loading](PostDecode.md)                                                              |
| `onProgress`  | `(event: SplatProgressEvent) => void` | `undefined`                | [Loading progress](SplatLoader.md#loading-progress) callback                                                  |

Choose at most one of `url`, `file`, or `fileBytes`; combining them throws.

To build a model from your own arrays instead of a file, use [ProceduralSplats](ProceduralSplats.md).

## Methods

| API                                          | Description                                                                                                                                                 |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialized` / `isInitialized`              | Promise that resolves when loading finishes, and whether it has                                                                                             |
| `initialize(options)`                        | Load new data from a URL, file, or bytes, replacing what was there. Returns the new `initialized` promise                                                   |
| `getNumSplats()` / `getNumSh()`              | Splat count, and the level of view-dependent color (spherical harmonics degree) the model has                                                               |
| `getByteLength()`                            | Estimated CPU memory used by the model in bytes                                                                                                             |
| `getTextureByteLength()`                     | Estimated GPU memory used by the model's textures in bytes                                                                                                  |
| `getSplat(index, includeSh?, includeBlind?)` | Read one Splat by its [index](#indices), or `undefined` if unavailable. Both flags default to `true`. Pass `false` to skip `sh` or `blind`                  |
| `extra`                                      | Application-defined JSON from the current SOG file, or `undefined` when absent                                                                              |
| `sceneExtra`                                 | Application-defined JSON from the owning streamed SOG scene, or `undefined` when absent                                                                     |
| `forEachCenter(callback)`                    | Visit only the center of every Splat, as `(index, x, y, z)`, for example to build a spatial index                                                           |
| `forEachSplat(callback, options?)`           | Visit each Splat as one object with `index` and `storageIndex`. All five attributes are included by default. Pass `{ step: 10 }` to visit every tenth Splat |
| `dispose()`                                  | Cancel loading and release the data                                                                                                                         |

Calling `initialize()` again or `dispose()` cancels a load still in progress; its promise rejects with `AbortError`.

### Sampling Splats

Set `step` to a positive integer (default `1`) and unwanted attributes to `false`. This example reads the position and color of every tenth Splat. The order may differ from the file.

```js
splats.forEachSplat(
  ({ index, center, color }) => writePoint(index, center, color),
  { step: 10, scales: false, quaternion: false, opacity: false },
);
```

## Reading streaming Splats

Each input of a RAD, SOG, or LCC2 scheduler has a [StreamSource](StreamSource.md#reading-splats) whose `forEachSplat()` visits the Splats currently loaded for display, including both levels during a fade. With `{ step: 10 }`, sampling continues across the chunks of that input.

Centers are in each input's own coordinates. To collect the world position of every tenth Splat in each input, apply its transform and the group's world matrix. Clone each center because the callback reuses it.

```js
const points = [];
const toWorld = new THREE.Matrix4();
streaming.group.updateWorldMatrix(true, false);
for (const id of streaming.sourceIds) {
  const source = streaming.getSource(id);
  toWorld.multiplyMatrices(streaming.group.matrixWorld, source.getTransform());
  source.forEachSplat(
    ({ center }) => points.push(center.clone().applyMatrix4(toWorld)),
    {
      step: 10,
      scales: false,
      quaternion: false,
      opacity: false,
      color: false,
    },
  );
}
```

## Indices

Use the `index` from `forEachSplat()` or `forEachCenter()` with `getSplat(index)` to read the same Splat. [Raycasting](SplatMesh.md#raycasting) returns this index as `hit.splat.index`. For [GPU picking](GaussianSplatRenderer.md#gpu-picking), pass `includeSplat: true` to get it.

The `storageIndex` field of `forEachSplat()` matches the [shader modifier field](SplatModifiers.md#splat-fields). For a non-streamed model it ranges from 0 to `numSplats - 1`, so you can use it to fill a lookup table for that model. Streamed meshes can have gaps, share the same index values, and reuse them as detail changes.

| Data                                                                    | Index                                                 |
| ----------------------------------------------------------------------- | ----------------------------------------------------- |
| PLY, SPZ, SOG, or RAD file                                              | Position of the Splat in the file, from 0             |
| [ProceduralSplats](ProceduralSplats.md)                                 | Position in your input arrays                         |
| [Streamed RAD](RadStreamScheduler.md)                                   | Position in the whole RAD model, across all its files |
| [Streamed SOG](SogStreamScheduler.md) or [LCC2](Lcc2StreamScheduler.md) | Position in the chunk file that `hit.object` shows    |

An index keeps pointing at the same Splat for as long as the data exists, but not every index can be read:

- **Gaps.** A RAD file with levels of detail loads only its finest level, so the indices in between are missing. Streamed data holds only the detail currently shown. Use `forEachSplat()` or `forEachCenter()` to find the indices that can be read; `getNumSplats()` is their count, not the highest index.
- **Unreadable indices return `undefined`.** `getSplat(index)` returns `undefined` for an index that is out of range or falls in a gap. For streamed data that includes a Splat that is no longer shown or whose input has been removed. Check the result before using it.

## Data rules

- **Reads return copies.** `getSplat()` returns new `center`, `scales`, `quaternion`, `opacity`, `color`, `sh`, and `blind` values on each call; changing them does not change the model. `sh` holds 0, 3, 8, 15, or 24 RGB coefficients, depending on the model's degree (SH0–SH4).
- **`forEachSplat()` reuses its objects.** The same objects are passed for every Splat, so clone anything you want to keep after the callback returns.
- **Streamed data is read-only.** Data from [RadStreamScheduler](RadStreamScheduler.md), [SogStreamScheduler](SogStreamScheduler.md), or [Lcc2StreamScheduler](Lcc2StreamScheduler.md) cannot be reinitialized.
- **Switching renderers.** You can reuse loaded models across WebGPU and WebGL2. For streamed scenes, create a new scheduler for each Three.js renderer.
- **Bounds live on the mesh.** Use [`mesh.getBoundingBox()`](SplatMesh.md#bounding-box).

To change a model, use [postDecode](PostDecode.md) while loading, [SplatMesh properties](SplatMesh.md#properties) and [SDF edits](SplatEdit.md) for display color and opacity, or [shader modifiers](SplatModifiers.md) to move and recolor Splats as they are drawn.

## After reloading data

Data loaded with `initialize()` appears once the renderer has processed it. On WebGL this can take a few frames, and the previous data stays on screen meanwhile.

With [on-demand rendering](GaussianSplatRenderer.md#on-demand-rendering), request a redraw when `initialized` resolves, and connect `onDirty` to the same render request. With `autoUpdate: false`, await `splatRenderer.update({ scene, camera })` before rendering.

For loading progress, cancellation, and split files, see [SplatLoader](SplatLoader.md).
