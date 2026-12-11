import { Matrix4 } from "three";
import { Fn, If, mix, step, vec2, vec4 } from "three/tsl";

// A square net of control points, size x size of them, that a splat modifier
// reads as a smooth surface. It reaches the shader as 4x4 blocks in matrix
// uniforms: values[i + size * j] is the point i along X and j along Z.

const offsets = vec4(0, 1, 2, 3);

// Cubic B-spline weights of four control points at the distances t, with
// their first and second derivatives.
function weights(t) {
  const a = t.abs();
  const near = step(a, vec4(1));
  const far = a.oneMinus().add(1).max(0);
  return {
    value: mix(
      far.mul(far).mul(far).div(6),
      a
        .mul(a)
        .mul(a.mul(0.5).sub(1))
        .add(2 / 3),
      near,
    ),
    slope: mix(far.mul(far).mul(-0.5), a.mul(a.mul(1.5).sub(2)), near).mul(
      t.sign(),
    ),
    curve: mix(far, a.mul(3).sub(2), near),
  };
}

// Inlining every block exceeds WebKit’s 8 KiB limit on private shader variables.
const sampleBlock = Fn(([points, dx, dz, spacing]) => {
  const bx = weights(dx);
  const bz = weights(dz);
  const row = points.mul(bz.value).toVar();
  return vec4(
    bx.value.dot(row),
    bx.slope.dot(row).div(spacing.x),
    bx.value.dot(points.mul(bz.slope)).div(spacing.y),
    bx.curve
      .dot(row)
      .div(spacing.x.mul(spacing.x))
      .add(bx.value.dot(points.mul(bz.curve)).div(spacing.y.mul(spacing.y))),
  );
}).setLayout({
  name: "waterSampleBlock",
  type: "vec4",
  inputs: [
    { name: "points", type: "mat4" },
    { name: "dx", type: "vec4" },
    { name: "dz", type: "vec4" },
    { name: "spacing", type: "vec2" },
  ],
});

// The blocks of a net, for uniforms named prefix0, prefix1, ...
export function netUniforms(prefix, { size }) {
  const blocks = size / 4;
  return Array.from({ length: blocks * blocks }, (_, k) => ({
    name: prefix + k,
    matrix: new Matrix4(),
    first: 4 * (k % blocks) + size * 4 * Math.floor(k / blocks),
  }));
}

// Send the values of a net to a mesh whose modifier reads it.
export function sendNet(mesh, blocks, { values, size }) {
  for (const { name, matrix, first } of blocks) {
    const { elements } = matrix;
    for (let column = 0; column < 4; column++)
      for (let row = 0; row < 4; row++)
        elements[column * 4 + row] = values[first + row + size * column];
    mesh.setParameter(name, matrix);
  }
}

// Read a net in a modifier. Its surface starts at [x, z], where the second
// control point lies, and the points are stepX and stepZ apart: the surface
// has size - 3 steps each way. Returns a function of a position that gives
// the value there, its slope along X and Z, and the sum of its second
// derivatives.
export function reader(uniforms, prefix, { size, x, z, stepX, stepZ }) {
  const blocks = size / 4;
  return Fn(([xz]) => {
    const t = xz
      .sub(vec2(x, z))
      .div(vec2(stepX, stepZ))
      .add(1)
      .clamp(1, size - 2)
      .toVar();
    const sum = vec4(0).toVar();
    // Only the blocks within two control points of the position count.
    for (let q = 0; q < blocks; q++)
      If(
        t.y
          .sub(4 * q + 1.5)
          .abs()
          .lessThan(3.5),
        () => {
          for (let p = 0; p < blocks; p++)
            If(
              t.x
                .sub(4 * p + 1.5)
                .abs()
                .lessThan(3.5),
              () => {
                sum.addAssign(
                  sampleBlock(
                    uniforms[prefix + (p + q * blocks)],
                    vec4(t.x.sub(4 * p)).sub(offsets),
                    vec4(t.y.sub(4 * q)).sub(offsets),
                    vec2(stepX, stepZ),
                  ),
                );
              },
            );
        },
      );
    return sum;
  });
}
