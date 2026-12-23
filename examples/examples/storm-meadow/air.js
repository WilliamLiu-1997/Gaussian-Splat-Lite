import { If, exp, float, smoothstep, texture, uniform, vec2 } from "three/tsl";
import { createGusts } from "./gusts.js";
import { cellsPer } from "./noiseMap.js";

const squallLife = 12;

/** Wind direction and moving gusts over the dunes and sea. */
export function createAir(preset, noise, origins) {
  const [x, , z] = preset.wind.direction,
    { speed } = preset.wind;
  const direction = vec2(x, z),
    side = vec2(-z, x);
  const drift = speed * 0.78;
  const field = (p) => texture(noise, p).level(0);
  const gusts = createGusts();

  // Keep stem deflection and velocity continuous while dragging the strength slider.
  const recoil = uniform(0);
  const released = uniform(0);
  let target, updated;
  let velocity = 0;

  function setStrength(value, time) {
    if (target !== undefined) recoil.value += target - value;
    if (value === 0) released.value = time;
    target = value;
    updated = time;
  }

  function update(time) {
    gusts.update(time);
    const offset = recoil.value;
    if (!offset && !velocity) return;

    const dt = time - updated;
    updated = time;
    const decay = Math.exp(-4 * dt);
    const c = decay * Math.cos(5 * dt);
    const s = decay * Math.sin(5 * dt);
    const b = (velocity + 4 * offset) / 5;
    recoil.value = offset * c + b * s;
    velocity = velocity * c - (5 * offset + 4 * b) * s;
    if (Math.abs(recoil.value) + Math.abs(velocity) < 0.001)
      recoil.value = velocity = 0;
  }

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
    const broad = gusts.sample(vec2(front, across), time);
    const small = field(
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
    for (const k of ["x", "y", "z", "w"]) {
      const age = time.sub(sent[k]);
      const behind = age.mul(19).sub(origins ? edge.sub(origins[k]) : edge);
      sum = sum.add(
        smoothstep(0, 0.22, age)
          .mul(smoothstep(8, squallLife, age).oneMinus())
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
    const pulse = float(0).toVar();
    If(time.sub(sent.x).lessThan(squallLife), () => {
      pulse.assign(squall(distance, across, time, sent));
    });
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
    const blow = wind.mul(surge.mul(0.92).add(0.28)).toVar();
    return { along, across, wind, blow };
  }

  return {
    direction,
    side,
    speed,
    drift,
    field,
    gust,
    flow,
    recoil,
    released,
    setStrength,
    update,
    dispose: gusts.dispose,
  };
}
