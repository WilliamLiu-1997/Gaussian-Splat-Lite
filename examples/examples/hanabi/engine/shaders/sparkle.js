import {
  If,
  cos,
  float,
  floor,
  fract,
  mix,
  pow,
  sin,
  smoothstep,
  vec3,
} from "three/tsl";

// A grain keeps the light it had at release. Only the head and its
// halo brighten their last pulses.
function pulse({ lane, fade }, clock, attack, end, gain) {
  const age = fract(clock);
  const glow = smoothstep(0, attack, age)
    .mul(smoothstep(attack, end, age).oneMinus())
    .mul(gain)
    .toVar();
  If(lane.lessThan(1.5), () => {
    glow.mulAssign(fade.oneMinus().mul(0.84).add(1));
  });
  return glow;
}

export function sparkle(p, cycle, width) {
  const { s, id } = p;
  const drift = sin(s.z.mul(5.61).add(cycle.mul(2.03)))
    .mul(0.073)
    .add(sin(id.mul(9.4).add(cycle.mul(3.27))).mul(0.041));
  const gain = cos(cycle.mul(2.42).add(s.y.mul(8)))
    .mul(0.13)
    .add(0.87);
  return pulse(
    p,
    cycle.add(drift),
    s.y.mul(0.064).add(0.141),
    s.z.mul(0.11).add(width),
    gain,
  );
}

// Coarse stars cool later without changing the colour or travel clocks.
export function ringFinish(
  { life, delay, fadeStart, coolingTail, s },
  end,
  seconds,
) {
  life.assign(end.sub(delay));
  fadeStart.assign(
    float(0.69).sub(s.z.mul(0.25)).mul(seconds).div(life).oneMinus(),
  );
  coolingTail.assign(
    s.z.mul(0.34).add(0.18).add(pow(s.x, 6).mul(0.34)).mul(seconds),
  );
}

// Each star has a fixed offset. The smoke sees the mean timing.
export function colourChange(begin, end, stagger) {
  return {
    shader: (clock, s) =>
      smoothstep(begin, end, clock.sub(s.z.sub(0.5).mul(stagger))),
    light: (from, to, age) => ringLight(from, to, age, begin, end),
  };
}

function ringLight(from, to, age, begin, end) {
  if (age <= begin) return { ink: from };
  if (age >= end) return { ink: to };
  const t = (age - begin) / (end - begin);
  const blend = t * t * (3 - 2 * t);
  return { ink: from.map((c, i) => c + (to[i] - c) * blend) };
}

// Sample rise time, burn length and peak only while the star is dark.
export function scintillate(p, clock, width) {
  const { s, q, phase, id } = p;
  const slowed = clock.sub(s.y.add(1).mul(0.085).mul(q).mul(phase));
  const time = slowed.add(sin(s.z.mul(5.61).add(slowed.mul(2.27))).mul(0.079));
  const seed = floor(time);
  const heat = fract(seed.mul(0.618034).add(s.y).add(id.mul(0.411)));
  const fuel = fract(seed.mul(0.414214).add(s.x).add(s.z.mul(0.737)));
  return pulse(
    p,
    time,
    heat.mul(0.073).add(0.103),
    fuel.mul(0.19).add(width).sub(0.036),
    heat.mul(0.28).add(0.77),
  );
}

export function incandescent({ lane, size, tint, hot }, glow, amount) {
  const peak = glow.mul(amount);
  If(lane.lessThan(1.5), () => {
    size.mulAssign(peak.mul(0.13).add(1));
  });
  tint.assign(mix(tint, vec3(1, 0.94, 0.82), peak.mul(0.23).mul(hot)));
}
