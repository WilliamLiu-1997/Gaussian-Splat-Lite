import { cos, mix, sin, smoothstep, vec3 } from "three/tsl";
import { maxCornerFill } from "./bubbleSqueeze.js";

export const haloWidthRatio = 2.4;

// A smooth width profile keeps adjacent Splats in the same stretch of white rim.
export function rimWidth(direction, time) {
  const wide = sin(direction.dot(vec3(2.8, -3.7, 1.8)).add(time.mul(0.65)));
  const detail = sin(direction.dot(vec3(-4.5, 2.1, 3.4)).sub(time.mul(0.42)));
  return mix(0.52, 1.12, smoothstep(-0.65, 0.85, wide.add(detail.mul(0.4))));
}

function meridianProfile(direction, time, strength) {
  const a = vec3(2.8, 1.3, -1.9);
  const b = vec3(-2.3, 4.1, 2.4);
  const c = vec3(5.3, -2.6, 4.5);
  // Each fold drifts, stalls and swells on its own clock, so the outline never turns
  // into one rigid pattern sliding round.
  const broad = direction
    .dot(a)
    .add(time.mul(0.85))
    .add(sin(time.mul(0.31)).mul(1.4));
  const swell = direction
    .dot(b)
    .sub(time.mul(1.13))
    .add(sin(time.mul(0.47).add(2)).mul(1.1));
  const ripple = direction.dot(c).add(time.mul(1.48)).add(sin(broad).mul(0.85));
  const broadSize = sin(time.mul(0.23).add(1)).mul(0.25).add(1).mul(0.105);
  const swellSize = sin(time.mul(0.37).add(4)).mul(0.3).add(1).mul(0.065);
  const width = sin(broad)
    .mul(broadSize)
    .add(sin(swell).mul(swellSize))
    .add(sin(ripple).mul(0.03))
    .mul(strength)
    .add(1);

  // The Splats tilt with the same folds that shape the portal window.
  const slope = cos(ripple).mul(0.03);
  const gradient = a
    .mul(cos(broad).mul(slope.mul(0.85).add(broadSize)))
    .add(b.mul(cos(swell).mul(swellSize)))
    .add(c.mul(slope))
    .mul(strength);
  return { width, gradient };
}

// The folds and the body's stretch, squash and wobble as one width across the eye axis.
// shellShape is the body's ellipsoid in film radii, d·(shellShape d) = 1 / r², with unit yy;
// its section across the view widens each meridian like a fold. Seen from the eye the
// outline scales by this width, and the eye still meets the film at one radius, so the
// window, contact rim and sparks keep the whole shape right up to the surface.
export function outlineWidth(
  direction,
  axis,
  time,
  strength,
  shellShape,
  squeezeWidth,
) {
  // Broaden the shoulders horizontally at each original elevation. Sample the
  // animated outline at that same elevation so its top and bottom stay in place.
  const up = vec3(0, 1, 0).sub(axis.mul(axis.y));
  const vertical = up.div(up.length().max(1e-6));
  const y = direction.dot(vertical);
  const yy = y.mul(y);
  const corners = squeezeWidth.pow(4).oneMinus().mul(maxCornerFill);
  const root = corners.mul(4).mul(yy).mul(yy.oneMinus()).oneMinus().sqrt();
  const radius = root.add(1).reciprocal().mul(2).sqrt();
  const elevation = y.mul(radius);
  const lateral = corners.mul(elevation.mul(elevation)).oneMinus().sqrt();
  const sample = mix(vertical.mul(y), direction, lateral).mul(radius);
  const { width, gradient } = meridianProfile(sample, time, strength);
  const body = shellShape.mul(sample);
  const stretch = sample.dot(body).inverseSqrt();
  const outline = width.mul(stretch).mul(radius);

  // Angular derivative of the reparameterized outline for the grazing Splats.
  const logSlope = corners
    .mul(2)
    .mul(y)
    .mul(yy.mul(2).oneMinus())
    .div(root.mul(root.add(1)));
  const sampleSlope = gradient
    .mul(stretch)
    .sub(body.mul(width.mul(stretch.pow(3))))
    .dot(axis.cross(sample));
  const slope = sampleSlope
    .mul(radius)
    .mul(y.mul(logSlope).add(1))
    .div(lateral)
    .add(outline.mul(logSlope).mul(vertical.dot(axis.cross(direction))));
  return { width: outline, slope };
}

export function bubbleShape(
  normal,
  axis,
  time,
  strength,
  shellPose,
  shellShape,
  squeezeWidth,
) {
  const groundContact = shellPose.z;
  // Each meridian is an ellipse. Waves change its width around the
  // silhouette without folding the front or back face across the window.
  const height = normal.dot(axis);
  const across = normal.sub(axis.mul(height));
  const direction = across.div(across.length().max(1e-6));
  const { width, slope } = outlineWidth(
    direction,
    axis,
    time,
    strength,
    shellShape,
    squeezeWidth,
  );
  const invWidthSq = width.mul(width).reciprocal();
  const invRadiusSq = height
    .mul(height)
    .add(across.dot(across).mul(invWidthSq));
  const sideNormal = across.sub(axis.cross(across).mul(slope.div(width)));
  const freeNormal = axis.mul(height).add(sideNormal.mul(invWidthSq));

  const up = vec3(0, 1, 0);
  const y = normal.y;
  const horizontal = normal.sub(up.mul(y));

  // On the underside y² plus a squared horizontal distance guarantees floor
  // contact at one point. The wave can still move both the arc and that point.
  const lean = vec3(shellPose.x, 0, shellPose.y);
  const foot = horizontal.add(lean.mul(y));
  const footWidth = foot.dot(foot);
  const footSq = y.mul(y).add(invRadiusSq.mul(footWidth));
  const t = y.negate().sub(0.25).mul(2).clamp(0, 1);
  const contact = t.mul(t).mul(t.mul(-2).add(3)).mul(groundContact);
  const radius = mix(invRadiusSq, footSq, contact).inverseSqrt();

  // Differentiate the same surface so grazing Splats track the visible edge.
  const footSlope = foot.mul(invRadiusSq);
  const groundedSlope = footSlope.add(up.mul(y.add(footSlope.dot(lean))));
  const profileSlope = freeNormal.sub(normal.mul(invRadiusSq));
  const blendSlope = t.mul(t.oneMinus()).mul(-6).mul(groundContact);
  const filmNormal = profileSlope
    .mul(mix(1, footWidth, contact))
    .add(mix(normal.mul(invRadiusSq), groundedSlope, contact))
    .add(up.sub(normal.mul(y)).mul(blendSlope).mul(footSq.sub(invRadiusSq)))
    .normalize();
  return { radius, normal: filmNormal, rimDirection: direction, width };
}
