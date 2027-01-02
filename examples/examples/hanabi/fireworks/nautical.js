import {
  If,
  cos,
  float,
  int,
  mix,
  sin,
  smoothstep,
  sqrt,
  step,
  vec3,
} from "three/tsl";
// An airborne half-shell. Low silver spray traces its open equator.
export default {
  variants: ["潮冠半球", "浪中双穹", "横渡浪峰", "错时涌金"],
  stars: 634,
  drag: 1.56,
  gravity: 1.12,
  life: 2.62,
  trail: 0.72,
  shape({
    spiral,
    dir,
    angle,
    speed,
    s,
    gravity,
    variant,
    id,
    delay,
    paint,
    heart,
    strand,
    honey,
    secondary,
    life,
    ash,
    scatter,
    filament,
  }) {
    const elevation = spiral.mul(0.98).add(0.02);
    const rim = sqrt(elevation.mul(elevation).oneMinus());
    dir.assign(
      vec3(rim.mul(cos(angle)), elevation.mul(0.87), rim.mul(sin(angle))),
    );
    speed.assign(s.y.mul(0.102).add(0.91));
    gravity.mulAssign(float(1.08).sub(elevation.mul(0.36)));
    If(variant.equal(int(1)).and(id.lessThan(0.36)), () => {
      speed.mulAssign(0.59);
      delay.addAssign(s.x.mul(0.12).add(0.24));
      paint.assign(heart);
    });
    If(variant.equal(int(2)), () => {
      dir.y.mulAssign(dir.x.mul(0.29).add(0.58));
      delay.addAssign(dir.x.add(1).mul(0.39));
      dir.z.mulAssign(0.88);
      strand.mulAssign(1.58);
    });
    If(variant.equal(int(3)), () => {
      const overtone = step(0.64, id);
      dir.y.assign(elevation.mul(0.77).add(s.z.mul(0.061)));
      delay.addAssign(overtone.mul(0.39).add(s.y.mul(0.13)));
      speed.mulAssign(float(1.03).sub(overtone.mul(0.46)));
      strand.mulAssign(float(1.2).sub(overtone.mul(0.83)));
      paint.assign(mix(honey, heart, overtone));
    });
    If(elevation.lessThan(0.16), () => {
      speed.mulAssign(s.x.mul(0.13).add(0.99));
      paint.assign(secondary);
      strand.mulAssign(1.92);
      life.mulAssign(s.z.mul(0.27).add(0.61));
    });
    ash.assign(mix(paint, vec3(0.85, 0.91, 1), 0.28));
    scatter.assign(0.74);
    filament.assign(0.63);
  },
  burn({ power, q, s, variant }) {
    power.mulAssign(
      smoothstep(0, 0.15, q.sub(s.x.mul(0.11)))
        .mul(0.76)
        .add(0.12),
    );
    If(variant.greaterThanEqual(int(2)), () => {
      power.mulAssign(0.78);
    });
  },
};
