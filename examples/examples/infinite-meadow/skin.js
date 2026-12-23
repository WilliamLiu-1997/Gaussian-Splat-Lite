import { SplatModifier } from "gaussian-splat-lite";
import { Vector3, Vector4 } from "three";
import {
  float,
  int,
  luminance,
  max,
  mix,
  smoothstep,
  uniformArray,
  vec3,
  vec4,
} from "three/tsl";
import { after } from "../storm-meadow/wind.js";
import { arm, frames, lane, rectrix, share, torso } from "./skeleton.js";

function rotate(q, v) {
  const t = q.xyz.cross(v).mul(2);
  return v.add(t.mul(q.w)).add(q.xyz.cross(t));
}

const unrotate = (q, v) => rotate(vec4(q.xyz.negate(), q.w), v);

/**
 * Carry each Splat on its frame of the skeleton and light it as plumage.
 * A frame is a quaternion, then an origin with the upward bend of its feather
 * in `w`, in radians per metre.
 */
export function createSkin(sky) {
  // The last feather also reads the frame after its own.
  const pose = Array.from({ length: frames * 2 + 2 }, () => new Vector4());
  const bones = uniformArray(pose, "vec4");

  // How much the torso, a long ellipsoid, hides the sun from `p`.
  function behindBody(p) {
    const q = bones.element(2 * torso),
      radii = vec3(0.078, 0.066, 0.23);
    const from = unrotate(q, p.sub(bones.element(2 * torso + 1).xyz))
      .add(vec3(0, 0.008, 0.03))
      .div(radii)
      .toVar();
    const ray = unrotate(q, sky.sun).div(radii).toVar();
    const along = from.dot(ray).negate().div(ray.dot(ray)).toVar();
    const miss = from.add(ray.mul(along)).length();
    return smoothstep(1.15, 0.8, miss).mul(smoothstep(0, 0.08, along));
  }

  // How much the inner part of one wing, a flat plate, hides it.
  function behindWing(p, side) {
    const joint = 2 * (arm(side) + 3);
    const q = bones.element(joint).toVar();
    const from = unrotate(q, p.sub(bones.element(joint + 1).xyz)).toVar();
    const ray = unrotate(q, sky.sun).toVar();
    const along = from.y.negate().div(ray.y).toVar();
    const hit = from.add(ray.mul(along)).toVar();
    const across = hit.x.mul(side);
    return smoothstep(0.012, 0.05, along)
      .mul(smoothstep(-0.17, -0.13, across))
      .mul(smoothstep(0.34, 0.24, across))
      .mul(smoothstep(-0.05, -0.02, hit.z))
      .mul(smoothstep(0.21, 0.16, hit.z));
  }

  const modifier = new SplatModifier({
    uniforms: {
      pivot: { type: "worldPosition", value: new Vector3() },
      observer: { type: "worldPosition", value: new Vector3() },
    },
    tsl({ center, rotation, color, shapeAmount }, { pivot, observer }) {
      const p = center.sub(pivot).toVar();
      const frame = p.x.div(lane).round().toVar();
      p.x.subAssign(frame.mul(lane));
      const vane = color.a.greaterThan(0.9).toVar();
      const next = vane.select(0, color.a.sub(share.base).div(share.scale));
      const i = int(frame).mul(2);
      const sample = (k) =>
        mix(bones.element(i.add(k)), bones.element(i.add(k + 2)), next).toVar();
      const q = sample(0);
      const origin = sample(1);
      q.assign(q.normalize());

      const bend = origin.w.mul(p.z).toVar();
      p.y.addAssign(bend.mul(p.z).mul(0.5));
      const place = origin.xyz.add(rotate(q, p)).toVar();
      center.assign(pivot.add(place));
      const flex = vec4(bend.mul(-0.5), 0, 0, 1).normalize();
      rotation.assign(after(q, after(flex, rotation)).normalize());

      const normal = rotate(rotation, vec3(0, 0, 1)).toVar();
      const view = observer.sub(center).normalize().toVar();
      const facing = normal.dot(view).toVar();
      const beneath = vane.and(facing.lessThan(0));
      normal.mulAssign(beneath.select(-1, 1));

      // The grey of a flight feather is paler from below. Its black is not.
      const top = color.rgb.toVar();
      const pale = mix(top, vec3(0.6), smoothstep(0.1, 0.3, top.g).mul(0.62));
      const base = beneath.select(pale, top).toVar();

      const sun = normal.dot(sky.sun).toVar();
      const limb = frame.greaterThanEqual(rectrix);
      const hidden = float(limb.select(behindBody(place), 0)).toVar();
      hidden.assign(
        frame
          .lessThan(arm(-1))
          .select(max(behindWing(place, -1), behindWing(place, 1)), hidden)
          .max(hidden),
      );
      const beam = sky.beam
        .mul(sky.direct)
        .mul(hidden.mul(0.85).oneMinus())
        .toVar();
      const direct = sun.add(0.16).div(1.16).max(0);
      // Shade is cool from the sky above and warm green from the grass below,
      // brighter towards the sun, and deeper where the plumage curves away.
      const open = smoothstep(-0.9, 1, normal.y);
      const toward = normal.dot(sky.sun).mul(0.24).add(1);
      const round = vane.select(1, mix(0.68, 1, facing.max(0).sqrt()));
      const ambient = mix(vec3(luminance(sky.ambient)), sky.ambient, 0.62)
        .mul(mix(vec3(0.5, 0.51, 0.5), vec3(1.1, 1.1, 1.13), open))
        .mul(toward)
        .mul(round)
        .add(
          sky.beam
            .mul(sky.direct)
            .mul(vec3(0.062, 0.064, 0.044))
            .mul(open.oneMinus()),
        );

      // Single feathers glow against the sun, as does the fluff at the edges.
      const against = view.dot(sky.sun).negate().max(0).pow(3);
      const through = vane.select(sun.negate().max(0).mul(0.5), 0);
      const fringe = facing.abs().oneMinus().pow(3).mul(against).mul(0.5);
      color.rgb.assign(
        base.mul(ambient.add(beam.mul(direct))).add(
          base
            .mul(vec3(1, 0.94, 0.84))
            .mul(beam)
            .mul(through.add(fringe)),
        ),
      );
      color.a.assign(vane.select(1, smoothstep(-0.32, -0.06, facing)));
      shapeAmount.assign(0.16);
    },
  });
  return { modifier, pose };
}
