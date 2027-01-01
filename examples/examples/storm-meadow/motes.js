import { scatter } from "./scatter.js";
import { across, createSplats, random } from "./splats.js";

/** Each seed travels with a wisp, sharing its origin, phase and lifetime. */
export function seedDust(view, { motes, seeds, wind }) {
  const out = createSplats(motes);
  const rand = random(4801);
  const side = across(wind.direction, 0);

  scatter(view, out, rand, (x, z) => {
    const y = view.at(x, z);
    const paired = rand() * (out.remaining - seeds) < seeds;
    const size = 0.6 + 0.8 * rand();
    const phase = rand(),
      life = rand(),
      variation = rand();
    const emit = (sx, sy, sz, opacity) =>
      out.put(
        x,
        y,
        z,
        sx * size,
        sy * size,
        sz * size,
        phase,
        life,
        variation,
        opacity,
        wind.direction,
        side,
      );
    emit(0.34, 0.08, 0.078, 0.5);
    if (paired) {
      emit(0.022, 0.007, 0.004, 1);
      seeds--;
    }
  });

  return out.finish();
}
