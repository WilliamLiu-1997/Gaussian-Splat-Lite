import { MathUtils } from "three";

// How a walking person's head moves, after willeastcott/splat-walk. Metres, degrees and
// seconds; gait amplitudes are those at walking speed and grow with speed.
// The gait amplitudes are half of splat-walk's.

// Steps per second: 1.8 at 2.5 m/s, 2.6 when running at 5 m/s.
const cadence = (speed) => 1 + 0.32 * speed;
const bob = 0.018;
const sway = 0.012;
const surge = 0.003;
// One leg pushes a little harder, and no two steps are quite alike.
const unevenStep = 0.065;
const stepVariation = 0.12;
// A soft dip about 50 ms after each heel strike.
const heelDip = 0.0016;
const heelJolt = 0.24;
const trunkTwist = 0.45;
const stepNod = 0.45;
const stepRoll = 0.3;
// The gait fades in as the walker sets off and out over the last step, however quickly the body
// itself starts or stops.
const gaitRise = 0.15;
const gaitFade = 0.35;
// Landing: the head nods down with the knees, degrees per metre they bend, eased in and out by
// a softer spring than the knees' so the nod does not jolt.
const landingNod = 42;
const nodStiffness = 12;
// Standing still: breathing and balance.
const breath = 0.0035;
const breathRate = 0.24;
const standSway = 0.006;
// Slow wander of the head, as [lateral, vertical, forward] metres and [yaw, pitch, roll] degrees.
const drift = [0.007, 0.006, 0.005];
const wander = [0.65, 0.5, 0.45];
// Now and then the head shifts a little without thinking: a small random move in [yaw, pitch,
// roll] degrees every so many seconds, eased in by a spring.
const fidget = [0.8, 0.5, 0.3];
const fidgetInterval = [0.6, 2.2];
const fidgetFrequency = 5;
const fidgetDamping = 0.75;

// The head follows where the mouse points through a damped spring, so turns start and settle
// softly.
const turnTime = 0.12;
const turnDamping = 0.85;
// A turning head rolls into the turn and dips; held to one side of the body it stays tilted.
const turnLean = 0.018;
const maxLean = 0.8;
const turnDip = 0.01;
const maxDip = 0.5;
const heldTilt = 0.03;
const maxTilt = 0.9;
const bodyLag = 0.6;
const substepRate = 240;

const { DEG2RAD, RAD2DEG, clamp } = MathUtils;

/** Smooth noise in about [-1, 1]: three octaves of value noise. */
function createNoise(seed) {
  const values = new Float32Array(256);
  let state = seed;
  for (let i = 0; i < values.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    values[i] = (state / 4294967296) * 2 - 1;
  }
  const at = (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const a = values[i & 255];
    return (
      a + (values[(i + 1) & 255] - a) * f * f * f * (f * (f * 6 - 15) + 10)
    );
  };
  return (x) =>
    (at(x) + 0.5 * at(2.03 * x + 31.7) + 0.25 * at(4.06 * x + 63.4)) / 1.75;
}

/**
 * Places the camera on a walking body: gait bob, sway and twist, breathing while standing,
 * and a head that turns towards `look` (radians) through a spring. `onStep(speed, foot)`
 * hears each heel strike with the stride's speed in m/s and which foot (0 or 1) it is.
 */
