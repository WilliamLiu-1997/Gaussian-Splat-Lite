import { BufferGeometry, Float32BufferAttribute } from "three";
import { mouth, spacing } from "./launch-sites.js";

// One indexed model per silhouette. Bake the face shading and contact
// shadows here, then tint each instance with light from the live show.
export function rackGeometry(type, distant = false) {
  const position = [],
    color = [],
    index = [];
  function vertex(x, y, z, light, warm = 0) {
    position.push(x, y, z);
    color.push(
      light * (0.92 + warm * 0.46),
      light * (0.97 - warm * 0.12),
      light * (1.04 - warm * 0.55),
    );
    return position.length / 3 - 1;
  }
  function strip(a, b, c, d) {
    index.push(a, b, c, a, c, d);
  }
  // Short steel members, including the raked braces at the ends.
  function bar(x, y, z, w, h, d, level, lean = 0, warm = 0) {
    const i = position.length / 3;
    for (const side of [-1, 1])
      for (const [u, v, shade] of [
        [-1, 0, 0.38],
        [1, 0, 0.26],
        [1, 1, 0.69],
        [-1, 1, 1],
      ])
        vertex(
          x + (u * w) / 2 + lean * v,
          y + h * v,
          z + (side * d) / 2,
          level * shade,
          warm,
        );
    strip(i + 4, i + 5, i + 6, i + 7);
    strip(i + 3, i + 2, i + 1, i);
    for (let k = 0; k < 4; k++) {
      const a = i + k,
        b = i + ((k + 1) % 4);
      strip(a, b, b + 4, a + 4);
    }
  }
  function tube(r, height, n) {
    const wall = 0.19,
      neck = 1.24;
    // Rolled lip, recessed black opening and a narrow specular stripe.
    // A single continuous skin keeps interiors dark in a top-down orbit.
    const lathe = [
      [0.11, 1, 0.046],
      [0.66, 1, wall],
      [0.7, 1.045, 0.52],
      [0.74, 1.045, 0.16],
      [0.75, 1, 0.09],
      [0.946, 1, 0.32],
      [0.954, 1.065, 0.56],
      [1, 1.065, neck],
      [1, 0.82, 0.64],
      [0.93, 0.82, 0.034],
      [0.67, 0.82, 0.004],
    ];
    const first = position.length / 3;
    for (const [y, scale, level] of lathe) {
      for (let j = 0; j < n; j++) {
        const angle = (2 * Math.PI * j) / n;
        const cx = Math.cos(angle),
          sz = Math.sin(angle);
        const highlight =
          0.4 + 0.16 * sz + 1.05 * Math.abs(Math.cos(angle + 0.68)) ** 22;
        vertex(r * scale * cx, y * height, r * scale * sz, level * highlight);
      }
    }
    for (let row = 1; row < lathe.length; row++)
      for (let j = 0; j < n; j++) {
        const a = first + (row - 1) * n + j,
          b = first + (row - 1) * n + ((j + 1) % n);
        strip(a, a + n, b + n, b);
      }
    const last = first + (lathe.length - 1) * n;
    for (let j = 1; j < n - 1; j++) index.push(last, last + j + 1, last + j);
  }
  if (type === "barrel") {
    if (distant) {
      // One narrow silhouette and lip for subpixel tubes at the audience.
      bar(0, 0.16, 0, 0.34, mouth - 0.24, 0.34, 0.21);
      bar(0, mouth - 0.08, 0, 0.38, 0.08, 0.38, 0.82);
    } else tube(0.178, mouth, 20);
  } else if (distant) {
    bar(0, 0, 0, spacing * 11 + 0.54, 0.16, 1.84, 0.18);
    bar(0, 0.16, 0, spacing * 11, 0.33, 0.75, 0.34, 0, 0.76);
    bar(0, 0.7, 0, spacing * 11, 0.18, 0.68, 0.43, 0, 0.52);
  } else {
    const w = spacing * 11;
    // The mouths fan out from a common cradle. Cross-rails, feet and
    // raised end plates remain visible edge-on and from behind.
    bar(0, 0, 0, w + 0.54, 0.16, 1.84, 0.18);
    for (const side of [-1, 1]) {
      bar(0, 0.16, side * 0.3, w - 0.16, 0.33, 0.15, 0.36, 0, 0.76);
      bar(0, 0.7, side * 0.27, w - 0.17, 0.16, 0.13, 0.42, 0, 0.52);
      bar(0, 0.85, side * 0.27, w - 0.14, 0.036, 0.14, 0.72);
      bar(0, 0.52, side * 0.32, 1.04, 0.32, 0.07, 0.24);
      bar(0, 0.655, side * 0.358, 0.65, 0.058, 0.015, 0.46, 0, 0.85);
      bar(0, 0.156, side * 0.83, w + 0.46, 0.018, 0.07, 0.49);
      for (const j of [-2, 0, 2])
        bar(j, 0.027, side * 0.919, 0.4, 0.08, 0.018, 0.58, 0, 0.96);
      for (const i of [-1.9, -0.75, 0.75, 1.9]) {
        bar(i, 0.11, side * 0.41, 0.112, 0.86, 0.1, 0.47);
        bar(i, 0.74, side * 0.474, 0.058, 0.057, 0.03, 0.89, 0, 0.74);
      }
      for (const dir of [-1, 1]) {
        bar(dir * 2.31, 0.15, side * 0.37, 0.135, 0.95, 0.13, 0.46, dir * 0.54);
        bar(
          dir * 2.99,
          0.16,
          side * 0.43,
          0.099,
          0.64,
          0.09,
          0.51,
          -dir * 0.46,
        );
        bar(dir * 2.72, 0.12, side * 0.34, 0.68, 0.14, 0.88, 0.25);
      }
    }
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute("position", new Float32BufferAttribute(position, 3));
  mesh.setAttribute("color", new Float32BufferAttribute(color, 3));
  mesh.setIndex(index);
  return mesh;
}
