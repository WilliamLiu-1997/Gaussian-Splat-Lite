import { SplatModifier } from "gaussian-splat-lite";
import { Vector3, Vector4 } from "three";
import { If, cos, float, mix, sin, vec2, vec3, vec4 } from "three/tsl";
import { cellsPer } from "./noiseMap.js";
import { reach } from "./reach.js";

// The rotation `a` applied after the rotation `b`.
export const after = (a, b) =>
  vec4(
    b.xyz.mul(a.w).add(a.xyz.mul(b.w)).add(a.xyz.cross(b.xyz)),
    a.w.mul(b.w).sub(a.xyz.dot(b.xyz)),
  );

export const weather = () => ({
  eye: { type: "vec3", value: new Vector3() },
  clock: { type: "float", value: 0 },
  gale: { type: "float", value: 1 },
  sent: { type: "vec4", value: new Vector4(-99, -99, -99, -99) },
});

// Where to look for ground between the eye, at 0, and the splat, at 1.
const sightline = [0.94, 0.88, 0.8, 0.73, 0.66, 0.58, 0.47, 0.36, 0.25];

/** Bend each blade in an arc, keeping its root fixed and its length intact. */
export function createGrassModifier(light, air, wake) {
  return new SplatModifier({
    uniforms: { ...weather(), pixel: { type: "float", value: 0.001 } },
    tsl: (splat, params) => {
      const { eye, clock } = params;
      const { center, renderOrigin, scale, rotation, color, shapeAmount } =
        splat;
      const rest = center.add(renderOrigin).toVar();
      // Sample the sightline before bending or shading a hidden patch.
      const blocked = (t) => {
        const p = mix(eye, rest, t);
        return light.land(p.xz).r.greaterThan(p.y);
      };
      If(
        sightline.map(blocked).reduce((a, b) => a.or(b)),
        () => {
          color.a.assign(0);
        },
      ).Else(() => {
        const along = color.a.sub(reach.base).div(reach.scale).toVar();
        const blade = along.greaterThan(0).toVar();

        If(blade, () => {
          // The first axis of the resting splat points up the blade.
          const axis = bladeAxis(rotation);
          const base = rest.sub(axis.mul(along)).toVar();
          const motion = grassMotion(air, wake, base.xz, params);
          bendBlade(
            splat,
            air,
            motion,
            axis,
            along,
            rest.sub(eye).length(),
            params,
          );
        });

        const p = center.add(renderOrigin).toVar();
        color.rgb.assign(light.grass(color.rgb, p, eye, clock));

        // Keep ground discs behind the grass in centre-depth order without
        // changing their projected size.
        If(blade.not(), () => {
          const sight = p.sub(eye).toVar();
          const back = scale.y
            .mul(3)
            .add(0.6)
            .div(sight.length())
            .add(1)
            .toVar();
          center.assign(eye.add(sight.mul(back)).sub(renderOrigin));
          scale.mulAssign(back);
          color.a.assign(1);
          shapeAmount.assign(0.9);
        });
      });
    },
  });
}

export function bladeAxis(q) {
  return vec3(
    q.y.mul(q.y).add(q.z.mul(q.z)).mul(-2).add(1),
    q.x.mul(q.y).add(q.w.mul(q.z)).mul(2),
    q.x.mul(q.z).sub(q.w.mul(q.y)).mul(2),
  ).toVar();
}

export function grassMotion(air, wake, root, { clock, gale, sent }) {
  // Sample the load at this root as the gust passes, then spring slightly past rest.
  const lean = float(0).toVar();
  const strength = gale.add(air.recoil).toVar();
  If(strength.notEqual(0), () => {
    // Once the wind stops, recover in place without following the next front.
    const now = gale.equal(0).select(air.released, clock).toVar();
    const load = (time) => air.flow(root, time, strength, sent).blow;
    lean.assign(
      load(now)
        .mul(0.73)
        .add(load(now.sub(0.26)).mul(0.37))
        .sub(load(now.sub(0.68)).mul(0.1)),
    );
  });
  const pressed = wake.lean(root).toVar();
  const flat = pressed.length().min(1).toVar();
  return { root, lean, pressed, flat };
}

export function bendBlade(
  splat,
  air,
  motion,
  axis,
  along,
  far,
  { clock, pixel },
  bladeStretch = 1,
) {
  const { center, rotation, scale, color, shapeAmount } = splat;
  const { root, lean, pressed, flat } = motion;
  const eddy = air.field(
    root.sub(air.direction.mul(clock.mul(2.2))).mul(cellsPer(1.55)),
  );
  const flutter = eddy.a.mul(5).add(clock.mul(5.5)).add(axis.x.mul(2.4));

  // Stems in a tuft sway together, each at its own natural frequency.
  const rest = air.field(
    root.sub(air.direction.mul(clock.mul(1.12))).mul(cellsPer(0.96)),
  );
  const length = scale.z.div(bladeStretch).toVar();
  const flex = rest.a.mul(0.6).add(0.7).mul(length.add(0.62));
  const phase = axis.x
    .mul(13)
    .add(axis.z.mul(19))
    .add(clock.mul(length.mul(-3).add(4.5)));
  const idle = rest.rb
    .sub(0.5)
    .mul(0.55)
    .add(vec2(sin(phase), cos(phase)).mul(0.085))
    .mul(flex);

  const curve = air.direction
    .mul(lean.mul(sin(flutter).mul(0.62).add(3.25)))
    .add(air.side.mul(eddy.g.sub(0.5).mul(3.2)).mul(lean))
    .add(idle)
    .mul(flat.mul(-0.94).add(1))
    .add(pressed.mul(9.4))
    .toVar();
  const magnitude = curve.length().max(0.01).toVar();
  const way = curve.div(magnitude).toVar();
  const bend = magnitude.div(bladeStretch).toVar();
  const normal = vec3(way.y, 0, way.x.negate()).toVar();

  // Integrate the rotating tangent, then continue straight once flat.
  const angle = bend.mul(along).min(1.46).toVar();
  const straight = along.sub(angle.div(bend)).toVar();
  const slide = cos(angle)
    .oneMinus()
    .div(bend)
    .add(straight.mul(sin(angle)));
  const rise = sin(angle)
    .div(bend)
    .add(straight.mul(cos(angle)));
  const tangent = axis.sub(normal.mul(normal.dot(axis)));
  center.addAssign(
    normal
      .cross(axis)
      .mul(slide)
      .add(tangent.mul(rise.sub(along))),
  );
  const half = angle.mul(0.5);
  rotation.assign(after(vec4(normal.mul(sin(half)), cos(half)), rotation));

  const tip = along.div(scale.z).min(1).toVar();
  const sheen = sin(angle).pow(2).mul(tip).mul(flat.oneMinus());
  color.rgb.addAssign(vec3(0.084, 0.088, 0.074).mul(sheen));
  color.rgb.mulAssign(flat.mul(-0.19).add(1));
  shapeAmount.assign(0.105);
  color.a.assign(0.94);
  scale.y.assign(scale.y.max(far.mul(pixel.mul(0.265).max(0.000185))));
  scale.z.assign(scale.y.mul(0.46));
  return sheen.mul(eddy.r.mul(1.85).add(0.3));
}
