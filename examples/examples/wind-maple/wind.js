import { SplatModifier } from "gaussian-splat-lite";
import { DataTexture, LinearFilter, RepeatWrapping } from "three";
import {
  If,
  cos,
  cross,
  float,
  floor,
  fract,
  normalize,
  sin,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

// Four smooth, periodic noise channels shared by the crown, the shadow
// casters and the grass. Advect at different speeds to break up wave fronts.
function breezeMap() {
  let seed = 321533;
  const lattice = Uint8Array.from({ length: 64 * 64 * 4 }, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed >>> 24;
  });
  const data = new Uint8Array(256 * 256 * 4);
  const fade = (x) => x * x * (3 - 2 * x);
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const i = x >> 2,
        j = y >> 2,
        u = fade((x & 3) * 0.25),
        v = fade((y & 3) * 0.25);
      for (let k = 0; k < 4; k++) {
        const at = (a, b) => lattice[4 * ((a & 63) + 64 * (b & 63)) + k];
        const a = at(i, j) * (1 - u) + at(i + 1, j) * u;
        const b = at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u;
        data[4 * (x + y * 256) + k] = Math.round(a * (1 - v) + b * v);
      }
    }
  const map = new DataTexture(data, 256, 256);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}
export const windMap = breezeMap();
const field = (p) =>
  texture(windMap, p.add(0.125).div(64)).level(0).mul(2).sub(1).toVar();
function bank(xz, t) {
  return field(xz.sub(vec2(3.4, 0.73).mul(t)).mul(vec2(0.297, 0.43)));
}

// A fixed trunk and two smooth compliance ramps shared at all forks.
// Rotate around the crown base in the wind plane, then add a smaller crosswind.
export function canopyMotion(p, t, reach, flex) {
  const x = p.x,
    y = p.y,
    z = p.z;
  const phase = t.sub(x.mul(0.135)).sub(z.mul(0.085)).sub(y.mul(0.066)).toVar();
  const air = bank(p.xz, t.sub(y.mul(0.066)));
  const front = air.x.mul(1.13).add(air.z.mul(0.46)).toVar();
  // The crown answers the gusts and lulls that cross the grass around it.
  const gust = front
    .mul(0.46)
    .add(0.62)
    .add(sin(t.mul(0.81).sub(z.mul(0.27))).mul(0.12))
    .max(0.05)
    .mul(strength)
    .toVar();
  const wave = sin(
    phase.mul(3.27).add(air.y.mul(0.94)).sub(reach.mul(0.29)).add(z.mul(0.35)),
  ).toVar();
  const tip = sin(phase.mul(7.83).add(y.mul(2.14)).sub(z.mul(1.59))).toVar();
  const bend = gust.mul(flex).toVar();
  // Keep high-frequency flutter off load-bearing wood. Both rotations
  // use the same rest position to avoid accumulating drift.
  const lean = bend
    .mul(wave.mul(0.016).add(0.046).add(tip.mul(flex).mul(0.003)))
    .toVar();
  const rollSide = bend
    .mul(sin(phase.mul(2.46).add(y.mul(0.24))))
    .mul(0.021)
    .toVar();
  const dy = y.sub(1.8),
    dx = x.add(0.08);
  const a = sin(lean),
    b = sin(rollSide);
  const ca = cos(lean),
    cb = cos(rollSide);
  const lifted = dy.mul(ca).sub(dx.mul(a)).toVar();
  const shift = vec3(
    dx.mul(ca.sub(1)).add(dy.mul(a)),
    lifted.mul(cb).sub(z.mul(b)).sub(dy),
    z.mul(cb.sub(1)).add(lifted.mul(b)),
  ).toVar();
  return { shift, gust, tip };
}
export function leafAngle(stem, t, tip, gust) {
  const a = stem.x
    .mul(23.74)
    .add(stem.z.mul(31.46))
    .add(stem.y.mul(17))
    .toVar();
  const flip = sin(t.mul(7.63).add(a).add(tip))
    .add(sin(t.mul(11.38).sub(a.mul(2.02))).mul(0.42))
    .toVar();
  const angle = flip.mul(gust.min(2.3)).mul(0.278).toVar();
  return angle;
}

const strength = 1.17;

export function canopyFlex(reach, y) {
  return smoothstep(1.08, 4.24, reach)
    .mul(smoothstep(0.94, 1.7, y))
    .max(smoothstep(2.32, 5.94, y));
}

