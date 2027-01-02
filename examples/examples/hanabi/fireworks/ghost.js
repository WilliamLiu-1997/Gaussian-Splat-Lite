import { If, abs, atan, cos, int, mix, smoothstep } from "three/tsl";
// Ghost shell. Successive sectors light up on the same expanding front.
export default {
  variants: ["追光环", "双向回旋", "幽灵纬线", "螺旋隐现"],
  stars: 800,
  drag: 1.45,
  gravity: 1.02,
  life: 3.44,
  trail: 0.38,
  shape({ strand, filament, speed, s, tip, life }) {
    // The dark intervals are part of the effect. A short trace must not
    // bridge successive coloured portions of the same moving star.
    strand.mulAssign(0.32);
    filament.mulAssign(0.12);
    speed.assign(s.z.mul(0.047).add(0.967));
    tip.mulAssign(1.31);
    life.mulAssign(s.x.mul(0.12).add(0.93));
  },
  burn({ q, s, dir, variant, tint, primary, secondary, heart, power }) {
    const clockGhost = q.add(s.x.sub(0.5).mul(0.074)).add(dir.z.mul(0.023));
    const azimuth = atan(
      dir.y.add(dir.z.mul(0.21)),
      dir.x.sub(dir.z.mul(0.17)),
    );
    const wavefront = azimuth.sub(q.mul(3.3)).toVar();
    If(variant.equal(int(1)), () => {
      wavefront.assign(abs(azimuth).mul(3.0).add(q.mul(4.8)));
    });
    If(variant.equal(int(2)), () => {
      wavefront.assign(dir.y.mul(10.0).add(q.mul(5.5)));
    });
    If(variant.equal(int(3)), () => {
      wavefront.assign(azimuth.mul(3.0).add(dir.z.mul(8)).sub(q.mul(5.3)));
    });
    const lightGate = smoothstep(
      0.16,
      0.76,
      cos(wavefront.add(s.y.sub(0.5).mul(0.31))),
    );
    const restG = smoothstep(
      0.27,
      0.67,
      clockGhost.add(dir.y.mul(0.085)),
    ).oneMinus();
    const relightG = smoothstep(0.68, 0.78, clockGhost);
    tint.assign(mix(primary, secondary, smoothstep(0.46, 0.73, clockGhost)));
    tint.assign(
      mix(tint, heart, smoothstep(1.71, 2.16, clockGhost.add(dir.y.mul(0.21)))),
    );
    power.mulAssign(
      restG.mul(0.81).add(0.008).add(relightG.mul(1.47).mul(lightGate)),
    );
  },
};
