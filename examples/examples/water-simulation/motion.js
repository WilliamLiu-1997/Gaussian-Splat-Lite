import { Box2, MathUtils, Vector2, Vector3 } from "three";

// How long the set of sea waves lasts that swell() sends, and how hard it
// rolls.
const swellTime = 3;
const swellStrength = 0.8;
// How hard sea waves roll that the slowest stroke sends, and how much harder
// per unit of its speed.
const swellOfStroke = 0.3;
const swellPerStroke = 0.14;
// However fast a hand takes the container, its water feels it go no faster
// than this: faster, it would run up the walls to their top.
const dragSpeed = 1;
const anywhere = new Box2(
  new Vector2(Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY),
  new Vector2(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY),
);

// Everything that sets the water in motion: the container that carries it,
// and sea waves that roll through it. area is where the container may stand:
// a Box2 of X and Z.
export function createMotion(vessel, fluid, area = anywhere) {
  const shakeCenter = new Vector2();
  const previous = new Vector2();
  const velocity = new Vector2();
  const travel = new Vector2();
  const acceleration = new Vector3();
  // The way sea waves run, how hard they are asked to roll, from 0 to 1, and
  // how hard they roll now.
  const heading = new Vector2(0.86, 0.5);
  const swell = { x: 0, z: 0 };
  let asked = 0;
  let rolling = 0;
  const forces = { swell: undefined };
  let shakeTime;
  let swellAge;
  // The place of the hand that sends sea waves while it is held, where it
  // was a frame ago, and how fast it goes.
  let sweep;
  let swept;
  const stroke = { x: 0, z: 0 };
  function roll(x, z) {
    asked = Math.min(1, Math.hypot(x, z));
    if (asked > 0) heading.set(x, z).normalize();
  }
  return {
    // Put the container at a place, or as near to it as area allows.
    moveTo(x, z) {
      shakeTime = undefined;
      vessel.position.set(
        MathUtils.clamp(x, area.min.x, area.max.x),
        0,
        MathUtils.clamp(z, area.min.y, area.max.y),
      );
    },
    shake() {
      shakeCenter.set(vessel.position.x, vessel.position.z);
      shakeTime = 0;
    },
    // Send a set of sea waves the way that the last ones ran.
    swell() {
      swellAge = 0;
    },
    // Send sea waves the way of (x, z) in the world, as hard as that vector is
    // long, up to 1; (0, 0) stops them.
    roll,
    // Send sea waves with a hand at a place in the world. They run the way of
    // each stroke, the harder the faster it is, and keep coming for as long as
    // the hand is held: until release().
    sweep(x, z) {
      sweep = { x, z };
      swept ??= sweep;
    },
    release() {
      if (sweep) asked = 0;
      sweep = swept = undefined;
      stroke.x = stroke.z = 0;
    },
    reset() {
      shakeTime = swellAge = sweep = swept = undefined;
      stroke.x = stroke.z = asked = rolling = 0;
      previous.set(0, 0);
      velocity.set(0, 0);
      vessel.position.set(0, 0, 0);
      fluid.reset();
    },
    update(seconds) {
      if (seconds <= 0) return;
      const vx = velocity.x;
      const vz = velocity.y;
      if (shakeTime === undefined) {
        // Follow the grabbed container's actual travel, without its jitter.
        travel
          .set(vessel.position.x - previous.x, vessel.position.z - previous.y)
          .divideScalar(seconds)
          .clampLength(0, dragSpeed);
        const follow = 1 - Math.exp(-22 * seconds);
        velocity.x += follow * (travel.x - vx);
        velocity.y += follow * (travel.y - vz);
      } else {
        const steps = Math.ceil(seconds / 0.004);
        const dt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          shakeTime = Math.min(1, shakeTime + dt);
          const envelope = Math.sin(Math.PI * shakeTime) ** 2;
          const x = shakeCenter.x + 0.4 * envelope * Math.sin(13 * shakeTime);
          const z = shakeCenter.y + 0.3 * envelope * Math.cos(9 * shakeTime);
          velocity.x +=
            dt *
            MathUtils.clamp(
              225 * (x - vessel.position.x) - 29 * velocity.x,
              -6.5,
              6.5,
            );
          velocity.y +=
            dt *
            MathUtils.clamp(
              225 * (z - vessel.position.z) - 29 * velocity.y,
              -6.5,
              6.5,
            );
          vessel.position.x += velocity.x * dt;
          vessel.position.z += velocity.y * dt;
        }
      }

      if (sweep) {
        const follow = 1 - Math.exp(-seconds / 0.05);
        stroke.x += follow * ((sweep.x - swept.x) / seconds - stroke.x);
        stroke.z += follow * ((sweep.z - swept.z) / seconds - stroke.z);
        // A stroke sends the waves harder as it speeds up, or turns them.
        // While it slows down and while the hand rests, they keep coming.
        const speed = Math.hypot(stroke.x, stroke.z);
        const hard = Math.min(1, swellOfStroke + swellPerStroke * speed);
        const along = stroke.x * heading.x + stroke.z * heading.y;
        if (
          sweep !== swept &&
          speed > 0 &&
          (hard > asked || along < 0.5 * speed)
        )
          roll((stroke.x / speed) * hard, (stroke.z / speed) * hard);
        swept = sweep;
      }
      // A set of them swells and dies away.
      let set = 0;
      if (swellAge !== undefined) {
        swellAge += seconds;
        if (swellAge < swellTime)
          set =
            swellStrength *
            Math.min(1, 3 * Math.sin((Math.PI * swellAge) / swellTime));
        else swellAge = undefined;
      }
      rolling +=
        (1 - Math.exp(-4 * seconds)) * (Math.max(asked, set) - rolling);
      forces.swell = undefined;
      if (rolling > 0.01) {
        swell.x = heading.x * rolling;
        swell.z = heading.y * rolling;
        forces.swell = swell;
      }

      // In the container's own frame the water feels the opposite push.
      fluid.step(
        seconds,
        acceleration.set(
          (vx - velocity.x) / seconds,
          0,
          (vz - velocity.y) / seconds,
        ),
        forces,
      );
      previous.set(vessel.position.x, vessel.position.z);
      return acceleration;
    },
  };
}
