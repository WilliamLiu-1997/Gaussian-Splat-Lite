import { ProceduralSplats, SplatModifier } from "gaussian-splat-lite";
import { Matrix3, Vector3, Vector4 } from "three";
import {
  If,
  float,
  max,
  mix,
  select,
  sin,
  smoothstep,
  sqrt,
  vec3,
  vec4,
} from "three/tsl";
import { bubbleShape, haloWidthRatio, rimWidth } from "./bubbleShape.js";
import { scaleHorizontalNode } from "./bubbleSqueeze.js";
import { bubbleTear, tearEdge } from "./bubbleTear.js";
import { pearl, thinFilm } from "./filmColor.js";

// Circular XY Splats can point their Z axis along either sign of the given direction.
function pointAlong(direction) {
  const z = select(direction.z.lessThan(0), direction.negate(), direction);
  return vec4(z.y.negate(), z.x, 0, z.z.add(1)).normalize();
}

export const rimMotion = new SplatModifier({
  uniforms: {
    origin: { type: "worldPosition", value: new Vector3() },
    eye: { type: "worldPosition", value: new Vector3() },
    viewAxis: { type: "vec3", value: new Vector3(0, 0, -1) },
    radius: { type: "float", value: 1 },
    squeeze: { type: "float", value: 1 },
    age: { type: "float", value: 0 },
    shapeTime: { type: "float", value: 0 },
    wave: { type: "float", value: 1 },
    shellPose: { type: "vec4", value: new Vector4(0, 0, 0, 0) },
    shellShape: { type: "mat3", value: new Matrix3() },
    rim: { type: "float", value: 1 },
    // Seconds since the film tore; negative while it is whole.
    burst: { type: "float", value: -1 },
    punctures: { type: "mat3", value: new Matrix3() },
    burstEye: { type: "vec3", value: new Vector3() },
  },
  tsl(splat, uniforms) {
    const offset = splat.center.sub(uniforms.origin).toVar();
    moveFilm(splat, uniforms, offset);
  },
});

