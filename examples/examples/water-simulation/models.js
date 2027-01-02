import { Matrix4, Quaternion, Vector3 } from "three";
import {
  floorY,
  inside,
  outline,
  perimeter,
  thick,
  wallHeight,
} from "./footprint.js";

// The duck as splats: ellipsoids, each covered with flat splats.
export function duckSplats() {
  const centers = [];
  const scales = [];
  const colors = [];
  const quaternions = [];
  const normal = new Vector3();
  const face = new Vector3(0, 0, 1);
  const rotation = new Quaternion();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  function ellipsoid(center, radii, color, count, tilt = 0) {
    const [rx, ry, rz] = radii;
    const size = (2.6 * Math.max(...radii)) / Math.sqrt(count);
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const ring = Math.sqrt(1 - y * y);
      const x = ring * Math.cos(i * goldenAngle);
      const z = ring * Math.sin(i * goldenAngle);
      centers.push(
        center[0] + c * rx * x - s * ry * y,
        center[1] + s * rx * x + c * ry * y,
        center[2] + rz * z,
      );
      normal
        .set((c * x) / rx - (s * y) / ry, (s * x) / rx + (c * y) / ry, z / rz)
        .normalize();
      rotation
        .setFromUnitVectors(face, normal)
        .toArray(quaternions, quaternions.length);
      scales.push(size, size, size * 0.28);
      const light = 0.78 + 0.22 * (0.8 * normal.y - 0.6 * normal.x);
      colors.push(color[0] * light, color[1] * light, color[2] * light);
    }
  }

  const yellow = [1, 0.84, 0.15];
  ellipsoid([-0.02, 0.09, 0], [0.36, 0.22, 0.24], yellow, 1200);
  ellipsoid([-0.29, 0.18, 0], [0.18, 0.09, 0.13], yellow, 320, -0.48);
  ellipsoid([0.19, 0.33, 0], [0.2, 0.2, 0.19], yellow, 850);
  ellipsoid([0.375, 0.3, 0], [0.14, 0.047, 0.115], [1, 0.43, 0.08], 330);
  for (const side of [-1, 1]) {
    ellipsoid(
      [-0.07, 0.13, side * 0.2],
      [0.19, 0.094, 0.062],
      [1, 0.75, 0.11],
      360,
      -0.15,
    );
    ellipsoid(
      [0.277, 0.38, side * 0.16],
      [0.029, 0.032, 0.022],
      [0.12, 0.085, 0.06],
      90,
    );
    ellipsoid(
      [0.284, 0.391, side * 0.179],
      [0.008, 0.008, 0.004],
      [1, 1, 0.94],
      30,
    );
  }

  return {
    centers: new Float32Array(centers),
    scales: new Float32Array(scales),
    colors: new Float32Array(colors),
    quaternions: new Float32Array(quaternions),
  };
}

// How far apart the splats of the walls and of the base lie, and those along
// a rim. A splat is as wide as half the way to the next, a rim's as wide as
// 0.6 of it: so many lie over one another at any place.
const wallStep = 0.018;
const baseStep = 0.024;
const rimStep = 0.008;
const paneLayers = (2 * Math.PI * 0.5 ** 2) / Math.sqrt(0.75);
const rimLayers = 2.2;
// A rim is a band with an edge: its splats have a flat middle, and reach
// 1.78 times their width.
const rimReach = 1.78;

