import { ProceduralSplats, SplatModifier } from "gaussian-splat-lite";
import { Matrix3, Vector2, Vector3, Vector4 } from "three";
import {
  If,
  exp,
  fract,
  hash,
  mix,
  select,
  sin,
  smoothstep,
  vec3,
} from "three/tsl";
import { bubbleShape } from "./bubbleShape.js";
import { scaleHorizontalNode } from "./bubbleSqueeze.js";
import { bubbleTear } from "./bubbleTear.js";

const particleScale = 0.7;
function largeGrainScale(rank) {
  return mix(1, 0.8, smoothstep(0.72, 1, rank));
}

const candidates = 8 * 1024;
const burstSpeed = 2;

function burstDisplacement(radial, filmNormal, grain, seed, shed, range) {
  const tangent = radial.sub(filmNormal.mul(radial.dot(filmNormal)));
  const sideways = filmNormal.cross(radial);
  const launch = tangent
    .mul(grain.mul(1.4).add(1.1))
    .add(sideways.mul(hash(seed.add(97)).sub(0.5).mul(0.95)))
    .add(filmNormal.mul(hash(seed.add(121)).mul(0.95).add(0.4)));
  const travel = exp(shed.mul(-2.6).div(range))
    .oneMinus()
    .mul(burstSpeed)
    .mul(range);
  return launch.mul(travel).sub(vec3(0, shed.mul(shed).mul(0.48), 0));
}

