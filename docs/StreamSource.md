# StreamSource

[Back to documentation](../README.md#documentation)

A `StreamSource` is one input of a [RAD](RadStreamScheduler.md), [SOG](SogStreamScheduler.md), or [LCC2](Lcc2StreamScheduler.md) scheduler. Use it to move the input, change its effects and detail settings without reloading, and read the Splats it shows.

```js
const id = streaming.addSource({ url });
const source = streaming.getSource(id);

// Changes made now apply before the input's first Splats appear.
source.setTransform(new THREE.Matrix4().makeTranslation(60, 0, 0));
source.setShaderModifiers([modifier]);

await source.initialized; // Metadata is ready.
```

`getSource(id)` works as soon as `addSource()` returns, and returns `undefined` once the input is removed or the scheduler is disposed. A source object you kept keeps its `id`, but its getters, `scheduler`, and `getNumSplats()` then return `undefined`, `forEachSplat()` visits nothing, and its setters throw.

## Properties

| Property | Type | Description |
| --- | --- | --- |
| `id` | `number` | The ID returned by `addSource()` |
| `scheduler` | scheduler or `undefined` | The scheduler this input belongs to; `undefined` after removal or disposal |
| `initialized` | `Promise<number>` | Resolves to `id` when the input's metadata is ready. Rejects if the metadata fails to load, or with `AbortError` if the input is removed or the scheduler is disposed first |

## Methods

| Method | Description |
| --- | --- |
| `getTransform()` / `setTransform(matrix)` | Read a copy of the input's placement in `streaming.group`, or set it. The matrix must be finite and invertible |
| `getLodBehindPenalty()` / `setLodBehindPenalty(value)` | Read or change this input's `lodBehindPenalty`. Pass `undefined` to follow the scheduler again |
| `getShaderModifiers()` / `setShaderModifiers(modifiers)` | Read a copy of the ordered [shader modifiers](SplatModifiers.md), or replace them. Pass `[]` to clear them |
| `getEdits()` / `setEdits(edits)` | Read a copy of the [edit groups](SplatEdit.md#streaming-inputs), or replace them. Pass `[]` to clear them |
| `setParameter(name, value)` | Set a [modifier uniform](SplatModifiers.md#uniforms) for this input |
| `getParameter(name)` | Read the value set on this input, or `undefined` if none is set |
| `deleteParameter(name)` | Remove the value set on this input, so its modifiers use their declared defaults |
| `getBoundingBox()` | Box around the input in `streaming.group` coordinates, including its transform. See [Bounds](#bounds) |
| `forEachSplat(callback, options?)` | Visit the Splats this input shows. Pass `{ step: 10 }` to visit every tenth Splat. See [Reading Splats](#reading-splats) |
| `getNumSplats()` | Number of Splats this input shows |

Every mesh loaded for the input uses its modifiers, edits, and parameters, also as its detail changes.

### SOG and LCC2

SOG and LCC2 inputs also have:

| Method | Description |
| --- | --- |
| `getEnvironment()` / `setEnvironment(enabled)` | Read or change whether this input loads its environment |
| `getLodBaseDistance()` / `setLodBaseDistance(value)` | Read or change this input's `lodBaseDistance`. Pass `undefined` to follow the scheduler again |
| `getLodMultiplier()` / `setLodMultiplier(value)` | Read or change this input's `lodMultiplier`. Pass `undefined` to follow the scheduler again |
| `getSceneExtra()` | SOG only: the application-defined `extras` of the input's `lod-meta.json`; `undefined` while metadata is pending or if it has none |

## Bounds

For SOG and LCC2, the box is empty until metadata loads and then stays the same as detail changes. For RAD, the box is empty until the input's first data loads; it is approximate and can grow as finer detail loads.

To get a box around the whole scene, combine the boxes of every input:

```js
const box = new THREE.Box3();
for (const id of streaming.sourceIds)
  box.union(streaming.getSource(id).getBoundingBox());
```

## Reading Splats

Each callback object includes `index` and `storageIndex`. The five attributes use the input's own coordinates and follow the same field options as [Splats](Splats.md). The modifier receives the same `storageIndex`. A RAD `index` is the Splat's [index](Splats.md#indices) in the whole RAD file. A SOG or LCC2 `index` is the Splat's position in its chunk, so two chunks of the same input can report the same index. `storageIndex` can be reused as detail changes. See [Reading streaming Splats](Splats.md#reading-streaming-splats) for world coordinates.
