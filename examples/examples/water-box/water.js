import {
  ProceduralSplats,
  SplatMesh,
  SplatModifier,
} from "gaussian-splat-lite";
import { Group, Matrix3, Matrix4, Vector2, Vector3 } from "three";
import {
  Break,
  Fn,
  If,
  Loop,
  float,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  mx_noise_vec3,
  mx_worley_noise_vec2,
  select,
  smoothstep,
  step,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { display } from "./display.js";
import { layoutAround, layoutSplats, wallNet } from "./layout.js";
import { netUniforms, reader, sendNet } from "./net.js";
import { throughWater } from "./refraction.js";

// Waves 2.5 to 45 cm long, too short for the simulation: four bands of three
// that run 120 degrees apart, each band turned against the one before. Each
// moves at the speed of a real wave of its length. They roughen the surface
// wherever the simulation says it is stirred.
const wavelets = Array.from({ length: 12 }, (_, i) => {
  const length = 0.025 * 1.3 ** i;
  const k = (2 * Math.PI) / length;
  const angle = (i % 3) * ((2 * Math.PI) / 3) + Math.floor(i / 3) * 0.65 + 0.7;
  return {
    x: k * Math.cos(angle),
    z: k * Math.sin(angle),
    rate: Math.sqrt(9.81 * k + 7.3e-5 * k ** 3),
    phase: i * 1.7,
    height: 0.3 / k ** 1.5,
    // How much of the wave shows in the light on the bed: one much shorter
    // than 14 cm is too fine.
    focus: 1 / (1 + (k / 45) ** 4),
    length,
  };
});
// A packet's height is noise, 0.265 in the root mean square, with a share of
// the noise of the next band. This makes the waves as tall as before on
// average.
const packetShare = 0.6;
const packetGain = 1 / (0.265 * Math.hypot(1, packetShare));

// Nothing on a wide surface repeats, and waves that run on in even rows show
// as stripes, above all in the light on the bed. So they come in packets a
// wave or two long and wide. Each band has a field of noise as coarse as its
// packets, with one part for each of its waves: a wave is as tall as its
// part, and turns over where the part changes sign. The packets come and go
// while the crests run through them, and the coarsest field pushes all the
// waves off their lines. first is the first band to read.
function wandering(xz, time, first = 0) {
  const packets = [0, 1, 2, 3].map((band) => {
    if (band < first) return undefined;
    const { length, rate } = wavelets[band * 3 + 1];
    return mx_noise_vec3(
      vec3(
        turned(xz, band * 1.1 + 0.4)
          .mul(1 / (1.6 * length))
          .add(band * 17.3),
        time.mul((0.3 * rate) / (2 * Math.PI)).add(band * 3.1),
      ),
    ).toVar();
  });
  return { shift: packets[3].xy.mul(0.2).toVar(), packets };
}

// Height and slope of the small waves. wander comes from wandering(), and
// chop is how rough the water is. For the light on the bed, only the
// waves that show in it count, each as much as it shows: they are the last
// three bands.
function wavelet(xz, time, wander, chop, bed = false) {
  const at = xz.add(wander.shift).toVar();
  const part = (field, n) => [field.x, field.y, field.z][n % 3];
  let height = float(0);
  let slope = vec2(0);
  wavelets.forEach(({ x, z, rate, phase, height: tall, focus }, i) => {
    if (bed && focus < 0.1) return;
    const high = bed ? tall * focus : tall;
    const angle = at.x.mul(x).add(at.y.mul(z)).sub(time.mul(rate)).add(phase);
    // All parts of a field are zero on the corners of its grid. The grid of
    // the next band lies elsewhere.
    const band = Math.floor(i / 3);
    const packet = part(wander.packets[band], i).add(
      part(wander.packets[band === 3 ? 2 : band + 1], i + 1).mul(packetShare),
    );
    const size = chop.mul(packet).mul(packetGain).toVar();
    const up = angle.sin().mul(size).toVar();
    height = height.add(up.mul(high));
    slope = slope.add(vec2(x * high, z * high).mul(angle.cos().mul(size)));
  });
  return { height, slope };
}

// A position on the surface, turned by an angle.
function turned(xz, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return vec2(xz.x.mul(c).sub(xz.y.mul(s)), xz.x.mul(s).add(xz.y.mul(c)));
}

// White water at a place in its pattern, for an amount of it: how much of the
// place it covers, and how high it stands there, both from 0 to 1. Plenty of
// it is a closed mass that seethes in lumps, which have risen by rise. As it
// thins, it tears into streaks.
// The place is one in space, with the height of the surface in it: a pattern
// drawn by the position on the ground alone is drawn out down every slope.
const surf = Fn(([place, rise, amount]) => {
  // Noise is even along the lines of its grid. Layers of it at odd sizes,
  // each turned another way, share no such lines.
  const spot = (angle, scale, shift) =>
    vec3(turned(place.xz, angle).mul(scale).add(shift), place.y.mul(scale));
  const tear = mx_noise_float(spot(0.5, 3.7, 0))
    .add(mx_noise_float(spot(1.7, 6.3, 3.3)).mul(0.7))
    .add(mx_noise_float(spot(2.9, 12.1, 7.1)).mul(0.35))
    .abs()
    .mul(1.3)
    .add(
      mx_fractal_noise_float(spot(0.9, 19, 5.3), 3)
        .abs()
        .mul(0.7),
    );
  // A little of it is streaks. More of it closes around holes, which stay
  // open until the water is beaten hard, and it is thin around every hole.
  const body = amount
    .mul(1.35)
    .sub(0.02)
    .min(amount.mul(0.75).add(0.2))
    .sub(tear.mul(0.7))
    .toVar();
  const cover = smoothstep(0, 0.4, body).mul(
    smoothstep(0.2, 1, body).mul(0.4).add(0.6),
  );
  // Round lumps with creases between them, of three sizes.
  let lumps = float(0);
  for (const [scale, height] of [
    [5.3, 1],
    [11.7, 0.55],
    [24.1, 0.3],
  ])
    lumps = lumps.add(
      mx_noise_float(
        vec3(
          turned(place.xz, scale).mul(scale),
          place.y.add(rise).mul(scale),
        ).add(scale * 0.37),
      )
        .abs()
        .mul(height),
    );
  return vec2(cover, cover.mul(lumps.min(1).mul(0.8).add(0.2)));
});

// The light on the bed at a place, as a share of plain light: two layers of
// cells with bright borders drift past each other, and the bed is bright
// only where borders of both meet. Light that the surface bends by its slope
// lands lever times that slope away, so the slope pushes the pattern about,
// and it flows with the waves. lively tells how much of it shows.
function bedLight(xz, slope, lever, lively, time) {
  const pushed = xz
    .add(slope.mul(lever).mul(4))
    .add(wavelet(xz, time, wandering(xz, time, 1), lively, true).slope.mul(1.2))
    .toVar();
  const cells = (size, angle, speed, seed) =>
    mx_worley_noise_vec2(
      turned(pushed, angle)
        .div(size)
        .add(vec2(seed, time.mul(speed / size))),
    )
      .x.mul(1.5)
      .min(1)
      .pow(1.4);
  // 0.1 is the mean of the pattern: the bed stays as bright as without it.
  return cells(0.34, 0.4, 0.05, 3.7)
    .min(cells(0.23, 2.1, 0.08, 11.3))
    .sub(0.1)
    .mul(lively)
    .mul(2.2)
    .mul(lever.div(0.12).min(1.5))
    .add(1);
}

// How far a splat on a wall reaches up and down, in its own heights.
const wallReach = 1.3;
// Width in splat spacings and ray steps for the underwater view.
const aroundSize = 0.7;
const aroundSteps = 12;

// Rotate the flat axis of a splat (its Z) onto a direction.
function flatTo(direction) {
  const axis = select(direction.z.lessThan(0), direction.negate(), direction);
  return vec4(axis.y.negate(), axis.x, 0, axis.z.add(1)).normalize();
}

// The same, with the splat's long axis (its X) turned as near to a second
// direction as that leaves room for.
function lying(direction, along) {
  const turned = flatTo(direction).toVar();
  const way = along.toVar();
  const lie = vec2(
    way
      .dot(
        vec3(
          turned.y.mul(turned.y).mul(-2).add(1),
          turned.x.mul(turned.y).mul(2),
          turned.w.mul(turned.y).mul(-2),
        ),
      )
      .add(1e-5),
    way.dot(
      vec3(
        turned.x.mul(turned.y).mul(2),
        turned.x.mul(turned.x).mul(-2).add(1),
        turned.w.mul(turned.x).mul(2),
      ),
    ),
  ).toVar();
  const heading = lie
    .normalize()
    .mul(select(lie.x.lessThan(0), -1, 1))
    .toVar();
  const half = heading.x.add(1).mul(0.5).sqrt().toVar();
  const spin = heading.y.div(half.mul(2)).toVar();
  return vec4(
    turned.x.mul(half).add(turned.y.mul(spin)),
    turned.y.mul(half).sub(turned.x.mul(spin)),
    turned.w.mul(spin),
    turned.w.mul(half),
  );
}

// count is the target splat count for each view (above or inside the water).
// Add water.object to the scene and await each water.meshes entry's initialized promise.
// backdrop(direction, position, width) returns the
// linear color reflected from a world position. Without a refraction capture
// it also supplies the transmitted color. width is the area width to average.
// light(position, normal) returns the light that falls on a world position, for the
// white water.
export function createWater({
  fluid,
  refraction,
  environment,
  backdrop = environment?.backdrop ?? (() => vec3(0)),
  light = environment?.light ?? (() => vec3(1)),
  count = 500_000,
}) {
  const { heights, churned, whitened, drifted } = fluid;
  const layout = layoutSplats(fluid, count);
  // An eye in the water sees the surface with splats of its own.
  const around = layoutAround(layout.centers.length / 3);
  const walls = wallNet(fluid);
  const wallBlocks = netUniforms("r", walls);
  const nets = [
    { net: heights, blocks: netUniforms("h", heights) },
    { net: churned, blocks: netUniforms("c", churned) },
    { net: whitened, blocks: netUniforms("w", whitened) },
    { net: drifted[0], blocks: netUniforms("x", drifted[0]) },
    { net: drifted[1], blocks: netUniforms("z", drifted[1]) },
  ];

  const modifier = new SplatModifier({
    uniforms: {
      origin: { type: "worldPosition", value: new Vector3() },
      eye: { type: "worldPosition", value: new Vector3() },
      basis: { type: "mat3", value: new Matrix3() },
      inverse: { type: "mat3", value: new Matrix3() },
      normals: { type: "mat3", value: new Matrix3() },
      time: { type: "float", value: 0 },
      eyeAt: { type: "float", value: 0 },
      // For the splats around an eye in the water: that they are those, the
      // height of the bed under the eye, and the lowest and the highest
      // that the surface stands.
      around: { type: "float", value: 0 },
      ground: { type: "float", value: 0 },
      span: { type: "vec2", value: new Vector2() },
      ...Object.fromEntries(
        [...nets, { blocks: wallBlocks }].flatMap(({ blocks }) =>
          blocks.map(({ name }) => [
            name,
            { type: "mat4", value: new Matrix4() },
          ]),
        ),
      ),
    },
    tsl(splat, u) {
      const { center, rotation, scale, color, shapeAmount, renderOrigin } =
        splat;
      const surfaceAt = reader(u, "h", heights);
      const churnAt = reader(u, "c", churned);
      const whiteAt = reader(u, "w", whitened);
      const driftX = reader(u, "x", drifted[0]);
      const driftZ = reader(u, "z", drifted[1]);
      const roomAt = reader(u, "r", walls);
      const seen = (direction, position, width) =>
        backdrop(direction, position.add(renderOrigin), width);
      const unit = u.basis
        .mul(vec3(0, 1, 0))
        .length()
        .toVar();
      const local = u.inverse.mul(center.sub(u.origin)).toVar();
      const tag = color.rgb.toVar();
      color.a.assign(0);
      // A splat around an eye in the water marks a line of sight. Follow it
      // up to where it leaves the water: that is the place on the surface
      // that the splat shows.
      const projected = u.around.greaterThan(0.5);
      const found = float(1).toVar();
      // How far the nearest wall is from that place, and which way it lies.
      const wall = vec3(1, 0, 0).toVar();
      If(projected.and(u.eyeAt.equal(1).not()), () => {
        found.assign(0);
      }).ElseIf(projected, () => {
        const from = u.inverse.mul(u.eye.sub(u.origin)).toVar();
        const ray = u.inverse.mul(center.sub(u.eye)).normalize().toVar();
        const climb = ray.y.max(1e-3);
        const side = (start, step, low, high) =>
          select(step.greaterThan(0), high, low)
            .sub(start)
            .div(select(step.abs().lessThan(1e-6), 1e-6, step));
        const last = u.span.y
          .sub(from.y)
          .div(climb)
          .min(
            side(
              from.x,
              ray.x,
              heights.x,
              heights.x + (heights.size - 3) * heights.stepX,
            ),
          )
          .min(
            side(
              from.z,
              ray.z,
              heights.z,
              heights.z + (heights.size - 3) * heights.stepZ,
            ),
          )
          .toVar();
        // How far under the surface the line is, a length along it.
        const under = (length) =>
          surfaceAt(from.xz.add(ray.xz.mul(length))).x.sub(
            from.y.add(ray.y.mul(length)),
          );
        const first = u.span.x.sub(from.y).div(climb).max(0).toVar();
        // The last place that was found under the surface, and the first
        // one over it. Between them the line crosses about where straight
        // lines would.
        const near = first.toVar();
        const nearGap = float(1e-6).toVar();
        const far = first.toVar();
        const farGap = float(0).toVar();
        const cross = () =>
          mix(near, far, nearGap.div(nearGap.sub(farGap).max(1e-6)));
        const narrowed = float(0).toVar();
        found.assign(0);
        // Step along the line until it is over the surface, then narrow the
        // place down twice.
        Loop(aroundSteps + 3, ({ i }) => {
          const stepped = float(i).div(aroundSteps);
          If(found.lessThan(0.5).and(stepped.greaterThan(1)), () => {
            Break();
          });
          const length = select(
            found.greaterThan(0.5),
            cross(),
            mix(first, last, stepped),
          ).toVar();
          const gap = under(length).toVar();
          If(found.greaterThan(0.5).or(gap.lessThanEqual(0)), () => {
            If(gap.greaterThan(0), () => {
              near.assign(length);
              nearGap.assign(gap);
            }).Else(() => {
              far.assign(length);
              farGap.assign(gap);
            });
            narrowed.addAssign(found);
            found.assign(1);
            If(narrowed.greaterThan(1.5), () => {
              Break();
            });
          }).Else(() => {
            near.assign(length);
            nearGap.assign(gap);
          });
        });
        const place = from.xz.add(ray.xz.mul(cross())).toVar();
        // Not where a wall stands.
        wall.assign(roomAt(place).xyz);
        found.mulAssign(step(0, wall.x));
        local.assign(vec3(place.x, u.ground, place.y));
        tag.assign(vec3(0));
      });
      const wave = surfaceAt(local.xz).toVar();
      // White water: air beaten into the water where a wave breaks.
      const air = whiteAt(local.xz).x.max(0).toVar();
      const stirred = churnAt(local.xz).x.clamp(0, 1).toVar();
      // Very shallow water stays smooth.
      const deep = smoothstep(0.004, 0.06, wave.x.sub(local.y)).toVar();
      const stirring = stirred.mul(deep).toVar();
      const chop = stirring.add(0.015).toVar();
      const wander = wandering(local.xz, u.time);
      const small = wavelet(local.xz, u.time, wander, chop);
      // A steep face that moves turns white at once.
      const beaten = air
        .add(smoothstep(0.5, 1.1, wave.yz.length()).mul(stirred).mul(0.5))
        .toVar();
      // How much of this place it covers, and how high it stands.
      const white = vec2(0).toVar();
      // How steeply its lumps rise along X and Z.
      const lumpy = vec2(0).toVar();
      // How far the white water has come, and its fine grain.
      const flow = vec2(0).toVar();
      const grain = float(0).toVar();
      If(beaten.greaterThan(0.01), () => {
        // Its pattern travels with the water, and the small waves push it
        // around.
        flow.assign(vec2(driftX(local.xz).x, driftZ(local.xz).x));
        const at = local.xz.add(flow).add(small.slope.mul(0.004)).toVar();
        // No two stretches of it are alike: its pattern wanders, and it
        // lies thicker in some places than in others.
        const uneven = mx_noise_vec3(vec3(at.mul(0.9).add(40), 1.7)).toVar();
        at.addAssign(uneven.xy.mul(0.22));
        const amount = beaten
          .mul(uneven.z.mul(1.2).add(1).clamp(0.45, 1.6))
          .toVar();
        // It fizzes.
        grain.assign(
          mx_noise_float(vec3(at.x.mul(70), at.y.mul(70), u.time.mul(2.5))),
        );
        // The pattern keeps its shape on a steep face. The lumps seethe.
        const place = vec3(at.x, wave.x, at.y).toVar();
        const rise = u.time.mul(0.2).toVar();
        white.assign(surf(place, rise, amount));
        const apart = 0.006;
        lumpy.assign(
          vec2(
            surf(place.add(vec3(apart, 0, 0)), rise, amount).y,
            surf(place.add(vec3(0, 0, apart)), rise, amount).y,
          )
            .sub(white.y)
            .div(apart),
        );
      });
      // Plenty of it stands above the water, and bulges from a steep
      // face that breaks.
      const swell = white.y
        .mul(smoothstep(0.2, 0.8, beaten))
        .mul(
          smoothstep(0.4, 1.2, wave.yz.length())
            .mul(air.min(1))
            .mul(0.05)
            .add(0.05),
        );
      const raised = wave.x.add(small.height).add(swell);
      // Nothing of it stands above the rim.
      const level = (
        Number.isFinite(fluid.rim) ? raised.min(fluid.rim) : raised
      ).toVar();
      // Which way the splat faces, and how much water lies above and below it.
      const depth = level.sub(local.y).toVar();
      const facet = vec3(0, 1, 0).toVar();
      const above = float(0).toVar();
      const below = depth.max(0).toVar();
      const shown = smoothstep(0, 0.003, depth).mul(found).toVar();
      const open = float(1).toVar();
      const size = scale.x.toVar();
      // How fast the face turns along a wall, per unit of length.
      const bend = float(0).toVar();
      If(tag.r.greaterThan(0.5), () => {
        // On a wall: the splat stays where it is.
        const axis = rotation.normalize().toVar();
        facet.assign(
          vec3(
            axis.x.mul(axis.z).add(axis.w.mul(axis.y)).mul(2),
            axis.y.mul(axis.z).sub(axis.w.mul(axis.x)).mul(2),
            axis.x.mul(axis.x).add(axis.y.mul(axis.y)).mul(-2).add(1),
          ),
        );
        // The water against a wall ends at the surface and at the bed. A
        // splat that would reach past either is drawn as the part of it that
        // is left: so both ends are clean lines.
        const half = scale.y.div(unit).mul(wallReach);
        const height = tag.g.mul(layout.height);
        const up = depth.min(half);
        const down = height.min(half);
        const left = up.add(down);
        const shift = up.sub(down).mul(0.5);
        center.addAssign(u.basis.mul(vec3(0, shift, 0)));
        scale.y.mulAssign(left.div(half.mul(2)).max(0));
        above.assign(depth.sub(shift).max(0));
        below.assign(height.add(shift));
        shown.assign(step(half.mul(0.3), left));
        open.assign(0);
        const turn = tag.b.div(0.45);
        bend.assign(turn.mul(10).div(turn.oneMinus().max(0.05)));
      }).Else(() => {
        // Where a sheet of water ends on dry ground, its edge is round.
        const rim = wave.yz
          .div(wave.yz.length().max(0.002))
          .mul(smoothstep(0.006, 0, depth))
          .mul(1.2);
        const slope = vec3(
          wave.y.add(small.slope.x).add(rim.x).negate(),
          1,
          wave.z.add(small.slope.y).add(rim.y).negate(),
        ).toVar();
        facet.assign(u.normals.mul(slope).normalize());
        center.assign(
          u.origin.add(
            u.basis.mul(
              vec3(local.x, level, local.z).add(
                vec3(slope.x, 0, slope.z).mul(swell.div(slope.length())),
              ),
            ),
          ),
        );
        // Splats on a slope cover more surface.
        size.mulAssign(slope.length().min(1.5));
        // White water that has travelled is drawn out along its way: turn
        // the splat's long axis that way.
        rotation.assign(lying(facet, u.basis.mul(vec3(flow.x, 0, flow.y))));
        // Not on a steep face: there it would smear the white water down
        // the slope.
        const drawnOut = smoothstep(0.02, 0.2, flow.length())
          .mul(white.x)
          .mul(smoothstep(0.4, 0.9, wave.yz.length()).oneMinus());
        scale.assign(
          vec3(
            size.mul(drawnOut.mul(1.4).add(1)),
            size.mul(drawnOut.mul(-0.2).add(1)),
            size.mul(0.12),
          ),
        );
        // Around an eye in the water, it is turned to the eye and fills its
        // share of the view.
        If(projected.and(found.greaterThan(0.5)), () => {
          const away = center.sub(u.eye).toVar();
          const gaze = away.normalize().toVar();
          size.assign(away.length().mul(around.spacing * aroundSize));
          // The water ends at a wall, in a clean line: a splat that would
          // reach past the nearest wall, as the eye sees it, is drawn as
          // the part of it that is left.
          const half = size.mul(wallReach).toVar();
          const toward = u.basis.mul(vec3(wall.y, 0, wall.z).negate()).toVar();
          const apart = toward.length().toVar();
          const toWall = toward.div(apart.max(1e-6)).mul(wall.x.mul(unit));
          const across = toWall.sub(gaze.mul(toWall.dot(gaze))).toVar();
          // Midway between two walls neither is the nearest: nothing is cut.
          const room = select(
            apart.greaterThan(1e-4),
            across.length(),
            half,
          ).toVar();
          const edge = across.div(across.length().max(1e-6)).toVar();
          const kept = room.min(half);
          center.addAssign(edge.mul(kept.sub(half).mul(0.5)));
          rotation.assign(lying(gaze, edge));
          scale.assign(
            vec3(
              size.mul(kept.add(half).div(half.mul(2))),
              size,
              size.mul(0.12),
            ),
          );
        });
      });
      shapeAmount.assign(0.25);
      const position = center.toVar();
      const towards = u.eye.sub(position).normalize().toVar();
      // The eye is in the air (0), in the water (1) or under the water (2).
      const inside = u.eyeAt.greaterThan(0.5).and(u.eyeAt.lessThan(1.5));
      const under = u.eyeAt.greaterThan(1.5);
      // From under the water, a face that turns away is seen through the
      // bed, which bends the ray on its way in. The bed is taken to be level.
      const fromBelow = under.and(facet.dot(towards).lessThan(0));
      const view = select(
        fromBelow,
        towards
          .negate()
          .refract(vec3(0, -1, 0), 1 / 1.333)
          .negate(),
        towards,
      ).toVar();
      const facing = facet.dot(view).toVar();
      // The ray comes to the face through the water, or through the air.
      const wet = inside.or(fromBelow);
      const sheet = open.greaterThan(0.5);
      // An eye in the water looks out through the walls: the capture shows
      // what stands behind them.
      shown.mulAssign(select(wet, select(inside, open, 1), step(0, facing)));

      If(shown.greaterThan(0), () => {
        const cosine = facing.max(0);
        const mirrored = view.negate().reflect(facet).toVar();
        // The way out of the water through the face, for a ray in the water:
        // there is none where the face mirrors all of the light.
        const outward = facet.mul(select(facing.greaterThan(0), -1, 1)).toVar();
        const leaving = view.negate().refract(outward.negate(), 1.333).toVar();
        const escapes = leaving.dot(outward).toVar();
        const passes = escapes
          .oneMinus()
          .pow(5)
          .mul(0.98)
          .add(0.02)
          .oneMinus()
          .mul(step(1e-4, escapes))
          .toVar();
        // The ray whose end the capture shows. From the air, it bends into
        // the water. In the water, the face mirrors it back into the water:
        // but the surface seen through the bed lets it out above.
        const bent = select(
          wet,
          select(fromBelow.and(sheet), leaving, mirrored),
          view.negate().refract(facet, 1 / 1.333),
        ).toVar();

        // Follow that ray to the bed. A ray that climbs first reflects
        // off the underside of the surface on its way.
        const fall = select(
          bent.y.lessThan(0),
          below,
          above.mul(2).add(below),
        ).mul(unit);
        const run = fall.div(bent.y.abs().max(0.05)).toVar();
        // From the air, a ray is followed no further than this. An eye in
        // the water sees far along the underside of the surface.
        const reach = run.min(unit.mul(select(inside, 12, 2.6))).toVar();
        const travel = bent.mul(reach).toVar();
        const waterline = above.mul(unit);
        // Fold the path at the waterline. A grazing ray can reach the
        // distance limit while it is still above the bed.
        const landing = position
          .add(
            select(
              fromBelow,
              bent.mul(unit.mul(8)),
              vec3(
                travel.x,
                waterline.sub(waterline.sub(travel.y).abs()),
                travel.z,
              ),
            ),
          )
          .toVar();
        // The rest of the light comes from the surroundings. From the air,
        // the face mirrors them. In the water, the surface shows them beyond
        // it, all of the air squeezed into a round window overhead.
        const beyond = mirrored.toVar();
        If(sheet, () => {
          If(inside.and(escapes.greaterThan(1e-4)), () => {
            beyond.assign(leaving);
          });
        })
          .ElseIf(fromBelow, () => {
            // A wall seen through the bed mirrors the ray up to the surface,
            // which lets it out.
            const out = mirrored.refract(
              vec3(wave.y, -1, wave.z).normalize(),
              1.333,
            );
            If(out.dot(out).greaterThan(0.5), () => {
              beyond.assign(out);
            });
          })
          .ElseIf(under, () => {
            // A wall seen from under the water mirrors the ray down from the
            // surface to the ground, which the capture shows from below: the
            // surroundings stand in for it.
            beyond.assign(vec3(bent.x, bent.y.abs().negate(), bent.z));
          });
        // How much of the light the surroundings give.
        const fresnel = select(
          wet,
          select(sheet, select(inside, passes, passes.oneMinus()), 1),
          cosine.oneMinus().pow(5).mul(0.98).add(0.02).mul(open),
        );
        // What a wall shows through the bed has come a long and bent way.
        const reflection = seen(
          beyond,
          position,
          size.mul(select(fromBelow.and(sheet.not()), 4, 1)),
        ).toVar();
        // The light on the bed does not show through the bed.
        const distant = select(
          fromBelow,
          1,
          smoothstep(0.75, 1, run.div(unit.mul(2.6))),
        );
        // What the capture shows there, how much of the path is left where
        // something stands in it, and whether the face is in sight at all.
        const captured = vec3(0).toVar();
        const fraction = float(1).toVar();
        const sight = float(1).toVar();
        if (refraction)
          If(inside, () => {
            const image = refraction.reflected(
              position.sub(u.eye),
              landing.sub(u.eye),
              size,
            );
            // A mirrored ray that leaves the view shows the last of the view
            // along it, blurred.
            captured.assign(image.color);
            sight.assign(select(image.visible, 1, 0));
          }).Else(() => {
            // Light that leaves the surface at a low angle comes from a
            // wide stretch of what lies beyond.
            const hit = refraction.sample(
              position.sub(u.eye),
              landing.sub(u.eye),
              size
                .mul(2)
                .mul(select(fromBelow, escapes.max(0.08).reciprocal(), 1)),
            );
            captured.assign(
              select(
                under.and(wet.not()).and(sheet.not()),
                mix(reflection, hit.color, distant),
                hit.color,
              ),
            );
            fraction.assign(select(fromBelow, 1, hit.fraction));
            sight.assign(select(hit.visible, 1, 0));
          });
        const bedPoint = refraction
          ? mix(position, landing, fraction)
          : landing;
        const landingLocal = u.inverse.mul(bedPoint.sub(u.origin)).toVar();
        // Light that the surface bends by its slope lands a quarter of the
        // depth times that slope away.
        const lever = above.add(below).mul(0.25).toVar();
        // A little motion brings out a little of the net.
        const lively = stirring
          .pow2()
          .div(stirring.pow2().add(0.2 ** 2))
          .add(0.12)
          .toVar();
        const caustic = bedLight(
          landingLocal.xz,
          surfaceAt(landingLocal.xz).yz,
          lever,
          lively,
          u.time,
        );
        // One splat sees a patch of the bed that a slanting ray stretches,
        // and a curved face spreads further. Detail finer than the patch
        // fades instead of breaking into dots, and so does the net.
        const width = size.mul(
          bent.y
            .abs()
            .max(0.08)
            .reciprocal()
            .mul(1.2)
            .add(reach.mul(bend).div(unit).mul(0.5)),
        );
        const onBed = mix(
          caustic,
          1,
          smoothstep(unit.mul(0.006), unit.mul(0.02), width),
        ).mul(0.88);
        // A solid thing in the water takes the light from the water
        // and the bed under it: where the path ends early at one, or
        // passes close by it.
        const through = refraction
          ? captured
              .mul(mix(onBed, 1, distant))
              .mul(fraction.oneMinus().mul(0.45).oneMinus())
          : mix(
              seen(
                vec3(bent.x, bent.y.abs().negate(), bent.z),
                landing,
                width,
              ).mul(onBed),
              seen(bent, position, width),
              distant,
            );
        const body = throughWater(
          through,
          select(fromBelow, 0, refraction ? reach.mul(fraction) : reach).div(
            unit,
          ),
        );

        // Solid things in the water show in its surface.
        if (refraction?.mirrored)
          If(sheet.and(wet.not()), () => {
            const image = refraction.mirrored(position.sub(u.eye), mirrored);
            reflection.assign(mix(reflection, image.color, image.cover));
          });
        const rgb = mix(body, reflection, fresnel).toVar();
        If(beaten.greaterThan(0.01), () => {
          // Its lumps face the light around them each their own way.
          const lumpFacet = u.normals
            .mul(vec3(lumpy.x, 0, lumpy.y).mul(-0.03))
            .add(facet)
            .normalize();
          const lit = light(position.add(renderOrigin), lumpFacet).toVar();
          // The water under it is full of fine bubbles: milky from
          // above. Through a wall they show as a cloud that hangs from
          // the surface in tatters, and rises.
          const cloud = float(1).toVar();
          If(open.lessThan(0.5), () => {
            const hang = mx_noise_float(
              vec3(local.x, local.y.sub(u.time.mul(0.25)), local.z).mul(
                vec3(9, 6, 9),
              ),
            );
            cloud.assign(
              smoothstep(
                air.min(2).mul(hang.mul(0.12).add(0.16)).add(0.02),
                0,
                above,
              ),
            );
          });
          const dense = cloud.mul(cloud).mul(open.oneMinus());
          rgb.assign(
            mix(
              rgb,
              mix(vec3(0.66, 0.84, 0.86), vec3(0.9, 0.96, 0.97), dense).mul(
                lit,
              ),
              air.min(1).mul(cloud).mul(dense.mul(0.3).add(0.6)),
            ),
          );
          // Taller foam catches more light.
          const bright = white.y
            .mul(0.14)
            .add(0.96)
            // Its grain glistens.
            .add(grain.mul(0.1))
            .add(grain.max(0).pow(3).mul(1.2))
            .toVar();
          // Its hollows take on the color of the water.
          const tone = mix(
            vec3(0.74, 0.9, 0.93),
            vec3(1, 1, 1.01),
            smoothstep(0.7, 1, bright),
          );
          rgb.assign(
            mix(
              rgb,
              lit.mul(bright).mul(tone),
              white.x
                .mul(smoothstep(0.02, 0.5, beaten).mul(0.4).add(0.6))
                .mul(grain.mul(0.3).add(0.85).clamp(0.6, 1))
                .mul(open),
            ),
          );
        });
        // The water that the ray has crossed before the face: from an eye
        // in the water, or from the bed.
        If(wet, () => {
          rgb.assign(
            throughWater(
              rgb,
              select(
                inside,
                position.sub(u.eye).length(),
                above.add(below).mul(unit).div(view.y.abs().max(0.3)),
              ).div(unit),
            ),
          );
        });
        color.rgb.assign(display(rgb));
        color.a.assign(shown.mul(sight));
      });
      // A line of sight that meets no water has nothing to draw.
      If(found.lessThan(0.5), () => {
        scale.assign(vec3(0));
      });
    },
  });

  const mesh = new SplatMesh({
    splats: new ProceduralSplats({
      centers: layout.centers,
      scales: layout.scales,
      colors: layout.colors,
      quaternions: layout.quaternions,
    }),
  });
  const overhead = new SplatMesh({
    splats: new ProceduralSplats({ centers: around.centers }),
  });
  overhead.setParameter("around", 1);
  // They are drawn with the first frames, in which they show nothing: so
  // that nothing is left to build when the eye first enters the water.
  let warming = 3;
  // Pick rays pass through it.
  overhead.raycast = () => {};
  const object = new Group();
  object.add(mesh, overhead);
  const meshes = [mesh, overhead];
  const span = new Vector2();
  for (const drawn of meshes) {
    if (refraction) drawn.layers.set(refraction.waterLayer);
    drawn.setShaderModifiers([modifier]);
    sendNet(drawn, wallBlocks, walls);
  }
  const position = new Vector3();
  const local = new Vector3();
  const origin = new Vector3();
  const basis = new Matrix3();
  const inverse = new Matrix3();
  const normals = new Matrix3();

  // An eye in the water sees the bed itself, in the capture: the light on it
  // is drawn there, at a place relative to the eye.
  const time = uniform(0);
  const eyeLocal = uniform(local);
  const toLocal = uniform(inverse);
  if (refraction) {
    const shared = Object.fromEntries(
      nets
        .slice(0, 2)
        .flatMap(({ blocks }) =>
          blocks.map(({ name, matrix }) => [name, uniform(matrix)]),
        ),
    );
    const surfaceAt = reader(shared, "h", heights);
    const churnAt = reader(shared, "c", churned);
    const { minX, minZ, nx, nz, cell } = fluid.grid;
    // How far the water reaches along a ray from the eye: to the sides of
    // its bounds.
    const reach = (ray) => {
      const step = toLocal.mul(ray).toVar();
      const side = (from, step, low, high) =>
        select(step.greaterThan(0), high, low)
          .sub(from)
          .div(select(step.abs().lessThan(1e-6), 1e-6, step));
      return side(eyeLocal.x, step.x, minX, minX + nx * cell)
        .min(side(eyeLocal.z, step.z, minZ, minZ + nz * cell))
        .max(0);
    };
    refraction.setWater(reach, (place) => {
      const at = toLocal.mul(place).add(eyeLocal).toVar();
      const wave = surfaceAt(at.xz).toVar();
      const depth = wave.x.sub(at.y).toVar();
      const stirring = churnAt(at.xz)
        .x.clamp(0, 1)
        .mul(smoothstep(0.004, 0.06, depth))
        .toVar();
      const lively = stirring
        .pow2()
        .div(stirring.pow2().add(0.2 ** 2))
        .add(0.12);
      // The splats of the surface show the net blurred, each over its own
      // width: here it is as faint as that leaves it. Lines finer than a
      // pixel fade.
      return mix(
        1,
        bedLight(at.xz, wave.yz, depth.max(0).mul(0.25), lively, time),
        smoothstep(0.02, 0.006, at.xz.fwidth().length()).mul(0.55),
      );
    });
  }

  function place() {
    mesh.updateWorldMatrix(true, false);
    origin.setFromMatrixPosition(mesh.matrixWorld);
    basis.setFromMatrix4(mesh.matrixWorld);
    inverse.copy(basis).invert();
    normals.getNormalMatrix(mesh.matrixWorld);
    for (const drawn of meshes) {
      drawn.setParameter("origin", origin);
      drawn.setParameter("basis", basis);
      drawn.setParameter("inverse", inverse);
      drawn.setParameter("normals", normals);
    }
  }
  // Tell a mesh how the water stands.
  function describe(drawn) {
    drawn.setParameter("time", fluid.time);
    for (const { net, blocks } of nets) sendNet(drawn, blocks, net);
  }

  return {
    // Add this to the scene, where the fluid is.
    object,
    // The splats: those of the water, and those around an eye in it.
    meshes,
    // Call after stepping the fluid.
    update() {
      place();
      time.value = fluid.time;
      for (const drawn of meshes) if (drawn.visible) describe(drawn);
    },
    setView(camera) {
      place();
      camera.getWorldPosition(position);
      for (const drawn of meshes) drawn.setParameter("eye", position);
      // Is the eye in the water, or under it?
      local.copy(position).sub(origin).applyMatrix3(inverse);
      const floor = fluid.bed(local.x, local.z);
      const level = fluid.surfaceHeight(local.x, local.z);
      const eyeAt =
        local.y < layout.lowest
          ? 2
          : Number.isFinite(floor) && local.y > floor && local.y < level
            ? 1
            : 0;
      for (const drawn of meshes) drawn.setParameter("eyeAt", eyeAt);
      refraction?.eyeAt(eyeAt, Math.hypot(...basis.elements.slice(3, 6)));
      // An eye in the water sees the splats around it, and those alone.
      const immersed = eyeAt === 1;
      if (immersed) {
        // Where the splats around the eye rest, they are sorted on some
        // backends: about where they will be drawn.
        overhead.position.copy(local);
        overhead.scale.setScalar(Math.max(0.01, level - local.y));
        overhead.setParameter("ground", floor);
        let low = Number.POSITIVE_INFINITY;
        let high = Number.NEGATIVE_INFINITY;
        for (const value of heights.values) {
          if (value < low) low = value;
          if (value > high) high = value;
        }
        overhead.setParameter("span", span.set(low - 0.003, high + 0.003));
      }
      const around = immersed || warming-- > 0;
      if (overhead.visible !== around || mesh.visible === immersed) {
        overhead.visible = around;
        mesh.visible = !immersed;
        describe(immersed ? overhead : mesh);
      }
    },
    dispose(splats) {
      object.removeFromParent();
      for (const drawn of meshes) drawn.dispose();
      splats?.releaseShaderModifiers([modifier]);
    },
  };
}
