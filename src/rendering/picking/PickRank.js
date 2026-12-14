import * as THREE from "three";
import { NodeMaterial } from "three/webgpu";
import { isWebGPURenderer } from "../rendererUtils.js";
import { N, load2D, uniformBinding } from "../tsl/shaderUtils.js";
import { PICK_TRIALS } from "./PickPoints.js";
import { createPickStrip } from "./PickStrip.js";
import vertexShader from "./pickRank.glsl";

function rankVertex(depths, uniforms, trial) {
  const count = uniformBinding(uniforms, "pickPointCount", "int");
  const target = uniformBinding(uniforms, "pickRank", "int");

  function depthKey(uv) {
    const bytes = load2D(depths, uv).wzyx.mul(255).add(0.5);
    return N.pack4xU8(N.uvec4(bytes)).toVar();
  }

  return N.Fn(() => {
    const row = N.int(N.instanceIndex);
    const first = N.int(N.positionGeometry.z).mul(4).toVar();
    const x = N.float(0).toVar();
    N.If(first.greaterThanEqual(0), () => {
      // Four candidates share one scan of the row.
      const offsets = [0, 1, 2, 3];
      const lanes = N.ivec4(...offsets)
        .add(first)
        .toVar();
      const depth = N.uvec4(
        ...offsets.map((j) => depthKey(N.ivec2(first.add(j), row))),
      ).toVar();
      const rank = N.ivec4(1).toVar();
      N.Loop({ start: 0, end: PICK_TRIALS, type: "int" }, ({ i }) => {
        const other = depthKey(N.ivec2(i, row));
        // Equal depths count only for earlier lanes.
        const strict = N.select(
          lanes.greaterThan(N.ivec4(i)),
          N.uvec4(0),
          N.uvec4(1),
        );
        const before = depth.add(strict).lessThanEqual(N.uvec4(other));
        rank.addAssign(N.select(before, N.ivec4(1), N.ivec4(0)));
      });
      for (const j of offsets) {
        N.If(rank.element(j).equal(target), () => {
          x.assign(N.float(lanes.element(j)).mul(2).add(1));
        });
      }
    });

    // A winning tip contributes half its X at the row center. Others stay flat.
    trial.assign(N.vec2(x, N.float(row).add(0.5)));
    const y = N.float(row)
      .mul(2)
      .add(0.5)
      .add(x.min(1))
      .div(N.float(count))
      .sub(1);
    return N.vec4(N.positionGeometry.x, y, 0, 1);
  })();
}

export function createRankMesh(renderer, textures, uniforms) {
  const options = {
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NoBlending,
  };
  let material;
  if (isWebGPURenderer(renderer)) {
    material = Object.assign(new NodeMaterial(), options);
    const ids = N.uniformTexture(textures[0]).setSampler(false);
    const depths = N.uniformTexture(textures[1]).setSampler(false);
    const trial = N.varyingProperty("vec2", "gslPickTrial");
    material.vertexNode = rankVertex(depths, uniforms, trial);
    const pixel = N.ivec2(trial);
    material.fragmentNode = N.select(
      N.screenCoordinate.x.lessThan(1),
      load2D(ids, pixel),
      load2D(depths, pixel),
    );
  } else {
    material = new THREE.RawShaderMaterial({
      ...options,
      glslVersion: THREE.GLSL3,
      defines: { GSL_PICK_TRIALS: PICK_TRIALS },
      uniforms: {
        ...uniforms,
        ids: { value: textures[0] },
        depths: { value: textures[1] },
      },
      vertexShader,
      fragmentShader: `
        precision highp float;
        in vec2 trial;
        uniform highp sampler2D ids;
        uniform highp sampler2D depths;
        out vec4 result;

        void main() {
            ivec2 pixel = ivec2(trial);
            result = gl_FragCoord.x < 1.0 ? texelFetch(ids, pixel, 0) : texelFetch(depths, pixel, 0);
        }
      `,
    });
  }
  const mesh = new THREE.Mesh(createPickStrip(PICK_TRIALS / 4), material);
  mesh.frustumCulled = false;
  return mesh;
}