// The glass of the tank as two sets of splats: the walls with their upper
// rim, which stand around the water, and the base with the lower rim, which
// lie under it. Every splat is a flat piece of a pane or of a rim, and
// mirrors the room as the water does.
export function glassSplats() {
  const sets = [0, 1].map(() => ({
    centers: [],
    scales: [],
    quaternions: [],
    colors: [],
  }));
  const axes = new Matrix4();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const along = new Vector3();
  const out = new Vector3();
  const side = new Vector3();
  // A flat splat at a place, its long axis along one direction and its thin
  // one along another. A pane hides at least `least` of what is behind it,
  // and `more` on top of that at a low angle; `faces` of them lie behind one
  // another. A rim is green glass seen edge on.
  function add(set, x, y, z, long, wide, lengthwise, thin, kind) {
    side.crossVectors(thin, lengthwise);
    turn.setFromRotationMatrix(axes.makeBasis(lengthwise, side, thin));
    set.centers.push(x, y, z);
    set.scales.push(long, wide, Math.min(long, wide) * 0.1);
    set.quaternions.push(turn.x, turn.y, turn.z, turn.w);
    set.colors.push(
      kind.least,
      kind.more,
      (kind.rim ? -1 : 1) * (kind.faces / kind.layers),
    );
  }
  // Walk once around the tank in even steps, from a start that differs by
  // phase steps. The path is the outline of the water, shape Y towards -Z.
  let length = 0;
  let area = 0;
  perimeter.forEach((p, k) => {
    const q = perimeter[(k + 1) % perimeter.length];
    length += p.distanceTo(q);
    area += p.x * q.y - q.x * p.y;
  });
  function around(step, phase, visit) {
    const count = Math.round(length / step);
    let next = ((phase % 1) * length) / count;
    let walked = 0;
    perimeter.forEach((p, k) => {
      const q = perimeter[(k + 1) % perimeter.length];
      const stretch = p.distanceTo(q);
      along.set(q.x - p.x, 0, p.y - q.y).normalize();
      // Out of the tank.
      out.set(-along.z, 0, along.x).multiplyScalar(Math.sign(area));
      for (; next < walked + stretch; next += length / count) {
        const t = (next - walked) / stretch;
        visit(p.x + (q.x - p.x) * t, -(p.y + (q.y - p.y) * t));
      }
      walked += stretch;
    });
  }

  // The walls: one pane for their two faces.
  const pane = { least: 0.046, more: 0.49, faces: 2, layers: paneLayers };
  const low = 0.005;
  const high = wallHeight - 0.003;
  const rows = Math.round((high - low) / (wallStep * Math.sqrt(0.75)));
  for (let row = 0; row < rows; row++)
    around(wallStep, row / 2, (x, z) =>
      add(
        sets[0],
        x * thick,
        low + ((row + 0.5) / rows) * (high - low),
        z * thick,
        wallStep / 2,
        wallStep / 2,
        along,
        out,
        pane,
      ),
    );
  // The rims: a band on top of the wall and one around it.
  const rim = { least: 0.64, more: 0.35, faces: 1, layers: rimLayers, rim: 1 };
  const band = 0.028;
  for (const [set, top] of [
    [sets[0], wallHeight + 0.003],
    [sets[1], 0.036],
  ])
    around(rimStep, 0, (x, z) => {
      // The wall is as wide here as its outer face stands off the inner.
      const across = (thick - 1) * (x * out.x + z * out.z) + 0.014;
      const middle = (thick + 1) / 2;
      add(
        set,
        x * middle,
        top,
        z * middle,
        rimStep * 0.6,
        across / (2 * rimReach),
        along,
        up,
        rim,
      );
      add(
        set,
        x * thick + out.x * 0.007,
        top - band / 2,
        z * thick + out.z * 0.007,
        rimStep * 0.6,
        band / (2 * rimReach),
        along,
        out,
        rim,
      );
    });
  // The base, under the water.
  const sheet = { least: 0.13, more: 0.25, faces: 1, layers: paneLayers };
  const box = outline.getPoints(40).reduce(
    (b, p) => ({
      minX: Math.min(b.minX, p.x),
      maxX: Math.max(b.maxX, p.x),
      minZ: Math.min(b.minZ, -p.y),
      maxZ: Math.max(b.maxZ, -p.y),
    }),
    { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
  );
  along.set(1, 0, 0);
  const line = baseStep * Math.sqrt(0.75);
  for (let row = 0, z = box.minZ; z < box.maxZ; row++, z += line)
    for (
      let x = box.minX + (row % 2) * 0.5 * baseStep;
      x < box.maxX;
      x += baseStep
    )
      if (inside(x, z))
        add(
          sets[1],
          x,
          floorY,
          z,
          baseStep / 2,
          baseStep / 2,
          along,
          up,
          sheet,
        );

  return sets.map((set) => ({
    centers: new Float32Array(set.centers),
    scales: new Float32Array(set.scales),
    colors: new Float32Array(set.colors),
    quaternions: new Float32Array(set.quaternions),
  }));
}
