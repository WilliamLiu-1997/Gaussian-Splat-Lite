import { Quaternion, Vector3 } from "three";
import { Fn, If, float, select, sin, smoothstep, vec4 } from "three/tsl";

import { rimWidth } from "./bubbleShape.js";

export const tearSweep = 0.32;

// Keep the three punctures separated inside the opening as seen when it pops.
export function placePunctures(target, eye, phase) {
  const point = new Vector3(0, 0, 1);
  const rotation = new Quaternion().setFromUnitVectors(
    point,
    eye.clone().normalize(),
  );
  const radii = [0.16, 0.52, 0.46];
  for (const [i, radius] of radii.entries()) {
    const angle = phase + (i * 2 * Math.PI) / 3;
    point
      .set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
      .applyQuaternion(rotation)
      .toArray(target.elements, i * 3);
  }
}

// XYZ points away from the first tear to reach this sightline. W is its arrival time.
export const bubbleTear = Fn(([point, eye, punctures, burst]) => {
  const tear = vec4(0).toVar();
  If(burst.greaterThanEqual(0), () => {
    const ray = point.sub(eye);
    const direction = ray.div(ray.length().max(1e-6)).toVar();
    const perpendicular = (delta) =>
      delta.sub(direction.mul(delta.dot(direction)));
    const viewAxis = eye.normalize().toVar();
    // Read columns from a local matrix so Metal unpacks the uniform first.
    const sites = punctures.toVar();
    const front = (i) => {
      const site = sites.element(i).xyz;
      const radial = perpendicular(point.sub(site)).toVar();
      const distance = radial.length().toVar();
      const unit = radial.div(distance.max(1e-6));
      const axis = site.normalize();
      const u = unit.dot(axis).toVar();
      const v = unit.dot(viewAxis.cross(axis)).toVar();

      // Give each opening long lobes and deep notches from its first visible frame.
      const phase = i * 2.15;
      const lobe = sin(
        u.mul(4.8).add(v.mul(1.5)).add(phase).add(distance.mul(2.4)),
      );
      const notch = sin(v.mul(3.6).sub(u.mul(1.7)).sub(phase));
      const warp = lobe
        .mul(0.34)
        .add(notch.mul(0.19))
        .add(u.mul(u).sub(v.mul(v)).mul(0.21));
      const inner = smoothstep(0.3, 0.95, distance).oneMinus();
      const arrival = distance.mul(warp.mul(inner).add(1)).mul(tearSweep);
      return vec4(radial, arrival).toVar();
    };

    // Join the actual deformed fronts, so inner edges disappear where holes merge.
    const earlier = (a, b) => select(a.w.lessThan(b.w), a, b).toVar();
    tear.assign(earlier(earlier(front(0), front(1)), front(2)));
  });
  return tear;
});

export const tearEdge = Fn(([tear, burst, time]) => {
  const edge = tear.w.sub(burst);
  const light = float(0).toVar();
  If(burst.greaterThanEqual(0), () => {
    const direction = tear.xyz.div(tear.xyz.length().max(1e-6));
    const width = rimWidth(direction, time).mul(0.014);
    light.assign(smoothstep(0, width, edge).oneMinus());
  });
  return light;
});
