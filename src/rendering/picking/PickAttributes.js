import * as THREE from "three";
import { NodeMaterial } from "three/webgpu";
import { isWebGPURenderer, usesNativeWebGPU } from "../rendererUtils.js";
import { N, uniformBinding } from "../tsl/shaderUtils.js";
import { IDENT_VERTEX_SHADER } from "../webgl/textureUtils.js";
import { createPickSource } from "./PickSource.js";
import fragmentShader from "./pickAttributes.glsl";

// One RGBA8 texel per word: ID, depth, center, shape, scales, opacity, quaternion, RGB.
export const PICK_WORDS = 17;

export function readPickedSplat(data, offset, origin, source) {
  const values = new Float32Array(data.buffer, offset + 8, 15);
  return {
    ...source,
    center: new THREE.Vector3().fromArray(values).add(origin),
    shapeAmount: values[3],
    scales: new THREE.Vector3().fromArray(values, 4),
    opacity: values[7],
    quaternion: new THREE.Quaternion().fromArray(values, 8),
    color: new THREE.Color().fromArray(values, 12),
  };
}

function attributeNode(texture, uniforms, native, modifierProgram) {
  const hits = N.uniformTexture(texture).setSampler(false);
  const word = N.int(N.screenCoordinate.x);
  const row = N.int(N.screenCoordinate.y);
  const read = createPickSource(uniforms, native, modifierProgram);
  return N.Fn(() => {
    const result = N.vec4(0).toVar();
    N.If(word.lessThan(2), () => {
      result.assign(hits.load(N.ivec2(word, row)));
    }).Else(() => {
      const id = hits.load(N.ivec2(0, row));
      const index = N.packUnorm4x8(id).sub(N.uint(1)).toVar();
      if (native) {
        index.subAssign(uniformBinding(uniforms, "pickBase", "uint"));
        index
          .greaterThanEqual(uniformBinding(uniforms, "targetCount", "uint"))
          .discard();
      } else {
        index.equal(N.uint(0xffffffff)).discard();
      }

      const lane = word.sub(2).toVar();
      const value = N.float(0).toVar();
      read(index, (splat) => {
        const rgb = splat.finishColor ? splat.finishColor() : splat.rgb;
        const columns = N.mat4(
          N.vec4(splat.center, splat.alphaShape.y.clamp(0, 1)),
          N.vec4(splat.lnScales.exp(), splat.alphaShape.x),
          splat.quaternion,
          N.vec4(rgb, 0),
        );
        value.assign(columns.element(lane.div(4)).element(lane.mod(4)));
      });
      result.assign(N.unpackUnorm4x8(N.floatBitsToUint(value)));
    });
    return result;
  })();
}

export function attributeMaterial(renderer, texture, uniforms, program) {
  const options = {
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NoBlending,
  };
  if (isWebGPURenderer(renderer)) {
    const material = Object.assign(new NodeMaterial(), options);
    material.vertexNode = N.vec4(N.positionGeometry.xy, 0, 1);
    material.fragmentNode = attributeNode(
      texture,
      uniforms,
      usesNativeWebGPU(renderer),
      program,
    );
    return material;
  }
  return new THREE.RawShaderMaterial({
    ...options,
    glslVersion: THREE.GLSL3,
    uniforms: { ...uniforms, hits: { value: texture } },
    vertexShader: IDENT_VERTEX_SHADER,
    fragmentShader,
  });
}
