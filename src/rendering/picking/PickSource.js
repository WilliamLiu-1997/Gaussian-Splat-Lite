import { Mesh } from "three";
import { createGenerateProgram } from "../tsl/GenerateProgram.js";
import { readAccumulator } from "../tsl/readAccumulator.js";
import {
  N,
  cacheTexCoord,
  textureBinding,
  uniformBinding,
} from "../tsl/shaderUtils.js";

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

export function createPickPass(key, geometry, createMaterial) {
  function create(program) {
    const material = createMaterial(program);
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.layers.enableAll();
    return { mesh, dispose: () => material.dispose() };
  }

  const base = create();
  return (program) =>
    program ? program.resource(key, () => create(program)) : base;
}

export function preparePickMesh(display, entry, uniforms, pass) {
  const { node, base, count, matrixWorld } = entry;
  display.prepareUniforms(node, uniforms, matrixWorld);
  uniforms.pickBase.value = base;
  uniforms.targetCount.value = Math.min(count, node.splats.getNumSplats());
  const resource = node.shaderModifierStack
    ? display.modifierPrograms.acquire(node.shaderModifierStack, pass)
    : pass();
  return resource.mesh;
}
