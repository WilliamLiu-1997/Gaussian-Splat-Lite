import { If, bool, float, mix, smoothstep, vec2, vec3 } from "three/tsl";
import { kinds, stages } from "../../fireworks/index.js";
import { breakShape } from "./burst.js";

// A recipe first assigns its stars and fuse. Determine the grain's release
// time before doing any integration, including for a seek into an old tail.
export function release(p, groundOnly) {
  const { spiral, star, noiseKey, s, model, timing, primary, copper } = p;
  // Equal-area directions first, followed by irregular grain and shell-specific shaping.
  const h = spiral.mul(2).oneMinus();
  const angle = star
    .mul(2.39996323)
    .add(noiseKey)
    .add(s.y.sub(0.5).mul(0.086))
    .toVar();
  const circle = vec2(angle.cos(), angle.sin()).mul(
    h.mul(h).oneMinus().max(0).sqrt(),
  );
  const dir = vec3(circle, h).add(s.sub(0.5).mul(0.087)).normalize().toVar();
  Object.assign(p, {
    h,
    angle,
    dir,
    speed: s.y.sub(0.5).mul(0.103).add(1).add(s.x.sub(0.5).mul(0.046)).toVar(),
    delay: s.y.mul(0.026).toVar(),
    life: model.w.mul(s.z.mul(0.29).add(0.83)).toVar(),
    fadeStart: float(0.73).toVar(),
    coolingTail: float(0).toVar(),
    strand: timing.y.toVar(),
    tip: float(1).toVar(),
    scatter: float(1).toVar(),
    filament: float(1).toVar(),
    glitter: float(1).toVar(),
    handoff: vec3(0).toVar(),
    arrival: vec3(0).toVar(),
    flight: float(0).toVar(),
    liftGain: float(1).toVar(),
    paint: vec3(primary).toVar(),
    ash: vec3(copper).toVar(),
    splitFlash: bool(false).toVar(),
    breakGain: float(1).toVar(),
  });
  stages("shape", groundOnly, p);
  breakShape(p, groundOnly);
  stages("fuse", groundOnly, p);

  const {
    strand,
    filament,
    kind,
    variant,
    ground,
    gravity,
    base,
    age,
    delay,
    flight,
    lane,
    life,
    coolingTail,
    splitFlash,
  } = p;
  // Use the local recipe after shell and pistil overrides. A pearl
  // without a filament must stay a point even inside a long-tailed shell.
  const sustain = smoothstep(0.63, 1.46, strand)
    .mul(smoothstep(0.21, 0.86, filament))
    .toVar();
  const waterfall = kind.equal(kinds.indexOf("waterfall"));
  If(ground.notEqual(0), () => {
    sustain.mulAssign(0.57);
  });
  If(waterfall, () => {
    sustain.assign(0);
  });
  // Widen the time sampled by the same splats. Limit long pendants:
  // a slower cooling rate matters more there than a longer history.
  strand.addAssign(sustain.mul(strand.mul(0.29).min(0.58)));
  // Irregular burn rate and a slight turn as the star cools.
  If(ground.equal(0), () => {
    strand.mulAssign(s.y.mul(0.63).add(0.64));
    gravity.mulAssign(s.x.mul(0.32).add(0.87));
  }).Else(() => {
    // All launch sites share the ground elevation.
    base.y.assign(0);
  });
  const elapsed = age.sub(delay).max(0).toVar();
  const t = elapsed.sub(flight).max(0).toVar();
  const classic = waterfall.and(variant.equal(0)).toVar();
  Object.assign(p, { sustain, elapsed, t, classic });
  releaseGrain(p);

  const emission = elapsed.sub(p.dt).toVar();
  const q = emission.sub(flight).max(0).toVar();
  // Only the moving head and its halo keep glowing after fuel runs out.
  // Colour changes, release times and the independent grains use life.
  const visibleLife = float(life).toVar();
  If(lane.lessThan(1.5), () => {
    visibleLife.addAssign(coolingTail);
  });
  // A secondary flash uses its own fuse even if its grain slot is idle.
  If(splitFlash, () => {
    emission.assign(t);
  });
  Object.assign(p, { emission, q, visibleLife });
}

