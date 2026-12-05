import { MathUtils, Vector2, Vector3 } from "three";
import { Capsule } from "three/addons/math/Capsule.js";
import { createHead } from "./head.js";

const baseEyeHeight = 1.6;
const bodyWidthScale = 0.5;
const baseWalkSpeed = 2.5;
const backwardScale = 0.65;
const sidewaysScale = 0.85;
// A jump pressed this soon after walking off an edge still bends the knees, but only kicks at air.
const coyoteTime = 0.1;
const jumpBufferTime = 0.15;
// Duration of the knee bend before take-off.
const windupTime = 0.1;
const gravity = 18;
const jumpHeight = 0.65;
// Holding Ctrl crouches: the eyes and the top of the body drop, walking slows and a jump from the
// crouch goes higher.
const crouchDrop = 0.55;
const crouchWalkScale = 0.5;
const crouchJumpHeight = 1;
// Leg springs while crouching or standing up, and while straightening in the push-off.
const crouchStiffness = 12;
const pushStiffness = 30;
// Standing up needs free space above the head across this share of the body's width, narrower
// than the body so a wall it leans on does not hold it down.
const headroomWidth = 0.7;
const kneeStiffness = 18;
const kneeGive = 0.6;
const stepSmoothing = 14;
const substepRate = 120;

export function walkerBody(eyeHeight) {
  const metre = eyeHeight / baseEyeHeight;
  return {
    metre,
    bodyHeight: 1.75 * metre,
    radius: 0.25 * metre * bodyWidthScale,
    stepHeight: 0.35 * metre,
  };
}

/**
 * First-person body on a voxel grid. A capsule that starts one step above the feet takes walls
 * and ceilings; samples below it hold the feet on the ground, so curbs and stairs are climbed
 * without a bump and the camera eases over the height change. The camera rides on a head
 * (head.js) that turns towards `input.look`.
 *
 * Holding `input.crouching` crouches, lowering the capsule top so the walker fits under low
 * ceilings; it stands up only where there is room, and crouches again on landing a jump.
 *
 * `events` hears the body, all optional: `step(speed, foot)` on each heel strike, `jump()`
 * at take-off and `land(impact)` on touching down; speeds in m/s.
 */
