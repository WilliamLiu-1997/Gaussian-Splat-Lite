# postDecode

[Back to documentation](../README.md#documentation)

Use `postDecode.define()` to move, scale, rotate or change the opacity of each Splat while a model loads. Pass the result as the `postDecode` option of [Splats](Splats.md "postDecode option") or `SplatMesh`. It works with PLY, SPZ, SOG and RAD files.

```ts
import { postDecode, SplatFileType, SplatMesh } from "gaussian-splat-lite";

const transform = postDecode.define(({ splat, op }) => ({
  position: op.add(splat.position, [1, 0, 0]),
  scale: op.mul(splat.scale, 1.2),
}));

const mesh = new SplatMesh({
  fileBytes,
  fileType: SplatFileType.SPZ,
  postDecode: transform,
});
await mesh.initialized;
```

This example shifts the model and increases each Splat's size by 20%.

Your callback runs once, right away, to record the calculation; it does not run for each Splat. That has two consequences:

- Build the calculation with the `op` functions. A JavaScript `if` or `+` cannot see individual Splats.
- Mistakes in the calculation throw immediately from `define()`, not later during loading.

A transform never adds, removes, or reorders Splats, and each Splat keeps its [index](Splats.md#indices) in the file.

After loading, use [SplatMesh properties](SplatMesh.md#properties), [SDF edits](SplatEdit.md), or [shader modifiers](SplatModifiers.md) to change how the model is drawn.

## Splat fields

The callback to `postDecode.define()` receives one object.

| Callback input       | Description                                                     |
| -------------------- | --------------------------------------------------------------- |
| `splat`              | Read the original Splat fields below                            |
| `op`                 | Build a calculation with the [operations](#operations)          |
| `attribute(options)` | Read [external data](#external-data) in the original file order |

| Field              | Type         | Description                                          |
| ------------------ | ------------ | ---------------------------------------------------- |
| `splat.position`   | `vec3`       | Center, xyz                                          |
| `splat.scale`      | `vec3`       | Size along each axis                                 |
| `splat.quaternion` | `quaternion` | Rotation, xyzw                                       |
| `splat.opacity`    | `float`      | Opacity as stored in the model, which can be above 1 |

These are the only Splat fields available to `postDecode`. Color, independent alpha, and SH coefficients are not exposed. Use [mesh properties](SplatMesh.md#properties) or [SDF edits](SplatEdit.md) for display color changes.

## Returning changes

Return an object with any of these fields. Unsupported fields throw from `define()`.

| Output       | Type         | Default  | Description                                         |
| ------------ | ------------ | -------- | --------------------------------------------------- |
| `when`       | `bool`       | `true`   | Apply the changes only where this condition is true |
| `position`   | `vec3`       | Original | New center in model coordinates                     |
| `scale`      | `vec3`       | Original | Size along each axis                                |
| `quaternion` | `quaternion` | Original | Rotation in XYZW order                              |
| `opacity`    | `float`      | Original | New opacity                                         |

For example, change opacity only below `y = 0`.

```ts
const transform = postDecode.define(({ splat, op }) => ({
  when: op.lt(op.component(splat.position, 1), 0), // Only Splats below y = 0.
  opacity: 0,
}));
```

Rules for the values you return:

- A negative `opacity` becomes 0. Values above 1 make the Splat solid over a wider area, up to a fixed maximum.
- Quaternions are normalized for you. An invalid or zero-length result keeps the original rotation.
- Values are stored in a compact format, so what you read back later can differ slightly from what you calculated.

## External data

Inside `define(({ splat, op, attribute }) => ...)`, use `attribute()` to bring in your own per-Splat data, such as a weight or label for each Splat:

```ts
const weights = attribute({
  data: interleavedView,
  format: "unorm16",
  count: splatCount,
  components: 3,
  byteOffset: 4,
  byteStride: 16,
});
```

| Attribute option | Type              | Default            | Description                                                                                      |
| ---------------- | ----------------- | ------------------ | ------------------------------------------------------------------------------------------------ |
| `data`           | `ArrayBufferView` | Required           | Typed array or `DataView` containing per-Splat data                                              |
| `format`         | `string`          | Required           | `f32`, `f16`, `u8`, `unorm8`, `i8`, `snorm8`, `u16`, `unorm16`, `i16`, `snorm16`, `u32` or `i32` |
| `count`          | `number`          | Required           | Number of records, a nonnegative integer                                                         |
| `components`     | `number`          | `1`                | Number of values per record, from `1` to `4`                                                     |
| `byteOffset`     | `number`          | `0`                | Byte offset from the start of the supplied view                                                  |
| `byteStride`     | `number`          | Packed record size | Bytes between records, at least the size of one record                                           |

- Order the data like the Splats in the original file, for RAD files too. If it is shorter than the model, only the Splats it covers are changed.
- The data is read when a load starts. Changing it afterwards affects only later loads.

## Operations

| Operation on `op`                                                            | Description                                                                |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `add(a, ...rest)`, `mul(a, ...rest)`                                         | Sum or product                                                             |
| `sub(a, b)`, `div(a, b)`, `pow(a, b)`                                        | Difference, quotient or power                                              |
| `min(a, b)`, `max(a, b)`, `clamp(x, low, high)`                              | Compare or limit values                                                    |
| `mix(a, b, amount)`                                                          | Interpolate from `a` to `b`                                                |
| `neg(x)`, `abs(x)`, `sqrt(x)`, `log(x)`, `exp(x)`                            | Negation, absolute value, square root, natural logarithm or exponential    |
| `floor(x)`, `ceil(x)`, `round(x)`                                            | Round down, up or to the nearest integer                                   |
| `sin(x)`, `cos(x)`, `tan(x)`, `asin(x)`, `acos(x)`, `atan(x)`, `atan2(y, x)` | Trigonometric functions in radians                                         |
| `isFinite(x)`, `eq(a, b)`, `ne(a, b)`                                        | Test finiteness, equality or inequality                                    |
| `lt(a, b)`, `lte(a, b)`, `gt(a, b)`, `gte(a, b)`                             | Compare numbers                                                            |
| `and(a, ...rest)`, `or(a, ...rest)`, `not(x)`                                | Combine or negate conditions                                               |
| `select(condition, whenTrue, whenFalse)`                                     | Choose between two values                                                  |
| `vec2(x, y)`, `vec3(x, y, z)`, `vec4(x, y, z, w)`                            | Build a vector                                                             |
| `component(value, index)`, `maxComponentIndex(value)`                        | Read a component by zero-based index or find the largest component’s index |
| `length(v)`, `normalize(v)`                                                  | Measure length or scale to unit length                                     |
| `dot(a, b)`, `cross(a, b)`                                                   | Dot product or 3D cross product                                            |
| `quaternion(x, y, z, w)`, `quatMul(a, b)`, `rotateVector(q, v)`              | Construct a quaternion, compose rotations or rotate a 3D vector            |

Things to know:

- A number can be combined with a vector: `op.mul(splat.scale, 2)`.
- Comparisons and vector products need matching types. `eq` and `ne` compare two values of the same type; `lt`, `lte`, `gt`, and `gte` compare numbers; `dot` takes two vectors of the same size; `cross` takes two `vec3` values.
- `op.or(A, op.and(B, C))` means `A || (B && C)`. Conditions stop as soon as the answer is known, so put cheap conditions that rule out many Splats first.
- Values from different `define()` calls cannot be combined.
- Calculations use 32-bit floats.
- Very large calculations throw: the limit is 4096 operations.
