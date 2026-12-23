import { createBladePlanter } from "../storm-meadow/meadow.js";
import { seedDust } from "../storm-meadow/motes.js";
import { bakeNoise } from "../storm-meadow/noiseMap.js";
import { reach } from "../storm-meadow/reach.js";
import { createSplats, random } from "../storm-meadow/splats.js";
import { growClouds } from "./cloudBank.js";
import { plumage } from "./plumage.js";
import { preset } from "./preset.js";
import { bakeHills } from "./terrain.js";

function meadow() {
  const { splats, motes, clouds, bird, ground, horizon } = preset;
  const out = createSplats(splats - bird - motes - clouds);
  const rand = random(7919);

  // Store a log-uniform repeat distance in each root's Y coordinate.
  const period = (min, max) =>
    Math.round(16 * min * (max / min) ** rand()) / 16;

  for (let i = 0; i < ground; i++) {
    const span = period(48, horizon * 4);
    const tone = 0.86 + 0.28 * rand();
    out.put(
      rand() * span,
      span,
      rand() * span,
      0.01,
      0.1,
      0.1,
      0.16 * tone,
      0.23 * tone,
      0.112 * tone,
      reach.ground,
      [0, 1, 0],
      [1, 0, 0],
    );
  }

  function grow(target, minSpan) {
    const plant = createBladePlanter(target, rand, preset.bladeStretch);
    while (target.remaining) {
      const span = period(minSpan, horizon * 1.5);
      plant(rand() * span, span, rand() * span, 0.375 * span);
    }
    return target.finish();
  }

  return {
    grass: grow(out, 18),
    highGrass: grow(createSplats(preset.highGrass), preset.extraSpan),
  };
}

self.onmessage = () => {
  const bird = plumage(preset.bird);
  const { grass, highGrass } = meadow();
  const dust = seedDust({ ...preset, motes: preset.motes - preset.slipstream });
  const terrain = bakeHills();
  const { clouds, density } = growClouds();
  const turbulence = bakeNoise(512, 8, 6);
  self.postMessage(
    { bird, grass, highGrass, dust, terrain, clouds, density, turbulence },
    [
      ...[bird, grass, highGrass, dust, clouds].flatMap((part) =>
        Object.values(part).map((array) => array.buffer),
      ),
      density.buffer,
      turbulence.buffer,
      terrain.buffer,
    ],
  );
};
