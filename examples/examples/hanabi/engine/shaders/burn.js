import { If, float, mix, select, smoothstep, vec3, vec4 } from "three/tsl";
import { kinds, stages } from "../../fireworks/index.js";

// Evaluate the fuel at release and let each detached grain cool independently.
export function burn(p, groundOnly) {
  const {
    classic,
    chip,
    dt,
    tint,
    ash,
    paint,
    fadeStart,
    life,
    visibleLife,
    t,
    radius,
    ground,
    s,
    lane,
    size,
    tip,
    power,
    u,
    kind,
    glitter,
    samples,
    history,
    sustain,
    filament,
    q,
    splitFlash,
    strand,
    residueInfo,
    burnGain,
    attrition,
    phase,
    forkSide,
    pos,
    flight,
    emission,
    base,
    handoff,
    arrival,
    coast,
    liftGain,
    copper,
    honey,
    noiseKey,
    dir,
    opacityHeadroom,
    star,
    strandHeat,
    radialSpeed,
    braking,
    drag,
    fallSpeed,
    dustDrag,
    k,
    dustTime,
    rotation,
    stepTime,
    extentZ,
  } = p;

  // Fast incandescent head, darkening carbon tail, and fine intermittent sparks.
  const cooling = select(classic, 8.9, mix(14.6, 5.84, chip));
  const hot = dt.negate().mul(cooling).exp().toVar();
  tint.assign(mix(ash, paint, hot));
  const fade = smoothstep(fadeStart.mul(life), visibleLife, t).oneMinus();
  const scaleFactor = select(
    ground.equal(0),
    radius.div(26).pow(0.46).clamp(0.56, 1.62),
    radius.div(27).pow(0.56).clamp(0.41, 1.12),
  ).toVar();
  const variation = s.y.mul(0.66).add(0.63);
  If(lane.lessThan(1.5), () => {
    size.assign(
      mix(0.078, 0.21, lane).mul(tip).mul(scaleFactor).mul(variation),
    );
    power.assign(mix(2.29, 0.118, lane).mul(variation).mul(fade));
    tint.assign(paint);
  }).Else(() => {
    // Detached grains cool at different rates. Keep the classic curtain unchanged.
    const scint = u.z
      .mul(8.1)
      .add(8.4)
      .mul(t)
      .add(u.x.mul(32))
      .add(u.y.mul(12))
      .sin()
      .mul(0.33)
      .add(1.04)
      .toVar();
    If(kind.equal(kinds.indexOf("waterfall")), () => {
      const curtain = t.mul(28).add(u.x.mul(32)).add(u.y.mul(12)).sin();
      scint.assign(curtain.mul(1.33).mul(curtain).add(0.45));
    });
    const grain = u.y.pow(5).mul(scint);
    const embers = grain.mul(2.61).mul(glitter).add(0.174);
    const energy = mix(embers, u.y.mul(0.69).add(0.71), hot);
    const spacing = float(179).div(samples).clamp(0.095, 1.65);
    size.assign(u.x.mul(0.027).add(0.02).add(hot.mul(0.016)).mul(scaleFactor));

    // Flecks are born on a fixed clock. Carbon grains continue burning
    // behind the head and die at different times, before slot recycling.
    const initial = history.oneMinus().mul(dt.mul(-0.84).exp());
    const lasting = sustain.mul(smoothstep(0.13, 0.85, chip));
    const spent = smoothstep(
      chip.mul(0.18).add(0.19),
      chip.mul(0.28).add(0.72),
      history,
    );
    const coal = spent.oneMinus().mul(chip.mul(0.53).sub(0.76).mul(dt).exp());
    const fuel = mix(initial, coal, lasting);
    power.assign(
      filament
        .mul(spacing)
        .mul(energy)
        .mul(dt.mul(-8).exp().mul(0.18).add(0.62))
        .mul(fuel),
    );

    // Taper only the last emission. Cooling along the trail is applied
    // after the recipe, including any white-hot streamer it adds.
    power.mulAssign(
      smoothstep(fadeStart.mul(life).max(life.sub(0.24)), life, q).oneMinus(),
    );
    // Old particles wink separately as the glowing surface flakes off.
    const coalAge = smoothstep(0.15, 0.62, dt).mul(lasting);
    const pulseT = dt.mul(12.4).add(u.z.mul(41)).add(chip.mul(7)).sin();
    power.mulAssign(coalAge.mul(pulseT.mul(0.31).add(0.12)).add(1));
    size.mulAssign(coalAge.mul(0.14).add(1));
    // Spend less energy at the crowded origin of a long tail.
    power.mulAssign(
      sustain
        .mul(0.19)
        .mul(smoothstep(0.15, 1.06, dt).oneMinus())
        .oneMinus(),
    );
    If(u.y.greaterThan(0.95), () => {
      size.mulAssign(1.33);
    });
    If(classic.not(), () => {
      // Thermal inertia and drag follow the same diameter. Keep the
      // short blue and green tips separate from the carbon afterglow.
      const cold = smoothstep(0, chip.mul(1.12).add(0.47), dt);
      const carbon = smoothstep(0.16, 0.69, ash.r.sub(ash.b));
      const fine = cold.mul(chip.oneMinus());
      size.mulAssign(chip.sub(0.5).mul(0.16).add(1.01).sub(fine.mul(0.22)));
      power.mulAssign(
        float(1.06).sub(fine.mul(0.69)).mul(chip.mul(0.18).add(0.93)),
      );
      tint.mulAssign(
        vec3(
          1,
          cold.mul(0.19).mul(carbon).oneMinus(),
          cold.mul(0.32).mul(carbon).oneMinus(),
        ),
      );
    });
  });

  Object.assign(p, { hot, fade, scaleFactor });
  stages("burn", groundOnly, p);

  // The oldest end of the trail burns out first. dt is the age of this
  // grain, not distance from the launch site (a path can turn back).
  If(lane.greaterThan(1.5).and(splitFlash.not()), () => {
    const linger = strand.min(
      sustain
        .mul(0.58)
        .add(0.46)
        .add(chip.mul(0.24))
        .add(residueInfo.y.mul(0.46)),
    );
    power.mulAssign(
      smoothstep(
        life.sub(linger.mul(0.32)),
        life.add(linger),
        t.add(dt.mul(0.42)),
      ).oneMinus(),
    );
  });
  power.mulAssign(
    burnGain.mul(
      attrition
        .mul(0.92)
        .mul(smoothstep(0.38, 0.91, phase))
        .oneMinus(),
    ),
  );
  If(forkSide.notEqual(0), () => {
    // Two smaller grains share the parent's energy, recoil in opposite
    // directions, briefly flare, then lose heat at different rates.
    const splitAge = dt.sub(chip.mul(0.19).add(0.065)).max(0);
    const recoil = splitAge.mul(-4.6).exp().oneMinus().div(4.6);
    const axisChip = u.zxy.sub(vec3(0.49, 0.51, 0.5));
    pos.addAssign(
      forkSide.mul(recoil).mul(chip.mul(2.2).add(2.4)).mul(axisChip),
    );
    const cracked = smoothstep(0, 0.043, splitAge);
    const flareChip = cracked.mul(splitAge.mul(-12).exp());
    const coolChip = forkSide
      .mul(0.74)
      .add(1.7)
      .negate()
      .mul(splitAge)
      .exp()
      .oneMinus();
    power.mulAssign(
      flareChip
        .mul(1.97)
        .add(1)
        .sub(coolChip.mul(0.38))
        .mul(cracked.mul(0.33).oneMinus()),
    );
    size.mulAssign(cracked.mul(0.2).oneMinus());
    tint.assign(mix(tint, vec3(1, 0.88, 0.59), flareChip.mul(0.68)));
    tint.mulAssign(
      vec3(1, coolChip.mul(0.32).oneMinus(), coolChip.mul(0.61).oneMinus()),
    );
  });

  // Wheel and waterfall stars leave the same ground plane as the fans.
  // The time and position of each grain stay continuous across the apex.
  If(flight.greaterThan(0).and(emission.lessThan(flight)), () => {
    const f = emission.div(flight).saturate();
    const rise = f.mul(float(2).sub(f));
    pos.assign(
      base.add(handoff.mul(rise)).add(arrival.mul(flight.mul(f).mul(f.sub(1)))),
    );
    pos.addAssign(
      handoff
        .mul(f.oneMinus().mul(2).div(flight))
        .add(arrival.mul(f.mul(2).sub(1)))
        .mul(coast),
    );
    pos.addAssign(u.sub(0.5).mul(dt).mul(0.45));
    size.assign(u.z.mul(0.014).add(0.032));
    power.assign(
      dt
        .mul(-8.5)
        .exp()
        .mul(0.036)
        .mul(float(110).div(samples).clamp(0.2, 1.5)),
    );
    If(lane.lessThan(1.5), () => {
      size.assign(mix(0.063, 0.13, lane).mul(scaleFactor));
      power.assign(mix(0.71, 0.044, lane).mul(s.y.mul(0.5).add(0.68)));
    });
    // Only a few individual carriers are visible on the way up.
    power.mulAssign(
      liftGain
        .mul(s.z.pow(8).mul(0.28).add(0.009))
        .mul(smoothstep(0.13, 0.97, f).mul(0.91).oneMinus()),
    );
    tint.assign(mix(copper, honey, s.x.mul(0.42)));
  });
  If(ground.notEqual(0).and(flight.equal(0)), () => {
    // In a fan or mine, the incandescent spray itself is the effect.
    // Keep the first metres of its path much fainter than the open spray.
    power.mulAssign(
      smoothstep(0, s.z.mul(0.21).add(0.24), q)
        .mul(0.935)
        .add(0.065)
        .mul(s.x.mul(0.36).add(0.55)),
    );
    // Hot comets shed small clusters rather than a uniform ribbon.
    // Modulation follows release time, so the breaks travel with them.
    If(lane.greaterThan(1.5).and(sustain.greaterThan(0)), () => {
      const flickG = q
        .mul(19)
        .add(noiseKey.mul(0.15))
        .add(dir.x.mul(4))
        .sin()
        .add(q.mul(37).add(dir.z.mul(5)).sin().mul(0.48));
      power.mulAssign(sustain.mul(flickG.mul(0.48).sub(0.11)).add(1));
    });
  });

  If(
    classic
      .not()
      .and(power.greaterThan(0))
      .and(emission.greaterThanEqual(flight)),
    () => {
      If(lane.lessThan(1.5), () => {
        // Concentrate the bright tip. Reduce the coloured halo without
        // changing the silhouette, flight or fuse of the star.
        size.mulAssign(mix(0.69, 0.76, lane));
        // Pearls and strobes have little burning material behind them.
        // Restore more of their light in the core, preserving the dark gaps.
        const pearlWeight = smoothstep(0.16, 0.64, filament).oneMinus();
        If(lane.lessThan(0.5), () => {
          power.mulAssign(pearlWeight.mul(0.34).add(1.52));
          opacityHeadroom.assign(pearlWeight.mul(0.24).add(0.64));
        }).Else(() => {
          power.mulAssign(pearlWeight.mul(0.19).add(0.6));
        });
      }).Else(() => {
        // Correlated patches of fuel move with the release, never with the
        // camera or frame number. The lit strand frays into dimmer dust.
        const rough = q
          .mul(s.x.mul(8.1).add(17.4))
          .add(s.z.mul(31))
          .sin()
          .add(q.mul(42.1).add(star).sin().mul(0.59));
        const heatBand = smoothstep(-1.13, 0.93, rough);
        const mass = smoothstep(0.26, 0.89, chip);
        const fleck = mass.mul(0.66).add(0.34).add(heatBand.mul(0.31));
        const spine = heatBand.mul(0.77).add(0.55);
        // A dense continuous filament already adds hundreds of overlapping
        // samples. Give the separated sparks more headroom than the thread.
        power.mulAssign(
          mix(fleck, spine, strandHeat).mul(mix(1.25, 1.04, strandHeat)),
        );
        opacityHeadroom.assign(strandHeat.mul(0.64).oneMinus().mul(0.22));
        size.mulAssign(mix(mass.mul(0.09).add(0.81), 0.63, strandHeat));
        tint.assign(
          mix(
            tint,
            vec3(1, 0.9, 0.73),
            strandHeat.mul(heatBand.mul(0.12).add(0.09)),
          ),
        );
        If(strandHeat.greaterThan(0.01), () => {
          // Differentiate the ballistic path by release time at a fixed
          // instant. The resulting tangent describes one piece of burning
          // fuel, independent of frame rate and camera motion.
          const tangent = dir
            .mul(radialSpeed.mul(braking.sub(drag)).mul(coast))
            .toVar();
          tangent.y.subAssign(fallSpeed.mul(dustDrag.sub(k)).mul(dustTime));
          const norm2 = tangent.dot(tangent).toVar();
          If(norm2.greaterThan(0.0001), () => {
            const tangentLength = norm2.sqrt();
            const axisT = tangent.div(tangentLength).toVar();
            If(axisT.z.lessThan(0), () => {
              axisT.assign(axisT.negate());
            });
            rotation.assign(
              vec4(axisT.y.negate(), axisT.x, 0, axisT.z.add(1)).normalize(),
            );
            const gap = stepTime
              .mul(1.36)
              .mul(tangentLength)
              .min(0.51)
              .mul(strandHeat);
            extentZ.assign(
              gap.mul(gap).div(size.mul(12).mul(size)).add(1).sqrt(),
            );
            power.mulAssign(
              strandHeat.mul(0.27).add(1).div(extentZ.sub(1).mul(0.55).add(1)),
            );
          });
        });
      });
    },
  );
}
