# SplatEditSdf

[Back to documentation](../README.md#documentation)

A `SplatEditSdf` uses a signed distance field (SDF) to select a region and assign color or opacity. Call `edit.add(sdf)` to attach it to a [SplatEdit](SplatEdit.md "edit.add(sdf)") group, which controls blending, smoothing and soft edges.

```js
import { SplatEdit, SplatEditSdf, SplatEditSdfType } from "gaussian-splat-lite";

const box = new SplatEditSdf({
  type: SplatEditSdfType.BOX,
  radius: 0.1,
  opacity: 0,
});
box.scale.set(2, 1, 1);
box.position.set(0, 1, 0);

const edit = new SplatEdit();
edit.add(box);
mesh.add(edit);
```

This hides Splats inside a rounded box measuring 4 × 2 × 2 in the edit's local coordinates. Set `box.invert = true` to hide the outside instead.

## Options

Pass these options to `new SplatEditSdf(options)` or change the corresponding properties on the shape.

| Option    | Type                                                    | Default    | Description                                                     |
| --------- | ------------------------------------------------------- | ---------- | --------------------------------------------------------------- |
| `type`    | `SplatEditSdfType`                                      | `SPHERE`   | Choose a [shape](#sdf-shapes) in local coordinates              |
| `color`   | `THREE.Color \| { r?: number; g?: number; b?: number }` | Unassigned | Assign any of `r`, `g` and `b`. Omitted channels stay unchanged |
| `opacity` | `number`                                                | Unassigned | Alpha used by the edit's [blend mode](SplatEdit.md#blend-modes) |
| `radius`  | `number`                                                | `0`        | Radius, corner rounding or cone angle, depending on `type`      |
| `invert`  | `boolean`                                               | `false`    | Affect the outside of this shape instead of the inside          |

## SDF shapes

| SplatEditSdfType | Region before inversion                                                           |
| ---------------- | --------------------------------------------------------------------------------- |
| `ALL`            | All Splats. Ignores `radius`                                                      |
| `PLANE`          | The half-space where local `z < 0`. Ignores `radius`                              |
| `SPHERE`         | Sphere centered at the origin with the given `radius`                             |
| `BOX`            | `scale` gives the half-sizes. `radius` rounds the corners                         |
| `ELLIPSOID`      | `scale` gives the three semi-axes. Ignores `radius`                               |
| `CYLINDER`       | Cylinder along Y with the given `radius`, from `y = -1` to `y = 1` before scaling |
| `CAPSULE`        | Segment along Y of length `scale.y` with hemispherical caps of the given `radius` |
| `INFINITE_CONE`  | Cone opening toward negative Z. The half-angle is `radius × 45°`                  |

## Placing and sizing shapes

Set these Three.js properties on the shape after construction. Parent transforms also apply.

| Property                  | Type                               | Default     | Description                                                                                                 |
| ------------------------- | ---------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------- |
| `position`                | `THREE.Vector3`                    | `(0, 0, 0)` | Place the origin relative to the parent                                                                     |
| `rotation` / `quaternion` | `THREE.Euler` / `THREE.Quaternion` | Identity    | Orient the shape's local axes                                                                               |
| `scale`                   | `THREE.Vector3`                    | `(1, 1, 1)` | Set dimensions for `BOX`, `ELLIPSOID` and `CAPSULE` without scaling `radius`. Other shapes scale as a whole |

A shape scaled to zero on any axis has no effect, even when inverted. With uneven scaling, soft edges are approximate.
