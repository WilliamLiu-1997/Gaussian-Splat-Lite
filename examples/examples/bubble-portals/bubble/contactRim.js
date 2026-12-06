import { ProceduralSplats, SplatModifier } from "gaussian-splat-lite";
import { MathUtils, Matrix3, Quaternion, Vector3 } from "three";
import { If, float, select, vec4 } from "three/tsl";

import { haloWidthRatio, outlineWidth, rimWidth } from "./bubbleShape.js";
import { scaleHorizontalNode } from "./bubbleSqueeze.js";
import { tearSweep } from "./bubbleTear.js";
import { pearl, thinFilm } from "./filmColor.js";

const axis = new Vector3();
const zAxis = new Vector3(0, 0, 1);
const worldRotation = new Quaternion();
export const rimSegments = 512;
export const contactLimit = 1.15;
// Radians across the edge: the line matches the rim line further out; the glow is wide
// enough to cover the cut between the two worlds right beside the eye.
const lineWidth = 0.006;
const glowWidth = 0.026;

const ringCenter = new Vector3();
export const contactWidth = new SplatModifier({
  uniforms: {
    ringCenter: { type: "worldPosition", value: new Vector3() },
    origin: { type: "worldPosition", value: new Vector3() },
    squeeze: { type: "float", value: 1 },
    ringAxis: { type: "vec3", value: new Vector3(0, 0, 1) },
    eye: { type: "worldPosition", value: new Vector3() },
    viewAxis: { type: "vec3", value: new Vector3(0, 0, -1) },
    shapeTime: { type: "float", value: 0 },
    wave: { type: "float", value: 1 },
    shellShape: { type: "mat3", value: new Matrix3() },
  },
  tsl({ center, scale, rotation, color, shapeAmount }, u) {
    const offset = center.sub(u.ringCenter);
    const outward = offset.normalize().toVar();
    // Follow the film's folds and stretch: seen from the eye the outline widens by the
    // same factor.
    const fold = outlineWidth(
      outward,
      u.ringAxis,
      u.shapeTime,
      u.wave,
      u.shellShape,
      u.squeeze,
    ).width;
    center.assign(u.ringCenter.add(offset.mul(fold)));
    If(u.squeeze.lessThan(1), () => {
      center.assign(
        u.origin.add(scaleHorizontalNode(center.sub(u.origin), u.squeeze)),
      );
      const tangent = scaleHorizontalNode(u.ringAxis.cross(outward), u.squeeze);
      scale.x.mulAssign(tangent.length());
      const x = select(
        tangent.x.lessThan(0),
        tangent.negate(),
        tangent,
      ).normalize();
      rotation.assign(vec4(0, x.z.negate(), x.y, x.x.add(1)).normalize());
    });
    const thickness = rimWidth(outward, u.shapeTime);
    // Red marks the layer: 1 line, 0.5 halo, 0 wide glow.
    const line = color.r.greaterThan(0.75);
    const glow = color.r.lessThan(0.25);
    // Size the width by depth, not distance: it stays one line width from the middle of
    // the view to its corners instead of swelling where the ring runs past the eye.
    const depth = center.sub(u.eye).dot(u.viewAxis).max(1e-4);
    const width = select(
      line,
      lineWidth,
      select(glow, glowWidth, lineWidth * haloWidthRatio),
    );
    const across = depth.mul(width).mul(thickness);
    scale.y.assign(across);
    scale.z.assign(across);
    // One tint for the whole glow, so its layers blend into one falloff.
    const film = thinFilm(outward, float(0), u.shapeTime);
    color.rgb.assign(select(line, pearl(film, 0.06), pearl(film, 0.2)));
    // A flatter kernel gives the line a bright core with a short falloff.
    shapeAmount.assign(select(line, 0.2, 0));
  },
});

export function updateContactWidth(
  mesh,
  origin,
  time,
  eye,
  viewAxis,
  wave,
  shape,
) {
  if (!mesh.visible) return;
  mesh.setParameter("ringCenter", mesh.getWorldPosition(ringCenter));
  mesh.setParameter("origin", origin);
  mesh.setParameter(
    "ringAxis",
    axis.copy(zAxis).applyQuaternion(mesh.getWorldQuaternion(worldRotation)),
  );
  mesh.setParameter("eye", eye);
  mesh.setParameter("viewAxis", viewAxis);
  mesh.setParameter("shapeTime", time);
  mesh.setParameter("wave", wave);
  mesh.setParameter("shellShape", shape);
}

// At contact the physical tangent circle shrinks onto the eye. Place its Splats
// farther along the same sightlines so they still project as a continuous rim.
export function createContactSource() {
  const centers = [];
  const scales = [];
  const colors = [];
  const quaternions = [];
  const opacities = [];
  // Needles along the ring. The modifier sets their width across it.
  function ring(count, along, layer, alpha) {
    for (let i = 0; i < count; i++) {
      const a = (i * 2 * Math.PI) / count;
      centers.push(Math.cos(a), Math.sin(a), 0);
      scales.push(along, along, along);
      // Turn X onto the ring's tangent.
      const half = (a + Math.PI / 2) / 2;
      quaternions.push(0, 0, Math.sin(half), Math.cos(half));
      colors.push(layer, 1, 1);
      opacities.push(alpha);
    }
  }
  ring(rimSegments, 0.012, 1, 0.95);
  ring(rimSegments, 0.0125, 0.5, 0.5);
  ring(rimSegments, 0.0125, 0, 0.3);

  return new ProceduralSplats({
    centers: new Float32Array(centers),
    scales: new Float32Array(scales),
    colors: new Float32Array(colors),
    quaternions: new Float32Array(quaternions),
    opacities: new Float32Array(opacities),
  });
}

// The bubble is centred at the parent origin.
export function placeContactRim(mesh, eye, radius, ratio, burst) {
  mesh.opacity =
    (1 - MathUtils.smoothstep(ratio, 1.03, contactLimit)) *
    (1 - MathUtils.smoothstep(burst, tearSweep * 0.92, tearSweep * 1.07));
  mesh.visible = mesh.opacity > 0;
  if (ratio >= contactLimit) return;
  axis.copy(eye).negate().normalize();
  const sine = Math.min(1, 1 / ratio);
  const cosine = Math.sqrt(1 - sine * sine);
  const reach = radius * Math.max(ratio * cosine, 0.7);
  mesh.position.copy(eye).addScaledVector(axis, reach * cosine);
  mesh.quaternion.setFromUnitVectors(zAxis, axis);
  mesh.scale.setScalar(reach * sine);
}
