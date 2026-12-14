import { BufferGeometry, Mesh, OrthographicCamera, Scene } from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { isWebGPURenderer } from "./rendererUtils.js";
import { makeGenerateUniforms } from "./uniforms.js";
import {
  createWebGLAccumulatorTarget,
  getWebGLGenerateMaterial,
} from "./webgl/AccumulatorGenerator.js";
import { withWebGLTarget } from "./webgl/textureUtils.js";
import { getFallbackModifierGenerator } from "./webgl-fallback/AccumulatorGenerator.js";
import { compileFallbackMaterial } from "./webgl-fallback/compileMaterials.js";

const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
const geometry = new BufferGeometry();
const emptyScene = new Scene();
const pending = new WeakMap();

// Three keeps one active render compilation state per WebGPURenderer.
function schedule(renderer, build) {
  if (!isWebGPURenderer(renderer)) return build();
  const previous = pending.get(renderer) ?? Promise.resolve();
  const ready = previous.then(build);
  pending.set(
    renderer,
    ready.catch(() => {}),
  );
  return ready;
}

export function compileModifierMaterials(renderer, program) {
  return schedule(renderer, () => compileGenerateMaterials(renderer, program));
}

async function waitForDraws(gl) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) throw new Error("Could not fence splat modifier warmup");
  try {
    gl.flush();
    let status;
    do {
      await new Promise((resolve) => setTimeout(resolve, 4));
      status = gl.clientWaitSync(sync, 0, 0);
    } while (status === gl.TIMEOUT_EXPIRED);
    if (status === gl.WAIT_FAILED)
      throw new Error("Failed to wait for splat modifier warmup");
  } finally {
    gl.deleteSync(sync);
  }
}

async function compileGenerateMaterials(renderer, program) {
  const fallback = isWebGPURenderer(renderer);
  const gl = renderer.getContext();
  const defaults = makeGenerateUniforms();

  // Three binds textures even for a zero-count draw. The last mesh may be disposed.
  function prepareWarmup(uniforms) {
    for (const name in defaults) {
      const { value } = defaults[name];
      if (value?.isTexture) uniforms[name].value = value;
    }
    uniforms.targetCount.value = 0;
    uniforms.modifierParameters.value = null;
  }

  for (const seeds of [false, true]) {
    const target = createWebGLAccumulatorTarget(1, 1, 1, seeds);
    try {
      const generator = fallback
        ? getFallbackModifierGenerator(seeds, program)
        : null;
      const material =
        generator?.material ?? getWebGLGenerateMaterial(seeds, program);
      if (generator) {
        prepareWarmup(generator.uniforms);
        await compileFallbackMaterial(renderer, generator.quad, target);
      } else {
        await withWebGLTarget(renderer, () => {
          renderer.setRenderTarget(target);
          return renderer.compileAsync(
            new Mesh(geometry, material),
            camera,
            emptyScene,
          );
        });
      }

      // A regular draw can change the bindings while compilation is pending.
      withWebGLTarget(renderer, () => {
        renderer.setRenderTarget(target);
        prepareWarmup(generator?.uniforms ?? material.uniforms);
        if (generator) renderer.render(generator.quad, generator.quad.camera);
        else new FullScreenQuad(material).render(renderer);
      });
    } finally {
      target.dispose();
    }
  }
  await waitForDraws(gl);
}
