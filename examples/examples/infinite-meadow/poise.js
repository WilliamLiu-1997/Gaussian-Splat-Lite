import { MathUtils } from "three";
import { random } from "../storm-meadow/splats.js";
import { createSpring } from "./flight.js";
import { buffet } from "./stroke.js";

const { damp } = MathUtils;
const { max, min } = Math;

/**
 * What a bird does besides beating its wings: it drifts and tilts on uneven
 * air, and turns its head in quick glances that it then holds.
 */
export function createPoise() {
  const rand = random(5521);
  const x = createSpring(1.3),
    y = createSpring(1.5),
    yaw = createSpring(16),
    pitch = createSpring(16);
  let time = 0,
    hold = 2,
    aside = 0,
    below = 0,
    calm = 1;
  const poise = {};

  function update(dt, { bank, height }) {
    time += dt;
    // Less room to drift in a hard turn or close to the ground.
    calm = damp(calm, 1 - 0.7 * min(1, max(bank, -bank)), 3, dt);
    const roll = calm * buffet(time * 0.42, 9);
    x.update(0.36 * roll, dt);
    y.update(calm * 0.3 * buffet(time * 0.36, 27) * min(1, height / 4), dt);

    hold -= dt;
    if (hold < 0) {
      const ahead = rand() < 0.45;
      hold = ahead ? 1.2 + 3 * rand() : 0.5 + 1.3 * rand();
      aside = ahead ? 0.08 * (rand() - 0.5) : 1.1 * (rand() - 0.5);
      below = ahead ? 0 : -0.3 * rand();
    }
    return Object.assign(poise, {
      x: x.value,
      y: y.value,
      roll: 0.13 * roll + 0.03 * buffet(time * 1.7, 31),
      yaw: yaw.update(aside, dt),
      pitch: pitch.update(below, dt),
    });
  }
  return { update };
}