export const dustMotion = new SplatModifier({
  uniforms: {
    origin: { type: "worldPosition", value: new Vector3() },
    squeeze: { type: "float", value: 1 },
    eye: { type: "worldPosition", value: new Vector3() },
    rimEye: { type: "vec3", value: new Vector3() },
    rimRadius: { type: "float", value: 1 },
    rimPixelDepthAxis: { type: "vec3", value: new Vector3() },
    dustUnit: { type: "float", value: 1 },
    pixelDepthAxis: { type: "vec3", value: new Vector3() },
    rimCircle: { type: "vec2", value: new Vector2() },
    age: { type: "float", value: 0 },
    shapeTime: { type: "float", value: 0 },
    wave: { type: "float", value: 1 },
    shellPose: { type: "vec4", value: new Vector4(0, 0, 0, 0) },
    shellShape: { type: "mat3", value: new Matrix3() },
    // Bubble velocity in metres per second.
    drift: { type: "vec3", value: new Vector3() },
    rim: { type: "float", value: 1 },
    burst: { type: "float", value: -1 },
    burstEye: { type: "vec3", value: new Vector3() },
    punctures: { type: "mat3", value: new Matrix3() },
  },
  tsl({ center, scale, color, shapeAmount, storageIndex: seed }, u) {
    const normal = center.sub(u.origin).normalize().toVar();
    const ratio = u.rimEye.length();
    const axis = select(
      ratio.greaterThan(1e-6),
      u.rimEye.div(ratio.max(1e-6)),
      vec3(0, 0, -1),
    ).toVar();
    const radius = u.rimRadius.mul(u.dustUnit);
    const contact = smoothstep(1.03, 1.35, ratio).oneMinus();
    const height = normal.dot(axis);
    // Away from contact the visible band lies on the physical tangent circle.
    // At contact the film uses an eye-plane circle, so use its equator instead.
    const latitude = mix(u.rimCircle.x, 0, contact);
    color.a.assign(0);
    If(height.sub(latitude).abs().lessThan(0.69), () => {
      const shape = bubbleShape(
        normal,
        axis,
        u.shapeTime,
        u.wave,
        u.shellPose,
        u.shellShape,
        u.squeeze,
      );
      const filmPoint = normal.mul(shape.radius).toVar();
      const view = u.rimEye.sub(filmPoint).normalize();
      const facing = mix(shape.normal.dot(view).abs(), height.abs(), contact);
      const band = smoothstep(u.rim.mul(0.08), u.rim.mul(0.56), facing)
        .oneMinus()
        .toVar();
      If(band.greaterThan(0), () => {
        const grain = hash(seed);
        const spread = hash(seed.add(193));
        const age = u.age;
        const rate = hash(seed.add(73)).mul(0.5).add(0.3);
        const phase = grain.mul(2 * Math.PI);
        const flight = fract(spread.add(age.mul(rate).mul(0.32)));
        const plume = sin(normal.dot(vec3(3.5, -5.8, 2)).add(age.mul(0.55)))
          .mul(0.5)
          .add(0.5);
        const radial = flight
          .mul(flight)
          .mul(plume.mul(0.27).add(0.11))
          .sub(0.012);
        const sway = sin(age.mul(rate).mul(1.7).add(phase)).mul(
          spread.mul(0.04).add(0.015),
        );
        const loop = sin(
          vec3(1.3, 1.1, 0.9)
            .mul(age.mul(rate))
            .add(vec3(1.7, 2.3, 3.1).mul(phase)),
        );
        const edge = axis
          .mul(u.rimCircle.x)
          .add(shape.rimDirection.mul(u.rimCircle.y.mul(shape.width)));
        const local = mix(filmPoint, edge, contact)
          .add(mix(normal, shape.rimDirection, contact).mul(radial.add(sway)))
          .add(loop.mul(spread.mul(0.05).add(0.02)))
          .toVar();
        const twinkle = sin(age.mul(grain.mul(4).add(2.5)).add(phase))
          .mul(0.5)
          .add(0.5);
        const life = smoothstep(0, 0.1, flight).mul(
          smoothstep(0.58, 1, flight).oneMinus(),
        );
        color.rgb.assign(mix(vec3(0.94, 0.97, 1), vec3(1, 0.97, 0.94), spread));
        color.a.assign(
          band
            .mul(life)
            .mul(mix(0.64, 1, twinkle))
            .mul(plume.mul(0.44).add(0.56))
            .mul(smoothstep(0.2, 1.25, u.age)),
        );

        center.assign(
          u.origin.add(scaleHorizontalNode(local, u.squeeze).mul(radius)),
        );
        // Each spark lags the bubble by its own fraction of a second, so a quick dart
        // leaves a short stream of sparks that catches up when it stops.
        const lag = hash(seed.add(577)).mul(0.04).add(0.02);
        center.subAssign(u.drift.mul(lag).mul(u.dustUnit));
        const tear = bubbleTear(local, u.burstEye, u.punctures, u.burst);
        const shed = u.burst.sub(tear.w).toVar();
        If(shed.greaterThan(0), () => {
          // Signed distance to the rim sightline in this meridian at release.
          // It also works when the contact circle lies in the eye plane.
          const depth = local.dot(axis);
          const across = local.sub(axis.mul(depth));
          const rimDir = across.div(across.length().max(1e-6));
          const rimNormal = axis
            .mul(u.rimCircle.x)
            .add(rimDir.mul(u.rimCircle.y))
            .normalize();
          const rimSurface = bubbleShape(
            rimNormal,
            axis,
            u.shapeTime,
            u.wave,
            u.shellPose,
            u.shellShape,
            u.squeeze,
          );
          const rimPoint = mix(
            rimNormal.mul(rimSurface.radius),
            axis
              .mul(u.rimCircle.x)
              .add(rimDir.mul(u.rimCircle.y.mul(rimSurface.width))),
            contact,
          );
          const gap = ratio.sub(rimPoint.dot(axis));
          const signed = across
            .length()
            .mul(gap)
            .sub(ratio.sub(depth).mul(rimPoint.dot(rimDir)))
            .div(u.rimEye.sub(rimPoint).length().max(1e-6));
          const range = mix(0.14, 0.36, smoothstep(-0.06, 0.04, signed));
          const offset = burstDisplacement(
            tear.xyz,
            shape.normal,
            grain,
            seed,
            shed,
            range,
          );
          center.addAssign(scaleHorizontalNode(offset, u.squeeze).mul(radius));
          const lifetime = grain.mul(0.36).add(0.38);
          color.a.mulAssign(
            smoothstep(lifetime.mul(0.55), lifetime, shed).oneMinus(),
          );
        });

        const rank = hash(seed.add(491));
        const trim = largeGrainScale(rank);
        const sigma = rank
          .pow(2.4)
          .mul(0.0054)
          .add(0.0021)
          .mul(particleScale)
          .mul(trim)
          .mul(u.dustUnit);
        const launchPixel = scaleHorizontalNode(local.sub(u.rimEye), u.squeeze)
          .dot(u.rimPixelDepthAxis)
          .mul(radius);
        const pixel = center
          .sub(u.eye)
          .dot(u.pixelDepthAxis)
          .min(launchPixel)
          .max(0);
        scale.assign(
          vec3(sigma.min(pixel.mul(rank.mul(0.3).add(0.48)).mul(trim))),
        );
        shapeAmount.assign(hash(seed.add(311)).mul(0.09).add(0.21));
      });
    });
  },
});

// All portals and both views share one immutable sphere of particle candidates.
export function createDustSource() {
  const centers = new Float32Array(candidates * 3);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < candidates; i++) {
    const y = 1 - (2 * (i + 0.5)) / candidates;
    const h = Math.sqrt(1 - y * y);
    centers[3 * i] = h * Math.cos(i * goldenAngle);
    centers[3 * i + 1] = y;
    centers[3 * i + 2] = h * Math.sin(i * goldenAngle);
  }
  return new ProceduralSplats({ centers });
}
