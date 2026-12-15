# SplatEditBlindField

[Back to documentation](../README.md#documentation)

Select Gaussians by an exact SOG v3 Blind field value or an inclusive range. Call `edit.add(selection)` to attach it to a [SplatEditBlind](SplatEditBlind.md "edit.add(selection)") group and apply color or opacity. A mesh without that field is unaffected, even when inverted.

```js
import { SplatEditBlind, SplatEditBlindField } from "gaussian-splat-lite";

const selection = new SplatEditBlindField({
  field: "segment",
  value: 3,
  opacity: 0,
});
const edit = new SplatEditBlind();
edit.add(selection);
mesh.add(edit);
```

This hides Gaussians labeled `3`. For a range, use `{ field: "confidence", min: 0.5, max: 1, opacity: 0 }` instead.

## Options

Pass these options to `new SplatEditBlindField(options)` or change the corresponding properties on the selection.

| Option    | Type                                                    | Default    | Description                                                     |
| --------- | ------------------------------------------------------- | ---------- | --------------------------------------------------------------- |
| `field`   | `string`                                                | Required   | Nonempty field name from SOG metadata                           |
| `min`     | `number`                                                | Unbounded  | Inclusive lower bound. `-Infinity` also means unbounded         |
| `max`     | `number`                                                | Unbounded  | Inclusive upper bound. `Infinity` also means unbounded          |
| `value`   | `number`                                                | Unassigned | Exact finite match. Omit `min` and `max`                        |
| `invert`  | `boolean`                                               | `false`    | Invert this selection                                           |
| `color`   | `THREE.Color \| { r?: number; g?: number; b?: number }` | Unassigned | Assign any of `r`, `g` and `b`. Omitted channels stay unchanged |
| `opacity` | `number`                                                | Unassigned | Alpha used by the edit's [blend mode](SplatEdit.md#blend-modes) |

Omit `min` or `max` for a one-sided range, or both to select every value of the field. Use `value` for category labels and a range for floating-point fields.

A `min` above `max` selects nothing. The constructor rejects an empty field name, invalid bounds or a `value` combined with bounds. If later changes make the options invalid, the selection has no effect until they are valid again.

Only assigned color and opacity channels change. The parent edit controls [blending](SplatEdit.md#blend-modes) and [soft edges and inversion](SplatEditBlind.md#edges-and-inversion).

[GPU picking](GaussianSplatRenderer.md#gpu-picking) skips Splats hidden by an edit. [Raycasting](SplatMesh.md#raycasting) and `getSplat()` still include them with their original values.

## Supported fields

SOG v3 files, bundled or split, load their Blind fields automatically, following the [SOG v3 proposal](https://github.com/playcanvas/splat-transform/issues/362). Supported types are `u8`, `u16`, `u24`, `u32`, `f16`, `f32`, `unorm8`, and `unorm16`. Normalized fields are selected in their declared `range`, or `[0, 1]` when omitted. NaN and infinite values are never selected. A field group with invalid metadata, such as an unsupported type, is skipped with a console warning. The model still loads.

Blind data adds memory and loading cost. If you do not need it, set `blindData: false` on [SplatMesh](SplatMesh.md#options), [Splats](Splats.md#options), [SplatLoader](SplatLoader.md), [SogStreamScheduler](SogStreamScheduler.md#options), or [Lcc2StreamScheduler](Lcc2StreamScheduler.md#options) to skip it. Blind selections then have no effect. If you load streaming chunks with your own `loadChunk` callback, skip Blind data in that loader too.

After loading, `mesh.splats.blindFields` lists the field definitions grouped as in SOG metadata. Treat these definitions as read-only.