export function createWalker(
  camera,
  initialCollision,
  input,
  initialSpawn,
  events = {},
) {
  let collision = initialCollision;
  let spawn = initialSpawn;
  let body = walkerBody(spawn.eyeHeight);
  const footOffsets = [
    [0, 0],
    [0.7, 0],
    [-0.7, 0],
    [0, 0.7],
    [0, -0.7],
  ];
  const capsule = new Capsule(new Vector3(), new Vector3(), body.radius);
  const normal = new Vector3();
  const feet = new Vector3();
  const beforeCollision = new Vector3();
  let resting = false;
  const velocity = new Vector3();
  const wish = new Vector3();
  const axis = new Vector2();
  const head = createHead(camera, input.look, {
    metre: body.metre,
    walkSpeed: baseWalkSpeed,
    eyeHeight: baseEyeHeight,
    onStep: events.step,
  });
  let grounded = true;
  let airTime = 0;
  let jumpBuffer = 0;
  // Seconds into the knee bend before a jump, or -1 when not jumping.
  let windup = -1;
  // How far the walker crouches, 0 standing to 1 fully down.
  let crouch = 0;
  let crouchSpeed = 0;
  let crouchHeld = false;
  // From the knee bend to the landing the knees belong to the jump, which the head does not nod to.
  let leaping = false;
  let stepOffset = 0;
  let knee = 0;
  let kneeSpeed = 0;

  function reset() {
    resting = false;
    const { x, y, z } = spawn.target;
    const dx = x - spawn.position.x;
    const dz = z - spawn.position.z;
    input.look.yaw = Math.atan2(-dx, -dz);
    input.look.pitch = Math.atan2(
      y - spawn.position.y - spawn.eyeHeight,
      Math.hypot(dx, dz),
    );
    feet.copy(spawn.position);
    velocity.set(0, 0, 0);
    grounded = true;
    airTime = jumpBuffer = stepOffset = knee = kneeSpeed = 0;
    crouch = crouchSpeed = 0;
    windup = -1;
    leaping = false;
    head.reset();
    head.update(0, feet, 0, true, 0, 0);
  }

  function travel({ to, landing, ground, eye }) {
    resting = false;
    const ratio = to.scan.eyeHeight / spawn.eyeHeight;
    collision = to.collision;
    spawn = to.scan;
    body = walkerBody(spawn.eyeHeight);
    capsule.radius = body.radius;
    velocity.multiplyScalar(ratio);
    knee *= ratio;
    kneeSpeed *= ratio;
    feet.copy(landing);
    feet.y = grounded ? ground : Math.max(ground, landing.y);
    // Ease any difference between the two floors exactly as for a normal step.
    stepOffset = stepOffset * ratio + landing.y - feet.y;
    head.setMetre(body.metre);
    camera.position.copy(eye);
  }

  function readWish() {
    input.readMove(axis);
    const forward = -axis.y;
    const speed =
      (input.running ? 5 : baseWalkSpeed) *
      MathUtils.lerp(1, crouchWalkScale, MathUtils.clamp(crouch, 0, 1)) *
      body.metre;
    const ahead = forward * speed * (forward > 0 ? 1 : backwardScale);
    const side = axis.x * speed * sidewaysScale;
    const sin = Math.sin(input.look.yaw);
    const cos = Math.cos(input.look.yaw);
    wish.set(side * cos - ahead * sin, 0, -side * sin - ahead * cos);
  }

  function accelerate(dt) {
    const vx = velocity.x;
    const vz = velocity.z;
    if (grounded) {
      const speeding = wish.x * wish.x + wish.z * wish.z >= vx * vx + vz * vz;
      const rate = (speeding ? 25 : 30) * body.metre;
      const dx = wish.x - vx;
      const dz = wish.z - vz;
      const scale = Math.min(1, (rate * dt) / (Math.hypot(dx, dz) || 1));
      velocity.x += dx * scale;
      velocity.z += dz * scale;
      return;
    }
    // In the air only steer towards the wish, never brake.
    const wishSpeed = Math.hypot(wish.x, wish.z);
    if (wishSpeed === 0) return;
    const along = (vx * wish.x + vz * wish.z) / wishSpeed;
    const gain = Math.min(wishSpeed - along, 1.2 * body.metre * dt);
    if (gain <= 0) return;
    velocity.x += (wish.x / wishSpeed) * gain;
    velocity.z += (wish.z / wishSpeed) * gain;
  }

  function heightAt(level) {
    return body.bodyHeight - crouchDrop * level * body.metre;
  }

  function hasHeadroom(level) {
    return collision.hasClearance(
      feet.x,
      feet.z,
      feet.y + heightAt(crouch),
      feet.y + heightAt(level),
      body.radius * headroomWidth,
    );
  }

  function collide() {
    const top = heightAt(crouch) - body.radius;
    for (let i = 0; i < 3; i++) {
      capsule.start.set(feet.x, feet.y + body.stepHeight + body.radius, feet.z);
      capsule.end.set(feet.x, feet.y + top, feet.z);
      const hit = collision.capsuleIntersect(capsule);
      if (!hit) return;
      normal.copy(hit.normal);
      if (grounded) {
        // On the ground everything above the step is a wall: push sideways only.
        const across = Math.hypot(normal.x, normal.z);
        if (across < 1e-3) return;
        normal.set(normal.x / across, 0, normal.z / across);
        feet.addScaledVector(normal, hit.depth / across);
      } else {
        feet.addScaledVector(normal, hit.depth);
      }
      const into = velocity.dot(normal);
      if (into < 0) velocity.addScaledVector(normal, -into);
    }
  }

  function groundHeight() {
    const { stepHeight, metre, radius } = body;
    let support = Number.NEGATIVE_INFINITY;
    // Start just above the step so a ledge the capsule rests on is found too.
    const top = feet.y + stepHeight + 0.02 * metre;
    for (const [x, z] of footOffsets) {
      const height = collision.groundHeight(
        feet.x + x * radius,
        top,
        feet.z + z * radius,
        feet.y - stepHeight,
      );
      support = Math.max(support, height);
    }
    return support;
  }

  function settle() {
    const support = groundHeight();
    if (grounded) {
      if (feet.y - support > body.stepHeight) {
        grounded = false;
        return;
      }
    } else {
      if (velocity.y > 0 || feet.y > support) return;
      const impact = -velocity.y;
      events.land?.(impact / body.metre);
      kneeSpeed -= Math.min(impact * kneeGive, 12 * body.metre);
      velocity.y = 0;
      grounded = true;
      leaping = false;
    }
    stepOffset += feet.y - support;
    feet.y = support;
  }

  function substep(dt) {
    jumpBuffer -= dt;
    airTime = grounded ? 0 : airTime + dt;
    accelerate(dt);
    if (
      jumpBuffer > 0 &&
      windup < 0 &&
      airTime < coyoteTime &&
      velocity.y <= 0
    ) {
      jumpBuffer = 0;
      leaping = true;
      windup = 0;
    }
    if (windup >= 0) {
      windup = Math.min(windup + dt, windupTime);
      if (windup === windupTime) {
        windup = -1;
        // Off the edge by now, the feet have nothing to push from.
        if (grounded) takeOff();
      }
    }
    if (!grounded)
      velocity.y = Math.max(
        velocity.y - gravity * body.metre * dt,
        -20 * body.metre,
      );
    const still = grounded && velocity.lengthSq() === 0;
    if (!still || !resting) {
      beforeCollision.copy(feet);
      feet.addScaledVector(velocity, dt);
      collide();
      settle();
      resting = still && grounded && feet.equals(beforeCollision);
    }
    if (feet.y < collision.minY - body.bodyHeight) return reset();

    stepOffset *= Math.exp(-stepSmoothing * dt);
    // The legs straighten for the flight of a jump; otherwise the walker crouches while it is held.
    const flying = leaping && !grounded;
    const stiffness = flying ? pushStiffness : crouchStiffness;
    crouchSpeed +=
      (stiffness * stiffness * ((crouchHeld && !flying ? 1 : 0) - crouch) -
        2 * stiffness * crouchSpeed) *
      dt;
    const level = crouch + crouchSpeed * dt;
    // Under something low the walker stays down until it moves out from beneath it.
    if (level < crouch && !hasHeadroom(level)) crouchSpeed = 0;
    else crouch = level;
    if (windup >= 0) {
      // Ease down and arrive at rest, so the spring straightens the knees smoothly after take-off.
      const x = windup / windupTime;
      const windupDepth = 0.08 * body.metre;
      knee = -windupDepth * x * x * (3 - 2 * x);
      kneeSpeed = (-windupDepth * 6 * x * (1 - x)) / windupTime;
      return;
    }
    kneeSpeed -=
      (kneeStiffness * kneeStiffness * knee + 2 * kneeStiffness * kneeSpeed) *
      dt;
    knee += kneeSpeed * dt;
  }

  function takeOff() {
    const height = MathUtils.lerp(
      jumpHeight,
      crouchJumpHeight,
      MathUtils.clamp(crouch, 0, 1),
    );
    velocity.y = Math.sqrt(2 * gravity * height) * body.metre;
    grounded = false;
    airTime = coyoteTime;
    leaping = true;
    events.jump?.();
  }

  function update(elapsed) {
    const { metre } = body;
    // Keep collision steps well under the body radius even after a slow frame.
    const duration = Math.min(elapsed, 0.1);
    if (input.takeJump()) jumpBuffer = jumpBufferTime;
    crouchHeld = input.crouching;
    readWish();
    const count = Math.ceil(duration * substepRate);
    for (let i = 0; i < count; i++) substep(duration / count);
    if (Math.abs(stepOffset) < 1e-5 * metre) stepOffset = 0;
    if (Math.abs(knee) < 1e-5 * metre && Math.abs(kneeSpeed) < 1e-4 * metre)
      knee = kneeSpeed = 0;
    if (Math.abs(crouch) < 1e-4 && Math.abs(crouchSpeed) < 1e-3)
      crouch = crouchSpeed = 0;
    const speed = Math.hypot(velocity.x, velocity.z) / metre;
    head.update(
      duration,
      feet,
      speed,
      grounded,
      stepOffset + (leaping ? knee : 0) - crouchDrop * crouch * metre,
      leaping ? 0 : knee,
    );
  }

  reset();
  return { feet, reset, travel, update };
}
