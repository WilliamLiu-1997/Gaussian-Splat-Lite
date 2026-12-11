import { Vector2, Vector3 } from "three";

// Volume of the part of a sphere that is under water, omitting pi / 3.
function displaced(radius, depth) {
  const h = Math.max(0, Math.min(2 * radius, depth));
  return h * h * (3 * radius - h);
}

// How far to either side the slope of the surface is measured.
const reach = 0.06;
// The steepest surface that still pushes sideways: a breaking wave is steeper.
const steepest = 1.2;

// Let an object float in a fluid, as a rigid body. It rests with its origin
// at the height of the water. Give it the same parent as water.object.
// After fluid.step(), call update() with the same seconds and acceleration.
//
// floats are spheres [x, y, z, radius, hold] in the object's own frame that
// together stand for its hull: each is lifted by the water it displaces, and
// dragged along by the water around it, hold times as hard (1 if left out).
// center is its center of mass, and inertia its moments of inertia per unit
// mass about its three axes. bumpers are circles [x, z, radius] in its frame
// that keep it off the walls.
//
// The water answers, wake times as hard: where the object sinks in, the
// water it displaces is added around it, and taken away where it rises. Where
// it goes through the water, water piles up before it and is missing behind.
export function createFloat(
  object,
  fluid,
  { floats, center, inertia, bumpers = [], wake = 0.6 },
) {
  const { position, quaternion } = object;
  const { gravity } = fluid;
  const points = floats.map(([x, y, z]) => new Vector3(x, y, z).sub(center));
  const restVolume = floats.reduce(
    (sum, [, y, , radius]) => sum + displaced(radius, radius - y),
    0,
  );
  // Of every float: the height of the water at it one frame ago, and how
  // fast that rises.
  const heights = new Float32Array(floats.length);
  const rises = new Float32Array(floats.length);
  // The same of the water around the object, further away than its own
  // waves reach in a frame: four places this far from its origin.
  const girth =
    1.5 * Math.max(...floats.map(([x, , z, r]) => Math.hypot(x, z) + r));
  let around = 0;
  let swell = 0;
  const middle = new Vector3();
  const offset = new Vector3();
  const velocity = new Vector3();
  const spin = new Vector3();
  const force = new Vector3();
  const torque = new Vector3();
  const arm = new Vector3();
  const speed = new Vector3();
  const push = new Vector3();
  const moment = new Vector3();
  const current = new Vector2();
  const inverse = quaternion.clone();

  function angularResponse(value) {
    return value
      .applyQuaternion(inverse)
      .divide(inertia)
      .applyQuaternion(quaternion);
  }

  // Where float k is, in arm from the center of mass and in the fluid.
  function place(k) {
    arm.copy(points[k]).applyQuaternion(quaternion);
    return [middle.x + arm.x, middle.z + arm.z];
  }

  // Each float is lifted along the slope of the water it lies in, and feels
  // drag at its own velocity.
  function integrate(dt, acceleration) {
    force.set(acceleration.x, -gravity, acceleration.z);
    torque.set(0, 0, 0);
    inverse.copy(quaternion).invert();
    offset.copy(center).applyQuaternion(quaternion);
    middle.addVectors(position, offset);
    for (let k = 0; k < floats.length; k++) {
      const radius = floats[k][3];
      const [x, z] = place(k);
      const height = fluid.surfaceHeight(x, z);
      const wet =
        displaced(radius, height - (middle.y + arm.y - radius)) / restVolume;
      if (wet === 0) continue;
      speed.crossVectors(spin, arm).add(velocity);
      fluid.velocityAt(x, z, current);
      const dx = current.x - speed.x;
      const dz = current.y - speed.z;
      const drag =
        (floats[k][4] ?? 1) * wet * (0.24 + 2.8 * Math.hypot(dx, dz));
      // It rises and falls with the water around it.
      push.set(dx * drag, 5 * wet * (rises[k] - speed.y), dz * drag);
      // Implicit drag accounts for how quickly an off-center impulse spins the body.
      const mobility = 1 + arm.lengthSq() / inertia.x;
      const dragStep = dt / (1 + dt * mobility * Math.max(drag, 5 * wet));
      velocity.addScaledVector(push, dragStep);
      spin.addScaledVector(
        angularResponse(moment.crossVectors(arm, push)),
        dragStep,
      );
      // The water presses along the slope of its surface: a floating thing
      // slides down a wave as the water under it does.
      const lift = wet * gravity;
      const slopeX =
        (fluid.surfaceHeight(x + reach, z) -
          fluid.surfaceHeight(x - reach, z)) /
        (2 * reach);
      const slopeZ =
        (fluid.surfaceHeight(x, z + reach) -
          fluid.surfaceHeight(x, z - reach)) /
        (2 * reach);
      push.set(
        -lift * Math.max(-steepest, Math.min(steepest, slopeX)),
        lift,
        -lift * Math.max(-steepest, Math.min(steepest, slopeZ)),
      );
      force.add(push);
      torque.add(moment.crossVectors(arm, push));
    }
    velocity.addScaledVector(force, dt);
    middle.addScaledVector(velocity, dt);

    spin.addScaledVector(angularResponse(torque), dt);
    const rate = spin.length();
    if (rate > 0)
      object.rotateOnWorldAxis(arm.copy(spin).divideScalar(rate), rate * dt);
    position.copy(middle).sub(offset.copy(center).applyQuaternion(quaternion));
  }

  // Keep a bumper off the walls.
  function slide([alongX, alongZ, radius]) {
    arm.set(alongX, 0, alongZ).applyQuaternion(quaternion);
    const x = position.x + arm.x;
    const z = position.z + arm.z;
    const wall = fluid.walls.segments;
    let best = radius * radius;
    let hit = -1;
    let along = 0;
    for (let i = 0; i < wall.length; i += 8) {
      const dx = wall[i + 4] - wall[i];
      const dz = wall[i + 5] - wall[i + 1];
      const ax = x - wall[i];
      const az = z - wall[i + 1];
      const t = Math.max(
        0,
        Math.min(1, (ax * dx + az * dz) / (dx * dx + dz * dz)),
      );
      const squared = (ax - t * dx) ** 2 + (az - t * dz) ** 2;
      if (squared < best) {
        best = squared;
        hit = i;
        along = t;
      }
    }
    if (hit < 0) return;
    const nx = wall[hit + 2] + along * (wall[hit + 6] - wall[hit + 2]);
    const nz = wall[hit + 3] + along * (wall[hit + 7] - wall[hit + 3]);
    const length = Math.hypot(nx, nz);
    const overlap = (radius - Math.sqrt(best)) / length;
    position.x -= overlap * nx;
    position.z -= overlap * nz;

    const lever = (arm.z - offset.z) * nx - (arm.x - offset.x) * nz;
    const into = velocity.x * nx + velocity.z * nz + spin.y * lever;
    const impulse =
      Math.max(0, into) / (length * length + (lever * lever) / inertia.y);
    velocity.x -= impulse * nx;
    velocity.z -= impulse * nz;
    spin.y -= (impulse * lever) / inertia.y;
  }

  // Look at the water: how fast it rises at every float and around the
  // object, and what the object does to it. seconds is the time since the
  // last look, or nothing at the first one.
  function sound(seconds) {
    offset.copy(center).applyQuaternion(quaternion);
    middle.addVectors(position, offset);
    let level = 0;
    for (let k = 0; k < 4; k++)
      level +=
        fluid.surfaceHeight(
          position.x + girth * Math.cos((k * Math.PI) / 2),
          position.z + girth * Math.sin((k * Math.PI) / 2),
        ) / 4;
    swell =
      seconds > 0 ? Math.max(-3, Math.min(3, (level - around) / seconds)) : 0;
    around = level;
    for (let k = 0; k < floats.length; k++) {
      const radius = floats[k][3];
      const [x, z] = place(k);
      const height = fluid.surfaceHeight(x, z);
      rises[k] =
        seconds > 0
          ? Math.max(-3, Math.min(3, (height - heights[k]) / seconds))
          : 0;
      heights[k] = height;
      const under = Math.max(
        0,
        Math.min(2 * radius, height - (middle.y + arm.y - radius)),
      );
      if (!(wake * seconds > 0) || under === 0) continue;
      // Half the width of the float at the surface.
      const half = Math.sqrt(under * (2 * radius - under));
      speed.crossVectors(spin, arm).add(velocity);
      fluid.displace(
        x,
        z,
        1.5 * radius,
        wake * seconds * Math.PI * half * half * (swell - speed.y),
      );
      fluid.velocityAt(x, z, current);
      const dx = speed.x - current.x;
      const dz = speed.z - current.y;
      const through = Math.hypot(dx, dz);
      if (through < 1e-3) continue;
      const bow = wake * seconds * (4 / 3) * under * half * through;
      const ahead = radius / through;
      fluid.displace(x + dx * ahead, z + dz * ahead, radius, bow);
      fluid.displace(x - dx * ahead, z - dz * ahead, radius, -bow);
    }
  }

  function reset() {
    velocity.set(0, 0, 0);
    spin.set(0, 0, 0);
    position.set(0, fluid.surfaceHeight(0, 0), 0);
    quaternion.identity();
    sound(0);
  }
  reset();

  return {
    object,
    reset,
    update(seconds, acceleration) {
      if (!(seconds > 0)) return;
      sound(seconds);
      const steps = Math.ceil(seconds * 90);
      for (let i = 0; i < steps; i++) {
        integrate(seconds / steps, acceleration);
        for (const bumper of bumpers) slide(bumper);
      }
    },
  };
}
