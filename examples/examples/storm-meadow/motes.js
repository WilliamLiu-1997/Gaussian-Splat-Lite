import { scatter } from "./scatter.js";
import { across, createSplats, random } from "./splats.js";

/** Seed heads and fine dust share the same flow but have different weights. */
export function seedDust(view, { motes, seeds, wind }) {
  const { at } = view;
  const out = createSplats(motes);
  const rand = random(4801);
  const side = across(wind.direction, 0);

  scatter(view, out, rand, (x, z) => {
    const seed = rand() * out.remaining < seeds;
    if (seed) seeds--;

    const size = 0.6 + 0.8 * rand();
    out.put(
      x,
      at(x, z),
      z,
      (seed ? 0.022 : 0.34) * size,
      (seed ? 0.007 : 0.08) * size,
      (seed ? 0.004 : 0.078) * size,
      rand(),
      rand(),
      rand(),
      seed ? 1 : 0.5,
      wind.direction,
      side,
    );
  });
  return out.finish();
}