// A slot emits at fixed times. It can be reused only once the previous
// ember has gone dark. Seeking and pausing don't require simulation state.
function releaseGrain(p) {
  const {
    lane,
    pool,
    star,
    stars,
    ground,
    residueInfo,
    classic,
    strand,
    filament,
    u,
    s,
    elapsed,
    noiseKey,
  } = p;
  const dt = float(0).toVar();
  const history = float(0).toVar();
  const chip = u.x.toVar();
  const strandHeat = float(0).toVar();
  const stepTime = float(0).toVar();
  const fill = float(0).toVar();
  If(lane.greaterThan(1.5), () => {
    const slots = pool
      .sub(1)
      .sub(star)
      .div(stars)
      .floor()
      .sub(1)
      .max(1)
      .toVar();
    // Interleave the retained rows with the expendable rows. The prefix
    // has the original grain identities and samples the entire trail.
    const row = lane.sub(2).toVar();
    If(ground.equal(0).and(residueInfo.x.greaterThan(0)), () => {
      const keepRows = residueInfo.x.sub(1).sub(star).div(stars).floor().sub(1);
      If(row.lessThan(keepRows), () => {
        row.assign(row.mul(slots).div(keepRows).floor());
      }).Else(() => {
        row.assign(
          row
            .sub(keepRows)
            .add(1)
            .mul(slots)
            .div(slots.sub(keepRows))
            .ceil()
            .sub(1),
        );
      });
    });
    // The bright spine is made of adjacent parcels of burning metal.
    // Pearls and flash effects without a filament remain point sources.
    If(classic.not(), () => {
      fill.assign(
        smoothstep(0.19, 0.83, filament).mul(smoothstep(0.3, 1.18, strand)),
      );
    });
    const offsetTime = row
      .add(u.z.mul(0.84))
      .add(float(0.5).sub(u.z).mul(0.51).mul(fill))
      .div(slots);
    const release = elapsed.div(strand).sub(offsetTime).toVar();
    history.assign(release.fract());
    dt.assign(history.mul(strand));
    stepTime.assign(strand.div(slots));
    const hotSpan = strand.mul(0.55).min(
      s.y
        .mul(0.62)
        .add(0.55)
        .add(smoothstep(2.4, 4.3, strand).mul(0.81)),
    );
    // Constant during one grain's lifetime, even after a random seek.
    // The next grain to use its slot gets a different diameter.
    chip.assign(
      u.x.add(release.floor().mul(0.754878)).add(noiseKey.mul(0.56984)).fract(),
    );
    fill.mulAssign(smoothstep(0.64, 0.97, chip).oneMinus());
    strandHeat.assign(
      fill.mul(smoothstep(hotSpan.mul(0.21), hotSpan, dt).oneMinus()),
    );
  });
  Object.assign(p, { dt, history, chip, strandHeat, stepTime, fill });
}

const dragTime = (rate, time) =>
  rate.negate().mul(time).exp().oneMinus().div(rate);