export function createHead(
  camera,
  look,
  { metre: initialMetre, walkSpeed, eyeHeight, onStep },
) {
  let metre = initialMetre;
  const noise = Array.from({ length: 10 }, (_, i) => createNoise(679 + i));
  let time = 0;
  let phase = 0;
  let footing = 1;
  let wasGrounded = true;
  let nod = 0;
  let nodSpeed = 0;
  const fidgetTarget = [0, 0, 0];
  const fidgetPose = [0, 0, 0];
  const fidgetSpeed = [0, 0, 0];
  let nextFidget = 0;
  let pace = 0;
  let stepRate = cadence(0);
  let strideSpeed = 0;
  const omega = 2.6 / turnTime;
  // Degrees: the head and its spring speed.
  let headYaw = 0;
  let headPitch = 0;
  let headYawSpeed = 0;
  let headPitchSpeed = 0;
  let bodyYaw = 0;

  function reset() {
    headYaw = bodyYaw = look.yaw * RAD2DEG;
    headPitch = look.pitch * RAD2DEG;
    headYawSpeed = headPitchSpeed = 0;
    time = phase = 0;
    footing = 1;
    wasGrounded = true;
    nod = nodSpeed = 0;
    nextFidget = 0;
    for (let i = 0; i < 3; i++)
      fidgetTarget[i] = fidgetPose[i] = fidgetSpeed[i] = 0;
    pace = 0;
  }

  function step(dt, speed, grounded, knee) {
    time += dt;
    if (grounded) {
      const before = phase;
      if (speed > 0.05) {
        stepRate = cadence(speed) * (1 + 0.03 * noise[8](time * 0.45));
        strideSpeed = speed;
        phase += stepRate * dt;
      } else {
        // Finish the last step at the pace it was taken.
        phase += Math.min(Math.ceil(phase) - phase, stepRate * dt);
      }
      // Integer phases are heel strikes.
      if (Math.floor(phase) > Math.floor(before))
        onStep?.(strideSpeed, Math.floor(phase) & 1);
    }
    const target = (speed / walkSpeed) ** 0.5;
    pace +=
      (target - pace) *
      (1 - Math.exp(-dt / (target > pace ? gaitRise : gaitFade)));
    footing += ((grounded ? 1 : 0) - footing) * Math.min(1, 10 * dt);
    nodSpeed +=
      (nodStiffness * nodStiffness * (knee - nod) -
        2 * nodStiffness * nodSpeed) *
      dt;
    nod += nodSpeed * dt;

    if (time >= nextFidget) {
      for (let i = 0; i < 3; i++)
        fidgetTarget[i] = (Math.random() * 2 - 1) * fidget[i];
      nextFidget = time + MathUtils.lerp(...fidgetInterval, Math.random());
    }
    for (let i = 0; i < 3; i++) {
      fidgetSpeed[i] +=
        (fidgetFrequency * fidgetFrequency * (fidgetTarget[i] - fidgetPose[i]) -
          2 * fidgetDamping * fidgetFrequency * fidgetSpeed[i]) *
        dt;
      fidgetPose[i] += fidgetSpeed[i] * dt;
    }

    const aimYaw = look.yaw * RAD2DEG;
    const aimPitch = look.pitch * RAD2DEG;
    headYawSpeed +=
      (omega * omega * (aimYaw - headYaw) -
        2 * turnDamping * omega * headYawSpeed) *
      dt;
    headPitchSpeed +=
      (omega * omega * (aimPitch - headPitch) -
        2 * turnDamping * omega * headPitchSpeed) *
      dt;
    headYaw += headYawSpeed * dt;
    headPitch += headPitchSpeed * dt;
    bodyYaw += (headYaw - bodyYaw) * (1 - Math.exp(-dt / bodyLag));
  }

  /**
   * @param {number} dt - seconds since the last frame
   * @param {Vector3} feet - world position of the feet
   * @param {number} speed - horizontal speed in m/s
   * @param {boolean} grounded - whether the feet are on the ground
   * @param {number} lift - extra eye height in world units: easing over a step, crouching to jump
   * @param {number} knee - how far the knees have bent on landing, in world units (negative)
   */
  function update(dt, feet, speed, grounded, lift, knee) {
    // Touching down is a heel strike: the gait picks up from the landing foot.
    if (grounded && !wasGrounded) phase = Math.ceil(phase);
    wasGrounded = grounded;
    const count = Math.ceil(dt * substepRate);
    for (let i = 0; i < count; i++) step(dt / count, speed, grounded, knee);

    const gait = pace * footing;
    const still = Math.max(0, 1 - gait);
    const p = phase;
    // Integer phases are heel strikes, where the bob bottoms out.
    const uneven =
      (1 + unevenStep * Math.cos(Math.PI * p)) *
      (1 + stepVariation * noise[9](p * 0.9 + 40));
    const sinceStrike = (p - Math.floor(p)) / cadence(speed) / 0.05;
    const shock =
      gait * sinceStrike * sinceStrike * Math.exp(2 * (1 - sinceStrike));

    const lateral =
      gait * sway * Math.sin(Math.PI * p) +
      standSway * still * noise[6](time * 0.35) +
      drift[0] * noise[0](time * 0.45);
    const vertical =
      -gait *
        bob *
        uneven *
        (Math.cos(2 * Math.PI * p) + 0.16 * Math.cos(4 * Math.PI * p + 0.6)) +
      breath * still * Math.sin(2 * Math.PI * breathRate * time + 0.4) +
      drift[1] * noise[1](time * 0.5) -
      heelDip * shock;
    const forward =
      gait * surge * Math.sin(2 * Math.PI * p) +
      drift[2] * noise[2](time * 0.4);

    const lean = clamp(headYawSpeed * turnLean, -maxLean, maxLean);
    const tilt = clamp((headYaw - bodyYaw) * heldTilt, -maxTilt, maxTilt);
    const dip = Math.min(maxDip, Math.abs(headYawSpeed) * turnDip);
    const yawOut =
      headYaw +
      gait * trunkTwist * Math.sin(Math.PI * p - 0.9) +
      wander[0] * noise[3](time * 0.32) +
      0.1 * wander[0] * noise[3](time * 4.7 + 100) +
      fidgetPose[0];
    const pitchOut =
      headPitch +
      gait * stepNod * Math.sin(2 * Math.PI * p - 0.7) +
      wander[1] * noise[4](time * 0.38) +
      0.1 * wander[1] * noise[4](time * 5.3 + 100) +
      fidgetPose[1] -
      heelJolt * shock +
      (nod / metre) * landingNod -
      dip;
    const rollOut =
      gait * stepRoll * Math.sin(Math.PI * p + 0.3) +
      wander[2] * noise[5](time * 0.27) +
      0.1 * wander[2] * noise[5](time * 4.1 + 100) +
      fidgetPose[2] +
      lean +
      tilt;

    const sin = Math.sin(bodyYaw * DEG2RAD);
    const cos = Math.cos(bodyYaw * DEG2RAD);
    camera.position.set(
      feet.x + (lateral * cos - forward * sin) * metre,
      feet.y + (eyeHeight + vertical) * metre + lift + knee,
      feet.z - (lateral * sin + forward * cos) * metre,
    );
    camera.rotation.set(
      pitchOut * DEG2RAD,
      yawOut * DEG2RAD,
      rollOut * DEG2RAD,
      "YXZ",
    );
  }

  function setMetre(value) {
    nod *= value / metre;
    nodSpeed *= value / metre;
    metre = value;
  }

  return { reset, update, setMetre };
}
