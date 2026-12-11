import { buffer, Fn, int, mat4, mix, step, vec2, vec3, vec4 } from "three/tsl";

const offsets = vec4(0, 1, 2, 3);

// Cubic B-spline weights for four consecutive control points.
const weights = Fn(([t]) => {
  const a = t.abs();
  const far = a.oneMinus().add(1).max(0);
  return mix(
    far.mul(far).mul(far).div(6),
    a
      .mul(a)
      .mul(a.mul(0.5).sub(1))
      .add(2 / 3),
    step(a, vec4(1)),
  );
}).setLayout({
  name: "netWeights",
  type: "vec4",
  inputs: [{ name: "t", type: "vec4" }],
});

function slopes(t) {
  const a = t.abs();
  const far = a.oneMinus().add(1).max(0);
  return mix(
    far.mul(far).mul(-0.5),
    a.mul(a.mul(1.5).sub(2)),
    step(a, vec4(1)),
  ).mul(t.sign());
}

// Keep the fluid's row order. Each vec4 holds four neighbours along X.
export function createNetTable(nets) {
  const starts = new Map();
  let length = 0;
  for (const net of nets) {
    starts.set(net, length / 4);
    length += net.values.length;
  }
  const data = new Float32Array(length);
  const rows = buffer(data, "vec4", length / 4);

  // Nets on the same grid share indices and weights at this position.
  function at(grid, xz) {
    const { size, x, z, stepX, stepZ } = grid;
    const stride = size / 4;
    const t = xz
      .sub(vec2(x, z))
      .div(vec2(stepX, stepZ))
      .add(1)
      .clamp(1, size - 2)
      .toVar();

    // Four rows, two adjacent vec4s per row. Keep the whole window in bounds
    // even at the last control point, where the outer weights are zero.
    const col = t.x
      .sub(1)
      .div(4)
      .floor()
      .min(stride - 2)
      .toVar();
    const row = t.y
      .floor()
      .sub(1)
      .min(size - 4)
      .toVar();
    const first = int(row.mul(stride).add(col)).toVar();
    const dx = vec4(t.x.sub(col.mul(4)))
      .sub(offsets)
      .toVar();
    const dz = vec4(t.y.sub(row)).sub(offsets).toVar();
    const left = weights(dx).toVar();
    const right = weights(dx.sub(4)).toVar();
    const across = weights(dz).toVar();

    function sample(net, surface) {
      const base = first.add(starts.get(net));
      const block = (side) =>
        mat4(
          ...[0, 1, 2, 3].map((i) => rows.element(base.add(i * stride + side))),
        );
      const a = block(0);
      const b = block(1);
      const p = a.mul(across).toVar();
      const q = b.mul(across).toVar();
      const height = left.dot(p).add(right.dot(q));
      if (!surface) return height;

      const slope = slopes(dz).toVar();
      return vec3(
        height,
        slopes(dx)
          .dot(p)
          .add(slopes(dx.sub(4)).dot(q))
          .div(stepX),
        left
          .dot(a.mul(slope))
          .add(right.dot(b.mul(slope)))
          .div(stepZ),
      );
    }

    return {
      height: (net = grid) => sample(net, false),
      surface: () => sample(grid, true),
    };
  }

  return {
    at,
    update() {
      for (const [net, start] of starts) data.set(net.values, start * 4);
    },
  };
}
