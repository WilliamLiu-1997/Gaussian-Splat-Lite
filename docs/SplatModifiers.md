# Splat shader modifiers

[Back to documentation](../README.md#documentation)

A modifier is a short piece of shader code that runs for every Splat as it is drawn. It can move, resize, rotate, or recolor each Splat, which makes effects such as waves, reveals, and dissolves possible without changing the model's data.

Create a `SplatModifier`, then add it to a mesh or to the renderer:

| | One [SplatMesh](SplatMesh.md) | Meshes drawn by the [renderer](GaussianSplatRenderer.md), including streamed scenes |
| --- | --- | --- |
| Add | `mesh.addMeshModifier(modifier)` | `splatRenderer.addRenderModifier(modifier)` |
| Remove one | `mesh.removeMeshModifier(modifier)` | `splatRenderer.removeRenderModifier(modifier)` |
| Remove all | `mesh.clearMeshModifiers()` | `splatRenderer.clearRenderModifiers()` |
| List | `mesh.meshModifiers` | `splatRenderer.renderModifiers` |

Set `mesh.renderModifiersEnabled = false` to skip all renderer modifiers on one mesh. Its own mesh modifiers still run.

To apply modifiers to one streaming input, pass `meshModifiers` to [`addSource()` or `setSourceSettings()`](SplatEdit.md#streaming-inputs).

A mesh or renderer can have [several modifiers](#several-modifiers) at once, and one modifier can be on several meshes.

To recolor or hide a region without writing shader code, use [SDF edits](SplatEdit.md). To change a model once while it loads, use [postDecode](PostDecode.md).

## Animate a wave

This modifier moves Splats up and down in rings around a fixed world position:

```js
import { SplatModifier } from "gaussian-splat-lite";

const body = `center.y += 0.05 * sin(length((center - anchor).xz) * 2.0 - time * 3.0);`;

const wave = new SplatModifier({
  glsl: body,
  wgsl: body,
  uniforms: {
    anchor: { type: "worldPosition", value: new THREE.Vector3(6400000.125, 0, 0) },
    time: { type: "float", value: 0 },
  },
});
splatRenderer.addRenderModifier(wave);

renderer.setAnimationLoop((time) => {
  wave.setUniform("time", time * 0.001);
  renderer.render(scene, camera);
});
```

The shader code is the body of a function. It reads and assigns the [Splat fields](#splat-fields) and reads your uniforms by name. This one-line body is valid GLSL and WGSL, so the same string serves both.

## Options

`new SplatModifier(options)` takes:

| Option | Type | Description |
| --- | --- | --- |
| `glsl` | `string` | Shader code for WebGL2 |
| `wgsl` | `string` | Shader code for WebGPU |
| `tsl` | `(splat, uniforms) => void` | Callback for `WebGPURenderer`, on WebGPU and WebGL2 alike |
| `uniforms` | `{ [name]: { type, value } }` | Values you can change later; see [uniforms](#uniforms) |
| `useSeed` | `boolean`, default `false` | Give a renderer modifier a per-Splat [`seed`](#splat-fields) |

### Shader languages

Supply the language of every renderer your app can run on. A missing one throws.

| Renderer | Shader |
| --- | --- |
| `WebGLRenderer` | `glsl` |
| `WebGPURenderer` on WebGPU | `tsl` or `wgsl` |
| `WebGPURenderer` on WebGL2 | `tsl` or `glsl` |

`glsl` and `wgsl` are strings holding a function body. `tsl` is a callback that receives the Splat fields and your uniforms as nodes. `WebGPURenderer` uses `tsl` when you supply it.

```js
const tsl = ({ center }, { anchor, time }) => {
  const phase = center.sub(anchor).xz.length().mul(2).sub(time.mul(3));
  center.y.addAssign(phase.sin().mul(0.05));
};
```

### Uniforms

Declare each uniform with a `type` and a starting `value`:

| Type | Value |
| --- | --- |
| `float`, `int`, `uint` | Number |
| `bool` | Boolean |
| `vec2`, `vec3`, `vec4` | `THREE.Vector2`, `THREE.Vector3` or `THREE.Color`, `THREE.Vector4` |
| `mat3`, `mat4` | `THREE.Matrix3`, `THREE.Matrix4` |
| `worldPosition` | `THREE.Vector3` holding a world position |

Names use letters, digits, and underscores, and start with a letter. A name cannot repeat a Splat field or start with `gl_` or `gsl`.

### World positions

`center` is not a world position: it is measured from `renderOrigin`, a point near the camera. This keeps positions exact in GIS/ECEF scenes, where world coordinates are in the millions.

A `worldPosition` uniform arrives in the shader as a `vec3` measured from the same origin. Compare it with `center` directly, as `center - anchor` does above, or assign it to `center` to place a Splat at that point.

## Methods

| Method | Description |
| --- | --- |
| `setUniform(name, value)` | Change a uniform. Call it also after changing a vector or matrix in place |
| `invalidate()` | Request a redraw after changing something a `tsl` callback reads that is not one of its uniforms, such as a texture you created yourself |

Both methods request a redraw for [on-demand rendering](GaussianSplatRenderer.md#on-demand-rendering). With `autoUpdate = false` on WebGL2, call `splatRenderer.update({ scene, camera })` after changing a mesh modifier.

A modifier has no `dispose()`. Remove it from each mesh, renderer, or streaming input that uses it. For a streaming input, pass the modifiers you want to keep to `streaming.setSourceSettings(id, { meshModifiers: remaining })`, or pass `{ meshModifiers: [] }` to clear them all.

## Several modifiers

Adding a modifier leaves the others in place:

```js
const wave = new SplatModifier(waveOptions);
const tint = new SplatModifier(tintOptions);

mesh.addMeshModifier(wave);
mesh.addMeshModifier(tint);    // Runs after the wave, on its result.

mesh.meshModifiers;            // [wave, tint]
mesh.removeMeshModifier(wave); // The tint stays.
mesh.clearMeshModifiers();     // Remove every modifier of this mesh.
```

`meshModifiers` and `renderModifiers` list the modifiers in the order they run. The array is a new one on each read, so changing it does not add or remove anything. Its items are the modifiers themselves: calling `setUniform()` on one takes effect on the model.

- **Order.** A mesh's modifiers run first, in the order they were added, then the renderer's modifiers in the order they were added. Each one receives the Splat as the previous one left it.
- **Sharing.** One modifier can be added to several meshes, which then share its uniforms: a single `setUniform()` updates them all. Adding a modifier where it already is does nothing.
- **Uniforms are separate.** Two modifiers can use the same uniform name without affecting each other.
- **Shader code is fixed.** To change a modifier's shader code, remove it and add the replacement. It then runs last in its group.
- **Adding and removing compiles shaders.** Do it when an effect starts or ends, and animate with uniforms in between.

Disposing a mesh or a renderer removes its modifiers.

## Splat fields

| Field | Type | Description |
| --- | --- | --- |
| `center` | `vec3` | Position along the world axes, measured from `renderOrigin` |
| `scale` | `vec3` | Size along each of the Splat's own axes, in world units. An axis of 0 or less is flat |
| `rotation` | `vec4` | World-space quaternion, in XYZW order. It may have any nonzero length |
| `color` | `vec4` | RGB and opacity. Opacity is kept within 0–1 |
| `renderOrigin` | `vec3` | Read-only. World position that `center` is measured from. In GIS/ECEF scenes prefer `worldPosition` uniforms to adding it yourself, which loses precision |
| `seed` | `uint` | Read-only. A number that differs between Splats, for per-Splat variation. It stays the same from frame to frame, but can change when a streamed scene changes detail |

A mesh modifier receives each Splat after its view-dependent color, [SDF edits](SplatEdit.md), the mesh's `recolor` and `opacity`, and streaming fades. A renderer modifier receives the result of the mesh's modifiers.

In a renderer modifier, `seed` is 0 for every Splat unless you set `useSeed: true`. Mesh modifiers always receive it.

## Limits

- **Sorting.** On WebGPU, moved Splats are sorted at their new positions. On WebGL2 they are sorted at their original positions, so large movements can blend in the wrong order, and a Splat whose original center is behind the camera can stay hidden even when a modifier moves it into view.
- **Picking and bounds.** Raycasting, bounding boxes, and streaming detail use the original positions.
- **Streamed scenes.** An input's `meshModifiers` apply to its current and future chunks. A modifier added with `splatRenderer.addRenderModifier()` also applies to streamed inputs by default.
- **Cost.** On WebGL2, mesh modifiers run when the renderer updates the model data. Renderer modifiers run on each draw. Remove a modifier when its effect has finished.

[Captures](SplatCapture.md) use the current modifiers and uniform values.