function driftDust(
  { color, center, renderOrigin, shapeAmount },
  light,
  p,
  view,
  distance,
  t,
) {
  const facing = view.dot(light.sun).div(distance.max(0.01)).max(0).toVar();
  const forward = facing.mul(facing).mul(1.65).add(0.7);
  const flare = smoothstep(1.55, 5.8, distance).mul(forward);
  const seed = color.rgb.toVar();
  shapeAmount.assign(0);
  const phase = seed.g.mul(17).add(p.x).toVar();
  const age = fract(t.mul(0.062).add(seed.b)).toVar();
  const a = t.mul(0.63).add(phase).toVar();
  const breeze = strength * 0.97;
  center.addAssign(
    vec3(
      age.sub(0.5).mul(breeze).add(sin(a).mul(0.106)),
      cos(a.mul(0.65)).mul(0.128).sub(age.mul(0.18)),
      sin(a.mul(0.82)).mul(0.21),
    ),
  );
  const fade = smoothstep(0, 0.2, age).mul(smoothstep(0.76, 1, age).oneMinus());
  const glint = sin(a.mul(1.61)).mul(0.5).add(0.5).toVar();
  color.a.assign(
    glint
      .mul(glint)
      .mul(0.59)
      .add(0.043)
      .mul(seed.r)
      .mul(fade)
      .mul(flare)
      .min(0.84),
  );
  color.a.mulAssign(light.dust(center.add(renderOrigin)).min(1));
  color.rgb.assign(vec3(1, 0.937, 0.74));
}

// Each stroke carries a lever arm from the same root as the rest of the blade.
function bendGrass({ center, rotation, scale, color }, p, t) {
  const dx = color.a.sub(0.21).div(0.53).toVar(),
    dy = scale.z.sub(0.001).mul(25).toVar();
  const dz = rotation.x.mul(rotation.w.lessThan(0).select(-0.5, 0.5)).toVar();
  const q = normalize(vec4(0, rotation.yzw)).toVar();
  const root = p.xz.sub(vec2(dx, dz)).toVar();
  // A blade's stiffness, delay and twist are constant along its
  // whole stem. Flutter varies between neighbouring blades.
  const trait = field(root.mul(46.31));
  const time = t.sub(trait.z.mul(0.079));
  const air = bank(root, time);
  const swirl = field(
    root
      .mul(vec2(1.37, 2.31))
      .sub(vec2(2.63, 0.29).mul(time))
      .add(air.yw.mul(0.73)),
  );
  const flutter = field(
    root.mul(7.6).sub(vec2(5.7, 1.69).mul(time)).add(trait.xy.mul(0.69)),
  );
  const flexion = trait.x.mul(0.38).add(1);
  const exposure = air.x.mul(0.25).add(air.z.mul(0.092)).add(0.202).max(0.015);
  const drive = exposure.mul(strength).toVar();
  const wake = swirl.x.mul(0.45).add(flutter.y.mul(0.235)).add(1);
  const bend = drive.mul(wake).mul(flexion);
  const angle = bend.div(bend.abs().mul(0.69).add(1)).toVar();
  const cross = drive
    .mul(
      air.y
        .mul(0.33)
        .add(swirl.z.mul(0.44))
        .add(flutter.x.mul(0.18))
        .add(trait.w.mul(0.21))
        .add(0.114),
    )
    .clamp(-0.42, 0.42)
    .toVar();
  // Apply the same pair of rotations to the lever and the long axis.
  const s = sin(angle.mul(0.5)),
    c = cos(angle.mul(0.5));
  const tilted = q
    .mul(c)
    .add(vec4(q.y, q.x.negate(), q.w.negate(), q.z).mul(s))
    .toVar();
  const b = sin(cross.mul(0.5)),
    a = cos(cross.mul(0.5));
  rotation.assign(
    tilted
      .mul(a)
      .add(
        vec4(tilted.w, tilted.z.negate(), tilted.y, tilted.x.negate()).mul(b),
      ),
  );
  const sn = s.mul(c).mul(2),
    cm = s.mul(s).mul(-2);
  const snB = b.mul(a).mul(2),
    cmB = b.mul(b).mul(-2);
  const ty = dy.mul(cm).sub(dx.mul(sn)).toVar();
  center.addAssign(
    vec3(
      dx.mul(cm).add(dy.mul(sn)),
      ty.add(dy.add(ty).mul(cmB)).sub(dz.mul(snB)),
      dz.mul(cmB).add(dy.add(ty).mul(snB)),
    ),
  );
  scale.z.assign(scale.y.mul(0.84));
  color.rgb.mulAssign(angle.mul(0.081).add(1));
  color.a.assign(0.975);
  return dy;
}

