# SplatEdit

[Back to documentation](../README.md#documentation)

Attach a `SplatEdit` to a [SplatMesh](SplatMesh.md "mesh.add(edit)") with `mesh.add(edit)` to recolor, fade or hide Splats inside one or more [SplatEditSdf](SplatEditSdf.md) shapes. The edit leaves the model data intact, so you can change or remove it at any time.

The group controls blending and edges. Each [shape](SplatEditSdf.md#sdf-shapes) has its own [transform](SplatEditSdf.md#placing-and-sizing-shapes), color and opacity.

```js
import * as THREE from "three";
import {
  SplatEdit,
  SplatEditRgbaBlendMode,
  SplatEditSdf,
  SplatEditSdfType,
} from "gaussian-splat-lite";

const edit = new SplatEdit({
  rgbaBlendMode: SplatEditRgbaBlendMode.MULTIPLY_RGBA,
  softEdge: 0.1,
});

const sphere = new SplatEditSdf({
  type: SplatEditSdfType.SPHERE,
  color: new THREE.Color(1, 0.5, 0.5),
  opacity: 0.4,
  radius: 1,
});

edit.add(sphere);
mesh.add(edit);
```

To affect every editable mesh, attach it to the scene instead:

```js
scene.add(edit);
```

A mesh created with `editable: false` ignores edits. Edits also work on [streamed scenes](RadStreamScheduler.md).

`SplatEdit` accepts only `SplatEditSdf` shapes. To edit by SOG v3 field values or ranges, use a separate [SplatEditBlind](SplatEditBlind.md) group with [SplatEditBlindField](SplatEditBlindField.md) selections.

## Streaming inputs

Pass `shaderModifiers` and `edits` to a streaming input. Every mesh loaded for that input receives the same modifiers and edit groups as its detail changes. To replace either list later without reloading, call `setShaderModifiers(modifiers)` or `setEdits(edits)` on the input's [StreamSource](StreamSource.md). Pass `[]` to clear a list. `getShaderModifiers()` and `getEdits()` return copies. A repeated item is used once.

```js
const id = streaming.addSource({
  url: "/scene/lod-meta.json",
  shaderModifiers: [modifier],
  edits: [edit, blindEdit],
});

streaming.getSource(id).setShaderModifiers([]);
```

Keep an input's edits out of the scene. An edit anywhere in the scene outside a `SplatMesh`, including under `streaming.group`, applies to every editable mesh. Shapes are placed in world coordinates and do not follow the input's `transform`; move them yourself when you move the input.

## SplatEdit options

| Option          | Type                     | Default         | Description                                                            |
| --------------- | ------------------------ | --------------- | ---------------------------------------------------------------------- |
| `name`          | `string`                 | Generated       | Object name                                                            |
| `rgbaBlendMode` | `SplatEditRgbaBlendMode` | `MULTIPLY_RGBA` | How to apply shape colors and opacity. See [blend modes](#blend-modes) |
| `softEdge`      | `number`                 | `0`             | Soften the edge of the edited region. `0` gives a hard edge            |
| `sdfSmooth`     | `number`                 | `0`             | Smooth transitions between two or more shapes. `0` disables smoothing  |
| `invert`        | `boolean`                | `false`         | Affect the outside of the shapes instead of the inside                 |
| `sdfs`          | `SplatEditSdf[]`         | `null`          | List of [shapes](SplatEditSdf.md) overriding child objects             |

## Managing shapes

Use child objects or an explicit list. Set `edit.sdfs = null` to use the children again. Edit groups cannot be nested.

| Member                     | Description                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `add(sdf)` / `remove(sdf)` | Attach or detach a `SplatEditSdf` child. Child shapes follow the edit's transform          |
| `addSdf(sdf)`              | Start or extend the explicit list, skipping duplicates. The shape keeps its current parent |
| `removeSdf(sdf)`           | Remove a shape from the explicit list. An empty list still overrides the children          |
| `ordering`                 | Number shared with Blind edits. Lower values apply first, in creation order by default     |

## Blend modes

| Mode            | Description                                                   |
| --------------- | ------------------------------------------------------------- |
| `MULTIPLY_RGBA` | Multiply the model's color and opacity by the shape's values  |
| `SET_RGBA`      | Replace the model's color and opacity with the shape's values |
| `ADD_RGBA`      | Add the shape's values to the model's color and opacity       |

Only assigned channels change. A `THREE.Color` sets red, green and blue. `opacity` sets alpha. For example, `color: { r: 1, g: 0.5 }` with `SET_RGBA` replaces only red and green. Set a channel to `undefined` to stop assigning it.
