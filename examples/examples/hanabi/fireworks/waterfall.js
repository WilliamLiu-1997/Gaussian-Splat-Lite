import {
  If,
  abs,
  cos,
  exp,
  float,
  floor,
  fract,
  int,
  min,
  mix,
  round,
  sin,
  smoothstep,
  step,
  vec3,
} from "three/tsl";
export const curtainDuration = 1.25;

// A straight golden curtain and three clustered waterfalls.
export default {
  ground: true,
  stars: 464,
  drag: 1.25,
  gravity: 0,
  life: 2.12,
  trail: 1.18,
  profiles: {
    0: { stars: 732, drag: 0.8, life: 1.83, trail: 1.4 },
  },
  variants: ["金线瀑布", "弧顶流瀑", "分幕珠帘", "连瓣垂瀑"],
  shape({
    base,
    span,
    variant,
    spiral,
    star,
    noiseKey,
    id,
    s,
    handoff,
    flight,
    liftGain,
    delay,
    arrival,
    speed,
    radius,
    drag,
    dir,
    tip,
    scatter,
    glitter,
    paint,
    primary,
    secondary,
    ash,
    copper,
  }) {
    const axis = round(base.x.div(span.mul(0.978)).add(2.5))
      .sub(2.5)
      .toVar();
    If(variant.equal(int(0)), () => {
      // Preserve the original even spacing and fall. The carrier travels
      // from ground level unlit, including any grains shed on the way up.
      const across = axis.add(spiral).sub(0.5);
      const top = float(22.5).toVar();
      const nozzleW = floor(spiral.mul(4));
      base.x.assign(span.mul(axis.add(nozzleW.add(0.5).mul(0.25)).sub(0.5)));
      // Four fixed sources per bank. Neighbouring strands share a
      // small depth bias, then fan out gently as they turn over.
      base.z.addAssign(
        fract(axis.mul(4).add(nozzleW).mul(0.754878).add(0.41))
          .sub(0.5)
          .mul(0.52),
      );
      const bundleW = floor(star.div(12));
      const tiltW = fract(bundleW.mul(0.56984).add(noiseKey.mul(0.0137))).sub(
        0.5,
      );
      const depthW = tiltW
        .mul(0.82)
        .add(id.sub(0.5).mul(1.28))
        .add(s.y.sub(0.5).mul(0.38));
      handoff.assign(
        vec3(
          span.mul(across).sub(base.x),
          top.add(s.y.sub(0.5).mul(0.44)),
          depthW,
        ),
      );
      flight.assign(top.mul(0.015).add(0.47));
      liftGain.assign(0);
      delay.assign(s.x.mul(curtainDuration));
      // A slight sideways spread at turnover, damped by the existing drag.
      arrival.x.assign(s.y.sub(0.5).mul(0.38).add(tiltW.mul(0.22)));
      arrival.z.assign(depthW.mul(0.56).add(s.z.sub(0.5).mul(0.26)));
      speed.assign(float(1).div(radius.mul(drag)));
      dir.assign(arrival);
      tip.assign(0.57);
      scatter.assign(0.61);
      glitter.assign(1.73);
      paint.assign(mix(primary, secondary, step(0.78, s.z)));
      ash.assign(mix(paint, copper, 0.42));
    }).Else(() => {
      const packets = floor(fract(noiseKey.mul(0.61803)).mul(3)).add(3);
      const packet = floor(spiral.mul(packets));
      const code = packet.add(noiseKey.mul(0.015625));
      const groupW = fract(sin(vec3(14.13, 6.31, 10.71).mul(code)).mul(527.43));
      const sourceX = axis
        .add(packet.add(0.24).add(groupW.x.mul(0.52)).div(packets))
        .sub(0.5);
      const spreadX = s.x.sub(0.5).mul(0.34).add(id.sub(0.5).mul(0.17));
      const across = sourceX.add(spreadX);
      const edge = min(1, abs(across).div(3));
      const top = float(0).toVar();
      If(variant.equal(int(1)), () => {
        top.assign(edge.mul(edge).oneMinus().mul(14).add(12));
        delay.assign(edge.mul(0.58).add(groupW.z.mul(0.19)));
      })
        .ElseIf(variant.equal(int(2)), () => {
          const upper = smoothstep(-0.22, 0.25, cos(sourceX.mul(6.283185)));
          top.assign(upper.mul(10).add(15));
          delay.assign(upper.mul(0.42).add(groupW.z.mul(0.22)));
        })
        .Else(() => {
          top.assign(cos(sourceX.mul(6.283185)).mul(4.6).add(21));
          delay.assign(
            sin(sourceX.mul(6.283185)).add(1).mul(0.23).add(groupW.z.mul(0.29)),
          );
        });
      top.addAssign(groupW.y.sub(0.5).mul(5.9).add(s.y.sub(0.5).mul(6.8)));
      delay.addAssign(fract(noiseKey.mul(0.33)).mul(0.12).add(s.z.mul(0.63)));
      base.x.assign(span.mul(sourceX));
      handoff.assign(
        vec3(
          span.mul(spreadX),
          top,
          id.sub(0.5).mul(4.8).add(groupW.x.sub(0.5).mul(3.3)),
        ),
      );
      flight.assign(top.mul(0.016).add(0.38).add(s.x.mul(0.1)));
      // Carry the spread through the turnover before the downward spray.
      arrival.assign(
        vec3(handoff.x.mul(0.79), id.mul(4.9).add(1.7), handoff.z.mul(0.77)),
      );
      speed.assign(float(1).div(radius.mul(drag)));
      dir.assign(vec3(arrival.x, 0, arrival.z));
      tip.assign(0.52);
      scatter.assign(0.78);
      glitter.assign(2.23);
      paint.assign(mix(primary, secondary, step(0.88, s.x)));
      ash.assign(mix(paint, copper, 0.55));
    });
  },
  motion({ s, variant, pos, q, handoff, k, g, fallTime, dustTime }) {
    // The descending shower is ejected at turnover. Choose its initial
    // downward speed from its height and travel time. The main integrator
    // already accounts for gravity and the braking of detached sparks.
    const fallW = s.x.mul(0.32).add(1.92).add(s.z.mul(0.17)).toVar();
    If(variant.equal(int(0)), () => {
      fallW.assign(float(1.74).sub(s.x.mul(0.125)).add(s.z.sub(0.5).mul(0.1)));
      pos.x.addAssign(s.x.sub(0.56).mul(q).mul(0.69));
    }).Else(() => {
      fallW.addAssign(handoff.y.sub(19).mul(0.014));
      pos.x.addAssign(s.y.sub(0.48).mul(q).mul(0.82));
    });
    const slideW = exp(k.negate().mul(fallW)).oneMinus().div(k);
    const jetW = handoff.y.sub(g.mul(fallW.sub(slideW)).div(k)).div(slideW);
    pos.y.subAssign(
      jetW.mul(fallTime.add(exp(k.negate().mul(q)).mul(dustTime))),
    );
  },
  burn({ variant, power, pos, t, s, q, tint, copper }) {
    If(variant.equal(int(0)), () => {
      power.mulAssign(
        smoothstep(0.35, 3.2, pos.y)
          .mul(0.79)
          .mul(smoothstep(0, 0.085, t).mul(0.86).add(0.14)),
      );
    }).Else(() => {
      // An ember keeps the brightness it had at release. Old sparks at the
      // apex never light up in unison when their parent brightens below.
      const ignite = s.x.mul(0.26).add(0.11);
      power.mulAssign(
        smoothstep(ignite, ignite.add(0.36), q).mul(0.98).add(0.022),
      );
      power.mulAssign(
        s.y
          .mul(0.57)
          .add(0.29)
          .mul(smoothstep(0.3, 3.7, pos.y)),
      );
      tint.assign(mix(tint, copper, smoothstep(0.78, 1.94, q).mul(0.47)));
    });
  },
};
