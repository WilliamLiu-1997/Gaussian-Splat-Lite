import { exp, float, smoothstep, texture, vec2 } from "three/tsl";
import { cellsPer } from "./noiseMap.js";

/** Wind direction and moving gusts over the dunes and sea. */
export function createAir(preset, noise) {
  const [x, , z] = preset.wind.direction,
    { speed } = preset.wind;
  const direction = vec2(x, z),
    side = vec2(-z, x);
  const drift = speed * 0.78;
  const field = (p) => texture(noise, p).level(0);

  // Smaller eddies run through each front at a different speed.
  function gust(xz, time) {
    const along = xz.dot(direction).sub(time.mul(speed)),
      across = xz.dot(side);
    const eddy = field(
      vec2(
        along.add(time.mul(1.3)).mul(cellsPer(3.2)),
        across.mul(cellsPer(4.8)),
      ),
    );
    const front = along.add(eddy.b.sub(0.5).mul(3.7)).add(across.mul(0.16));
    const broad = field(
        vec2(front.mul(cellsPer(8.5)), across.mul(cellsPer(9))).add(0.31),
      ).r,
      small = field(
        vec2(front.mul(cellsPer(4.7)), across.mul(cellsPer(5.7))).add(0.41),
      ).g;
    return smoothstep(
      0.34,
      0.74,
      broad.mul(0.54).add(small.mul(0.34)).add(eddy.a.mul(0.12)),
    );
  }

  // `sent` holds the start times of the last four hand-sent fronts.
  function squall(along, across, time, sent) {
    const patch = field(
      vec2(across.mul(cellsPer(8)), along.sub(time.mul(3)).mul(cellsPer(19))),
    ).toVar();
    const edge = along.sub(patch.b.mul(7)).add(22).toVar();
    let sum = float(0);
    for (const start of [sent.x, sent.y, sent.z, sent.w]) {
      const age = time.sub(start);
      const behind = age.mul(19).sub(edge);
      sum = sum.add(
        smoothstep(0, 0.22, age)
          .mul(smoothstep(-4, 2, behind))
          .mul(exp(behind.max(0).div(-21))),
      );
    }
    return sum.mul(patch.r.mul(0.77).add(0.58)).min(1.25);
  }

  // Grass roots and passing wisps sample the same front in world space.
  function flow(xz, time, gale, sent) {
    const distance = xz.dot(direction).toVar();
    const along = distance.sub(time.mul(drift)).toVar();
    const across = xz.dot(side).toVar();
    const pulse = squall(distance, across, time, sent).toVar();
    const wind = gust(xz, time)
      .mul(1.05)
      .add(0.16)
      .add(pulse)
      .mul(gale)
      .min(1.6)
      .toVar();

    const patch = field(
      vec2(
        along.add(across.mul(0.18)).mul(cellsPer(10)),
        across.mul(cellsPer(5.4)),
      ),
    ).r;
    const surge = smoothstep(0.22, 1, patch.mul(0.64).add(wind.mul(0.36)))
      .max(smoothstep(0, 0.8, pulse))
      .toVar();
    return { along, across, wind, surge };
  }

  return { direction, side, speed, drift, field, gust, flow };
}
