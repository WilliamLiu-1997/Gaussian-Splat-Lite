import {
  If,
  exp,
  float,
  int,
  mix,
  smoothstep,
  step,
  uint,
  uvec3,
  vec3,
  vec4,
} from "three/tsl";
import { gravity as earthG, unit } from "../../show/metres.js";
import { smokeAttenuation } from "../smoke-transport.js";
import { burn } from "./burn.js";
import { flightSlots, lift } from "./lift.js";
import { flight, release } from "./motion.js";
import { aerialProjection, groundProjection } from "./project.js";
import { scramble, unpack } from "./seed.js";

// A hot fleck and its daughter share the same seed and release clock.
// Never pair across the boundary of the retained part of a trail.
function pairGrains({
  index,
  lane,
  stars,
  pool,
  timing,
  residueInfo,
  noiseKey,
  forkSide,
  grainId,
}) {
  If(
    index
      .lessThan(pool)
      .and(lane.greaterThan(1.5))
      .and(timing.y.greaterThan(0.65)),
    () => {
      const side = lane.sub(lane.mul(0.5).floor().mul(2)).toVar();
      const first = index.sub(side.mul(stars)).toVar();
      const second = first.add(stars);
      const together = first
        .greaterThanEqual(residueInfo.x)
        .or(second.lessThan(residueInfo.x));
      const chance = first.mul(0.01723).add(noiseKey.mul(0.135)).fract();
      If(
        together.and(second.lessThan(pool)).and(chance.lessThan(0.165)),
        () => {
          forkSide.assign(side.mul(2).sub(1));
          lane.subAssign(side);
          grainId.assign(uint(first));
        },
      );
    },
  );
}

function flash({
  pos,
  base,
  radius,
  liftIndex,
  age,
  size,
  power,
  noiseKey,
  breakGain,
  tint,
  primary,
}) {
  // Three slots share one fuse, with a sharp core and a softer envelope.
  const outer = step(2, liftIndex);
  const width = mix(mix(0.025, 0.082, liftIndex), 0.24, outer);
  const gain = mix(mix(10, 1.95, liftIndex), 0.37, outer);
  const decay = noiseKey.mul(0.381966).fract().mul(4.7).add(14.6);
  pos.assign(base);
  size.assign(radius.mul(width).mul(age.min(0.38).add(0.74)));
  power.assign(breakGain.mul(gain).mul(exp(age.negate().mul(decay))));
  power.mulAssign(smoothstep(0.2, 0.38, age).oneMinus());
  tint.assign(mix(primary, vec3(1, 0.78, 0.49), 0.74));
  power.mulAssign(smoothstep(0, 3, pos.y));
  power.mulAssign(radius.mul(0.058).clamp(0.44, 1));
}

function breakShell(p, groundOnly) {
  release(p, groundOnly);
  const {
    age,
    delay,
    emission,
    visibleLife,
    lane,
    filament,
    liftIndex,
    ground,
  } = p;
  const lit = age
    .greaterThanEqual(delay)
    .and(emission.greaterThanEqual(0))
    .and(emission.lessThanEqual(visibleLife.add(p.flight)))
    .and(
      lane.lessThan(1.5).or(filament.notEqual(0)).or(p.flight.greaterThan(0)),
    );
  const trail = () => {
    flight(p, groundOnly);
    burn(p, groundOnly);
    if (groundOnly) groundProjection(p);
    else aerialProjection(p);
  };
  if (groundOnly) If(lit, trail);
  else
    If(ground.equal(int(0)).and(liftIndex.lessThan(3)), () => flash(p)).ElseIf(
      lit,
      trail,
    );
}

function finish({
  center,
  scale,
  shapeAmount,
  color,
  renderOrigin,
  pos,
  size,
  extentZ,
  tint,
  power,
  intensity,
  opacityHeadroom,
  metres,
}) {
  center.assign(pos.mul(metres).sub(renderOrigin));
  scale.assign(vec3(size, size, size.mul(extentZ)).mul(metres));
  power.mulAssign(intensity);

  // Bound the footprint of a bright star while retaining its HDR peak.
  shapeAmount.assign(0);
  If(power.greaterThan(1).and(opacityHeadroom.greaterThan(0)), () => {
    const excess = power.sub(1);
    const wide = opacityHeadroom.mul(excess).div(excess.add(1)).add(1);
    shapeAmount.assign(wide.log().mul(Math.E).add(1).sqrt().sub(1).mul(0.25));
  });
  color.assign(vec4(tint.mul(power.max(1)), power.clamp(0, 1)));
}

// Build one node graph per bank. Each particle can be evaluated at any show
// time using just its storage index and the current cue.
export function particles(splat, uniforms, groundOnly) {
  const { storageIndex } = splat;
  const { origin, model, timing, pool, bankWidth, primary, exposure } =
    uniforms;
  const metres = float(unit);
  const index = float(storageIndex);
  const stars = model.x;
  const star = float(storageIndex.mod(uint(stars))).toVar();
  const noiseKey = timing.w;
  const base = origin.xyz.div(metres).toVar();
  const p = {
    ...splat,
    ...uniforms,
    metres,
    index,
    stars,
    star,
    noiseKey,
    base,
    age: timing.x,
    g: float(earthG).div(metres),
    radius: origin.w.div(metres),
    span: bankWidth.div(metres),
    drag: model.y.toVar(),
    gravity: model.z.toVar(),
    spiral: star.add(0.5).div(stars),
    lane: index.div(stars).floor().toVar(),
    samples: pool.div(stars),
    grainId: uint(storageIndex).toVar(),
    forkSide: float(0).toVar(),
    liftIndex: pool.add(2).sub(index).toVar(),
    honey: vec3(1, 0.54, 0.13),
    copper: vec3(1, 0.242, 0.028),
    pos: vec3(base).toVar(),
    tint: vec3(primary).toVar(),
    power: float(0).toVar(),
    opacityHeadroom: float(0).toVar(),
    size: float(0.04).toVar(),
    extentZ: float(1).toVar(),
    intensity: float(exposure).toVar(),
  };

  const rising = index.greaterThanEqual(pool.add(3));
  if (!groundOnly) {
    pairGrains(p);
    If(rising, () => {
      p.grainId.assign(uint(index.sub(pool).sub(3)).mod(uint(flightSlots)));
    });
  }

  const bits = scramble(
    uvec3(
      uint(star).add(uint(noiseKey).mul(uint(907))),
      p.grainId.add(uint(1)),
      uint(star).add(uint(71)),
    ),
    uvec3,
  ).toVar();
  p.id = float(bits.z).mul(1 / 4294967296);
  p.s = unpack(bits.x).toVar();
  p.u = unpack(bits.y).toVar();

  const active = exposure.greaterThan(0);
  if (groundOnly) If(active, () => breakShell(p, true));
  else If(rising, () => lift(p)).ElseIf(active, () => breakShell(p, false));
  If(p.pos.y.lessThan(0), () => {
    p.power.assign(0);
  });
  if (!groundOnly) smokeAttenuation(p);
  finish(p);
}
