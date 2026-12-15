# Splat shader modifiers

[Back to documentation](../README.md#documentation)

Call `setShaderModifiers(modifiers)` on a [SplatMesh](SplatMesh.md "setShaderModifiers([wave])") or a [StreamSource](StreamSource.md "setShaderModifiers([wave])") to move, resize, rotate or recolor Splats as they are drawn. Each `SplatModifier` runs in list order and leaves the model's data intact.

For a streaming input, you can also pass `shaderModifiers` to `addSource()`. Pass `[]` to clear the list.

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
    anchor: {
      type: "worldPosition",
      value: new THREE.Vector3(6400000.125, 0, 0),
    },
    time: { type: "float", value: 0 },
  },
});
mesh.setShaderModifiers([wave]);

renderer.setAnimationLoop((time) => {
  mesh.setParameter("time", time * 0.001);
  renderer.render(scene, camera);
});
```

The shader code is the body of a function. It reads and assigns the [Splat fields](#splat-fields) and reads your uniforms by name. This one-line body is valid GLSL and WGSL, so the same string serves both.

## Options

Pass at least one of `glsl`, `wgsl` or `tsl` to `new SplatModifier(options)`.

| Option     | Type                          | Default     | Description                                                 |
| ---------- | ----------------------------- | ----------- | ----------------------------------------------------------- |
| `glsl`     | `string`                      | `undefined` | Shader code for WebGL2                                      |
| `wgsl`     | `string`                      | `undefined` | Shader code for WebGPU                                      |
| `tsl`      | `(splat, uniforms) => void`   | `undefined` | Callback for `WebGPURenderer`, on WebGPU and WebGL2 alike   |
| `uniforms` | `{ [name]: { type, value } }` | `{}`        | Uniform types and default values; see [uniforms](#uniforms) |

### Shader languages

Supply the language of every renderer your app can run on. A missing one throws.

| Renderer                   | Shader          |
| -------------------------- | --------------- |
| `WebGLRenderer`            | `glsl`          |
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

| Type                   | Value                                                              |
| ---------------------- | ------------------------------------------------------------------ |
| `float`, `int`, `uint` | Number                                                             |
| `bool`                 | Boolean                                                            |
| `vec2`, `vec3`, `vec4` | `THREE.Vector2`, `THREE.Vector3` or `THREE.Color`, `THREE.Vector4` |
| `mat3`, `mat4`         | `THREE.Matrix3`, `THREE.Matrix4`                                   |
| `worldPosition`        | `THREE.Vector3` holding a world position                           |

Names use letters, digits, and underscores, and start with a letter. A name cannot repeat a Splat field or start with `gl_` or `gsl`.

### World positions

`center` is measured from `renderOrigin`, a point near the camera. This preserves precision in GIS/ECEF scenes with large world coordinates.

A `worldPosition` uniform arrives in the shader as a `vec3` measured from the same origin. Compare it with `center` directly, as `center - anchor` does above, or assign it to `center` to place a Splat at that point.

## Parameters

Parameters hold the uniform values of one mesh or streaming input. Each modifier reads parameters by uniform name. If a parameter is unset, the modifier uses that uniform's default `value`.

| Method                             | Description                                                                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `mesh.setParameter(name, value)`   | Set a uniform for this mesh's modifiers                                                                                                  |
| `source.setParameter(name, value)` | Set a uniform for the modifiers of a [streaming input](StreamSource.md)                                                                  |
| `getParameter(name)`               | Read the value set on that mesh or input, or `undefined` if none is set                                                                  |
| `deleteParameter(name)`            | Remove that value. A streamed mesh then uses its input's value, if set; otherwise each modifier uses its default                         |
| `modifier.invalidate()`            | Request a redraw after changing something a `tsl` callback reads that is not one of its uniforms, such as a texture you created yourself |

You can set a parameter before adding the modifier that uses it. After changing a vector, color, or matrix in place, set it again.

For [on-demand rendering](GaussianSplatRenderer.md#on-demand-rendering), setting a parameter requests a redraw when a modifier on that mesh or input uses it. With `autoUpdate = false` on WebGL2, call `splatRenderer.update({ scene, camera })` after changing a modifier list or parameter.

## Several modifiers

Each call replaces the whole list. Repeated modifiers run once, at their first position.

```js
const wave = new SplatModifier(waveOptions);
const tint = new SplatModifier(tintOptions);

