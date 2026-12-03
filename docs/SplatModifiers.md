# Splat shader modifiers

[Back to documentation](../README.md#documentation)

A modifier is a short piece of shader code that runs for each Splat when its mesh data is updated. It can move, resize, rotate, or recolor each Splat, which makes effects such as waves, reveals, and dissolves possible without changing the model's data.

Give a [SplatMesh](SplatMesh.md) an ordered list with `mesh.setShaderModifier(modifiers)`. For a streaming input, pass `shaderModifier` to `addSource()` or call `setShaderModifier()` on its [StreamSource](StreamSource.md). Pass `[]` to clear the list.

Meshes and streaming inputs can share the same modifier and set their own uniform values.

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
mesh.setShaderModifier([wave]);

renderer.setAnimationLoop((time) => {
  mesh.setParameter("time", time * 0.001);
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
| `uniforms` | `{ [name]: { type, value } }` | Uniform types and default values; see [uniforms](#uniforms) |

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

Declare each uniform with a `type` and a default `value`. To change it, [set a parameter](#parameters) of the same name on the mesh or streaming input that uses the modifier.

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

## Parameters

Parameters hold the uniform values of one mesh or streaming input. Each modifier on it reads the parameter named like its uniform, and uses the uniform's declared `value` while none is set. Models that share a modifier can therefore animate it independently.

| Method | Description |
| --- | --- |
| `mesh.setParameter(name, value)` | Set a uniform for this mesh's modifiers |
| `source.setParameter(name, value)` | Set a uniform for the modifiers of a [streaming input](StreamSource.md) |
| `getParameter(name)` | Read the value set on that mesh or input, or `undefined` if none is set |
| `deleteParameter(name)` | Remove that value. A streamed mesh then uses its input's value, if set; otherwise each modifier uses its default |
| `modifier.invalidate()` | Request a redraw after changing something a `tsl` callback reads that is not one of its uniforms, such as a texture you created yourself |

You can set a parameter before adding the modifier that uses it. After changing a vector, color, or matrix in place, set it again.

For [on-demand rendering](GaussianSplatRenderer.md#on-demand-rendering), setting a parameter requests a redraw when a modifier on that mesh or input uses it. With `autoUpdate = false` on WebGL2, call `splatRenderer.update({ scene, camera })` after changing a shader modifier.

## Several modifiers

Each call replaces the whole list. Repeated modifiers run once, at their first position.

```js
const wave = new SplatModifier(waveOptions);
const tint = new SplatModifier(tintOptions);

mesh.setShaderModifier([wave, tint]); // Tint runs after the wave.
mesh.shaderModifier;                 // [wave, tint]
mesh.setShaderModifier([tint]);      // Keep only the tint.
mesh.setShaderModifier([]);          // Clear this mesh's modifiers.
```

`mesh.shaderModifier` lists its modifiers in the order they run. The array is a new one on each read, so changing it does not add or remove anything.

- **Order.** Modifiers run in array order. Each one receives the Splat as the previous one left it.
- **Sharing.** Several meshes or streaming inputs can use the same modifier and animate it independently. Setting a parameter does not compile shaders.
- **Parameter names.** A parameter set on a mesh or input applies to every modifier there with a uniform of that name. Give uniforms distinct names to control them separately.
- **Shader code is fixed.** To change a modifier's shader code, pass the new modifier in the desired position.
- **A new list builds shaders.** The first use of an ordered list builds its shaders, and the renderer keeps them for the next time; see [Preparing and caching](#preparing-and-caching). Animate with parameters rather than by changing the list.

To detach a modifier, pass the modifiers you want to keep to each mesh or streaming input that uses it. Disposing a mesh detaches its modifiers.

## Preparing and caching

Every ordered list of modifiers needs its own shaders, and `[wave, tint]` and `[tint, wave]` are different lists. The renderer builds the shaders of a list the first time it is used and keeps them until you release them, so going back to a list used before does not build it again.

To compile a list before an effect starts, await preparation on the renderer that draws it.

```js
await splatRenderer.prepareShaderModifier([wave, tint]); // For meshes and streaming inputs

mesh.setShaderModifier([wave, tint]); // Already built

// When the effect is no longer needed:
splatRenderer.releaseShaderModifier([wave, tint]);
```

| Method | Description |
| --- | --- |
| `prepareShaderModifier(modifiers)` | Precompile the shaders this renderer needs to draw meshes and streaming inputs with this list |
| `releaseShaderModifier(modifiers)` | Remove this mesh list from the renderer's cache |

- **Without preparing.** A list given to a mesh or streaming input is built and cached when the renderer first draws it.
- **Releasing a list in use.** Meshes and streaming inputs keep using the list. Its shaders are freed once each of them has switched to another list or been disposed. Using the list again before that caches it again.
- **Several renderers.** Each renderer keeps its own cache. Prepare and release a list on each renderer that draws it.
- **Memory.** `shrinkResources()` preserves prepared and previously used modifier lists. Their shaders stay cached until you release the list or dispose the renderer. If your app creates new `SplatModifier` objects for each effect, release their lists when the effect ends. Reusing the same modifier objects, as the [Reveal example](#reveal-example) does, keeps the cache small.

## Reveal example

The [Reveal example](https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/tree/dev/examples/examples/reveal) shows one shared modifier animated independently on several models. To reuse its modifier, copy `revealModifier.js` and `revealSettings.js` into your app. `getRevealModifier()` returns the modifier and the names of its parameters:

```js
import { getRevealModifier } from "./revealModifier.js";

const { modifier, parameters } = getRevealModifier();
meshA.setShaderModifier([modifier]);
meshB.setShaderModifier([modifier]);

meshA.setParameter(parameters.waveProgress, 0.2);
meshB.setParameter(parameters.waveProgress, 0.8);
meshA.deleteParameter(parameters.waveProgress); // meshA uses the default again.
meshB.getParameter(parameters.waveProgress); // 0.8
```

For a streaming input, pass the modifier in `shaderModifier` to `addSource()`, then call `setParameter()` on its [StreamSource](StreamSource.md).

For the whole animation with light trails, also copy `SplatReveal.js`, `lightTrails.js`, `lightPaths.js`, and `trailModifier.js`. A `SplatReveal` holds the `modifiers` to add and the current uniform values in `parameters`; copy those values to each model it animates after every `update()`:

```js
import { SplatReveal } from "./SplatReveal.js";

const reveal = new SplatReveal({ bounds }); // World-space THREE.Box3
const id = streaming.addSource({ url, shaderModifier: reveal.modifiers });
const source = streaming.getSource(id);
reveal.trails.layers = streaming.group.layers;
streaming.group.add(reveal.trails);

function applyParameters() {
  for (const name in reveal.parameters)
    source.setParameter(name, reveal.parameters[name]);
}
applyParameters();
await Promise.all([source.initialized, reveal.initialized]);

// Call each frame after streaming.update(). The animation starts once the
// input shows its first Splats.
let started = false;
function updateReveal(deltaSeconds) {
  if (!started && source.getNumSplats() === 0) return;
  if (reveal.update(started ? deltaSeconds : 0)) applyParameters();
  started = true;
}
```

To remove the input, stop calling `updateReveal()`, call `streaming.removeSource(id)`, then `reveal.dispose()` to release the trails.

## Splat fields

| Field | Type | Description |
| --- | --- | --- |
| `center` | `vec3` | Position along the world axes, measured from `renderOrigin` |
| `scale` | `vec3` | Size along each of the Splat's own axes, in world units. An axis of 0 or less is flat |
| `rotation` | `vec4` | World-space quaternion, in XYZW order. It may have any nonzero length |
| `color` | `vec4` | RGB and opacity. Opacity is kept within 0–1 |
| `renderOrigin` | `vec3` | Read-only. World position that `center` is measured from. In GIS/ECEF scenes prefer `worldPosition` uniforms to adding it yourself, which loses precision |
| `seed` | `uint` | Read-only. A number that differs between Splats, for per-Splat variation. It stays the same from frame to frame, but can change when a streamed scene changes detail |

A shader modifier receives each Splat after its view-dependent color, [SDF edits](SplatEdit.md), the mesh's `recolor` and `opacity`, and streaming fades.

## Limits

- **Sorting.** On WebGPU, moved Splats are sorted at their new positions. On WebGL2 they are sorted at their original positions, so large movements can blend in the wrong order, and a Splat whose original center is behind the camera can stay hidden even when a modifier moves it into view.
- **Picking and bounds.** Raycasting, bounding boxes, and streaming detail use the original positions.
- **Streamed scenes.** The modifiers in an input's `shaderModifier` list apply to its current and future chunks.
- **Cost.** On WebGL2, shader modifiers run when the renderer updates the model data. Remove a modifier when its effect has finished.

[Captures](SplatCapture.md) use the current modifiers and uniform values.
