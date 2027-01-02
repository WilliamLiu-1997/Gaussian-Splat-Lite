import {
  If,
  float,
  int,
  mix,
  select,
  smoothstep,
  step,
  vec3,
  vec4,
} from "three/tsl";
import { risingEffects } from "../../fireworks/nobori.js";
import { u as ascentDrag, riseGain, riseNorm } from "../../show/metres.js";

// Reserve two flights per aerial bank. An active flight can change slots
// when a different shell breaks. Its random grains use local indices.
export const flightSlots = 2450;
export const reserved = 3 + 2 * flightSlots;

export function lift(p) {
  const {
    liftIndex,
    grainId,
    targetA,
    targetB,
    styleA,
    styleB,
    infoA,
    infoB,
    sockets,
    index,
    pool,
    u,
    metres,
    pos,
    g,
    intensity,
    size,
    power,
    tint,
    copper,
    honey,
  } = p;
  liftIndex.assign(float(grainId));
  const second = index.greaterThanEqual(pool.add(flightSlots + 3));
  const target = select(second, targetB, targetA).toVar();
  const liftStyle = select(second, styleB, styleA).toVar();
  const flightInfo = select(second, infoB, infoA).toVar();
  const socketL = select(second, sockets.zw, sockets.xy);

  // The first four slots include the muzzle flash even on a dark ascent.
  If(
    target.w
      .greaterThanEqual(0)
      .and(liftIndex.lessThan(4).or(liftStyle.x.greaterThanEqual(0.15))),
    () => {
      const liftDuration = flightInfo.x;
      const liftExposure = flightInfo.y;
      const ornament = int(flightInfo.z);
      // Only the flight signature follows a rising shell through both
      // slots. Scramble its grain sequence without touching the head.
      If(liftIndex.greaterThanEqual(4), () => {
        u.assign(u.add(liftStyle.zwz.mul(vec3(0.577, 0.371, 0.193))).fract());
      });
      const progress = target.w.max(0);
      const a = select(
        liftIndex.greaterThanEqual(4),
        liftIndex
          .sub(4)
          .add(u.z)
          .div(flightSlots - 4),
        progress,
      ).toVar();
      const dt = progress.sub(a).max(0).mul(liftDuration).toVar();

      // Linear drag under gravity. The height derivative reaches zero
      // exactly at the break and the horizontal velocity decays smoothly.
      const gammaL = float(ascentDrag);
      const gainL = float(riseGain);
      const normL = float(riseNorm);
      const coastL = gammaL.negate().mul(a).exp().oneMinus().toVar();
      const arc = gainL.mul(coastL).sub(gammaL.mul(a)).div(normL);
      const alongL = gainL.mul(coastL).div(gainL.sub(1));
      const windL = liftStyle.zw.div(metres);
      const lift = vec4(target.xyz.div(metres), target.w).toVar();
      const tubeL = vec3(socketL.x, flightInfo.w, socketL.y)
        .div(metres)
        .toVar();
      const acrossL = mix(tubeL.xz, lift.xz, alongL).add(
        windL.mul(a.sub(alongL)),
      );
      pos.assign(vec3(acrossL.x, mix(tubeL.y, lift.y, arc), acrossL.y));

      // Fast, small grains decelerate almost immediately. A few heavier
      // flecks coast and separate before cooling. Never accumulate frames.
      const fleckL = u.y.mul(u.y);
      const brakeL = float(13.1).sub(fleckL.mul(6.3));
      const slipL = brakeL.negate().mul(dt).exp().oneMinus().div(brakeL);
      const velL = gammaL
        .mul(gainL.mul(coastL.oneMinus()).sub(1))
        .div(normL.mul(liftDuration));
      const sideL = gammaL.mul(gainL).mul(coastL.oneMinus()).div(gainL.sub(1));
      const velSideL = lift.xz
        .sub(tubeL.xz)
        .sub(windL)
        .mul(sideL)
        .add(windL)
        .div(liftDuration);
      const velocity = vec3(
        velSideL.x,
        lift.y.sub(tubeL.y).mul(velL),
        velSideL.y,
      );
      pos.addAssign(velocity.mul(fleckL.mul(0.16).add(0.08).mul(slipL)));
      pos.y.subAssign(g.mul(dt.sub(slipL)).div(brakeL));
      pos.addAssign(u.sub(0.5).mul(slipL).mul(dt.mul(1.6).add(1)));

      // Evaluate the burn at release, not the current head position. The
      // flight signature stays with this shell across a bank hand-off.
      const traceL = step(0.15, liftStyle.x);
      const heat = smoothstep(
        liftStyle.y.mul(mix(0.39, 0.66, traceL)),
        liftStyle.y,
        a,
      )
        .oneMinus()
        .toVar();
      const tickL = a
        .mul(liftDuration)
        .mul(liftStyle.w.mul(0.31).fract().mul(0.17).add(0.92));
      const glintL = tickL
        .mul(13.7)
        .add(liftStyle.w)
        .sin()
        .add(tickL.mul(32.3).add(liftStyle.z).sin().mul(0.51))
        .toVar();
      const flicker = glintL.mul(0.11).add(0.84);
      // Short isolated glints for a stray spark. A designed tracer burns
      // through the gaps but sheds its coarser grains in little groups.
      heat.mulAssign(mix(smoothstep(0.34, 1.22, glintL), 1, traceL));
      const sheddingL = smoothstep(-0.78, 0.97, glintL).mul(1.15).add(0.27);
      intensity.assign(liftExposure.mul(liftStyle.x));
      size.assign(u.z.mul(0.021).add(0.019).add(fleckL.mul(0.008)));
      const emberL = dt
        .negate()
        .mul(mix(10.7, 3.76, fleckL))
        .exp()
        .mul(smoothstep(0.46, 0.94, dt).oneMinus());
      power.assign(
        traceL
          .mul(0.36)
          .mul(sheddingL)
          .mul(emberL)
          .mul(fleckL)
          .mul(fleckL)
          .mul(heat)
          .mul(flicker)
          .mul(step(a, progress)),
      );
      tint.assign(mix(copper, honey, dt.mul(-6.4).exp()));
      If(liftIndex.lessThan(2), () => {
        size.assign(
          mix(0.091, 0.233, liftIndex).mul(liftStyle.x.mul(0.46).add(0.87)),
        );
        power.assign(mix(1.46, 0.062, liftIndex).mul(heat).mul(flicker));
        tint.assign(vec3(1, 0.52, 0.18));
      }).ElseIf(liftIndex.lessThan(4), () => {
        pos.assign(tubeL);
        intensity.assign(liftExposure.mul(liftStyle.x.mul(0.38).add(0.098)));
        size.assign(mix(0.19, 0.46, liftIndex.sub(2)));
        power.assign(
          mix(1.32, 0.086, liftIndex.sub(2)).mul(
            progress.mul(-24).mul(liftDuration).exp(),
          ),
        );
        tint.assign(copper);
      });
      If(
        ornament
          .equal(4)
          .and(liftIndex.lessThan(2).or(liftIndex.greaterThanEqual(4))),
        () => {
          tint.assign(
            mix(vec3(0.92, 0.95, 1), honey, dt.mul(5).min(1).mul(0.39)),
          );
          If(liftIndex.greaterThanEqual(4), () => {
            power.assign(
              sheddingL
                .mul(0.45)
                .mul(emberL)
                .mul(fleckL)
                .mul(u.y)
                .mul(heat)
                .mul(flicker)
                .mul(step(a, progress)),
            );
          });
        },
      );
      risingEffects({
        ...p,
        progress,
        lift,
        liftStyle,
        liftDuration,
        liftExposure,
        ornament,
        gammaL,
        gainL,
        normL,
        windL,
        tubeL,
      });
    },
  );
}
