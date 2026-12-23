import { SplatModifier } from "gaussian-splat-lite";
import { Matrix3, Vector2, Vector3 } from "three";
import { If, float, hash, smoothstep, vec2, vec3, vec4 } from "three/tsl";
import { cellsPer } from "../storm-meadow/noiseMap.js";
import { reach } from "../storm-meadow/reach.js";
import {
  bendBlade,
  bladeAxis,
  grassMotion,
  weather,
} from "../storm-meadow/wind.js";
import { preset } from "./preset.js";

function ground(splat, light, root, sight, observer) {
  const { scale, center, rotation, shapeAmount, color } = splat;
  const distance = sight.length().toVar();
  const size = distance.max(18).mul(0.008);
  scale.assign(vec3(size.mul(0.1), size, size));

  const step = scale.y.mul(1.9).max(0.5);
  const rise = (offset) =>
    light.land(root.sub(offset)).r.sub(light.land(root.add(offset)).r);
  const normal = vec3(rise(vec2(step, 0)), step.mul(2), rise(vec2(0, step)))
    .normalize()
    .toVar();
  rotation.assign(
    vec4(0, normal.z.negate(), normal.y, normal.x.add(1)).normalize(),
  );

  // Put the discs behind their grass without changing their projected size.
  const back = scale.y.mul(3).add(0.6).div(distance).add(1).toVar();
  center.assign(observer.add(sight.mul(back)));
  scale.mulAssign(back);
  color.a.assign(1);
  shapeAmount.assign(0.9);
}

