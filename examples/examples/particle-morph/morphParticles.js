import { SplatModifier } from "gaussian-splat-lite";
import * as N from "three/tsl";
import { stormPosition } from "./stormFlow.js";

export function createMorphModifier(
  { texture, width, paired, scale: effectScale, particleScale },
  center,
) {
  const fraction = Math.min(1, 45000 / paired);
  return new SplatModifier({
    uniforms: {
      morphTravel: { type: "float", value: 0 },
      morphCenter: { type: "worldPosition", value: center },
    },
    tsl({ center, scale, color, storageIndex }, { morphTravel, morphCenter }) {
      N.If(morphTravel.notEqual(0), () => {
        const grain = N.hash(storageIndex).toVar();
        const start = center.sub(morphCenter).div(effectScale).toVar();
        const delay = grain.mul(0.06).add(0.1);
        const peel = N.smoothstep(-4.6, 4.4, start.y)
          .oneMinus()
          .mul(0.1)
          .add(grain.mul(0.045));
        const unfoldStart = N.mix(delay, peel.add(0.16), 0.5);
        const unfoldTime = morphTravel.abs().add(peel.mul(0.1));
        const dust = N.smoothstep(peel, unfoldStart, unfoldTime).toVar();
        const glint = N.hash(storageIndex.add(157));
        const visible =
          fraction === 1
            ? N.float(1)
            : N.smoothstep(
                1 - fraction,
                1 - fraction + Math.min(0.02, fraction * 0.4),
                N.hash(storageIndex.add(349)),
              );
        const alpha = N.select(
          storageIndex.lessThan(N.uint(paired)),
          visible.mul(glint.mul(0.42).add(0.56)),
          0,
        );
        color.a.assign(N.mix(color.a, alpha, dust));
        N.If(color.a.greaterThan(0), () => {
          const uv = N.ivec2(
            storageIndex.mod(width),
            storageIndex.div(N.uint(width)),
          );
          const pair = N.textureLoad(texture, uv).toVar();
          const flight = N.smoothstep(
            delay,
            delay.oneMinus(),
            morphTravel.fract(),
          ).toVar();
          const offset = N.select(
            morphTravel.lessThan(0),
            flight.sub(1),
            flight,
          );
          const world = start.add(pair.xyz.mul(offset).div(effectScale));
          const position = stormPosition(world, flight, storageIndex, grain);
          center.assign(position.mul(effectScale).add(morphCenter));

          const rgb = N.uint(pair.w);
          const midpointColor = N.vec3(
            rgb.bitAnd(255),
            rgb.shiftRight(8).bitAnd(255),
            rgb.shiftRight(16),
          ).div(255);
          const size = glint.mul(0.015).add(0.009);
          scale.assign(N.mix(scale, N.vec3(size.mul(particleScale)), dust));

          // Both meshes meet at the mean of the paired splats' base colors.
          const towardMidpoint = flight.min(flight.oneMinus()).mul(2);
          color.rgb.assign(N.mix(color.rgb, midpointColor, towardMidpoint));
        });
      });
    },
  });
}
