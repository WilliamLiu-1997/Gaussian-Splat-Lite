import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { NodeMaterial, QuadMesh } from "three/webgpu";
import { isWebGPURenderer } from "../rendererUtils.js";
import { N } from "../tsl/shaderUtils.js";
import { IDENT_VERTEX_SHADER } from "./textureUtils.js";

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

    if (fallback) {
      const material = new NodeMaterial();
      const outputs = [];
      if (masks) outputs.push(N.property("uvec4", "sortMasks"));
      const result = N.glslFn(source)(...args, ...outputs);
      material.fragmentNode = N.outputStruct(result, ...outputs);
      this.quad = new QuadMesh(material);
    } else {
      if (masks) args.push("sortMasks");
      const material = new THREE.RawShaderMaterial({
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
      this.quad = new FullScreenQuad(material);
    }
    const material = this.quad.material;
    material.depthTest = false;
    material.depthWrite = false;
    material.blending = THREE.NoBlending;
    material.toneMapped = false;
  }

  draw(target, values, layer = 0) {
    for (let i = 0; i < values.length; i++) this.bindings[i].value = values[i];
    this.renderer.setRenderTarget(target, layer);
    this.quad.render(this.renderer);
  }

  dispose() {
    this.quad.material.dispose();
  }
}
