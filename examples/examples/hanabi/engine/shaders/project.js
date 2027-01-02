import { If, float, mix, smoothstep, step, vec3, vec4 } from "three/tsl";
import { kinds } from "../../fireworks/index.js";
import { launchDepth } from "../../show/metres.js";
import { halfRow, mouth, pitch, spacing } from "../launch-sites.js";

export function groundProjection(p) {
  const {
    flight,
    emission,
    power,
    base,
    metres,
    kind,
    star,
    origin,
    coast,
    pos,
    residueInfo,
    stars,
    paint,
    exposure,
    history,
    q,
    dt,
    s,
    timing,
  } = p;

  // Map the base of each effect to the same physical opening as
  // its ignition light. Preserve depth at the top of the rise.
  const releaseG = flight.max(0.34);
  // Use the release point and its velocity for detached sparks.
  // Adjusting the entire trail by the current head offset lets its
  // foot slide off the tube as the head clears the frame.
  If(emission.lessThan(releaseG).and(power.greaterThan(0)), () => {
    const dxG = base.x.mul(metres);
    const rackG = dxG
      .div(pitch)
      .add(0.5)
      .floor()
      .clamp(-halfRow, halfRow)
      .mul(pitch);
    const portG = dxG
      .sub(rackG)
      .div(spacing)
      .add(0.5)
      .floor()
      .clamp(-5, 5)
      .toVar();
    If(kind.equal(kinds.indexOf("fan")), () => {
      portG.assign(
        star.div(10).floor().sub(5).mul(step(0, origin.x).mul(2).oneMinus()),
      );
    });
    const blendG = emission.div(releaseG).saturate();
    const carryG = blendG
      .mul(6)
      .mul(blendG.oneMinus())
      .mul(coast)
      .div(releaseG);
    const weightG = smoothstep(0, 1, blendG).oneMinus().sub(carryG);
    const offset = vec3(
      rackG.add(portG.mul(spacing)).sub(dxG),
      mouth,
      float(launchDepth).sub(base.z.mul(metres)),
    );
    pos.addAssign(offset.mul(weightG.div(metres)));
  });

  // Only grouped comet batteries lose light to both tube variation and
  // fine-grain breakup. Keep the muzzle, cold ash and dense sprays subdued.
  If(residueInfo.w.greaterThan(0), () => {
    const sparseG = smoothstep(96, 240, stars).oneMinus();
    const dimG = smoothstep(
      0.23,
      0.63,
      paint.dot(vec3(0.29, 0.56, 0.15)),
    ).oneMinus();
    const gainG = float(1.34)
      .add(sparseG.mul(0.32))
      .add(dimG.mul(0.32))
      .mul(float(0.82).div(exposure.max(0.47)).max(1));
    const hotG = smoothstep(0.16, 0.76, history).oneMinus();
    // Roll off the added light on already luminous tips before HDR blending.
    const extraG = gainG
      .sub(1)
      .mul(hotG)
      .mul(smoothstep(0.08, 0.32, q));
    power.mulAssign(extraG.div(power.mul(0.5).mul(exposure).add(1)).add(1));
  });
  // Retire the old end of the spray before reusing a ground bank.
  const retreatG = dt.mul(0.58).div(dt.add(0.84));
  power.mulAssign(
    smoothstep(0, s.y.mul(0.12).add(0.24), timing.z.sub(retreatG)),
  );
}

export function aerialProjection(p) {
  const {
    lane,
    power,
    dir,
    radialSpeed,
    extraVelocity,
    fallSpeed,
    q,
    rotation,
    extentZ,
    size,
    pos,
    residueInfo,
    timing,
    pool,
    stars,
    index,
    forkSide,
    radius,
    s,
    star,
    tint,
    u,
    history,
  } = p;

  // Match a short shutter in 3D. The variance of a uniform sweep over
  // distance L is L²/12. Rotate the long Gaussian axis along the velocity
  // and keep its integrated energy, including when viewed end-on.
  If(lane.lessThan(1.5).and(power.greaterThan(0)), () => {
    const velocity = dir
      .mul(radialSpeed)
      .add(extraVelocity)
      .add(vec3(0, fallSpeed.negate(), 0));
    const sweep = velocity.mul(q.min(0.013)).toVar();
    const length2 = sweep.dot(sweep).toVar();
    If(length2.greaterThan(0.0004), () => {
      const axisV = sweep.div(length2.sqrt()).toVar();
      If(axisV.z.lessThan(0), () => {
        axisV.assign(axisV.negate());
      });
      rotation.assign(
        vec4(axisV.y.negate(), axisV.x, 0, axisV.z.add(1)).normalize(),
      );
      extentZ.assign(length2.div(size.mul(12).mul(size)).add(1).sqrt());
      pos.subAssign(sweep.mul(0.5));
      power.divAssign(extentZ);
    });
  });

  If(lane.greaterThan(1.5).and(residueInfo.x.greaterThan(0)), () => {
    // Keep all heads and halos unconditionally. Transfer the grain
    // density to the persistent prefix before the next shell breaks.
    const handover = smoothstep(0, 0.66, timing.z).oneMinus();
    const restored = pool
      .sub(stars.mul(2))
      .div(residueInfo.x.sub(stars.mul(2)).max(1))
      .min(5);
    power.mulAssign(
      mix(1, restored.mul(step(residueInfo.x, index).oneMinus()), handover),
    );
  });
  If(forkSide.notEqual(0), () => {
    power.mulAssign(0.5);
  });
  power.mulAssign(smoothstep(0, 3, pos.y));
  power.mulAssign(radius.mul(0.058).clamp(0.44, 1));

  // Star and halo share the same combustion clock. Never light an
  // unburnt star: each family still owns its delays and extinction.
  const flutter = s.y.mul(5.7).add(6.1).mul(q).add(star).sin();
  const fuelPatch = s.z.mul(11.37).add(s.y.mul(5.23)).fract();
  const burning = smoothstep(0.14, 0.81, fuelPatch).mul(0.94).add(0.42);
  power.mulAssign(burning.mul(s.x.mul(0.31).add(0.86).add(flutter.mul(0.17))));
  If(lane.lessThan(1.5), () => {
    If(lane.lessThan(0.5), () => {
      // A pin of incandescent light sits inside a saturated halo.
      // Preserve rich blues and avoid whitening the whole sphere.
      const whiteHeat = smoothstep(1.32, 4.2, power);
      tint.assign(mix(tint, vec3(1, 0.945, 0.83), whiteHeat.mul(0.103)));
      power.mulAssign(1.23);
    }).Else(() => {
      power.mulAssign(0.91);
    });
  }).Else(() => {
    // A small fraction of metal grains flare once while cooling.
    // Use grain age rather than the frame clock, so seeking is exact.
    const seedFlare = u.x.mul(23.17).add(u.z.mul(17.53)).fract();
    const flashAge = history
      .sub(0.16)
      .sub(u.z.mul(0.54))
      .div(u.x.mul(0.09).add(0.032));
    const flare = smoothstep(0.84, 1, seedFlare).mul(
      flashAge.abs().oneMinus().max(0),
    );
    tint.assign(mix(tint, vec3(1, 0.87, 0.61), flare.mul(0.36)));
    power.mulAssign(
      flare
        .mul(2.75)
        .add(1)
        .mul(float(1.24).sub(seedFlare.mul(0.48))),
    );
    // Streaks in the hot section thin into separate embers as they cool.
    const cut = smoothstep(0.29, 0.71, history);
    power.mulAssign(mix(1, step(0.7, u.x).mul(2.27).add(0.24), cut));
  });
}