mesh.setShaderModifiers([wave, tint]); // Tint runs after the wave.
mesh.shaderModifiers; // [wave, tint]
mesh.setShaderModifiers([tint]); // Keep only the tint.
mesh.setShaderModifiers([]); // Clear this mesh's modifiers.
```

`mesh.shaderModifiers` lists its modifiers in the order they run. The array is a new one on each read, so changing it does not add or remove anything.

- **Order.** Modifiers run in array order. Each one receives the Splat as the previous one left it.
- **Sharing.** Several meshes or streaming inputs can use the same modifier and animate it independently. Setting a parameter does not compile shaders.
- **Parameter names.** A parameter set on a mesh or input applies to every modifier there with a uniform of that name. Give uniforms distinct names to control them separately.
- **Shader code is fixed.** To change a modifier's shader code, pass the new modifier in the desired position.

To detach a modifier, pass the modifiers you want to keep to each mesh or streaming input that uses it. Disposing a mesh detaches its modifiers.

## Preparing and caching

To avoid a pause when switching effects, await `prepareShaderModifiers()` before calling `setShaderModifiers()`. Use the same modifiers in the same order on each renderer that draws the effect.

`prepareShaderModifiers()` waits for the renderer and its [captures](SplatCapture.md). New captures automatically prepare the same effects before their first draw. `releaseShaderModifiers()` releases the effects on both the renderer and its captures.

```js
await splatRenderer.prepareShaderModifiers([wave, tint]);
mesh.setShaderModifiers([wave, tint]);

// When the effect ends
mesh.setShaderModifiers([]);
splatRenderer.releaseShaderModifiers([wave, tint]);
```

| Method                              | Description                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| `prepareShaderModifiers(modifiers)` | Resolves when the effects are ready and rejects on shader errors. Skip it to prepare on first use |
| `getCachedShaderModifiers()`        | List the modifier combinations available for reuse on this renderer                               |
| `releaseShaderModifiers(modifiers)` | Release a saved combination. Effects already in use keep working                                  |

## Splat fields

| Field          | Type    | Description                                                                                                                                                                          |
| -------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `center`       | `vec3`  | Position along the world axes, measured from `renderOrigin`                                                                                                                          |
| `scale`        | `vec3`  | Size along each of the Splat's own axes, in world units. An axis of 0 or less is flat                                                                                                |
| `rotation`     | `vec4`  | World-space quaternion, in XYZW order. It may have any nonzero length                                                                                                                |
| `color`        | `vec4`  | RGB and opacity. Opacity is kept within 0–1                                                                                                                                          |
| `shapeAmount`  | `float` | Kernel shape, independent of `color.a`. Use 0 for a standard Gaussian or increase it toward 1 for a wider, flatter center. The final value is clamped to 0–1                         |
| `renderOrigin` | `vec3`  | Read-only. World position that `center` is measured from. In GIS/ECEF scenes prefer `worldPosition` uniforms to adding it yourself, which loses precision                            |
| `storageIndex` | `uint`  | Read-only. Matches `storageIndex` on the `forEachSplat()` callback object. Use it to look up per-Splat data prepared on the CPU. Streamed meshes can reuse indices as detail changes |
| `seed`         | `uint`  | Read-only. A number that differs between Splats, for per-Splat variation. It stays the same from frame to frame, but can change when a streamed scene changes detail                 |

A shader modifier receives each Splat after its view-dependent color, [SDF edits](SplatEdit.md), the mesh's `recolor` and `opacity`, and streaming fades.

The Splat's opacity at this point determines the initial `shapeAmount`. For opacity up to 1, `shapeAmount` is 0. Above 1, `color.a` is 1 and `shapeAmount = min(1, (sqrt(1 + e × ln(opacity)) - 1) / 4)`. For example, an opacity of 3.5 gives a `shapeAmount` of about 0.275. A modifier can then change `shapeAmount` to widen or narrow the kernel, or change `color.a` to fade it at its current shape.

## Limits

- **Blending.** On WebGPU and WebGL2, overlapping Splats blend according to their new positions. With automatic updates on WebGL2, the blending order can lag a few frames behind the animation.
- **Picking and bounds.** [GPU picking](GaussianSplatRenderer.md#gpu-picking) follows Splats as they move. Raycasting, bounding boxes, and streaming detail use the original positions.
- **Streamed scenes.** The modifiers in an input's `shaderModifiers` list apply to its current and future chunks.
- **Performance.** Remove modifiers when their effects end.

[Captures](SplatCapture.md) use the current modifiers and uniform values.
