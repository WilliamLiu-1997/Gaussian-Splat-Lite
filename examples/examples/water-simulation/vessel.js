import {
  ProceduralSplats,
  SplatMesh,
  SplatModifier,
} from "gaussian-splat-lite";
import {
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  Path,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { mix, select, vec3 } from "three/tsl";
import { display } from "./display.js";
import { floorY, inside, outline, perimeter, wallHeight } from "./footprint.js";

// The walls are this much wider than the water they hold.
const thick = 1.0125;
const outer = perimeter.map((p) => p.clone().multiplyScalar(thick));

// The tank for pick rays. It is not drawn: the splats of createGlass are.
export function createVessel() {
  const vessel = new Group();
  const ring = new Shape(outer);
  ring.holes.push(new Path(perimeter));
  const walls = new Mesh(
    new ExtrudeGeometry(ring, { depth: wallHeight, bevelEnabled: false }),
  );
  walls.rotation.x = -Math.PI / 2;
  const base = new Mesh(new ShapeGeometry(outline, 40));
  base.rotation.x = -Math.PI / 2;
  base.position.y = floorY;
  vessel.add(walls, base);
  for (const part of vessel.children) part.visible = false;
  return vessel;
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
const rimShape = 0.25;
const rimReach = 1.78;

// The glass of the tank as two sets of splats: the walls with their upper
// rim, which stand around the water, and the base with the lower rim, which
// lie under it. Every splat is a flat piece of a pane or of a rim, and
// mirrors the room as the water does.
export function createGlass(backdrop) {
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

  const modifier = new SplatModifier({
    uniforms: { eye: { type: "worldPosition", value: new Vector3() } },
    tsl({ center, rotation, scale, color, shapeAmount, renderOrigin }, u) {
      const axis = rotation.normalize().toVar();
      const normal = vec3(
        axis.x.mul(axis.z).add(axis.w.mul(axis.y)).mul(2),
        axis.y.mul(axis.z).sub(axis.w.mul(axis.x)).mul(2),
        axis.x.mul(axis.x).add(axis.y.mul(axis.y)).mul(-2).add(1),
      ).toVar();
      const away = u.eye.sub(center).toVar();
      const toEye = away.normalize().toVar();
      const kind = color.rgb.toVar();
      // A splat mirrors as much of the room as it is wide: what is finer
      // fades instead of flickering.
      const size = scale.x.mul(2).toVar();
      const mirrored = display(
        backdrop(
          toEye.negate().reflect(normal),
          center.add(renderOrigin),
          size,
        ),
      );
      const glass = mix(vec3(0.6, 0.8, 0.79), mirrored, 0.82).toVar();
      const edge = glass
        .mul(0.55)
        .add(vec3(0.34, 0.4, 0.38))
        .add(normal.y.abs().pow(6).mul(0.22));
      const rim = kind.b.lessThan(0);
      color.rgb.assign(select(rim, edge, glass));
      shapeAmount.assign(select(rim, rimShape, 0));
      // How much the glass hides here, shared among the splats that lie
      // over one another.
      const low = normal.dot(toEye).abs().min(1).oneMinus().pow(3);
      color.a.assign(
        kind.r
          .add(low.mul(kind.g))
          .min(0.999)
          .oneMinus()
          .pow(kind.b.abs())
          .oneMinus(),
      );
    },
  });
  const [walls, base] = sets.map((set) => {
    const mesh = new SplatMesh({
      splats: new ProceduralSplats({
        centers: new Float32Array(set.centers),
        scales: new Float32Array(set.scales),
        quaternions: new Float32Array(set.quaternions),
        colors: new Float32Array(set.colors),
      }),
    });
    // Pick rays use the vessel.
    mesh.raycast = () => {};
    mesh.setShaderModifiers([modifier]);
    return mesh;
  });
  const eye = new Vector3();
  return {
    walls,
    base,
    setView(camera) {
      camera.getWorldPosition(eye);
      walls.setParameter("eye", eye);
      base.setParameter("eye", eye);
    },
    dispose(splats) {
      for (const mesh of [walls, base]) {
        mesh.removeFromParent();
        mesh.dispose();
      }
      splats?.releaseShaderModifiers([modifier]);
    },
  };
}
