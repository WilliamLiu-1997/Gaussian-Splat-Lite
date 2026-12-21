import * as THREE from "three";
import { threeRevision } from "../utils/three.js";
export function isWebGPURenderer(renderer) {
  return "isWebGPURenderer" in renderer && renderer.isWebGPURenderer === true;
}
export function usesNativeWebGPU(renderer) {
  return (
    isWebGPURenderer(renderer) &&
    renderer.coordinateSystem === THREE.WebGPUCoordinateSystem
  );
}
export function getRenderFrame(renderer) {
  return isWebGPURenderer(renderer)
    ? renderer.info.render.calls
    : renderer.info.render.frame;
}
export function isXRRenderTarget(renderTarget) {
  return renderTarget?.isXRRenderTarget === true;
}
export function assertSupportedRenderer(renderer) {
  if (threeRevision < 188) {
    throw new Error("Gaussian Splat Lite requires Three.js r188 or above");
  }
  if (!isWebGPURenderer(renderer)) return;
  if (renderer.initialized !== true) {
    throw new Error(
      "Initialize WebGPURenderer with await renderer.init() before using Gaussian Splat Lite",
    );
  }
  const backend = renderer.backend;
  if (backend.isWebGPUBackend !== true && backend.isWebGLBackend !== true) {
    throw new Error("Gaussian Splat Lite requires a WebGPU or WebGL backend");
  }
}
