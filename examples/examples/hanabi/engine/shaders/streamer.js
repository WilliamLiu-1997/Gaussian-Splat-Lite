import {
  If,
  cos,
  float,
  fract,
  length,
  min,
  mix,
  sin,
  smoothstep,
  vec3,
} from "three/tsl";
// A willow has a hot, thin leading thread. It breaks up into slower
// charcoal grains. Both use the existing emission history, with no frame
// accumulation. Bends and fluctuations stay fixed to the released fuel.
export function streamerFlight({
  radial,
  dir,
  s,
  id,
  radius,
  drag,
  pos,
  coast,
  extraVelocity,
  dt,
  q,
  star,
}) {
  const lagW = radial.oneMinus();
  const swayW = vec3(dir.z.negate(), s.x.sub(0.5).mul(0.21), dir.x)
    .mul(id.sub(0.5).mul(0.132).mul(radius))
    .toVar();
  const turnW = swayW.mul(lagW.mul(2).mul(drag).mul(radial));
  pos.addAssign(swayW.mul(lagW).mul(lagW).add(turnW.mul(coast)));
  extraVelocity.addAssign(turnW);
  // A gently varying wake accumulates along the strand as it sheds.
  // Young grains stay close to it. The older cinders peel away.
  const wakeW = smoothstep(0.02, 0.49, dt)
    .mul(0.043)
    .add(smoothstep(0.32, 1.76, dt).mul(0.11));
  pos.addAssign(
    wakeW.mul(
      vec3(
        sin(q.mul(9.7).add(id.mul(31))),
        sin(q.mul(5.1).add(star)).mul(0.35),
        cos(q.mul(8.4).add(s.z.mul(17))),
      ),
    ),
  );
}

export function streamerBurn({
  paint,
  lane,
  tint,
  size,
  power,
  s,
  strand,
  dt,
  q,
  id,
  phase,
  chip,
  dir,
  radialSpeed,
  fallSpeed,
  samples,
  u,
  scaleFactor,
}) {
  const hotW = mix(paint, vec3(1, 0.94, 0.82), 0.74);
  If(lane.lessThan(1.5), () => {
    tint.assign(hotW);
    size.mulAssign(0.58);
    power.mulAssign(0.48);
  }).Else(() => {
    // A long-burning carrier can still lose its white-hot surface in
    // short bursts. Keep enough cooler material for the trailing arc.
    const batchW = fract(s.x.mul(5.11).add(s.z.mul(2.19)));
    const widthW = min(
      strand.mul(0.57),
      s.y.mul(0.76).add(0.82).add(batchW.mul(0.98)),
    );
    const leadW = smoothstep(widthW.mul(0.27), widthW, dt).oneMinus();
    const lumpW = sin(q.mul(s.x.mul(4.9).add(11.3)).add(s.z.mul(49))).add(
      sin(q.mul(31).add(id.mul(12))).mul(0.56),
    );
    const dustW = smoothstep(-0.74, 0.52, lumpW);
    const frontW = smoothstep(0.65, 1, phase)
      .oneMinus()
      .mul(dustW.mul(0.27).add(0.73))
      .toVar();
    frontW.mulAssign(chip.mul(0.73).add(0.64).mul(s.z.mul(0.79).add(0.51)));
    // Limit the bright pile-up where newly detached fuel still shares
    // the star's velocity, especially near the top of an arch.
    frontW.mulAssign(
      smoothstep(0, 0.21, dt)
        .mul(0.78)
        .add(0.22)
        .mul(
          smoothstep(
            0.35,
            5.9,
            length(dir.mul(radialSpeed).add(vec3(0, fallSpeed.negate(), 0))),
          )
            .mul(0.64)
            .add(0.36),
        ),
    );
    // Normalize by the actual sample density even at two million splats.
    const fluxW = float(179).div(samples);
    const flakeW = dustW
      .mul(1.11)
      .add(0.18)
      .mul(smoothstep(0.48, 0.85, chip).mul(1.48).add(0.11));
    const cinderW = power
      .mul(min(1, fluxW.div(0.095)))
      .mul(flakeW)
      .toVar();
    power.assign(
      mix(cinderW, batchW.mul(0.56).add(0.89).mul(fluxW).mul(frontW), leadW),
    );
    tint.assign(mix(mix(tint, hotW, 0.28), hotW, leadW));
    size.assign(
      mix(size.mul(0.75), u.x.mul(0.007).add(0.021).mul(scaleFactor), leadW),
    );
  });
}
