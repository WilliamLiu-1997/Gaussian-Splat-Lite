import { MathUtils, Vector3 } from "three";

const { clamp, damp, smoothstep } = MathUtils;
const { atan, cos, exp, hypot, max, min, sin, tan } = Math;
const gravity = 9.8,
  skim = 1.9,
  lean = 1.12;
export const startHeight = 3.4,
  ceiling = 100;

// Set off into the sunrise.
export const start = 2.78;

/** A critically damped spring, exact for any time step. */
export function createSpring(rate) {
  const spring = {
    value: 0,
    speed: 0,
    reset(value = 0) {
      spring.value = value;
      spring.speed = 0;
    },
    update(target, dt) {
      const offset = spring.value - target;
      const push = (spring.speed + rate * offset) * dt;
      const decay = exp(-rate * dt);
      spring.value = target + (offset + push) * decay;
      spring.speed = (spring.speed - rate * push) * decay;
      return spring.value;
    },
  };
  return spring;
}

/**
 * Fly like a gull: roll into a turn and let the bank pull the bird round,
 * trade height for speed, and pull up before the ground.
 */
export function createFlight(at, cruise) {
  const position = new Vector3();
  const bank = createSpring(7.5),
    pitch = createSpring(6);
  const state = { position };
  let yaw = 0,
    speed = 0,
    thrust = 0;

  function slope(ground, reach) {
    const x = position.x - sin(yaw) * reach,
      z = position.z - cos(yaw) * reach;
    return (at(x, z) - ground) / reach;
  }

  function update(dt, { turn, lift, fast }) {
    const pace = cruise.valueAsNumber;
    thrust = damp(thrust, fast ? 1 : 0, fast ? 6 : 2.5, dt);
    speed = damp(speed, pace * (fast ? 2.4 : 1), fast ? 3 : 1.2, dt);
    speed = max(pace * 0.6, speed - gravity * sin(pitch.value) * 1.1 * dt);

    bank.update(turn * lean, dt);
    const yawRate = (gravity * tan(bank.value)) / (0.32 * speed + 8.2);
    yaw -= yawRate * dt;

    // Low flight follows the land. Higher up, the path is independent of it.
    const ground = at(position.x, position.z);
    const height = position.y - ground;
    const reach = max(4, speed * 0.4);
    const rise = slope(ground, reach),
      beyond = slope(ground, reach * 2);
    const near = 1 - smoothstep(height, 4, 24);
    const wanted =
      tan(lift * (lift > 0 ? 0.82 : 0.78)) + near * (rise + beyond) * 0.5;
    const room = speed * 0.42;
    const low = skim + 0.36 * bank.value * bank.value;
    const path = clamp(
      wanted,
      max(rise, beyond) + (low - height) / room,
      (ceiling - height) / room,
    );
    pitch.update(atan(path), dt);

    const travel = speed * dt,
      forward = travel * cos(pitch.value);
    position.x -= forward * sin(yaw);
    position.z -= forward * cos(yaw);
    const land = at(position.x, position.z);
    position.y = max(
      land + skim * 0.85,
      min(land + ceiling, position.y + travel * sin(pitch.value)),
    );

    const pull = (speed * pitch.speed) / gravity;
    return Object.assign(state, {
      yaw,
      climb: pitch.value,
      bank: bank.value,
      roll: bank.speed,
      turn: bank.value / lean,
      load: clamp(hypot(1, (speed * yawRate) / gravity) + pull, -0.5, 4),
      thrust,
      speed,
      forward,
      height: position.y - land,
    });
  }

  function reset() {
    yaw = start;
    thrust = 0;
    speed = cruise.valueAsNumber;
    bank.reset();
    pitch.reset();
    position.set(0, at(0, 0) + startHeight, 0);
  }

  return { position, update, reset };
}
