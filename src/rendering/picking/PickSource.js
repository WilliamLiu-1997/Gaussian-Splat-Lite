import { createGenerateProgram } from "../tsl/GenerateProgram.js";
import { readAccumulator } from "../tsl/readAccumulator.js";
import {
  N,
  cacheTexCoord,
  textureBinding,
  uniformBinding,
} from "../tsl/shaderUtils.js";

export const packBytes = (word) =>
  N.vec4(
    N.uvec4(word)
      .shiftRight(N.uvec4(0, 8, 16, 24))
      .bitAnd(255),
  ).div(255);

// Both shader stages read the same source. Only attribute gathering needs the final color.
export function createPickSource(uniforms, native, modifierProgram) {
  if (native) {
    const generate = createGenerateProgram({
      uniforms,
      modifierProgram,
      language: "wgsl",
    });
    return (index, emit) =>
      generate(index, (splat) =>
        emit({
          ...splat,
          alphaShape: N.vec2(splat.rgba.a, splat.shapeAmount),
          rgb: splat.rgba.rgb,
        }),
      );
  }

  const textures = {
    splats: textureBinding(uniforms, "splats"),
    splats2: textureBinding(uniforms, "splats2"),
  };
  const layout = uniformBinding(uniforms, "splatLayout", "uvec4");
  return (index, emit) =>
    emit(readAccumulator(textures, cacheTexCoord(index, layout).toVar()));
}

export function preparePickMaterial(
  display,
  entry,
  uniforms,
  key,
  material,
  create,
) {
  const { node, base, count, matrixWorld } = entry;
  display.prepareUniforms(node, uniforms, matrixWorld);
  uniforms.pickBase.value = base;
  uniforms.targetCount.value = Math.min(count, node.splats.getNumSplats());
  return node.shaderModifierStack
    ? display.modifierPrograms.acquire(node.shaderModifierStack, (program) =>
        program.resource(key, () => create(program)),
      )
    : material;
}
