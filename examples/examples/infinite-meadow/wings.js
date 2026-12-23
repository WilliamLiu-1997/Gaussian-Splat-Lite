import { MathUtils, Quaternion, Vector3 } from "three";
import { random } from "../storm-meadow/splats.js";
import {
  arm,
  joints,
  primaries,
  remex,
  remiges,
  secondaries,
} from "./skeleton.js";

const { cos, sin, max } = Math;
const { lerp, smoothstep, degToRad } = MathUtils;
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const turn = new Quaternion(),
  plane = new Quaternion(),
  step = new Vector3();

/**
 * One wing from the shoulder out. The arm is a smooth curve through the wrist.
 * Its flight feathers fan out from it and close as the hand folds back.
 */
export function createWing(pose, side) {
  const stations = Array.from({ length: joints }, () => ({
    q: new Quaternion(),
    p: new Vector3(),
  }));
  const tip = new Vector3(),
    inside = new Vector3(),
    slot = new Vector3(),
    wrist = stations[5].p;
  // Real feathers never lie quite evenly.
  const rand = random(side < 0 ? 311 : 947);
  const uneven = remiges.map(() => [rand() - 0.5, rand() - 0.5]);
  const ends = new Map([
    [remiges.length - 1, tip],
    [remiges.length - 5, inside],
  ]);

  function write(index, q, p, bend) {
    const previous = pose[2 * index - 2];
    const flip =
      previous.x * q.x + previous.y * q.y + previous.z * q.z + previous.w * q.w;
    const s = flip < 0 ? -1 : 1;
    pose[2 * index].set(q.x * s, q.y * s, q.z * s, q.w * s);
    pose[2 * index + 1].set(p.x, p.y, p.z, bend);
  }

  // `s` runs from the shoulder at 0 past the wrist to the end of the hand at 1.
  function surface(body, s, w) {
    const hand = smoothstep(s, 0.34, 0.86);
    const root = smoothstep(s, -0.08, 0.34);
    return plane
      .copy(body)
      .multiply(turn.setFromAxisAngle(Y, side * w.reach * root))
      .multiply(
        turn.setFromAxisAngle(Z, side * (w.lift * root + w.droop * hand)),
      )
      .multiply(turn.setFromAxisAngle(X, lerp(w.pitch * root, w.twist, hand)));
  }

  /**
   * lift: arm elevation, droop: hand elevation relative to the arm, both in
   * radians. extend: 0 folded, 1 spread. reach: forward swing. pitch, twist:
   * nose-up angles at the arm and hand. load: upward bend of the feathers.
   */
  function update(body, origin, w) {
    const e = w.extend;
    const length = lerp(0.2, 0.42, e),
      hand = 0.2;
    const forearm = degToRad(lerp(-46, -17, e)),
      back = degToRad(lerp(84, 25, e));
    stations[0].p
      .set(side * 0.042, 0.03, -0.085)
      .applyQuaternion(body)
      .add(origin);
    for (let k = 0; k < joints; k++) {
      const { q, p: at } = stations[k];
      const s = k / (joints - 1);
      const bearing = lerp(forearm, back, smoothstep(s, 0.36, 0.78));
      if (k) {
        const mid = (k - 0.5) / (joints - 1);
        const angle = lerp(forearm, back, smoothstep(mid, 0.36, 0.78));
        const stretch =
          (2 * lerp(length, hand, smoothstep(mid, 0.4, 0.6))) / (joints - 1);
        step
          .set(side * cos(angle) * stretch, 0, sin(angle) * stretch)
          .applyQuaternion(surface(body, mid, w));
        at.addVectors(stations[k - 1].p, step);
      }
      q.copy(surface(body, s, w)).multiply(
        turn.setFromAxisAngle(Y, -side * bearing),
      );
      write(arm(side) + k, q, at, 0);
    }

    const inner = degToRad(lerp(-4, 9, e)),
      outer = degToRad(lerp(4, 61, e));
    for (let i = 0; i < remiges.length; i++) {
      const out = max(0, i - secondaries + 1) / primaries;
      const s =
        i < secondaries
          ? 0.05 + (0.47 * i) / (secondaries - 1)
          : 0.52 + 0.46 * out;
      const angle =
        i < secondaries
          ? lerp(degToRad(-7), inner, i / (secondaries - 1))
          : lerp(inner, outer, 1 - (1 - out) ** 1.55);
      const f = s * (joints - 1),
        k = Math.min(joints - 2, Math.floor(f));
      const a = stations[k],
        b = stations[k + 1];
      const q = surface(body, s, w);
      // Roots sit behind the arm bones, further back towards the elbow.
      step
        .set(0, -0.0016, lerp(0.03, -0.003, smoothstep(s, 0.15, 0.95)))
        .applyQuaternion(a.q);
      step.add(a.p).addScaledVector(slot.subVectors(b.p, a.p), f - k);
      const [splay, tilt] = uneven[i];
      q.multiply(
        turn.setFromAxisAngle(Y, side * (angle + 0.08 * splay)),
      ).multiply(turn.setFromAxisAngle(Z, side * (0.08 + 0.1 * tilt)));
      const bend = w.load * (0.35 + 0.65 * out) * (1 + 0.3 * tilt);
      write(remex(side) + i, q, step, bend);
      const end = ends.get(i);
      if (end) {
        const l = remiges[i] * 0.97;
        end
          .set(-side * 0.09 * l, (bend / 2) * l * l - 0.08 * l, l)
          .applyQuaternion(q)
          .add(step);
      }
    }
  }
  return { update, tip, inside, wrist };
}
