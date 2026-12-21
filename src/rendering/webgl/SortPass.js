import * as THREE from "three";
import { NodeMaterial } from "three/webgpu";
import { isWebGPURenderer } from "../rendererUtils.js";
import { IDENT_VERTEX_SHADER, passCamera, triangle } from "../renderPasses.js";
import { N } from "../tsl/shaderUtils.js";

/** Run the same integer fragment kernel through either Three.js WebGL backend. */
export class SortPass {
  constructor(renderer, source, inputs, masks = false) {
    this.renderer = renderer;
    const fallback = isWebGPURenderer(renderer);
    const bindings = [];
    const args = [];
    const uniforms = {};
    const declarations = [];
    for (const [name, value] of Object.entries(inputs)) {
      if (fallback) {
        const binding = value.isTexture
          ? N.uniformTexture(value).setSampler(false)
          : N.uniform(value, "uint");
        bindings.push(binding);
        args.push(value.isTexture ? binding.convert("texture") : binding);
      } else {
        const type = value.isDataArrayTexture
          ? "usampler2DArray"
          : value.isTexture
            ? "usampler2D"
            : "uint";
        declarations.push(`uniform ${type} ${name};`);
        uniforms[name] = { value };
        bindings.push(uniforms[name]);
        args.push(name);
      }
    }
    this.bindings = bindings;

    let material;
    if (fallback) {
      material = new NodeMaterial();
      material.vertexNode = N.vec4(N.positionGeometry.xy, 0, 1);
      const outputs = [];
      if (masks) outputs.push(N.property("uvec4", "sortMasks"));
      const result = N.glslFn(source)(...args, ...outputs);
      material.fragmentNode = N.outputStruct(result, ...outputs);
    } else {
      if (masks) args.push("sortMasks");
      material = new THREE.RawShaderMaterial({
        uniforms,
        glslVersion: THREE.GLSL3,
        vertexShader: IDENT_VERTEX_SHADER,
        fragmentShader: `
          precision highp float;
          precision highp int;
          precision highp usampler2D;
          precision highp usampler2DArray;
          ${declarations.join("\n")}
          layout(location = 0) out uvec4 result;
          ${masks ? "layout(location = 1) out uvec4 sortMasks;" : ""}
          ${source}
          void main() { result = sortPass(${args.join(", ")}); }
        `,
      });
    }

    material.depthTest = false;
    material.depthWrite = false;
    material.blending = THREE.NoBlending;
    material.toneMapped = false;
    this.mesh = new THREE.Mesh(triangle, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.meshes = fallback ? [this.mesh] : null;
  }

  draw(target, values, slot = 0, layer = 0) {
    for (let i = 0; i < values.length; i++) this.bindings[i].value = values[i];

    // Three's fallback caches uniform buffers per mesh. Keep repeated passes
    // from overwriting one another's bindings while sharing the same material.
    let mesh = this.mesh;
    if (this.meshes) {
      this.meshes[slot] ??= mesh.clone();
      mesh = this.meshes[slot];
    }

    this.renderer.setRenderTarget(target, layer);
    this.renderer.render(mesh, passCamera);
  }

  dispose() {
    this.mesh.material.dispose();
  }
}