export function createField(light, air, wake) {
  return new SplatModifier({
    uniforms: {
      ...weather(),
      extraCount: { type: "float", value: 0 },
      observer: { type: "worldPosition", value: new Vector3() },
      horizon: { type: "float", value: preset.horizon },
      pixel: { type: "float", value: 0.001 },
      viewBasis: { type: "mat3", value: new Matrix3() },
      halfView: { type: "vec2", value: new Vector2() },
      ahead: { type: "vec2", value: new Vector2() },
    },
    tsl(splat, params) {
      const { center, rotation, renderOrigin, color, scale } = splat;
      const { eye, observer, viewBasis, halfView, ahead, clock, horizon } =
        params;
      const along = color.a
        .sub(reach.base)
        .div(reach.scale / preset.bladeStretch)
        .max(0)
        .toVar();
      const blade = along.greaterThan(0).toVar();
      const axis = bladeAxis(rotation);

      // Snap the decoded period back to the same value for every segment.
      const span = center.y
        .add(renderOrigin.y)
        .sub(axis.y.mul(along))
        .mul(16)
        .round()
        .div(16)
        .toVar();
      const rootOffset = center.xz
        .sub(observer.xz)
        .sub(axis.xz.mul(along))
        .toVar();
      const referenceDistance = span.mul(0.375).toVar();
      const weight = float(1).toVar();

      // Spread every prefix of the extra grass across the whole field.
      If(params.extraCount.greaterThan(0), () => {
        const { storageIndex } = splat;
        span.assign(
          hash(storageIndex)
            .mul(Math.log2((preset.horizon * 1.5) / preset.extraSpan))
            .exp2()
            .mul(preset.extraSpan),
        );
        rootOffset.assign(
          vec2(hash(storageIndex.add(1)), hash(storageIndex.add(2))).mul(span),
        );
        weight.assign(
          smoothstep(
            0,
            preset.highGrass * 0.04,
            params.extraCount.sub(float(storageIndex)),
          ),
        );
      });

      // Reuse each root farther out only once its original footprint is invisible.
      const lift = eye.y.sub(span).toVar();
      If(lift.greaterThan(12).and(blade), () => {
        weight.assign(smoothstep(12, 36, lift));
        rootOffset.mulAssign(24);
        span.mulAssign(24);
      });

      // Keep the root fixed in world space until it fades out at the wrap.
      const bias = blade.select(ahead, vec2(0));
      const base = rootOffset.sub(eye.xz.mod(span)).toVar();
      const tile = bias.sub(base.div(span)).add(0.5).floor();
      const delta = base.add(tile.mul(span)).toVar();
      const root = delta.add(eye.xz).toVar();
      const y = light.land(root).r.toVar();
      const sight = vec3(delta.x, y.sub(eye.y), delta.y).toVar();
      const uv = sight
        .mul(vec3(1, 0.65, 1))
        .div(span)
        .toVar();
      const focus = vec3(bias.x, 0, bias.y);

      const border = uv.abs().div(uv.sign().mul(focus).add(0.5));
      const radius = uv.length().mul(blade.select(1.22, 2));
      const range = radius.max(border.x).max(border.y).max(border.z);
      const fade = smoothstep(0.48, 1, range).oneMinus().mul(weight).toVar();

      const view = viewBasis.mul(sight).toVar();
      const distance = sight.length().toVar();
      const margin = distance.mul(0.032).add(1);
      const extent = halfView.mul(view.z.negate()).add(margin);
      const visible = view.xy
        .abs()
        .lessThan(extent)
        .all()
        .and(distance.lessThan(horizon));
      color.a.assign(0);
      If(visible.and(fade.greaterThan(0)), () => {
        const p = vec3(root.x, y, root.y).toVar();
        const motion = grassMotion(air, wake, root, params);
        const { lean, pressed, flat } = motion;
        const far = smoothstep(12, 65, distance).toVar();
        const sweep = smoothstep(0.08, 1.1, lean).mul(flat.oneMinus()).toVar();
        // Only exposed tips catch the light. A distant ground disc gets their average.
        const glint = sweep.mul(0.05).toVar();
        If(blade, () => {
          center.assign(observer.add(sight).add(axis.mul(along)));
          const spread = distance
            .mul(0.82)
            .max(9)
            .div(referenceDistance)
            .pow(0.78);
          scale.y.mulAssign(far.mul(0.65).add(1).mul(spread));
          const tips = bendBlade(
            splat,
            air,
            motion,
            axis,
            along,
            distance,
            params,
            preset.bladeStretch,
          );
          const tuft = distance.div(180).clamp(1, 4).sqrt();
          const cover = smoothstep(120, 300, distance).mul(
            smoothstep(20, 65, eye.y),
          );
          scale.mulAssign(vec3(1.1, 0.32, 0.32).mul(cover).add(1).mul(tuft));
          glint.assign(tips.mul(0.17));
          p.assign(center.add(renderOrigin));
        }).Else(() => {
          // At distance a disc carries the motion of a whole tuft.
          const drift = air.direction
            .mul(sweep)
            .add(pressed)
            .mul(far.mul(0.21));
          const height = sweep
            .mul(-0.055)
            .add(0.13)
            .mul(flat.oneMinus())
            .mul(far);
          const offset = vec3(drift.x, height, drift.y);
          ground(splat, light, root, sight.add(offset), observer);
          p.addAssign(offset);
        });
        const patch = air.field(root.mul(cellsPer(6.8))).rg.sub(0.5);
        color.rgb.mulAssign(
          vec3(patch.x.mul(0.35), patch.y.mul(0.2), patch.y.mul(0.24)).add(1),
        );
        const sheen = glint.add(pressed.dot(air.direction).mul(0.08));
        color.rgb.addAssign(vec3(1, 1.04, 0.86).mul(sheen.mul(far)));
        color.rgb.mulAssign(flat.mul(far).mul(-0.18).add(1));
        const haze = light.haze(sight.div(distance));
        color.rgb.assign(light.grass(color.rgb, p, eye, clock, haze));
        color.a.mulAssign(
          fade.mul(smoothstep(horizon.mul(0.8), horizon, distance).oneMinus()),
        );
      });
    },
  });
}
