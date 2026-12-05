import { MathUtils } from "three";
import { noise, tone } from "./synth.js";

const { smoothstep } = MathUtils;
const vary = (amount) => 1 + (Math.random() * 2 - 1) * amount;

/**
 * Footsteps on stone, a push-off for jumps and a two-footed landing, all synthesized.
 * The returned object is the walker's `events`.
 */
export function createWalkSounds(out) {
  function footfall(time, level, pan, weight, run) {
    const side = new StereoPannerNode(out.context, { pan });
    side.connect(out.near);
    // Heel: a low thump through the ground.
    tone(out, side, time, {
      frequency: 105 * weight * vary(0.08),
      to: 52 * weight,
      glide: 0.06,
      peak: 0.55 * level,
      attack: 0.003,
      decay: 0.14 - 0.05 * run,
    });
    // Sole on stone: a short gritty scuff, brighter when running.
    noise(out, side, time, {
      frequency: (1300 + 900 * run) * vary(0.2),
      Q: 0.8,
      peak: 0.32 * level,
      decay: 0.045 + 0.02 * run,
    });
    noise(out, side, time + 0.004, {
      filter: "highpass",
      frequency: 4200,
      Q: 0.7,
      peak: 0.09 * level,
      decay: 0.025,
    });
    // Rolling onto the toes.
    noise(out, side, time + (0.075 - 0.035 * run) * vary(0.15), {
      frequency: 2400 * vary(0.2),
      Q: 1.1,
      peak: 0.13 * level,
      decay: 0.035,
    });
  }

  return {
    step(speed, foot) {
      if (!out.running) return;
      const run = smoothstep(speed, 2.8, 4.6);
      const level =
        (0.16 + 0.18 * Math.min(1, speed / 2.5) + 0.14 * run) * vary(0.12);
      footfall(out.context.currentTime, level, foot ? 0.12 : -0.12, 1, run);
    },
    jump() {
      if (!out.running) return;
      const time = out.context.currentTime;
      footfall(time, 0.3, 0, 1.15, 1);
      // Air and clothes rushing as the body rises.
      noise(out, out.near, time + 0.03, {
        frequency: 350,
        to: 1600,
        glide: 0.22,
        Q: 1.4,
        peak: 0.09,
        attack: 0.06,
        decay: 0.2,
      });
    },
    land(impact) {
      if (!out.running || impact < 0.8) return;
      const time = out.context.currentTime;
      const level = 0.1 + 0.45 * Math.min(1.3, (impact - 0.5) / 4);
      footfall(time, level, -0.15, 0.8, 0.6);
      footfall(time + 0.025 * vary(0.3), level * 0.8, 0.15, 0.82, 0.6);
    },
  };
}
