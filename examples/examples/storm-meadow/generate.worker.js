import { growMeadow } from "./meadow.js";
import { seedDust } from "./motes.js";
import { bakeNoise } from "./noiseMap.js";
import { bakeTerrain, sampler } from "./terrain.js";
import { bakeWaves } from "./waves.js";

self.onmessage = ({ data: preset }) => {
  try {
    const terrain = bakeTerrain(preset);
    const { pivot, near, far, shore, sea } = preset;
    const view = {
      at: sampler(terrain),
      pivot,
      near,
      far,
      sea,
      reach: shore + 8,
    };
    const meadow = growMeadow(view, preset),
      dust = seedDust(view, preset);
    const noise = bakeNoise(256, 32);
    const clouds = bakeNoise(512, 8, 6);
    const { waves, slopes } = bakeWaves();
    self.postMessage({ terrain, noise, clouds, waves, slopes, meadow, dust }, [
      terrain.data.buffer,
      noise.buffer,
      clouds.buffer,
      waves.buffer,
      slopes.buffer,
      ...Object.values(meadow).map((array) => array.buffer),
      ...Object.values(dust).map((array) => array.buffer),
    ]);
  } catch (error) {
    self.postMessage(error);
  }
};
