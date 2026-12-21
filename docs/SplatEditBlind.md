# SplatEditBlind

[Back to documentation](../README.md#documentation)

Attach a `SplatEditBlind` to a [SplatMesh](SplatMesh.md "mesh.add(edit)") with `mesh.add(edit)` to recolor, fade or hide Gaussians by SOG v3 Blind data. Add a [SplatEditBlindField](SplatEditBlindField.md) for each value or range to select.

```js
import {
  SplatEditBlind,
  SplatEditBlindField,
  SplatEditRgbaBlendMode,
} from "gaussian-splat-lite";

const edit = new SplatEditBlind({
  rgbaBlendMode: SplatEditRgbaBlendMode.SET_RGBA,
  invert: false,
  softEdge: 0.1,
});

const selection = new SplatEditBlindField({
  field: "confidence",
  min: 0.5,
  max: 1,
  color: { r: 1, g: 0.2, b: 0.2 },
  opacity: 0.4,
});

edit.add(selection);
mesh.add(edit);

// Changes take effect on the next render update.
selection.min = 0.7;
selection.invert = true;

// Remove the effect.
mesh.remove(edit);
```

Attach the edit to a mesh to affect that mesh, or use `scene.add(edit)` for all editable meshes, including current and future SOG/LCC2 streaming chunks. To affect one streaming input, pass the edit in [that input's `edits`](SplatEdit.md#streaming-inputs). A mesh without the named field is unaffected, even when inverted. See [supported fields](SplatEditBlindField.md#supported-fields) for field types and how to skip loading Blind data. `editable: false` disables edits.

## SplatEditBlind options

| Option          | Type                     | Default         | Description                                                           |
| --------------- | ------------------------ | --------------- | --------------------------------------------------------------------- |
| `name`          | `string`                 | Generated       | Object name                                                           |
| `rgbaBlendMode` | `SplatEditRgbaBlendMode` | `MULTIPLY_RGBA` | [Blend mode](SplatEdit.md#blend-modes) for color and opacity          |
| `softEdge`      | `number`                 | `0`             | Soften range boundaries in field-value units. `0` gives a hard edge   |
| `invert`        | `boolean`                | `false`         | Reverse the combined selection                                        |
| `fields`        | `SplatEditBlindField[]`  | `null`          | List of [selections](SplatEditBlindField.md) overriding child objects |

## Managing selections

Use child objects or an explicit list. Set `edit.fields = null` to use the children again. Edit groups cannot be nested. Spatial shapes belong in a separate [SplatEdit](SplatEdit.md) group. Blind groups have no `sdfSmooth` option.

| Member                                 | Description                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| `add(selection)` / `remove(selection)` | Attach or detach a `SplatEditBlindField` child                                        |
| `addField(selection)`                  | Start or extend the explicit list, skipping duplicates                                |
| `removeField(selection)`               | Remove a selection from the explicit list. An empty list still overrides the children |
| `ordering`                             | Number shared with SDF edits. Lower values apply first, in creation order by default  |

## Edges and inversion

- `softEdge` softens the range boundaries; `0` gives a hard edge. Its width uses the field's value units.
- A group selects Gaussians matching any of its field selections. Overlapping selections within the group blend their color and opacity. Separate groups apply in order.
- `selection.invert` reverses that selection. `edit.invert` reverses the combined selection.
- Object position, rotation, and scale do not affect Blind values or their ranges.