function moveFilm(
  { center, scale, rotation, color },
  {
    origin,
    eye,
    viewAxis,
    radius,
    squeeze,
    age,
    shapeTime,
    wave,
    shellPose,
    shellShape,
    rim,
    burst,
    burstEye,
    punctures,
  },
  offset,
) {
  const normal = offset.normalize().toVar();
  const layer = offset.length().div(radius);
  const opacity = color.a.toVar();
  const inverseWidth = squeeze.reciprocal();
  const localEye = scaleHorizontalNode(eye.sub(origin), inverseWidth);
  const shape = bubbleShape(
    normal,
    localEye.normalize(),
    shapeTime,
    wave,
    shellPose,
    shellShape,
    squeeze,
  );
  const surface = shape.radius.toVar();
  const filmNormal = shape.normal.toVar();
  const thickness = rimWidth(shape.rimDirection, shapeTime);
  const toEye = localEye.sub(normal.mul(surface.mul(radius))).toVar();
  const viewFacing = filmNormal.dot(toEye.normalize()).toVar();
  const facing = viewFacing.abs().toVar();
  const plume = sin(
    normal.dot(vec3(3.5, -5.8, 2)).add(age.sub(max(0, burst)).mul(0.55)),
  )
    .mul(0.5)
    .add(0.5)
    .toVar();
  const film = thinFilm(normal, facing, age).toVar();
  const travel = float(0).toVar();
  const halo = layer.greaterThan(1.01).toVar();
  rotation.assign(pointAlong(filmNormal));
  If(squeeze.lessThan(1), () => {
    // Align X with the horizontal tangent. The other tangent also spans the height.
    const normal = scaleHorizontalNode(filmNormal, inverseWidth);
    const n = select(normal.z.lessThan(0), normal.negate(), normal).normalize();
    const q = pointAlong(n).toVar();
    const x = vec3(
      float(1).sub(q.y.mul(q.y).mul(2)),
      q.x.mul(q.y).mul(2),
      q.y.mul(q.w).mul(-2),
    );
    const tangent = vec3(0, 1, 0).cross(n);
    const t = tangent.div(tangent.length().max(1e-6));
    const dotX = t.dot(x);
    const c = sqrt(dotX.abs().add(1).mul(0.5));
    const s = t
      .dot(n.cross(x))
      .mul(select(dotX.lessThan(0), -1, 1))
      .div(c.mul(2));
    rotation.assign(
      vec4(
        q.x.mul(c).add(q.y.mul(s)),
        q.y.mul(c).sub(q.x.mul(s)),
        q.w.mul(s),
        q.w.mul(c),
      ).normalize(),
    );
    scale.x.mulAssign(squeeze);
    scale.y.mulAssign(normal.length().mul(squeeze));
  });
  // Grazing film glows white-hot; the face of the bubble stays clear to see through.
  // A narrow halo carries the rainbow tint just outside the white line.
  const band = rim.mul(sqrt(thickness));
  const line = smoothstep(band.mul(0.02), band.mul(0.23), facing).oneMinus();
  // At grazing angles the projected band width grows with the squared facing angle.
  const glow = smoothstep(
    0,
    band.mul(0.23 * Math.sqrt(haloWidthRatio)),
    facing,
  ).oneMinus();
  color.a.mulAssign(select(halo, glow, line).mul(plume.mul(0.3).add(0.7)));
  If(halo, () => {
    travel.assign(layer.sub(1).mul(thickness.sub(1)));
    color.a.mulAssign(smoothstep(0.1, 0.9, age));
  });
  color.rgb.assign(select(halo, pearl(film, 0.45), pearl(film, 0.06)));

  // Within a radius of the eye the Splats' height above the film would show as a gap
  // beside the edge. Lower them with distance so it stays the same angle on screen.
  const lift = toEye.length().div(radius).min(1);
  center.assign(
    origin.add(
      scaleHorizontalNode(normal, squeeze).mul(
        surface.add(layer.sub(1).add(travel).mul(lift)).mul(radius),
      ),
    ),
  );
  const tear = bubbleTear(normal.mul(surface), burstEye, punctures, burst);
  const shed = burst.sub(tear.w).toVar();
  If(shed.lessThan(0), () => {
    const edge = tearEdge(tear, burst, shapeTime).mul(float(halo.not()));
    color.a.assign(max(color.a, edge.mul(opacity).mul(0.7)));
    color.rgb.assign(mix(color.rgb, pearl(film, 0.2), edge));
  }).Else(() => {
    const rollUp = smoothstep(0, 0.045, shed);
    scale.mulAssign(rollUp.mul(0.85).oneMinus());
    color.a.mulAssign(rollUp.oneMinus());
  });

  const closeness = scaleHorizontalNode(eye.sub(center), inverseWidth)
    .length()
    .div(radius);
  If(halo, () => {
    // Limit the projected halo footprint even when a fold passes the eye at a slant.
    const depth = center.sub(eye).dot(viewAxis).max(0);
    scale.assign(scale.min(vec3(0.045, 0.045, 0.012).mul(depth)));
  });
  If(shed.greaterThanEqual(0), () => {
    scale.mulAssign(closeness.mul(2).clamp(0.25, 1));
    const nearFade = smoothstep(0.05, 0.2, closeness);
    scale.mulAssign(nearFade);
  }).Else(() => {
    // Cap the rim's width across the edge on screen so it stays a line up close.
    const across = select(halo, 0.006 * haloWidthRatio, 0.006);
    scale.z.assign(
      scale.z.min(closeness.mul(radius).mul(across)).mul(thickness),
    );
    // Close to the eye the rim Splats sit visibly off the edge they belong to, the glow
    // furthest out most; the contact rim follows the silhouette there.
    const reach = select(halo, 0.35, 0.2);
    color.a.mulAssign(smoothstep(reach, reach.mul(2), closeness));
  });
}

export function createRimSource() {
  const centers = [];
  const scales = [];
  const opacities = [];
  const normal = new Vector3();

  // Tangent ellipsoids cover the whole shell. The grazing ones form the visible rim.
  function layer(count, r, tangent, thickness, alpha) {
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.399963229728653;
      const h = Math.sqrt(1 - y * y);
      normal.set(h * Math.cos(a), y, h * Math.sin(a));
      centers.push(normal.x * r, y * r, normal.z * r);
      const variation = 0.68 + 0.5 * Math.random();
      scales.push(
        tangent * variation,
        tangent * variation,
        thickness * variation,
      );
      opacities.push(alpha * variation);
    }
  }
  // The line lies on the film, so it straddles the window's edge: the twin in the far
  // world draws its inner half.
  layer(2800, 1, 0.045, 0.009, 0.97);
  layer(3200, 1.02, 0.06, 0.009 * haloWidthRatio, 0.17);

  return new ProceduralSplats({
    centers: new Float32Array(centers),
    scales: new Float32Array(scales),
    opacities: new Float32Array(opacities),
  });
}
