import { Vector3 } from "three";

import { scaleSide } from "../bubble/bubbleSqueeze.js";

const shellStart = new Vector3();
const shellStep = new Vector3();

// Crossing the near surface emerges on the far surface, still looking the same way.
// The preview uses this same eye transform right up to the crossing frame.
export function mapEye(eye, end, exit, target) {
  scaleSide(target.subVectors(eye, end.center), end.squeeze, 1 / end.squeeze.z);
  const d = target.length();
  const r = end.film.group.scale.x;
  const scale = ((1 - (2 * r) / Math.max(d, 0.00001)) * exit.size) / end.size;
  // Reflect across the opening horizontally so a standing eye exits at walking height.
  target.set(target.x * scale, target.y * Math.abs(scale), target.z * scale);
  return scaleSide(target, exit.squeeze).add(exit.center);
}

// The eye's step from `previousEye` to `eye` through the near film of `end`, if it
// crosses. Returns where the walker comes out at `exit`: the eye, the feet and the floor.
export function cross(end, exit, previousEye, eye, feet) {
  const radius = end.film.group.scale.x;
  const inverseWidth = 1 / end.squeeze.z;
  scaleSide(
    shellStart.subVectors(previousEye, end.center),
    end.squeeze,
    inverseWidth,
  );
  scaleSide(shellStep.subVectors(eye, previousEye), end.squeeze, inverseWidth);

  // Intersect the whole step: a sideways stride can cross both faces between frames.
  const outside = shellStart.lengthSq() - radius * radius;
  const toward = -shellStart.dot(shellStep);
  if (outside < 0 || toward <= 0) return;
  const discriminant = toward * toward - shellStep.lengthSq() * outside;
  if (discriminant <= 0) return;
  const t = outside / (toward + Math.sqrt(discriminant));
  if (t > 1) return;

  const contact = new Vector3().lerpVectors(previousEye, eye, t);
  const ratio = exit.size / end.size;
  const mappedEye = mapEye(contact, end, exit, new Vector3());
  const landing = new Vector3()
    .subVectors(feet, eye)
    .multiplyScalar(ratio)
    .add(mappedEye);
  const { floorAt } = exit.map.walkable;
  let ground = floorAt(landing.x, exit.floor.y, landing.z);
  if (ground === undefined) return;

  // Finish the stride when there is room beyond the exit. A close wall stops it at the film.
  const remainder = shellStep.subVectors(eye, contact).multiplyScalar(ratio);
  const next = floorAt(
    landing.x + remainder.x,
    ground,
    landing.z + remainder.z,
  );
  if (next !== undefined) {
    mappedEye.add(remainder);
    landing.add(remainder);
    ground = next;
  }
  return { to: exit.map, landing, ground, eye: mappedEye };
}