// A falling leaf lies flat, rocks about one edge and glides towards the
// lower one, stalling at the end of each swing while it slowly turns.
function fall({ center, rotation, color, renderOrigin }, p, t) {
  const anchor = floor(p.mul(2).add(0.5)).mul(0.5).toVar();
  const id = anchor.x
    .mul(1.715)
    .add(anchor.y.mul(3.07))
    .add(anchor.z.mul(5.53))
    .toVar();
  const age = fract(t.mul(sin(id).mul(0.042).add(0.176)).add(id)).toVar();
  const swing = t
    .mul(sin(id.mul(7.1)).mul(0.5).add(2.7))
    .add(id.mul(3.3))
    .toVar();
  const rock = cos(swing)
    .mul(0.92)
    .sub(Math.PI / 2)
    .toVar();
  const yaw = t
    .mul(sin(id.mul(5.3)).mul(0.7))
    .add(id.mul(2.4))
    .toVar();
  const sx = sin(rock.mul(0.5)),
    cx = cos(rock.mul(0.5));
  const sy = sin(yaw.mul(0.5)),
    cy = cos(yaw.mul(0.5));
  const turn = vec4(cy.mul(sx), sy.mul(cx), sy.mul(sx).negate(), cy.mul(cx));
  const q = rotation.toVar();
  rotation.assign(
    vec4(
      q.xyz.mul(turn.w).add(turn.xyz.mul(q.w)).add(cross(turn.xyz, q.xyz)),
      turn.w.mul(q.w).sub(turn.xyz.dot(q.xyz)),
    ),
  );
  const local = p.sub(anchor).toVar();
  const lobe = cross(turn.xyz, cross(turn.xyz, local).add(local.mul(turn.w)))
    .mul(2)
    .add(local);
  const glide = sin(swing).mul(0.26);
  const drift = age.mul(strength * 1.82 + 0.76);
  const drop = age
    .mul(age.mul(0.3).add(0.7))
    .mul(anchor.y.sub(0.13))
    .add(cos(swing.mul(2)).mul(0.055));
  center.assign(
    anchor
      .sub(renderOrigin)
      .add(lobe)
      .add(
        vec3(
          sin(yaw).mul(glide).add(drift),
          drop.negate(),
          cos(yaw).mul(glide),
        ),
      ),
  );
  color.a.assign(
    smoothstep(0.01, 0.095, age).mul(smoothstep(0.91, 1, age).oneMinus()),
  );
}

function flutter({ center, scale, rotation, color }, p, t, tip, gust) {
  const q = rotation.toVar();
  const axis = vec3(
    q.y.mul(q.y).add(q.z.mul(q.z)).mul(-2).add(1),
    q.x.mul(q.y).add(q.w.mul(q.z)).mul(2),
    q.x.mul(q.z).sub(q.w.mul(q.y)).mul(2),
  );
  const offset = axis.mul(scale.x.mul(0.51 / 0.284)).toVar();
  const stem = p.sub(offset).toVar();
  const angle = leafAngle(stem, t, tip, gust);
  const s = sin(angle.mul(0.5)),
    c = cos(angle.mul(0.5));
  rotation.assign(
    q.mul(c).add(vec4(q.y.negate(), q.x, q.w, q.z.negate()).mul(s)),
  );
  const px = offset.x.mul(cos(angle)).sub(offset.y.mul(sin(angle)));
  const py = offset.x.mul(sin(angle)).add(offset.y.mul(cos(angle)));
  center.addAssign(vec3(px, py, offset.z).sub(offset));
  color.rgb.mulAssign(angle.mul(0.17).add(0.985));
  color.a.assign(0.97);
}

