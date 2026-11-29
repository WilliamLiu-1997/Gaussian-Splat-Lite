# Splat shader modifiers

[Back to documentation](../README.md#documentation)

Move, resize, rotate, or recolor individual Splats as they are drawn. Use `mesh.setWorkBufferModifier(options)` for one model or `splatRenderer.setRenderModifier(options)` for every model it draws. If you use both, the mesh modifier runs first. Pass `null` to either method to remove its modifier.

## Animate a wave

This wave moves Splats up and down around a fixed point. Pass the point as a `worldPosition` uniform so `center - anchor` stays precise at GIS/ECEF coordinates.

```js
const body = `center.y += 0.05 * sin(length((center - anchor).xz) * 2.0 - time * 3.0);`;
const wave = splatRenderer.setRenderModifier({
  glsl: body,
  wgsl: body,
  uniforms: {
    anchor: { type: "worldPosition", value: new THREE.Vector3(6400000.125, 0, 0) },
    time: { type: "float", value: 0 },
  },
});

renderer.setAnimationLoop((time) => {
  wave.setUniform("time", time * 0.001);
  renderer.render(scene, camera);
});
```

Use `setUniform(name, value)` to update a value, including a vector you changed in place. Supported types are `float`, `int`, `uint`, `bool`, `vec2`–`vec4`, `mat3`, `mat4`, and `worldPosition`.

`setUniform()` requests a redraw. If your TSL callback reads an external uniform or texture, call `modifier.invalidate()` after changing it.

## Shader options

| Renderer | Shader |
| --- | --- |
| `WebGLRenderer` | `glsl` function body |
| `WebGPURenderer` on WebGPU | `tsl` callback or `wgsl` function body |
| `WebGPURenderer` on WebGL2 | `tsl` callback or `glsl` function body |

`WebGPURenderer` uses the `tsl` callback when supplied.

```js
const tsl = ({ center }, { anchor, time }) => {
  const phase = center.sub(anchor).xz.length().mul(2).sub(time.mul(3));
  center.y.addAssign(phase.sin().mul(0.05));
};
```

## Splat fields

| Field | Description |
| --- | --- |
| `center` | Position along world axes, relative to `renderOrigin`. Assign a `worldPosition` uniform to place the Splat at that point |
| `scale` | Size along each Splat axis, in world units |
| `rotation` | World-space quaternion in XYZW order. Use a nonzero quaternion |
| `color` | RGB and draw opacity (0–1). The mesh modifier runs after SH, SDF edits, mesh recolor, opacity, and LOD fading. The renderer modifier receives its result |
| `renderOrigin` | Read-only world position used as the origin for `center` |
| `seed` | Read-only unsigned integer for per-Splat variation. Stable across sorting, but may change with LOD |

Mesh modifiers always receive the per-Splat `seed`. In renderer modifiers, `seed` is 0 for every Splat by default. Set `useSeed: true` to use each Splat’s seed.

## Moving Splats

Native WebGPU sorts by the modified centers. WebGL2 sorts by the original centers. Its default depth sort skips Splats whose original centers are behind the camera, even if a modifier moves them into view.

Raycasting, bounding boxes, and streaming selection use the original geometry.
