import { Scene } from "three";

const scene = new Scene();

function getCompileOutput(renderer) {
  return {
    target: renderer.getRenderTarget(),
    face: renderer.getActiveCubeFace(),
    level: renderer.getActiveMipmapLevel(),
    mrt: renderer.getMRT(),
  };
}

function setOutput(renderer, output) {
  renderer.setRenderTarget(output.target, output.face, output.level);
  renderer.setMRT(output.mrt);
}

export async function compileFallbackMaterial(renderer, quad, target) {
  const previous = getCompileOutput(renderer);
  const begin = renderer._beginPreCompile;
  let collecting = true;

  // Three resumes each queued item on its target, then restores the saved output
  // on yield. The application may have changed outputs since the last yield.
  renderer._beginPreCompile = function (state) {
    if (state.item?.scene !== scene) return begin.call(this, state);
    const restore = collecting ? previous : getCompileOutput(this);
    state.outputRenderTarget = restore.target;
    state.activeCubeFace = restore.face;
    state.activeMipmapLevel = restore.level;
    state.outputMRT = restore.mrt;
    begin.call(this, state);
  };

  try {
    let ready;
    try {
      renderer.setRenderTarget(target);
      renderer.setMRT(null);
      ready = renderer.compileAsync(quad, quad.camera, scene);
    } finally {
      collecting = false;
      setOutput(renderer, previous);
    }
    await ready;
  } finally {
    renderer._beginPreCompile = begin;
  }
}
