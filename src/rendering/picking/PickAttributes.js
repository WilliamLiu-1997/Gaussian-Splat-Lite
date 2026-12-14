import * as THREE from "three";
import { NodeMaterial } from "three/webgpu";
import { isWebGPURenderer, usesNativeWebGPU } from "../rendererUtils.js";
import { N, load2D, uniformBinding } from "../tsl/shaderUtils.js";
import { IDENT_VERTEX_SHADER } from "../webgl/textureUtils.js";
import { createPickSource, packBytes } from "./PickSource.js";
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

function attributeNode(
  [ids, depths],
  coords,
  uniforms,
  native,
  modifierProgram,
) {
  const idTexture = N.uniformTexture(ids).setSampler(false);
  const depthTexture = N.uniformTexture(depths).setSampler(false);
  const word = N.int(N.screenCoordinate.x);
  // readPixels returns the bottom row first on every backend.
  const row = N.int(N.screenSize.y.sub(N.screenCoordinate.y));
  let pixel = N.ivec2(0);
  if (coords) {
    const point = native
      ? N.storage(coords, "uvec2", coords.count).toReadOnly().element(row)
      : load2D(N.uniformTexture(coords).setSampler(false), N.ivec2(row, 0)).xy;
    pixel = N.ivec2(point);
  }
  const id = load2D(idTexture, pixel);
  const depth = load2D(depthTexture, pixel);
  const header = N.select(word.equal(0), id, depth);
  if (!uniforms) return header;

  const read = createPickSource(uniforms, native, modifierProgram);
  return N.Fn(() => {
    const result = N.vec4(0).toVar();
    N.If(word.lessThan(2), () => {
      result.assign(header);
    }).Else(() => {
      const bytes = N.uvec4(id.mul(255).add(0.5));
      const index = bytes.x
        .bitOr(bytes.y.shiftLeft(8))
        .bitOr(bytes.z.shiftLeft(16))
        .bitOr(bytes.w.shiftLeft(24))
        .sub(N.uint(1))
        .toVar();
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
      result.assign(packBytes(N.floatBitsToUint(value)));
    });
    return result;
  })();
}

export function attributeMaterial(
  renderer,
  textures,
  coords,
  uniforms,
  program,
) {
  const options = {
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NoBlending,
  };
  if (isWebGPURenderer(renderer)) {
    const material = Object.assign(new NodeMaterial(), options);
    material.fragmentNode = attributeNode(
      textures,
      coords,
      uniforms,
      usesNativeWebGPU(renderer),
      program,
    );
    return material;
  }
  return new THREE.RawShaderMaterial({
    ...options,
    glslVersion: THREE.GLSL3,
    defines: { GSL_PICK_ATTRIBUTES: !!uniforms, GSL_PICK_POINTS: !!coords },
    uniforms: {
      ...uniforms,
      coords: { value: coords },
      ids: { value: textures[0] },
      depths: { value: textures[1] },
    },
    vertexShader: IDENT_VERTEX_SHADER,
    fragmentShader,
  });
}
