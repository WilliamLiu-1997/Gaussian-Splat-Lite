import { MathUtils } from "three";
import { random } from "../storm-meadow/splats.js";

const { cos, floor, max, min, PI, sin } = Math;
const { damp, lerp, smoothstep } = MathUtils;

/** Smooth aperiodic noise from -1 to 1, like the air a bird rides on. */
export function buffet(time, seed) {
  const octave = (t, k) => {
    const cell = floor(t),
      f = t - cell;
    const at = (n) => {
      const v = sin(n * 127.1 + k * 311.7) * 43758.5453;
      return 2 * (v - floor(v)) - 1;
    };
    return lerp(at(cell), at(cell + 1), f * f * f * (f * (6 * f - 15) + 10));
  };
  return 0.7 * octave(time, seed) + 0.3 * octave(time * 2.7, seed + 7);
}

/** Deep, unhurried wing beats between long glides on arched wings. */
export function createStroke() {
  const rand = random(3091);
  let time = 0,
    cycle = 0,
    beats = 0,
    glide = 1.6,
    rate = 2.9,
    depth = 1,
    effort = 0;
  let tuck = 0,
    flare = 0,
    work = 0;
  const wings = [{}, {}];
  const stroke = { wings, effort: 0, angle: 0, down: 0 };

  function beat(dt, { thrust, climb }) {
    const need = max(thrust, smoothstep(climb, 0.05, 0.42));
    work = damp(work, need, 3, dt);
    glide -= dt;
    if (need > 0.4) glide = min(glide, 0);
    if (!beats && glide <= 0 && climb > -0.16) {
      beats = 5 + floor(rand() * 7);
      cycle = 0;
      depth = 0.8;
    }
    if (beats) {
      cycle += dt * (rate + 1.25 * work);
      if (cycle >= 1) {
        cycle -= 1;
        beats--;
        // No two beats are alike.
        depth = 0.88 + 0.22 * rand();
        rate += (2.9 - rate) * 0.4 + (rand() - 0.5) * 0.3;
        if (need > 0.4) beats = max(beats, 2);
        if (!beats) glide = 1.4 + 3.2 * rand();
      }
    }
    // Ease into a bout and settle out of its last upstroke into the glide.
    const envelope = beats === 1 ? 1 - smoothstep(cycle, 0.45, 1) : 1;
    const strength = depth * (0.66 + 0.34 * work) * envelope;
    effort = damp(effort, beats ? strength : 0, beats ? 6 : 5, dt);
  }

  function update(dt, flight) {
    const { climb, bank, roll, thrust, load } = flight;
    time += dt;
    beat(dt, flight);
    // The downstroke takes a little longer than the recovery.
    const angle = 2 * PI * cycle - 0.16 * sin(2 * PI * cycle);
    const dive = smoothstep(-climb, 0.16, 0.8);
    tuck = damp(tuck, max(dive, 0.25 * thrust), 3.5, dt);
    flare = damp(flare, smoothstep(load, 1.3, 2.8), 4.5, dt);
    const e = effort * (1 - 0.92 * dive);
    const mixed = (still, beating) => lerp(still, beating, min(1, e * 1.3));

    for (const [i, side] of [-1, 1].entries()) {
      const wing = wings[i];
      // Each wing trims itself to the air. The inner one draws in on a turn.
      const inside = max(0, side * bank);
      const trim = buffet(time * 0.9, side + 3);
      const aileron = side * roll * 0.05;
      // The two wings never beat quite alike.
      const own = angle + 0.2 * buffet(time * 0.8, side + 53),
        swing = 1 + 0.12 * buffet(time * 1.1, side + 41);
      const down = max(0, sin(own)),
        up = max(0, -sin(own - 0.1)) ** 1.3;
      // The hand trails the arm: it hangs while the arm rises, then flicks up.
      const hang = max(0, cos(own - 4.4)) ** 1.5;
      wing.lift =
        mixed(0.19 - 0.06 * tuck + 0.045 * trim, 0.24) +
        0.66 * e * swing * cos(own);
      wing.droop =
        mixed(-0.33 + 0.14 * flare - 0.05 * trim, -0.2) +
        e * (0.24 * down - 0.8 * hang) -
        aileron;
      wing.extend =
        mixed(
          lerp(0.93, 0.36, tuck) +
            0.07 * flare +
            0.05 * buffet(time * 0.7, side + 11),
          0.99,
        ) -
        0.52 * e * up -
        0.1 * inside * (1 - e);
      wing.reach =
        mixed(0.05 - 0.12 * tuck + 0.09 * flare, 0.02) -
        0.24 * e * cos(own - 0.3);
      wing.pitch = 0.045 + 0.05 * flare + e * (0.17 * up - 0.1 * down);
      wing.twist =
        mixed(-0.03 + 0.05 * buffet(time * 1.3, side + 19), -0.04) +
        e * (0.4 * up - 0.27 * down) -
        1.3 * aileron;
      wing.load = mixed(0.3 * load, 0.16) + e * (1.05 * down - 0.5 * up);
    }
    return Object.assign(stroke, {
      effort: e,
      angle,
      down: e * max(0, sin(angle)),
      flare,
      tuck,
      time,
    });
  }
  return { update };
}
