import { SplatModifier } from "gaussian-splat-lite";
import { Matrix4 } from "three";
import { If, select } from "three/tsl";

import { scaleHorizontalNode } from "../bubble/bubbleSqueeze.js";

// Only the scan is clipped. The portal's own Splats still sort on both sides.
export const exitClip = new SplatModifier({
  uniforms: {
    exitClip: { type: "mat4", value: new Matrix4() },
  },
  tsl({ center, color, renderOrigin }, { exitClip }) {
    // Columns hold the world center and squared radius, squeeze, and local eye.
    const sphere = exitClip.element(0);
    If(sphere.w.greaterThan(0), () => {
      const inverseWidth = exitClip.element(1).x.reciprocal();
      const offset = scaleHorizontalNode(
        center.sub(sphere.xyz.sub(renderOrigin)),
        inverseWidth,
      );
      const distanceSq = offset.dot(offset);
      // Past the far intersection a sightline is outside the sphere and
      // moving away from its center. At tangency these meet continuously.
      const keep = distanceSq
        .greaterThanEqual(sphere.w)
        .and(distanceSq.greaterThanEqual(offset.dot(exitClip.element(2).xyz)));
      color.a.assign(select(keep, color.a, 0));
    });
  },
});
