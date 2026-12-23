import { MathUtils } from "three";
import {
  ceiling,
  createFlight,
  createSpring,
  start,
  startHeight,
} from "./flight.js";
import { flightInput } from "./flightInput.js";
import { lookInput } from "./lookInput.js";
import { preset } from "./preset.js";

const { clamp, damp, lerp, smoothstep } = MathUtils;
const { cos, max, sin } = Math;
const field = 52;

/** Fly the bird and follow it with a camera on a loose boom. */
export function createView(camera, viewport, at, cruise, bird) {
  const input = flightInput(viewport);
  const look = lookInput(viewport);
  const flight = createFlight(at, cruise);
  const { position } = flight;
  const eye = camera.position;
  const heading = createSpring(6.5),
    tilt = createSpring(7),
    roll = createSpring(5),
    boom = createSpring(4),
    clearance = createSpring(9);
  let pace, altitude, grassCount;

  function follow(dt, { yaw, climb, bank, thrust, speed }) {
    // The boom swings wide in a turn, and the view leads into it.
    heading.update(yaw, dt);
    // Stay above the bird's back when it dives.
    tilt.update(climb * (climb > 0 ? 0.6 : 0.92), dt);
    roll.update(bank * 0.24, dt);
    pace = damp(pace, speed, 1.6, dt);
    const surge = clamp((speed - pace) * 0.05, -0.5, 0.7);
    boom.update(look.distance * (1 + 0.04 * thrust) + surge, dt);

    const range = max(boom.value, (0.8 * boom.value) / camera.aspect);
    const direction = heading.value + look.yaw,
      pitch = clamp(tilt.value + look.pitch - 0.2, -1.45, 1.2);
    eye.set(
      position.x + range * sin(direction) * cos(pitch),
      position.y - range * sin(pitch),
      position.z + range * cos(direction) * cos(pitch),
    );
    const floor = at(eye.x, eye.z);
    eye.y += clearance.update(max(0, floor + 1.7 - eye.y), dt);
    eye.y = clamp(eye.y, floor + 1.2, max(position.y, floor + ceiling));
    altitude = eye.y - floor;

    const lead = (yaw - heading.value) * 0.55 * look.ahead;
    camera.rotation.set(
      pitch + 0.115 * look.ahead,
      direction + lead,
      -roll.value * look.ahead,
      "YXZ",
    );
    camera.fov = field + 7 * thrust + clamp((speed - 18) * 0.08, -1.5, 2);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function update(dt) {
    look.update(dt);
    const state = flight.update(dt, input.read(dt));
    const rise = clamp(
      (state.height - startHeight) / (ceiling - startHeight),
      0,
      1,
    );
    grassCount = Math.round(rise * preset.highGrass);
    bird.body.position.copy(position);
    follow(dt, state);
    bird.fly(dt, state, eye);
  }

  function reset() {
    input.reset();
    look.reset();
    flight.reset();
    bird.reset();
    for (const spring of [tilt, roll, clearance]) spring.reset();
    heading.reset(start);
    boom.reset(look.distance);
    pace = cruise.valueAsNumber;
    update(0);
  }
  reset();

  return {
    update,
    reset,
    get grassCount() {
      return grassCount;
    },
    get horizon() {
      return (
        lerp(320, 768, smoothstep(altitude, 1.5, 20)) +
        (preset.horizon - 768) * smoothstep(altitude, 20, ceiling)
      );
    },
    get distance() {
      return eye.distanceTo(position);
    },
    dispose() {
      input.dispose();
      look.dispose();
    },
  };
}
