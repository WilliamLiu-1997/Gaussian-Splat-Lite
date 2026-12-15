# StreamSource

[Back to documentation](../README.md#documentation)

A `StreamSource` controls the [SplatMesh](SplatMesh.md "Controls streamed meshes") objects a scheduler loads for one input. Use `streaming.getSource(id)` to move the input, change its effects or level of detail, and read the Splats it shows.

Use the ID returned by `addSource()` on a [RAD](RadStreamScheduler.md), [SOG](SogStreamScheduler.md) or [LCC2](Lcc2StreamScheduler.md) scheduler.

```js
const id = streaming.addSource({ url });
const source = streaming.getSource(id);

// Changes made now apply before the input's first Splats appear.
source.setTransform(new THREE.Matrix4().makeTranslation(60, 0, 0));
source.setLodBehindPenalty(2);

await source.initialized; // Metadata is ready.
```

Use `source.initialized` to wait for this input's metadata. For the first visible data from any input, keep updating and rendering while you await `streaming.firstRenderable`.

After removing an input or disposing of the scheduler, stop using that source. `streaming.getSource(id)` returns `undefined` and setters on the old source throw.

## Properties

| Property      | Type                     | Description                                                                                                                                                                 |
| ------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | `number`                 | The ID returned by `addSource()`                                                                                                                                            |
| `scheduler`   | scheduler or `undefined` | The scheduler this input belongs to; `undefined` after removal or disposal                                                                                                  |
| `initialized` | `Promise<number>`        | Resolves to `id` when the input's metadata is ready. Rejects if the metadata fails to load, or with `AbortError` if the input is removed or the scheduler is disposed first |

## Methods

| Method                                                   | Description                                                                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `getTransform()` / `setTransform(matrix)`                | Read a copy of the input's placement in `streaming.group`, or set it. The matrix must be finite and invertible                       |
| `getLodBehindPenalty()` / `setLodBehindPenalty(value)`   | Set a finite value of at least `1`, or pass `undefined` to follow the scheduler again                                                |
| `getShaderModifiers()` / `setShaderModifiers(modifiers)` | Read a copy of the ordered [shader modifiers](SplatModifiers.md), or replace them. Pass `[]` to clear them                           |
| `getEdits()` / `setEdits(edits)`                         | Read a copy of the [edit groups](SplatEdit.md#streaming-inputs), or replace them. Pass `[]` to clear them                            |
| `setParameter(name, value)`                              | Set a [modifier uniform](SplatModifiers.md#uniforms) for this input                                                                  |
| `getParameter(name)`                                     | Read the value set on this input, or `undefined` if none is set                                                                      |
| `deleteParameter(name)`                                  | Remove the value set on this input, so its modifiers use their declared defaults                                                     |
| `getBoundingBox()`                                       | Box around the input in `streaming.group` coordinates, including its transform. See [Bounds](#bounds)                                |
| `forEachSplat(callback, options?)`                       | Visit the Splats this input shows. Pass `{ step: 10 }` to visit every tenth Splat. See [sampling options](Splats.md#sampling-splats) |
| `getNumSplats()`                                         | Number of Splats this input shows                                                                                                    |

Your effects and edits stay in place as new detail loads.

The LOD getters return the input's override, or `undefined` when it inherits the scheduler's value. For example, `source.getLodBehindPenalty() ?? streaming.lodBehindPenalty` gives the effective setting.

### SOG and LCC2

SOG and LCC2 inputs also have:

| Method                                               | Description                                                                                                                        |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `getEnvironment()` / `setEnvironment(enabled)`       | Read or change whether this input loads its environment                                                                            |
| `getLodBaseDistance()` / `setLodBaseDistance(value)` | Read or change this input's `lodBaseDistance`. Pass `undefined` to follow the scheduler again                                      |
| `getLodMultiplier()` / `setLodMultiplier(value)`     | Set a finite value of at least `1`. Values below `1.2` are raised to `1.2`. Pass `undefined` to inherit                            |
| `getSceneExtra()`                                    | SOG only: the application-defined `extras` of the input's `lod-meta.json`; `undefined` while metadata is pending or if it has none |

## Bounds

SOG and LCC2 bounds are empty until metadata loads, then stay the same as detail changes. RAD bounds are empty until the first data loads and can change with the displayed detail.

To get a box around the whole scene, combine the boxes of every input:

```js
const box = new THREE.Box3();
for (const id of streaming.sourceIds)
  box.union(streaming.getSource(id).getBoundingBox());
```

## Reading Splats

During a fade, `forEachSplat()` and `getNumSplats()` include both levels of detail. Positions are relative to the input. Clone any vectors or colors you keep. See [Reading streaming Splats](Splats.md#reading-streaming-splats) for sampling and world coordinates.

- `index` identifies the record in the whole RAD model or in one SOG or LCC2 chunk. Different chunks can report the same index.
- `storageIndex` matches the [shader modifier](SplatModifiers.md#splat-fields) for the current mesh. It can repeat across meshes and be reused as detail changes.
