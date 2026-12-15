# ProceduralSplats

[Back to documentation](../README.md#documentation)

`ProceduralSplats` creates [Splats](Splats.md "Extends") data from your own arrays or from a worker. Pass the result to `new SplatMesh({ splats })`.

Transforms, [SDF edits](SplatEdit.md), [shader modifiers](SplatModifiers.md) and [picking](SplatMesh.md#raycasting) work as they do for loaded models.

```js
import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";

const splats = new ProceduralSplats({
  centers: new Float32Array([0, 0, 0, 1, 0, 0]),
  scales: new Float32Array([0.2, 0.1, 0.1, 0.1, 0.1, 0.1]),
  colors: new Float32Array([1, 0.6, 0.2, 0.2, 0.6, 1]),
});
const mesh = new SplatMesh({ splats });
scene.add(mesh);
await mesh.initialized;
```

## Constructor

| Signature                                         | Description                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `new ProceduralSplats(data)`                      | Pass the [input arrays](#input-arrays) as one object. The constructor takes ownership of their buffers |
| `new ProceduralSplats(createWorker, parameters?)` | Pass a `() => Worker` factory and an optional message for the [worker](#generating-in-a-worker)        |

## Reading Splats

| Method                             | Description                                                                                        |
| ---------------------------------- | -------------------------------------------------------------------------------------------------- |
| `getSplat(index)`                  | Read one Splat by its original array index, or `undefined` if unavailable                          |
| `forEachSplat(callback, options?)` | Visit the generated Splats with the same [sampling options](Splats.md#sampling-splats) as `Splats` |

## Input arrays

Use a `Float32Array` for each attribute, with Splats in the same order across arrays. Only `centers` is required. For `n` Splats, supply `3 * n` center values.

| Array         | Values per Splat                                  | Default     |
| ------------- | ------------------------------------------------- | ----------- |
| `centers`     | 3: XYZ position                                   | Required    |
| `scales`      | 3: size along each of the Splat's axes, 0 or more | `1, 1, 1`   |
| `colors`      | 3: RGB                                            | White       |
| `quaternions` | 4: rotation in XYZW order                         | No rotation |
| `opacities`   | 1: opacity, 0 or more                             | `1`         |

- **The constructor takes ownership of the buffers.** Passing arrays directly detaches their buffers, including any other views of the same buffers. Use `.slice()` first to keep a copy.
- **Indices match your arrays.** `getSplat(i)`, the callback's `index`, and raycast hits use the original input order. For shader lookups, use the callback's [`storageIndex`](Splats.md#indices).
- **Opacity above 1** makes a Splat solid over a wider area, up to a fixed maximum.
- **Invalid input fails.** Arrays of the wrong type or length throw from the constructor. A center that is not finite, or a negative scale or opacity, rejects `initialized`.

## Generating in a worker

Filling the arrays for a large model can block the page. Pass a function that creates your worker instead, followed by the value to send it:

```js
const splats = new ProceduralSplats(
  () =>
    new Worker(new URL("./generate-splats.js", import.meta.url), {
      type: "module",
    }),
  { count: 1_000_000 },
);
const mesh = new SplatMesh({ splats });
scene.add(mesh);
await mesh.initialized;
```

The worker receives that value as its message and replies once with the same object of arrays the constructor accepts. Transfer the buffers to avoid copying them:

```js
// generate-splats.js
self.onmessage = ({ data: { count } }) => {
  const centers = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const scales = new Float32Array(count * 3).fill(0.2);

  for (let i = 0; i < count; i++) {
    const t = (i % 100) / 99;
    centers[i * 3] = i % 100;
    centers[i * 3 + 1] = Math.floor(i / 100) % 100;
    centers[i * 3 + 2] = Math.floor(i / 10_000);
    colors[i * 3] = t;
    colors[i * 3 + 1] = 0.5;
    colors[i * 3 + 2] = 1 - t;
  }

  const data = { centers, colors, scales };
  self.postMessage(
    data,
    Object.values(data).map((array) => array.buffer),
  );
};
```

- The worker is used once and stopped after its reply. Disposing the mesh while it is still running stops it too.
- `initialized` resolves when the model is ready, and rejects if the worker throws or its arrays are invalid.
- To report a failure from asynchronous code, reply with an `Error` object. `initialized` rejects with it.