function shape(
  { scale, color, shapeAmount },
  y,
  reach,
  distance,
  material,
  soil,
) {
  // A fading leaf crosses the bark opacity range twice per flight.
  // Classify the source material before applying any animated opacity.
  const bark = material.greaterThan(0.9).and(material.lessThan(0.94));
  const twig = material.greaterThan(0.96).and(material.lessThan(0.99));
  // Fade the outer edge of the clearing into the photographic backdrop.
  const fade = smoothstep(12, 26, reach).oneMinus().toVar();
  color.a.mulAssign(fade.mul(fade));
  If(bark.and(reach.lessThan(8)), () => {
    // The core and bark tags survive sorting. Keep the bark support
    // compact while giving its centre more opacity.
    If(material.lessThan(0.915), () => {
      const detail = smoothstep(5, 10, distance).oneMinus();
      shapeAmount.assign(detail.mul(0.249).add(0.045));
      scale.mulAssign(detail.mul(-0.155).add(1));
    }).Else(() => {
      shapeAmount.assign(0.911);
    });
    color.a.assign(1);
  })
    .ElseIf(twig, () => {
      // Subpixel shoots and petioles should integrate with the foliage.
      // Keep the long axis fixed so adjacent internodes still meet.
      const thin = smoothstep(0.00068, 0.0045, scale.y).oneMinus().toVar();
      const spread = thin.mul(0.53).add(1);
      scale.mulAssign(vec3(1, spread, spread));
      color.a.mulAssign(thin.mul(-0.54).add(1));
      shapeAmount.assign(0);
    })
    .ElseIf(soil, () => {
      // A fixed world-space footprint keeps adjacent terrain samples
      // overlapping even when the camera backs away or zooms in.
      shapeAmount.assign(1);
      scale.mulAssign(1.035);
    })
    .Else(() => {
      shapeAmount.assign(0.045);
      // Tighten the support of individual pieces of leaf litter, stone and grass.
      If(
        y
          .lessThan(0.86)
          .and(reach.greaterThan(0.9))
          .and(reach.lessThan(18))
          .and(material.lessThan(0.375).or(material.greaterThan(0.57))),
        () => {
          shapeAmount.assign(0.335);
          scale.mulAssign(0.666);
        },
      );
    });
}

export function windModifier(light) {
  return new SplatModifier({
    uniforms: { clock: { type: "float", value: 1.2 } },
    tsl: (splat, { clock: t }) => {
      const { center, renderOrigin, scale, rotation, color } = splat;
      const p = center.add(renderOrigin).toVar();
      const reach = p.xz.length().toVar();
      const view = p.sub(light.origin).toVar();
      const distance = view.length().toVar();
      // The worker tags each material in the source opacity. Capture it
      // before restoring the alpha that will be used for compositing.
      const material = color.a.toVar();
      If(material.greaterThan(0.68).and(material.lessThan(0.78)), () => {
        driftDust(splat, light, p, view, distance, t);
      }).Else(() => {
        const y = p.y;
        const flex = canopyFlex(reach, y).toVar();
        const soil = material.greaterThan(0.58).and(material.lessThan(0.67));
        // Height of a grass splat above the root of its blade.
        const stem = float(0).toVar();
        If(soil, () => {
          color.a.assign(1);
        })
          .ElseIf(material.lessThan(0.375), () => {
            stem.assign(bendGrass(splat, p, t));
          })
          .ElseIf(material.lessThan(0.57), () => {
            fall(splat, p, t);
          })
          .ElseIf(
            flex
              .greaterThan(0)
              .and(reach.lessThan(8))
              .or(material.lessThan(0.9)),
            () => {
              const { shift, gust, tip } = canopyMotion(p, t, reach, flex);
              center.addAssign(shift);
              If(material.lessThan(0.9), () => {
                flutter(splat, p, t, tip, gust);
              });
            },
          );
        const world = center.add(renderOrigin).toVar();
        light.surface(world, color, rotation, scale, material, stem);
        // Quadratic extinction with extra moisture near the forest floor.
        // The far side of the clearing recedes before the crown loses contrast.
        const depth = distance.sub(6).max(0).toVar();
        const low = smoothstep(0.05, 3.9, y).oneMinus();
        // Match the optical depth of the distant woodland at the clearing edge.
        const optical = depth
          .mul(depth)
          .mul(low.mul(0.00134).add(0.00088))
          .toVar();
        const tau = optical.div(optical.mul(2.26).add(1)).toVar();
        const mist = tau.div(tau.add(1)).toVar();
        color.rgb.assign(
          color.rgb.add(vec3(0.616, 0.663, 0.682).sub(color.rgb).mul(mist)),
        );
        light.air(world, color, mist);

        shape(splat, y, reach, distance, material, soil);
      });
      scale.mulAssign(0.874);
    },
  });
}
