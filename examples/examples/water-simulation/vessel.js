import {
  ProceduralSplats,
  SplatMesh,
  SplatModifier,
} from "gaussian-splat-lite";
import {
  ExtrudeGeometry,
  Group,
  Mesh,
  Path,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { mix, select, vec3 } from "three/tsl";
import { display } from "./display.js";
import { floorY, outline, perimeter, thick, wallHeight } from "./footprint.js";
import { normalOf } from "./orient.js";

// The walls are this much wider than the water they hold.
const rimShape = 0.25;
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

export function createGlass(backdrop, sets) {
  const modifier = new SplatModifier({
    uniforms: { eye: { type: "worldPosition", value: new Vector3() } },
    tsl({ center, rotation, scale, color, shapeAmount, renderOrigin }, u) {
      const normal = normalOf(rotation).toVar();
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
      raycastable: false, // Pick rays use the vessel.
      splats: new ProceduralSplats(set),
    });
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