export function flight(p, groundOnly) {
  const {
    q,
    life,
    drag,
    reachScale,
    speed,
    radius,
    u,
    s,
    classic,
    chip,
    fill,
    dt,
    pos,
    base,
    handoff,
    dir,
    gravity,
    ground,
    residueInfo,
    g,
    scatter,
    strandHeat,
  } = p;
  // A detached grain keeps the colour of its star at the instant of release.
  const phase = q.div(life).toVar();
  const radial = drag.negate().mul(q).exp().toVar();
  const reach = reachScale.mul(speed).mul(radius).toVar();
  const radialSpeed = reach.mul(drag).mul(radial).toVar();
  const distanceOut = reach.mul(radial.oneMinus()).toVar();
  const braking = u.x.mul(6).add(8).toVar();
  // Smaller chips have a larger area/mass ratio. Large ones keep
  // more of their parent's outward momentum as the spray separates.
  If(classic.not(), () => {
    // Fresh grains share the wake. A minority of coarser flecks
    // separate sooner and continue as individual glowing particles.
    braking.assign(
      mix(mix(16.4, 6.85, chip), s.y.sub(0.5).mul(1.3).add(12.9), fill),
    );
  });
  const coast = dragTime(braking, dt).toVar();
  pos.assign(
    base.add(handoff).add(dir.mul(distanceOut.add(radialSpeed.mul(coast)))),
  );

  // Low batteries have different vertical throw and resistance.
  // Keep their horizontal reach so adjacent fans still interlock.
  const climb = float(0.96).sub(gravity.mul(0.054)).clamp(0.46, 0.93);
  If(ground.notEqual(0).and(p.flight.equal(0)), () => {
    pos.y.mulAssign(climb);
  });
  // Integrate dv/dt = g - k*v. Aerial stars share gravity, with the
  // shell profile controlling drag. Fine embers inherit the vertical
  // velocity at emission and settle at a slower terminal speed.
  // The historic profile field "gravity" describes the inertia of
  // the stars. It changes resistance only. Acceleration is 9.81 m/s².
  const k = float(1.08)
    .div(gravity.mul(gravity).add(0.24))
    .clamp(0.095, 2.4)
    .toVar();
  If(ground.notEqual(0), () => {
    k.assign(0.11);
  });
  // Small, slowly burning tips have a lower terminal speed. Acceleration
  // is still g at rest, even during a six-second hanging crown.
  If(residueInfo.y.greaterThan(0), () => {
    k.assign(k.max(s.y.mul(0.1).add(0.3)));
  });
  const fallTime = dragTime(k, q).toVar();
  const fallSpeed = g.mul(fallTime).toVar();
  const dustDrag = k.add(0.6).max(u.x.mul(1.25).add(2.45)).toVar();
  If(classic.not(), () => {
    dustDrag.assign(k.add(0.6).max(mix(3.68, 2.17, chip)));
  });
  const dustTime = dragTime(dustDrag, dt).toVar();
  const lag = dt.sub(dustTime);
  pos.y.subAssign(
    g
      .mul(q.sub(fallTime))
      .div(k)
      .add(fallSpeed.mul(dustTime))
      .add(g.mul(lag).div(dustDrag)),
  );

  // In still air the burst expands around its launch axis. A detached
  // grain picks up a light breeze from zero relative speed at release.
  const wind = q.mul(-0.46).exp();
  const advect = q
    .sub(wind.oneMinus().div(0.46))
    .add(dt)
    .sub(wind.mul(dustTime))
    .toVar();
  If(ground.notEqual(0), () => {
    // Keep the original ground batteries and gold curtain.
    pos.x.addAssign(s.z.sub(0.5).mul(0.49).add(1.45).mul(advect));
  }).Else(() => {
    pos.x.addAssign(s.z.sub(0.5).mul(0.08).add(0.16).mul(lag));
    // Only explicitly wind-shaped shells use this extra deflection.
    advect.mulAssign(0.16);
  });
  const spread = scatter
    .mul(dt)
    .mul(dt.mul(0.12).add(0.63))
    .mul(u.z.mul(1.16).add(0.36))
    .toVar();
  If(classic.not(), () => {
    // Initial separation is a damped kick. Then lighter grains spread
    // in the turbulent wake, with no net wind added to the shell.
    const lateral = coast
      .mul(1.58)
      .add(lag.mul(float(1.19).sub(chip.mul(0.62))));
    spread.assign(scatter.mul(lateral).mul(u.z.mul(1.02).add(0.44)));
  });
  pos.addAssign(
    u
      .sub(0.5)
      .mul(spread)
      .mul(vec3(1, 0.64, 1))
      .mul(strandHeat.mul(0.81).oneMinus()),
  );
  pos.addAssign(
    vec3(dir.y, 0, dir.x.negate())
      .mul(s.z.sub(0.5))
      .mul(0.48)
      .mul(q.sub(fallTime)),
  );
  Object.assign(p, {
    phase,
    radial,
    radialSpeed,
    distanceOut,
    braking,
    coast,
    k,
    fallTime,
    fallSpeed,
    dustDrag,
    dustTime,
    advect,
    extraVelocity: vec3(0).toVar(),
  });
  stages("motion", groundOnly, p);
}
